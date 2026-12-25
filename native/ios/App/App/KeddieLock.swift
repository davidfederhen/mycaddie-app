import Capacitor
import Foundation

/// The bridge between the web app and the lock screen card (David, 2026-12-26). dcapp.js, "LOCK SCREEN SCORING", decides when.
/// JavaScript: Capacitor.Plugins.KeddieLock
///   saves() answers { saves: [{ round, hole, score, putts, at }] }: every hole scored on the card in this round;
///   set({ round }) sends the round as the app has it, or null for no card, and answers { card } with what became of it;
///   the event "saved" says that a hole was just saved on the card.
/// Only registered on iOS 17 and newer (CapacitorView.swift), because older versions have no buttons on the lock screen.
@available(iOS 17.0, *)
@objc(KeddieLockPlugin)
public class KeddieLockPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeddieLockPlugin"
    public let jsName = "KeddieLock"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saves", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    public override func load() {
        _ = NotificationCenter.default.addObserver(forName: .keddieLockSaved, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("saved", data: [:])
        }
    }

    @objc func saves(_ call: CAPPluginCall) {
        Task {
            let saves: [[String: Any]] = await LockStore.shared.saves.map {
                ["round": $0.round, "hole": $0.hole, "score": $0.score, "putts": $0.putts, "at": $0.at]
            }
            call.resolve(["saves": saves])
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        var round: LockRound.FromApp?
        if let sent = call.getObject("round") {
            do {
                round = try JSONDecoder().decode(LockRound.FromApp.self, from: JSONSerialization.data(withJSONObject: sent))
            } catch {
                // Never read an unclear round as "no round": that would throw away what is on the card.
                call.reject("Round not understood: \(error)")
                return
            }
        }
        Task {
            call.resolve(["card": await LockStore.shared.set(round)])
        }
    }
}
