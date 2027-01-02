import UIKit
import UserNotifications

/// App-wide monitor for Laptop background extraction jobs.
/// - Polls GET /api/extract/jobs even after the file browser closes
/// - Uses UIApplication.beginBackgroundTask to keep watching briefly when user switches apps
/// - Fires local UNUserNotificationCenter alerts when a queued/running game finishes extracting!
final class OmniExtractMonitor {
    static let shared = OmniExtractMonitor()
    static let jobsDidUpdateNotification = Notification.Name("OmniExtractJobsUpdated")

    struct Job: Decodable {
        let id: String
        let name: String
        let path: String
        let autoScan: Bool?
        let status: String
        let queuePos: Int?
        let elapsedSec: Int?
        let extractedBytes: Int64?
        let extractedFiles: Int?
        let extractedName: String?
        let extractedDir: String?
        let tool: String?
        let alreadyExtracted: Bool?
        let added: Int?
        let reused: Int?
        let updated: Int?
        let games: [String]?
        let error: String?
        let needPassword: Bool?
    }

    struct JobsResp: Decodable {
        let jobs: [Job]
        let runningCount: Int
        let queuedCount: Int?
        let activeCount: Int?
    }

    private var serverBaseURL: String = ""
    private var trackedJobIds: Set<String> = []
    private var notifiedJobIds: Set<String> = []
    private var pollTimer: Timer?
    private var bgTask: UIBackgroundTaskIdentifier = .invalid
    private var didAskPermission = false
    private(set) var lastActiveCount = 0

    private init() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleEnterBackground),
            name: UIApplication.didEnterBackgroundNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleEnterForeground),
            name: UIApplication.willEnterForegroundNotification,
            object: nil
        )
    }

    func requestNotificationPermissionOnce() {
        guard !didAskPermission else { return }
        didAskPermission = true
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
    }

    func track(jobId: String, serverBaseURL: String) {
        self.serverBaseURL = serverBaseURL
        trackedJobIds.insert(jobId)
        requestNotificationPermissionOnce()
        startPolling()
        refreshNow(serverBaseURL: serverBaseURL)
    }

    func refreshNow(serverBaseURL: String? = nil) {
        if let u = serverBaseURL, !u.isEmpty {
            self.serverBaseURL = u
        }
        guard !self.serverBaseURL.isEmpty,
              let url = URL(string: "\(self.serverBaseURL)/api/extract/jobs") else { return }
        var req = URLRequest(url: url)
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.timeoutInterval = 5.0
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            DispatchQueue.main.async {
                guard let self = self,
                      let data = data,
                      let parsed = try? JSONDecoder().decode(JobsResp.self, from: data) else { return }
                let active = parsed.activeCount ?? (parsed.runningCount + (parsed.queuedCount ?? 0))
                self.lastActiveCount = active
                NotificationCenter.default.post(
                    name: Self.jobsDidUpdateNotification,
                    object: self,
                    userInfo: ["resp": parsed]
                )
                for j in parsed.jobs where self.trackedJobIds.contains(j.id) && !self.notifiedJobIds.contains(j.id) {
                    if j.status == "done" {
                        self.notifiedJobIds.insert(j.id)
                        let added = j.added ?? 0
                        let folder = j.extractedName ?? j.name
                        let body = added > 0
                            ? "Đã thêm \(added) game vào thư viện — chạm để chơi ngay!"
                            : "Đã giải nén xong ra \(folder) — sẵn sàng trong thư viện!"
                        self.fireLocalNotification(
                            id: "omni_ext_done_\(j.id)",
                            title: "🎉 Đã giải nén xong \(j.name)!",
                            body: body
                        )
                    } else if j.status == "need_password" {
                        self.notifiedJobIds.insert(j.id)
                        self.fireLocalNotification(
                            id: "omni_ext_pw_\(j.id)",
                            title: "🔐 Cần mật khẩu giải nén",
                            body: "Mở OmniPlay RPG để nhập mật khẩu cho \(j.name)."
                        )
                    } else if j.status == "error" {
                        self.notifiedJobIds.insert(j.id)
                        self.fireLocalNotification(
                            id: "omni_ext_err_\(j.id)",
                            title: "⚠️ Giải nén thất bại",
                            body: "\(j.name): \(j.error ?? "Không rõ nguyên nhân.")"
                        )
                    }
                }
                if active > 0 {
                    self.startPolling()
                } else {
                    self.stopPolling()
                    self.endBackgroundTask()
                }
            }
        }.resume()
    }

    private func startPolling() {
        guard pollTimer == nil else { return }
        pollTimer = Timer.scheduledTimer(withTimeInterval: 2.5, repeats: true) { [weak self] _ in
            self?.refreshNow()
        }
    }

    private func stopPolling() {
        pollTimer?.invalidate()
        pollTimer = nil
    }

    @objc private func handleEnterBackground() {
        guard lastActiveCount > 0 || !trackedJobIds.isSubset(of: notifiedJobIds) else { return }
        guard bgTask == .invalid else { return }
        bgTask = UIApplication.shared.beginBackgroundTask(withName: "OmniPlayExtractWatch") { [weak self] in
            self?.stopPolling()
            self?.endBackgroundTask()
        }
        startPolling()
    }

    @objc private func handleEnterForeground() {
        endBackgroundTask()
        if !serverBaseURL.isEmpty {
            refreshNow()
        }
    }

    private func endBackgroundTask() {
        if bgTask != .invalid {
            UIApplication.shared.endBackgroundTask(bgTask)
            bgTask = .invalid
        }
    }

    private func fireLocalNotification(id: String, title: String, body: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let req = UNNotificationRequest(identifier: id, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(req, withCompletionHandler: nil)
    }
}
