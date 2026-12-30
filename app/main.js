const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, nativeImage, powerMonitor } = require('electron');
const path = require('path'), fs = require('fs');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId('com.todayapp.reminder');

const ICON = path.join(__dirname, 'icon.png');
const FILE = () => path.join(app.getPath('userData'), 'today.json');
let S = { tasks: [], interval: 60, slots: ['14:00', '19:00', '00:30'], fired: {}, lastNudge: 0, lastAsk: 0, askEvery: 15, dayStart: '06:00', nightStart: '23:00', autoStart: true, server: '', key: '', rev: 0 };
try { S = Object.assign(S, JSON.parse(fs.readFileSync(FILE(), 'utf8'))); } catch (e) {}
const save = () => { try { fs.writeFileSync(FILE(), JSON.stringify(S)); } catch (e) {} };
const synced = () => !!(S.server && S.key);
async function remote(p, body) {
  const r = await fetch(S.server.replace(/\/+$/, '') + '/api/' + p, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + S.key, 'content-type': 'application/json' },
    body: body ? JSON.stringify(Object.assign({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone }, body)) : undefined
  });
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
}
function applyRemote(r) {
  const old = JSON.stringify(S.slots);
  S.tasks = r.tasks; S.interval = r.set.interval; S.slots = r.set.slots; S.askEvery = r.set.askEvery;
  S.dayStart = r.set.dayStart; S.nightStart = r.set.nightStart; S.rev = r.rev;
  if (old !== JSON.stringify(S.slots)) markPassed();
}
async function pull() {
  if (!synced()) return;
  try { const r = await remote('state'); if (r.rev !== S.rev) { applyRemote(r); changed(); } } catch (e) {}
}
const uid = () => Math.random().toString(36).slice(2, 9);
const dnum = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
const tdn = t => t.dn || dnum(new Date(t.added));
const mins = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const at = (s, now) => { const [h, m] = s.split(':').map(Number); const a = new Date(now); a.setHours(h, m, 0, 0); return a; };
const pending = () => { const n = dnum(new Date()); return S.tasks.filter(t => !t.done && tdn(t) <= n); };
const defaultDay = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes() >= mins(S.nightStart) ? 'tomorrow' : 'today'; };

// Which kind of work is missing right now? 'today', 'tomorrow' or null.
function needWork(now) {
  const m = now.getHours() * 60 + now.getMinutes(), n = dnum(now), t = new Date(now);
  t.setDate(t.getDate() + 1);
  const has = d => S.tasks.some(x => tdn(x) === d);
  if (m < 120) return (pending().length || has(n)) ? null : 'today';
  if (m < mins(S.dayStart)) return null;
  if (m >= mins(S.nightStart)) return has(dnum(t)) ? null : 'tomorrow';
  return (pending().length || has(n)) ? null : 'today';
}
function markPassed() {
  const now = new Date(), tk = dnum(now); S.fired = {};
  S.slots.forEach(s => { if (s && now >= at(s, now)) S.fired[tk + '@' + s] = 1; });
}

let card, full, tray, quitting = false, info = { mode: 'open', slot: null };
function snap() {
  const n = dnum(new Date()), v = t => ({ id: t.id, name: t.name, carried: tdn(t) < n });
  return {
    pending: S.tasks.filter(t => !t.done && tdn(t) <= n).map(v),
    later: S.tasks.filter(t => !t.done && tdn(t) > n).map(v),
    done: S.tasks.filter(t => t.done).map(v),
    set: { interval: S.interval, slots: S.slots, dayStart: S.dayStart, nightStart: S.nightStart, askEvery: S.askEvery, autoStart: S.autoStart },
    card: info, def: defaultDay(), sync: { on: synced(), server: S.server }
  };
}
function broadcast() { const s = snap(); BrowserWindow.getAllWindows().forEach(w => { if (!w.isDestroyed()) w.webContents.send('state', s); }); }
function changed() { if (info.mode === 'ask' && !needWork(new Date())) info.mode = 'open'; save(); broadcast(); }
function applyAutoStart() {
  const o = { openAtLogin: S.autoStart };
  if (!app.isPackaged) { o.path = process.execPath; o.args = [app.getAppPath()]; }
  app.setLoginItemSettings(o);
}

function pos() { const wa = screen.getPrimaryDisplay().workArea, w = card.getSize()[0]; card.setPosition(wa.x + wa.width - w - 4, wa.y + 4); }
function mkCard() {
  card = new BrowserWindow({ width: 400, height: 260, frame: false, transparent: true, hasShadow: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  card.setAlwaysOnTop(true, 'screen-saver');
  card.loadFile('ui.html', { query: { mode: 'card' } });
  card.on('close', e => { if (!quitting) { e.preventDefault(); card.hide(); } });
}
function showCard(mode, slot) {
  info = { mode, slot: slot || null }; broadcast(); pos();
  card.showInactive(); card.moveTop(); shell.beep();
}
function openFull() {
  if (full && !full.isDestroyed()) { full.show(); full.focus(); return; }
  full = new BrowserWindow({ width: 540, height: 780, autoHideMenuBar: true, title: 'Today', icon: ICON, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  full.loadFile('ui.html', { query: { mode: 'full' } });
}
function mkTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('Today');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show card', click: () => showCard('open') },
    { label: 'Open full list and settings', click: openFull },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', () => showCard('open'));
}

function tick() {
  const now = new Date(), tk = dnum(now);
  for (const s of S.slots) {
    if (!s) continue;
    const k = tk + '@' + s;
    if (now >= at(s, now) && !S.fired[k]) { S.fired[k] = 1; save(); showCard('checkin', s); return; }
  }
  const need = needWork(now);
  if (need && now - S.lastAsk >= S.askEvery * 60000) { S.lastAsk = +now; save(); showCard('ask', need); return; }
  if (pending().length && now - S.lastNudge >= S.interval * 60000) { S.lastNudge = +now; save(); showCard('nudge'); }
}

ipcMain.handle('state', () => snap());
ipcMain.handle('add', async (e, name, tomorrow) => {
  name = String(name || '').trim().slice(0, 120); if (!name) return;
  if (!pending().length) S.lastNudge = Date.now();
  if (synced()) { try { applyRemote(await remote('add', { name, tomorrow: !!tomorrow })); } catch (err) { return; } }
  else { const d = new Date(); if (tomorrow) d.setDate(d.getDate() + 1); S.tasks.push({ id: uid(), name: name, done: false, added: Date.now(), dn: dnum(d) }); }
  changed();
});
ipcMain.handle('toggle', async (e, id) => {
  if (synced()) { try { applyRemote(await remote('toggle', { id })); } catch (err) { return; } }
  else { const t = S.tasks.find(x => x.id === id); if (t) t.done = !t.done; }
  changed();
});
ipcMain.handle('del', async (e, id) => {
  if (synced()) { try { applyRemote(await remote('del', { id })); } catch (err) { return; } }
  else S.tasks = S.tasks.filter(x => x.id !== id);
  changed();
});
ipcMain.handle('set', async (e, o) => {
  if (o.autoStart != null) { S.autoStart = !!o.autoStart; applyAutoStart(); }
  if (synced()) {
    const b = {}; ['interval', 'askEvery', 'dayStart', 'nightStart', 'slots'].forEach(k => { if (o[k] != null) b[k] = o[k]; });
    if (Object.keys(b).length) { try { applyRemote(await remote('set', b)); } catch (err) {} }
  } else {
    if (o.interval) S.interval = +o.interval; if (o.askEvery) S.askEvery = +o.askEvery;
    if (o.dayStart) S.dayStart = o.dayStart; if (o.nightStart) S.nightStart = o.nightStart;
    if (Array.isArray(o.slots)) S.slots = o.slots.slice(0, 3);
  }
  markPassed(); changed();
});
ipcMain.handle('connect', async (e, url, key) => {
  url = String(url || '').trim().replace(/\/+$/, ''); key = String(key || '').trim();
  if (!/^https:\/\//.test(url) || !key) return { ok: false, error: 'Enter the address (starting with https://) and the access key.' };
  const prev = { server: S.server, key: S.key, was: synced() }, local = S.tasks.filter(t => !t.done), n = dnum(new Date());
  S.server = url; S.key = key;
  try {
    let r = await remote('state');
    if (!prev.was) { for (const t of local) await remote('add', { name: t.name, tomorrow: tdn(t) > n }); if (local.length) r = await remote('state'); }
    applyRemote(r); changed(); return { ok: true };
  } catch (err) {
    S.server = prev.server; S.key = prev.key;
    return { ok: false, error: /401/.test(String(err)) ? 'The access key was not accepted.' : 'Could not reach the server.' };
  }
});
ipcMain.on('hide', () => card.hide());
ipcMain.on('full', () => openFull());
ipcMain.on('test', () => { S.lastNudge = Date.now(); showCard('nudge'); });
ipcMain.on('resize', (e, h) => { if (card && !card.isDestroyed()) { card.setSize(400, Math.max(120, Math.min(900, Math.round(h)))); pos(); } });

app.whenReady().then(() => {
  S.tasks = S.tasks.filter(t => !t.done || tdn(t) === dnum(new Date()));
  markPassed(); S.lastNudge = S.lastAsk = Date.now(); save(); applyAutoStart();
  mkTray(); mkCard();
  card.webContents.once('did-finish-load', () => showCard('open'));
  setInterval(tick, 20000); setInterval(pull, 15000); pull();
  powerMonitor.on('resume', () => setTimeout(() => { pull(); tick(); }, 3000));
});
app.on('second-instance', () => showCard('open'));
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; });
