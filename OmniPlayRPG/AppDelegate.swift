import UIKit
import UserNotifications

@main
class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    var window: UIWindow?
    static var orientationLock: UIInterfaceOrientationMask = .allButUpsideDown

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        OmniOtaStore.reconcileWithInstalledBundleVersion()
        prepareFilesAppFolder()
        return true
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound])
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let cfg = UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
        cfg.delegateClass = SceneDelegate.self
        return cfg
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        return AppDelegate.orientationLock
    }

    /// Creates Documents/Games/ and a guide file on first launch so iOS immediately exposes
    /// "On My iPhone -> OmniPlay RPG" inside Apple's built-in Files app!
    private func prepareFilesAppFolder() {
        let fm = FileManager.default
        guard let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first else { return }
        let gamesDir = docs.appendingPathComponent("Games", isDirectory: true)
        try? fm.createDirectory(at: gamesDir, withIntermediateDirectories: true)

        let readme = gamesDir.appendingPathComponent("HUONG_DAN_CHEP_GAME.txt")
        if !fm.fileExists(atPath: readme.path) {
            let text = """
            === OMNIPLAY RPG (iOS) ===
            1. Chép thư mục game RPG Maker (MV, MZ, 2000 hoặc 2003) đã giải nén vào thư mục Games này.
            2. Quay lại ứng dụng OmniPlay RPG -> kéo xuống hoặc bấm nút Quét lại để chơi ngay offline!
            3. Muốn chơi KHÔNG TỐN DUNG LƯỢNG iPhone: Mở thẻ "Laptop PC (0 MB)" trong app và nhập địa chỉ IP từ OmniPlay PC Server trên Windows!
            """
            try? text.write(to: readme, atomically: true, encoding: .utf8)
        }
    }
}
