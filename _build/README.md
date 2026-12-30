# myCaddie phone app build

The phone app is GENERATED from the design canvas. The canvas stays the single source of truth: never edit the
generated app by hand. Change the canvas, rebuild, publish.

## Files
- `build.py`: canvas `project/*.dc.html` + canvas assets -> finished app folder (index.html, screens.js, ...).
  All app-only adjustments are rules in this script (see its docstring), so they survive every rebuild.
- `src/dcapp.js`: the app runtime. Renders the canvas screen format ({{holes}}, sc-if, sc-for, DCLogic classes)
  with React 18, plus the screen stack (push / back / tab switch / swipe-back showing the real previous screen).
- `src/index.html`, `manifest.webmanifest`, `sw.js` (offline, network-first), icons, React UMD builds.
- `icon.svg` + `icons.js`: app icon source and renderer (headless Chrome via Playwright).

## Rebuild (what Claude does on "update the app")
1. Download the canvas files unchanged into a FRESH, empty folder (boards get removed/merged, e.g. Club went into Course on 2026-12-12; a stale copy would still be built) (artifact b5e353c1-3398-464d-8603-ccd8f2ebe7ee, read_file with paths
   project/*.dc.html + project/canvas.json) into `<canvas>/project/`.
2. Put canvas assets in `<canvas>/assets/<asset id>.<ext>` (course data = /mnt/project-files/data/app/courses-de-hk-th.app-v1.json,
   asset id 8cf9650b2c52e112aaa6427f9cb4a14f; check list_assets for new ones).
3. `python3 build.py <canvas>/project <canvas>/assets <out>`; read its warnings (renamed keyframes, sizes left, missing assets).
4. Test with Playwright at 393x852 (iPhone 15) and 430x932 (Pro Max); then publish <out> to the GitHub Pages repo.

## Private hole maps per course (2026-12-26)
Licensed maps (Stracka) in data/private/hole-maps/ never go into the build or the repo. `pack-hole-maps.py` packs them into
data/private/hole-maps-for-cloudflare.json, which David pastes into Cloudflare KV (namespace MAPS, key `holes`). The scan server serves it at
GET /holes, dcapp.js (end of the file) keeps each course on the phone. The 5-tap readout shows `holes=ok(4)`. build.py's leak check reads the folder.

## Runtime rules worth knowing
- Screens in `TABS` switch instantly; others slide in from the right; going back slides out.
- `SHEETS` (Club, Course) are pages of Play's course sheet: they switch in place and the screen below shows dimmed.
- Each screen's code gets its own `document`/`window`: lookups stay inside that screen, global listeners only fire
  while it's on top. Coming back to a screen rebuilds it from localStorage (keeps scroll position).
- The canvas' simulated status bar is hidden; the stage starts 50px above the safe area so headers sit under the clock.
- Canvas bug patched in build: finger swipe-back cancelled itself (synthetic pointercancel); fix it on the canvas too.

## After a merge to main
Two builds start by themselves: GitHub Pages (web app, about 30 s) and Xcode Cloud (TestFlight, status "App | Default" on the commit, starts within a minute).
A commit or merge message with the skip marker (ci skip in square brackets) stops Apple's build. If the status doesn't appear within 5 minutes, Xcode Cloud missed the push:
the next real commit on main starts it, or App Store Connect > Xcode Cloud > Start Build.
