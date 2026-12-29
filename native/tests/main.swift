import Foundation

var failed = 0
func check(_ name: String, _ ok: Bool) {
    if !ok { failed += 1 }
    print(ok ? "PASS" : "FAIL", name)
}

/// 18 holes of par 4 with the given scores.
func app(_ scores: [Int: Int] = [:], first: Int = 1, holes: [Int] = Array(1...18), taken: [Double] = []) -> LockRound.FromApp {
    .init(id: "l1", first: first, holes: holes.map { .init(n: $0, par: 4, score: scores[$0]) }, taken: taken)
}

func play(_ round: inout LockRound, _ hole: Int, _ score: Int, _ putts: Int, at: Double = 1) {
    round.pick(.score, score, shownHole: hole)
    round.pick(.putts, putts, shownHole: hole)
    round.save(shownHole: hole, at: Date(timeIntervalSince1970: at))
}

var r = LockRound(app())
check("starts on hole 1, nothing picked", r.hole == 1 && r.score == nil && r.putts == nil && r.toParText == "E")
check("nothing picked: Save stores nothing", !r.save(shownHole: 1, at: .now) && r.saves.isEmpty)
r.pick(.score, 5, shownHole: 1)
check("score only: Save stores nothing", !r.save(shownHole: 1, at: .now))
r.pick(.putts, 2, shownHole: 1)
check("both: saved, next hole, picks cleared", r.save(shownHole: 1, at: Date(timeIntervalSince1970: 1)) && r.hole == 2 && r.score == nil && r.putts == nil)
check("save carries round, hole, numbers, milliseconds", r.saves == [.init(round: "l1", hole: 1, score: 5, putts: 2, at: 1000)])
check("double tap on Save does nothing", !r.save(shownHole: 1, at: .now) && r.saves.count == 1)
check("tap on an outdated card does nothing", !r.pick(.score, 4, shownHole: 1) && r.score == nil)
check("+1 after one hole", r.toParText == "+1" && r.holesDone == 1)
r.pick(.score, 3, shownHole: 2)
check("3 putts can't be a 3", !r.pick(.putts, 3, shownHole: 2))
r.pick(.score, 3, shownHole: 2)
check("second tap clears", r.score == nil)
r.pick(.putts, 3, shownHole: 2)
r.pick(.score, 3, shownHole: 2)
check("a lower score drops impossible putts", r.putts == nil && r.score == 3)
check("a number that is not on the card is refused", !r.pick(.score, 7, shownHole: 2) && !r.pick(.putts, 0, shownHole: 2))

r.update(app([1: 5], taken: [1000]))
check("app took hole 1: picks stay", r.hole == 2 && r.score == 3 && r.holesDone == 1)
r.update(app([1: 6], taken: [1000]))
check("score corrected in the app wins", r.toParText == "+2")
r.update(app([1: 6, 2: 4], taken: [1000]))
check("hole scored in the app: card moves on, picks cleared", r.hole == 3 && r.score == nil)
r.update(app([2: 4], taken: [1000]))
check("score removed in the app stays removed", r.holesDone == 1 && r.hole == 3)
r.update(app([:], taken: [1000]))
play(&r, 1, 4, 2, at: 2)
check("and the hole can be scored again on the card", r.holesDone == 1 && r.toParText == "E" && r.saves.count == 2 && r.hole == 2)

check("round started on hole 10", LockRound(app(first: 10)).hole == 10)
check("back nine only", LockRound(app(first: 10, holes: Array(10...18))).hole == 10)
check("skipped hole comes last", LockRound(app([1: 4, 3: 4])).hole == 4)
var last = LockRound(app(Dictionary(uniqueKeysWithValues: (2...17).map { ($0, 4) })))
play(&last, 18, 3, 1)
check("after 18 the skipped hole 1", last.hole == 1 && last.toParText == "\u{2212}1")
play(&last, 1, 4, 2, at: 2)
check("every hole scored: no hole left", last.hole == nil && last.holesDone == 18)
var turned = LockRound(app(first: 10, holes: Array(10...18) + Array(1...9)))
for n in 10...17 { play(&turned, n, 4, 2, at: Double(n)) }
check("started on 10: 18 comes after 17", turned.hole == 18)
play(&turned, 18, 4, 2, at: 18)
check("started on 10: 1 comes after 18", turned.hole == 1)
play(&turned, 1, 4, 2, at: 19)
check("started on 10: 2 comes after 1", turned.hole == 2)
let copy = try! JSONDecoder().decode(LockRound.self, from: JSONEncoder().encode(last))
check("survives storing", copy == last)
let sent = #"{"id":"l1","first":1,"holes":[{"n":1,"par":3,"score":null},{"n":2,"par":4,"score":5}],"taken":[]}"#
check("reads what dcapp.js sends", (try? JSONDecoder().decode(LockRound.FromApp.self, from: Data(sent.utf8)))?.holes.last?.score == 5)

print(failed == 0 ? "All passed" : "\(failed) failed")
exit(failed == 0 ? 0 : 1)
