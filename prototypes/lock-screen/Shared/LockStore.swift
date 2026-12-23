import ActivityKit
import Foundation
#if !CARD_EXTENSION
import UIKit
#endif

/// The card's data. `ContentState` is everything that changes during the round (well under Apple's 4 KB limit).
struct LockAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var hole: Int
        var par: Int
        var score: Int
        var putts: Int
        var toPar: String
        var holesSaved: Int
        var finished: Bool

        init(_ round: LockRound) {
            hole = round.hole
            par = round.par
            score = round.score
            putts = round.putts
            toPar = round.toParText
            holesSaved = round.saved.count
            finished = round.finished
        }
    }

    var name: String
}

extension Notification.Name {
    static let lockStoreChanged = Notification.Name("lockStoreChanged")
}

/// The single place the round lives. iOS runs the card's buttons inside the app's own process (LiveActivityIntent),
/// also when the app was not open, so the card and the app never hold two copies.
actor LockStore {
    static let shared = LockStore()

    private let defaults = UserDefaults.standard
    private let roundKey = "locktest.round"
    private let tapsKey = "locktest.taps"

    var round: LockRound? { read(LockRound.self, roundKey) }
    var taps: [LockTap] { read([LockTap].self, tapsKey) ?? [] }

    /// Needs the app in the foreground: iOS only lets a visible app start a Live Activity.
    func start(pars: [Int]) async throws {
        await endCards()
        let fresh = LockRound(pars: pars)
        write(fresh, roundKey)
        write([LockTap](), tapsKey)
        changed()
        _ = try Activity.request(
            attributes: LockAttributes(name: "Test round"),
            content: ActivityContent(state: LockAttributes.ContentState(fresh), staleDate: nil)
        )
    }

    /// Puts the card back after it was swiped away, with the round as it is.
    func showCardAgain() async throws {
        guard let round, !round.finished else { return }
        await endCards()
        _ = try Activity.request(
            attributes: LockAttributes(name: "Test round"),
            content: ActivityContent(state: LockAttributes.ContentState(round), staleDate: nil)
        )
    }

    func stop() async {
        await endCards()
        defaults.removeObject(forKey: roundKey)
        changed()
    }

    func step(_ field: LockRound.Field, by amount: Int, shownHole: Int) async {
        let locked = await phoneIsLocked()
        guard var round else { return }
        round.step(field, by: amount, shownHole: shownHole)
        write(round, roundKey)
        note("\(field.rawValue) \(amount > 0 ? "+" : "\u{2212}")", locked)
        await refreshCard(round)
    }

    func save(shownHole: Int) async {
        let locked = await phoneIsLocked()
        guard var round else { return }
        let stored = round.save(shownHole: shownHole, at: .now)
        write(round, roundKey)
        note(stored ? "Save hole \(shownHole)" : "Save ignored (double tap)", locked)
        await refreshCard(round)
    }

    private func refreshCard(_ round: LockRound) async {
        let content = ActivityContent(state: LockAttributes.ContentState(round), staleDate: nil)
        for card in Activity<LockAttributes>.activities {
            if round.finished {
                await card.end(content, dismissalPolicy: .default)
            } else {
                await card.update(content)
            }
        }
    }

    private func endCards() async {
        for card in Activity<LockAttributes>.activities {
            await card.end(nil, dismissalPolicy: .immediate)
        }
    }

    /// iOS closes protected files about 10 seconds after the phone locks (only with a passcode set), so a tap in those
    /// first seconds is still noted as unlocked.
    private func phoneIsLocked() async -> Bool {
        #if CARD_EXTENSION
        return false
        #else
        return await MainActor.run { !UIApplication.shared.isProtectedDataAvailable }
        #endif
    }

    private func note(_ what: String, _ locked: Bool) {
        write(Array((taps + [LockTap(time: .now, what: what, locked: locked)]).suffix(200)), tapsKey)
        changed()
    }

    private func changed() {
        NotificationCenter.default.post(name: .lockStoreChanged, object: nil)
    }

    private func read<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(type, from: $0) }
    }

    private func write<T: Encodable>(_ value: T, _ key: String) {
        defaults.set(try? JSONEncoder().encode(value), forKey: key)
    }
}
