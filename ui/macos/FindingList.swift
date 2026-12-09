import AppKit

final class FindingList: NSObject, NSTableViewDataSource, NSTableViewDelegate, NSSearchFieldDelegate {
    let view = NSView()
    let search = NSSearchField()
    private let entries: [Finding]
    private var visible: [Finding]
    private let table = NSTableView()
    private let detail = NSTextField(wrappingLabelWithString: "")
    private let filter = NSPopUpButton()
    var visibleCount: Int { visible.count }

    init(_ entries: [Finding]) {
        self.entries = entries
        self.visible = entries
        super.init()
        search.placeholderString = "搜索编号、标题或描述"
        search.delegate = self
        filter.addItems(withTitles: ["全部严重度", "严重", "高危", "中危", "低危", "信息"])
        filter.target = self
        filter.action = #selector(filterChanged)
        let tools = NSStackView(views: [search, filter])
        tools.spacing = 10

        for (id, title, width) in [("id", "编号", 85.0), ("severity", "严重度", 95.0), ("title", "标题", 230.0)] {
            let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier(id))
            column.title = title
            column.width = width
            column.resizingMask = id == "title" ? .autoresizingMask : .userResizingMask
            table.addTableColumn(column)
        }
        table.usesAlternatingRowBackgroundColors = true
        table.columnAutoresizingStyle = .lastColumnOnlyAutoresizingStyle
        table.dataSource = self
        table.delegate = self
        let scroll = NSScrollView()
        scroll.documentView = table
        scroll.hasVerticalScroller = true
        scroll.borderType = .bezelBorder

        detail.textColor = .secondaryLabelColor
        let stack = NSStackView(views: [tools, scroll, detail])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            stack.topAnchor.constraint(equalTo: view.topAnchor),
            stack.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            tools.widthAnchor.constraint(equalTo: stack.widthAnchor),
            scroll.widthAnchor.constraint(equalTo: stack.widthAnchor),
            detail.widthAnchor.constraint(equalTo: stack.widthAnchor),
        ])
        filterChanged()
    }

    @objc private func filterChanged() {
        let query = search.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        let severity = filter.indexOfSelectedItem == 0 ? nil : filter.titleOfSelectedItem
        visible = entries.filter {
            (severity == nil || $0.severityLabel == severity)
                && (query.isEmpty || [$0.id, $0.title, $0.description].contains { $0.localizedCaseInsensitiveContains(query) })
        }
        table.reloadData()
        if visible.isEmpty {
            detail.stringValue = "没有符合当前筛选的候选问题。"
        } else {
            table.selectRowIndexes(IndexSet(integer: 0), byExtendingSelection: false)
            detail.stringValue = visible[0].description
        }
    }

    func controlTextDidChange(_ obj: Notification) { filterChanged() }

    func numberOfRows(in tableView: NSTableView) -> Int { visible.count }

    func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
        let finding = visible[row]
        let values = ["id": finding.id, "severity": finding.severityLabel, "title": finding.title]
        return NSTextField(labelWithString: values[tableColumn?.identifier.rawValue ?? ""] ?? "")
    }

    func tableViewSelectionDidChange(_ notification: Notification) {
        if visible.indices.contains(table.selectedRow) {
            detail.stringValue = visible[table.selectedRow].description
        }
    }
}
