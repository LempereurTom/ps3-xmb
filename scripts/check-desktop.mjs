import { chromium } from '@playwright/test';
const out = process.argv[2];
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const cases = {
  default: '',
  art_ps3accent_blue: '?art&css=' + encodeURIComponent(':root{--ps3-accent:on;--gd-accent-lock:1;--ps3-choice:blue}'),
  off: '?art&css=' + encodeURIComponent(':root{--ps3-mode:off}'),
};
for (const [name, q] of Object.entries(cases)) {
  await page.goto('http://127.0.0.1:5173/desktop-theme/test/harness.html' + q);
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => ({ cls: document.documentElement.className, kids: [...document.body.children].map(e => e.id || e.tagName).join(','),
    wave: getComputedStyle(document.getElementById('ps3-wave') || document.body).display, accent: document.getElementById('ps3-accent')?.textContent || '' }));
  console.log(name, JSON.stringify(info));
  await page.screenshot({ path: `${out}/desk-${name}.png` });
}
// performance: count frames drawn by the wave in still mode vs live mode over 2 s
const draws = {};
let assert_top, drift;
for (const mode of ['live', 'still']) {
  await page.goto('http://127.0.0.1:5173/desktop-theme/test/harness.html' + (mode === 'still' ? '?css=' + encodeURIComponent(':root{--ps3-wave:still}') : ''));
  await page.evaluate(() => { const c = document.getElementById('ps3-wave'); window.__draws = 0; const ctx = c.getContext('2d'); const o = ctx.clearRect.bind(ctx); ctx.clearRect = (...a) => { window.__draws++; return o(...a); }; });
  await page.waitForTimeout(2000);
  draws[mode] = await page.evaluate(() => window.__draws);
  if (mode === 'live') drift = await page.evaluate(async () => {
    const a = document.getElementById('ps3-wave'), b = document.getElementById('ps3-wave-2');
    const before = [a.style.transform, b?.style.transform];
    await new Promise(r => setTimeout(r, 400));
    return { moved: a.style.transform !== before[0] && b?.style.transform !== before[1], css: getComputedStyle(a).animationName,
      wide: a.getBoundingClientRect().width / innerWidth };
  });
  if (mode === 'live') assert_top = await page.evaluate(() => { const w = document.getElementById('ps3-wave'); const steam = document.getElementById('popup_target');
    return { z: getComputedStyle(w).zIndex, steamZ: getComputedStyle(steam).zIndex, blur: getComputedStyle(document.documentElement).getPropertyValue('--gd-blur').trim() }; });
  console.log('draws in 2s', mode, draws[mode]);
}
// Light mode (no GPU, as in this test browser): still wave, art in a tiny canvas, no glass blur.
await page.goto('http://127.0.0.1:5173/desktop-theme/test/harness.html?light');
await page.waitForTimeout(600);
// a picture from the same origin, so the test can read the canvas back
await page.evaluate(() => { const a = document.getElementById('gd-art'); a.style.backgroundImage = 'url(/desktop-theme/PS3-XMB/images/ps3-header.jpg)'; a.classList.add('on'); });
await page.waitForTimeout(900);
const light = await page.evaluate(() => {
  const soft = document.getElementById('ps3-soft-art');
  const px = soft ? [...soft.getContext('2d').getImageData(32, 18, 1, 1).data] : [];
  return { soft: document.documentElement.classList.contains('ps3-soft'), drift: document.documentElement.classList.contains('ps3-drift'),
    artHidden: getComputedStyle(document.getElementById('gd-art')).visibility === 'hidden', canvasOn: soft?.classList.contains('on'),
    painted: px[3] > 0, blur: getComputedStyle(document.querySelector('.pane')).backdropFilter };
});
console.log('light mode', JSON.stringify(light));
const assert = (await import('node:assert/strict')).default;
assert.ok(light.soft && !light.drift, 'no GPU: light mode, the wave stands still');
assert.ok(light.artHidden && light.canvasOn && light.painted, 'no GPU: the game art is drawn in the small canvas');
assert.equal(light.blur, 'none', 'no GPU: the glass has no backdrop blur');
assert.deepEqual(errors, []);
assert.equal(draws.live, 0, 'the desktop wave is never redrawn while it moves');
assert.ok(drift.moved, 'both layers drift (transform set by ps3.js)');
assert.equal(drift.css, 'none', 'no CSS animation: it was composited at the screen rate');
assert.ok(Math.abs(drift.wide - 1.4) < 0.05, 'layers wider than the window');
assert.equal(draws.still, 0, 'still wave draws nothing per frame');
assert.ok(Number(assert_top.z) < Number(assert_top.steamZ), 'the wave stays behind Steam, never over the game art');
assert.equal(assert_top.blur, '14px', 'lighter glass blur while the wave moves');
console.log('errors', JSON.stringify(errors), 'drift', JSON.stringify(drift));
await browser.close();
console.log('PASS');
