import AppKit

final class Launcher: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 540, height: 238),
                                  styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
    private let state = NSTextField(wrappingLabelWithString: "")
    private let progress = NSProgressIndicator()
    private let primary = NSButton()
    private var compatible = false
    private var busy = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let main = NSMenu()
        let appItem = main.addItem(withTitle: "Kotoba Patch", action: nil, keyEquivalent: "")
        let menu = NSMenu()
        menu.addItem(withTitle: "Kotoba Patch を終了", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = menu
        NSApp.mainMenu = main
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
        window.title = "Kotoba Patch " + version
        window.delegate = self
        window.isReleasedWhenClosed = false

        let title = NSTextField(labelWithString: "Antigravity IDE を日本語で使う")
        title.font = .systemFont(ofSize: 23, weight: .semibold)
        let detail = NSTextField(wrappingLabelWithString: "翻訳した設定画面とチャットを専用ウィンドウで開きます。")
        detail.textColor = .secondaryLabelColor
        state.font = .systemFont(ofSize: 13)
        state.maximumNumberOfLines = 4
        state.isSelectable = true
        progress.style = .spinning
        progress.controlSize = .small
        progress.isDisplayedWhenStopped = false
        primary.title = "日本語化して起動"
        primary.bezelStyle = .rounded
        primary.target = self
        primary.action = #selector(proceed)
        primary.keyEquivalent = "\r"
        let releases = NSButton(title: "対応版を確認", target: self, action: #selector(openReleases))
        let buttons = NSStackView(views: [releases, progress, primary])
        buttons.spacing = 10
        let view = window.contentView!
        for control in [title, detail, state, buttons] as [NSView] {
            control.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(control)
        }
        NSLayoutConstraint.activate([
            title.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 26),
            title.topAnchor.constraint(equalTo: view.topAnchor, constant: 25),
            detail.leadingAnchor.constraint(equalTo: title.leadingAnchor),
            detail.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -26),
            detail.topAnchor.constraint(equalTo: title.bottomAnchor, constant: 9),
            state.leadingAnchor.constraint(equalTo: title.leadingAnchor),
            state.trailingAnchor.constraint(equalTo: detail.trailingAnchor),
            state.topAnchor.constraint(equalTo: detail.bottomAnchor, constant: 18),
            state.bottomAnchor.constraint(lessThanOrEqualTo: buttons.topAnchor, constant: -10),
            buttons.trailingAnchor.constraint(equalTo: detail.trailingAnchor),
            buttons.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -20)
        ])
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        perform("check")
    }

    @objc private func openReleases() {
        NSWorkspace.shared.open(URL(string: "https://github.com/s260o/kotoba-patch/releases/latest")!)
    }

    @objc private func proceed() { perform(compatible ? "launch" : "check") }

    private func perform(_ action: String) {
        guard !busy else { return }
        busy = true
        primary.isEnabled = false
        progress.startAnimation(nil)
        state.stringValue = action == "check" ? "IDE とバックエンドの互換性を確認しています…" : "日本語版を準備しています。初回は少し時間がかかります…"
        DispatchQueue.global(qos: .userInitiated).async {
            let result = Self.runWorker(action)
            DispatchQueue.main.async {
                self.busy = false
                self.compatible = result.0
                self.progress.stopAnimation(nil)
                self.primary.isEnabled = true
                self.primary.title = result.0 ? "日本語化して起動" : "再確認"
                self.state.stringValue = action == "launch" && result.0 ? "日本語版の起動を要求しました。" : result.1
            }
        }
    }

    private static func runWorker(_ action: String) -> (Bool, String) {
        let fm = FileManager.default
        let roots = [URL(fileURLWithPath: "/Applications"), fm.homeDirectoryForCurrentUser.appendingPathComponent("Applications")]
        let apps = roots.map { $0.appendingPathComponent("Antigravity IDE.app") }
        guard let app = apps.first(where: { fm.isExecutableFile(atPath: $0.appendingPathComponent("Contents/MacOS/Electron").path) }),
              let resources = Bundle.main.resourceURL else {
            return (false, "Antigravity IDE.app を「アプリケーション」に入れてから再確認してください。")
        }
        let task = Process()
        task.executableURL = app.appendingPathComponent("Contents/MacOS/Electron")
        task.arguments = [resources.appendingPathComponent("patch/macos.mjs").path, action, "--install-dir", app.path]
        var env = ProcessInfo.processInfo.environment
        env["ELECTRON_RUN_AS_NODE"] = "1"
        env["KOTOBA_MAC_DATA_DIR"] = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Kotoba Patch").path
        task.environment = env
        let log = fm.temporaryDirectory.appendingPathComponent("kotoba-" + UUID().uuidString)
        defer { try? fm.removeItem(at: log) }
        do {
            try Data().write(to: log)
            let handle = try FileHandle(forWritingTo: log)
            defer { try? handle.close() }
            task.standardOutput = handle
            task.standardError = handle
            try task.run()
            task.waitUntilExit()
            let message = try String(contentsOf: log, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
            if task.terminationStatus == 0 { return (true, message.components(separatedBy: "\n").last ?? message) }
            let reason = message.components(separatedBy: "Kotoba Patch: ").last ?? message
            return (false, String(reason.prefix(380)))
        } catch { return (false, error.localizedDescription) }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool { !busy }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply { busy ? .terminateCancel : .terminateNow }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

let app = NSApplication.shared
let launcher = Launcher()
app.delegate = launcher
app.setActivationPolicy(.regular)
app.run()
