import Foundation

var failed = 0
func check(_ ok: Bool, _ what: String) {
    print(ok ? "ok   \(what)" : "FAIL \(what)")
    if !ok { failed += 1 }
}

let t0 = Date(timeIntervalSince1970: 1_000_000)
var r = LockRound(pars: [4, 3, 5])
check(r.hole == 1 && r.score == 4 && r.putts == 2, "starts on hole 1 with par and 2 putts suggested")
check(r.saved.isEmpty && r.toParText == "E", "a suggestion alone counts nothing")
r.step(.score, by: 1, shownHole: 1)
check(r.score == 5 && r.saved.isEmpty, "a changed score still counts nothing before Save")
for _ in 0..<9 { r.step(.score, by: -1, shownHole: 1) }
check(r.score == 1 && r.putts == 0, "score stops at 1 and takes the putts down with it")
r.step(.putts, by: 1, shownHole: 1)
check(r.putts == 0, "putts stay at most score minus 1")
for _ in 0..<30 { r.step(.score, by: 1, shownHole: 1) }
check(r.score == LockRound.maxScore, "score stops at the maximum")
for _ in 0..<14 { r.step(.score, by: -1, shownHole: 1) }
r.step(.putts, by: -1, shownHole: 1)
check(r.score == 6 && r.putts == 0, "putts stop at 0")
check(r.save(shownHole: 1, at: t0), "Save stores the hole")
check(r.saved == [.init(hole: 1, par: 4, score: 6, putts: 0)] && r.toParText == "+2", "saved with par, score, putts and to par")
check(r.hole == 2 && r.score == 3 && r.putts == 2, "moves on to hole 2 with its own par")
check(!r.save(shownHole: 1, at: t0 + 5), "a late tap from hole 1's card is ignored")
check(!r.save(shownHole: 2, at: t0 + 0.4) && r.hole == 2, "a double tap does not save hole 2")
check(!r.step(.score, by: 1, shownHole: 1) && r.score == 3, "a late plus from hole 1's card is ignored")
r.step(.score, by: -1, shownHole: 2)
check(r.save(shownHole: 2, at: t0 + 60) && r.toParText == "+1", "birdie on hole 2")
check(r.save(shownHole: 3, at: t0 + 120) && r.finished, "last hole finishes the round")
check(!r.save(shownHole: 4, at: t0 + 180) && r.saved.count == 3, "nothing can be saved after the end")
let copy = try JSONDecoder().decode(LockRound.self, from: JSONEncoder().encode(r))
check(copy == r, "survives being stored and read back")
exit(failed == 0 ? 0 : 1)
