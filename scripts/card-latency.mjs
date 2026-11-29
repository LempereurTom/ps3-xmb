// Click latency of the library home's Continue card (debug port 8080): back to the home, a real
// mouse click on the card, Event Timing until the next frame, and the time until the game page's
// own header picture is decoded and on screen.
// node scripts/card-latency.mjs [label] [setup-js] [reps=3]
const [label = 'theme', setup = '', reps = '3'] = process.argv.slice(2);
const { execFileSync } = await import('node:child_process');
const targets = await (await fetch('http://127.0.0.1:8080/json')).json();
const ws = new WebSocket(targets.find(t => /^Steam$/.test(t.title)).webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async js => (await send('Runtime.evaluate', { expression: js, returnByValue: true, awaitPromise: true })).result?.result?.value;
const out = [];
for (let i = 0; i < Number(reps); i++) {
  execFileSync('node', [new URL('./library-home.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')]);
  await ev(`(async()=>{${setup};await new Promise(r=>setTimeout(r,1500))})()`);
  await ev(`window.__lat=[];window.__latObs?.disconnect();window.__latObs=new PerformanceObserver(l=>{for(const e of l.getEntries())__lat.push(e.duration)});__latObs.observe({type:'event',durationThreshold:16});1`);
  const [x, y] = await ev(`(()=>{const r=document.querySelector('.gd-continue').getBoundingClientRect();return [Math.round(r.left+r.width*.7),Math.round(r.top+r.height/2)]})()`);
  const t0 = await ev('performance.now()');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  // the header picture of the game page: decoded and painted
  const shown = await ev(`(async()=>{const t0=${t0};while(performance.now()-t0<6000){const img=[...document.querySelectorAll('img')].find(i=>/hero/i.test(i.currentSrc)&&i.getBoundingClientRect().width>600&&!i.closest('.gd-continue'));if(img&&img.complete&&img.naturalWidth){await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return Math.round(performance.now()-t0)}await new Promise(r=>requestAnimationFrame(r))}return 'timeout'})()`);
  const inp = await ev('Math.round(Math.max(0,...__lat))');
  out.push(`click→frame ${inp || '<16'} ms, header shown ${shown} ms`);
}
console.log(label.padEnd(26), out.join(' | '));
process.exit(0);
