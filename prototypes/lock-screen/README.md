# Lock screen scoring: test app

A small separate iPhone app that puts a scoring card on the lock screen (a Live Activity): hole, par, score, putts and
Save. It is a prototype on its own branch. It does not contain Keddie, shares nothing with it, and has its own Bundle ID
(`app.keddie.locktest`), so installing or deleting it never touches the Keddie apps or their rounds.

**Answered (David's iPhone, 2026-12-24):** the buttons do nothing on a locked phone. They work on the lock screen as soon as
Face ID has recognised the player. Taps before that are lost, so the tiles are plain buttons that turn dark only once
the tap has counted (toggles turn dark at once, also when the tap is lost). **Open:** does Face ID work well enough on the course (sunglasses, cap, sun)?

## Install from a Mac (Xcode, iOS 17 or newer)
1. `git clone -b claude/project-thread-7qsfiq https://github.com/davidfederhen/mycaddie-app.git ~/keddie-locktest`
2. `open ~/keddie-locktest/prototypes/lock-screen/LockTest.xcodeproj`
3. Click the blue LockTest project, then Signing & Capabilities. Pick your paid
   developer team (not "Personal Team", which allows only three apps on a phone) for **both** targets, LockTest and LockTestCard.
4. Choose the iPhone at the top and press Run. Wait for "Running LockTest on …".

## Test
1. Press the stop button in Xcode and open Lock Test from the Home Screen, so Xcode doesn't slow it down.
2. Pick the Kau Sai Chau course, tap Start test round, lock the phone, wake it by looking at it and stay on the lock screen.
3. Tap a score, putts and Save. The card moves on to the next hole. "Every tap" in the app lists what arrived.

## How it works
- `Shared/LockRound.swift`: the scoring rules, free of Apple UI. Tiles offer birdie to double bogey and 1 to 3 putts, anything
  else belongs in the app. Nothing is picked for the player. Save needs both numbers. Putts are at most score minus 1.
- `Shared/LockStore.swift`: the one place the round lives. The buttons are `LiveActivityIntent`s, which iOS runs in the
  app's process without opening the app, so no App Group is needed.
- `Shared/LockCard.swift`: the card (160 points high, the most iOS shows). `Card/`: the extension that shows it.
- `tests/check.sh`: checks the rules on any computer with Swift.
- `make-project.rb`: rebuilds the Xcode project after adding files.

iOS ends a Live Activity after 8 hours. Swiping the card away does not end the round; "Show the card again" brings it back.

## Before this goes into Keddie
- A bridge between this store and round mode's own storage in the web view, in both directions.
- A second target in the main Xcode project, so TestFlight signing needs a second Bundle ID.
