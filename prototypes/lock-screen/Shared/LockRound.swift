import Foundation

/// The scoring rules of the lock screen card. No Apple UI in here, so `tests/check.sh` can run them on any computer.
/// Rule (David's round mode): a suggested score never counts by itself. Only Save stores a hole.
struct LockRound: Codable, Hashable, Sendable {
    struct SavedHole: Codable, Hashable, Sendable {
        var hole: Int
        var par: Int
        var score: Int
        var putts: Int
    }

    enum Field: String, Sendable { case score, putts }

    static let maxScore = 20
    /// A second tap on Save this soon after the first is a double tap, not the next hole.
    static let doubleTapGap: TimeInterval = 1

    var pars: [Int]
    /// The hole being played, from 1. One more than the number of holes once the round is finished.
    private(set) var hole = 1
    private(set) var score: Int
    private(set) var putts: Int
    private(set) var saved: [SavedHole] = []
    private(set) var lastSave: Date?

    init(pars: [Int]) {
        self.pars = pars
        score = pars.first ?? 4
        putts = min(2, score - 1)
    }

    var finished: Bool { hole > pars.count }
    var par: Int { finished ? 0 : pars[hole - 1] }
    var toPar: Int { saved.reduce(0) { $0 + $1.score - $1.par } }
    var toParText: String { toPar == 0 ? "E" : toPar > 0 ? "+\(toPar)" : "\u{2212}\(-toPar)" }

    /// `shownHole` is the hole the card showed when it was tapped. A tap on an outdated card changes nothing.
    @discardableResult
    mutating func step(_ field: Field, by amount: Int, shownHole: Int) -> Bool {
        guard !finished, shownHole == hole else { return false }
        let before = (score, putts)
        switch field {
        case .score:
            score = min(max(score + amount, 1), Self.maxScore)
            putts = min(putts, score - 1)
        case .putts:
            putts = min(max(putts + amount, 0), score - 1)
        }
        return before != (score, putts)
    }

    @discardableResult
    mutating func save(shownHole: Int, at now: Date) -> Bool {
        guard !finished, shownHole == hole else { return false }
        if let last = lastSave, now.timeIntervalSince(last) >= 0, now.timeIntervalSince(last) < Self.doubleTapGap { return false }
        saved.append(SavedHole(hole: hole, par: par, score: score, putts: putts))
        lastSave = now
        hole += 1
        if !finished {
            score = par
            putts = min(2, score - 1)
        }
        return true
    }
}

/// One tap on the card, kept so the test app can show whether taps arrive while the phone is locked.
struct LockTap: Codable, Hashable, Sendable {
    var time: Date
    var what: String
    var locked: Bool
}
