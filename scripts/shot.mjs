// node scripts/shot.mjs <title-regex> <out.png> [js to run first]  → screenshot of a Steam window
const [match, out, ...js] = process.argv.slice(2);
const fs = await import('node:fs');
const targets = await (await fetch('http://127.0.0.1:8080/json')).json();
const target = targets.find(t => new RegExp(match, 'i').test(t.title));
if (!target) { console.log('NO TARGET', match); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
if (js.length) console.log(JSON.stringify((await send('Runtime.evaluate', { expression: js.join(' '), returnByValue: true, awaitPromise: true })).result?.result?.value));
const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('saved', out); process.exit(0);
