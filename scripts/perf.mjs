// Measures how heavy the theme is in a live Steam window (debug port 8080).
// node scripts/perf.mjs [title-regex=^Steam$] [seconds=4]
// Reports, for the idle window: main-thread busy time (style, layout, script, paint), frames
// drawn, and the cost of one full style recalculation — with every stylesheet, then with each
// group of the theme's sheets switched off, to see which one costs what.
const [match = '^Steam$', seconds = '4'] = process.argv.slice(2);
const targets = await (await fetch('http://127.0.0.1:8080/json')).json();
const target = targets.find(t => new RegExp(match, 'i').test(t.title));
if (!target) { console.log('NO TARGET', match); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async js => (await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true })).result?.result?.value;

await send('Performance.enable');
const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map(m => [m.name, m.value]));
const a = await metrics();
// A hidden window draws no frames: the timer ends the count whatever happens.
const frames = await evaluate(`new Promise(r => { let n = 0, on = true; const f = () => { n++; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(() => { on = false; r(n); }, ${seconds * 1000}); })`);
console.log('window', await evaluate(`document.visibilityState + ' · focus ' + document.hasFocus() + ' · ' + innerWidth + 'x' + innerHeight`));
const b = await metrics();
const ms = k => ((b[k] - a[k]) * 1000 / seconds).toFixed(1);
console.log(`idle, per second: style ${ms('RecalcStyleDuration')} ms · layout ${ms('LayoutDuration')} ms · script ${ms('ScriptDuration')} ms · tasks ${ms('TaskDuration')} ms · ${(frames / seconds).toFixed(0)} frames`);

console.log(await evaluate(`(() => {
  const sheets = [...document.styleSheets];
  const rules = s => { try { return s.cssRules.length; } catch { return 0; } };
  const name = s => (s.href || s.ownerNode?.id || s.ownerNode?.getAttribute?.('data-millennium') || 'inline').replace(/^.*\\/themes\\//, '');
  const total = sheets.reduce((n, s) => n + rules(s), 0);
  const els = document.getElementsByTagName('*').length;
  const big = sheets.map(s => [name(s), rules(s)]).sort((x, y) => y[1] - x[1]).slice(0, 12).map(x => x.join(' ')).join('\\n  ');
  return 'elements ' + els + ' · sheets ' + sheets.length + ' · rules ' + total + '\\n  ' + big;
})()`));

// One full style recalculation (what every class change on <html> costs), median of 8 (even: the probe class ends off).
const restyle = `(() => { const t = []; for (let i = 0; i < 8; i++) { const s = performance.now(); document.documentElement.classList.toggle('ps3-perf-probe'); document.body.offsetWidth; t.push(performance.now() - s); } t.sort((x, y) => x - y); return t[4]; })()`;
const groups = await evaluate(`(() => {
  const g = {};
  for (const s of document.styleSheets) {
    const n = (s.href || '').match(/themes\\/[^/]+\\/(css\\/store|css\\/[^/]+|ps3\\/[^/]+|[^/]+)/)?.[1];
    if (n) (g[n] ??= 0), g[n]++;
  }
  return Object.keys(g);
})()`);
const base = await evaluate(restyle);
console.log(`full restyle: ${base.toFixed(1)} ms with everything`);
const out = [];
for (const group of [...groups, '__all_theme__']) {
  const cost = await evaluate(`(() => {
    const off = [...document.styleSheets].filter(s => ${group === '__all_theme__' ? "/themes\\//.test(s.href || '')" : `(s.href || '').includes('/${group}')`});
    off.forEach(s => s.disabled = true);
    const t = ${restyle};
    off.forEach(s => s.disabled = false);
    return t;
  })()`);
  out.push([group, base - cost]);
}
out.sort((x, y) => y[1] - x[1]);
for (const [g, saved] of out) console.log(`  without ${g.padEnd(28)} saves ${saved.toFixed(1)} ms`);
ws.close(); process.exit(0);
