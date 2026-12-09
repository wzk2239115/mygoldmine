import Foundation

struct StageRecord: Codable {
    struct Node: Codable {
        let id: String
        let status: String
    }

    static let stages = [
        ("environment", "环境构建"), ("orchestrator", "安全审计编排"),
        ("visual", "攻击场景设计"), ("verify", "POC 验证"),
        ("redteam-lab", "DEEP-POC 场景构建"), ("redteam-agent", "DEEP-POC 执行"),
        ("judge", "独立审核"), ("learner", "经验学习"),
    ]
    static let statusLabels = [
        "completed": "已完成", "degraded": "降级", "blocked": "受阻", "failed": "失败",
        "running": "运行中", "pending": "等待", "stopped": "已中断",
        "not_started": "未执行", "skipped": "已跳过",
    ]

    let project: String
    let runId: String
    let nodes: [Node]

    static func read(_ text: String) throws -> Self {
        let record = try JSONDecoder().decode(Self.self, from: Data(text.utf8))
        guard [record.project, record.runId].allSatisfy({
            !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && $0.count <= 128
                && !$0.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains)
        }), record.nodes.count == stages.count, Set(record.nodes.map(\.id)) == Set(stages.map { $0.0 }),
              record.nodes.allSatisfy({ statusLabels[$0.status] != nil }) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return record
    }

    var orderedStatuses: [String] {
        Self.stages.map { stage in
            nodes.first(where: { $0.id == stage.0 }).flatMap { Self.statusLabels[$0.status] } ?? "无记录"
        }
    }
}

struct FileInventory: Codable {
    let files: [String]
    let fileCount: Int
    let complete: Bool

    static func scan(_ root: URL) throws -> FileInventory {
        let keys: [URLResourceKey] = [.isDirectoryKey, .isRegularFileKey, .isSymbolicLinkKey]
        let rootValues = try root.resourceValues(forKeys: Set(keys))
        guard rootValues.isDirectory == true, rootValues.isSymbolicLink != true else {
            throw CocoaError(.fileReadUnsupportedScheme)
        }
        let rootPath = root.standardizedFileURL.path
        let prefix = rootPath.hasSuffix("/") ? rootPath : rootPath + "/"
        var complete = true
        guard let entries = FileManager.default.enumerator(
            at: root, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles, .skipsPackageDescendants],
            errorHandler: { _, _ in complete = false; return true }
        ) else { throw CocoaError(.fileReadNoPermission) }
        var files: [String] = []
        var fileCount = 0
        var examined = 0
        for case let entry as URL in entries {
            examined += 1
            if examined > 10_000 {
                complete = false
                break
            }
            let localPath = entry.standardizedFileURL.path
            guard localPath.hasPrefix(prefix),
                  let values = try? entry.resourceValues(forKeys: Set(keys)) else {
                complete = false
                entries.skipDescendants()
                continue
            }
            if values.isSymbolicLink == true {
                entries.skipDescendants()
                continue
            }
            if values.isRegularFile == true {
                fileCount += 1
                if files.count < 1000 {
                    files.append(String(localPath.dropFirst(prefix.count)))
                }
            }
        }
        return FileInventory(files: files.sorted(), fileCount: fileCount, complete: complete)
    }
}

struct LocalProject: Codable {
    let id: UUID
    let path: String
    var inventory: FileInventory
    var note = ""
    var reportPaths: [String] = []
    var stageRecord: StageRecord?

    var title: String { URL(fileURLWithPath: path).lastPathComponent }
}

struct Workspace {
    let file: URL

    func load() throws -> [LocalProject] {
        let data: Data
        do {
            data = try Data(contentsOf: file)
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            return []
        }
        return try JSONDecoder().decode([LocalProject].self, from: data)
    }

    func save(_ projects: [LocalProject]) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(projects).write(to: file, options: .atomic)
    }
}
