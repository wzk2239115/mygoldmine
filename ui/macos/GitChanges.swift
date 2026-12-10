import Foundation

enum ChangeReviewError: LocalizedError {
    case missingGit, notRepository, invalidRevision(String), unavailableParent, commandFailed, timeout, oversized, malformed

    var errorDescription: String? {
        switch self {
        case .missingGit: return "查看代码变更需要苹果命令行工具。安装后重新打开代码变更窗口。"
        case .notRepository: return "请选择 Git 仓库的顶层目录。"
        case .invalidRevision(let revision): return "找不到本地提交：\(revision)"
        case .unavailableParent: return "本机缺少该提交的父版本，请先准备完整历史。"
        case .commandFailed: return "无法读取本地 Git 数据，请检查仓库及系统 Git。"
        case .timeout: return "读取 Git 数据超时，请缩小比较范围。"
        case .oversized: return "变更超过预览上限，请缩小比较范围。"
        case .malformed: return "无法解析 Git 返回的变更记录。"
        }
    }
}

struct ChangedFile {
    let path: String
    let validPath: String?
    let status: String
    let added: Int?
    let removed: Int?

    var statusLabel: String {
        switch status {
        case "A": return "新增"
        case "D": return "删除"
        case "M": return "修改"
        case "T": return "类型变化"
        default: return status
        }
    }
}

struct LocalBranch {
    let reference: String
    let name: String
    let current: Bool
}

struct RecentCommit {
    let id: String
    let date: String
    let subject: String
}

struct CommitComparison {
    let base: String?
    let target: String
    let files: [ChangedFile]
}

struct BranchSource {
    static let byteLimit = 96 * 1024
    static let fileLimit = 128
    static let extensions: Set<String> = [
        "c", "cc", "cpp", "cs", "cxx", "go", "h", "hh", "hpp", "java", "js", "jsx", "kt", "kts",
        "lua", "m", "mm", "php", "pl", "py", "rb", "rs", "scala", "sh", "sql", "swift", "ts",
        "tsx", "vue", "svelte", "bash", "zsh", "cshtml", "dart", "ex", "exs", "erl", "hrl",
    ]

    let branch: String
    let commit: String
    let fileCount: Int
    let text: String

    var scope: String { "分支：\(branch)\n提交编号：\(commit)" }
}

struct GitChanges {
    let root: URL
    private let executable: URL?
    private let limit = 4 * 1024 * 1024

    init(root: URL) {
        self.root = root
        self.executable = MacDependencies.selectedGit()
    }

    private func run(_ arguments: [String]) throws -> Data {
        guard let executable else { throw ChangeReviewError.missingGit }
        let process = Process()
        let pipe = Pipe()
        process.executableURL = executable
        process.currentDirectoryURL = root
        process.arguments = [
            "--no-pager", "--literal-pathspecs",
            "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null",
            "-c", "core.attributesFile=/dev/null", "-c", "color.ui=false",
        ] + arguments
        process.environment = [
            "PATH": "/usr/bin:/bin", "LC_ALL": "C", "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_OPTIONAL_LOCKS": "0",
            "GIT_TERMINAL_PROMPT": "0", "GIT_NO_REPLACE_OBJECTS": "1", "GIT_NO_LAZY_FETCH": "1",
            "GIT_ALLOW_PROTOCOL": "",
        ]
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = pipe
        process.standardError = FileHandle.nullDevice
        let finished = DispatchSemaphore(value: 0)
        process.terminationHandler = { _ in finished.signal() }
        do { try process.run() } catch { throw ChangeReviewError.commandFailed }
        let watchdog = DispatchWorkItem { if process.isRunning { process.terminate() } }
        DispatchQueue.global().asyncAfter(deadline: .now() + 8, execute: watchdog)
        defer {
            watchdog.cancel()
            try? pipe.fileHandleForReading.close()
        }
        var output = Data()
        while let chunk = try pipe.fileHandleForReading.read(upToCount: 32 * 1024), !chunk.isEmpty {
            if output.count + chunk.count > limit {
                if process.isRunning { process.terminate() }
                throw ChangeReviewError.oversized
            }
            output.append(chunk)
        }
        guard finished.wait(timeout: .now() + 2) == .success else { throw ChangeReviewError.timeout }
        if process.terminationReason == .uncaughtSignal { throw ChangeReviewError.timeout }
        guard process.terminationStatus == 0 else { throw ChangeReviewError.commandFailed }
        return output
    }

    private func resolve(_ input: String) throws -> String {
        let revision = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !revision.isEmpty, revision.utf8.count <= 256,
              !revision.unicodeScalars.contains(where: { CharacterSet.controlCharacters.contains($0) }) else {
            throw ChangeReviewError.invalidRevision(revision)
        }
        let result: Data
        do { result = try run(["rev-parse", "--verify", "--end-of-options", revision + "^{commit}"]) }
        catch ChangeReviewError.commandFailed { throw ChangeReviewError.invalidRevision(revision) }
        let sha = String(decoding: result, as: UTF8.self).trimmingCharacters(in: .newlines)
        guard sha.range(of: "^([0-9a-f]{40}|[0-9a-f]{64})$", options: .regularExpression) != nil else {
            throw ChangeReviewError.malformed
        }
        return sha
    }

    private func checkRoot() throws {
        let top: Data
        do { top = try run(["rev-parse", "--show-toplevel"]) }
        catch ChangeReviewError.commandFailed { throw ChangeReviewError.notRepository }
        let topPath = String(decoding: top, as: UTF8.self).trimmingCharacters(in: .newlines)
        guard URL(fileURLWithPath: topPath).resolvingSymlinksInPath().path
                == root.resolvingSymlinksInPath().path else { throw ChangeReviewError.notRepository }
    }

    func localBranches() throws -> [LocalBranch] {
        try checkRoot()
        let output = try run([
            "for-each-ref", "--sort=refname", "--format=%(refname)%00%(refname:strip=2)%00%(HEAD)", "refs/heads/",
        ])
        return try output.split(separator: 10).compactMap { row in
            let parts = row.split(separator: 0, omittingEmptySubsequences: false)
            guard parts.count == 3 else { throw ChangeReviewError.malformed }
            guard let reference = String(bytes: parts[0], encoding: .utf8),
                  let name = String(bytes: parts[1], encoding: .utf8) else { return nil }
            guard reference == "refs/heads/" + name else { throw ChangeReviewError.malformed }
            return LocalBranch(reference: reference, name: name, current: parts[2].first == 42)
        }
    }

    // Walk only history reachable from the selected local branch or checkout.
    func recentCommits(branch: LocalBranch? = nil) throws -> [RecentCommit] {
        try checkRoot()
        let head: String
        if let branch {
            guard branch.reference == "refs/heads/" + branch.name else {
                throw ChangeReviewError.invalidRevision(branch.name)
            }
            head = try resolve(branch.reference)
        } else {
            do { head = try resolve("HEAD") }
            catch ChangeReviewError.invalidRevision {
                let symbolic = try run(["symbolic-ref", "--quiet", "HEAD"])
                let ref = String(decoding: symbolic, as: UTF8.self).trimmingCharacters(in: .newlines)
                do { _ = try run(["show-ref", "--verify", "--quiet", ref]) }
                catch ChangeReviewError.commandFailed { return [] }
                throw ChangeReviewError.invalidRevision("HEAD")
            }
        }
        let output = try run([
            "log", "--max-count=40", "--no-notes", "--no-show-signature",
            "--format=%H%x00%as%x00%s", "-z", head, "--",
        ])
        guard output.isEmpty || output.last == 0 else { throw ChangeReviewError.malformed }
        let fields = output.split(separator: 0, omittingEmptySubsequences: false).dropLast()
        guard fields.count % 3 == 0 else { throw ChangeReviewError.malformed }
        var commits: [RecentCommit] = []
        var fieldsIterator = fields.makeIterator()
        while let id = fieldsIterator.next(), let date = fieldsIterator.next(), let subject = fieldsIterator.next() {
            let identifier = String(decoding: id, as: UTF8.self)
            guard identifier.range(of: "^([0-9a-f]{40}|[0-9a-f]{64})$", options: .regularExpression) != nil else {
                throw ChangeReviewError.malformed
            }
            commits.append(RecentCommit(id: identifier, date: String(decoding: date, as: UTF8.self),
                                        subject: String(decoding: subject, as: UTF8.self)))
        }
        return commits
    }

    func branchSource(_ branch: LocalBranch) throws -> BranchSource {
        try checkRoot()
        guard branch.reference == "refs/heads/" + branch.name else {
            throw ChangeReviewError.invalidRevision(branch.name)
        }
        let commit = try resolve(branch.reference)
        let tree = try run(["ls-tree", "-rlz", "--full-tree", commit])
        var files: [(path: String, object: String)] = []
        var bytes = 0
        for entry in tree.split(separator: 0) {
            let fields = entry.split(separator: 9, maxSplits: 1)
            guard fields.count == 2 else { throw ChangeReviewError.malformed }
            let meta = fields[0].split(separator: 32).map { String(decoding: $0, as: UTF8.self) }
            guard meta.count == 4 else { throw ChangeReviewError.malformed }
            guard meta[0] == "100644" || meta[0] == "100755" else { continue }
            let path = String(decoding: fields[1], as: UTF8.self)
            guard let ext = path.split(separator: "/").last?.split(separator: ".", omittingEmptySubsequences: false),
                  ext.count > 1, let suffix = ext.last, BranchSource.extensions.contains(suffix.lowercased())
            else { continue }
            guard Data(path.utf8) == Data(fields[1]), !path.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains),
                  let size = Int(meta[3]), size >= 0 else { throw CommitReviewError.branchText }
            guard size <= BranchSource.byteLimit else { throw CommitReviewError.branchSize }
            bytes += size + "文件：\(path)\n\n".utf8.count
            guard bytes <= BranchSource.byteLimit, files.count < BranchSource.fileLimit else {
                throw CommitReviewError.branchSize
            }
            files.append((path, meta[2]))
        }
        guard !files.isEmpty else { throw CommitReviewError.branchEmpty }
        var text = ""
        for file in files {
            let data = try run(["cat-file", "blob", file.object])
            guard !data.contains(0), let content = String(data: data, encoding: .utf8) else {
                throw CommitReviewError.branchText
            }
            text += "文件：\(file.path)\n\(content)\n"
        }
        return BranchSource(branch: branch.name, commit: commit, fileCount: files.count, text: text)
    }

    func compare(target: String, base: String? = nil) throws -> CommitComparison {
        try checkRoot()
        let tip = try resolve(target)
        let source: String?
        if let base {
            source = try resolve(base)
        } else {
            let object = String(decoding: try run(["cat-file", "commit", tip]), as: UTF8.self)
            let headers = object.components(separatedBy: "\n\n").first ?? ""
            if let first = headers.split(separator: "\n").first(where: { $0.hasPrefix("parent ") }) {
                do { source = try resolve(String(first.dropFirst(7))) }
                catch ChangeReviewError.invalidRevision { throw ChangeReviewError.unavailableParent }
            } else {
                source = nil
            }
        }
        let statusFields = try diff(base: source, target: tip, options: ["--name-status", "-z"])
            .split(separator: 0, omittingEmptySubsequences: false).dropLast()
        guard statusFields.count % 2 == 0 else { throw ChangeReviewError.malformed }
        let counts = try diff(base: source, target: tip, options: ["--numstat", "-z"])
            .split(separator: 0, omittingEmptySubsequences: true)
        var totals: [Data: (Int?, Int?)] = [:]
        for count in counts {
            let fields = count.split(separator: 9, maxSplits: 2, omittingEmptySubsequences: false)
            guard fields.count == 3 else { throw ChangeReviewError.malformed }
            totals[Data(fields[2])] = (Int(String(decoding: fields[0], as: UTF8.self)),
                                      Int(String(decoding: fields[1], as: UTF8.self)))
        }
        var iterator = statusFields.makeIterator()
        var files: [ChangedFile] = []
        while let status = iterator.next(), let path = iterator.next() {
            let valid = String(bytes: path, encoding: .utf8)
            let count = totals[Data(path)]
            files.append(ChangedFile(path: valid ?? String(decoding: path, as: UTF8.self), validPath: valid,
                                     status: String(decoding: status, as: UTF8.self),
                                     added: count?.0, removed: count?.1))
        }
        return CommitComparison(base: source, target: tip, files: files)
    }

    func patch(_ comparison: CommitComparison, path: String) throws -> String {
        String(decoding: try diff(base: comparison.base, target: comparison.target,
                                  options: ["--patch"], path: path), as: UTF8.self)
    }

    func reviewPatch(_ comparison: CommitComparison) throws -> String {
        guard comparison.files.contains(where: { ($0.added ?? 0) > 0 || ($0.removed ?? 0) > 0 }) else {
            throw CommitReviewError.scope
        }
        let data = try diff(base: comparison.base, target: comparison.target,
                            options: ["--patch", "--unified=3"])
        guard data.count <= 96 * 1024, let diff = String(data: data, encoding: .utf8), !diff.isEmpty else {
            throw CommitReviewError.scope
        }
        return diff
    }

    private func diff(base: String?, target: String, options: [String], path: String? = nil) throws -> Data {
        let common = ["--no-ext-diff", "--no-textconv", "--no-renames", "--no-color", "--submodule=short"]
        var arguments = base != nil ? ["diff"] : ["diff-tree", "-r", "--root", "--no-commit-id"]
        arguments += common
        arguments += options
        if let base { arguments.append(base) }
        arguments += [target, "--"]
        if let path { arguments.append(path) }
        return try run(arguments)
    }
}
