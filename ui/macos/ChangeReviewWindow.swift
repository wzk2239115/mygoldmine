import AppKit
import UniformTypeIdentifiers

final class ChangeReviewWindow: NSObject, NSTableViewDataSource, NSTableViewDelegate, NSTextFieldDelegate, NSWindowDelegate {
    let window: NSWindow
    private let reader: GitChanges
    private let reviewer: CommitReview
    private let mode = NSPopUpButton()
    private let base = NSTextField(string: "HEAD~1")
    private let target = NSTextField(string: "HEAD")
    private let basePicker = NSPopUpButton()
    private let targetPicker = NSPopUpButton()
    private let branchPicker = NSPopUpButton()
    private var branches: [LocalBranch] = []
    private var historyGeneration = UUID()
    private let historyStatus = NSTextField(wrappingLabelWithString: "")
    private lazy var refresh = NSButton(title: "刷新提交", target: self, action: #selector(refreshBranches))
    private lazy var sourceButton = NSButton(title: "预览分支源码", target: self, action: #selector(previewBranchSource))
    private let status = NSTextField(wrappingLabelWithString: "输入本地提交编号、分支或标签。")
    private let table = NSTableView()
    private let patch: NSTextView
    private var comparison: CommitComparison?
    private var source: BranchSource?
    private var readingSource = false
    private var generation = UUID()
    private var selectedPatch = UUID()
    private lazy var reviewButton = NSButton(title: "查看变更", target: self, action: #selector(review))
    private lazy var analyzeButton = NSButton(title: "用 AI 审阅…", target: self, action: #selector(analyze))
    private lazy var reportButton = NSButton(title: "查看审阅报告", target: self, action: #selector(showReport))
    private lazy var saveButton = NSButton(title: "保存报告…", target: self, action: #selector(saveReport))
    private let analysisStatus = NSTextField(wrappingLabelWithString: "")
    private var analysisTask: Task<Void, Never>?
    private var report: String?

    init(project: LocalProject, reviewer: CommitReview = CommitReview()) {
        reader = GitChanges(root: URL(fileURLWithPath: project.path))
        self.reviewer = reviewer
        let editor = NSTextView.scrollableTextView()
        patch = editor.documentView as! NSTextView
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 960, height: 620),
                          styleMask: [.titled, .closable, .resizable, .miniaturizable],
                          backing: .buffered, defer: false)
        super.init()
        window.delegate = self
        window.title = "代码变更 · " + project.title
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 720, height: 480)
        mode.addItems(withTitles: ["单个提交", "比较两个版本"])
        mode.target = self
        mode.action = #selector(changeMode)
        base.setAccessibilityLabel("起始版本")
        target.setAccessibilityLabel("目标提交或版本")
        base.delegate = self
        target.delegate = self
        base.widthAnchor.constraint(greaterThanOrEqualToConstant: 116).isActive = true
        target.widthAnchor.constraint(greaterThanOrEqualToConstant: 130).isActive = true
        reviewButton.keyEquivalent = "\r"
        configurePicker(basePicker, label: "从本地提交选择起始版本")
        configurePicker(targetPicker, label: "从本地提交选择目标版本")
        updateMode()
        branchPicker.target = self
        branchPicker.action = #selector(selectBranch)
        branchPicker.setAccessibilityLabel("提交列表的本地分支")
        branchPicker.widthAnchor.constraint(equalToConstant: 260).isActive = true
        sourceButton.isEnabled = false
        sourceButton.toolTip = "选择本地分支后，预览该分支已提交的源码。"
        let branchControls = NSStackView(views: [
            NSTextField(labelWithString: "本地分支"), branchPicker, refresh, sourceButton,
        ])
        branchControls.alignment = .centerY
        branchControls.spacing = 8
        let picks = NSStackView(views: [basePicker, targetPicker])
        picks.alignment = .centerY
        picks.spacing = 8
        historyStatus.textColor = .secondaryLabelColor
        let controls = NSStackView(views: [
            mode, NSTextField(labelWithString: "起始"), base,
            NSTextField(labelWithString: "目标"), target, reviewButton,
        ])
        controls.alignment = .centerY
        controls.spacing = 8

        for (id, label, width) in [
            ("path", "文件", 440.0), ("status", "变更", 67.0),
            ("added", "新增行", 65.0), ("removed", "删除行", 65.0),
        ] {
            let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier(id))
            column.title = label
            column.width = width
            column.resizingMask = id == "path" ? .autoresizingMask : .userResizingMask
            table.addTableColumn(column)
        }
        table.columnAutoresizingStyle = .firstColumnOnlyAutoresizingStyle
        table.usesAlternatingRowBackgroundColors = true
        table.dataSource = self
        table.delegate = self
        let files = NSScrollView()
        files.documentView = table
        files.hasVerticalScroller = true
        files.borderType = .bezelBorder
        files.heightAnchor.constraint(equalToConstant: 150).isActive = true

        patch.isEditable = false
        patch.isAutomaticLinkDetectionEnabled = false
        patch.allowsUndo = false
        patch.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        patch.textContainerInset = NSSize(width: 9, height: 8)
        patch.setAccessibilityLabel("文件差异")
        editor.borderType = .bezelBorder
        status.textColor = .secondaryLabelColor

        analyzeButton.isEnabled = false
        reportButton.isEnabled = false
        saveButton.isEnabled = false
        analysisStatus.textColor = .secondaryLabelColor
        let actions = NSStackView(views: [analyzeButton, reportButton, saveButton])
        actions.spacing = 8
        let views = [controls, branchControls, picks, historyStatus, status, actions, analysisStatus, files, editor]
        let layout = NSStackView(views: views)
        layout.orientation = .vertical
        layout.alignment = .leading
        layout.spacing = 10
        let root = NSView()
        layout.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(layout)
        NSLayoutConstraint.activate([
            layout.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 16),
            layout.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -16),
            layout.topAnchor.constraint(equalTo: root.topAnchor, constant: 16),
            layout.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -16),
        ])
        for view in views where view !== actions {
            view.widthAnchor.constraint(equalTo: layout.widthAnchor).isActive = true
        }
        window.contentView = root
        window.center()
        refreshBranches()
    }

    private func configurePicker(_ picker: NSPopUpButton, label: String) {
        picker.setAccessibilityLabel(label)
        picker.target = self
        picker.action = #selector(chooseHistory(_:))
        picker.widthAnchor.constraint(equalToConstant: 240).isActive = true
    }

    private func updateMode() {
        base.isEnabled = mode.indexOfSelectedItem == 1
        basePicker.isEnabled = base.isEnabled && basePicker.numberOfItems > 1
    }

    @objc private func changeMode() {
        updateMode()
        invalidateComparison()
    }

    func controlTextDidChange(_ notification: Notification) {
        invalidateComparison()
    }

    @objc private func refreshBranches() {
        let previous = selectedBranch()?.reference
        let token = UUID()
        historyGeneration = token
        branchPicker.isEnabled = false
        sourceButton.isEnabled = false
        refresh.isEnabled = false
        populate([])
        historyStatus.stringValue = "正在读取本地分支…"
        DispatchQueue.global(qos: .userInitiated).async { [reader, weak self] in
            let result = Result { try reader.localBranches() }
            DispatchQueue.main.async { [weak self] in
                guard let self, historyGeneration == token else { return }
                refresh.isEnabled = true
                switch result {
                case .success(let choices):
                    branches = choices
                    branchPicker.removeAllItems()
                    branchPicker.addItem(withTitle: "当前检出位置")
                    for (index, branch) in choices.enumerated() {
                        let label = "分支：" + branch.name + (branch.current ? " · 当前" : "")
                        branchPicker.addItem(withTitle: label)
                        branchPicker.lastItem?.tag = index + 1
                    }
                    let previousIndex = choices.firstIndex { $0.reference == previous }
                    branchPicker.selectItem(at: previousIndex.map { $0 + 1 } ?? 0)
                    branchPicker.isEnabled = true
                    selectBranch()
                case .failure(let error):
                    branches = []
                    branchPicker.removeAllItems()
                    historyStatus.stringValue = error.localizedDescription
                }
            }
        }
    }

    private func selectedBranch() -> LocalBranch? {
        let index = (branchPicker.selectedItem?.tag ?? 0) - 1
        return branches.indices.contains(index) ? branches[index] : nil
    }

    @objc private func selectBranch() {
        let branch = selectedBranch()
        if source != nil || readingSource { invalidateComparison() }
        sourceButton.isEnabled = branch != nil
        let token = UUID()
        historyGeneration = token
        populate([])
        historyStatus.stringValue = "正在读取所选分支的提交…"
        DispatchQueue.global(qos: .userInitiated).async { [reader, weak self] in
            let result = Result { try reader.recentCommits(branch: branch) }
            DispatchQueue.main.async { [weak self] in
                guard let self, historyGeneration == token else { return }
                switch result {
                case .success(let commits):
                    populate(commits)
                    historyStatus.stringValue = commits.isEmpty
                        ? "所选位置还没有提交。"
                        : "展示最近 \(commits.count) 个提交。点选后填入版本，也可直接输入。"
                case .failure(let error):
                    populate([])
                    historyStatus.stringValue = error.localizedDescription
                }
            }
        }
    }

    private func populate(_ commits: [RecentCommit]) {
        for (picker, placeholder) in [(basePicker, "选择起始提交…"), (targetPicker, "选择目标提交…")] {
            picker.removeAllItems()
            picker.addItem(withTitle: placeholder)
            picker.lastItem?.isEnabled = false
            for commit in commits {
                let prefix = commit.id.prefix(12)
                let subject = String(commit.subject.prefix(64))
                picker.addItem(withTitle: "\(prefix) · \(commit.date) · \(subject)")
                picker.lastItem?.representedObject = commit.id
                picker.lastItem?.toolTip = commit.subject
            }
            picker.selectItem(at: 0)
            picker.isEnabled = !commits.isEmpty
        }
        updateMode()
    }

    @objc private func chooseHistory(_ sender: NSPopUpButton) {
        guard let id = sender.selectedItem?.representedObject as? String else { return }
        (sender === basePicker ? base : target).stringValue = id
        sender.selectItem(at: 0)
        invalidateComparison()
    }

    private func invalidateComparison() {
        generation = UUID()
        selectedPatch = UUID()
        analysisTask?.cancel()
        analysisTask = nil
        comparison = nil
        source = nil
        readingSource = false
        report = nil
        analyzeButton.isEnabled = false
        reportButton.isEnabled = false
        saveButton.isEnabled = false
        reviewButton.isEnabled = true
        table.reloadData()
        patch.string = ""
        patch.setAccessibilityLabel("文件差异")
        status.stringValue = "点击“查看变更”以读取所选版本。"
        analysisStatus.stringValue = ""
        sourceButton.isEnabled = branchPicker.isEnabled && selectedBranch() != nil
    }

    func windowWillClose(_ notification: Notification) {
        analysisTask?.cancel()
    }

    @objc private func review() {
        invalidateComparison()
        let token = generation
        let start = base.isEnabled ? base.stringValue : nil
        let end = target.stringValue
        status.stringValue = "正在读取本地提交…"
        reviewButton.isEnabled = false
        DispatchQueue.global(qos: .userInitiated).async { [reader, weak self] in
            let result = Result { try reader.compare(target: end, base: start) }
            DispatchQueue.main.async { [weak self] in
                guard let self, generation == token else { return }
                reviewButton.isEnabled = true
                switch result {
                case .success(let value):
                    comparison = value
                    analyzeButton.isEnabled = !value.files.isEmpty
                    table.reloadData()
                    let baseLabel = value.base.map { String($0.prefix(12)) } ?? "空版本"
                    status.stringValue = "\(baseLabel) → \(value.target.prefix(12)) · \(value.files.count) 个变更文件"
                    if value.files.isEmpty { patch.string = "这两个版本没有文件差异。" }
                    else { table.selectRowIndexes(IndexSet(integer: 0), byExtendingSelection: false) }
                case .failure(let error): status.stringValue = error.localizedDescription
                }
            }
        }
    }

    @objc private func previewBranchSource() {
        guard let branch = selectedBranch() else { return }
        invalidateComparison()
        let token = generation
        readingSource = true
        sourceButton.isEnabled = false
        status.stringValue = "正在读取所选分支已提交的源码…"
        DispatchQueue.global(qos: .userInitiated).async { [reader, weak self] in
            let result = Result { try reader.branchSource(branch) }
            DispatchQueue.main.async { [weak self] in
                guard let self, generation == token else { return }
                readingSource = false
                sourceButton.isEnabled = branchPicker.isEnabled && selectedBranch() != nil
                switch result {
                case .success(let value):
                    source = value
                    status.stringValue = "\(value.branch) · \(value.commit.prefix(12)) · \(value.fileCount) 个源码文件"
                    patch.setAccessibilityLabel("分支源码")
                    patch.string = value.text
                    patch.scrollRangeToVisible(NSRange(location: 0, length: 0))
                    analyzeButton.isEnabled = true
                case .failure(let error):
                    status.stringValue = error.localizedDescription
                }
            }
        }
    }

    @objc private func analyze() {
        let source = source
        let comparison = comparison
        guard (source != nil || comparison?.files.isEmpty == false), analysisTask == nil else { return }
        let token = generation
        analyzeButton.isEnabled = false
        analysisStatus.stringValue = "正在准备审阅内容…"
        analysisTask = Task { @MainActor [weak self, reader, reviewer] in
            do {
                let result: String
                if let source {
                    let summary = "\(source.scope)\n\(source.fileCount) 个源码文件，\(source.text.utf8.count) 字节。"
                    guard await self?.confirmSend(summary: summary, source: true, token: token) == true else { return }
                    result = try await reviewer.report(for: source)
                } else if let comparison {
                    let diff = try await Task.detached { try reader.reviewPatch(comparison) }.value
                    let start = comparison.base.map { String($0.prefix(12)) } ?? "空版本"
                    let summary = "\(start) → \(comparison.target.prefix(12))，\(comparison.files.count) 个文件，\(diff.utf8.count) 字节。"
                    guard await self?.confirmSend(summary: summary, source: false, token: token) == true else { return }
                    result = try await reviewer.report(for: comparison, diff: diff)
                } else {
                    return
                }
                try Task.checkCancellation()
                guard let self, generation == token else { return }
                report = result
                reportButton.isEnabled = true
                saveButton.isEnabled = true
                showReport()
                finishAnalysis("审阅报告已生成。")
            } catch {
                guard let self, generation == token, !Task.isCancelled else { return }
                finishAnalysis(error.localizedDescription)
            }
        }
    }

    @MainActor private func confirmSend(summary: String, source: Bool, token: UUID) async -> Bool {
        guard generation == token, !Task.isCancelled else { return false }
        let alert = NSAlert()
        alert.messageText = source ? "将所选分支源码发送给模型？" : "将所选提交差异发送给模型？"
        let content = source ? "预览中的文件名和源码全文" : "变更文件名、增删内容与相邻代码行"
        alert.informativeText = """
        \(summary)
        \(content)将发送到 360 模型服务（\(CommitReview.host)）。
        发送前请确认这些内容可以对外提供。
        """
        alert.addButton(withTitle: "发送并审阅")
        alert.addButton(withTitle: "取消").keyEquivalent = "\u{1b}"
        let confirmed = await withCheckedContinuation { continuation in
            alert.beginSheetModal(for: window) { response in
                continuation.resume(returning: response == .alertFirstButtonReturn)
            }
        }
        guard generation == token, !Task.isCancelled else { return false }
        if confirmed { analysisStatus.stringValue = "正在等待模型返回审阅报告…" }
        else { finishAnalysis("已取消发送。") }
        return confirmed
    }

    private func finishAnalysis(_ message: String) {
        analysisTask = nil
        analyzeButton.isEnabled = true
        analysisStatus.stringValue = message
    }

    @objc private func showReport() {
        guard let report else { return }
        selectedPatch = UUID()
        table.deselectAll(nil)
        patch.setAccessibilityLabel("代码审阅报告")
        patch.string = report
        patch.scrollRangeToVisible(NSRange(location: 0, length: 0))
    }

    @objc private func saveReport() {
        guard let report, let commit = source?.commit ?? comparison?.target else { return }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [UTType(filenameExtension: "md") ?? .plainText]
        let title = source == nil ? "提交审阅" : "分支源码审阅"
        panel.nameFieldStringValue = "\(title)-\(commit.prefix(12)).md"
        panel.beginSheetModal(for: window) { [weak self] response in
            guard response == .OK, let url = panel.url else { return }
            do {
                try report.write(to: url, atomically: true, encoding: .utf8)
                self?.analysisStatus.stringValue = "审阅报告已保存。"
            } catch {
                self?.analysisStatus.stringValue = "无法保存审阅报告，请检查目标目录。"
            }
        }
    }

    func numberOfRows(in tableView: NSTableView) -> Int { comparison?.files.count ?? 0 }

    func tableView(_ tableView: NSTableView, viewFor column: NSTableColumn?, row: Int) -> NSView? {
        guard let file = comparison?.files[row] else { return nil }
        let values = [
            "path": file.path, "status": file.statusLabel,
            "added": file.added.map(String.init) ?? "—", "removed": file.removed.map(String.init) ?? "—",
        ]
        let text = NSTextField(labelWithString: values[column?.identifier.rawValue ?? ""] ?? "")
        text.lineBreakMode = .byTruncatingMiddle
        text.toolTip = text.stringValue
        return text
    }

    func tableViewSelectionDidChange(_ notification: Notification) {
        selectedPatch = UUID()
        patch.setAccessibilityLabel("文件差异")
        let token = selectedPatch
        guard let comparison, comparison.files.indices.contains(table.selectedRow) else {
            patch.string = ""
            return
        }
        guard let path = comparison.files[table.selectedRow].validPath else {
            patch.string = "文件名不是有效的 UTF-8 文本，无法在应用中打开差异。"
            return
        }
        patch.string = "正在读取文件差异…"
        DispatchQueue.global(qos: .userInitiated).async { [reader, weak self] in
            let result = Result { try reader.patch(comparison, path: path) }
            DispatchQueue.main.async { [weak self] in
                guard let self, selectedPatch == token else { return }
                switch result {
                case .success(let text): patch.string = text.isEmpty ? "没有可显示的文本差异。" : text
                case .failure(let error): patch.string = error.localizedDescription
                }
            }
        }
    }

    @MainActor func checkReviewFlow(_ comparison: CommitComparison) async throws {
        target.stringValue = comparison.target
        reviewButton.performClick(nil)
        try await waitForSmoke("读取所选提交") { analyzeButton.isEnabled }
        analyzeButton.performClick(nil)
        try await waitForSmoke("发送确认") { window.attachedSheet != nil }
        if let sheet = window.attachedSheet { window.endSheet(sheet, returnCode: .alertSecondButtonReturn) }
        try await waitForSmoke("取消发送") { analyzeButton.isEnabled && !saveButton.isEnabled }
        analyzeButton.performClick(nil)
        try await waitForSmoke("再次发送确认") { window.attachedSheet != nil }
        if let sheet = window.attachedSheet { window.endSheet(sheet, returnCode: .alertFirstButtonReturn) }
        try await waitForSmoke("等待审阅结果") { analyzeButton.isEnabled }
        guard reportButton.isEnabled, saveButton.isEnabled, patch.string.contains(comparison.target),
              patch.string.contains("固定文件只修改了一行"), patch.string.contains("fixture-returned-model") else {
            throw smokeFailure(analysisStatus.stringValue)
        }
    }

    @MainActor func checkBranchSourceFlow(_ branch: LocalBranch, commit: String) async throws {
        try await waitForSmoke("读取本地分支") { branchPicker.isEnabled && branches.contains { $0.name == branch.name } }
        guard let index = branches.firstIndex(where: { $0.reference == branch.reference }) else {
            throw smokeFailure("未列出待审阅分支")
        }
        branchPicker.selectItem(at: index + 1)
        selectBranch()
        sourceButton.performClick(nil)
        try await waitForSmoke("预览所选分支源码") { analyzeButton.isEnabled }
        guard source?.commit == commit, patch.string == "文件：calculator.py\ndef total():\n    return 42\n\n" else {
            throw smokeFailure("分支源码或提交编号不符")
        }
        analyzeButton.performClick(nil)
        try await waitForSmoke("确认发送分支源码") { window.attachedSheet != nil }
        if let sheet = window.attachedSheet { window.endSheet(sheet, returnCode: .alertFirstButtonReturn) }
        try await waitForSmoke("等待分支审阅报告") { analyzeButton.isEnabled }
        guard saveButton.isEnabled, patch.string.contains("分支：\(branch.name)"),
              patch.string.contains("提交编号：\(commit)"), patch.string.contains("固定分支源码审阅完成") else {
            throw smokeFailure(analysisStatus.stringValue)
        }
    }

    @MainActor private func waitForSmoke(_ label: String, until ready: () -> Bool) async throws {
        let deadline = ContinuousClock.now + .seconds(8)
        while !ready() {
            guard ContinuousClock.now < deadline else { throw smokeFailure(label) }
            try await Task.sleep(for: .milliseconds(30))
        }
    }

    private func smokeFailure(_ label: String) -> NSError {
        NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: label])
    }
}
