import UIKit

/// AList-inspired OLED Remote File Browser for Laptop Windows
/// - Lists drives, ALL folders, and ALL files (with sizes, icons & RPG Maker engine badges)
/// - Breadcrumb bar for 1-tap jump to any parent folder
/// - 1-tap extract for .zip / .rar / .7z (keeps original archive AND extracted folder!)
/// - 1-tap "Quét & Thêm thư mục này" to add games straight into the library
final class RemoteFileBrowserViewController: UIViewController, UITableViewDataSource, UITableViewDelegate, UISearchResultsUpdating {

    private struct Breadcrumb: Decodable {
        let name: String
        let path: String
    }

    private struct Stats: Decodable {
        let dirs: Int
        let archives: Int
        let files: Int
    }

    private enum SortField: String {
        case date
        case name
        case size

        var shortTitle: String {
            switch self {
            case .date: return "📅 Ngày"
            case .name: return "🔤 Tên"
            case .size: return "📦 Dung lượng"
            }
        }
    }

    private struct BrowseEntry: Decodable {
        let name: String
        let path: String
        let isDir: Bool?
        let kind: String?
        let ext: String?
        let size: Int64?
        let mtime: Double?
        let ctime: Double?
        let addedAt: Double?
        let badge: String?
        let canExtract: Bool?
    }

    private struct BrowseResp: Decodable {
        let path: String
        let parent: String?
        let breadcrumbs: [Breadcrumb]?
        let stats: Stats?
        let entries: [BrowseEntry]
        let error: String?
    }

    private struct ScanResp: Decodable {
        let added: Int?
        let error: String?
    }

    private struct ExtractResp: Decodable {
        let ok: Bool
        let error: String?
        let needPassword: Bool?
        let alreadyExtracted: Bool?
        let extractedName: String?
        let extractedDir: String?
        let tool: String?
        let added: Int?
        let reused: Int?
        let updated: Int?
        let games: [String]?
    }

    private struct FsSizeResp: Decodable {
        let ok: Bool
        let error: String?
        let size: Int64?
        let fileCount: Int?
        let dirCount: Int?
    }

    private struct FsOpResp: Decodable {
        let ok: Bool
        let error: String?
        let newName: String?
        let libraryUpdated: Bool?
        let removedGames: Int?
    }

    private let serverBaseURL: String
    private let onLibraryChanged: (() -> Void)?

    private var currentPath: String = ""
    private var parentPath: String = ""
    private var breadcrumbs: [Breadcrumb] = []
    private var allEntries: [BrowseEntry] = []
    private var filteredEntries: [BrowseEntry] = []
    private var lastStats: Stats?
    private var sortField: SortField = SortField(rawValue: UserDefaults.standard.string(forKey: "omni_browse_sort_field") ?? "") ?? .date
    private var sortAsc: Bool = UserDefaults.standard.bool(forKey: "omni_browse_sort_asc")
    private var sortBarButton: UIBarButtonItem!

    private let searchController = UISearchController(searchResultsController: nil)
    private let crumbScroll = UIScrollView()
    private let crumbStack = UIStackView()
    private let statsLabel = UILabel()
    private let tableView = UITableView(frame: .zero, style: .plain)
    private let footerBar = UIVisualEffectView(effect: UIBlurEffect(style: .systemChromeMaterialDark))
    private let scanBtn = UIButton(type: .system)
    private let refreshCtrl = UIRefreshControl()
    private let loadingOverlay = UIView()
    private let loadingLabel = UILabel()

    private let bgCol = UIColor(red: 0.024, green: 0.031, blue: 0.055, alpha: 1.0)
    private let cardCol = UIColor(red: 0.067, green: 0.094, blue: 0.153, alpha: 1.0)
    private let accentCol = UIColor(red: 0.231, green: 0.510, blue: 0.965, alpha: 1.0)
    private let emeraldCol = UIColor(red: 0.063, green: 0.725, blue: 0.506, alpha: 1.0)
    private let amberCol = UIColor(red: 0.961, green: 0.620, blue: 0.043, alpha: 1.0)
    private let violetCol = UIColor(red: 0.545, green: 0.361, blue: 0.965, alpha: 1.0)
    private let subCol = UIColor(red: 0.580, green: 0.639, blue: 0.722, alpha: 1.0)

    private let hapticLight = UIImpactFeedbackGenerator(style: .light)

    init(serverBaseURL: String, initialPath: String = "", onLibraryChanged: (() -> Void)? = nil) {
        self.serverBaseURL = serverBaseURL
        let saved = UserDefaults.standard.string(forKey: "omni_last_browse_path") ?? ""
        self.currentPath = initialPath.isEmpty ? saved : initialPath
        self.onLibraryChanged = onLibraryChanged
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    override func viewDidLoad() {
        super.viewDidLoad()
        overrideUserInterfaceStyle = .dark
        view.backgroundColor = bgCol
        title = "Tệp Laptop (AList)"

        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "Đóng", style: .plain, target: self, action: #selector(closeSelf))
        sortBarButton = UIBarButtonItem(image: UIImage(systemName: "arrow.up.arrow.down.circle"), menu: buildSortMenu())
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(barButtonSystemItem: .refresh, target: self, action: #selector(reloadCurrent)),
            sortBarButton,
            UIBarButtonItem(image: UIImage(systemName: "arrow.up.circle"), style: .plain, target: self, action: #selector(goUp))
        ]

        searchController.searchResultsUpdater = self
        searchController.obscuresBackgroundDuringPresentation = false
        searchController.searchBar.placeholder = "Lọc tên thư mục, file, .zip, .rar…"
        navigationItem.searchController = searchController
        navigationItem.hidesSearchBarWhenScrolling = false

        setupLayout()
        loadDirectory(currentPath)
    }

    private func setupLayout() {
        // Breadcrumb bar
        crumbScroll.showsHorizontalScrollIndicator = false
        crumbScroll.alwaysBounceHorizontal = true
        crumbScroll.backgroundColor = cardCol
        crumbScroll.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(crumbScroll)

        crumbStack.axis = .horizontal
        crumbStack.spacing = 4
        crumbStack.alignment = .center
        crumbStack.translatesAutoresizingMaskIntoConstraints = false
        crumbScroll.addSubview(crumbStack)

        // Stats strip
        statsLabel.font = .systemFont(ofSize: 11.5, weight: .semibold)
        statsLabel.textColor = subCol
        statsLabel.backgroundColor = bgCol
        statsLabel.text = "  Đang đọc danh sách tệp…"
        statsLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(statsLabel)

        // Table
        tableView.backgroundColor = bgCol
        tableView.separatorColor = UIColor.white.withAlphaComponent(0.08)
        tableView.separatorInset = UIEdgeInsets(top: 0, left: 60, bottom: 0, right: 14)
        tableView.dataSource = self
        tableView.delegate = self
        tableView.rowHeight = 64
        tableView.contentInset = UIEdgeInsets(top: 0, left: 0, bottom: 92, right: 0)
        tableView.scrollIndicatorInsets = UIEdgeInsets(top: 0, left: 0, bottom: 78, right: 0)
        tableView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(tableView)

        refreshCtrl.tintColor = accentCol
        refreshCtrl.addTarget(self, action: #selector(reloadCurrent), for: .valueChanged)
        tableView.refreshControl = refreshCtrl

        // Floating bottom bar
        footerBar.layer.borderWidth = 0.5
        footerBar.layer.borderColor = UIColor.white.withAlphaComponent(0.14).cgColor
        footerBar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(footerBar)

        scanBtn.setTitle("✅ Quét & Thêm game ở thư mục này", for: .normal)
        scanBtn.setTitleColor(.white, for: .normal)
        scanBtn.titleLabel?.font = .systemFont(ofSize: 14.5, weight: .bold)
        scanBtn.backgroundColor = emeraldCol
        scanBtn.layer.cornerRadius = 14
        scanBtn.addTarget(self, action: #selector(scanCurrentDir), for: .touchUpInside)
        scanBtn.translatesAutoresizingMaskIntoConstraints = false
        footerBar.contentView.addSubview(scanBtn)

        // Loading overlay (for extracting huge game archives)
        loadingOverlay.backgroundColor = UIColor.black.withAlphaComponent(0.68)
        loadingOverlay.isHidden = true
        loadingOverlay.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(loadingOverlay)

        let box = UIView()
        box.backgroundColor = cardCol
        box.layer.cornerRadius = 18
        box.layer.borderWidth = 1
        box.layer.borderColor = UIColor.white.withAlphaComponent(0.16).cgColor
        box.translatesAutoresizingMaskIntoConstraints = false
        loadingOverlay.addSubview(box)

        let spinner = UIActivityIndicatorView(style: .large)
        spinner.color = accentCol
        spinner.startAnimating()
        spinner.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(spinner)

        loadingLabel.text = "Đang giải nén trên Laptop…"
        loadingLabel.textColor = .white
        loadingLabel.font = .systemFont(ofSize: 13.5, weight: .semibold)
        loadingLabel.textAlignment = .center
        loadingLabel.numberOfLines = 0
        loadingLabel.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(loadingLabel)

        NSLayoutConstraint.activate([
            crumbScroll.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            crumbScroll.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            crumbScroll.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            crumbScroll.heightAnchor.constraint(equalToConstant: 42),

            crumbStack.topAnchor.constraint(equalTo: crumbScroll.topAnchor),
            crumbStack.bottomAnchor.constraint(equalTo: crumbScroll.bottomAnchor),
            crumbStack.leadingAnchor.constraint(equalTo: crumbScroll.leadingAnchor, constant: 12),
            crumbStack.trailingAnchor.constraint(equalTo: crumbScroll.trailingAnchor, constant: -12),
            crumbStack.heightAnchor.constraint(equalTo: crumbScroll.heightAnchor),

            statsLabel.topAnchor.constraint(equalTo: crumbScroll.bottomAnchor),
            statsLabel.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 14),
            statsLabel.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -14),
            statsLabel.heightAnchor.constraint(equalToConstant: 26),

            tableView.topAnchor.constraint(equalTo: statsLabel.bottomAnchor),
            tableView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            tableView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            tableView.bottomAnchor.constraint(equalTo: view.bottomAnchor),

            footerBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            footerBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            footerBar.bottomAnchor.constraint(equalTo: view.bottomAnchor),

            scanBtn.topAnchor.constraint(equalTo: footerBar.contentView.topAnchor, constant: 10),
            scanBtn.leadingAnchor.constraint(equalTo: footerBar.contentView.leadingAnchor, constant: 14),
            scanBtn.trailingAnchor.constraint(equalTo: footerBar.contentView.trailingAnchor, constant: -14),
            scanBtn.heightAnchor.constraint(equalToConstant: 46),
            scanBtn.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -10),

            loadingOverlay.topAnchor.constraint(equalTo: view.topAnchor),
            loadingOverlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            loadingOverlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            loadingOverlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),

            box.centerXAnchor.constraint(equalTo: loadingOverlay.centerXAnchor),
            box.centerYAnchor.constraint(equalTo: loadingOverlay.centerYAnchor),
            box.widthAnchor.constraint(equalToConstant: 260),

            spinner.topAnchor.constraint(equalTo: box.topAnchor, constant: 22),
            spinner.centerXAnchor.constraint(equalTo: box.centerXAnchor),

            loadingLabel.topAnchor.constraint(equalTo: spinner.bottomAnchor, constant: 14),
            loadingLabel.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 16),
            loadingLabel.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -16),
            loadingLabel.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -20)
        ])
    }

    @objc private func closeSelf() {
        dismiss(animated: true)
    }

    @objc private func reloadCurrent() {
        loadDirectory(currentPath)
    }

    @objc private func goUp() {
        if !currentPath.isEmpty {
            loadDirectory(parentPath)
        }
    }

    private func renderBreadcrumbs() {
        crumbStack.arrangedSubviews.forEach { $0.removeFromSuperview() }
        let list = breadcrumbs.isEmpty ? [Breadcrumb(name: "Ổ đĩa", path: "")] : breadcrumbs
        for (idx, c) in list.enumerated() {
            if idx > 0 {
                let sep = UILabel()
                sep.text = "›"
                sep.font = .systemFont(ofSize: 13, weight: .bold)
                sep.textColor = subCol
                crumbStack.addArrangedSubview(sep)
            }
            let b = UIButton(type: .system)
            b.setTitle(idx == 0 ? "💻 \(c.name)" : c.name, for: .normal)
            let isLast = idx == list.count - 1
            b.setTitleColor(isLast ? .white : UIColor(red: 0.58, green: 0.77, blue: 1.0, alpha: 1.0), for: .normal)
            b.titleLabel?.font = .systemFont(ofSize: 12.5, weight: isLast ? .bold : .semibold)
            b.backgroundColor = isLast ? accentCol.withAlphaComponent(0.28) : UIColor.white.withAlphaComponent(0.06)
            b.layer.cornerRadius = 9
            b.contentEdgeInsets = UIEdgeInsets(top: 5, left: 10, bottom: 5, right: 10)
            b.tag = idx
            b.addTarget(self, action: #selector(onCrumbTapped(_:)), for: .touchUpInside)
            crumbStack.addArrangedSubview(b)
        }
        DispatchQueue.main.async {
            let maxX = max(0, self.crumbScroll.contentSize.width - self.crumbScroll.bounds.width)
            self.crumbScroll.setContentOffset(CGPoint(x: maxX, y: 0), animated: true)
        }
    }

    @objc private func onCrumbTapped(_ sender: UIButton) {
        let idx = sender.tag
        guard idx >= 0 && idx < breadcrumbs.count else { return }
        loadDirectory(breadcrumbs[idx].path)
    }

    private func buildSortMenu() -> UIMenu {
        let fieldsSection = UIMenu(title: "Sắp xếp theo", options: .displayInline, children: [
            UIAction(title: "📅 Ngày tải / sửa", state: sortField == .date ? .on : .off) { [weak self] _ in
                self?.changeSortField(.date)
            },
            UIAction(title: "🔤 Tên", state: sortField == .name ? .on : .off) { [weak self] _ in
                self?.changeSortField(.name)
            },
            UIAction(title: "📦 Dung lượng", state: sortField == .size ? .on : .off) { [weak self] _ in
                self?.changeSortField(.size)
            }
        ])
        let dirSection = UIMenu(title: "Thứ tự", options: .displayInline, children: [
            UIAction(title: "⬇️ Giảm dần (Từ trên xuống)", state: !sortAsc ? .on : .off) { [weak self] _ in
                self?.changeSortDirection(asc: false)
            },
            UIAction(title: "⬆️ Tăng dần (Từ dưới lên)", state: sortAsc ? .on : .off) { [weak self] _ in
                self?.changeSortDirection(asc: true)
            }
        ])
        return UIMenu(title: "Sắp xếp tệp", children: [fieldsSection, dirSection])
    }

    private func changeSortField(_ field: SortField) {
        if sortField == field {
            sortAsc.toggle()
        } else {
            sortField = field
            sortAsc = (field == .name)
        }
        UserDefaults.standard.set(sortField.rawValue, forKey: "omni_browse_sort_field")
        UserDefaults.standard.set(sortAsc, forKey: "omni_browse_sort_asc")
        sortBarButton.menu = buildSortMenu()
        hapticLight.impactOccurred()
        updateStatsLabel()
        applyFilter()
    }

    private func changeSortDirection(asc: Bool) {
        sortAsc = asc
        UserDefaults.standard.set(sortAsc, forKey: "omni_browse_sort_asc")
        sortBarButton.menu = buildSortMenu()
        hapticLight.impactOccurred()
        updateStatsLabel()
        applyFilter()
    }

    private func updateStatsLabel() {
        let isRoot = currentPath.isEmpty
        let arrow = sortAsc ? "↑" : "↓"
        if let st = lastStats {
            if isRoot {
                statsLabel.text = "Chọn ổ đĩa Laptop Windows (\(st.dirs) ổ)"
            } else {
                statsLabel.text = "\(st.dirs) thư mục • \(st.archives) nén • \(st.files) tệp • \(sortField.shortTitle) \(arrow)"
            }
        } else {
            statsLabel.text = isRoot ? "\(allEntries.count) ổ đĩa" : "\(allEntries.count) mục • \(sortField.shortTitle) \(arrow)"
        }
    }

    private func loadDirectory(_ path: String) {
        let encoded = path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        guard let url = URL(string: "\(serverBaseURL)/api/browse?path=\(encoded)") else {
            refreshCtrl.endRefreshing()
            return
        }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 10.0

        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.refreshCtrl.endRefreshing()
                guard let data = data, let parsed = try? JSONDecoder().decode(BrowseResp.self, from: data) else {
                    self.statsLabel.text = "Không kết nối được Laptop: \(err?.localizedDescription ?? "Lỗi đọc")"
                    return
                }
                if let e = parsed.error, !e.isEmpty, !path.isEmpty {
                    UserDefaults.standard.set("", forKey: "omni_last_browse_path")
                    self.loadDirectory("")
                    return
                }
                self.currentPath = parsed.path
                UserDefaults.standard.set(parsed.path, forKey: "omni_last_browse_path")
                self.parentPath = parsed.parent ?? ""
                self.breadcrumbs = parsed.breadcrumbs ?? [Breadcrumb(name: "Ổ đĩa", path: "")]
                self.allEntries = parsed.entries
                let isRoot = self.currentPath.isEmpty
                self.scanBtn.isEnabled = !isRoot
                self.scanBtn.alpha = isRoot ? 0.45 : 1.0
                self.lastStats = parsed.stats
                self.updateStatsLabel()
                self.renderBreadcrumbs()
                self.applyFilter()
            }
        }.resume()
    }

    private func applyFilter() {
        let q = (searchController.searchBar.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        var list = q.isEmpty ? allEntries : allEntries.filter {
            $0.name.lowercased().contains(q) || ($0.badge ?? "").lowercased().contains(q)
        }
        if !currentPath.isEmpty && list.count > 1 {
            let asc = sortAsc
            let field = sortField
            list.sort { a, b in
                let ta = a.addedAt ?? a.mtime ?? 0
                let tb = b.addedAt ?? b.mtime ?? 0
                switch field {
                case .date:
                    if ta != tb { return asc ? (ta < tb) : (ta > tb) }
                    return a.name.localizedCaseInsensitiveCompare(b.name) == .orderedAscending
                case .size:
                    let sa = a.size ?? 0
                    let sb = b.size ?? 0
                    if sa != sb { return asc ? (sa < sb) : (sa > sb) }
                    if ta != tb { return ta > tb }
                    return a.name.localizedCaseInsensitiveCompare(b.name) == .orderedAscending
                case .name:
                    let ga = (a.isDir == true) ? 0 : 1
                    let gb = (b.isDir == true) ? 0 : 1
                    if ga != gb { return ga < gb }
                    let cmp = a.name.localizedCaseInsensitiveCompare(b.name)
                    return asc ? (cmp == .orderedAscending) : (cmp == .orderedDescending)
                }
            }
        }
        filteredEntries = list
        tableView.reloadData()
    }

    func updateSearchResults(for searchController: UISearchController) {
        applyFilter()
    }

    private func setLoading(_ on: Bool, text: String = "") {
        loadingOverlay.isHidden = !on
        if !text.isEmpty { loadingLabel.text = text }
    }

    private func showAlert(title: String, message: String) {
        let ac = UIAlertController(title: title, message: message, preferredStyle: .alert)
        ac.addAction(UIAlertAction(title: "OK", style: .default))
        present(ac, animated: true)
    }

    @objc private func scanCurrentDir() {
        hapticLight.impactOccurred()
        guard !currentPath.isEmpty else {
            showAlert(title: "Chọn thư mục trước", message: "Hãy mở vào một ổ đĩa hoặc thư mục chứa game trên Laptop.")
            return
        }
        guard let url = URL(string: "\(serverBaseURL)/api/scan") else { return }
        setLoading(true, text: "Đang quét tìm game RPG Maker…")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 60.0
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["path": currentPath])
        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.setLoading(false)
                guard let data = data, let parsed = try? JSONDecoder().decode(ScanResp.self, from: data) else {
                    self.showAlert(title: "Lỗi quét thư mục", message: err?.localizedDescription ?? "Không kết nối được Laptop.")
                    return
                }
                if let e = parsed.error, !e.isEmpty {
                    self.showAlert(title: "Không quét được", message: e)
                    return
                }
                let added = parsed.added ?? 0
                self.onLibraryChanged?()
                self.showAlert(
                    title: added > 0 ? "Đã thêm / cập nhật \(added) game!" : "Quét xong",
                    message: added > 0 ? "Quay lại danh sách Laptop PC để chơi ngay!" : "Không tìm thấy thư mục game RPG Maker hợp lệ nào ở đây."
                )
            }
        }.resume()
    }

    private func promptExtractOptions(for entry: BrowseEntry) {
        hapticLight.impactOccurred()
        let sheet = UIAlertController(
            title: entry.name,
            message: "Giải nén trên Laptop (luôn giữ lại tệp nén gốc và tạo thư mục mới cạnh bên!)",
            preferredStyle: .actionSheet
        )
        sheet.addAction(UIAlertAction(title: "📦 Giải nén & Tự thêm game (Giữ file gốc)", style: .default) { _ in
            self.runExtract(entry: entry, autoScan: true, password: "")
        })
        sheet.addAction(UIAlertAction(title: "📂 Chỉ giải nén ra thư mục mới (Giữ file gốc)", style: .default) { _ in
            self.runExtract(entry: entry, autoScan: false, password: "")
        })
        sheet.addAction(UIAlertAction(title: "🔐 Giải nén có mật khẩu…", style: .default) { _ in
            self.promptPasswordAndExtract(entry: entry)
        })
        sheet.addAction(UIAlertAction(title: "✏️ Đổi tên tệp nén", style: .default) { _ in
            self.promptRenameEntry(entry)
        })
        sheet.addAction(UIAlertAction(title: "🗑 Xóa tệp nén", style: .destructive) { _ in
            self.confirmDeleteEntry(entry)
        })
        sheet.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        if let pop = sheet.popoverPresentationController {
            pop.sourceView = view
            pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        }
        present(sheet, animated: true)
    }

    private func promptPasswordAndExtract(entry: BrowseEntry) {
        let ac = UIAlertController(title: "Mật khẩu tệp nén", message: "Nhập mật khẩu cho \(entry.name):", preferredStyle: .alert)
        ac.addTextField { tf in
            tf.placeholder = "Mật khẩu…"
            tf.isSecureTextEntry = true
        }
        ac.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        ac.addAction(UIAlertAction(title: "Giải nén & Thêm game", style: .default) { _ in
            let pw = ac.textFields?.first?.text ?? ""
            self.runExtract(entry: entry, autoScan: true, password: pw)
        })
        present(ac, animated: true)
    }

    private func runExtract(entry: BrowseEntry, autoScan: Bool, password: String) {
        guard let url = URL(string: "\(serverBaseURL)/api/extract") else { return }
        setLoading(true, text: "Đang giải nén \(entry.name)\ntrên Laptop Windows…\n(Giữ nguyên file nén gốc)")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 300.0
        let payload: [String: Any] = [
            "path": entry.path,
            "autoScan": autoScan,
            "password": password
        ]
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.setLoading(false)
                guard let data = data, let parsed = try? JSONDecoder().decode(ExtractResp.self, from: data) else {
                    self.showAlert(title: "Lỗi giải nén", message: err?.localizedDescription ?? "Không nhận được phản hồi từ Laptop.")
                    return
                }
                if !parsed.ok {
                    if parsed.needPassword == true {
                        self.promptPasswordAndExtract(entry: entry)
                        return
                    }
                    self.showAlert(title: "Giải nén thất bại", message: parsed.error ?? "Không rõ nguyên nhân.")
                    return
                }
                let folderName = parsed.extractedName ?? "thư mục mới"
                let added = parsed.added ?? 0
                let reused = parsed.reused ?? 0
                let updated = parsed.updated ?? 0
                let alreadyExtracted = parsed.alreadyExtracted == true
                let tool = parsed.tool ?? ""
                self.loadDirectory(self.currentPath)
                if added > 0 || reused > 0 || updated > 0 { self.onLibraryChanged?() }
                if alreadyExtracted {
                    var msg = "Tệp \(entry.name) đã được giải nén sẵn ở thư mục:\n• \(folderName)\n\nOmniPlay đã tái sử dụng bản cũ (không tạo thư mục trùng & giữ nguyên toàn bộ Save, tệp nén gốc vẫn giữ nguyên)!"
                    if autoScan {
                        msg += added > 0
                            ? "\n\n✅ Đã thêm lại \(added) game vào thư viện — chơi ngay với Save cũ!"
                            : "\n\n✅ Game đã sẵn sàng trong thư viện — chơi ngay với Save cũ!"
                    }
                    self.showAlert(title: "📂 Đã có sẵn bản giải nén!", message: msg)
                } else {
                    var msg = "Đã giải nén bằng \(tool) ra thư mục:\n• \(folderName)\n(Tệp nén gốc \(entry.name) vẫn được giữ nguyên!)"
                    if autoScan {
                        if added > 0 {
                            msg += "\n\n✅ Đã tự thêm \(added) game vào thư viện!"
                        } else if reused > 0 {
                            msg += "\n\n✅ Game đã có sẵn trong thư viện (giữ nguyên Save) — mở lên chơi ngay!"
                        } else if updated > 0 {
                            msg += "\n\n✅ Đã cập nhật đường dẫn game trong thư viện — mở lên chơi ngay!"
                        } else {
                            msg += "\n\n(Không tự nhận diện được game RPG Maker bên trong — bạn có thể mở thư mục đó để kiểm tra.)"
                        }
                    }
                    self.showAlert(title: "🎉 Giải nén hoàn tất!", message: msg)
                }
            }
        }.resume()
    }

    private func formatTimestamp(_ ts: Double?) -> String {
        guard let ts = ts, ts > 0 else { return "" }
        let diff = Int(Date().timeIntervalSince1970 - ts)
        if diff >= 0 {
            if diff < 120 { return "Vừa xong" }
            if diff < 3600 { return "\(diff / 60) phút trước" }
            if diff < 86400 { return "\(diff / 3600) giờ trước" }
        }
        let d = Date(timeIntervalSince1970: ts)
        let cal = Calendar.current
        let df = DateFormatter()
        df.dateFormat = cal.component(.year, from: d) == cal.component(.year, from: Date()) ? "dd/MM HH:mm" : "dd/MM/yyyy"
        return df.string(from: d)
    }

    private func isRecent24h(_ ts: Double?) -> Bool {
        guard let ts = ts, ts > 0 else { return false }
        return (Date().timeIntervalSince1970 - ts) < 86400
    }

    private func formatBytes(_ bytes: Int64) -> String {
        if bytes <= 0 { return "" }
        let kb = Double(bytes) / 1024.0
        if kb < 1024 { return String(format: "%.0f KB", kb) }
        let mb = kb / 1024.0
        if mb < 1024 { return String(format: "%.1f MB", mb) }
        return String(format: "%.2f GB", mb / 1024.0)
    }

    // MARK: - UITableViewDataSource / Delegate
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        filteredEntries.count
    }

    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "fileCell") ?? UITableViewCell(style: .subtitle, reuseIdentifier: "fileCell")
        let entry = filteredEntries[indexPath.row]
        let isDir = entry.isDir == true
        let kind = entry.kind ?? (isDir ? "dir" : "file")
        let canExtract = entry.canExtract == true

        cell.backgroundColor = bgCol
        let selBg = UIView()
        selBg.backgroundColor = cardCol
        cell.selectedBackgroundView = selBg

        var cfg = UIListContentConfiguration.subtitleCell()
        cfg.text = entry.name
        cfg.textProperties.color = .white
        cfg.textProperties.font = .systemFont(ofSize: 14.5, weight: isDir || canExtract ? .semibold : .regular)
        cfg.textProperties.numberOfLines = 1
        cfg.secondaryTextProperties.color = subCol
        cfg.secondaryTextProperties.font = .systemFont(ofSize: 11.5, weight: .medium)

        let iconName: String
        let iconColor: UIColor
        let tsVal = entry.addedAt ?? entry.mtime
        let tsStr = kind == "drive" ? "" : formatTimestamp(tsVal)
        let newPrefix = (sortField == .date && isRecent24h(tsVal)) ? "🆕 " : ""
        if kind == "drive" {
            iconName = "externaldrive.fill"
            iconColor = accentCol
            cfg.secondaryText = "Ổ đĩa trên Laptop Windows"
        } else if isDir {
            iconName = "folder.fill"
            iconColor = (entry.badge ?? "").isEmpty ? accentCol : emeraldCol
            let base = (entry.badge ?? "").isEmpty ? "Thư mục" : "🎮 \(entry.badge!)"
            cfg.secondaryText = newPrefix + (tsStr.isEmpty ? base : "\(base) • \(tsStr)")
            if !(entry.badge ?? "").isEmpty { cfg.secondaryTextProperties.color = emeraldCol }
        } else if canExtract {
            iconName = "doc.zipper"
            iconColor = amberCol
            var parts = ["Tệp nén \(entry.badge ?? "")"]
            let sz = formatBytes(entry.size ?? 0)
            if !sz.isEmpty { parts.append(sz) }
            if !tsStr.isEmpty { parts.append(tsStr) }
            parts.append("Chạm để giải nén")
            cfg.secondaryText = newPrefix + parts.joined(separator: " • ")
            cfg.secondaryTextProperties.color = amberCol
        } else if kind == "exe" {
            iconName = "app.badge"
            iconColor = violetCol
            var parts = ["Ứng dụng"]
            let sz = formatBytes(entry.size ?? 0)
            if !sz.isEmpty { parts.append(sz) }
            if !tsStr.isEmpty { parts.append(tsStr) }
            cfg.secondaryText = newPrefix + parts.joined(separator: " • ")
        } else if kind == "image" {
            iconName = "photo"
            iconColor = emeraldCol
            var parts = ["Hình ảnh"]
            let sz = formatBytes(entry.size ?? 0)
            if !sz.isEmpty { parts.append(sz) }
            if !tsStr.isEmpty { parts.append(tsStr) }
            cfg.secondaryText = newPrefix + parts.joined(separator: " • ")
        } else if kind == "audio" {
            iconName = "music.note"
            iconColor = UIColor.systemPink
            var parts = ["Âm thanh"]
            let sz = formatBytes(entry.size ?? 0)
            if !sz.isEmpty { parts.append(sz) }
            if !tsStr.isEmpty { parts.append(tsStr) }
            cfg.secondaryText = newPrefix + parts.joined(separator: " • ")
        } else {
            iconName = "doc.text"
            iconColor = subCol
            var parts: [String] = []
            let sz = formatBytes(entry.size ?? 0)
            if !sz.isEmpty { parts.append(sz) }
            if !tsStr.isEmpty { parts.append(tsStr) }
            cfg.secondaryText = newPrefix + (parts.isEmpty ? "Tệp" : parts.joined(separator: " • "))
        }

        cfg.image = UIImage(systemName: iconName)?.withRenderingMode(.alwaysTemplate)
        cfg.imageProperties.tintColor = iconColor
        cfg.imageProperties.maximumSize = CGSize(width: 28, height: 28)
        cell.contentConfiguration = cfg

        if canExtract {
            let pill = UILabel()
            pill.text = "Giải nén"
            pill.font = .systemFont(ofSize: 11.5, weight: .bold)
            pill.textColor = .black
            pill.backgroundColor = amberCol
            pill.textAlignment = .center
            pill.layer.cornerRadius = 10
            pill.clipsToBounds = true
            pill.frame = CGRect(x: 0, y: 0, width: 68, height: 26)
            cell.accessoryView = pill
        } else if isDir {
            cell.accessoryView = nil
            cell.accessoryType = .disclosureIndicator
        } else {
            cell.accessoryView = nil
            cell.accessoryType = .none
        }
        return cell
    }

    private func fetchFolderSize(_ entry: BrowseEntry) {
        let encoded = entry.path.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        guard let url = URL(string: "\(serverBaseURL)/api/fs/size?path=\(encoded)") else { return }
        setLoading(true, text: "Đang tính dung lượng\n\(entry.name)…")
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 120.0
        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.setLoading(false)
                guard let data = data, let parsed = try? JSONDecoder().decode(FsSizeResp.self, from: data) else {
                    self.showAlert(title: "Lỗi tính dung lượng", message: err?.localizedDescription ?? "Không kết nối được Laptop.")
                    return
                }
                if !parsed.ok {
                    self.showAlert(title: "Không tính được", message: parsed.error ?? "Lỗi không rõ.")
                    return
                }
                let szTxt = self.formatBytes(parsed.size ?? 0)
                let fc = parsed.fileCount ?? 0
                let dc = parsed.dirCount ?? 0
                self.showAlert(
                    title: "📊 \(entry.name)",
                    message: "Tổng dung lượng: \(szTxt.isEmpty ? "0 B" : szTxt)\n• \(fc) tệp\n• \(dc) thư mục con"
                )
            }
        }.resume()
    }

    private func promptRenameEntry(_ entry: BrowseEntry) {
        let ac = UIAlertController(title: "Đổi tên", message: "Nhập tên mới cho \(entry.name):", preferredStyle: .alert)
        ac.addTextField { tf in
            tf.text = entry.name
            tf.clearButtonMode = .whileEditing
        }
        ac.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        ac.addAction(UIAlertAction(title: "Lưu", style: .default) { _ in
            let next = (ac.textFields?.first?.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !next.isEmpty, next != entry.name else { return }
            self.runRenameEntry(entry, newName: next)
        })
        present(ac, animated: true)
    }

    private func runRenameEntry(_ entry: BrowseEntry, newName: String) {
        guard let url = URL(string: "\(serverBaseURL)/api/fs/rename") else { return }
        setLoading(true, text: "Đang đổi tên…")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 30.0
        let payload: [String: Any] = ["path": entry.path, "newName": newName]
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.setLoading(false)
                guard let data = data, let parsed = try? JSONDecoder().decode(FsOpResp.self, from: data) else {
                    self.showAlert(title: "Lỗi đổi tên", message: err?.localizedDescription ?? "Không kết nối được Laptop.")
                    return
                }
                if !parsed.ok {
                    self.showAlert(title: "Không đổi tên được", message: parsed.error ?? "Lỗi không rõ.")
                    return
                }
                self.loadDirectory(self.currentPath)
                if parsed.libraryUpdated == true { self.onLibraryChanged?() }
            }
        }.resume()
    }

    private func confirmDeleteEntry(_ entry: BrowseEntry) {
        let kindLbl = (entry.isDir == true) ? "thư mục" : "tệp"
        let ac = UIAlertController(
            title: "Xóa vĩnh viễn \(kindLbl)?",
            message: "Bạn có chắc muốn xóa \"\(entry.name)\" trên ổ cứng Laptop? Hành động này không thể hoàn tác.",
            preferredStyle: .alert
        )
        ac.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        ac.addAction(UIAlertAction(title: "Xóa vĩnh viễn", style: .destructive) { _ in
            self.runDeleteEntry(entry)
        })
        present(ac, animated: true)
    }

    private func runDeleteEntry(_ entry: BrowseEntry) {
        guard let url = URL(string: "\(serverBaseURL)/api/fs/delete") else { return }
        setLoading(true, text: "Đang xóa \(entry.name)…")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 120.0
        let payload: [String: Any] = ["path": entry.path]
        req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.setLoading(false)
                guard let data = data, let parsed = try? JSONDecoder().decode(FsOpResp.self, from: data) else {
                    self.showAlert(title: "Lỗi xóa", message: err?.localizedDescription ?? "Không kết nối được Laptop.")
                    return
                }
                if !parsed.ok {
                    self.showAlert(title: "Không xóa được", message: parsed.error ?? "Lỗi không rõ.")
                    return
                }
                self.loadDirectory(self.currentPath)
                if (parsed.removedGames ?? 0) > 0 { self.onLibraryChanged?() }
            }
        }.resume()
    }

    private func promptFileActions(for entry: BrowseEntry) {
        hapticLight.impactOccurred()
        let sheet = UIAlertController(title: entry.name, message: "Tác vụ tệp trên Laptop Windows", preferredStyle: .actionSheet)
        sheet.addAction(UIAlertAction(title: "✏️ Đổi tên", style: .default) { _ in
            self.promptRenameEntry(entry)
        })
        sheet.addAction(UIAlertAction(title: "🗑 Xóa vĩnh viễn", style: .destructive) { _ in
            self.confirmDeleteEntry(entry)
        })
        sheet.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        if let pop = sheet.popoverPresentationController {
            pop.sourceView = view
            pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        }
        present(sheet, animated: true)
    }

    func tableView(_ tableView: UITableView, trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath) -> UISwipeActionsConfiguration? {
        let entry = filteredEntries[indexPath.row]
        if (entry.kind ?? "") == "drive" { return nil }
        var actions: [UIContextualAction] = []
        let delAct = UIContextualAction(style: .destructive, title: "Xóa") { [weak self] _, _, done in
            done(true)
            self?.confirmDeleteEntry(entry)
        }
        delAct.image = UIImage(systemName: "trash")
        actions.append(delAct)

        let renAct = UIContextualAction(style: .normal, title: "Đổi tên") { [weak self] _, _, done in
            done(true)
            self?.promptRenameEntry(entry)
        }
        renAct.backgroundColor = accentCol
        renAct.image = UIImage(systemName: "pencil")
        actions.append(renAct)

        if entry.isDir == true {
            let szAct = UIContextualAction(style: .normal, title: "Dung lượng") { [weak self] _, _, done in
                done(true)
                self?.fetchFolderSize(entry)
            }
            szAct.backgroundColor = violetCol
            szAct.image = UIImage(systemName: "chart.pie")
            actions.append(szAct)
        }
        let cfg = UISwipeActionsConfiguration(actions: actions)
        cfg.performsFirstActionWithFullSwipe = false
        return cfg
    }

    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        let entry = filteredEntries[indexPath.row]
        if entry.isDir == true {
            loadDirectory(entry.path)
        } else if entry.canExtract == true {
            promptExtractOptions(for: entry)
        } else {
            promptFileActions(for: entry)
        }
    }
}
