import Foundation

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
