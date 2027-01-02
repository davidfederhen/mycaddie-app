# Keddie cloud (accounts and cloud saving)

Runs on Supabase. `001_accounts.sql` creates the tables, the rules for who can see and change what, and three functions (make a claim
link, claim a card, delete the account). Project "keddie" in Frankfurt (elldqzwzjctpetytonwq); loaded once as migration accounts_rounds_cards. Later changes go into a new numbered file, never into an
old one that has already run.

`test/on-supabase.sh` prints the same checks for the real database (they undo themselves).

`test/run.sh` loads all numbered files into an empty throwaway Postgres and checks the access rules. Run it before every change goes live.

Keys: the app only ever contains the project address and the publishable key, both are public by design. The secret key never goes into this repo.

`src/cloud.js` (one level up) keeps phone and account the same. `src/account.js` signs in (Google in the web app; Apple and Google in the
iPhone app through native/ios/App/App/KeddieSignIn.swift), starts cloud.js and asks questions in a sheet, only when there is one (`info().ask`). Ways in: the first start, the account row in Settings, the test tools on Home.

`test/run-sync.sh` checks cloud.js with two phones and one account against a throwaway database behind the same web interface Supabase uses.
With `TEST=app.test.cjs APP=<built app>` it checks sign-in and saving in the app itself, with Google and Apple played by the test. Copy the
folder off /mnt/project-files first, that drive can't run scripts.

## A sent card arrives, and the scorer is a partner (014_arrives.sql)
Blocking only hides what waits between two players, it answers nothing: after unblocking everything sent is there. (Before 014 a block turned open questions into a "no" for good, while the scorer read "Sent".) `partner_news()` tells the time of sending and `again`. A card somebody else kept lists that player as a partner (trigger `met_scorer` on `cards`, all three ways a card gets to its player), and `my_partners()` has a row for it with state `card`. Since 015_everyone.sql everybody of the scorer's round is in that list (`inside.give_mates`), and it follows the scorer's list (trigger `pass_mates`). Entries that came this way have `theirs`; typed names come without a personId, so the player's phone never invites or sends for them. Own entries stay, whoever was taken out stays out.

## Reset (013_clear.sql, cloud.js, account.js)

On the live database since 2 January 2027, never edit the file.
`keddieAccount.clearAll(clean)` empties the account and this phone. `clear_my_data()` is one step, all or nothing: rounds, photos, points, private parts, typed partners and open offers go for good. Account, name, username, friends, blocks and
privacy choices stay, and so do cards somebody else has saved. Rows are really deleted, so a file with the same round ids opened afterwards is simply new.
The private part `cleared` counts the resets. cloud.js reads the private parts first at every sync: a phone that knows a smaller count empties itself before it saves anything, except a round being played there or started after the reset.
If only the answer gets lost, the next sync finishes it, unless the data on the phone has changed since. The picture files are deleted by the phone afterwards (photos.js `trash`), the database can't. Checks: `test/clear.sql`, "reset" in sync, photos, people and app.

## Photos (002_photos.sql, src/photos.js)

Files lie in the private bucket "photos", one folder per account; the table `photos` says what each file is. photos.js runs after cloud.js and copies
one photo at a time, so scores go first. `TEST=photos.test.cjs test/run-sync.sh` checks it with two phones; the table and its rules are real there, the
file storage is played by `test/storage-play.cjs`. Deleting an account: the app has to delete the files in its folder first (the database can't), then
call `delete_my_account()`, which refuses while files are left. Free plan: 1 GB of files in total, about 5,000 photos at 200 KB.

## Routes (005_routes.sql, src/tracks.js)

Two things. The raw points of the recorder (iPhone app) go into the table `tracks`, one text per round, readable only by the player; they hold the time of day and maybe the way
to the car. tracks.js sends them once the round is over and saved; `window.keddieCloudTracks.get('<round id>')` fetches one (phone first, then account, else null). A deleted
round takes its points along at once, in the database. The line others see is `round.route`, `{ v, s: [encoded polylines], h: [[hole, segment, point]] }`, first tee to last green, without times:
it travels in the card, and `see_card()` gives it to whoever may see the signed round unless the player chose "only me" (`route` in the privacy list).
`TEST=tracks.test.cjs test/run-sync.sh` checks both.

## Who sees what (004_privacy.sql)

Other players never read a table. `see_card()`, `see_player()` and `find_player()` hand out single, named things after checking the player's choices
(`settings.privacy`, `seenBy` of a round) and how close the viewer is: playing partner, confirmed follower, same home club, everyone signed in. The list
`inside.privacy` equals K_PRIV in the app; `node test/privacy-list.cjs <built app>` compares the two, run it before every ship. A new element: a line in both, then
hand it out in the functions. Following: `follow`, `unfollow`, `answer_follow`, `my_follows`; a declined request looks like an open one, and the player can ask again. `test/privacy.sql` has the checks.
Not handed out yet: photos of a round and trophies.

## Deleting the account (003_deleted_accounts.sql, account.js)

Settings > Delete account (`keddieAccount.askDelete()`) > confirm. account.js remembers the yes (`keddie.leaving`), stops saving, empties the photo folder, then calls
`delete_my_account()`. Interrupted (no signal, app closed): it goes on at the next start or when the signal is back. Rounds and photos stay on
every phone; other phones are logged out within an hour. 003 refuses new photo files from a phone that is still signed in after that.
Open: for players who came with Apple, Apple also wants the sign-in revoked over its REST API. That needs a key on a server, before the App Store.

## Sign in by email code (account.js, mail/code.html)

No table changes. The app asks Supabase for a 6-digit code (`/otp`) and sends it back (`/verify`); there are no passwords. The mails go out through Resend from
`mail.keddie.app`; its key is only in Supabase. Settings in Supabase, all by hand:

- Sign In / Providers > Email: on, "Confirm email" on, code length 6, expiry 3600 seconds, at least 60 seconds between two mails (account.js counts on GAP and VALID).
- Email Templates: `mail/code.html` in BOTH "Magic link or OTP" and "Confirm sign up" (new players get the second one). Subject of both: `Your keddie code: {{ .Token }}`.
- Rate Limits: emails per hour, for the whole project. A stranger could use them up, so add a captcha before the beta.

`test/run-auth.sh` checks this against the real sign-in server (GoTrue): one address is one account in both orders with another provider, a password somebody
else set for an address does not open it. `TEST=email-app.test.cjs APP=<built app>` does the same with the app in a browser. How to get GoTrue: see the script.
A player who hid their address at Apple gets a second account with an email code; the server can't know that they belong together.

## Deleted rounds that came by a link (007b_deleted_cards.sql)

A phone asks for its cards together with their round. Of a deleted card in somebody else's round the server used to hide the round (`round: null`), and cloud.js stopped there for good. 007b lets a player read the round of their own deleted card; cloud.js now also leaves out one bad row and goes on. `sync.test.cjs` "a round from somebody else, deleted again" checks both, with two phones. Applied to the live database on 1 January 2027.

## Playing partners on keddie (008_partners.sql, src/partners.js)

Applied to the live database on 1 January 2027: never edit the file, the next one is 010.

A round somebody else kept is saved **unsigned**, by link (008 replaces 007's `claim_card`) and by "Add to my rounds": `complete` is false, and its player signs it with the slider in My Round. Whoever kept it sees "Saved" right away. Followers see it only once it is signed, as with every round.

A partner with a `userId` is put into the round on the server by itself (`put_partner`), by name only. Their scores go only after the scorer's tap on Send (`handed` in the partner entry, David 2 January 2027), as soon as every hole has one, signed or not; corrections follow by themselves. The scores wait in `inside.asks`, which no phone can read, because
a no is never told: for the scorer "no", "no answer" and "blocked" are all `waiting`. The player answers in Notifications (`partner_news`, `answer_partner`): `add` turns the scores into their own card of that
round, `same` keeps their own round of that day and joins it to the scorer's (`rounds_of`, `played`, `mates`). Only then can the two open each other's cards as playing partners (`near_card`).
Blocking (`block`, `unblock`, `my_blocks`) makes the two strangers to each other in both directions: `near()` says 9. New functions that show a player must go through `near()`, `near_card()` or `blocked()`.
Checks: `test/partners.sql` (in run.sh), `TEST=partners.test.cjs` and, in a browser, `TEST=partners-app.test.cjs APP=<built app>` and `TEST=partners-screens.test.cjs APP=<built app>` (the real screens, canvas 1798792650-feac or newer). The screens' calls are listed at the top of partners.js.

## Likes and comments (009_reactions.sql, src/reactions.js)

Applied to the live database on 1 January 2027: never edit the file, the next one is 010.

Whoever may see a signed round may like it, comment on it and read everything there. Only functions, no table can be reached. The writer and the player whose round it is can remove a comment; a reported one is gone
for the reporter and its words stay in `inside.reports`, which nobody is told about: look there (`select * from inside.reports order by created_at desc`). Before the App Store: Apple (guideline 1.2) also wants a filter
against objectionable words, timely answers to reports and contact details in the app. Checks: `test/reactions.sql`, `TEST=reactions.test.cjs`, `TEST=reactions-app.test.cjs APP=<built app>`, `TEST=reactions-screens.test.cjs APP=<built app>` (the real screens, canvas 1798795927-6853 or newer).

## Changing the username (010_usernames.sql, src/friends.js)

An old username is kept for its player for 90 days (others read `taken`, the player can take it back), then it is free. At most two old names are kept per player, which is the same as two changes in 90 days; the third is
refused with `limit`, and friends.js puts the name from before back into the profile. The rules are a trigger on `profiles`, so writing the table directly doesn't get around them. `inside.old_names` holds only fingerprints; a deleted
account leaves its names there for 90 days without an account. Invite links are `keddie.app/@name?p=<code>`: the code says who it is, the name is only for reading. A link with a code never falls back to the name. On the live database since 1 January 2027, 22:13 Thai (migration "usernames"): never edit it. It has to be there before
an app with this friends.js goes live. Checks: `test/usernames.sql` (in run.sh), `TEST=friends.test.cjs`, `TEST=friends-app.test.cjs APP=<built app> INVITE=1 EMAIL_FIND=1 HOME_FEED=1`.

## Partners who aren't on keddie yet (011_people.sql, src/people.js)

A partner typed by name is a person with an id (`personId` in the round). Scores wait in `inside.person_cards`, which no phone can read directly. The scorer can open them for 7 days, or 30 days after sending;
then `my_people()` no longer hands them out and people.js turns the partner into "Guest" on every phone. One link per person (`keddie.app/c/<token>`, same address as 007, the page asks `card_by_link` first, then `cards_by_link`).
`take_cards()` turns chosen cards into unsigned rounds of the player and writes `inside.asks` rows, so that from then on everything works as in 008. `take_back()` undoes it for 14 days. Nobody is told a no.
people.js never closes anything by the phone's own clock and never writes into an open sheet or a round being played. The calls for the screens are listed at its top. Checks: `test/people.sql` (in run.sh), `TEST=people.test.cjs`,
`TEST=people-app.test.cjs APP=<built app>` (with links-worker beside cloud and its public/ built), `TEST=people-screens.test.cjs` the same way: the screens by tapping, `ONLY=scorer` or `player` runs half. 011 is on the live database since 1 January 2027, never edit it. The privacy policy names the 12 months.
`012_sent_only.sql` (on the live database since 2 January 2027, never edit it): a round added later stays hidden from a link or an open offer until `person_sent` is called again. people.js remembers a `sent()` the server didn't hear (`due`) and uploads no other round of that person before it did.
Also in 012: `take_back_partner` takes a sent card off the server until the partner saved it (the `handed` taken back is remembered, so only a later tap sends again, also from a second phone); `clear_person` empties a typed partner's card that the scorer cleared.
