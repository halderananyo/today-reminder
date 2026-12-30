import { buildPushPayload } from '@block65/webcrypto-web-push';

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const DEF = () => ({ rev: 1, tz: 'UTC', tasks: [], subs: [],
  set: { interval: 60, slots: ['14:00', '19:00', '00:30'], askEvery: 15, dayStart: '06:00', nightStart: '23:00' },
  push: { lastNudge: 0, lastAsk: 0, fired: {} } });
const load = async env => Object.assign(DEF(), (await env.KV.get('state', 'json')) || {});
const save = (env, S) => env.KV.put('state', JSON.stringify(S));
const mins = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
function loc(date, tz) {
  const p = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(date).forEach(x => { p[x.type] = x.value; });
  return { dn: +p.year * 10000 + +p.month * 100 + +p.day, m: +p.hour * 60 + +p.minute };
}
const uid = () => Math.random().toString(36).slice(2, 9);

function needWork(S, L, tm) {
  const st = S.set, has = d => S.tasks.some(t => t.dn === d), pend = S.tasks.some(t => !t.done && t.dn <= L.dn);
  if (L.m < 120) return (pend || has(L.dn)) ? null : 'today';
  if (L.m < mins(st.dayStart)) return null;
  if (L.m >= mins(st.nightStart)) return has(tm) ? null : 'tomorrow';
  return (pend || has(L.dn)) ? null : 'today';
}

async function sendAll(env, S, msg) {
  const vapid = { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE };
  const dead = [];
  await Promise.all(S.subs.map(async sub => {
    try {
      const init = await buildPushPayload({ data: JSON.stringify(msg), options: { ttl: 3600, urgency: 'high' } }, sub, vapid);
      const r = await fetch(sub.endpoint, init);
      if (r.status === 404 || r.status === 410) dead.push(sub.endpoint);
    } catch (e) {}
  }));
  if (dead.length) { S.subs = S.subs.filter(s => !dead.includes(s.endpoint)); await save(env, S); }
}

async function tick(env) {
  const S = await load(env); if (!S.subs.length) return;
  const now = new Date(), L = loc(now, S.tz), tm = loc(new Date(+now + 864e5), S.tz).dn, st = S.set, P = S.push;
  const pend = S.tasks.filter(t => !t.done && t.dn <= L.dn);
  let msg = null;
  for (const s of st.slots) {
    if (!s) continue;
    const k = L.dn + '@' + s, d = L.m - mins(s);
    if (d >= 0 && d < 10 && !P.fired[k]) { P.fired[k] = 1; msg = { title: 'Any new work?', body: 'Check-in time. Open Today and add anything new.' }; break; }
  }
  if (!msg) {
    const need = needWork(S, L, tm);
    if (need && now - P.lastAsk >= st.askEvery * 60000) {
      P.lastAsk = +now;
      msg = { title: need === 'tomorrow' ? 'Plan tomorrow' : 'Add today’s work', body: 'Nothing added yet. Open Today and add a task.' };
    }
  }
  if (!msg && pend.length && now - P.lastNudge >= st.interval * 60000) {
    P.lastNudge = +now;
    msg = { title: 'Still pending', body: pend.slice(0, 4).map(t => t.name).join(', ') };
  }
  if (!msg) return;
  Object.keys(P.fired).forEach(k => { if (!k.startsWith(L.dn + '@')) delete P.fired[k]; });
  await save(env, S);
  await sendAll(env, S, msg);
}

export default {
  async scheduled(e, env, ctx) { ctx.waitUntil(tick(env)); },
  async fetch(req, env) {
    const u = new URL(req.url);
    if (!u.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    const route = u.pathname.slice(5);
    if (route === 'config') return J({ vapid: env.VAPID_PUBLIC });
    if (req.headers.get('authorization') !== 'Bearer ' + env.ACCESS_KEY) return J({ error: 'auth' }, 401);
    const S = await load(env);
    const b = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const tz = b.tz || u.searchParams.get('tz');
    let dirty = false;
    if (tz && tz !== S.tz) { try { loc(new Date(), tz); S.tz = tz; dirty = true; } catch (e) {} }
    const L = loc(new Date(), S.tz);
    if (route === 'add') {
      const name = String(b.name || '').trim().slice(0, 120);
      if (name) {
        if (!S.tasks.some(t => !t.done && t.dn <= L.dn)) S.push.lastNudge = Date.now();
        S.tasks.push({ id: uid(), name, done: false, dn: loc(new Date(Date.now() + (b.tomorrow ? 864e5 : 0)), S.tz).dn });
        dirty = true;
      }
    } else if (route === 'toggle') { const t = S.tasks.find(x => x.id === b.id); if (t) { t.done = !t.done; dirty = true; } }
    else if (route === 'del') { S.tasks = S.tasks.filter(x => x.id !== b.id); dirty = true; }
    else if (route === 'set') {
      const st = S.set;
      if (b.interval) st.interval = +b.interval; if (b.askEvery) st.askEvery = +b.askEvery;
      if (b.dayStart) st.dayStart = b.dayStart; if (b.nightStart) st.nightStart = b.nightStart;
      if (Array.isArray(b.slots)) st.slots = b.slots.slice(0, 3);
      dirty = true;
    } else if (route === 'subscribe') {
      if (b.sub && b.sub.endpoint) { S.subs = S.subs.filter(s => s.endpoint !== b.sub.endpoint); S.subs.push(b.sub); dirty = true; }
    } else if (route === 'test') {
      await sendAll(env, S, { title: 'Today', body: 'Test notification. It works.' });
    } else if (route !== 'state') return J({ error: 'not found' }, 404);
    if (dirty) { S.tasks = S.tasks.filter(t => !t.done || t.dn >= L.dn); S.rev++; await save(env, S); }
    return J({ rev: S.rev, n: L.dn, tasks: S.tasks, set: S.set, subs: S.subs.length });
  }
};
