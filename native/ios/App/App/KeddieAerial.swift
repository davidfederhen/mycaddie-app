import CryptoKit
import MapKit
import Capacitor

/// Aerial pictures from Apple Maps for the course screens (David, 2026-12-27). Our own drawing goes on top of the picture in the web view,
/// so the answer always says which corners the picture really covers.
/// JavaScript: Capacitor.Plugins.KeddieAerial.picture({ key, s, w, n, e, px, keep }): corners in degrees, px = longest side in pixels.
/// Answers { data, s, w, n, e, at } with a JPEG as base64 and the time it was made (ms), or rejects with the code "area" (corners make no
/// sense), "map" (no signal, or Apple gave nothing), "blank" (an empty picture) or "failed".
/// Storing: Apple's terms allow it only for a short time. keep = "round" puts the picture into the caches folder, for 12 hours at most;
/// end() deletes all of them when the round is over, and every app start deletes the old ones. Without keep nothing is written.
@objc(KeddieAerialPlugin)
public class KeddieAerialPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddieAerialPlugin"
    public let jsName = "KeddieAerial"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "picture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise)
    ]

    private struct Kept: Codable {
        let data: Data
        let s: Double, w: Double, n: Double, e: Double
        let at: Double
    }

    private static let maxAge: TimeInterval = 12 * 60 * 60
    /// Everything about the folder happens here, one after the other.
    private let files = DispatchQueue(label: "app.keddie.aerial")
    /// Goes up with every end(), so a picture that was still loading is not stored after the round.
    private var round = 0

    private var folder: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("keddie-aerial", isDirectory: true)
    }

    override public func load() {
        files.async { self.deleteOld() }
    }

    @objc func picture(_ call: CAPPluginCall) {
        guard let s = call.getDouble("s"), let w = call.getDouble("w"), let n = call.getDouble("n"), let e = call.getDouble("e"),
              s > -85, n < 85, w >= -180, e <= 180, n - s > 0.00001, e - w > 0.00001, n - s < 1, e - w < 1 else {
            call.reject("The corners make no sense", "area")
            return
        }
        let px = min(max(call.getInt("px") ?? 1024, 64), 4096)
        let keep = call.getString("keep") == "round"
        let name = Self.fileName("\(call.getString("key") ?? "")|\(s)|\(w)|\(n)|\(e)|\(px)")

        files.async {
            let round = self.round
            if keep, let kept = self.read(name) {
                call.resolve(Self.answer(kept))
                return
            }
            DispatchQueue.main.async {
                self.take(s: s, w: w, n: n, e: e, px: px, call: call) { made in
                    call.resolve(Self.answer(made))
                    if keep {
                        self.files.async { if round == self.round { self.write(made, name) } }
                    }
                }
            }
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        files.async {
            self.round += 1
            try? FileManager.default.removeItem(at: self.folder)
            call.resolve()
        }
    }

    // MARK: - The picture

    /// On the main thread. Apple renders with the phone's own scale whatever we ask for, so the size in points comes from that scale.
    private func take(s: Double, w: Double, n: Double, e: Double, px: Int, call: CAPPluginCall, done: @escaping (Kept) -> Void) {
        let topLeft = MKMapPoint(CLLocationCoordinate2D(latitude: n, longitude: w))
        let bottomRight = MKMapPoint(CLLocationCoordinate2D(latitude: s, longitude: e))
        let wide = bottomRight.x - topLeft.x, high = bottomRight.y - topLeft.y
        let long = CGFloat(px) / UIScreen.main.scale

        let options = MKMapSnapshotter.Options()
        if #available(iOS 17.0, *) {
            options.preferredConfiguration = MKImageryMapConfiguration(elevationStyle: .flat)
        } else {
            options.mapType = .satellite
        }
        options.size = CGSize(width: max(1, (long * CGFloat(wide / max(wide, high))).rounded()),
                              height: max(1, (long * CGFloat(high / max(wide, high))).rounded()))
        options.mapRect = MKMapRect(x: topLeft.x, y: topLeft.y, width: wide, height: high)

        let snapshotter = MKMapSnapshotter(options: options)
        snapshotter.start(with: DispatchQueue.global(qos: .userInitiated)) { snapshot, error in
            _ = snapshotter   // keeps it alive until Apple is done
            guard let snapshot = snapshot else {
                call.reject(error?.localizedDescription ?? "No picture", "map")
                return
            }
            guard !Self.isBlank(snapshot.image) else {
                call.reject("The picture is empty", "blank")
                return
            }
            // Where did our two corners land? The map is flat with north up, so everything between them is a straight line.
            let a = snapshot.point(for: topLeft.coordinate), b = snapshot.point(for: bottomRight.coordinate)
            let size = snapshot.image.size
            guard b.x - a.x > 1, b.y - a.y > 1, let jpeg = snapshot.image.jpegData(compressionQuality: 0.85) else {
                call.reject("The picture can't be used", "failed")
                return
            }
            let perX = wide / Double(b.x - a.x), perY = high / Double(b.y - a.y)
            let from = MKMapPoint(x: topLeft.x - Double(a.x) * perX, y: topLeft.y - Double(a.y) * perY).coordinate
            let to = MKMapPoint(x: topLeft.x + Double(size.width - a.x) * perX, y: topLeft.y + Double(size.height - a.y) * perY).coordinate
            done(Kept(data: jpeg, s: to.latitude, w: from.longitude, n: from.latitude, e: to.longitude, at: Date().timeIntervalSince1970 * 1000))
        }
    }

    /// Without signal Apple can hand out an empty grey sheet instead of an error. A real aerial picture always has light and dark spots.
    private static func isBlank(_ image: UIImage) -> Bool {
        let side = 24
        guard let cg = image.cgImage else { return true }
        var grey = [UInt8](repeating: 0, count: side * side)
        let drawn: Bool = grey.withUnsafeMutableBytes { raw in
            guard let context = CGContext(data: raw.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side,
                                          space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
            context.interpolationQuality = .medium
            context.draw(cg, in: CGRect(x: 0, y: 0, width: side, height: side))
            return true
        }
        guard drawn, let low = grey.min(), let high = grey.max() else { return false }
        return high - low < 6
    }

    private static func answer(_ kept: Kept) -> [String: Any] {
        ["data": kept.data.base64EncodedString(), "s": kept.s, "w": kept.w, "n": kept.n, "e": kept.e, "at": kept.at]
    }

    // MARK: - The folder (only on the files queue)

    private static func fileName(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined() + ".plist"
    }

    private func isFresh(_ kept: Kept) -> Bool {
        let age = Date().timeIntervalSince1970 - kept.at / 1000
        return age >= 0 && age < Self.maxAge
    }

    private func read(_ name: String) -> Kept? {
        let file = folder.appendingPathComponent(name)
        guard let data = try? Data(contentsOf: file), let kept = try? PropertyListDecoder().decode(Kept.self, from: data) else { return nil }
        if isFresh(kept) { return kept }
        try? FileManager.default.removeItem(at: file)
        return nil
    }

    private func write(_ kept: Kept, _ name: String) {
        let encoder = PropertyListEncoder()
        encoder.outputFormat = .binary
        guard let data = try? encoder.encode(kept) else { return }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? data.write(to: folder.appendingPathComponent(name), options: .atomic)
    }

    private func deleteOld() {
        let found = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        for file in found {
            let made = (try? file.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
            if abs(made.timeIntervalSinceNow) > Self.maxAge { try? FileManager.default.removeItem(at: file) }
        }
    }
}
