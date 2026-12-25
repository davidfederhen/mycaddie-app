import ActivityKit
import Foundation

/// What the card shows (well under Apple's 4 KB limit).
@available(iOS 17.0, *)
struct LockAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// nil once every hole has a score.
        var hole: Int?
        var par: Int
        var score: Int?
        var putts: Int?
        var toPar: String
        var holesDone: Int

        init(_ round: LockRound) {
            hole = round.hole
            par = round.par
            score = round.score
            putts = round.putts
            toPar = round.toParText
            holesDone = round.holesDone
        }
    }

    var roundId: String
}

extension Notification.Name {
    /// A hole was saved on the card.
    static let keddieLockSaved = Notification.Name("keddieLockSaved")
}

/// The card's side of the round. iOS runs the card's buttons inside keddie's own process (LiveActivityIntent), also when keddie was
/// not open, so this is the only copy on the native side and no App Group is needed.
@available(iOS 17.0, *)
actor LockStore {
    static let shared = LockStore()

    /// When the card of a round was put up, to tell "swiped away by the player" from "ended by iOS after 8 hours".
    private struct Shown: Codable {
        var id: String
        var at: Date
    }

    private static let activeLimit: TimeInterval = 8 * 3600

    private let defaults = UserDefaults.standard
    private let roundKey = "keddie.lock.round"
    private let shownKey = "keddie.lock.shown"

    private var round: LockRound? {
        get { read(LockRound.self, roundKey) }
        set { write(newValue, roundKey) }
    }

    var saves: [LockRound.Save] { round?.saves ?? [] }

    /// The round as the app has it now, or nil for no card. Answers what became of the card, for the app's diagnostics.
    func set(_ new: LockRound.FromApp?) async -> String {
        guard let new else {
            round = nil
            write(Shown?.none, shownKey)
            await endCards(except: nil)
            return "off"
        }
        var current: LockRound
        if let stored = round, stored.app.id == new.id {
            current = stored
            current.update(new)
        } else {
            current = LockRound(new)
        }
        round = current
        await endCards(except: new.id)
        if !cards(of: new.id).isEmpty {
            await refreshCard(current)
            return "on"
        }
        return putUp(current)
    }

    func pick(_ field: LockRound.Field, _ value: Int, shownHole: Int) async {
        guard var current = round else { return }
        current.pick(field, value, shownHole: shownHole)
        round = current
        await refreshCard(current)
    }

    func save(shownHole: Int) async {
        guard var current = round else { return }
        let stored = current.save(shownHole: shownHole, at: .now)
        round = current
        await refreshCard(current)
        if stored { NotificationCenter.default.post(name: .keddieLockSaved, object: nil) }
    }

    /// iOS only lets an app in the foreground start a card. If it can't now, the next change in the app tries again.
    private func putUp(_ current: LockRound) -> String {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return "not allowed" }
        if let shown = read(Shown.self, shownKey), shown.id == current.app.id, Date.now.timeIntervalSince(shown.at) < Self.activeLimit {
            return "swiped away"
        }
        do {
            _ = try Activity.request(
                attributes: LockAttributes(roundId: current.app.id),
                content: ActivityContent(state: LockAttributes.ContentState(current), staleDate: nil)
            )
            write(Shown(id: current.app.id, at: .now), shownKey)
            return "on"
        } catch {
            return "refused"
        }
    }

    private func cards(of id: String) -> [Activity<LockAttributes>] {
        Activity<LockAttributes>.activities.filter { $0.attributes.roundId == id && ($0.activityState == .active || $0.activityState == .stale) }
    }

    private func refreshCard(_ current: LockRound) async {
        let state = LockAttributes.ContentState(current)
        for card in cards(of: current.app.id) where card.content.state != state {
            await card.update(ActivityContent(state: state, staleDate: nil))
        }
    }

    private func endCards(except id: String?) async {
        for card in Activity<LockAttributes>.activities where card.attributes.roundId != id {
            await card.end(nil, dismissalPolicy: .immediate)
        }
    }

    private func read<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
        defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(type, from: $0) }
    }

    private func write<T: Encodable>(_ value: T?, _ key: String) {
        if let value, let data = try? JSONEncoder().encode(value) {
            defaults.set(data, forKey: key)
        } else {
            defaults.removeObject(forKey: key)
        }
    }
}
