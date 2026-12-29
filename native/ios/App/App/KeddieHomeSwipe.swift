import UIKit
import Combine
import Capacitor

/// Leaving the app from round mode takes two swipes (David, 2026-12-29, W393): the score sheet is pulled up right above the home bar, and that closed
/// the app by accident. While `twice` is on, iOS gives the first swipe from the bottom edge to the app and only the second one leaves it.
/// iOS keeps the last word, and the home bar stays visible (hiding it would switch this off).
/// JavaScript: Capacitor.Plugins.KeddieHomeSwipe.set({ twice }). dcapp.js turns it on in round mode and off everywhere else.
final class KeddieHomeSwipe: ObservableObject {
    static let shared = KeddieHomeSwipe()
    @Published var twice = false
}

@objc(KeddieHomeSwipePlugin)
public class KeddieHomeSwipePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddieHomeSwipePlugin"
    public let jsName = "KeddieHomeSwipe"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    @objc func set(_ call: CAPPluginCall) {
        let twice = call.getBool("twice") ?? false
        DispatchQueue.main.async { [weak self] in
            KeddieHomeSwipe.shared.twice = twice
            self?.bridge?.viewController?.setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
            call.resolve()
        }
    }
}
