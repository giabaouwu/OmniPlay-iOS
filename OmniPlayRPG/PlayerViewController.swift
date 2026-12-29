import UIKit
import WebKit
import AVFoundation

/// Fullscreen WKWebView Game Host supporting BOTH:
/// 1) Offline RPG Maker MV / MZ / 2000 / 2003 stored in iPhone's Files app (`omniplay://local/...`)
/// 2) Zero-Storage Remote Play from Windows Laptop (`http://<Laptop-IP>:8765/play/<id>/`)
final class PlayerViewController: UIViewController, WKScriptMessageHandler {

    private let localGame: LocalRpgGame?
    private let remoteURL: URL?
    private var webView: WKWebView!
    private var forcedOrientationMask: UIInterfaceOrientationMask = .landscapeRight
    private var didAutoRotate = false
    private let hapticLight = UIImpactFeedbackGenerator(style: .light)
    private let hapticMed = UIImpactFeedbackGenerator(style: .medium)

    init(localGame: LocalRpgGame) {
        self.localGame = localGame
        self.remoteURL = nil
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
        modalPresentationCapturesStatusBarAppearance = true
    }

    init(remoteURL: URL) {
        self.localGame = nil
        self.remoteURL = remoteURL
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
        modalPresentationCapturesStatusBarAppearance = true
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    override var prefersStatusBarHidden: Bool { true }
    override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation { .fade }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { forcedOrientationMask }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        AppDelegate.orientationLock = forcedOrientationMask
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
        if !didAutoRotate {
            didAutoRotate = true
            applyOrientation(.landscapeRight)
        }
    }

    private func applyOrientation(_ mask: UIInterfaceOrientationMask) {
        forcedOrientationMask = mask
        AppDelegate.orientationLock = mask
        if #available(iOS 16.0, *) {
            setNeedsUpdateOfSupportedInterfaceOrientations()
            view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: mask)) { _ in }
        } else {
            if mask == .landscapeRight {
                UIDevice.current.setValue(UIInterfaceOrientation.landscapeRight.rawValue, forKey: "orientation")
            } else if mask == .landscapeLeft {
                UIDevice.current.setValue(UIInterfaceOrientation.landscapeLeft.rawValue, forKey: "orientation")
            }
            UIViewController.attemptRotationToDeviceOrientation()
        }
        setNeedsStatusBarAppearanceUpdate()
    }

    private var remoteStopSent = false

    private func stopRemoteStreamIfNeeded() {
        guard !remoteStopSent,
              let url = remoteURL,
              url.path.contains("remote_stream"),
              let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let gid = comps.queryItems?.first(where: { $0.name == "id" })?.value,
              !gid.isEmpty,
              let scheme = url.scheme,
              let host = url.host else { return }
        remoteStopSent = true
        let portPart = url.port.map { ":\($0)" } ?? ""
        guard let stopUrl = URL(string: "\(scheme)://\(host)\(portPart)/api/stop/\(gid)") else { return }
        var req = URLRequest(url: stopUrl)
        req.httpMethod = "POST"
        req.timeoutInterval = 3.0
        URLSession.shared.dataTask(with: req).resume()
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if isBeingDismissed {
            AppDelegate.orientationLock = .allButUpsideDown
            configureAudioSession(active: false)
            stopRemoteStreamIfNeeded()
        }
    }

    private func configureAudioSession(active: Bool) {
        let s = AVAudioSession.sharedInstance()
        if active {
            try? s.setCategory(.playback, mode: .default, options: [])
            try? s.setActive(true)
        } else {
            try? s.setActive(false, options: .notifyOthersOnDeactivation)
        }
    }

    private func registerLifecycleObservers() {
        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(handleAppBackground), name: UIApplication.willResignActiveNotification, object: nil)
        nc.addObserver(self, selector: #selector(handleAppBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        nc.addObserver(self, selector: #selector(handleAppForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
        nc.addObserver(self, selector: #selector(handleAppForeground), name: UIApplication.didBecomeActiveNotification, object: nil)
        nc.addObserver(self, selector: #selector(handleAudioInterruption(_:)), name: AVAudioSession.interruptionNotification, object: nil)
    }

    @objc private func handleAppBackground() {
        webView?.evaluateJavaScript("window.__omniAppBackground && window.__omniAppBackground()", completionHandler: nil)
        configureAudioSession(active: false)
    }

    @objc private func handleAppForeground() {
        configureAudioSession(active: true)
        webView?.evaluateJavaScript("window.__omniAppForeground && window.__omniAppForeground()", completionHandler: nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            self?.webView?.evaluateJavaScript("window.__omniAppForeground && window.__omniAppForeground()", completionHandler: nil)
        }
    }

    @objc private func handleAudioInterruption(_ note: Notification) {
        guard let info = note.userInfo,
              let rawType = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: rawType) else { return }
        switch type {
        case .began:
            handleAppBackground()
        case .ended:
            handleAppForeground()
        @unknown default:
            break
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        hapticLight.prepare()
        hapticMed.prepare()
        configureAudioSession(active: true)
        registerLifecycleObservers()

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let ucc = WKUserContentController()
        // Only register local Files save bridge for offline iPhone games!
        // Remote Laptop web games save over HTTP (/api/savefs/<id>).
        if localGame != nil {
            ucc.add(self, name: "omniSaveFs")
        }
        ucc.add(self, name: "omniNav")
        config.userContentController = ucc

        if let game = localGame {
            config.setURLSchemeHandler(LocalSchemeHandler(game: game), forURLScheme: "omniplay")
        }

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.backgroundColor = .black
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        if let game = localGame {
            let startStr = game.engine == .rm2k
                ? "omniplay://local/__omni__/easyrpg_ios.html?game=default"
                : "omniplay://local/game/index.html"
            if let u = URL(string: startStr) {
                webView.load(URLRequest(url: u))
            }
        } else if let remote = remoteURL {
            webView.load(URLRequest(url: remote))
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "omniNav" {
            let cmd = (message.body as? String) ?? "close"
            switch cmd {
            case "landscape_right":
                applyOrientation(.landscapeRight)
                return
            case "landscape_left":
                applyOrientation(.landscapeLeft)
                return
            case "orientation_auto":
                applyOrientation(.allButUpsideDown)
                return
            case "haptic_light":
                hapticLight.impactOccurred()
                hapticLight.prepare()
                return
            case "haptic_med":
                hapticMed.impactOccurred()
                hapticMed.prepare()
                return
            default:
                if forcedOrientationMask != .allButUpsideDown {
                    applyOrientation(.allButUpsideDown)
                }
                stopRemoteStreamIfNeeded()
                dismiss(animated: true)
                return
            }
        }
        guard message.name == "omniSaveFs",
              let game = localGame,
              let dict = message.body as? [String: Any],
              let op = dict["op"] as? String,
              let rel = dict["path"] as? String else { return }

        let fname = (rel.replacingOccurrences(of: "\\", with: "/") as NSString).lastPathComponent
        guard !fname.isEmpty, fname != ".", fname != ".." else { return }

        let saveDir = RpgDetector.resolveSaveDir(for: game)
        try? FileManager.default.createDirectory(at: saveDir, withIntermediateDirectories: true)
        let target = saveDir.appendingPathComponent(fname)

        switch op {
        case "writeText":
            if let txt = dict["data"] as? String {
                try? txt.write(to: target, atomically: true, encoding: .utf8)
            }
        case "writeBase64":
            if let b64 = dict["data"] as? String, let data = Data(base64Encoded: b64) {
                try? data.write(to: target, options: .atomic)
            }
        case "unlink":
            try? FileManager.default.removeItem(at: target)
        case "rename":
            if let np = dict["newPath"] as? String {
                let nf = (np.replacingOccurrences(of: "\\", with: "/") as NSString).lastPathComponent
                if !nf.isEmpty {
                    let dst = saveDir.appendingPathComponent(nf)
                    try? FileManager.default.removeItem(at: dst)
                    try? FileManager.default.moveItem(at: target, to: dst)
                }
            }
        default:
            break
        }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        if localGame != nil {
            webView?.configuration.userContentController.removeScriptMessageHandler(forName: "omniSaveFs")
        }
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "omniNav")
    }
}
