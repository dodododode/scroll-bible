import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        let app = CAPBridgeViewController()
        window?.backgroundColor = UIColor(named: "SplashBg")
        window?.rootViewController = app
        window?.makeKeyAndVisible()
        // 첫 화면이 그려지기 전 잠깐 보이는 바탕도 켜는 화면과 같은 색(어두운 화면 모드 포함)
        app.webView?.backgroundColor = UIColor(named: "SplashBg")
        app.webView?.scrollView.backgroundColor = UIColor(named: "SplashBg")

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
