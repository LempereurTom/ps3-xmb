// Filmstrip of the Continue card click: screenshots every ~60 ms after a real click, and when the
// game page's header area (top of the page, left of the game list) stops being dark.
// node scripts/card-film.mjs [label] [setup-js] [out-dir]
const [label = 'theme', setup = '', outDir = ''] = process.argv.slice(2);
const { execFileSync } = await import('node:child_process');
const fs = await import('node:fs');
const targets = await (await fetch('http://127.0.0.1:8080/json')).json();
const ws = new WebSocket(targets.find(t => /^Steam$/.test(t.title)).webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async js => (await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true })).result?.result?.value;
execFileSync('node', [new URL('./library-home.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')]);
await ev(`(async()=>{${setup};await new Promise(r=>setTimeout(r,2500))})()`);
const [x, y] = await ev(`(()=>{const r=document.querySelector('.gd-continue').getBoundingClientRect();return [Math.round(r.left+r.width*.7),Math.round(r.top+r.height/2)]})()`);
// header area: where the game page's hero picture is drawn
const area = { x: 40, y: 110, width: 600, height: 300, scale: 1 };
const shots = [];
const t0 = Date.now();
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
while (Date.now() - t0 < 3000) {
  const r = await send('Page.captureScreenshot', { format: 'png', clip: area });
  shots.push([Date.now() - t0, r.result.data]);
}
const results = [];
for (const [t, data] of shots) {
  const buf = Buffer.from(data, 'base64');
  results.push([t, buf.length]);
  if (outDir) fs.writeFileSync(`${outDir}/f${String(t).padStart(4, '0')}.png`, buf);
}
// PNG size tracks detail: a dark empty header compresses small, the picture compresses big.
const final = results.at(-1)[1];
const firstFull = results.find(([, n]) => n > final * 0.8);
console.log(label.padEnd(24), `frames ${results.length} · header picture within 80 % of final detail at ${firstFull?.[0]} ms`, '·', results.filter((_, i) => i % 3 === 0).map(([t, n]) => `${t}:${Math.round(n / 1000)}k`).join(' '));
process.exit(0);
