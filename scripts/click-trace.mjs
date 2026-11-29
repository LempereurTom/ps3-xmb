// Trace one click on a game in the Steam main window: what runs between the click and the frame.
// node scripts/click-trace.mjs [entry-index=3] [setup-js]
const [index = '3', setup = ''] = process.argv.slice(2);
const targets = await (await fetch('http://127.0.0.1:8080/json')).json();
const ws = new WebSocket(targets.find(t => /^Steam$/.test(t.title)).webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data);
  if (m.method === 'Tracing.dataCollected') events.push(...m.params.value);
  if (m.method === 'Tracing.tracingComplete') pending.get('done')?.();
  pending.get(m.id)?.(m); pending.delete(m.id); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async js => (await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true })).result?.result?.value;
await ev(`(async()=>{SteamClient.Window.ShowWindow();SteamClient.Window.BringToFront();${setup};await new Promise(r=>setTimeout(r,700))})()`);
const [x, y] = await ev(`(()=>{const r=document.querySelectorAll('.GameListEntryContainer')[${index}].getBoundingClientRect();return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]})()`);
await send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,blink,cc,gpu,viz,disabled-by-default-devtools.timeline.frame', transferMode: 'ReportEvents' });
await new Promise(r => setTimeout(r, 300));
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
await new Promise(r => setTimeout(r, 1200));
const done = new Promise(r => pending.set('done', r)); await send('Tracing.end'); await done;
const click = events.find(e => e.name === 'EventDispatch' && e.args?.data?.type === 'mousedown');
const t0 = click?.ts ?? Math.min(...events.filter(e => e.ts).map(e => e.ts));
const names = {}; for (const e of events) if (e.tid) (names[e.pid + ':' + e.tid] ??= []).push(e);
const threadName = {}; for (const e of events) if (e.name === 'thread_name') threadName[e.pid + ':' + e.tid] = e.args.name;
const after = e => e.ts >= t0 && e.ts < t0 + 1000e3 && e.ph === 'X' && e.dur;
for (const [key, list] of Object.entries(names)) {
  const sum = {}; let total = 0;
  for (const e of list) if (after(e)) { sum[e.name] = (sum[e.name] ?? 0) + e.dur / 1000; total += e.dur / 1000; }
  if (total < 30) continue;
  console.log(`${(threadName[key] ?? key).padEnd(28)} ${Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' · ')}`);
}
const longest = events.filter(after).sort((a, b) => b.dur - a.dur).slice(0, 14);
console.log('longest after the click:');
for (const e of longest) console.log(`  +${((e.ts - t0) / 1000).toFixed(0).padStart(4)} ms  ${(e.dur / 1000).toFixed(1).padStart(6)} ms  ${threadName[e.pid + ':' + e.tid] ?? ''}  ${e.name} ${JSON.stringify(e.args?.data ?? e.args ?? {}).slice(0, 110)}`);
process.exit(0);
