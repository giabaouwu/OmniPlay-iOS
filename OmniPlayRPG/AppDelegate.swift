import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        OmniOtaStore.reconcileWithInstalledBundleVersion()
        prepareFilesAppFolder()

        let win = UIWindow(frame: UIScreen.main.bounds)
        win.backgroundColor = UIColor(red: 0.05, green: 0.06, blue: 0.09, alpha: 1.0)
        win.rootViewController = MainTabViewController()
        win.makeKeyAndVisible()
        self.window = win
        return true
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
