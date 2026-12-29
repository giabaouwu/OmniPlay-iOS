import UIKit

/// Native OLED live debug log viewer reading directly from Laptop PC-Server (`/api/logs`).
final class RemoteLogsViewController: UIViewController {

    private let serverBaseURL: String
    private let seg = UISegmentedControl(items: ["Tất cả", "Lỗi", "Cảnh báo", "Save"])
    private let textView = UITextView()
    private let statusLbl = UILabel()
    private var allLines: [String] = []
    private let hapticLight = UIImpactFeedbackGenerator(style: .light)

    init(serverBaseURL: String) {
        self.serverBaseURL = serverBaseURL
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Logs lỗi Laptop"
        view.backgroundColor = UIColor(red: 0.024, green: 0.031, blue: 0.055, alpha: 1.0)

        let navApp = UINavigationBarAppearance()
        navApp.configureWithOpaqueBackground()
        navApp.backgroundColor = UIColor(red: 0.035, green: 0.047, blue: 0.082, alpha: 1.0)
        navApp.titleTextAttributes = [NSAttributedString.Key.foregroundColor: UIColor.white]
        navigationItem.standardAppearance = navApp
        navigationItem.scrollEdgeAppearance = navApp

        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "Đóng", style: .done, target: self, action: #selector(closeTapped))
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(barButtonSystemItem: .refresh, target: self, action: #selector(fetchLogs)),
            UIBarButtonItem(image: UIImage(systemName: "doc.on.doc"), style: .plain, target: self, action: #selector(copyTapped)),
            UIBarButtonItem(image: UIImage(systemName: "trash"), style: .plain, target: self, action: #selector(clearTapped))
        ]

        seg.selectedSegmentIndex = 0
        seg.backgroundColor = UIColor(red: 0.09, green: 0.12, blue: 0.20, alpha: 1.0)
        seg.selectedSegmentTintColor = UIColor(red: 0.23, green: 0.51, blue: 0.96, alpha: 1.0)
        seg.setTitleTextAttributes([NSAttributedString.Key.foregroundColor: UIColor(white: 0.85, alpha: 1.0), NSAttributedString.Key.font: UIFont.systemFont(ofSize: 12, weight: .semibold)], for: .normal)
        seg.setTitleTextAttributes([NSAttributedString.Key.foregroundColor: UIColor.white, NSAttributedString.Key.font: UIFont.systemFont(ofSize: 12, weight: .bold)], for: .selected)
        seg.addTarget(self, action: #selector(filterChanged), for: .valueChanged)
        seg.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(seg)

        statusLbl.font = .systemFont(ofSize: 11.5, weight: .medium)
        statusLbl.textColor = UIColor(red: 0.58, green: 0.64, blue: 0.72, alpha: 1.0)
        statusLbl.text = "Đang tải omniplay_debug.log…"
        statusLbl.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(statusLbl)

        textView.backgroundColor = UIColor(red: 0.016, green: 0.024, blue: 0.043, alpha: 1.0)
        textView.layer.cornerRadius = 14
        textView.layer.borderWidth = 1
        textView.layer.borderColor = UIColor.white.withAlphaComponent(0.10).cgColor
        textView.isEditable = false
        textView.isSelectable = true
        textView.alwaysBounceVertical = true
        textView.textContainerInset = UIEdgeInsets(top: 10, left: 10, bottom: 14, right: 10)
        textView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(textView)

        NSLayoutConstraint.activate([
            seg.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 10),
            seg.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 14),
            seg.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -14),
            seg.heightAnchor.constraint(equalToConstant: 34),

            statusLbl.topAnchor.constraint(equalTo: seg.bottomAnchor, constant: 6),
            statusLbl.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            statusLbl.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),

            textView.topAnchor.constraint(equalTo: statusLbl.bottomAnchor, constant: 6),
            textView.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            textView.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            textView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -10)
        ])

        fetchLogs()
    }

    @objc private func closeTapped() { dismiss(animated: true) }

    @objc private func filterChanged() {
        hapticLight.impactOccurred()
        renderLines()
    }

    @objc private func copyTapped() {
        hapticLight.impactOccurred()
        UIPasteboard.general.string = textView.text ?? ""
        statusLbl.text = "📋 Đã sao chép logs vào clipboard!"
    }

    @objc private func clearTapped() {
        let alert = UIAlertController(title: "Xóa logs?", message: "Xóa toàn bộ nội dung file omniplay_debug.log trên Laptop?", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Hủy", style: .cancel))
        alert.addAction(UIAlertAction(title: "Xóa", style: .destructive) { [weak self] _ in
            guard let self = self, let url = URL(string: "\(self.serverBaseURL)/api/logs/clear") else { return }
            var req = URLRequest(url: url)
            req.httpMethod = "POST"
            req.timeoutInterval = 5.0
            URLSession.shared.dataTask(with: req) { [weak self] _, _, _ in
                DispatchQueue.main.async { self?.fetchLogs() }
            }.resume()
        })
        present(alert, animated: true)
    }

    @objc private func fetchLogs() {
        guard let url = URL(string: "\(serverBaseURL)/api/logs?lines=300") else { return }
        statusLbl.text = "Đang tải từ \(serverBaseURL)…"
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 6.0
        URLSession.shared.dataTask(with: req) { [weak self] data, _, err in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if let err = err {
                    self.statusLbl.text = "⚠ Lỗi kết nối: \(err.localizedDescription)"
                    return
                }
                let raw = String(data: data ?? Data(), encoding: .utf8) ?? ""
                self.allLines = raw.components(separatedBy: .newlines)
                self.renderLines()
            }
        }.resume()
    }

    private func renderLines() {
        let idx = seg.selectedSegmentIndex
        let filtered = allLines.filter { line in
            if line.isEmpty { return false }
            let low = line.lowercased()
            if idx == 1 { return low.contains("[error]") || low.contains("[critical]") || low.contains("[http_err]") }
            if idx == 2 { return low.contains("[warning]") || low.contains("[warn]") || low.contains("[asset404]") }
            if idx == 3 { return low.contains("[save]") }
            return true
        }
        statusLbl.text = "Hiển thị \(filtered.count) dòng (từ \(allLines.filter { !$0.isEmpty }.count) dòng gần nhất)"

        let mono = UIFont.monospacedSystemFont(ofSize: 11, weight: .regular)
        let attr = NSMutableAttributedString()
        if filtered.isEmpty {
            attr.append(NSAttributedString(string: "(Không có dòng log phù hợp.)", attributes: [
                NSAttributedString.Key.font: mono,
                NSAttributedString.Key.foregroundColor: UIColor(white: 0.6, alpha: 1.0)
            ]))
        } else {
            for line in filtered {
                let low = line.lowercased()
                let col: UIColor
                if low.contains("[error]") || low.contains("[critical]") || low.contains("[http_err]") {
                    col = UIColor(red: 0.99, green: 0.65, blue: 0.65, alpha: 1.0)
                } else if low.contains("[warning]") || low.contains("[warn]") || low.contains("[asset404]") {
                    col = UIColor(red: 0.99, green: 0.90, blue: 0.54, alpha: 1.0)
                } else if low.contains("[save]") {
                    col = UIColor(red: 0.43, green: 0.91, blue: 0.72, alpha: 1.0)
                } else if low.contains("[play]") || low.contains("[launch]") {
                    col = UIColor(red: 0.49, green: 0.83, blue: 0.99, alpha: 1.0)
                } else {
                    col = UIColor(red: 0.80, green: 0.84, blue: 0.88, alpha: 1.0)
                }
                attr.append(NSAttributedString(string: line + "\n", attributes: [
                    NSAttributedString.Key.font: mono,
                    NSAttributedString.Key.foregroundColor: col
                ]))
            }
        }
        textView.attributedText = attr
        if attr.length > 0 {
            let bottom = NSRange(location: max(0, attr.length - 1), length: 1)
            textView.scrollRangeToVisible(bottom)
        }
    }
}
