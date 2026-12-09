import AppKit

final class ChangeReviewWindow: NSObject, NSTableViewDataSource, NSTableViewDelegate {
    let window: NSWindow
    private let reader: GitChanges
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
    private let status = NSTextField(wrappingLabelWithString: "输入本地提交编号、分支或标签。")
    private let table = NSTableView()
    private let patch: NSTextView
    private var comparison: CommitComparison?
    private var generation = UUID()
    private var selectedPatch = UUID()
    private lazy var reviewButton = NSButton(title: "查看变更", target: self, action: #selector(review))

    init(project: LocalProject) {
        reader = GitChanges(root: URL(fileURLWithPath: project.path))
        let editor = NSTextView.scrollableTextView()
        patch = editor.documentView as! NSTextView
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 960, height: 620),
                          styleMask: [.titled, .closable, .resizable, .miniaturizable],
                          backing: .buffered, defer: false)
        super.init()
        window.title = "代码变更 · " + project.title
        window.isReleasedWhenClosed = false
        window.minSize = NSSize(width: 720, height: 480)
        mode.addItems(withTitles: ["单个提交", "比较两个版本"])
        mode.target = self
        mode.action = #selector(updateMode)
        base.setAccessibilityLabel("起始版本")
        target.setAccessibilityLabel("目标提交或版本")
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
        let branchControls = NSStackView(views: [
            NSTextField(labelWithString: "提交来源"), branchPicker, refresh,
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

        let layout = NSStackView(views: [controls, branchControls, picks, historyStatus, status, files, editor])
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
        for view in [controls, branchControls, picks, historyStatus, status, files, editor] {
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

    @objc private func updateMode() {
        base.isEnabled = mode.indexOfSelectedItem == 1
        basePicker.isEnabled = base.isEnabled && basePicker.numberOfItems > 1
    }

    @objc private func refreshBranches() {
        let previous = selectedBranch()?.reference
        let token = UUID()
        historyGeneration = token
        branchPicker.isEnabled = false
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
    }


    @objc private func review() {
        let token = UUID()
        generation = token
        selectedPatch = UUID()
        let start = base.isEnabled ? base.stringValue : nil
        let end = target.stringValue
        comparison = nil
        table.reloadData()
        patch.string = ""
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
}
