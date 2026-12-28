import UIKit
import UniformTypeIdentifiers

// Shared OLED iPhone 13 palette
private enum OmniTheme {
    static let bg = UIColor(red: 0.031, green: 0.043, blue: 0.071, alpha: 1.0)         // #080B12
    static let card = UIColor(red: 0.067, green: 0.094, blue: 0.153, alpha: 1.0)       // #111827
    static let surface2 = UIColor(red: 0.090, green: 0.125, blue: 0.200, alpha: 1.0)   // #172033
    static let border = UIColor(red: 0.580, green: 0.639, blue: 0.722, alpha: 0.18)
    static let accent = UIColor(red: 0.231, green: 0.510, blue: 0.965, alpha: 1.0)     // #3B82F6
    static let violet = UIColor(red: 0.545, green: 0.361, blue: 0.965, alpha: 1.0)     // #8B5CF6
    static let emerald = UIColor(red: 0.063, green: 0.725, blue: 0.506, alpha: 1.0)    // #10B981
    static let sub = UIColor(red: 0.580, green: 0.639, blue: 0.722, alpha: 1.0)        // #94A3B8
}

// MARK: - Root Tab Bar (OLED iOS 15+ Appearance tuned for iPhone 13)
final class MainTabViewController: UITabBarController {
    override func viewDidLoad() {
        super.viewDidLoad()
        overrideUserInterfaceStyle = .dark

        let tabApp = UITabBarAppearance()
        tabApp.configureWithDefaultBackground()
        tabApp.backgroundColor = OmniTheme.bg.withAlphaComponent(0.92)
        tabApp.backgroundEffect = UIBlurEffect(style: .systemChromeMaterialDark)
        tabApp.shadowColor = OmniTheme.border
        let itemApp = tabApp.stackedLayoutAppearance
        itemApp.selected.iconColor = OmniTheme.accent
        itemApp.selected.titleTextAttributes = [.foregroundColor: OmniTheme.accent, .font: UIFont.systemFont(ofSize: 10.5, weight: .semibold)]
        itemApp.normal.iconColor = OmniTheme.sub
        itemApp.normal.titleTextAttributes = [.foregroundColor: OmniTheme.sub]
        tabBar.standardAppearance = tabApp
        if #available(iOS 15.0, *) {
            tabBar.scrollEdgeAppearance = tabApp
        }
        tabBar.tintColor = OmniTheme.accent

        let localNav = makeNav(root: LocalLibraryViewController(), title: "Trên iPhone", icon: "folder.fill", tag: 0)
        let pcNav = makeNav(root: LaptopRemoteViewController(), title: "Laptop PC (0 MB)", icon: "laptopcomputer.and.iphone", tag: 1)
        viewControllers = [localNav, pcNav]

        // Land straight on Laptop PC (0 MB) when no offline games exist in Files app
        if RpgDetector.scanDocumentsLibrary().isEmpty {
            selectedIndex = 1
        }
    }

    private func makeNav(root: UIViewController, title: String, icon: String, tag: Int) -> UINavigationController {
        let nav = UINavigationController(rootViewController: root)
        nav.tabBarItem = UITabBarItem(title: title, image: UIImage(systemName: icon), tag: tag)
        nav.navigationBar.prefersLargeTitles = true
        let navApp = UINavigationBarAppearance()
        navApp.configureWithDefaultBackground()
        navApp.backgroundColor = OmniTheme.bg.withAlphaComponent(0.90)
        navApp.backgroundEffect = UIBlurEffect(style: .systemChromeMaterialDark)
        navApp.titleTextAttributes = [.foregroundColor: UIColor.white]
        navApp.largeTitleTextAttributes = [.foregroundColor: UIColor.white]
        navApp.shadowColor = OmniTheme.border
        nav.navigationBar.standardAppearance = navApp
        nav.navigationBar.scrollEdgeAppearance = navApp
        nav.navigationBar.tintColor = OmniTheme.accent
        return nav
    }
}

// MARK: - Modern Game Card Cell (Delta / App-Store inspired for iPhone 13)
private final class OmniGameCardCell: UITableViewCell {
    static let reuseId = "OmniGameCardCell"

    private let card = UIView()
    private let coverView = UIImageView()
    private let fallbackIcon = UIImageView()
    private let titleLabel = UILabel()
    private let badgeLabel = UILabel()
    private let playPill = UILabel()
    private var loadedURL: URL?

    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        backgroundColor = .clear
        selectionStyle = .none

        card.backgroundColor = OmniTheme.card
        card.layer.cornerRadius = 16
        card.layer.borderWidth = 1
        card.layer.borderColor = OmniTheme.border.cgColor
        card.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(card)

        coverView.backgroundColor = OmniTheme.surface2
        coverView.layer.cornerRadius = 12
        coverView.clipsToBounds = true
        coverView.contentMode = .scaleAspectFill
        coverView.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(coverView)

        fallbackIcon.tintColor = OmniTheme.accent.withAlphaComponent(0.85)
        fallbackIcon.contentMode = .scaleAspectFit
        fallbackIcon.translatesAutoresizingMaskIntoConstraints = false
        coverView.addSubview(fallbackIcon)

        titleLabel.textColor = .white
        titleLabel.font = .systemFont(ofSize: 15.5, weight: .bold)
        titleLabel.numberOfLines = 2
        titleLabel.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(titleLabel)

        badgeLabel.font = .systemFont(ofSize: 11, weight: .bold)
        badgeLabel.textColor = .white
        badgeLabel.layer.cornerRadius = 8
        badgeLabel.clipsToBounds = true
        badgeLabel.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(badgeLabel)

        playPill.text = "▶"
        playPill.textAlignment = .center
        playPill.textColor = .white
        playPill.font = .systemFont(ofSize: 13, weight: .bold)
        playPill.backgroundColor = OmniTheme.accent
        playPill.layer.cornerRadius = 18
        playPill.clipsToBounds = true
        playPill.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(playPill)

        NSLayoutConstraint.activate([
            card.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 6),
            card.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -6),
            card.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 14),
            card.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -14),

            coverView.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 12),
            coverView.centerYAnchor.constraint(equalTo: card.centerYAnchor),
            coverView.widthAnchor.constraint(equalToConstant: 62),
            coverView.heightAnchor.constraint(equalToConstant: 62),
            coverView.topAnchor.constraint(greaterThanOrEqualTo: card.topAnchor, constant: 12),
            coverView.bottomAnchor.constraint(lessThanOrEqualTo: card.bottomAnchor, constant: -12),

            fallbackIcon.centerXAnchor.constraint(equalTo: coverView.centerXAnchor),
            fallbackIcon.centerYAnchor.constraint(equalTo: coverView.centerYAnchor),
            fallbackIcon.widthAnchor.constraint(equalToConstant: 28),
            fallbackIcon.heightAnchor.constraint(equalToConstant: 28),

            playPill.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -12),
            playPill.centerYAnchor.constraint(equalTo: card.centerYAnchor),
            playPill.widthAnchor.constraint(equalToConstant: 36),
            playPill.heightAnchor.constraint(equalToConstant: 36),

            titleLabel.leadingAnchor.constraint(equalTo: coverView.trailingAnchor, constant: 12),
            titleLabel.trailingAnchor.constraint(equalTo: playPill.leadingAnchor, constant: -10),
            titleLabel.topAnchor.constraint(equalTo: card.topAnchor, constant: 14),

            badgeLabel.leadingAnchor.constraint(equalTo: titleLabel.leadingAnchor),
            badgeLabel.topAnchor.constraint(equalTo: titleLabel.bottomAnchor, constant: 6),
            badgeLabel.bottomAnchor.constraint(lessThanOrEqualTo: card.bottomAnchor, constant: -12),
            badgeLabel.heightAnchor.constraint(equalToConstant: 21)
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    override func setHighlighted(_ highlighted: Bool, animated: Bool) {
        super.setHighlighted(highlighted, animated: animated)
        UIView.animate(withDuration: 0.12) {
            self.card.transform = highlighted ? CGAffineTransform(scaleX: 0.97, y: 0.97) : .identity
            self.card.backgroundColor = highlighted ? OmniTheme.surface2 : OmniTheme.card
        }
    }

    func configure(title: String, badge: String, isStream: Bool, coverURL: URL?, remote: Bool) {
        titleLabel.text = title
        badgeLabel.text = "  \(badge)  "
        badgeLabel.backgroundColor = (isStream ? OmniTheme.violet : OmniTheme.emerald).withAlphaComponent(0.28)
        badgeLabel.textColor = isStream
            ? UIColor(red: 0.85, green: 0.72, blue: 1.0, alpha: 1.0)
            : UIColor(red: 0.43, green: 0.93, blue: 0.73, alpha: 1.0)
        playPill.backgroundColor = isStream ? OmniTheme.violet : OmniTheme.accent
        fallbackIcon.image = UIImage(systemName: isStream ? "desktopcomputer" : "gamecontroller.fill")
        fallbackIcon.isHidden = false
        coverView.image = nil
        loadedURL = coverURL

        guard let url = coverURL else { return }
        if !remote {
            if let img = UIImage(contentsOfFile: url.path) {
                coverView.image = img
                fallbackIcon.isHidden = true
            }
            return
        }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let self = self, let data = data, let img = UIImage(data: data) else { return }
            DispatchQueue.main.async {
                if self.loadedURL == url {
                    self.coverView.image = img
                    self.fallbackIcon.isHidden = true
                }
            }
        }.resume()
    }
}

// MARK: - Tab 1: Offline RPG Maker Games in iOS Files App (Documents/Games)
final class LocalLibraryViewController: UITableViewController, UIDocumentPickerDelegate, UISearchResultsUpdating {
    private var allGames: [LocalRpgGame] = []
    private var filteredGames: [LocalRpgGame] = []
    private let searchController = UISearchController(searchResultsController: nil)

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Trên iPhone"
        view.backgroundColor = OmniTheme.bg
        tableView.backgroundColor = OmniTheme.bg
        tableView.separatorStyle = .none
        tableView.estimatedRowHeight = 98
        tableView.rowHeight = UITableView.automaticDimension
        tableView.register(OmniGameCardCell.self, forCellReuseIdentifier: OmniGameCardCell.reuseId)
        tableView.contentInset = UIEdgeInsets(top: 6, left: 0, bottom: 24, right: 0)

        searchController.searchResultsUpdater = self
        searchController.obscuresBackgroundDuringPresentation = false
        searchController.searchBar.placeholder = "Tìm game trong ứng dụng Tệp…"
        navigationItem.searchController = searchController

        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(barButtonSystemItem: .refresh, target: self, action: #selector(reloadGames)),
            UIBarButtonItem(image: UIImage(systemName: "folder.badge.plus"), style: .plain, target: self, action: #selector(pickFolderFromFiles))
        ]

        let refresh = UIRefreshControl()
        refresh.tintColor = OmniTheme.accent
        refresh.addTarget(self, action: #selector(reloadGames), for: .valueChanged)
        refreshControl = refresh

        reloadGames()
    }

    @objc private func reloadGames() {
        allGames = RpgDetector.scanDocumentsLibrary()
        applyFilter()
        refreshControl?.endRefreshing()
    }

    private func applyFilter() {
        let q = (searchController.searchBar.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        filteredGames = q.isEmpty ? allGames : allGames.filter { $0.title.lowercased().contains(q) }
        tableView.reloadData()

        if filteredGames.isEmpty {
            let lbl = UILabel()
            lbl.numberOfLines = 0
            lbl.textAlignment = .center
            lbl.textColor = OmniTheme.sub
            lbl.font = .systemFont(ofSize: 14)
            lbl.text = allGames.isEmpty
                ? "Chưa có game RPG Maker nào trên iPhone.\n\n• Mở ứng dụng Tệp (Files) → Trên iPhone của tôi → OmniPlay RPG → Games và chép game (MV / MZ / 2000 / 2003) vào đây.\n\n• Hoặc mở thẻ Laptop PC (0 MB) để chơi thẳng từ Laptop!"
                : "Không tìm thấy game phù hợp."
            tableView.backgroundView = lbl
        } else {
            tableView.backgroundView = nil
        }
    }

    func updateSearchResults(for searchController: UISearchController) { applyFilter() }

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

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { filteredGames.count }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: OmniGameCardCell.reuseId, for: indexPath) as! OmniGameCardCell
        let g = filteredGames[indexPath.row]
        cell.configure(title: g.title, badge: "\(g.engine.rawValue) • Offline", isStream: false, coverURL: g.coverURL, remote: false)
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        let player = PlayerViewController(localGame: filteredGames[indexPath.row])
        present(player, animated: true)
    }
}

// MARK: - Tab 2: Zero-Storage Remote Play from Windows Laptop (OmniPlay-PC-Server)
final class LaptopRemoteViewController: UITableViewController, UISearchResultsUpdating {
    private struct RemoteGame: Decodable {
        let id: String
        let title: String
        let engineLabel: String
        let mode: String
        let hasCover: Bool?
    }

    private var serverBaseURL: String {
        get { UserDefaults.standard.string(forKey: "omni_pc_server_url") ?? "http://192.168.1.9:8765" }
        set { UserDefaults.standard.set(newValue, forKey: "omni_pc_server_url") }
    }

    private var allGames: [RemoteGame] = []
    private var filteredGames: [RemoteGame] = []
    private var isConnected = false
    private let searchController = UISearchController(searchResultsController: nil)
    private let statusLbl = UILabel()
    private let ipLbl = UILabel()

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Laptop PC"
        view.backgroundColor = OmniTheme.bg
        tableView.backgroundColor = OmniTheme.bg
        tableView.separatorStyle = .none
        tableView.estimatedRowHeight = 98
        tableView.rowHeight = UITableView.automaticDimension
        tableView.register(OmniGameCardCell.self, forCellReuseIdentifier: OmniGameCardCell.reuseId)
        tableView.contentInset = UIEdgeInsets(top: 4, left: 0, bottom: 24, right: 0)

        searchController.searchResultsUpdater = self
        searchController.obscuresBackgroundDuringPresentation = false
        searchController.searchBar.placeholder = "Tìm game trên Laptop Windows…"
        navigationItem.searchController = searchController

        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "⚡ Cập nhật", style: .plain, target: self, action: #selector(manualSyncOta))
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(barButtonSystemItem: .refresh, target: self, action: #selector(fetchRemoteGames)),
            UIBarButtonItem(title: "IP", style: .plain, target: self, action: #selector(promptServerIP))
        ]

        let refresh = UIRefreshControl()
        refresh.tintColor = OmniTheme.accent
        refresh.addTarget(self, action: #selector(fetchRemoteGames), for: .valueChanged)
        refreshControl = refresh

        buildHeaderCard()
        fetchRemoteGames()
    }

    private func buildHeaderCard() {
        let wrap = UIView(frame: CGRect(x: 0, y: 0, width: UIScreen.main.bounds.width, height: 112))
        let card = UIView()
        card.backgroundColor = OmniTheme.surface2
        card.layer.cornerRadius = 16
        card.layer.borderWidth = 1
        card.layer.borderColor = OmniTheme.accent.withAlphaComponent(0.32).cgColor
        card.translatesAutoresizingMaskIntoConstraints = false
        wrap.addSubview(card)

        statusLbl.font = .systemFont(ofSize: 12, weight: .bold)
        statusLbl.textColor = OmniTheme.emerald
        statusLbl.text = "● Đang kết nối Laptop (0 MB iPhone)…"
        statusLbl.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(statusLbl)

        ipLbl.font = .monospacedDigitSystemFont(ofSize: 14, weight: .semibold)
        ipLbl.textColor = .white
        ipLbl.text = serverBaseURL
        ipLbl.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(ipLbl)

        let ipBtn = makePillBtn(title: "Đổi IP", bg: OmniTheme.card, action: #selector(promptServerIP))
        let otaBtn = makePillBtn(title: "⚡ Cập nhật OTA", bg: OmniTheme.accent, action: #selector(manualSyncOta))
        let btnRow = UIStackView(arrangedSubviews: [ipBtn, otaBtn])
        btnRow.axis = .horizontal
        btnRow.spacing = 8
        btnRow.distribution = .fillEqually
        btnRow.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(btnRow)

        NSLayoutConstraint.activate([
            card.topAnchor.constraint(equalTo: wrap.topAnchor, constant: 6),
            card.bottomAnchor.constraint(equalTo: wrap.bottomAnchor, constant: -6),
            card.leadingAnchor.constraint(equalTo: wrap.leadingAnchor, constant: 14),
            card.trailingAnchor.constraint(equalTo: wrap.trailingAnchor, constant: -14),

            statusLbl.topAnchor.constraint(equalTo: card.topAnchor, constant: 12),
            statusLbl.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14),
            statusLbl.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -14),

            ipLbl.topAnchor.constraint(equalTo: statusLbl.bottomAnchor, constant: 3),
            ipLbl.leadingAnchor.constraint(equalTo: statusLbl.leadingAnchor),
            ipLbl.trailingAnchor.constraint(equalTo: statusLbl.trailingAnchor),

            btnRow.topAnchor.constraint(equalTo: ipLbl.bottomAnchor, constant: 9),
            btnRow.leadingAnchor.constraint(equalTo: statusLbl.leadingAnchor),
            btnRow.trailingAnchor.constraint(equalTo: statusLbl.trailingAnchor),
            btnRow.heightAnchor.constraint(equalToConstant: 34)
        ])
        tableView.tableHeaderView = wrap
    }

    private func makePillBtn(title: String, bg: UIColor, action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.setTitleColor(.white, for: .normal)
        b.titleLabel?.font = .systemFont(ofSize: 12.5, weight: .bold)
        b.backgroundColor = bg
        b.layer.cornerRadius = 10
        b.addTarget(self, action: action, for: .touchUpInside)
        return b
    }

    private func refreshHeader() {
        ipLbl.text = serverBaseURL
        if isConnected {
            statusLbl.text = "● Đã kết nối • \(allGames.count) game • 0 MB iPhone"
            statusLbl.textColor = OmniTheme.emerald
        } else {
            statusLbl.text = "● Chưa kết nối được Laptop Windows"
            statusLbl.textColor = UIColor.systemOrange
        }
    }

    @objc private func manualSyncOta() {
        syncOtaFromLaptop(silent: false)
    }

    private func syncOtaFromLaptop(silent: Bool) {
        guard let url = URL(string: "\(serverBaseURL)/api/ios_ota_bundle") else { return }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 5.0
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                struct OtaResp: Decodable {
                    let version: String
                    let files: [String: String]
                }
                if let data = data, let parsed = try? JSONDecoder().decode(OtaResp.self, from: data) {
                    let n = OmniOtaStore.applyBundleFiles(parsed.files)
                    if !silent {
                        let ac = UIAlertController(
                            title: "Đã cập nhật OTA (\(parsed.version))",
                            message: "Đã đồng bộ \(n) tệp mới nhất từ Laptop (không cần xóa app hay cài lại file .ipa)!",
                            preferredStyle: .alert
                        )
                        ac.addAction(UIAlertAction(title: "OK", style: .default))
                        self.present(ac, animated: true)
                    }
                } else if !silent {
                    let ac = UIAlertController(
                        title: "Chưa kết nối được Laptop",
                        message: "Hãy mở Start-OmniPlay-PC-Server.bat trên Laptop và kiểm tra lại địa chỉ IP (\(self.serverBaseURL)).",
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
            message: "Mở Start-OmniPlay-PC-Server.bat trên Laptop rồi nhập địa chỉ Wi-Fi (vd: http://192.168.1.9:8765):",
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
        guard let url = URL(string: "\(serverBaseURL)/api/games") else {
            refreshControl?.endRefreshing()
            return
        }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 4.5
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.refreshControl?.endRefreshing()
                if let data = data, let list = try? JSONDecoder().decode([RemoteGame].self, from: data) {
                    self.isConnected = true
                    self.allGames = list
                    self.refreshHeader()
                    self.applyFilter()
                    self.syncOtaFromLaptop(silent: true)
                } else {
                    self.isConnected = false
                    self.allGames = []
                    self.refreshHeader()
                    self.applyFilter()
                }
            }
        }.resume()
    }

    private func applyFilter() {
        let q = (searchController.searchBar.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        filteredGames = q.isEmpty ? allGames : allGames.filter {
            $0.title.lowercased().contains(q) || $0.engineLabel.lowercased().contains(q)
        }
        tableView.reloadData()
        if filteredGames.isEmpty {
            let lbl = UILabel()
            lbl.numberOfLines = 0
            lbl.textAlignment = .center
            lbl.textColor = OmniTheme.sub
            lbl.font = .systemFont(ofSize: 14)
            lbl.text = isConnected
                ? (allGames.isEmpty ? "Chưa có game nào trên Laptop.\nMở trình duyệt trên Laptop để quét thư mục game." : "Không tìm thấy game phù hợp.")
                : "Hãy bật Start-OmniPlay-PC-Server.bat trên Laptop Windows\nrồi bấm nút 'Đổi IP' ở trên."
            tableView.backgroundView = lbl
        } else {
            tableView.backgroundView = nil
        }
    }

    func updateSearchResults(for searchController: UISearchController) { applyFilter() }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { filteredGames.count }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: OmniGameCardCell.reuseId, for: indexPath) as! OmniGameCardCell
        let g = filteredGames[indexPath.row]
        let isStream = g.mode == "stream"
        let cover = (g.hasCover == true) ? URL(string: "\(serverBaseURL)/api/cover/\(g.id)") : nil
        cell.configure(title: g.title, badge: g.engineLabel, isStream: isStream, coverURL: cover, remote: true)
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        let g = filteredGames[indexPath.row]
        let path = g.mode == "stream" ? "/remote_stream.html?id=\(g.id)" : "/play/\(g.id)/"
        if let u = URL(string: "\(serverBaseURL)\(path)") {
            present(PlayerViewController(remoteURL: u), animated: true)
        }
    }
}
