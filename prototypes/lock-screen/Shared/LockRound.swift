import Foundation

/// The scoring rules of the lock screen card. No Apple UI in here, so `tests/check.sh` can run them on any computer.
/// The card offers birdie to double bogey and 1 to 3 putts (David, 2026-12-24). Anything else is entered in the app.
/// Nothing is picked for the player, and only Save stores a hole.
struct LockRound: Codable, Hashable, Sendable {
    struct SavedHole: Codable, Hashable, Sendable {
        var hole: Int
        var par: Int
        var score: Int
        var putts: Int
    }

    enum Field: String, Sendable { case score, putts }

    static let puttChoices = [1, 2, 3]
    static func scoreChoices(par: Int) -> [Int] { Array((par - 1)...(par + 2)) }
    /// A putt never happens without a stroke before it, so putts are at most score minus 1.
    static func possible(putts: Int, score: Int?) -> Bool { score.map { putts < $0 } ?? true }

    var pars: [Int]
    /// The hole being played, from 1. One more than the number of holes once the round is finished.
    private(set) var hole = 1
    private(set) var score: Int?
    private(set) var putts: Int?
    private(set) var saved: [SavedHole] = []

    init(pars: [Int]) {
        self.pars = pars
    }

    var finished: Bool { hole > pars.count }
    var par: Int { finished ? 0 : pars[hole - 1] }
    var toPar: Int { saved.reduce(0) { $0 + $1.score - $1.par } }
    var toParText: String { toPar == 0 ? "E" : toPar > 0 ? "+\(toPar)" : "\u{2212}\(-toPar)" }

    /// A tap on a tile. Tapping the picked tile again clears it.
    /// `shownHole` is the hole the card showed when it was tapped. A tap on an outdated card changes nothing.
    @discardableResult
    mutating func pick(_ field: Field, _ value: Int, shownHole: Int) -> Bool {
        guard !finished, shownHole == hole else { return false }
        switch field {
        case .score:
            guard Self.scoreChoices(par: par).contains(value) else { return false }
            score = score == value ? nil : value
            if let putts, !Self.possible(putts: putts, score: score) { self.putts = nil }
        case .putts:
            guard Self.puttChoices.contains(value), Self.possible(putts: value, score: score) else { return false }
            putts = putts == value ? nil : value
        }
        return true
    }

    /// Needs both numbers. After a save nothing is picked, so a double tap on Save can't store the next hole.
    @discardableResult
    mutating func save(shownHole: Int) -> Bool {
        guard !finished, shownHole == hole, let score, let putts else { return false }
        saved.append(SavedHole(hole: hole, par: par, score: score, putts: putts))
        hole += 1
        self.score = nil
        self.putts = nil
        return true
    }
}

/// One tap on the card, kept so the test app can show which taps arrived.
struct LockTap: Codable, Hashable, Sendable {
    var time: Date
    var what: String
    var locked: Bool
}

/// The three Kau Sai Chau courses with their real pars (data/app/courses-hk.app-v1.json), for David's round on 2026-12-26.
enum TestCourse: String, CaseIterable, Sendable {
    case north = "North"
    case south = "South"
    case east = "East"

    var pars: [Int] {
        switch self {
        case .north: [5, 4, 3, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4, 3, 4, 4, 5, 4]
        case .south: [4, 3, 4, 4, 3, 4, 4, 4, 4, 4, 3, 4, 4, 4, 5, 3, 4, 4]
        case .east: [5, 4, 3, 4, 3, 5, 4, 3, 4, 5, 4, 4, 3, 4, 3, 5, 4, 5]
        }
    }
}
