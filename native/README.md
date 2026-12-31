# Keddie iPhone shell (TestFlight)

A thin native iPhone app (Capacitor 9) around the generated web app. It does **not** change the pipeline:
canvas → `build.py` → repo root (GitHub Pages) stays the only source. On every build, `scripts/copy-web.mjs`
copies the repo root's app files into `native/www`, and Capacitor packages them **inside** the app
(offline, instant start). Bundle ID `app.keddie`, iPhone only, light mode only.

## How a build reaches the phone
Every push to `main` starts Xcode Cloud (below). About 10-15 minutes later the build is in the TestFlight app. Results also show
up as check runs on the commit.

## One-time setup (David)
1. Apple Developer Program, individual ($99/yr).
2. App Store Connect: accept the agreements.
3. Identifiers: register the App IDs `app.keddie` and `app.keddie.card` (lock screen card).
4. App Store Connect › Apps › New App (iOS, bundle ID `app.keddie`, a name that is unique on the store).
5. TestFlight app on the iPhone; add yourself as an internal tester in App Store Connect › TestFlight.

## Xcode Cloud (automatic TestFlight builds)
Apple's own build service, set up from Xcode (Report navigator › Cloud) because GitHub often had no free Mac. On a push to
`main` it clones the repo, runs `ios/App/ci_scripts/ci_post_clone.sh` (Node, `npm ci`, `npm run sync`), archives the shared
scheme `App` and sends the build to TestFlight. No keys or secrets. It counts its own builds from 1, so the version went from
1.0 (uploaded by hand) to 1.1. 25 build hours a month are included in the developer membership.

## Differences from the Home Screen app
- Separate storage: rounds and the scorecard-reading setup (5-tap readout › Scorecard setup) must be entered again
  or copied over via Settings.
- The app's origin is `capacitor://localhost`; the scan server allows it by default (`_build/scan-worker`). If an
  `ALLOWED_ORIGINS` variable is set in Cloudflare, add `capacitor://localhost` there too.
- No service worker (only registered on https); files are local anyway.
- Status bar: the web view runs full screen, so `env(safe-area-inset-top)` is the real inset (the Home Screen app
  sees 0). `#stage` already uses it; check headers on the first build.

## Location while the phone is locked (W402)
`KeddieTrack.swift` + background mode "location" in Info.plist. Only during an open round, started from round mode, "While Using" permission is enough; iOS shows
its location sign meanwhile. The points stay on the phone (Application Support/tracks, not in the backup). The App Store review will ask why it is needed: distances
ready at unlock, and the player's route.

## Invite links (keddie.app/@name)
iOS opens them in the app when both sides name each other: `https://keddie.app/.well-known/apple-app-site-association` (`_build/links-worker`) and the entitlement
`com.apple.developer.associated-domains` with `applinks:keddie.app` in App.entitlements. Order: 1. the worker is live, 2. "Associated Domains" is ticked for the App ID
`app.keddie` at developer.apple.com, 3. only then add the entitlement (a build without 2 fails) and change `HOME` in `_build/src/friends.js`. Apple fetches the file when the
app is installed or updated. `KeddieLink.swift` hands the link to friends.js, which opens the player's page.

## Keddie Live (dev variant, free Apple ID)
A second copy of the same shell that loads the screens from the live GitHub Pages address
(`https://davidfederhen.github.io/mycaddie-app/`) instead of packed files. Every web ship shows up on the phone the next
time the app comes to the front (it checks `sw.js`, whose text changes with every build, and reloads if it changed),
with the native keyboard, safe areas and plugins. Install it once from Xcode; reinstall only every 7 days or when
`native/` itself changes.

- Make it in a **separate clone** so the normal app's project is never touched:
  `git clone https://github.com/davidfederhen/mycaddie-app.git ~/keddie-live && cd ~/keddie-live/native && npm ci && npm run live`
- `npm run live` = normal sync, then sets `server.url` in the Xcode project's config copy, Bundle ID `app.keddie.live`
  (override with `KEDDIE_LIVE_ID=...`) and Home Screen name "Keddie Live". These are local edits: never commit them,
  and run `npm run live` (not `npm run sync`) in that clone.
- Needs internet; offline it shows `live-offline.html` with a Try again button. Use the normal Keddie app on course.
- Own storage again (separate from the Home Screen app and the normal Keddie app). Origin is
  `https://davidfederhen.github.io`, which the scan server already allows.
- The code for it is `KeddieBridgeViewController` in `ios/App/App/CapacitorView.swift`; the normal app (local files)
  skips all of it.

## Local commands (any OS, Node 24+)
- `npm ci && npm run sync`: refresh `www/` and the Xcode project.
- `node scripts/make-icons.cjs ../_build/icon.svg`: re-render the 1024px icon. Launch picture: `_build/launch.js`.

## Keddie's own plugins
Swift files next to `CapacitorView.swift`, added in `KeddieBridgeViewController.capacitorDidLoad()`.
- `KeddieDatePicker.swift`: Apple's date wheel in a sheet. `Capacitor.Plugins.KeddieDatePicker.pick({ value, min, max, title })`
  with `YYYY-MM-DD` dates answers `{ value }` or `{ cancelled: true }`. Screens check that the plugin exists and fall back.
- `KeddieAwake.swift`: keeps the screen on in round mode. `Capacitor.Plugins.KeddieAwake.set({ on })` answers `{ on }`. iOS refuses
  `navigator.wakeLock` inside native apps, so `dcapp.js` uses this plugin when it exists and decides when (Settings › Keep screen on).
- `KeddieHomeSwipe.swift`: while round mode is open, leaving the app takes two swipes from the bottom edge, so pulling up the score sheet
  doesn't close it. `Capacitor.Plugins.KeddieHomeSwipe.set({ twice })`; `dcapp.js` decides when.
- `KeddiePhotos.swift`: puts photos taken in the app into the phone's photo library. `Capacitor.Plugins.KeddiePhotos.save({ data })`
  with the JPEG as base64 answers `{ saved: true }`. `dcapp.js` sends camera shots only (round and profile photos), never picked ones.
- `KeddieSignIn.swift`: Sign in with Apple and Google (Google in Apple's own sign-in window, no Google package). `apple()` and
  `google({ clientId })` answer `{ idToken, nonce, … }` for Supabase, see `_build/src/account.js`. Needs `App.entitlements`.
- `KeddieAerial.swift`: aerial pictures from Apple Maps. `Capacitor.Plugins.KeddieAerial.picture({ key, s, w, n, e, px, keep })` answers
  `{ data, s, w, n, e, at }`: a JPEG as base64 and the corners it really covers. `keep: 'round'` stores it for 12 hours at most, `end()`
  deletes the stored ones (Apple's terms allow short-term storage only). Screens call it through `window.keddieAerial` in `dcapp.js`.
- `KeddieLock.swift`: the lock screen card, below. iOS 17 or newer.

## Lock screen scoring
While a round is open, a card on the lock screen (a Live Activity) takes score and putts and moves to the next hole. The switch is
Settings › Features › "Lock screen scoring".
- `ios/App/LockCard/`: rules, storage, buttons and look of the card. Compiled into both the app and the extension.
- `ios/App/KeddieCard/`: the extension that iOS needs to draw the card. Bundle ID `app.keddie.card`, which must be registered in the
  developer account like `app.keddie`. Its team, version and build number must be the same as the app's.
- `dcapp.js`, "LOCK SCREEN SCORING": carries holes from the card into the round and sends the round back to the card.
- iOS runs the buttons only once Face ID has recognised the player, shows a card for at most 8 hours, and lets keddie start one only
  while it is open.
- Check the rules without Xcode: `sh tests/lock-card.sh`.

## Later (native plugins, each its own step)
Geolocation (background GPS for distances), speech/microphone, push notifications, PhotoKit (camera-roll
photos by date and place), then a native tab bar (Liquid Glass) and the Apple Watch.

## Liquid Glass bars (iOS 26 or newer)
`KeddieBars.swift` shows the tab bar and the floating switcher as Apple's own glass, over the web view. OFF until Settings > Features > "Liquid
Glass bars" is switched on; off, on older phones and in the web app the screens draw their own bars. The mirror is the last block of
`_build/src/dcapp.js`: it copies the open screen's bar, and takes the native one away as soon as anything lies over it. Test: flow183 (stand-in plugin).

## Trial builds without going live
The Xcode Cloud workflow "Default" builds `main` and, since 2026-12-28, the app thread's branch `claude/project-thread-mx2mcx`. A push to that branch
goes to TestFlight only; the web app stays as it is. Replace the branch in App Store Connect (Start Conditions > Branch Changes) when a new app thread takes over.
