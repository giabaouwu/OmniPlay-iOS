import Foundation
import WebKit

/// Manages optional live Wi-Fi OTA overrides of WebAssets stored inside Application Support
/// (hidden from the user's Files -> OmniPlay RPG folder, never touching Documents/Games or saves!).
enum OmniOtaStore {
    static let allowedFiles: Set<String> = [
        "omni_touch_ui.js",
        "omni_ios_bridge.js",
        "omni_cheat.js",
        "easyrpg_ios.html"
    ]

    static var cacheTag: String {
        get { UserDefaults.standard.string(forKey: "omni_ota_cache_tag") ?? "1" }
        set { UserDefaults.standard.set(newValue, forKey: "omni_ota_cache_tag") }
    }

    static func otaDirectoryURL() -> URL {
        let fm = FileManager.default
        let base = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.urls(for: .cachesDirectory, in: .userDomainMask).first!
        let dir = base.appendingPathComponent("OmniWebUpdates", isDirectory: true)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func resolveAsset(subpath: String, fallbackRoot: URL) -> URL {
        if allowedFiles.contains(subpath) {
            let cand = otaDirectoryURL().appendingPathComponent(subpath)
            var isDir: ObjCBool = false
            if FileManager.default.fileExists(atPath: cand.path, isDirectory: &isDir), !isDir.boolValue {
                return cand
            }
        }
        return fallbackRoot.appendingPathComponent(subpath)
    }

    /// Clears stale OTA overrides automatically whenever a newer .ipa binary is installed in-place over an older .ipa.
    static func reconcileWithInstalledBundleVersion() {
        let curBuild = (Bundle.main.infoDictionary?["CFBundleVersion"] as? String) ?? "1"
        let prevBuild = UserDefaults.standard.string(forKey: "omni_last_bundle_ver")
        if prevBuild != curBuild {
            let dir = otaDirectoryURL()
            if let items = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) {
                for u in items { try? FileManager.default.removeItem(at: u) }
            }
            UserDefaults.standard.set(curBuild, forKey: "omni_last_bundle_ver")
            cacheTag = curBuild
        }
    }

    @discardableResult
    static func applyBundleFiles(_ files: [String: String]) -> Int {
        let dir = otaDirectoryURL()
        var count = 0
        for (name, content) in files where allowedFiles.contains(name) {
            let dst = dir.appendingPathComponent(name)
            if (try? content.write(to: dst, atomically: true, encoding: .utf8)) != nil {
                count += 1
            }
        }
        if count > 0 {
            cacheTag = String(Int(Date().timeIntervalSince1970))
        }
        return count
    }
}

/// Custom WKURLSchemeHandler (`omniplay://local/...`) serving local RPG Maker MV / MZ / 2000 / 2003
/// files directly from iPhone's Files app directory with zero CORS errors, WASM support,
/// case-insensitive Windows lookup, encrypted asset fallback, and preloaded SaveFS injection!
final class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    private let game: LocalRpgGame
    private let webAssetsRoot: URL
    private var dirCache: [String: [String: URL]] = [:]
    private let cacheLock = NSLock()
    private lazy var easyRpgIndexData: Data = RpgDetector.buildEasyRpgIndexJSON(root: game.rootURL)

    private static let blankPng = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==")!
    private static let silentWav = Data([
        0x52,0x49,0x46,0x46,0x26,0x00,0x00,0x00,0x57,0x41,0x56,0x45,0x66,0x6D,0x74,0x20,
        0x10,0x00,0x00,0x00,0x01,0x00,0x01,0x00,0x44,0xAC,0x00,0x00,0x88,0x58,0x01,0x00,
        0x02,0x00,0x10,0x00,0x64,0x61,0x74,0x61,0x02,0x00,0x00,0x00,0x00,0x00
    ])

    init(game: LocalRpgGame) {
        self.game = game
        self.webAssetsRoot = Bundle.main.resourceURL!.appendingPathComponent("WebAssets", isDirectory: true)
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            finish404(urlSchemeTask)
            return
        }

        let rawPath = url.path.removingPercentEncoding ?? url.path

        // 1. Internal OmniPlay scripts & EasyRPG WASM assets: /__omni__/...
        if rawPath.hasPrefix("/__omni__/") {
            let sub = String(rawPath.dropFirst("/__omni__/".count))
            if sub.hasPrefix("easyrpg/games/default/") {
                let gameRel = String(sub.dropFirst("easyrpg/games/default/".count))
                if gameRel.lowercased() == "index.json" {
                    respond(urlSchemeTask, url: url, data: easyRpgIndexData, mime: "application/json")
                    return
                }
                if let file = resolveIgnoreCase(base: game.rootURL, rel: gameRel),
                   let data = try? Data(contentsOf: file) {
                    respond(urlSchemeTask, url: url, data: data, mime: mimeType(for: file.lastPathComponent))
                    return
                }
                finish404(urlSchemeTask)
                return
            }

            let assetURL = OmniOtaStore.resolveAsset(subpath: sub, fallbackRoot: webAssetsRoot)
            if sub == "easyrpg_ios.html", let raw = try? String(contentsOf: assetURL, encoding: .utf8) {
                let injected = raw.replacingOccurrences(of: "<!--OMNI_INJECT_HEAD-->", with: buildInjectHead())
                respond(urlSchemeTask, url: url, data: Data(injected.utf8), mime: "text/html")
                return
            }
            if let data = try? Data(contentsOf: assetURL) {
                respond(urlSchemeTask, url: url, data: data, mime: mimeType(for: assetURL.lastPathComponent))
                return
            }
            finish404(urlSchemeTask)
            return
        }

        // 2. Game directory files: /game/...
        var rel = rawPath
        if rel == "/game" || rel == "/game/" || rel == "/" || rel.isEmpty {
            rel = "index.html"
        } else if rel.hasPrefix("/game/") {
            rel = String(rel.dropFirst("/game/".count))
        } else {
            rel = String(rel.dropFirst())
        }

        let fileURL = resolveIgnoreCase(base: game.webRootURL, rel: rel)
            ?? (game.rootURL != game.webRootURL ? resolveIgnoreCase(base: game.rootURL, rel: rel) : nil)
            ?? findAlternateEncrypted(base: game.webRootURL, rel: rel)
            ?? (game.rootURL != game.webRootURL ? findAlternateEncrypted(base: game.rootURL, rel: rel) : nil)

        guard let target = fileURL else {
            let low = rel.lowercased()
            if low.hasSuffix(".png") || low.hasSuffix(".jpg") || low.hasSuffix(".webp") || low.hasSuffix(".rpgmvp") || low.hasSuffix(".png_") {
                respond(urlSchemeTask, url: url, data: Self.blankPng, mime: "image/png")
                return
            }
            if low.hasSuffix(".ogg") || low.hasSuffix(".m4a") || low.hasSuffix(".mp3") || low.hasSuffix(".wav") || low.hasSuffix(".rpgmvo") || low.hasSuffix(".rpgmvm") || low.hasSuffix(".ogg_") || low.hasSuffix(".m4a_") {
                respond(urlSchemeTask, url: url, data: Self.silentWav, mime: "audio/wav")
                return
            }
            finish404(urlSchemeTask)
            return
        }

        let mime = mimeType(for: target.lastPathComponent)
        if mime == "text/html", var html = try? String(contentsOf: target, encoding: .utf8) {
            let inj = buildInjectHead()
            if let range = html.range(of: "<head[^>]*>", options: [.regularExpression, .caseInsensitive]) {
                html.insert(contentsOf: inj, at: range.upperBound)
            } else {
                html = inj + html
            }
            respond(urlSchemeTask, url: url, data: Data(html.utf8), mime: "text/html")
            return
        }

        guard let data = try? Data(contentsOf: target) else {
            finish404(urlSchemeTask)
            return
        }
        respond(urlSchemeTask, url: url, data: data, mime: mime)
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private func buildInjectHead() -> String {
        let saves = RpgDetector.preloadSavesDict(for: game)
        let savesData = (try? JSONSerialization.data(withJSONObject: saves)) ?? Data("{}".utf8)
        let savesJson = String(data: savesData, encoding: .utf8) ?? "{}"
        let cfg: [String: Any] = [
            "gameId": game.id,
            "cheatScriptUrl": "omniplay://local/__omni__/omni_cheat.js",
            "saveDirLabel": "Files/OmniPlay RPG/Games/\(game.rootURL.lastPathComponent)/save"
        ]
        let cfgData = (try? JSONSerialization.data(withJSONObject: cfg)) ?? Data("{}".utf8)
        let cfgJson = String(data: cfgData, encoding: .utf8) ?? "{}"
        let verTag = OmniOtaStore.cacheTag
        return """
        <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
        <script>window.__OMNI_CONFIG=\(cfgJson);window.__OMNI_PRELOADED_SAVES=\(savesJson);</script>
        <script src="omniplay://local/__omni__/omni_ios_bridge.js?v=\(verTag)"></script>
        <script src="omniplay://local/__omni__/omni_touch_ui.js?v=\(verTag)"></script>
        """
    }

    private func respond(_ task: WKURLSchemeTask, url: URL, data: Data, mime: String) {
        let headers: [String: String] = [
            "Content-Type": mime,
            "Content-Length": "\(data.count)",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": mime == "text/html" ? "no-cache" : "public, max-age=3600"
        ]
        if let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers) {
            task.didReceive(resp)
            task.didReceive(data)
            task.didFinish()
        }
    }

    private func finish404(_ task: WKURLSchemeTask) {
        let url = task.request.url ?? URL(string: "omniplay://local/404")!
        if let resp = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"]) {
            task.didReceive(resp)
            task.didReceive(Data("Not Found".utf8))
            task.didFinish()
        }
    }

    private func resolveIgnoreCase(base: URL, rel: String) -> URL? {
        let fm = FileManager.default
        let direct = base.appendingPathComponent(rel)
        var isDir: ObjCBool = false
        if fm.fileExists(atPath: direct.path, isDirectory: &isDir), !isDir.boolValue {
            return direct
        }
        let segs = rel.replacingOccurrences(of: "\\", with: "/").split(separator: "/").map(String.init).filter { !$0.isEmpty && $0 != "." }
        if segs.contains("..") { return nil }
        var cur = base
        for seg in segs {
            let exact = cur.appendingPathComponent(seg)
            if fm.fileExists(atPath: exact.path) {
                cur = exact
                continue
            }
            let key = cur.path
            cacheLock.lock()
            var map = dirCache[key]
            cacheLock.unlock()
            if map == nil {
                var built: [String: URL] = [:]
                if let list = try? fm.contentsOfDirectory(atPath: key) {
                    for name in list { built[name.lowercased()] = cur.appendingPathComponent(name) }
                }
                cacheLock.lock()
                dirCache[key] = built
                cacheLock.unlock()
                map = built
            }
            guard let next = map?[seg.lowercased()] else { return nil }
            cur = next
        }
        return (fm.fileExists(atPath: cur.path, isDirectory: &isDir) && !isDir.boolValue) ? cur : nil
    }

    private func findAlternateEncrypted(base: URL, rel: String) -> URL? {
        guard let dot = rel.lastIndex(of: ".") else { return nil }
        let stem = String(rel[..<dot])
        let ext = String(rel[rel.index(after: dot)...]).lowercased()
        let alts: [String]
        switch ext {
        case "png": alts = ["rpgmvp", "png_"]
        case "rpgmvp": alts = ["png", "png_"]
        case "png_": alts = ["png", "rpgmvp"]
        case "ogg": alts = ["rpgmvo", "ogg_", "m4a", "rpgmvm", "m4a_", "mp3"]
        case "m4a": alts = ["rpgmvm", "m4a_", "ogg", "rpgmvo", "ogg_", "mp3"]
        case "rpgmvm": alts = ["m4a", "m4a_", "rpgmvo", "ogg", "ogg_", "mp3"]
        case "m4a_": alts = ["m4a", "rpgmvm", "ogg_", "ogg", "rpgmvo", "mp3"]
        case "rpgmvo": alts = ["ogg", "ogg_", "m4a", "rpgmvm", "m4a_", "mp3"]
        case "ogg_": alts = ["ogg", "rpgmvo", "m4a", "m4a_", "rpgmvm", "mp3"]
        default: alts = []
        }
        for a in alts {
            if let hit = resolveIgnoreCase(base: base, rel: "\(stem).\(a)") { return hit }
        }
        return nil
    }

    private func mimeType(for name: String) -> String {
        switch (name as NSString).pathExtension.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "wasm": return "application/wasm"
        case "css": return "text/css; charset=utf-8"
        case "json", "rpgsave", "rmmzsave": return "application/json; charset=utf-8"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "gif": return "image/gif"
        case "ogg", "oga": return "audio/ogg"
        case "mp3": return "audio/mpeg"
        case "m4a", "aac": return "audio/mp4"
        case "wav": return "audio/wav"
        case "mp4", "m4v": return "video/mp4"
        case "webm": return "video/webm"
        case "ttf": return "font/ttf"
        case "otf": return "font/otf"
        case "woff": return "font/woff"
        case "woff2": return "font/woff2"
        default: return "application/octet-stream"
        }
    }
}
