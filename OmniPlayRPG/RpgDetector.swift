import Foundation

enum RpgEngine: String {
    case rmmz = "RPG Maker MZ"
    case rmmv = "RPG Maker MV"
    case rm2k = "RPG Maker 2000/2003"
    case html5 = "HTML5 RPG"
}

struct LocalRpgGame {
    let id: String
    let title: String
    let engine: RpgEngine
    let rootURL: URL
    let webRootURL: URL
    let coverURL: URL?
}

enum RpgDetector {

    static func documentsURL() -> URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
    }

    static func gamesRootURL() -> URL {
        documentsURL().appendingPathComponent("Games", isDirectory: true)
    }

    static func scanDocumentsLibrary() -> [LocalRpgGame] {
        var results: [LocalRpgGame] = []
        var seenPaths = Set<String>()
        let fm = FileManager.default

        let scanRoots = [gamesRootURL(), documentsURL()]
        for base in scanRoots {
            guard let children = try? fm.contentsOfDirectory(
                at: base,
                includingPropertiesForKeys: [.isDirectoryKey],
                options: [.skipsHiddenFiles]
            ) else { continue }

            for dir in children {
                var isDir: ObjCBool = false
                guard fm.fileExists(atPath: dir.path, isDirectory: &isDir), isDir.boolValue else { continue }
                if dir.lastPathComponent == "Games" { continue }
                if let detected = detect(at: dir), !seenPaths.contains(detected.rootURL.standardizedFileURL.path) {
                    seenPaths.insert(detected.rootURL.standardizedFileURL.path)
                    results.append(detected)
                }
            }
        }
        return results.sorted { $0.title.localizedCaseInsensitiveCompare($1.title) == .orderedAscending }
    }

    static func detect(at dir: URL) -> LocalRpgGame? {
        if let direct = detectExact(dir) { return direct }
        // Unwrap 1 nested archive folder
        guard let subs = try? FileManager.default.contentsOfDirectory(
            at: dir,
            includingPropertiesForKeys: [.isDirectoryKey],
            options: [.skipsHiddenFiles]
        ) else { return nil }
        for sub in subs {
            var isDir: ObjCBool = false
            if FileManager.default.fileExists(atPath: sub.path, isDirectory: &isDir), isDir.boolValue {
                if let hit = detectExact(sub) { return hit }
            }
        }
        return nil
    }

    private static func detectExact(_ dir: URL) -> LocalRpgGame? {
        // 1. RPG Maker 2000 / 2003 (EasyRPG WASM)
        if ciChild(dir, "RPG_RT.ldb") != nil || ciChild(dir, "RPG_RT.lmt") != nil {
            let title = readRpgRtTitle(dir) ?? dir.lastPathComponent
            let cover = ciChild(dir, "Title").flatMap { firstImage(in: $0) } ?? firstImage(in: dir)
            return LocalRpgGame(
                id: stableId(dir.path),
                title: title,
                engine: .rm2k,
                rootURL: dir,
                webRootURL: dir,
                coverURL: cover
            )
        }

        // 2. RPG Maker MV / MZ (index.html or www/index.html)
        let www = ciChild(dir, "www")
        let webRoot: URL?
        if ciChild(dir, "index.html") != nil {
            webRoot = dir
        } else if let w = www, ciChild(w, "index.html") != nil {
            webRoot = w
        } else {
            webRoot = nil
        }

        if let wr = webRoot {
            let jsDir = ciChild(wr, "js")
            let engine: RpgEngine
            if let j = jsDir, ciChild(j, "rmmz_core.js") != nil {
                engine = .rmmz
            } else if let j = jsDir, ciChild(j, "rpg_core.js") != nil {
                engine = .rmmv
            } else {
                engine = .html5
            }
            let title = readRmTitle(wr) ?? dir.lastPathComponent
            let imgDir = ciChild(wr, "img")
            let titles1 = imgDir.flatMap { ciChild($0, "titles1") }
            let iconDir = ciChild(wr, "icon")
            let cover = titles1.flatMap { firstImage(in: $0) }
                ?? iconDir.flatMap { firstImage(in: $0) }
                ?? firstImage(in: dir)
            return LocalRpgGame(
                id: stableId(dir.path),
                title: title,
                engine: engine,
                rootURL: dir,
                webRootURL: wr,
                coverURL: cover
            )
        }

        return nil
    }

    static func ciChild(_ dir: URL, _ name: String) -> URL? {
        let fm = FileManager.default
        let direct = dir.appendingPathComponent(name)
        if fm.fileExists(atPath: direct.path) { return direct }
        guard let list = try? fm.contentsOfDirectory(atPath: dir.path) else { return nil }
        let target = name.lowercased()
        if let found = list.first(where: { $0.lowercased() == target }) {
            return dir.appendingPathComponent(found)
        }
        return nil
    }

    static func resolveSaveDir(for game: LocalRpgGame) -> URL {
        for base in [game.webRootURL, game.rootURL] {
            for sub in ["save", "saves", "savedata"] {
                if let cand = ciChild(base, sub) {
                    var isDir: ObjCBool = false
                    if FileManager.default.fileExists(atPath: cand.path, isDirectory: &isDir), isDir.boolValue {
                        return cand
                    }
                }
            }
        }
        if game.engine == .rm2k { return game.rootURL }
        let saveDir = game.webRootURL.appendingPathComponent("save", isDirectory: true)
        try? FileManager.default.createDirectory(at: saveDir, withIntermediateDirectories: true)
        return saveDir
    }

    static func preloadSavesDict(for game: LocalRpgGame) -> [String: String] {
        let sdir = resolveSaveDir(for: game)
        var out: [String: String] = [:]
        guard let names = try? FileManager.default.contentsOfDirectory(atPath: sdir.path) else { return out }
        for n in names {
            let low = n.lowercased()
            let u = sdir.appendingPathComponent(n)
            if low.hasSuffix(".rpgsave") || low.hasSuffix(".rmmzsave") || low.hasSuffix(".sav") || low.hasSuffix(".json") {
                if let txt = try? String(contentsOf: u, encoding: .utf8) {
                    out["save/\(n)"] = txt
                }
            } else if low.hasSuffix(".lsd") {
                if let data = try? Data(contentsOf: u) {
                    out["save/\(n)"] = data.base64EncodedString()
                }
            }
        }
        return out
    }

    /// Generates EasyRPG 0.8.1 gencache v2 `index.json` dynamically from any RM2000/2003 folder on iPhone!
    static func buildEasyRpgIndexJSON(root: URL) -> Data {
        let assetExts: Set<String> = ["png", "bmp", "xyz", "jpg", "jpeg", "gif", "wav", "ogg", "mp3", "mid", "midi", "opus"]

        func walk(_ dir: URL, isRoot: Bool, depth: Int) -> [String: Any] {
            var dict: [String: Any] = isRoot ? [:] : ["_dirname": dir.lastPathComponent]
            if depth > 4 { return dict }
            guard let items = try? FileManager.default.contentsOfDirectory(
                at: dir,
                includingPropertiesForKeys: [.isDirectoryKey],
                options: [.skipsHiddenFiles]
            ) else { return dict }

            var dirs: [URL] = []
            var files: [URL] = []
            for item in items {
                var isD: ObjCBool = false
                if FileManager.default.fileExists(atPath: item.path, isDirectory: &isD) {
                    if isD.boolValue { dirs.append(item) } else { files.append(item) }
                }
            }
            for sub in dirs {
                dict[sub.lastPathComponent.lowercased()] = walk(sub, isRoot: false, depth: depth + 1)
            }
            for f in files {
                let name = f.lastPathComponent
                let low = name.lowercased()
                if dict[low] == nil { dict[low] = name }
                let ext = f.pathExtension.lowercased()
                if assetExts.contains(ext) {
                    let stem = f.deletingPathExtension().lastPathComponent.lowercased()
                    if !stem.isEmpty && dict[stem] == nil { dict[stem] = name }
                }
            }
            return dict
        }

        let payload: [String: Any] = [
            "metadata": ["version": 2],
            "cache": walk(root, isRoot: true, depth: 0)
        ]
        return (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{}".utf8)
    }

    private static func readRmTitle(_ webRoot: URL) -> String? {
        guard let dataDir = ciChild(webRoot, "data"),
              let sysFile = ciChild(dataDir, "System.json"),
              let data = try? Data(contentsOf: sysFile),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let title = json["gameTitle"] as? String else { return nil }
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private static func readRpgRtTitle(_ root: URL) -> String? {
        guard let ini = ciChild(root, "RPG_RT.ini"),
              let txt = try? String(contentsOf: ini, encoding: .utf8) else { return nil }
        for line in txt.components(separatedBy: .newlines) {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if trimmed.lowercased().hasPrefix("gametitle=") {
                let v = String(trimmed.dropFirst("gametitle=".count)).trimmingCharacters(in: .whitespaces)
                if !v.isEmpty { return v }
            }
        }
        return nil
    }

    private static func firstImage(in dir: URL) -> URL? {
        guard let items = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey], options: [.skipsHiddenFiles]) else {
            return nil
        }
        let exts: Set<String> = ["png", "jpg", "jpeg", "webp"]
        return items
            .filter { exts.contains($0.pathExtension.lowercased()) }
            .max { (a, b) in
                let sa = (try? a.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
                let sb = (try? b.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
                return sa < sb
            }
    }

    private static func stableId(_ s: String) -> String {
        var h: UInt64 = 5381
        for b in s.utf8 { h = ((h << 5) &+ h) &+ UInt64(b) }
        return String(format: "%012llx", h)
    }
}
