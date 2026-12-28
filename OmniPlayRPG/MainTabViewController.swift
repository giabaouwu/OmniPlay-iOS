import UIKit
import UniformTypeIdentifiers

final class MainTabViewController: UITabBarController {
    override func viewDidLoad() {
        super.viewDidLoad()
        overrideUserInterfaceStyle = .dark
        tabBar.tintColor = UIColor(red: 0.42, green: 0.55, blue: 1.0, alpha: 1.0)
        tabBar.barTintColor = UIColor(red: 0.08, green: 0.10, blue: 0.16, alpha: 1.0)

        let localVC = UINavigationController(rootViewController: LocalLibraryViewController())
        localVC.tabBarItem = UITabBarItem(title: "Trên iPhone (Tệp)", image: UIImage(systemName: "folder.fill"), tag: 0)

        let pcVC = UINavigationController(rootViewController: LaptopRemoteViewController())
        pcVC.tabBarItem = UITabBarItem(title: "Laptop PC (0 MB)", image: UIImage(systemName: "laptopcomputer.and.iphone"), tag: 1)

        viewControllers = [localVC, pcVC]
    }
}

// MARK: - Tab 1: Offline RPG Maker Games in iOS Files App (Documents/Games)
final class LocalLibraryViewController: UITableViewController, UIDocumentPickerDelegate {
    private var games: [LocalRpgGame] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "OmniPlay RPG (Tệp)"
        view.backgroundColor = UIColor(red: 0.05, green: 0.06, blue: 0.09, alpha: 1.0)
        tableView.rowHeight = 74
        tableView.separatorColor = UIColor(white: 0.18, alpha: 1.0)

        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(barButtonSystemItem: .refresh, target: self, action: #selector(reloadGames)),
            UIBarButtonItem(image: UIImage(systemName: "folder.badge.plus"), style: .plain, target: self, action: #selector(pickFolderFromFiles))
        ]

        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(reloadGames), for: .valueChanged)
        refreshControl = refresh

        reloadGames()
    }

    @objc private func reloadGames() {
        games = RpgDetector.scanDocumentsLibrary()
        tableView.reloadData()
        refreshControl?.endRefreshing()

        if games.isEmpty {
            let lbl = UILabel()
            lbl.numberOfLines = 0
            lbl.textAlignment = .center
            lbl.textColor = UIColor(white: 0.65, alpha: 1.0)
            lbl.font = .systemFont(ofSize: 14)
            lbl.text = "Chưa có game RPG Maker nào trên iPhone.\n\n• Mở ứng dụng Tệp (Files) → Trên iPhone của tôi → OmniPlay RPG → Games và chép thư mục game RPG Maker (MV / MZ / 2000 / 2003) vào đây.\n\n• Hoặc chuyển sang thẻ 'Laptop PC (0 MB)' bên dưới để chơi thẳng game từ Laptop Windows không tốn bộ nhớ iPhone!"
            tableView.backgroundView = lbl
        } else {
            tableView.backgroundView = nil
        }
    }

    @objc private func pickFolderFromFiles() {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
        picker.delegate = self
        present(picker, animated: true)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let src = urls.first else { return }
        let ok = src.startAccessingSecurityScopedResource()
        defer { if ok { src.stopAccessingSecurityScopedResource() } }

        let dest = RpgDetector.gamesRootURL().appendingPathComponent(src.lastPathComponent, isDirectory: true)
        do {
            if FileManager.default.fileExists(atPath: dest.path) {
                try FileManager.default.removeItem(at: dest)
            }
            try FileManager.default.copyItem(at: src, to: dest)
            reloadGames()
        } catch {
            let alert = UIAlertController(title: "Không sao chép được", message: error.localizedDescription, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Đóng", style: .default))
            present(alert, animated: true)
        }
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { games.count }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "g") ?? UITableViewCell(style: .subtitle, reuseIdentifier: "g")
        let g = games[indexPath.row]
        cell.backgroundColor = UIColor(red: 0.09, green: 0.11, blue: 0.17, alpha: 1.0)
        cell.textLabel?.text = g.title
        cell.textLabel?.textColor = .white
        cell.textLabel?.font = .boldSystemFont(ofSize: 15.5)
        cell.detailTextLabel?.text = "\(g.engine.rawValue) • Offline trong Ứng dụng Tệp"
        cell.detailTextLabel?.textColor = UIColor(red: 0.55, green: 0.72, blue: 1.0, alpha: 1.0)
        cell.accessoryType = .disclosureIndicator
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        let player = PlayerViewController(localGame: games[indexPath.row])
        present(player, animated: true)
    }
}

// MARK: - Tab 2: Zero-Storage Remote Play from Windows Laptop (OmniPlay-PC-Server)
final class LaptopRemoteViewController: UITableViewController {
    private struct RemoteGame: Decodable {
        let id: String
        let title: String
        let engineLabel: String
        let mode: String
    }

    private var serverBaseURL: String {
        get { UserDefaults.standard.string(forKey: "omni_pc_server_url") ?? "http://192.168.1.10:8765" }
        set { UserDefaults.standard.set(newValue, forKey: "omni_pc_server_url") }
    }

    private var remoteGames: [RemoteGame] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Laptop PC (0 MB)"
        view.backgroundColor = UIColor(red: 0.05, green: 0.06, blue: 0.09, alpha: 1.0)
        tableView.rowHeight = 74
        tableView.separatorColor = UIColor(white: 0.18, alpha: 1.0)

        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "⚡ Cập nhật", style: .plain, target: self, action: #selector(manualSyncOta))
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(barButtonSystemItem: .refresh, target: self, action: #selector(fetchRemoteGames)),
            UIBarButtonItem(title: "IP Laptop", style: .plain, target: self, action: #selector(promptServerIP))
        ]
        fetchRemoteGames()
    }

    @objc private func manualSyncOta() {
        syncOtaFromLaptop(silent: false)
    }

    private func syncOtaFromLaptop(silent: Bool) {
        guard let url = URL(string: "\(serverBaseURL)/api/ios_ota_bundle") else { return }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 5.0
        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                struct OtaResp: Decodable {
                    let version: String
                    let files: [String: String]
                }
                if let data = data,
                   let parsed = try? JSONDecoder().decode(OtaResp.self, from: data) {
                    let n = OmniOtaStore.applyBundleFiles(parsed.files)
                    if !silent {
                        let ac = UIAlertController(
                            title: "Đã cập nhật trực tiếp (\(parsed.version))",
                            message: "Đã đồng bộ \(n) tệp tính năng mới nhất từ Laptop vào ứng dụng (không cần xóa app hay cài lại file .ipa)!",
                            preferredStyle: .alert
                        )
                        ac.addAction(UIAlertAction(title: "OK", style: .default))
                        self.present(ac, animated: true)
                    }
                } else if !silent {
                    let ac = UIAlertController(
                        title: "Chưa kết nối được Laptop",
                        message: "Hãy bật OmniPlay-PC-Server trên Laptop Windows và kiểm tra lại địa chỉ IP (\(self.serverBaseURL)).",
                        preferredStyle: .alert
                    )
                    ac.addAction(UIAlertAction(title: "Đóng", style: .default))
                    self.present(ac, animated: true)
                }
            }
        }.resume()
    }

    @objc private func promptServerIP() {
        let ac = UIAlertController(
            title: "Kết nối Laptop Windows",
            message: "Chạy Start-OmniPlay-PC-Server.bat trên Laptop rồi nhập địa chỉ Wi-Fi (vd: http://192.168.1.15:8765):",
            preferredStyle: .alert
        )
        ac.addTextField { tf in
            tf.text = self.serverBaseURL
            tf.keyboardType = .URL
        }
        ac.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        ac.addAction(UIAlertAction(title: "Kết nối", style: .default) { _ in
            var raw = (ac.textFields?.first?.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if !raw.hasPrefix("http://") && !raw.hasPrefix("https://") { raw = "http://" + raw }
            while raw.hasSuffix("/") { raw.removeLast() }
            self.serverBaseURL = raw
            self.fetchRemoteGames()
        })
        present(ac, animated: true)
    }

    @objc private func fetchRemoteGames() {
        guard let url = URL(string: "\(serverBaseURL)/api/games") else { return }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if let data = data, let list = try? JSONDecoder().decode([RemoteGame].self, from: data) {
                    self.remoteGames = list
                    self.tableView.backgroundView = nil
                    self.tableView.reloadData()
                    self.syncOtaFromLaptop(silent: true)
                } else {
                    self.remoteGames = []
                    self.tableView.reloadData()
                    let lbl = UILabel()
                    lbl.numberOfLines = 0
                    lbl.textAlignment = .center
                    lbl.textColor = UIColor(white: 0.70, alpha: 1.0)
                    lbl.font = .systemFont(ofSize: 14)
                    lbl.text = "Chưa kết nối được Laptop (\(self.serverBaseURL)).\n\n1. Mở Start-OmniPlay-PC-Server.bat trên Laptop Windows.\n2. Bấm nút 'IP Laptop' ở góc trên phải để nhập địa chỉ Wi-Fi hiển thị trên Laptop.\n\nTất cả game nằm trên ổ cứng Laptop — tốn 0 MB trên iPhone!"
                    self.tableView.backgroundView = lbl
                }
            }
        }.resume()
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { remoteGames.count }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "r") ?? UITableViewCell(style: .subtitle, reuseIdentifier: "r")
        let g = remoteGames[indexPath.row]
        cell.backgroundColor = UIColor(red: 0.09, green: 0.11, blue: 0.17, alpha: 1.0)
        cell.textLabel?.text = g.title
        cell.textLabel?.textColor = .white
        cell.textLabel?.font = .boldSystemFont(ofSize: 15.5)
        cell.detailTextLabel?.text = "\(g.engineLabel) • 0 MB iPhone"
        cell.detailTextLabel?.textColor = UIColor(red: 0.45, green: 0.90, blue: 0.65, alpha: 1.0)
        cell.accessoryType = .disclosureIndicator
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        let g = remoteGames[indexPath.row]
        let path = g.mode == "stream" ? "/remote_stream.html?id=\(g.id)" : "/play/\(g.id)/"
        if let u = URL(string: "\(serverBaseURL)\(path)") {
            present(PlayerViewController(remoteURL: u), animated: true)
        }
    }
}
