import AppKit
import UniformTypeIdentifiers

struct Stage: Decodable {
    let name: String
    let status: String
}

struct Snapshot: Decodable {
    let overview: [Stage]
    let report: String
}

struct BoardItem {
    let title: String
    let subtitle: String
    let icon: String
    let content: Content

    enum Content {
        case overview([Stage])
        case report(String, markdown: Bool)
    }
}

final class BoardApplication: NSObject, NSApplicationDelegate, NSWindowDelegate,
                              NSTableViewDataSource, NSTableViewDelegate {
    private let smoke = CommandLine.arguments.contains("--self-test")
    private let table = NSTableView()
    private let heading = NSTextField(labelWithString: "")
    private let caption = NSTextField(labelWithString: "")
    private let detail = NSView()
    private var window: NSWindow?
    private var items: [BoardItem] = []
    private var preview: NSTextView?
    private var overviewRows: [NSView] = []
    private var failed = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            try loadSample()
            buildWindow()
            buildMenu()
            guard let window else { return }
            window.makeKeyAndOrderFront(nil)
            if smoke {
                DispatchQueue.main.async { self.runSmoke() }
            } else {
                NSApp.activate(ignoringOtherApps: true)
            }
        } catch {
            fail("无法加载应用内的示例报告。")
        }
    }

    private func loadSample() throws {
        guard let url = Bundle.main.url(forResource: "snapshot", withExtension: "json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        let data = try Data(contentsOf: url)
        let snapshot = try JSONDecoder().decode(Snapshot.self, from: data)
        let parsed = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        guard let record = parsed?["record"] else { throw CocoaError(.fileReadCorruptFile) }
        let recordData = try JSONSerialization.data(withJSONObject: record, options: [.prettyPrinted, .sortedKeys])
        items = [
            BoardItem(title: "阶段概览", subtitle: "内置演示 · 八个阶段", icon: "square.grid.2x2",
                      content: .overview(snapshot.overview)),
            BoardItem(title: "审计报告", subtitle: "内置演示 · Markdown", icon: "doc.text",
                      content: .report(snapshot.report, markdown: true)),
            BoardItem(title: "报告数据", subtitle: "内置演示 · JSON", icon: "curlybraces",
                      content: .report(String(decoding: recordData, as: UTF8.self), markdown: false)),
        ]
    }

    private func buildWindow() {
        let split = NSSplitViewController()
        let sidebar = NSViewController()
        sidebar.view = NSView()
        let presentation = NSViewController()
        presentation.view = NSView()

        let title = NSTextField(labelWithString: "GoldMine")
        title.font = .systemFont(ofSize: 20, weight: .semibold)
        let subtitle = NSTextField(labelWithString: "只读报告看板")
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

        let left = stack([title, subtitle, list, open], spacing: 10)
        pin(left, in: sidebar.view, inset: 16)
        list.widthAnchor.constraint(equalTo: left.widthAnchor).isActive = true

        heading.font = .systemFont(ofSize: 30, weight: .semibold)
        caption.textColor = .secondaryLabelColor
        let separator = NSBox()
        separator.boxType = .separator
        let right = stack([heading, caption, separator, detail], spacing: 12)
        separator.widthAnchor.constraint(equalTo: right.widthAnchor).isActive = true
        pin(right, in: presentation.view, inset: 24)
        detail.widthAnchor.constraint(equalTo: right.widthAnchor).isActive = true

        let sideItem = NSSplitViewItem(sidebarWithViewController: sidebar)
        sideItem.minimumThickness = 210
        sideItem.maximumThickness = 320
        split.addSplitViewItem(sideItem)
        split.addSplitViewItem(NSSplitViewItem(viewController: presentation))
        let board = NSWindow(contentViewController: split)
        board.setContentSize(NSSize(width: 1000, height: 665))
        board.contentMinSize = NSSize(width: 700, height: 450)
        board.title = "GoldMine 只读看板"
        board.delegate = self
        board.center()
        window = board
        table.selectRowIndexes(IndexSet(integer: 0), byExtendingSelection: false)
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
        switch item.content {
        case .overview(let stages): showOverview(stages)
        case .report(let text, let markdown): showReport(text, markdown: markdown)
        }
    }

    private func showOverview(_ stages: [Stage]) {
        let panel = NSScrollView()
        panel.hasVerticalScroller = true
        panel.drawsBackground = false
        let document = NSView()
        panel.documentView = document
        let rows = stages.enumerated().map { index, stage in
            let number = NSTextField(labelWithString: String(format: "%02d", index + 1))
            number.font = .monospacedDigitSystemFont(ofSize: 13, weight: .medium)
            number.textColor = .secondaryLabelColor
            let title = NSTextField(labelWithString: stage.name)
            title.font = .systemFont(ofSize: 15, weight: .medium)
            let status = NSTextField(labelWithString: stage.status)
            status.textColor = stage.status == "受阻" ? .systemOrange : .secondaryLabelColor
            let row = NSStackView(views: [number, title, NSView(), status])
            row.spacing = 14
            row.alignment = .centerY
            row.heightAnchor.constraint(greaterThanOrEqualToConstant: 37).isActive = true
            return row
        }
        overviewRows = rows
        let stageList = stack(rows, spacing: 4)
        pin(stageList, in: document, inset: 8)
        document.widthAnchor.constraint(equalTo: panel.contentView.widthAnchor).isActive = true
        for row in rows { row.widthAnchor.constraint(equalTo: stageList.widthAnchor).isActive = true }
        pin(panel, in: detail)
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
        app.addItem(withTitle: "退出 GoldMine", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let open = file.addItem(withTitle: "打开本地报告…", action: #selector(openReport), keyEquivalent: "o")
        open.target = self
        NSApp.mainMenu = menu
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

    private func addReport(_ url: URL) throws {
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
        items.append(BoardItem(title: url.lastPathComponent, subtitle: "本地文件", icon: "doc.text",
                               content: .report(text, markdown: url.pathExtension.lowercased() == "md")))
        table.reloadData()
        let index = items.count - 1
        table.selectRowIndexes(IndexSet(integer: index), byExtendingSelection: false)
        table.scrollRowToVisible(index)
    }

    private func runSmoke() {
        do {
            guard window?.isVisible == true, overviewRows.count == 8 else {
                throw CocoaError(.fileReadCorruptFile)
            }
            table.selectRowIndexes(IndexSet(integer: 1), byExtendingSelection: false)
            guard preview?.string.contains("固定展示记录") == true,
                  let index = CommandLine.arguments.firstIndex(of: "--self-test"),
                  CommandLine.arguments.indices.contains(index + 1) else {
                throw CocoaError(.fileReadCorruptFile)
            }
            try addReport(URL(fileURLWithPath: CommandLine.arguments[index + 1]))
            guard table.numberOfRows == 4, preview?.isEditable == false,
                  preview?.string == "# 本地报告\n\n固定验证文字。\n" else {
                throw CocoaError(.fileReadCorruptFile)
            }
            print("原生窗口、示例报告和本地报告检查通过。")
            window?.performClose(nil)
        } catch {
            fail("原生看板自检失败。")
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

let app = NSApplication.shared
let delegate = BoardApplication()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
