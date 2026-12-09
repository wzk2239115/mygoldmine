import Foundation

enum MacDependencies {
    static func git(in developerDirectory: URL) -> URL? {
        let candidates = [
            "usr/bin/git",
            "Toolchains/XcodeDefault.xctoolchain/usr/bin/git",
        ]
        return candidates.map { developerDirectory.appendingPathComponent($0) }
            .first { FileManager.default.isExecutableFile(atPath: $0.path) }
    }

    static func selectedGit() -> URL? {
        let selector = Process()
        let pipe = Pipe()
        selector.executableURL = URL(fileURLWithPath: "/usr/bin/xcode-select")
        selector.arguments = ["--print-path"]
        selector.environment = ["PATH": "/usr/bin:/bin", "LC_ALL": "C"]
        selector.standardInput = FileHandle.nullDevice
        selector.standardOutput = pipe
        selector.standardError = FileHandle.nullDevice
        do { try selector.run() } catch { return nil }
        let output = pipe.fileHandleForReading.readDataToEndOfFile()
        selector.waitUntilExit()
        guard selector.terminationStatus == 0 else { return nil }
        let path = String(decoding: output, as: UTF8.self).trimmingCharacters(in: .newlines)
        guard path.hasPrefix("/") else { return nil }
        return git(in: URL(fileURLWithPath: path, isDirectory: true))
    }
}
