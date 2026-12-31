import Foundation
import Capacitor

/// Links to keddie.app that iOS hands to the app instead of the browser (invite links, https://keddie.app/@name; David, 2026-12-31).
/// iOS does so because App.entitlements names the domain and the domain names the app (_build/links-worker).
/// JavaScript: Capacitor.Plugins.KeddieLink.take() answers { url } once, or {}. Event "link" = there is a new one. Used by friends.js.
/// The link that starts the app arrives before the screens are there, so it waits here.
final class KeddieLinks {
    static let shared = KeddieLinks()
    var tell: (() -> Void)?
    private var waiting: String?
    private var last: (url: String, at: Date)?

    /// SwiftUI may report the same tap twice (onOpenURL and onContinueUserActivity)
    func open(_ url: URL?) {
        guard let url = url, url.scheme == "https", url.host?.lowercased() == "keddie.app" else { return }
        let text = url.absoluteString
        if let last = last, last.url == text, Date().timeIntervalSince(last.at) < 2 { return }
        last = (text, Date())
        waiting = text
        tell?()
    }

    func take() -> String? {
        defer { waiting = nil }
        return waiting
    }
}

@objc(KeddieLinkPlugin)
public class KeddieLinkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddieLinkPlugin"
    public let jsName = "KeddieLink"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        KeddieLinks.shared.tell = { [weak self] in self?.notifyListeners("link", data: [:]) }
    }

    @objc func take(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = KeddieLinks.shared.take() { call.resolve(["url": url]) } else { call.resolve([:]) }
        }
    }
}
