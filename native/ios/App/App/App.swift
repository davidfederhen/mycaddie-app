import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @ObservedObject private var homeSwipe = KeddieHomeSwipe.shared

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .defersSystemGestures(on: homeSwipe.twice ? .bottom : [])
                .onOpenURL { url in
                    KeddieLinks.shared.open(url)
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    KeddieLinks.shared.open(activity.webpageURL)
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
