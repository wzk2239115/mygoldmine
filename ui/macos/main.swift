import AppKit
import WebKit
import UniformTypeIdentifiers

final class BoardApplication: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate {
    private let smoke = CommandLine.arguments.contains("--self-test")
    private let service = Process()
    private let output = Pipe()
    private var window: NSWindow?
    private var webView: WKWebView?
    private var origin: URL?
    private var buffer = Data()
    private var testTimer: Timer?
    private var reportWindows: [NSWindow] = []
    private var failed = false
    private var closing = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        configureMenu()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        webView = view
        let frame = NSRect(x: 0, y: 0, width: 1260, height: 820)
        let board = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                             backing: .buffered, defer: false)
        board.title = "GoldMine 只读看板 · 演示数据"
        board.delegate = self
        board.contentView = view
        board.center()
        window = board
        if !smoke {
            board.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }

        guard let resources = Bundle.main.resourceURL, let binary = Bundle.main.executableURL else {
            fail("找不到应用资源。")
            return
        }
        service.executableURL = binary.deletingLastPathComponent().appendingPathComponent("node")
        service.arguments = [resources.appendingPathComponent("readonly-server.mjs").path]
        service.environment = [:]
        service.standardOutput = output
        service.standardError = FileHandle.standardError
        service.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self, !self.closing else { return }
                self.fail("只读服务提前退出。")
            }
        }
        output.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; return }
            DispatchQueue.main.async { self?.ready(data) }
        }
        do {
            try service.run()
        } catch {
            fail("无法启动只读服务。")
        }
        testTimer = Timer.scheduledTimer(withTimeInterval: smoke ? 40 : 12, repeats: false) { [weak self] _ in
            self?.fail("等待只读看板超时。")
        }
    }

    private func configureMenu() {
        let menu = NSMenu()
        let appMenu = NSMenu()
        let fileMenu = NSMenu(title: "文件")
        let appItem = NSMenuItem()
        let fileItem = NSMenuItem(title: "文件", action: nil, keyEquivalent: "")
        appItem.submenu = appMenu
        fileItem.submenu = fileMenu
        menu.addItem(appItem)
        menu.addItem(fileItem)
        appMenu.addItem(withTitle: "退出 GoldMine", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let open = fileMenu.addItem(withTitle: "打开报告…", action: #selector(openReport), keyEquivalent: "o")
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
            _ = try showReport(url)
        } catch {
            let alert = NSAlert()
            alert.messageText = "无法读取报告"
            alert.informativeText = "请选择小于 5 MB 的 UTF-8 文本、Markdown 或 JSON 文件。"
            alert.runModal()
        }
    }

    private func showReport(_ url: URL) throws -> NSTextView {
        guard try url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
            throw CocoaError(.fileReadUnsupportedScheme)
        }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        let limit = 5 * 1024 * 1024
        let data = try handle.read(upToCount: limit + 1) ?? Data()
        guard data.count <= limit, let text = String(data: data, encoding: .utf8) else {
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
        let scroll = NSTextView.scrollableTextView()
        let view = scroll.documentView as! NSTextView
        view.isEditable = false
        view.font = .monospacedSystemFont(ofSize: 14, weight: .regular)
        view.textContainerInset = NSSize(width: 16, height: 12)
        view.string = text
        let report = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 900, height: 660),
                              styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        report.title = url.lastPathComponent
        report.contentView = scroll
        report.isReleasedWhenClosed = false
        report.delegate = self
        reportWindows.append(report)
        report.center()
        if !smoke { report.makeKeyAndOrderFront(nil) }
        return view
    }

    private func ready(_ data: Data) {
        guard !closing, origin == nil else { return }
        buffer.append(data)
        guard buffer.count <= 128 else { fail("只读服务返回了无效地址。"); return }
        guard let newline = buffer.firstIndex(of: 10) else { return }
        guard let address = String(data: buffer[..<newline], encoding: .utf8),
              let url = URL(string: address), url.scheme == "http", url.host == "127.0.0.1",
              let port = url.port, (1...65535).contains(port), url.path.isEmpty,
              url.query == nil, url.fragment == nil, url.user == nil else {
            fail("只读服务返回了无效地址。")
            return
        }
        origin = url
        if smoke { print(address); fflush(stdout) }
        webView?.load(URLRequest(url: url))
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        decisionHandler(url?.scheme == origin?.scheme && url?.host == origin?.host
                        && url?.port == origin?.port ? .allow : .cancel)
    }

    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail("无法打开本机看板。")
    }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        if !smoke { testTimer?.invalidate(); return }
        view.callAsyncJavaScript("""
            const wait = async selector => {
              for (let n = 0; n < 120; n++) {
                const element = document.querySelector(selector);
                if (element) return element;
                await new Promise(resolve => setTimeout(resolve, 100));
              }
              throw Error(selector);
            };
            (await wait('.agentic-node[data-node-id="orchestrator"]')).click();
            (await wait('.node-detail-actions button[data-board-artifacts]')).click();
            (await wait('.node-artifact-list button[aria-label="文件：audit-report.md"]')).click();
            return (await wait('.artifact-markdown')).textContent.includes('固定展示记录');
            """, arguments: [:], in: nil, in: .page) { [weak self] result in
            guard let self else { return }
            do {
                guard try result.get() as? Bool == true,
                      let index = CommandLine.arguments.firstIndex(of: "--self-test"),
                      CommandLine.arguments.indices.contains(index + 1),
                      try self.showReport(URL(fileURLWithPath: CommandLine.arguments[index + 1])).string
                        == "# 本地报告\n\n固定验证文字。\n" else {
                    self.fail("报告预览内容不符。")
                    return
                }
                print("浏览器报告预览和本地文件查看通过。")
                NSApp.terminate(nil)
            } catch {
                self.fail("报告预览检查失败：\(error.localizedDescription)")
            }
        }
    }

    func windowWillClose(_ notification: Notification) {
        guard let closed = notification.object as? NSWindow else { return }
        if closed === window && !closing { NSApp.terminate(nil) }
        reportWindows.removeAll { $0 === closed }
    }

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
        closing = true
        testTimer?.invalidate()
        output.fileHandleForReading.readabilityHandler = nil
        if service.isRunning {
            service.terminate()
            service.waitUntilExit()
        }
        if failed { exit(1) }
    }
}

let app = NSApplication.shared
let delegate = BoardApplication()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
