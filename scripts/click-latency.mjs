// Click latency in the live Steam main window (debug port 8080): real mouse clicks through the
// DevTools protocol, timed by the browser's Event Timing API — input → handlers → next frame on
// screen, the "Interaction to Next Paint" Chrome reports.
// node scripts/click-latency.mjs [label] [setup-js]
//   setup-js runs in the window first (e.g. switch the theme's stylesheets off to compare).
const [label = 'theme', setup = ''] = process.argv.slice(2);
const targets = await (await fetch('http://127.0.0.1:8080/json')).json();
const target = targets.find(t => /^Steam$/.test(t.title));
if (!target) { console.log('NO TARGET'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async js => (await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true })).result?.result?.value;
const wait = ms => new Promise(r => setTimeout(r, ms));

await ev(`(async () => { SteamClient.Window.ShowWindow(); SteamClient.Window.BringToFront(); ${setup}; await new Promise(r => setTimeout(r, 600)); })()`);
await ev(`window.__lat = []; window.__latObs?.disconnect(); window.__latObs = new PerformanceObserver(l => { for (const e of l.getEntries()) if (/pointerdown|pointerup|click|mousedown/.test(e.name)) __lat.push({ n: e.name, d: e.duration, delay: e.processingStart - e.startTime, run: e.processingEnd - e.processingStart, id: e.interactionId }); }); __latObs.observe({ type: 'event', durationThreshold: 16, buffered: false }); 1`);

// The game list: click five games in turn (each click selects one and opens its page).
const points = await ev(`[...document.querySelectorAll('.GameListEntryContainer')].slice(1, ${1 + Number(process.env.CLICKS || 8)}).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })`);
const results = [];
for (const [x, y] of points ?? []) {
  await ev('window.__lat = []; 1');
  const t0 = Date.now();
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await wait(900);
  // Event Timing only reports events over 16 ms; none means the frame came within 16 ms.
  const lat = await ev('__lat');
  const worst = lat.reduce((m, e) => Math.max(m, e.d), 0);
  results.push({ worst, lat });
  void t0;
}
const worsts = results.map(r => r.worst);
const fmt = r => r.lat.length ? r.lat.map(e => `${e.n} ${Math.round(e.d)} (wait ${Math.round(e.delay)}, run ${Math.round(e.run)})`).join(', ') : '< 16';
console.log(`${label.padEnd(14)} clicks ${worsts.length} · worst per click (ms): ${worsts.map(w => w ? Math.round(w) : '<16').join(' ')}`);
for (const r of results) console.log('   ', fmt(r));
ws.close(); process.exit(0);
