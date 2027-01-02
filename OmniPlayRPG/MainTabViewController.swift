import UIKit
import UniformTypeIdentifiers

// Shared OLED iPhone 13 Arcade Theme (Delta / App Store inspired)
private enum OmniTheme {
    static let bg = UIColor(red: 0.024, green: 0.031, blue: 0.055, alpha: 1.0)         // #06080E
    static let card = UIColor(red: 0.063, green: 0.086, blue: 0.141, alpha: 1.0)       // #101624
    static let surface2 = UIColor(red: 0.094, green: 0.129, blue: 0.212, alpha: 1.0)   // #182136
    static let border = UIColor(red: 0.580, green: 0.639, blue: 0.722, alpha: 0.16)
    static let accent = UIColor(red: 0.231, green: 0.510, blue: 0.965, alpha: 1.0)     // #3B82F6
    static let accentDeep = UIColor(red: 0.145, green: 0.388, blue: 0.922, alpha: 1.0) // #2563EB
    static let violet = UIColor(red: 0.545, green: 0.361, blue: 0.965, alpha: 1.0)     // #8B5CF6
    static let violetDeep = UIColor(red: 0.427, green: 0.157, blue: 0.851, alpha: 1.0) // #6D28D9
    static let emerald = UIColor(red: 0.063, green: 0.725, blue: 0.506, alpha: 1.0)    // #10B981
    static let sub = UIColor(red: 0.580, green: 0.639, blue: 0.722, alpha: 1.0)        // #94A3B8
}

// Shared in-memory cover cache for smooth 60fps scrolling without flickering
private final class OmniImageCache {
    static let shared = NSCache<NSURL, UIImage>()
}

// Simple reusable gradient background view
private final class OmniGradientView: UIView {
    private let grad = CAGradientLayer()
    init(colors: [UIColor], start: CGPoint = CGPoint(x: 0, y: 0), end: CGPoint = CGPoint(x: 1, y: 1)) {
        super.init(frame: .zero)
        grad.colors = colors.map { $0.cgColor }
        grad.startPoint = start
        grad.endPoint = end
        layer.insertSublayer(grad, at: 0)
        isUserInteractionEnabled = false
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }
    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        grad.frame = bounds
        CATransaction.commit()
    }
}

// MARK: - Root Tab Bar (OLED iOS 15+ Appearance tuned for iPhone 13)
final class MainTabViewController: UITabBarController {
    override var childForStatusBarHidden: UIViewController? { presentedViewController ?? selectedViewController }
    override var childForHomeIndicatorAutoHidden: UIViewController? { presentedViewController ?? selectedViewController }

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
        itemApp.selected.titleTextAttributes = [.foregroundColor: OmniTheme.accent, .font: UIFont.systemFont(ofSize: 10.5, weight: .bold)]
        itemApp.normal.iconColor = OmniTheme.sub
        itemApp.normal.titleTextAttributes = [.foregroundColor: OmniTheme.sub, .font: UIFont.systemFont(ofSize: 10.5, weight: .medium)]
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
        nav.navigationBar.prefersLargeTitles = false
        let navApp = UINavigationBarAppearance()
        navApp.configureWithDefaultBackground()
        navApp.backgroundColor = OmniTheme.bg.withAlphaComponent(0.90)
        navApp.backgroundEffect = UIBlurEffect(style: .systemChromeMaterialDark)
        navApp.titleTextAttributes = [.foregroundColor: UIColor.white, .font: UIFont.systemFont(ofSize: 17, weight: .bold)]
        navApp.largeTitleTextAttributes = [.foregroundColor: UIColor.white, .font: UIFont.systemFont(ofSize: 32, weight: .heavy)]
        navApp.shadowColor = .clear
        nav.navigationBar.standardAppearance = navApp
        nav.navigationBar.scrollEdgeAppearance = navApp
        nav.navigationBar.tintColor = OmniTheme.accent
        return nav
    }
}

// MARK: - Helper for Glass Empty State Card
private func makeEmptyStateView(icon: String, title: String, message: String, actionTitle: String? = nil, target: Any? = nil, action: Selector? = nil) -> UIView {
    let wrap = UIView()
    let card = UIView()
    card.backgroundColor = OmniTheme.card
    card.layer.cornerRadius = 22
    card.layer.borderWidth = 1
    card.layer.borderColor = OmniTheme.border.cgColor
    card.translatesAutoresizingMaskIntoConstraints = false
    wrap.addSubview(card)

    let badge = OmniGradientView(colors: [OmniTheme.accent.withAlphaComponent(0.9), OmniTheme.violet.withAlphaComponent(0.9)])
    badge.layer.cornerRadius = 32
    badge.clipsToBounds = true
    badge.translatesAutoresizingMaskIntoConstraints = false
    card.addSubview(badge)

    let iconView = UIImageView(image: UIImage(systemName: icon))
    iconView.tintColor = .white
    iconView.contentMode = .scaleAspectFit
    iconView.translatesAutoresizingMaskIntoConstraints = false
    badge.addSubview(iconView)

    let tLbl = UILabel()
    tLbl.text = title
    tLbl.textColor = .white
    tLbl.font = .systemFont(ofSize: 17.5, weight: .bold)
    tLbl.textAlignment = .center
    tLbl.translatesAutoresizingMaskIntoConstraints = false
    card.addSubview(tLbl)

    let mLbl = UILabel()
    mLbl.text = message
    mLbl.textColor = OmniTheme.sub
    mLbl.font = .systemFont(ofSize: 13.5, weight: .regular)
    mLbl.textAlignment = .center
    mLbl.numberOfLines = 0
    mLbl.translatesAutoresizingMaskIntoConstraints = false
    card.addSubview(mLbl)

    var lastAnchor: NSLayoutYAxisAnchor = mLbl.bottomAnchor
    if let actionTitle = actionTitle, let target = target, let action = action {
        let btn = UIButton(type: .system)
        btn.setTitle(actionTitle, for: .normal)
        btn.setTitleColor(.white, for: .normal)
        btn.titleLabel?.font = .systemFont(ofSize: 14, weight: .bold)
        btn.backgroundColor = OmniTheme.accent
        btn.layer.cornerRadius = 12
        btn.contentEdgeInsets = UIEdgeInsets(top: 10, left: 20, bottom: 10, right: 20)
        btn.addTarget(target, action: action, for: .touchUpInside)
        btn.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(btn)
        NSLayoutConstraint.activate([
            btn.topAnchor.constraint(equalTo: mLbl.bottomAnchor, constant: 16),
            btn.centerXAnchor.constraint(equalTo: card.centerXAnchor)
        ])
        lastAnchor = btn.bottomAnchor
    }

    NSLayoutConstraint.activate([
        card.centerXAnchor.constraint(equalTo: wrap.centerXAnchor),
        card.centerYAnchor.constraint(equalTo: wrap.centerYAnchor, constant: 32),
        card.leadingAnchor.constraint(greaterThanOrEqualTo: wrap.leadingAnchor, constant: 24),
        card.trailingAnchor.constraint(lessThanOrEqualTo: wrap.trailingAnchor, constant: -24),
        card.widthAnchor.constraint(lessThanOrEqualToConstant: 360),

        badge.topAnchor.constraint(equalTo: card.topAnchor, constant: 24),
        badge.centerXAnchor.constraint(equalTo: card.centerXAnchor),
        badge.widthAnchor.constraint(equalToConstant: 64),
        badge.heightAnchor.constraint(equalToConstant: 64),

        iconView.centerXAnchor.constraint(equalTo: badge.centerXAnchor),
        iconView.centerYAnchor.constraint(equalTo: badge.centerYAnchor),
        iconView.widthAnchor.constraint(equalToConstant: 30),
        iconView.heightAnchor.constraint(equalToConstant: 30),

        tLbl.topAnchor.constraint(equalTo: badge.bottomAnchor, constant: 14),
        tLbl.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
        tLbl.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),

        mLbl.topAnchor.constraint(equalTo: tLbl.bottomAnchor, constant: 8),
        mLbl.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
        mLbl.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),

        lastAnchor.constraint(equalTo: card.bottomAnchor, constant: -22)
    ])
    return wrap
}

// MARK: - Premium 16:9 Banner Game Card Cell (Delta / App Store Arcade Style)
private final class OmniGameCardCell: UITableViewCell {
    static let reuseId = "OmniGameCardCell"

    private let shadowWrap = UIView()
    private let card = UIView()
    private let heroBg = OmniGradientView(colors: [
        UIColor(red: 0.11, green: 0.16, blue: 0.29, alpha: 1.0),
        UIColor(red: 0.06, green: 0.09, blue: 0.16, alpha: 1.0)
    ])
    private let coverView = UIImageView()
    private let scrim = OmniGradientView(
        colors: [UIColor.clear, OmniTheme.bg.withAlphaComponent(0.35), OmniTheme.card.withAlphaComponent(0.96)],
        start: CGPoint(x: 0.5, y: 0.1),
        end: CGPoint(x: 0.5, y: 1.0)
    )
    private let fallbackIcon = UIImageView()
    private let badgePill = UIVisualEffectView(effect: UIBlurEffect(style: .systemThinMaterialDark))
    private let badgeDot = UIView()
    private let badgeLabel = UILabel()
    private let titleLabel = UILabel()
    private let subLabel = UILabel()
    private let playBtn = UIView()
    private let playLabel = UILabel()
    private var loadedURL: URL?

    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        backgroundColor = .clear
        selectionStyle = .none

        shadowWrap.layer.shadowColor = UIColor.black.cgColor
        shadowWrap.layer.shadowOpacity = 0.38
        shadowWrap.layer.shadowOffset = CGSize(width: 0, height: 8)
        shadowWrap.layer.shadowRadius = 14
        shadowWrap.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(shadowWrap)

        card.backgroundColor = OmniTheme.card
        card.layer.cornerRadius = 20
        card.layer.borderWidth = 1
        card.layer.borderColor = UIColor.white.withAlphaComponent(0.11).cgColor
        card.clipsToBounds = true
        card.translatesAutoresizingMaskIntoConstraints = false
        shadowWrap.addSubview(card)

        heroBg.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(heroBg)

        fallbackIcon.tintColor = UIColor.white.withAlphaComponent(0.28)
        fallbackIcon.contentMode = .scaleAspectFit
        fallbackIcon.translatesAutoresizingMaskIntoConstraints = false
        heroBg.addSubview(fallbackIcon)

        coverView.contentMode = .scaleAspectFill
        coverView.clipsToBounds = true
        coverView.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(coverView)

        scrim.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(scrim)

        badgePill.layer.cornerRadius = 11
        badgePill.clipsToBounds = true
        badgePill.layer.borderWidth = 0.8
        badgePill.layer.borderColor = UIColor.white.withAlphaComponent(0.18).cgColor
        badgePill.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(badgePill)

        badgeDot.layer.cornerRadius = 3.5
        badgeDot.translatesAutoresizingMaskIntoConstraints = false
        badgePill.contentView.addSubview(badgeDot)

        badgeLabel.font = .systemFont(ofSize: 11, weight: .bold)
        badgeLabel.textColor = .white
        badgeLabel.translatesAutoresizingMaskIntoConstraints = false
        badgePill.contentView.addSubview(badgeLabel)

        titleLabel.textColor = .white
        titleLabel.font = .systemFont(ofSize: 17.5, weight: .bold)
        titleLabel.numberOfLines = 2
        titleLabel.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(titleLabel)

        subLabel.textColor = UIColor.white.withAlphaComponent(0.72)
        subLabel.font = .systemFont(ofSize: 12, weight: .medium)
        subLabel.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(subLabel)

        playBtn.layer.cornerRadius = 17
        playBtn.clipsToBounds = true
        playBtn.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(playBtn)

        playLabel.text = "▶  Chơi"
        playLabel.textAlignment = .center
        playLabel.textColor = .white
        playLabel.font = .systemFont(ofSize: 13, weight: .bold)
        playLabel.translatesAutoresizingMaskIntoConstraints = false
        playBtn.addSubview(playLabel)

        NSLayoutConstraint.activate([
            shadowWrap.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 7),
            shadowWrap.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -7),
            shadowWrap.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 15),
            shadowWrap.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -15),

            card.topAnchor.constraint(equalTo: shadowWrap.topAnchor),
            card.bottomAnchor.constraint(equalTo: shadowWrap.bottomAnchor),
            card.leadingAnchor.constraint(equalTo: shadowWrap.leadingAnchor),
            card.trailingAnchor.constraint(equalTo: shadowWrap.trailingAnchor),
            card.heightAnchor.constraint(equalToConstant: 204),

            heroBg.topAnchor.constraint(equalTo: card.topAnchor),
            heroBg.leadingAnchor.constraint(equalTo: card.leadingAnchor),
            heroBg.trailingAnchor.constraint(equalTo: card.trailingAnchor),
            heroBg.bottomAnchor.constraint(equalTo: card.bottomAnchor),

            fallbackIcon.centerXAnchor.constraint(equalTo: heroBg.centerXAnchor),
            fallbackIcon.centerYAnchor.constraint(equalTo: heroBg.centerYAnchor, constant: -24),
            fallbackIcon.widthAnchor.constraint(equalToConstant: 64),
            fallbackIcon.heightAnchor.constraint(equalToConstant: 64),

            coverView.topAnchor.constraint(equalTo: card.topAnchor),
            coverView.leadingAnchor.constraint(equalTo: card.leadingAnchor),
            coverView.trailingAnchor.constraint(equalTo: card.trailingAnchor),
            coverView.bottomAnchor.constraint(equalTo: card.bottomAnchor),

            scrim.topAnchor.constraint(equalTo: card.topAnchor),
            scrim.leadingAnchor.constraint(equalTo: card.leadingAnchor),
            scrim.trailingAnchor.constraint(equalTo: card.trailingAnchor),
            scrim.bottomAnchor.constraint(equalTo: card.bottomAnchor),

            badgePill.topAnchor.constraint(equalTo: card.topAnchor, constant: 12),
            badgePill.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 12),
            badgePill.heightAnchor.constraint(equalToConstant: 24),

            badgeDot.leadingAnchor.constraint(equalTo: badgePill.contentView.leadingAnchor, constant: 9),
            badgeDot.centerYAnchor.constraint(equalTo: badgePill.contentView.centerYAnchor),
            badgeDot.widthAnchor.constraint(equalToConstant: 7),
            badgeDot.heightAnchor.constraint(equalToConstant: 7),

            badgeLabel.leadingAnchor.constraint(equalTo: badgeDot.trailingAnchor, constant: 6),
            badgeLabel.trailingAnchor.constraint(equalTo: badgePill.contentView.trailingAnchor, constant: -10),
            badgeLabel.centerYAnchor.constraint(equalTo: badgePill.contentView.centerYAnchor),

            playBtn.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -14),
            playBtn.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -14),
            playBtn.heightAnchor.constraint(equalToConstant: 34),
            playBtn.widthAnchor.constraint(equalToConstant: 86),

            playLabel.centerXAnchor.constraint(equalTo: playBtn.centerXAnchor),
            playLabel.centerYAnchor.constraint(equalTo: playBtn.centerYAnchor),

            subLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14),
            subLabel.trailingAnchor.constraint(equalTo: playBtn.leadingAnchor, constant: -10),
            subLabel.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -15),

            titleLabel.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14),
            titleLabel.trailingAnchor.constraint(equalTo: playBtn.leadingAnchor, constant: -10),
            titleLabel.bottomAnchor.constraint(equalTo: subLabel.topAnchor, constant: -3)
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    override func setHighlighted(_ highlighted: Bool, animated: Bool) {
        super.setHighlighted(highlighted, animated: animated)
        UIView.animate(withDuration: 0.16, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
            self.shadowWrap.transform = highlighted ? CGAffineTransform(scaleX: 0.97, y: 0.97) : .identity
            self.card.layer.borderColor = (highlighted ? OmniTheme.accent.withAlphaComponent(0.65) : UIColor.white.withAlphaComponent(0.11)).cgColor
        }
    }

    func configure(title: String, badge: String, isStream: Bool, subtitle: String, coverURL: URL?, remote: Bool) {
        titleLabel.text = title
        subLabel.text = subtitle
        badgeLabel.text = badge
        badgeDot.backgroundColor = isStream ? OmniTheme.violet : OmniTheme.emerald
        playBtn.backgroundColor = isStream ? OmniTheme.violetDeep : OmniTheme.accentDeep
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
        if let cached = OmniImageCache.shared.object(forKey: url as NSURL) {
            coverView.image = cached
            fallbackIcon.isHidden = true
            return
        }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let self = self, let data = data, let img = UIImage(data: data) else { return }
            OmniImageCache.shared.setObject(img, forKey: url as NSURL)
            DispatchQueue.main.async {
                if self.loadedURL == url {
                    UIView.transition(with: self.coverView, duration: 0.18, options: .transitionCrossDissolve) {
                        self.coverView.image = img
                        self.fallbackIcon.isHidden = true
                    }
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
        tableView.estimatedRowHeight = 218
        tableView.rowHeight = UITableView.automaticDimension
        tableView.register(OmniGameCardCell.self, forCellReuseIdentifier: OmniGameCardCell.reuseId)
        tableView.contentInset = UIEdgeInsets(top: 6, left: 0, bottom: 108, right: 0)
        tableView.scrollIndicatorInsets = UIEdgeInsets(top: 0, left: 0, bottom: 88, right: 0)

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

        buildHeaderCard()
        reloadGames()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        if let hdr = tableView.tableHeaderView, hdr.frame.width != tableView.bounds.width, tableView.bounds.width > 0 {
            hdr.frame.size.width = tableView.bounds.width
            tableView.tableHeaderView = hdr
        }
    }

    private func buildHeaderCard() {
        let wrap = UIView(frame: CGRect(x: 0, y: 0, width: UIScreen.main.bounds.width, height: 86))
        let card = OmniGradientView(colors: [
            UIColor(red: 0.05, green: 0.16, blue: 0.16, alpha: 1.0),
            UIColor(red: 0.06, green: 0.10, blue: 0.18, alpha: 1.0)
        ])
        card.isUserInteractionEnabled = true
        card.layer.cornerRadius = 18
        card.layer.borderWidth = 1
        card.layer.borderColor = OmniTheme.emerald.withAlphaComponent(0.32).cgColor
        card.clipsToBounds = true
        card.translatesAutoresizingMaskIntoConstraints = false
        wrap.addSubview(card)

        let titleLbl = UILabel()
        titleLbl.text = "📂 Thư viện Offline trên iPhone"
        titleLbl.font = .systemFont(ofSize: 13.5, weight: .bold)
        titleLbl.textColor = .white
        titleLbl.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(titleLbl)

        let pathLbl = UILabel()
        pathLbl.text = "Tệp (Files) → OmniPlay RPG → Games"
        pathLbl.font = .systemFont(ofSize: 11.5, weight: .medium)
        pathLbl.textColor = OmniTheme.sub
        pathLbl.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(pathLbl)

        let addBtn = UIButton(type: .system)
        addBtn.setTitle("+ Thêm", for: .normal)
        addBtn.setTitleColor(.white, for: .normal)
        addBtn.titleLabel?.font = .systemFont(ofSize: 12.5, weight: .bold)
        addBtn.backgroundColor = OmniTheme.emerald
        addBtn.layer.cornerRadius = 11
        addBtn.addTarget(self, action: #selector(pickFolderFromFiles), for: .touchUpInside)
        addBtn.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(addBtn)

        NSLayoutConstraint.activate([
            card.topAnchor.constraint(equalTo: wrap.topAnchor, constant: 4),
            card.bottomAnchor.constraint(equalTo: wrap.bottomAnchor, constant: -8),
            card.leadingAnchor.constraint(equalTo: wrap.leadingAnchor, constant: 15),
            card.trailingAnchor.constraint(equalTo: wrap.trailingAnchor, constant: -15),

            addBtn.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -14),
            addBtn.centerYAnchor.constraint(equalTo: card.centerYAnchor),
            addBtn.widthAnchor.constraint(equalToConstant: 78),
            addBtn.heightAnchor.constraint(equalToConstant: 34),

            titleLbl.topAnchor.constraint(equalTo: card.topAnchor, constant: 16),
            titleLbl.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14),
            titleLbl.trailingAnchor.constraint(equalTo: addBtn.leadingAnchor, constant: -10),

            pathLbl.topAnchor.constraint(equalTo: titleLbl.bottomAnchor, constant: 4),
            pathLbl.leadingAnchor.constraint(equalTo: titleLbl.leadingAnchor),
            pathLbl.trailingAnchor.constraint(equalTo: titleLbl.trailingAnchor)
        ])
        tableView.tableHeaderView = wrap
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
            tableView.backgroundView = makeEmptyStateView(
                icon: "folder.badge.plus",
                title: allGames.isEmpty ? "Chưa có game Offline" : "Không tìm thấy game",
                message: allGames.isEmpty
                    ? "Chép thư mục game RPG Maker (MV / MZ / 2000 / 2003) vào ứng dụng Tệp → OmniPlay RPG → Games, hoặc chuyển sang thẻ Laptop PC (0 MB)!"
                    : "Thử tìm bằng từ khóa khác hoặc kéo xuống để quét lại.",
                actionTitle: allGames.isEmpty ? "Chọn thư mục từ Tệp" : nil,
                target: allGames.isEmpty ? self : nil,
                action: allGames.isEmpty ? #selector(pickFolderFromFiles) : nil
            )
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
        cell.configure(
            title: g.title,
            badge: "\(g.engine.rawValue) • Offline",
            isStream: false,
            subtitle: "Lưu trên iPhone • Chơi không cần Wi-Fi",
            coverURL: g.coverURL,
            remote: false
        )
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        let player = PlayerViewController(localGame: filteredGames[indexPath.row])
        (tabBarController ?? self).present(player, animated: true)
    }

    override func tableView(_ tableView: UITableView, trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath) -> UISwipeActionsConfiguration? {
        let g = filteredGames[indexPath.row]
        let del = UIContextualAction(style: .destructive, title: "Xóa") { [weak self] _, _, done in
            self?.confirmDeleteLocalGame(g)
            done(true)
        }
        del.image = UIImage(systemName: "trash.fill")
        let cfg = UISwipeActionsConfiguration(actions: [del])
        cfg.performsFirstActionWithFullSwipe = false
        return cfg
    }

    override func tableView(_ tableView: UITableView, contextMenuConfigurationForRowAt indexPath: IndexPath, point: CGPoint) -> UIContextMenuConfiguration? {
        let g = filteredGames[indexPath.row]
        return UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] _ in
            let del = UIAction(title: "Xóa khỏi iPhone", image: UIImage(systemName: "trash"), attributes: .destructive) { _ in
                self?.confirmDeleteLocalGame(g)
            }
            return UIMenu(title: g.title, children: [del])
        }
    }

    private func confirmDeleteLocalGame(_ g: LocalRpgGame) {
        let alert = UIAlertController(
            title: "Xóa game offline?",
            message: "Xóa thư mục \"\(g.title)\" khỏi OmniPlay RPG / Games trên iPhone? (Không thể hoàn tác)",
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        alert.addAction(UIAlertAction(title: "Xóa", style: .destructive) { [weak self] _ in
            do {
                try FileManager.default.removeItem(at: g.rootURL)
                self?.reloadGames()
            } catch {
                let err = UIAlertController(title: "Không xóa được", message: error.localizedDescription, preferredStyle: .alert)
                err.addAction(UIAlertAction(title: "Đóng", style: .default))
                self?.present(err, animated: true)
            }
        })
        present(alert, animated: true)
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

    private enum FilterKind: Int {
        case all = 0
        case stream = 1
        case web = 2
    }

    private var serverBaseURL: String {
        get { UserDefaults.standard.string(forKey: "omni_pc_server_url") ?? "http://192.168.1.9:8765" }
        set { UserDefaults.standard.set(newValue, forKey: "omni_pc_server_url") }
    }

    private var allGames: [RemoteGame] = []
    private var filteredGames: [RemoteGame] = []
    private var filterKind: FilterKind = .all
    private var isConnected = false
    private var bgExtractPollTimer: Timer?
    private var lastRunningExtractCount = 0
    private var bgExtractStatusText: String?
    private let searchController = UISearchController(searchResultsController: nil)
    private let statusDot = UIView()
    private let statusLbl = UILabel()
    private let verLbl = UILabel()
    private let ipLbl = UILabel()
    private let filterSeg = UISegmentedControl(items: ["Tất cả", "Stream PC", "MV / MZ"])

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Laptop PC"
        view.backgroundColor = OmniTheme.bg
        tableView.backgroundColor = OmniTheme.bg
        tableView.separatorStyle = .none
        tableView.estimatedRowHeight = 218
        tableView.rowHeight = UITableView.automaticDimension
        tableView.register(OmniGameCardCell.self, forCellReuseIdentifier: OmniGameCardCell.reuseId)
        tableView.contentInset = UIEdgeInsets(top: 6, left: 0, bottom: 108, right: 0)
        tableView.scrollIndicatorInsets = UIEdgeInsets(top: 0, left: 0, bottom: 88, right: 0)

        searchController.searchResultsUpdater = self
        searchController.obscuresBackgroundDuringPresentation = false
        searchController.searchBar.placeholder = "Tìm game trên Laptop Windows…"
        navigationItem.searchController = searchController

        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "⚡ OTA", style: .plain, target: self, action: #selector(manualSyncOta))
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(barButtonSystemItem: .refresh, target: self, action: #selector(fetchRemoteGames)),
            UIBarButtonItem(image: UIImage(systemName: "doc.text.magnifyingglass"), style: .plain, target: self, action: #selector(openRemoteLogs)),
            UIBarButtonItem(image: UIImage(systemName: "folder.badge.plus"), style: .plain, target: self, action: #selector(openRemoteFileBrowser)),
            UIBarButtonItem(image: UIImage(systemName: "network"), style: .plain, target: self, action: #selector(promptServerIP))
        ]

        let refresh = UIRefreshControl()
        refresh.tintColor = OmniTheme.accent
        refresh.addTarget(self, action: #selector(fetchRemoteGames), for: .valueChanged)
        refreshControl = refresh

        buildHeaderCard()
        fetchRemoteGames()
        NotificationCenter.default.addObserver(self, selector: #selector(onAppForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        checkBackgroundExtracts()
    }

    deinit {
        bgExtractPollTimer?.invalidate()
        NotificationCenter.default.removeObserver(self)
    }

    @objc private func onAppForeground() {
        checkBackgroundExtracts()
    }

    private func checkBackgroundExtracts() {
        guard let url = URL(string: "\(serverBaseURL)/api/extract/jobs") else { return }
        struct MiniJob: Decodable {
            let status: String
            let elapsedSec: Int?
            let extractedBytes: Int64?
        }
        struct MiniJobsResp: Decodable {
            let jobs: [MiniJob]
            let runningCount: Int
            let queuedCount: Int?
            let activeCount: Int?
        }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 4.0
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            DispatchQueue.main.async {
                guard let self = self,
                      let data = data,
                      let parsed = try? JSONDecoder().decode(MiniJobsResp.self, from: data) else { return }
                let queued = parsed.queuedCount ?? 0
                let activeCount = parsed.activeCount ?? (parsed.runningCount + queued)
                if activeCount > 0 {
                    let active = parsed.jobs.first(where: { $0.status == "running" }) ?? parsed.jobs.first(where: { $0.status == "queued" })
                    let mb = Int((active?.extractedBytes ?? 0) / (1024 * 1024))
                    let sec = active?.elapsedSec ?? 0
                    let qStr = queued > 0 ? " (+\(queued) chờ)" : ""
                    self.bgExtractStatusText = "⏳ Giải nén\(qStr) • \(mb) MB • \(sec)s"
                    self.refreshHeader()
                    if self.bgExtractPollTimer == nil {
                        self.bgExtractPollTimer = Timer.scheduledTimer(withTimeInterval: 3.0, repeats: true) { [weak self] _ in
                            self?.checkBackgroundExtracts()
                        }
                    }
                } else {
                    self.bgExtractPollTimer?.invalidate()
                    self.bgExtractPollTimer = nil
                    self.bgExtractStatusText = nil
                    if self.lastRunningExtractCount > 0 {
                        self.fetchRemoteGames()
                    } else {
                        self.refreshHeader()
                    }
                }
                self.lastRunningExtractCount = activeCount
            }
        }.resume()
    }

    private let hapticLight = UIImpactFeedbackGenerator(style: .light)

    private func updateVersionLabel() {
        let ver = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "2.4"
        let w = Int(view.bounds.width.rounded())
        let h = Int(view.bounds.height.rounded())
        verLbl.text = "  v\(ver) • \(w)×\(h)  "
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        if let hdr = tableView.tableHeaderView, hdr.frame.width != tableView.bounds.width, tableView.bounds.width > 0 {
            hdr.frame.size.width = tableView.bounds.width
            tableView.tableHeaderView = hdr
        }
        updateVersionLabel()
    }

    private func buildHeaderCard() {
        let wrap = UIView(frame: CGRect(x: 0, y: 0, width: UIScreen.main.bounds.width, height: 168))
        let card = OmniGradientView(colors: [
            UIColor(red: 0.11, green: 0.19, blue: 0.42, alpha: 1.0),
            UIColor(red: 0.22, green: 0.11, blue: 0.42, alpha: 1.0)
        ])
        card.isUserInteractionEnabled = true
        card.layer.cornerRadius = 20
        card.layer.borderWidth = 1
        card.layer.borderColor = UIColor(red: 0.50, green: 0.68, blue: 1.0, alpha: 0.32).cgColor
        card.clipsToBounds = true
        card.translatesAutoresizingMaskIntoConstraints = false
        wrap.addSubview(card)

        statusDot.layer.cornerRadius = 4
        statusDot.backgroundColor = OmniTheme.emerald
        statusDot.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(statusDot)

        statusLbl.font = .systemFont(ofSize: 12, weight: .bold)
        statusLbl.textColor = UIColor(red: 0.43, green: 0.93, blue: 0.73, alpha: 1.0)
        statusLbl.text = "Đang kết nối Laptop (0 MB iPhone)…"
        statusLbl.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(statusLbl)

        verLbl.font = .monospacedDigitSystemFont(ofSize: 10.5, weight: .semibold)
        verLbl.textColor = UIColor.white.withAlphaComponent(0.75)
        verLbl.backgroundColor = UIColor.black.withAlphaComponent(0.28)
        verLbl.layer.cornerRadius = 8
        verLbl.clipsToBounds = true
        verLbl.textAlignment = .center
        verLbl.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(verLbl)
        updateVersionLabel()

        ipLbl.font = .monospacedDigitSystemFont(ofSize: 15, weight: .bold)
        ipLbl.textColor = .white
        ipLbl.text = serverBaseURL
        ipLbl.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(ipLbl)

        let browseBtn = makePillBtn(title: "📂 Duyệt file", bg: OmniTheme.emerald, border: nil, action: #selector(openRemoteFileBrowser))
        let otaBtn = makePillBtn(title: "⚡ OTA", bg: OmniTheme.accent, border: nil, action: #selector(manualSyncOta))
        let ipBtn = makePillBtn(title: "Đổi IP", bg: UIColor.black.withAlphaComponent(0.32), border: UIColor.white.withAlphaComponent(0.18), action: #selector(promptServerIP))
        let btnRow = UIStackView(arrangedSubviews: [browseBtn, otaBtn, ipBtn])
        btnRow.axis = .horizontal
        btnRow.spacing = 8
        btnRow.distribution = .fillEqually
        btnRow.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(btnRow)

        filterSeg.selectedSegmentIndex = 0
        filterSeg.backgroundColor = OmniTheme.card
        filterSeg.selectedSegmentTintColor = OmniTheme.accent
        filterSeg.setTitleTextAttributes([.foregroundColor: OmniTheme.sub, .font: UIFont.systemFont(ofSize: 12.5, weight: .semibold)], for: .normal)
        filterSeg.setTitleTextAttributes([.foregroundColor: UIColor.white, .font: UIFont.systemFont(ofSize: 12.5, weight: .bold)], for: .selected)
        filterSeg.addTarget(self, action: #selector(onFilterChanged), for: .valueChanged)
        filterSeg.translatesAutoresizingMaskIntoConstraints = false
        wrap.addSubview(filterSeg)

        NSLayoutConstraint.activate([
            card.topAnchor.constraint(equalTo: wrap.topAnchor, constant: 4),
            card.leadingAnchor.constraint(equalTo: wrap.leadingAnchor, constant: 15),
            card.trailingAnchor.constraint(equalTo: wrap.trailingAnchor, constant: -15),
            card.heightAnchor.constraint(equalToConstant: 112),

            statusDot.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 15),
            statusDot.topAnchor.constraint(equalTo: card.topAnchor, constant: 18),
            statusDot.widthAnchor.constraint(equalToConstant: 8),
            statusDot.heightAnchor.constraint(equalToConstant: 8),

            statusLbl.centerYAnchor.constraint(equalTo: statusDot.centerYAnchor),
            statusLbl.leadingAnchor.constraint(equalTo: statusDot.trailingAnchor, constant: 7),
            statusLbl.trailingAnchor.constraint(lessThanOrEqualTo: verLbl.leadingAnchor, constant: -8),

            verLbl.centerYAnchor.constraint(equalTo: statusDot.centerYAnchor),
            verLbl.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -14),
            verLbl.heightAnchor.constraint(equalToConstant: 20),
            verLbl.widthAnchor.constraint(greaterThanOrEqualToConstant: 96),

            ipLbl.topAnchor.constraint(equalTo: statusLbl.bottomAnchor, constant: 4),
            ipLbl.leadingAnchor.constraint(equalTo: statusDot.leadingAnchor),
            ipLbl.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -15),

            btnRow.topAnchor.constraint(equalTo: ipLbl.bottomAnchor, constant: 11),
            btnRow.leadingAnchor.constraint(equalTo: statusDot.leadingAnchor),
            btnRow.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -15),
            btnRow.heightAnchor.constraint(equalToConstant: 34),

            filterSeg.topAnchor.constraint(equalTo: card.bottomAnchor, constant: 10),
            filterSeg.leadingAnchor.constraint(equalTo: wrap.leadingAnchor, constant: 15),
            filterSeg.trailingAnchor.constraint(equalTo: wrap.trailingAnchor, constant: -15),
            filterSeg.heightAnchor.constraint(equalToConstant: 34)
        ])
        tableView.tableHeaderView = wrap
    }

    @objc private func onFilterChanged() {
        hapticLight.impactOccurred()
        filterKind = FilterKind(rawValue: filterSeg.selectedSegmentIndex) ?? .all
        applyFilter()
    }

    private func makePillBtn(title: String, bg: UIColor, border: UIColor?, action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.setTitleColor(.white, for: .normal)
        b.titleLabel?.font = .systemFont(ofSize: 12, weight: .bold)
        b.backgroundColor = bg
        b.layer.cornerRadius = 10
        if let border = border {
            b.layer.borderWidth = 0.8
            b.layer.borderColor = border.cgColor
        }
        b.addTarget(self, action: action, for: .touchUpInside)
        return b
    }

    private func refreshHeader() {
        ipLbl.text = serverBaseURL
        if let bgTxt = bgExtractStatusText, isConnected {
            statusDot.backgroundColor = OmniTheme.accent
            statusLbl.text = bgTxt
            statusLbl.textColor = UIColor(red: 0.65, green: 0.82, blue: 1.0, alpha: 1.0)
        } else if isConnected {
            statusDot.backgroundColor = OmniTheme.emerald
            statusLbl.text = "Đã kết nối • \(allGames.count) game • 0 MB iPhone"
            statusLbl.textColor = UIColor(red: 0.43, green: 0.93, blue: 0.73, alpha: 1.0)
        } else {
            statusDot.backgroundColor = UIColor.systemOrange
            statusLbl.text = "Chưa kết nối được Laptop Windows"
            statusLbl.textColor = UIColor.systemOrange
        }
    }

    @objc private func openRemoteLogs() {
        hapticLight.impactOccurred()
        let logsVc = RemoteLogsViewController(serverBaseURL: serverBaseURL)
        let nav = UINavigationController(rootViewController: logsVc)
        nav.modalPresentationStyle = .fullScreen
        (tabBarController ?? self).present(nav, animated: true)
    }

    @objc private func openRemoteFileBrowser() {
        let browser = RemoteFileBrowserViewController(serverBaseURL: serverBaseURL) { [weak self] in
            self?.fetchRemoteGames()
        }
        let nav = UINavigationController(rootViewController: browser)
        nav.modalPresentationStyle = .fullScreen
        (tabBarController ?? self).present(nav, animated: true)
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
                    self.checkBackgroundExtracts()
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
        filteredGames = allGames.filter { g in
            let isStream = g.mode == "stream"
            if filterKind == .stream && !isStream { return false }
            if filterKind == .web && isStream { return false }
            return q.isEmpty || g.title.lowercased().contains(q) || g.engineLabel.lowercased().contains(q)
        }
        tableView.reloadData()
        if filteredGames.isEmpty {
            tableView.backgroundView = makeEmptyStateView(
                icon: isConnected ? "gamecontroller" : "wifi.exclamationmark",
                title: isConnected
                    ? (allGames.isEmpty ? "Chưa có game trên Laptop" : "Không có game khớp bộ lọc")
                    : "Chưa kết nối Laptop Windows",
                message: isConnected
                    ? (allGames.isEmpty ? "Mở trình duyệt trên Laptop để quét thư mục game RPG Maker." : "Thử chọn mục 'Tất cả' hoặc xóa từ khóa tìm kiếm.")
                    : "Hãy bật Start-OmniPlay-PC-Server.bat trên Laptop rồi bấm 'Đổi IP' để kết nối chung Wi-Fi.",
                actionTitle: isConnected ? nil : "Đổi IP Laptop",
                target: isConnected ? nil : self,
                action: isConnected ? nil : #selector(promptServerIP)
            )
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
        cell.configure(
            title: g.title,
            badge: g.engineLabel,
            isStream: isStream,
            subtitle: isStream ? "Stream nền từ Laptop • 0 MB iPhone" : "Chạy trực tiếp 60 FPS • 0 MB iPhone",
            coverURL: cover,
            remote: true
        )
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        hapticLight.impactOccurred()
        let g = filteredGames[indexPath.row]
        let path = g.mode == "stream" ? "/remote_stream.html?id=\(g.id)" : "/play/\(g.id)/"
        if let u = URL(string: "\(serverBaseURL)\(path)") {
            (tabBarController ?? self).present(PlayerViewController(remoteURL: u), animated: true)
        }
    }

    override func tableView(_ tableView: UITableView, trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath) -> UISwipeActionsConfiguration? {
        let g = filteredGames[indexPath.row]
        let del = UIContextualAction(style: .destructive, title: "Gỡ") { [weak self] _, _, done in
            self?.confirmRemoveRemoteGame(g)
            done(true)
        }
        del.image = UIImage(systemName: "trash.fill")
        let cfg = UISwipeActionsConfiguration(actions: [del])
        cfg.performsFirstActionWithFullSwipe = false
        return cfg
    }

    override func tableView(_ tableView: UITableView, contextMenuConfigurationForRowAt indexPath: IndexPath, point: CGPoint) -> UIContextMenuConfiguration? {
        let g = filteredGames[indexPath.row]
        return UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] _ in
            let del = UIAction(title: "Gỡ khỏi danh sách", image: UIImage(systemName: "trash"), attributes: .destructive) { _ in
                self?.confirmRemoveRemoteGame(g)
            }
            return UIMenu(title: g.title, children: [del])
        }
    }

    private func confirmRemoveRemoteGame(_ g: RemoteGame) {
        let alert = UIAlertController(
            title: "Gỡ khỏi danh sách?",
            message: "Gỡ \"\(g.title)\" khỏi danh sách OmniPlay?\n\nLưu ý: File game và bản Save trên ổ cứng Laptop VẪN ĐƯỢC GIỮ NGUYÊN (không bị xóa).",
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        alert.addAction(UIAlertAction(title: "Gỡ", style: .destructive) { [weak self] _ in
            guard let self = self, let url = URL(string: "\(self.serverBaseURL)/api/games/\(g.id)") else { return }
            var req = URLRequest(url: url)
            req.httpMethod = "DELETE"
            req.timeoutInterval = 5.0
            URLSession.shared.dataTask(with: req) { [weak self] _, resp, err in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                    if err != nil || code >= 400 {
                        let e = UIAlertController(title: "Không gỡ được", message: err?.localizedDescription ?? "HTTP \(code)", preferredStyle: .alert)
                        e.addAction(UIAlertAction(title: "Đóng", style: .default))
                        self.present(e, animated: true)
                        return
                    }
                    self.hapticLight.impactOccurred()
                    self.allGames.removeAll { $0.id == g.id }
                    self.refreshHeader()
                    self.applyFilter()
                }
            }.resume()
        })
        present(alert, animated: true)
    }
}
