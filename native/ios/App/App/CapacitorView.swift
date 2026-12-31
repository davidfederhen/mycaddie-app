import SwiftUI
import WebKit
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        KeddieBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The normal app (files packed inside it) behaves exactly like a plain CAPBridgeViewController.
/// The "Keddie Live" variant (`npm run live`, see native/README.md) loads the screens from the live web address instead,
/// so every web ship shows up without a reinstall. For that variant only:
/// - the web view's file cache is emptied before the first load (GitHub Pages lets apps reuse files for 10 minutes);
/// - each time the app comes back to the front it asks for the small sw.js file, whose text changes with every build,
///   and reloads the screens when it changed. Rounds and settings live in localStorage, which is never touched.
class KeddieBridgeViewController: CAPBridgeViewController {
    private var liveBase: URL?
    private var buildStamp: String?

    /// Keddie's own small plugins (the ones that are not npm packages) are added here, in both variants.
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(KeddieDatePickerPlugin())
        bridge?.registerPluginInstance(KeddieAwakePlugin())
        bridge?.registerPluginInstance(KeddieTrackPlugin())
        bridge?.registerPluginInstance(KeddieHomeSwipePlugin())
        bridge?.registerPluginInstance(KeddiePhotosPlugin())
        bridge?.registerPluginInstance(KeddieAerialPlugin())
        bridge?.registerPluginInstance(KeddieSignInPlugin())
        bridge?.registerPluginInstance(KeddieLinkPlugin())
        if #available(iOS 17.0, *) {
            bridge?.registerPluginInstance(KeddieLockPlugin())
        }
        if #available(iOS 26.0, *) {
            bridge?.registerPluginInstance(KeddieBarsPlugin())
        }
    }

    /// The same wish as in App.swift, for the case that iOS asks this controller instead of SwiftUI's
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge {
        KeddieHomeSwipe.shared.twice ? .bottom : []
    }

    override func viewDidLoad() {
        guard let base = bridge?.config.serverURL, base.scheme == "https" else {
            super.viewDidLoad()
            return
        }
        liveBase = base
        NotificationCenter.default.addObserver(self, selector: #selector(cameToFront),
                                               name: UIApplication.willEnterForegroundNotification, object: nil)
        clearFileCache { [weak self] in
            self?.loadFirstTime()
            self?.readBuildStamp { stamp in self?.buildStamp = stamp }
        }
    }

    private func loadFirstTime() {
        super.viewDidLoad()
    }

    @objc private func cameToFront() {
        readBuildStamp { [weak self] stamp in
            guard let self = self, let stamp = stamp else { return }
            let onErrorPage = self.webView?.url?.host != self.liveBase?.host
            if stamp != self.buildStamp || onErrorPage {
                self.buildStamp = stamp
                self.reloadFresh()
            }
        }
    }

    private func reloadFresh() {
        guard let base = liveBase else { return }
        clearFileCache { [weak self] in
            _ = self?.webView?.load(URLRequest(url: base, cachePolicy: .reloadIgnoringLocalCacheData))
        }
    }

    private func clearFileCache(then done: @escaping () -> Void) {
        let kinds: Set<String> = [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache]
        WKWebsiteDataStore.default().removeData(ofTypes: kinds, modifiedSince: .distantPast) {
            DispatchQueue.main.async(execute: done)
        }
    }

    /// The text of sw.js (2.5 KB) changes with every build. nil when offline.
    private func readBuildStamp(_ done: @escaping (String?) -> Void) {
        guard let base = liveBase else { return done(nil) }
        var req = URLRequest(url: base.appendingPathComponent("sw.js"), cachePolicy: .reloadIgnoringLocalCacheData,
                             timeoutInterval: 8)
        req.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        URLSession.shared.dataTask(with: req) { data, response, _ in
            let ok = (response as? HTTPURLResponse)?.statusCode == 200
            let text = ok ? data.flatMap { String(data: $0, encoding: .utf8) } : nil
            DispatchQueue.main.async { done(text) }
        }.resume()
    }
}
