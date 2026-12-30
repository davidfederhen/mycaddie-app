import Capacitor
import CoreLocation
import Foundation
import UIKit

/// Goes on locating while the phone is locked during a round (David, 2026-12-30, W402), and keeps the way the player took on the phone.
/// dcapp.js, "LOCATION WHILE LOCKED", decides when. JavaScript: Capacitor.Plugins.KeddieTrack
///   start({ round, hole }) answers { on, why, last, missed }: missed = the points since the screens last saw one; seen() forgets those;
///   hole({ hole }), stop({ why }), state() answers { on, round, kept }, read({ round? }) answers { tracks: { id: text } }, remove({ round });
///   the events "fix" (a position, only while keddie is on the screen) and "ended" { why }.
///
/// What iOS needs for this (Apple's "Handling location updates in the background" and developer forum threads 726945, 776698, 844579):
/// the background mode "location", a start in the foreground, no distance filter, best accuracy, no automatic pause, the location sign, and
/// from iOS 17 on a CLBackgroundActivitySession made before the start. "While using the app" is enough, "Always" is not asked for.
/// Positions must be handled quickly, or iOS suspends the app: while locked nothing goes to the screens, points are only written down.
///
/// One text file per round, one line per entry: letter, time in ms, then
///   p latitude longitude accuracy speed (-1 = unknown): when 5 m were covered, and at least once a minute (a longer silence = no position came)
///   h hole shown · s started, battery % · e ended, battery %, why · b battery %, every 10 minutes
///   u keddie came to the front, age of the newest position in ms
@objc(KeddieTrackPlugin)
public class KeddieTrackPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "KeddieTrackPlugin"
    public let jsName = "KeddieTrack"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hole", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    private var manager: CLLocationManager?
    private var session: AnyObject?          // CLBackgroundActivitySession, iOS 17 and newer
    private var round: String?               // the round being recorded
    private var asking: [CAPPluginCall] = [] // starts that wait for the player's answer to iOS's question
    private var holeNow = 0
    private var inFront = true
    private var last: CLLocation?
    private var written: CLLocation?         // the newest point in the file
    private var rest: CLLocation?            // where the player was when they last moved 50 m
    private var fastSince: Date?
    private var began = Date()
    private var battery = Date.distantPast
    private var missed: [[String: Any]] = []

    public override func load() {
        // All on the main thread: the location manager reports there too
        let center = NotificationCenter.default
        _ = center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.inFront = false
        }
        _ = center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.cameToFront()
        }
    }

    private func cameToFront() {
        inFront = true
        guard round != nil else { return }
        let age = last.map { Int(Date().timeIntervalSince($0.timestamp) * 1000) } ?? -1
        write("u", [String(age)])
        // Silent for a while: stopping and starting again makes iOS send a position at once
        if age < 0 || age > 10_000 {
            manager?.stopUpdatingLocation()
            manager?.startUpdatingLocation()
        }
    }

    // MARK: - From the screens

    @objc func start(_ call: CAPPluginCall) {
        guard let id = call.getString("round"), file(id) != nil else { return call.reject("No round") }
        DispatchQueue.main.async {
            self.holeNow = call.getInt("hole") ?? 0
            if self.round == id { return call.resolve(self.answer()) }
            if self.round != nil { self.end("other round") }
            guard UIApplication.shared.applicationState != .background else { return call.resolve(["on": false, "why": "background"]) }
            let manager = self.manager ?? CLLocationManager()
            self.manager = manager
            manager.delegate = self
            switch manager.authorizationStatus {
            case .authorizedWhenInUse, .authorizedAlways:
                self.begin(id)
                call.resolve(self.answer())
            case .notDetermined:
                self.asking.append(call)
                manager.requestWhenInUseAuthorization()
            default:
                call.resolve(["on": false, "why": "denied"])
            }
        }
    }

    @objc func seen(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.missed = []
            call.resolve()
        }
    }

    @objc func hole(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.holeNow = call.getInt("hole") ?? 0
            if self.round != nil { self.write("h", [String(self.holeNow)]) }
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.end(call.getString("why") ?? "stopped")
            call.resolve()
        }
    }

    @objc func state(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["on": self.round != nil, "round": self.round ?? "", "kept": self.kept()])
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let ids = call.getString("round").map { [$0] } ?? self.kept()
            var tracks: [String: Any] = [:]
            for id in ids {
                if let url = self.file(id), let text = try? String(contentsOf: url, encoding: .utf8) { tracks[id] = text }
            }
            call.resolve(["tracks": tracks])
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let id = call.getString("round"), let url = file(id) else { return call.reject("No round") }
        DispatchQueue.main.async {
            if self.round == id { self.end("removed") }
            try? FileManager.default.removeItem(at: url)
            call.resolve()
        }
    }

    // MARK: - Recording

    private func begin(_ id: String) {
        guard let manager = manager else { return }
        round = id
        began = Date()
        battery = .distantPast
        last = nil
        written = nil
        rest = nil
        fastSince = nil
        missed = []
        UIDevice.current.isBatteryMonitoringEnabled = true
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = kCLDistanceFilterNone
        manager.activityType = .fitness
        manager.pausesLocationUpdatesAutomatically = false
        manager.allowsBackgroundLocationUpdates = true
        manager.showsBackgroundLocationIndicator = true
        if #available(iOS 17.0, *) { session = CLBackgroundActivitySession() }
        manager.startUpdatingLocation()
        write("s", [level()])
        write("h", [String(holeNow)])
    }

    private func end(_ why: String) {
        guard round != nil else { return }
        write("e", [level(), why.replacingOccurrences(of: " ", with: "-")])
        round = nil
        missed = []
        manager?.stopUpdatingLocation()
        manager?.allowsBackgroundLocationUpdates = false
        if #available(iOS 17.0, *) { (session as? CLBackgroundActivitySession)?.invalidate() }
        session = nil
        UIDevice.current.isBatteryMonitoringEnabled = false
    }

    /// Ended without the screens asking for it. They hear of it when they are awake; the next look at round mode starts again.
    private func endByItself(_ why: String) {
        end(why)
        notifyListeners("ended", data: ["why": why])
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard round != nil else { return }
        for place in locations where place.horizontalAccuracy >= 0 && place.timestamp > (last?.timestamp ?? began.addingTimeInterval(-10)) {
            last = place
            let since = written.map { place.timestamp.timeIntervalSince($0.timestamp) } ?? .infinity
            let far = written.map { place.distance(from: $0) } ?? .infinity
            if far >= 5 || since >= 60 {
                write("p", [String(format: "%.6f", place.coordinate.latitude), String(format: "%.6f", place.coordinate.longitude),
                            String(Int(place.horizontalAccuracy.rounded())), String(format: "%.1f", place.speed)], at: place.timestamp)
                written = place
                if !inFront && missed.count < 5000 { missed.append(point(place)) }
            }
            if let why = over(place) { return endByItself(why) }
        }
        if Date().timeIntervalSince(battery) > 600 {
            battery = Date()
            write("b", [level()])
        }
        if inFront, let last = last { notifyListeners("fix", data: point(last)) }
    }

    /// A round nobody closed must not empty the battery, nor record the way home
    private func over(_ place: CLLocation) -> String? {
        if let from = rest, place.distance(from: from) < 50 + place.horizontalAccuracy {
            if place.timestamp.timeIntervalSince(from.timestamp) > 3600 { return "an hour without moving" }
        } else {
            rest = place
        }
        // 50 km/h for half a minute: no golf cart
        if place.speed > 14 {
            let since = fastSince ?? place.timestamp
            fastSince = since
            if place.timestamp.timeIntervalSince(since) > 30 { return "driving" }
        } else if place.speed >= 0 {
            fastSince = nil
        }
        return Date().timeIntervalSince(began) > 8 * 3600 ? "8 hours" : nil
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        // "Unknown for now" passes by itself
        if (error as? CLError)?.code == .denied && round != nil { endByItself("denied") }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        guard status != .notDetermined else { return }
        let allowed = status == .authorizedWhenInUse || status == .authorizedAlways
        if !allowed && round != nil { endByItself("denied") }
        let calls = asking
        asking = []
        for call in calls {
            guard allowed, let id = call.getString("round") else {
                call.resolve(["on": false, "why": "denied"])
                continue
            }
            if round == nil { begin(id) }
            call.resolve(answer())
        }
    }

    // MARK: - Small things

    private func answer() -> [String: Any] {
        var all: [String: Any] = ["on": true, "missed": missed]
        if let last = last { all["last"] = point(last) }
        return all
    }

    private func point(_ place: CLLocation) -> [String: Any] {
        ["t": Int(place.timestamp.timeIntervalSince1970 * 1000), "lat": place.coordinate.latitude, "lng": place.coordinate.longitude,
         "acc": place.horizontalAccuracy, "v": place.speed]
    }

    private func level() -> String {
        let part = UIDevice.current.batteryLevel
        return part < 0 ? "-1" : String(Int((part * 100).rounded()))
    }

    private func folder() -> URL? {
        guard let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { return nil }
        return base.appendingPathComponent("tracks", isDirectory: true)
    }

    /// Round ids are "l" and the start time; anything else is not used as a file name
    private func file(_ id: String) -> URL? {
        guard id.first == "l", id.count < 20, id.dropFirst().allSatisfy({ "0123456789".contains($0) }) else { return nil }
        return folder()?.appendingPathComponent(id + ".txt")
    }

    private func kept() -> [String] {
        guard let folder = folder(), let names = try? FileManager.default.contentsOfDirectory(atPath: folder.path) else { return [] }
        return names.filter { $0.hasSuffix(".txt") }.map { String($0.dropLast(4)) }.sorted()
    }

    /// Readable while the phone is locked (iOS would otherwise be allowed to refuse), and not part of the iCloud backup: the points stay on this phone
    private func write(_ kind: String, _ parts: [String], at time: Date = Date()) {
        guard let id = round, let url = file(id), var folder = folder() else { return }
        let line = ([kind, String(Int(time.timeIntervalSince1970 * 1000))] + parts).joined(separator: " ") + "\n"
        let files = FileManager.default
        if !files.fileExists(atPath: url.path) {
            try? files.createDirectory(at: folder, withIntermediateDirectories: true)
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? folder.setResourceValues(values)
            _ = files.createFile(atPath: url.path, contents: nil, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
        }
        guard let handle = try? FileHandle(forWritingTo: url) else { return }
        defer { try? handle.close() }
        _ = try? handle.seekToEnd()
        try? handle.write(contentsOf: Data(line.utf8))
    }
}
