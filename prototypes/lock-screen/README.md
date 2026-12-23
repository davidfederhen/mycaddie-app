# Lock screen scoring: test app

A small separate iPhone app that puts a scoring card on the lock screen (a Live Activity): hole, par, score, putts and
Save. It is a prototype on its own branch. It does not contain Keddie, shares nothing with it, and has its own Bundle ID
(`app.keddie.locktest`), so installing or deleting it never touches the Keddie apps or their rounds.

**The question it answers:** do the buttons work while the phone is still locked? Apple's guide says they are inactive
until the phone is unlocked. Developers report both outcomes. The app notes for every tap whether the phone was locked.

## Install from a Mac (Xcode, iOS 17 or newer)
1. `git clone -b claude/project-thread-7qsfiq https://github.com/davidfederhen/mycaddie-app.git ~/keddie-locktest`
2. `open ~/keddie-locktest/prototypes/lock-screen/LockTest.xcodeproj`
3. Click the blue LockTest project, then Signing & Capabilities. Pick your paid
   developer team (not "Personal Team", which allows only three apps on a phone) for **both** targets, LockTest and LockTestCard.
4. Choose the iPhone at the top and press Run. Wait for "Running LockTest on …".

## Test
1. Tap Start test round, lock the phone and wait 15 seconds (iOS only reports "locked" about 10 seconds after locking).
2. Wake the screen with Face ID blocked (thumb over the camera at the top), so the padlock stays closed. Tap plus, then Save.
3. Do the same with Face ID working normally: look at the phone, stay on the lock screen, tap plus and Save.
4. Open Lock Test and read "Does it work while locked?" and the list of taps.

## How it works
- `Shared/LockRound.swift`: the scoring rules, free of Apple UI. Score starts at par and putts at 2, as suggestions. Only
  Save stores a hole. Putts are at most score minus 1. Double taps on Save and taps on an outdated card are ignored.
- `Shared/LockStore.swift`: the one place the round lives. The buttons are `LiveActivityIntent`s, which iOS runs in the
  app's process without opening the app, so no App Group is needed.
- `Shared/LockCard.swift`: the card (160 points high, the most iOS shows). `Card/`: the extension that shows it.
- `tests/check.sh`: checks the rules on any computer with Swift.
- `make-project.rb`: rebuilds the Xcode project after adding files.

iOS ends a Live Activity after 8 hours. Swiping the card away does not end the round; "Show the card again" brings it back.

## Before this goes into Keddie
- A bridge between this store and round mode's own storage in the web view, in both directions.
- A second target in the main Xcode project, so TestFlight signing needs a second Bundle ID.
