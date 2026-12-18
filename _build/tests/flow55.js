// flow55: real scorecard reading in Add a Past Round via the scan adapter (dcapp.js) + scan server. PASS/FAIL.
// Needs: app on :8765, scan worker on :8787 (wrangler dev, APP_PASSPHRASE=pw, ALLOWED_ORIGINS incl. http://localhost:8765) with a fake Anthropic API.
const { chromium } = require('playwright');
const CARD = process.env.CARD || '/mnt/project-files/references/sample-scorecard-pankow-2026-06-05.jpg';
(async () => {
  const b = await chromium.launch(); let fails = 0;
  const run = async (name, setup, expect) => {
    const p = await b.newPage({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });
    await p.goto('http://localhost:8765/#Stats');
    await p.evaluate((s) => { sessionStorage.setItem('mycaddie.statsTab', 'activities'); if (s) localStorage.setItem('keddie.scan', JSON.stringify(s)); else localStorage.removeItem('keddie.scan'); }, setup);
    await p.reload(); await p.waitForTimeout(1500);
    await p.click('[aria-label="Add a past round"]'); await p.waitForTimeout(900);
    await p.locator('[data-screen=Stats] input[type=file][aria-label^="Scan scorecard"]').setInputFiles(CARD);
    await p.waitForTimeout(5000);
    const txt = await p.evaluate(() => document.querySelector('[data-screen=Stats] [data-add-screen]') ? [...document.querySelectorAll('[data-screen=Stats] [data-add-screen]')].map((e) => e.innerText).join(' | ') : document.body.innerText);
    const ok = expect(txt); if (!ok) fails++;
    console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n' + txt.slice(0, 1500)));
    await p.close();
  };
  await run('real read fills course from the server', { url: 'http://localhost:8787', pass: 'pw' }, (t) => /Pankow/.test(t) && !/Prototype/.test(t));
  await run('wrong passphrase shows the permission message', { url: 'http://localhost:8787', pass: 'nope' }, (t) => /permission/i.test(t));
  await run('not set up keeps the simulated read', null, (t) => /Prototype/.test(t));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
