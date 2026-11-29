// Puts the Steam main window on the library home (debug port 8080); prints whether the
// Glass Dusk home (.gd-continue) is there.
const targets = await (await fetch('http://127.0.0.1:8080/json')).json();
const ws = new WebSocket(targets.find(t => /^Steam$/.test(t.title)).webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { returnByValue: true, awaitPromise: true, expression: `(async () => {
  SteamClient.Window.ShowWindow(); SteamClient.Window.BringToFront();
  const home = [...document.querySelectorAll('div,a,button')].find(e => e.children.length <= 1 && /^(Accueil|Home)$/.test(e.textContent.trim()) && e.getBoundingClientRect().width > 0);
  home?.click();
  if (!document.querySelector('.gd-continue')) try { (window.opener || window).SteamClient.URL.ExecuteSteamURL('steam://nav/games'); } catch {}
  for (let i = 0; i < 50 && !document.querySelector('.gd-continue'); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 800));
  return !!document.querySelector('.gd-continue');
})()` } }));
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id === 1) { console.log('home', m.result?.result?.value); process.exit(0); } });
setTimeout(() => process.exit(2), 15000);
