import AppKit
import UniformTypeIdentifiers

struct Finding: Decodable {
    let id: String
    let title: String
    let severity: String
    let description: String

    var severityLabel: String {
        ["critical": "严重", "high": "高危", "medium": "中危", "low": "低危", "info": "信息"][severity] ?? severity
    }
}

struct Snapshot: Decodable {
    struct ReportRecord: Decodable { let findings: [Finding] }
    let record: ReportRecord
    let report: String
}

struct BoardItem {
    let title: String
    let subtitle: String
    let icon: String
    let content: Content

    enum Content {
        case overview
        case findings([Finding])
        case report(String, markdown: Bool)
        case project(UUID)
        case linkedReport(URL)
    }
}

enum BoardTheme: Int {
    case system, light, dark
    static let labels = ["跟随系统", "浅色", "深色"]

    var appearance: NSAppearance? {
        switch self {
        case .system: return nil
        case .light: return NSAppearance(named: .aqua)
        case .dark: return NSAppearance(named: .darkAqua)
        }
    }
}

final class BoardApplication: NSObject, NSApplicationDelegate, NSWindowDelegate,
                              NSTableViewDataSource, NSTableViewDelegate {
    private let smoke = CommandLine.arguments.contains("--self-test")
    private let table = NSTableView()
    private let preferences = UserDefaults.standard
    private let themeKey = "boardTheme"
    private let launchPageKey = "boardLaunchPage"
    private let overviewItem = BoardItem(title: "项目审计流程", subtitle: "从环境构建到经验学习", icon: "square.grid.2x2",
                                         content: .overview)
    private let heading = NSTextField(labelWithString: "")
    private let caption = NSTextField(labelWithString: "")
    private let detail = NSView()
    private var window: NSWindow?
    private var contentPane: NSView?
    private var findingList: FindingList?
    private var items: [BoardItem] = []
    private var exampleItems: [BoardItem] = []
    private var projects: [LocalProject] = []
    private var workspace: Workspace?
    private var reportFiles: [BoardItem] = []
    private var changeWindow: ChangeReviewWindow?
    private var inspectedProject: UUID?
    private var noteEditor: NSTextView?
    private var scanning = false
    private var preview: NSTextView?
    private var overviewRows: [NSView] = []
    private var overviewProjectID: UUID?
    private var overviewSummary: NSTextField?
    private var failed = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            exampleItems = (try? loadExamples()) ?? []
            let directory: URL
            if smoke, let flag = CommandLine.arguments.firstIndex(of: "--self-test"),
               CommandLine.arguments.indices.contains(flag + 1) {
                directory = URL(fileURLWithPath: CommandLine.arguments[flag + 1]).deletingLastPathComponent()
                    .appendingPathComponent("test-workspace")
            } else {
                directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                       appropriateFor: nil, create: true)
                    .appendingPathComponent("dev.mygoldmine.readonly-board")
            }
            let storage = Workspace(file: directory.appendingPathComponent("projects.json"))
            workspace = storage
            projects = try storage.load()
            rebuildItems()
            buildWindow()
            buildMenu()
            guard let window else { return }
            window.makeKeyAndOrderFront(nil)
            if smoke {
                Task { @MainActor in await self.runSmoke() }
            } else {
                NSApp.activate(ignoringOtherApps: true)
            }
        } catch {
            fail("无法读取本机项目记录。")
        }
    }

    private func loadExamples() throws -> [BoardItem] {
        guard let url = Bundle.main.url(forResource: "snapshot", withExtension: "json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        let data = try Data(contentsOf: url)
        let snapshot = try JSONDecoder().decode(Snapshot.self, from: data)
        let parsed = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        guard let record = parsed?["record"] else { throw CocoaError(.fileReadCorruptFile) }
        let recordData = try JSONSerialization.data(withJSONObject: record, options: [.prettyPrinted, .sortedKeys])
        return [
            BoardItem(title: "示例候选问题", subtitle: "随应用附带的示例", icon: "tablecells",
                      content: .findings(snapshot.record.findings)),
            BoardItem(title: "示例审计报告", subtitle: "随应用附带的示例", icon: "doc.text",
                      content: .report(snapshot.report, markdown: true)),
            BoardItem(title: "示例报告数据", subtitle: "随应用附带的示例", icon: "curlybraces",
                      content: .report(String(decoding: recordData, as: UTF8.self), markdown: false)),
        ]
    }

    private func buildWindow() {
        let root = NSView()
        let sidebar = NSVisualEffectView()
        sidebar.material = .sidebar
        sidebar.blendingMode = .behindWindow
        let presentation = NSView()
        contentPane = presentation

        let title = NSTextField(labelWithString: "GoldMine")
        title.font = .systemFont(ofSize: 20, weight: .semibold)
        let subtitle = NSTextField(labelWithString: "本地项目与报告")
        subtitle.textColor = .secondaryLabelColor
        let open = NSButton(title: "打开本地报告…", target: self, action: #selector(openReport))
        open.bezelStyle = .rounded

        let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier("report"))
        column.resizingMask = .autoresizingMask
        table.addTableColumn(column)
        table.headerView = nil
        table.style = .sourceList
        table.rowHeight = 38
        table.delegate = self
        table.dataSource = self
        let list = NSScrollView()
        list.documentView = table
        list.hasVerticalScroller = true
        list.drawsBackground = false
        table.backgroundColor = .clear

        let add = NSButton(title: "添加本地项目…", target: self, action: #selector(chooseProject))
        add.bezelStyle = .rounded
        let settings = NSButton(title: "设置…", target: self, action: #selector(showSettings))
        settings.bezelStyle = .rounded
        settings.image = NSImage(systemSymbolName: "gearshape", accessibilityDescription: nil)
        settings.imagePosition = .imageLeft
        let left = stack([title, subtitle, list, add, open, settings], spacing: 10)
        pin(left, in: sidebar, inset: 16)
        list.widthAnchor.constraint(equalTo: left.widthAnchor).isActive = true

        heading.font = .systemFont(ofSize: 30, weight: .semibold)
        caption.textColor = .secondaryLabelColor
        let separator = NSBox()
        separator.boxType = .separator
        let right = stack([heading, caption, separator, detail], spacing: 12)
        separator.widthAnchor.constraint(equalTo: right.widthAnchor).isActive = true
        pin(right, in: presentation, inset: 24)
        detail.widthAnchor.constraint(equalTo: right.widthAnchor).isActive = true

        let divider = NSBox()
        divider.boxType = .separator
        for view in [sidebar, divider, presentation] {
            view.translatesAutoresizingMaskIntoConstraints = false
            root.addSubview(view)
        }
        NSLayoutConstraint.activate([
            sidebar.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            sidebar.topAnchor.constraint(equalTo: root.topAnchor),
            sidebar.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            sidebar.widthAnchor.constraint(equalToConstant: 248),
            divider.leadingAnchor.constraint(equalTo: sidebar.trailingAnchor),
            divider.topAnchor.constraint(equalTo: root.topAnchor),
            divider.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            divider.widthAnchor.constraint(equalToConstant: 1),
            presentation.leadingAnchor.constraint(equalTo: divider.trailingAnchor),
            presentation.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            presentation.topAnchor.constraint(equalTo: root.topAnchor),
            presentation.bottomAnchor.constraint(equalTo: root.bottomAnchor),
        ])
        let available = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1100, height: 740)
        let width = min(1100, available.width - 40)
        let height = min(740, available.height - 56)
        let frame = NSRect(x: 0, y: 0, width: width, height: height)
        let board = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                             backing: .buffered, defer: false)
        board.contentView = root
        board.contentMinSize = NSSize(width: min(760, width), height: min(490, height))
        board.title = "GoldMine"
        board.delegate = self
        board.center()
        window = board
        applyTheme(BoardTheme(rawValue: preferences.integer(forKey: themeKey)) ?? .system)
        table.reloadData()
        let launchPage = preferences.integer(forKey: launchPageKey)
        selectRow(!smoke && launchPage == 1 && !exampleItems.isEmpty ? 1 : 0)
    }

    private func stack(_ views: [NSView], spacing: CGFloat) -> NSStackView {
        let view = NSStackView(views: views)
        view.orientation = .vertical
        view.alignment = .leading
        view.spacing = spacing
        return view
    }

    private func pin(_ view: NSView, in parent: NSView, inset: CGFloat = 0) {
        view.translatesAutoresizingMaskIntoConstraints = false
        parent.addSubview(view)
        NSLayoutConstraint.activate([
            view.leadingAnchor.constraint(equalTo: parent.leadingAnchor, constant: inset),
            view.trailingAnchor.constraint(equalTo: parent.trailingAnchor, constant: -inset),
            view.topAnchor.constraint(equalTo: parent.topAnchor, constant: inset),
            view.bottomAnchor.constraint(equalTo: parent.bottomAnchor, constant: -inset),
        ])
    }

    func numberOfRows(in tableView: NSTableView) -> Int { items.count }

    func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
        let item = items[row]
        let text = NSTextField(labelWithString: item.title)
        text.lineBreakMode = .byTruncatingMiddle
        let icon = NSImageView()
        icon.image = NSImage(systemSymbolName: item.icon, accessibilityDescription: nil)
        icon.setContentHuggingPriority(.required, for: .horizontal)
        let cell = NSTableCellView()
        let line = NSStackView(views: [icon, text])
        line.spacing = 8
        pin(line, in: cell, inset: 5)
        return cell
    }

    func tableViewSelectionDidChange(_ notification: Notification) {
        guard items.indices.contains(table.selectedRow) else { return }
        let item = items[table.selectedRow]
        heading.stringValue = item.title
        caption.stringValue = item.subtitle
        detail.subviews.forEach { $0.removeFromSuperview() }
        preview = nil
        overviewRows.removeAll()
        overviewSummary = nil
        inspectedProject = nil
        noteEditor = nil
        findingList = nil
        switch item.content {
        case .overview: showOverview()
        case .findings(let entries):
            let list = FindingList(entries)
            findingList = list
            pin(list.view, in: detail)
        case .report(let text, let markdown): showReport(text, markdown: markdown)
        case .project(let id):
            if let project = projects.first(where: { $0.id == id }) { showProject(project) }
        case .linkedReport(let file):
            do { showReport(try readReport(file), markdown: file.pathExtension.lowercased() == "md") }
            catch { showReport("无法读取关联报告。文件可能已经移动或不可访问。", markdown: false) }
        }
    }

    private func showOverview() {
        let selected = projects.firstIndex(where: { $0.id == overviewProjectID }) ?? 0
        let picker = NSPopUpButton()
        picker.setAccessibilityLabel("查看阶段状态的项目")
        for project in projects {
            let slug = projects.filter { $0.title == project.title }.count > 1 ? project.path : project.title
            picker.menu?.addItem(NSMenuItem(title: slug, action: nil, keyEquivalent: ""))
        }
        picker.target = self
        picker.action = #selector(selectOverviewProject(_:))
        if projects.indices.contains(selected) { picker.selectItem(at: selected) }
        let project = projects.indices.contains(selected) ? projects[selected] : nil
        overviewProjectID = project?.id
        let record = project?.stageRecord
        let summary = NSTextField(wrappingLabelWithString: record.map {
            "已导入运行记录 · \($0.project) / \($0.runId) · 完成 \($0.orderedStatuses.filter { $0 == "已完成" }.count) / \(StageRecord.stages.count)"
        } ?? (project == nil ? "添加本地项目后，可导入该项目的审计运行记录。" : "此项目尚无运行记录。可导入服务器看板保存的记录。"))
        overviewSummary = summary
        summary.font = .monospacedDigitSystemFont(ofSize: 15, weight: .medium)
        summary.textColor = .secondaryLabelColor
        let statuses = record?.orderedStatuses
        let cards = StageRecord.stages.enumerated().map { index, stage -> NSView in
            let number = NSTextField(labelWithString: String(format: "%02d", index + 1))
            number.font = .monospacedDigitSystemFont(ofSize: 12, weight: .medium)
            number.textColor = .secondaryLabelColor
            let title = NSTextField(wrappingLabelWithString: stage.1)
            title.font = .systemFont(ofSize: 15, weight: .semibold)
            let status = NSTextField(labelWithString: statuses?[index] ?? "无记录")
            status.textColor = status.stringValue == "受阻" ? .systemOrange : .secondaryLabelColor
            let card = NSBox()
            card.boxType = .custom
            card.cornerRadius = 9
            card.borderColor = .separatorColor
            card.fillColor = .controlBackgroundColor
            let body = stack([number, title, status], spacing: 5)
            card.contentView?.addSubview(body)
            body.translatesAutoresizingMaskIntoConstraints = false
            if let interior = card.contentView {
                NSLayoutConstraint.activate([
                    body.topAnchor.constraint(equalTo: interior.topAnchor, constant: 10),
                    body.leadingAnchor.constraint(equalTo: interior.leadingAnchor, constant: 12),
                    body.trailingAnchor.constraint(equalTo: interior.trailingAnchor, constant: -12),
                    body.bottomAnchor.constraint(lessThanOrEqualTo: interior.bottomAnchor, constant: -10),
                ])
            }
            card.heightAnchor.constraint(equalToConstant: 91).isActive = true
            return card
        }
        overviewRows = cards
        let rows = stride(from: 0, to: cards.count, by: 4).map { start -> NSStackView in
            let row = NSStackView(views: Array(cards[start..<min(start + 4, cards.count)]))
            row.spacing = 10
            row.alignment = .top
            row.distribution = .fillEqually
            return row
        }
        let importButton = NSButton(title: "导入阶段记录…", target: self, action: #selector(chooseStageRecord))
        let actions = NSStackView(views: [picker, importButton])
        actions.spacing = 8
        actions.isHidden = project == nil
        let workflow = NSTextField(wrappingLabelWithString: "每轮项目审计按以下 8 个节点推进。前置条件不足时，相应节点记为“已跳过”。")
        let note = NSTextField(wrappingLabelWithString: "审计由服务器执行。这里显示导入时的节点状态。")
        note.textColor = .secondaryLabelColor
        let body = stack([actions, summary, workflow] + rows + [note, NSView()], spacing: 14)
        pin(body, in: detail)
        for row in rows { row.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true }
        note.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true
        workflow.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true
        summary.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true
        picker.widthAnchor.constraint(lessThanOrEqualToConstant: 250).isActive = true
    }

    @objc private func selectOverviewProject(_ sender: NSPopUpButton) {
        guard projects.indices.contains(sender.indexOfSelectedItem) else { return }
        overviewProjectID = projects[sender.indexOfSelectedItem].id
        selectRow(0)
    }

    @objc private func showProjectStages() {
        overviewProjectID = inspectedProject
        selectRow(0)
    }

    @objc private func chooseStageRecord() {
        guard let window, let id = overviewProjectID else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        panel.beginSheetModal(for: window) { [weak self] result in
            guard let self, result == .OK, let file = panel.url else { return }
            do { try self.importStageRecord(file, to: id) }
            catch { self.showError("无法导入阶段记录。请选择包含八个有效阶段的项目运行数据。") }
        }
    }

    private func importStageRecord(_ file: URL, to id: UUID) throws {
        let record = try StageRecord.read(readReport(file))
        guard let index = projects.firstIndex(where: { $0.id == id }) else { return }
        var next = projects
        next[index].stageRecord = record
        try updateWorkspace(next)
        overviewProjectID = id
        selectRow(0)
    }

    private func showReport(_ text: String, markdown: Bool) {
        let scroll = NSTextView.scrollableTextView()
        guard let view = scroll.documentView as? NSTextView else { return }
        view.isEditable = false
        view.isAutomaticLinkDetectionEnabled = false
        view.textContainerInset = NSSize(width: 12, height: 12)
        view.font = markdown ? .systemFont(ofSize: 15) : .monospacedSystemFont(ofSize: 13, weight: .regular)
        view.string = text
        preview = view
        pin(scroll, in: detail)
    }

    private func buildMenu() {
        let menu = NSMenu()
        let app = NSMenu()
        let file = NSMenu(title: "文件")
        let a = NSMenuItem()
        a.submenu = app
        menu.addItem(a)
        let f = NSMenuItem(title: "文件", action: nil, keyEquivalent: "")
        f.submenu = file
        menu.addItem(f)
        let preferencesItem = app.addItem(withTitle: "设置…", action: #selector(showSettings), keyEquivalent: ",")
        preferencesItem.target = self
        app.addItem(.separator())
        app.addItem(withTitle: "退出 GoldMine", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let open = file.addItem(withTitle: "打开本地报告…", action: #selector(openReport), keyEquivalent: "o")
        open.target = self
        let add = file.addItem(withTitle: "添加本地项目…", action: #selector(chooseProject), keyEquivalent: "i")
        add.target = self
        NSApp.mainMenu = menu
    }

    private func applyTheme(_ theme: BoardTheme) {
        window?.appearance = theme.appearance
    }

    @objc private func showSettings() {
        guard let window, window.attachedSheet == nil else { return }
        let dialog = NSAlert()
        dialog.messageText = "设置"
        dialog.informativeText = "这些设置仅用于这台 Mac 上的 GoldMine。"
        dialog.addButton(withTitle: "应用")
        dialog.addButton(withTitle: "取消")

        let theme = NSPopUpButton()
        theme.addItems(withTitles: BoardTheme.labels)
        theme.selectItem(at: (BoardTheme(rawValue: preferences.integer(forKey: themeKey)) ?? .system).rawValue)
        theme.setAccessibilityLabel("外观")
        let landing = NSPopUpButton()
        landing.addItem(withTitle: overviewItem.title)
        if let firstExample = exampleItems.first { landing.addItem(withTitle: firstExample.title) }
        let landingValue = preferences.integer(forKey: launchPageKey)
        landing.selectItem(at: (0..<landing.numberOfItems).contains(landingValue) ? landingValue : 0)
        landing.setAccessibilityLabel("启动页")
        let location = NSTextField(wrappingLabelWithString:
            "项目数据位置：\n" + (workspace?.file.deletingLastPathComponent().path ?? "尚未建立"))
        location.textColor = .secondaryLabelColor
        location.isSelectable = true
        let dependency = NSTextField(wrappingLabelWithString: MacDependencies.selectedGit() != nil
            ? "代码变更：系统版本工具可用。"
            : "代码变更：缺少苹果命令行工具。项目和报告仍可打开。")
        dependency.textColor = .secondaryLabelColor
        let preferencesView = NSView(frame: NSRect(x: 0, y: 0, width: 360, height: 174))
        let rows = [
            NSStackView(views: [NSTextField(labelWithString: "外观"), theme]),
            NSStackView(views: [NSTextField(labelWithString: "启动页"), landing]),
        ]
        rows.forEach { $0.spacing = 12 }
        let form = stack(rows + [location, dependency], spacing: 12)
        pin(form, in: preferencesView)
        location.widthAnchor.constraint(equalTo: form.widthAnchor).isActive = true
        dependency.widthAnchor.constraint(equalTo: form.widthAnchor).isActive = true
        dialog.accessoryView = preferencesView
        dialog.beginSheetModal(for: window) { [weak self] response in
            guard let self, response == .alertFirstButtonReturn,
                  let appearance = BoardTheme(rawValue: theme.indexOfSelectedItem) else { return }
            self.preferences.set(appearance.rawValue, forKey: self.themeKey)
            self.preferences.set(landing.indexOfSelectedItem, forKey: self.launchPageKey)
            self.applyTheme(appearance)
        }
    }

    @objc private func openReport() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.allowedContentTypes = [.plainText, .json, .init(filenameExtension: "md") ?? .plainText]
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            try addReport(url)
        } catch {
            let alert = NSAlert()
            alert.messageText = "无法读取报告"
            alert.informativeText = "请选择不超过 5 MiB 的 UTF-8 文本、Markdown 或 JSON 文件。"
            alert.runModal()
        }
    }

    private func readReport(_ url: URL) throws -> String {
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        guard values.isRegularFile == true, values.isSymbolicLink != true else {
            throw CocoaError(.fileReadUnsupportedScheme)
        }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let limit = 5 * 1024 * 1024
        let data = try handle.read(upToCount: limit + 1) ?? Data()
        guard data.count <= limit, let text = String(data: data, encoding: .utf8) else {
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
        return text
    }

    private func addReport(_ url: URL) throws {
        let text = try readReport(url)
        reportFiles.append(BoardItem(title: url.lastPathComponent, subtitle: "本地文件", icon: "doc.text",
                                     content: .report(text, markdown: url.pathExtension.lowercased() == "md")))
        rebuildItems()
        selectRow(items.count - 1)
    }

    private func rebuildItems() {
        items = [overviewItem] + exampleItems
        for project in projects {
            items.append(BoardItem(title: project.title, subtitle: project.path, icon: "folder",
                                   content: .project(project.id)))
            for path in project.reportPaths {
                let url = URL(fileURLWithPath: path)
                items.append(BoardItem(title: "  " + url.lastPathComponent, subtitle: "关联报告 · " + project.title,
                                       icon: "doc.text", content: .linkedReport(url)))
            }
        }
        items.append(contentsOf: reportFiles)
        table.reloadData()
    }

    private func selectRow(_ row: Int) {
        table.selectRowIndexes(IndexSet(integer: row), byExtendingSelection: false)
        table.scrollRowToVisible(row)
        tableViewSelectionDidChange(Notification(name: NSTableView.selectionDidChangeNotification))
    }

    private func selectProject(_ id: UUID) {
        guard let index = items.firstIndex(where: {
            if case .project(let candidate) = $0.content { return candidate == id }
            return false
        }) else { return }
        selectRow(index)
    }

    private func updateWorkspace(_ next: [LocalProject]) throws {
        guard let workspace else { throw CocoaError(.fileWriteUnknown) }
        try workspace.save(next)
        projects = next
        rebuildItems()
    }

    private func recordProject(_ url: URL, inventory: FileInventory) throws {
        let path = url.standardizedFileURL.path
        var next = projects
        let id: UUID
        if let index = next.firstIndex(where: { $0.path == path }) {
            next[index].inventory = inventory
            id = next[index].id
        } else {
            id = UUID()
            next.append(LocalProject(id: id, path: path, inventory: inventory))
        }
        try updateWorkspace(next)
        selectProject(id)
    }

    @objc private func chooseProject() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        guard !scanning, panel.runModal() == .OK, let url = panel.url else { return }
        scanProject(url)
    }

    private func scanProject(_ url: URL) {
        guard !scanning else { return }
        scanning = true
        caption.stringValue = "正在清点：" + url.lastPathComponent
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let result = Result { try FileInventory.scan(url) }
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.scanning = false
                do { try self.recordProject(url, inventory: result.get()) }
                catch {
                    self.tableViewSelectionDidChange(Notification(name: NSTableView.selectionDidChangeNotification))
                    self.showError("无法读取项目目录或保存项目记录。")
                }
            }
        }
    }

    private func showProject(_ project: LocalProject) {
        inspectedProject = project.id
        let count = project.inventory.fileCount
        let summary = NSTextField(wrappingLabelWithString: "已统计 \(count) 个文件，展示 \(project.inventory.files.count) 条。"
            + (project.inventory.complete ? "" : "清点未覆盖全部条目：达到上限或部分目录无法读取。"))
        let tools = NSStackView(views: [
            NSButton(title: "重新清点", target: self, action: #selector(rescanProject)),
            NSButton(title: "查看代码变更…", target: self, action: #selector(showChangeReview)),
            NSButton(title: "查看阶段状态", target: self, action: #selector(showProjectStages)),
            NSButton(title: "关联本地报告…", target: self, action: #selector(attachReport)),
        ])
        tools.spacing = 10
        let notes = NSTextView.scrollableTextView()
        if let editor = notes.documentView as? NSTextView {
            editor.string = project.note
            editor.isRichText = false
            editor.font = .systemFont(ofSize: 14)
            editor.setAccessibilityLabel("项目备注")
            noteEditor = editor
        }
        let files = NSTextView.scrollableTextView()
        if let list = files.documentView as? NSTextView {
            list.isEditable = false
            list.font = .monospacedSystemFont(ofSize: 13, weight: .regular)
            list.string = project.inventory.files.joined(separator: "\n")
            list.setAccessibilityLabel("文件清单")
        }
        let panel = stack([
            summary, tools, NSTextField(labelWithString: "项目备注"), notes,
            NSButton(title: "保存备注", target: self, action: #selector(saveProjectNote)),
            NSTextField(labelWithString: "文件清单"), files,
        ], spacing: 8)
        pin(panel, in: detail)
        notes.heightAnchor.constraint(equalToConstant: 70).isActive = true
        for view in [summary, notes, files] {
            view.widthAnchor.constraint(equalTo: panel.widthAnchor).isActive = true
        }
    }

    @objc private func showChangeReview() {
        guard let project = projects.first(where: { $0.id == inspectedProject }) else { return }
        changeWindow?.window.close()
        let reviewer = smoke
            ? CommitReview(session: CommitReview.makeSession(protocolClasses: [ReviewFixtureProtocol.self]),
                           loadKey: { "fixture-only" })
            : CommitReview()
        let review = ChangeReviewWindow(project: project, reviewer: reviewer)
        changeWindow = review
        review.window.makeKeyAndOrderFront(nil)
    }

    @objc private func rescanProject() {
        guard let project = projects.first(where: { $0.id == inspectedProject }) else { return }
        scanProject(URL(fileURLWithPath: project.path))
    }

    @objc private func saveProjectNote() {
        guard let id = inspectedProject, let note = noteEditor?.string else { return }
        do { try storeNote(note, for: id) }
        catch { showError("无法保存项目备注。") }
    }

    private func storeNote(_ note: String, for id: UUID) throws {
        guard note.utf8.count <= 65_536, let index = projects.firstIndex(where: { $0.id == id }) else {
            throw CocoaError(.fileWriteUnknown)
        }
        var next = projects
        next[index].note = note
        try updateWorkspace(next)
        selectProject(id)
    }

    @objc private func attachReport() {
        guard let id = inspectedProject else { return }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowedContentTypes = [.plainText, .json, .init(filenameExtension: "md") ?? .plainText]
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do { try linkReport(url, to: id) }
        catch { showError("无法读取报告或保存关联。") }
    }

    private func linkReport(_ url: URL, to id: UUID) throws {
        guard let index = projects.firstIndex(where: { $0.id == id }) else { return }
        _ = try readReport(url)
        let path = url.standardizedFileURL.path
        var next = projects
        if !next[index].reportPaths.contains(path) {
            next[index].reportPaths.append(path)
            try updateWorkspace(next)
        }
        selectProject(id)
    }

    private func showError(_ message: String) {
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
    }

    @MainActor private func runSmoke() async {
        do {
            guard window?.isVisible == true, heading.stringValue == "项目审计流程",
                  overviewRows.count == 8,
                  overviewSummary?.stringValue == "添加本地项目后，可导入该项目的审计运行记录。",
                  let pane = contentPane, pane.bounds.width >= 445 else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "窗口与阶段概览"])
            }
            let activeAppearance = window?.appearance
            applyTheme(.dark)
            guard window?.appearance?.name == .darkAqua else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "深色外观"])
            }
            window?.appearance = activeAppearance
            selectRow(1)
            guard let findings = findingList, findings.visibleCount == 1 else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "候选问题表"])
            }
            findings.search.stringValue = "没有对应项目"
            findings.controlTextDidChange(Notification(name: NSControl.textDidChangeNotification))
            guard findings.visibleCount == 0 else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "候选搜索"])
            }
            selectRow(2)
            guard preview?.string.contains("固定展示记录") == true,
                  let index = CommandLine.arguments.firstIndex(of: "--self-test"),
                  CommandLine.arguments.indices.contains(index + 1) else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "示例报告"])
            }
            try addReport(URL(fileURLWithPath: CommandLine.arguments[index + 1]))
            guard table.numberOfRows == exampleItems.count + 2, preview?.isEditable == false,
                  preview?.string == "# 本地报告\n\n固定验证文字。\n" else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "本地报告"])
            }
            let report = URL(fileURLWithPath: CommandLine.arguments[index + 1])
            let folder = report.deletingLastPathComponent().appendingPathComponent("project")
            let inventory = try FileInventory.scan(folder)
            guard inventory.complete, inventory.fileCount == 1, inventory.files == ["main.txt"] else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "文件清单"])
            }
            try recordProject(folder, inventory: inventory)
            guard let project = projects.first, inspectedProject == project.id, noteEditor != nil else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "项目视图"])
            }
            showProjectStages()
            guard overviewSummary?.stringValue.hasPrefix("此项目尚无运行记录。") == true else {
                throw CocoaError(.fileReadCorruptFile)
            }
            let pipeline = report.deletingLastPathComponent().appendingPathComponent("pipeline.json")
            try importStageRecord(pipeline, to: project.id)
            guard overviewSummary?.stringValue.contains("fixture-project / fixture-run") == true,
                  try workspace?.load().first?.stageRecord?.orderedStatuses.first == "已完成" else {
                throw CocoaError(.fileReadCorruptFile)
            }
            print("项目阶段空状态、导入和持久化检查通过。")
            try storeNote("固定项目备注", for: project.id)
            try linkReport(report, to: project.id)
            let saved = try workspace?.load()
            guard saved?.first?.note == "固定项目备注", saved?.first?.reportPaths == [report.standardizedFileURL.path] else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "项目记录重读"])
            }
            selectRow(exampleItems.count + 2)
            guard preview?.string.contains("固定验证文字") == true else {
                throw NSError(domain: "GoldMineSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: "关联报告"])
            }
            guard MacDependencies.selectedGit() != nil, MacDependencies.git(in: folder) == nil else {
                throw NSError(domain: "GoldMineSmoke", code: 1,
                              userInfo: [NSLocalizedDescriptionKey: "系统版本工具检测不符"])
            }
            let git = GitChanges(root: folder)
            let comparison = try git.compare(target: "HEAD")
            let history = try git.recentCommits()
            let branches = try git.localBranches()
            guard let olderBranch = branches.first(where: { $0.name == "older-history" }),
                  branches.filter(\.current).count == 1,
                  try git.recentCommits(branch: olderBranch).map(\.subject) == ["initial fixture"] else {
                throw NSError(domain: "GoldMineSmoke", code: 1,
                              userInfo: [NSLocalizedDescriptionKey: "本地分支历史不符"])
            }
            let explicit = try git.compare(target: "HEAD", base: "HEAD~1")
            let initial = try git.compare(target: "HEAD~1")
            let diff = try git.patch(comparison, path: "main.txt")
            guard history.count == 2, history.map(\.subject) == ["updated fixture", "initial fixture"],
                  history[0].id == comparison.target, history[1].id == comparison.base,
                  comparison.target == explicit.target, comparison.base == explicit.base,
                  initial.base == nil, initial.files.first?.status == "A",
                  comparison.files.count == 1, comparison.files.first?.path == "main.txt",
                  comparison.files.first?.added == 1, comparison.files.first?.removed == 1,
                  diff.contains("-初始项目文件"), diff.contains("+固定项目文件") else {
                throw NSError(domain: "GoldMineSmoke", code: 1,
                              userInfo: [NSLocalizedDescriptionKey: "提交范围或文件差异不符"])
            }
            do {
                _ = try git.compare(target: "--help")
                throw NSError(domain: "GoldMineSmoke", code: 1,
                              userInfo: [NSLocalizedDescriptionKey: "无效提交没有被拒绝"])
            } catch ChangeReviewError.invalidRevision { }
            selectProject(project.id)
            showChangeReview()
            guard let changeWindow, changeWindow.window.isVisible else {
                throw NSError(domain: "GoldMineSmoke", code: 1,
                              userInfo: [NSLocalizedDescriptionKey: "无法打开代码变更窗口"])
            }
            try await changeWindow.checkReviewFlow(comparison)
            guard ReviewFixtureProtocol.requestCount == 1 else {
                throw NSError(domain: "GoldMineSmoke", code: 1,
                              userInfo: [NSLocalizedDescriptionKey: "确认发送应只产生一次请求"])
            }
            guard let sourceBranch = branches.first(where: { $0.name == "source-review" }),
                  let sourceCommit = try git.recentCommits(branch: sourceBranch).first?.id else {
                throw CocoaError(.fileReadCorruptFile)
            }
            try await changeWindow.checkBranchSourceFlow(sourceBranch, commit: sourceCommit)
            guard ReviewFixtureProtocol.requestCount == 2 else { throw CocoaError(.fileReadCorruptFile) }
            changeWindow.window.close()
            print("单分支源码预览、发送确认和报告范围检查通过。")
            print("提交选择、发送确认和原生审阅报告检查通过（固定模型响应）。")
            print("提交、版本比较及文件差异检查通过。")
            print("原生窗口、示例报告和本地报告检查通过。")
            print("项目导入、文件清点、报告关联和备注保存检查通过。")
            window?.performClose(nil)
        } catch {
            fail("原生看板自检失败：\(error.localizedDescription)")
        }
    }

    func windowWillClose(_ notification: Notification) { NSApp.terminate(nil) }

    private func fail(_ message: String) {
        failed = true
        if smoke {
            FileHandle.standardError.write(Data((message + "\n").utf8))
        } else {
            let alert = NSAlert()
            alert.messageText = message
            alert.runModal()
        }
        NSApp.terminate(nil)
    }

    func applicationWillTerminate(_ notification: Notification) {
        if failed { exit(1) }
    }
}

private final class ReviewFixtureProtocol: URLProtocol {
    private static let countLock = NSLock()
    private static var count = 0
    static var requestCount: Int { countLock.withLock { count } }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        Self.countLock.withLock { Self.count += 1 }
        let body: Data?
        if let data = request.httpBody {
            body = data
        } else if let stream = request.httpBodyStream {
            stream.open()
            defer { stream.close() }
            var data = Data()
            var buffer = [UInt8](repeating: 0, count: 4096)
            var count = stream.read(&buffer, maxLength: buffer.count)
            while count > 0 {
                data.append(contentsOf: buffer.prefix(count))
                count = stream.read(&buffer, maxLength: buffer.count)
            }
            body = count == 0 ? data : nil
        } else {
            body = nil
        }
        let payload = body.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
        let messages = payload?["messages"] as? [[String: String]]
        let input = messages?.last?["content"] ?? ""
        let sourceReview = input.hasPrefix("分支：source-review\n提交编号：")
        let expectedSource = "\n\n文件：calculator.py\ndef total():\n    return 42\n\n"
        let validInput = sourceReview
            ? input.hasSuffix(expectedSource) && input.components(separatedBy: "\n\n").count == 3
            : input.contains("diff --git a/main.txt b/main.txt") &&
                input.contains("-初始项目文件") && input.contains("+固定项目文件") &&
                !input.contains("隐藏文件") && !input.contains("external-report.md")
        guard let url = request.url, url.absoluteString == "https://api.360.cn/v1/chat/completions",
              request.httpMethod == "POST", request.value(forHTTPHeaderField: "Authorization") == "Bearer fixture-only",
              payload?["model"] as? String == CommitReview.model, payload?["tools"] == nil, validInput else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
                                       headerFields: ["Content-Type": "application/json"])!
        let json = """
        {"model":"fixture-returned-model","choices":[{"finish_reason":"stop","message":{"content":"\(sourceReview ? "固定分支源码审阅完成。" : "固定文件只修改了一行。")"}}]}
        """
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(json.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}

let app = NSApplication.shared
let delegate = BoardApplication()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
