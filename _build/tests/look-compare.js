// node look-compare.js <port> <outdir>: screenshots ~60 app states (needs sample rounds); run on two builds and diff the PNGs. Made for rebrand Phase 0 (2026-12-15).
const { chromium } = require('playwright');
const fs = require('fs');
const port = process.argv[2], out = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const base = 'http://localhost:' + port + '/';
const SCREENS = ['Main', 'Stats', 'Play', 'Caddie', 'Profile', 'EditBag', 'Settings', 'Legal', 'HcpHistory', 'RoundRecord', 'Course', 'SignIn', 'CreateAccount'];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '#Settings'); await p.waitForTimeout(900);
  await p.locator('[data-screen=Settings]').getByText('Load sample rounds').first().click().catch(e => errs.push('sample ' + e.message.split('\n')[0]));
  await p.waitForTimeout(500);
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('mycaddie.data') || '{}'); d.homeCourse = 'de-berlin-pankow-golf-resort/sepp-maier'; localStorage.setItem('mycaddie.data', JSON.stringify(d)); localStorage.setItem('mycaddie.protoAt', '1'); });
  let n = 0;
  const snap = async (tag) => {
    // scroll through the visible screen's scroll containers
    const tops = [0, 700, 1400, 2100, 2800];
    for (const t of tops) {
      const ok = await p.evaluate((t) => {
        const els = [...document.querySelectorAll('[data-ch-scroll], [data-sheet] *')].filter(e => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible' && e.getBoundingClientRect().width > 300);
        const e = els[els.length - 1]; if (!e) return t === 0;
        if (t > 0 && t > e.scrollHeight - e.clientHeight + 700) return false;
        e.scrollTop = t; return true;
      }, t);
      if (!ok) break;
      await p.waitForTimeout(350);
      await p.screenshot({ path: `${out}/${String(++n).padStart(3, '0')}-${tag}-${t}.png` });
    }
    await p.evaluate(() => document.querySelectorAll('[data-ch-scroll]').forEach(e => e.scrollTop = 0));
  };
  for (const s of SCREENS) {
    await p.goto(base + '#' + s); await p.reload(); await p.waitForTimeout(1300);
    await snap(s);
    const tabs = await p.locator(`[data-screen=${s}] [role=tab]`).count();
    for (let i = 1; i < Math.min(tabs, 5); i++) {
      await p.locator(`[data-screen=${s}] [role=tab]`).nth(i).click().catch(() => {});
      await p.waitForTimeout(700);
      await snap(s + '-tab' + i);
    }
  }
  // hole sheet
  await p.goto(base + '#RoundRecord'); await p.reload(); await p.waitForTimeout(1300);
  const hole = p.locator('[data-screen=RoundRecord] [aria-label^="Hole 1"]').first();
  if (await hole.count()) {
    await hole.click().catch(e => errs.push('hole ' + e.message.split('\n')[0])); await p.waitForTimeout(900);
    await snap('HoleSheet');
    const tr = p.locator('[data-screen=RoundRecord] [aria-label="Shot tracking"]').first();
    if (await tr.count()) { await tr.click().catch(() => {}); await p.waitForTimeout(700); await snap('HoleSheetShots'); }
  } else errs.push('no hole cell');

  const flows = [
    ['RoundRecord', ['[aria-label^="Hole 1"]', 'text=Track your shots'], 'Track'],
    ['RoundRecord', ['[aria-label^="Hole 1"]', '[aria-label="Bunkers"]', '[aria-label="Penalties"]', 'text=Fairway'], 'Marks'],
    ['RoundRecord', ['text=Full scorecard'], 'Full'],
    ['RoundRecord', ['[aria-label="Round summary"]'], 'Summary'],
    ['Play', ['text=Shoot new record'], 'Start'],
    ['Stats', ['[role=tab] >> nth=2', '[aria-label*="Add"]'], 'AddPast'],
    ['Course', ['text=Club Info'], 'Club'],
    ['Course', ['text=Add note'], 'Note'],
    ['Course', ['text=Show scorecard'], 'Scorecard'],
    ['Profile', ['[role=tab] >> nth=1', 'text=Edit'], 'Edit'],
    ['EditBag', ['text=Edit clubs'], 'Clubs'],
    ['Main', ['[aria-label="Open course map full screen"]'], 'Map'],
    ['Settings', ['text=Delete account'], 'Delete'],
  ];
  for (const [s, steps, tag] of flows) {
    await p.goto(base + '#' + s); await p.reload(); await p.waitForTimeout(1300);
    for (const st of steps) {
      const sel = st.startsWith('text=') || st.startsWith('[role') ? st : st;
      await p.locator(`[data-screen=${s}] ` + (st.startsWith('text=') ? '>> ' + st : st)).first().click({ timeout: 2500 }).catch(e => errs.push(tag + ' click ' + st));
      await p.waitForTimeout(800);
    }
    await snap(s + '-' + tag);
  }
  fs.writeFileSync(out + '/errors.txt', errs.join('\n'));
  console.log(n, 'shots;', errs.length, 'errors');
  await b.close();
})();
