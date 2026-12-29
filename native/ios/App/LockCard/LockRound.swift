import Foundation

/// The rules of the lock screen card. No Apple UI in here, so `native/tests/lock-card.sh` can run them on any computer.
///
/// The round itself lives in the web app (dcapp.js, "LOCK SCREEN SCORING"). It sends the holes here after every change and fetches
/// `saves`, the holes scored on the card. The card offers birdie to double bogey and 1 to 3 putts; anything else is entered in the
/// app (David, 2026-12-24). Nothing is picked for the player, and only Save stores a hole.
struct LockRound: Codable, Hashable, Sendable {
    /// What the web app sends.
    struct FromApp: Codable, Hashable, Sendable {
        struct Hole: Codable, Hashable, Sendable {
            var n: Int
            var par: Int
            var score: Int?
        }

        var id: String
        /// The hole open in the app. Only used while no hole has a score, for rounds that start on another hole.
        var first: Int
        var holes: [Hole]
        /// `at` of the saves that the app has already put into the round.
        var taken: [Double]
    }

    struct Save: Codable, Hashable, Sendable {
        var round: String
        var hole: Int
        var score: Int
        var putts: Int
        /// Milliseconds since 1970, like JavaScript's Date.now().
        var at: Double
    }

    enum Field: String, Sendable { case score, putts }

    static let puttChoices = [1, 2, 3]
    static func scoreChoices(par: Int) -> [Int] { Array((par - 1)...(par + 2)) }
    /// A putt never happens without a stroke before it, so putts are at most score minus 1.
    static func possible(putts: Int, score: Int?) -> Bool { score.map { putts < $0 } ?? true }

    private(set) var app: FromApp
    /// Kept until the round is over, also after the app has fetched them. The app takes each save only once.
    private(set) var saves: [Save] = []
    private(set) var score: Int?
    private(set) var putts: Int?

    init(_ app: FromApp) {
        self.app = app
    }

    /// The app's own score wins, because it may have been corrected or removed there after a save on the card.
    private func score(of hole: FromApp.Hole) -> Int? {
        hole.score ?? saves.last { $0.hole == hole.n && !app.taken.contains($0.at) }?.score
    }

    /// The holes come in the order played (18 is followed by 1 in a round that started on 10).
    /// The hole after the last one with a score; at the end the ones that were skipped. nil = every hole has a score.
    /// The same rule as nextHole() in dcapp.js.
    var hole: Int? {
        let open = app.holes.filter { score(of: $0) == nil }.map(\.n)
        guard let last = app.holes.lastIndex(where: { score(of: $0) != nil }) else {
            return open.contains(app.first) ? app.first : open.first
        }
        let next = app.holes.index(after: last)
        return next < app.holes.endIndex ? app.holes[next].n : open.first
    }

    var par: Int { app.holes.first { $0.n == hole }?.par ?? 0 }
    var holesDone: Int { app.holes.filter { score(of: $0) != nil }.count }
    var toPar: Int { app.holes.reduce(0) { sum, hole in sum + (score(of: hole).map { $0 - hole.par } ?? 0) } }
    var toParText: String { toPar == 0 ? "E" : toPar > 0 ? "+\(toPar)" : "\u{2212}\(-toPar)" }

    /// The round changed in the app. Picks stay unless the card moves to another hole.
    mutating func update(_ new: FromApp) {
        let before = hole
        app = new
        if hole != before { clearPicks() }
    }

    /// A tap on a tile. Tapping the picked tile again clears it.
    /// `shownHole` is the hole the card showed when it was tapped. A tap on an outdated card changes nothing.
    @discardableResult
    mutating func pick(_ field: Field, _ value: Int, shownHole: Int) -> Bool {
        guard shownHole == hole else { return false }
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
    mutating func save(shownHole: Int, at now: Date) -> Bool {
        guard shownHole == hole, let score, let putts else { return false }
        saves.append(Save(round: app.id, hole: shownHole, score: score, putts: putts, at: (now.timeIntervalSince1970 * 1000).rounded()))
        clearPicks()
        return true
    }

    private mutating func clearPicks() {
        score = nil
        putts = nil
    }
}
