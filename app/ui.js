const mode = new URLSearchParams(location.search).get('mode') || 'card';
document.body.className = mode;
const $ = s => document.querySelector(s);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = s => { const [h, m] = s.split(':').map(Number); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + ' ' + (h < 12 ? 'am' : 'pm'); };
let dayPick = 'today', lastDef = null;

function row(t, full, done) {
  return '<div class="bt" data-id="' + t.id + '"><span class="' + (done ? 'dn' : '') + '">' + esc(t.name) + (t.carried ? ' <em>(from earlier)</em>' : '') +
    '</span><button class="pill" data-a="toggle">' + (done ? 'Undo' : 'Done') + '</button>' +
    (full ? '<button class="x" data-a="del" aria-label="Delete">×</button>' : '') + '</div>';
}
function render(s) {
  if (lastDef !== s.def) { lastDef = s.def; dayPick = s.def; }
  document.querySelectorAll('.day').forEach(e => e.value = dayPick);
  if (mode === 'full') return renderFull(s);
  const p = s.pending, h = new Date().getHours(), c = s.card; let t, sub;
  if (c.mode === 'open') { t = h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; sub = p.length ? 'Your work for today: ' + p.length + ' to do.' : 'What’s on for today?'; }
  else if (c.mode === 'nudge') { t = 'Still pending'; sub = p.length ? p.length + (p.length === 1 ? ' task is' : ' tasks are') + ' not marked done.' : 'All done.'; }
  else if (c.mode === 'ask') { t = c.slot === 'tomorrow' ? 'Plan tomorrow' : 'Add today’s work'; sub = 'Nothing added yet. I’ll keep asking every ' + s.set.askEvery + ' min.'; }
  else { t = 'Any new work?'; sub = 'Check-in at ' + fmt(c.slot); }
  $('#ct').textContent = t; $('#cs').textContent = sub;
  $('#cl').innerHTML = p.length ? p.map(x => row(x)).join('') : '<div class="bempty">' + (c.mode === 'ask' ? 'Add at least one task and I’ll stop asking.' : 'Nothing pending. Nice work.') + '</div>';
}
function renderFull(s) {
  $('#fd').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#fc').textContent = s.pending.length ? s.pending.length + (s.pending.length === 1 ? ' task left' : ' tasks left') : 'Nothing pending.';
  $('#fl').innerHTML = s.pending.map(x => row(x, 1)).join('') || '<div class="bempty">Add what you need to do today.</div>';
  $('#fl2').innerHTML = s.later.length ? '<h4>Tomorrow</h4>' + s.later.map(x => row(x, 1)).join('') : '';
  $('#fl3').innerHTML = s.done.length ? '<h4>Done</h4>' + s.done.map(x => row(x, 1, 1)).join('') : '';
  const f = (id, v) => { const e = document.getElementById(id); if (e && document.activeElement !== e) e.value = v; };
  f('s-interval', s.set.interval); f('s-ask', s.set.askEvery); f('s-day', s.set.dayStart); f('s-night', s.set.nightStart);
  s.set.slots.forEach((v, i) => f('s-slot' + i, v)); $('#s-auto').checked = s.set.autoStart;
  if (s.sync.server) f('y-url', s.sync.server);
  if (s.sync.on && !$('#y-msg').textContent) $('#y-msg').textContent = 'Connected. Your list is shared with your phone.';
}
async function connect() {
  const m = $('#y-msg'); m.textContent = 'Connecting…';
  const r = await api.connect($('#y-url').value, $('#y-key').value);
  m.textContent = r.ok ? 'Connected. Your list is shared with your phone.' : r.error;
  if (r.ok) $('#y-key').value = '';
}
async function add(inp) { const v = inp.value.trim(); if (!v) return; await api.add(v, dayPick === 'tomorrow'); inp.value = ''; inp.focus(); }

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const w = b.closest('[data-id]'), id = w && w.dataset.id;
  if (b.dataset.a === 'toggle') api.toggle(id); else if (b.dataset.a === 'del') api.del(id);
  else if (b.id === 'cx') api.hide(); else if (b.id === 'cf') api.full();
  else if (b.id === 'ca') add($('#ci')); else if (b.id === 'fa') add($('#fi')); else if (b.id === 'test') api.test();
  else if (b.id === 'y-go') connect();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target.id === 'ci' || e.target.id === 'fi')) add(e.target); });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList.contains('day')) { dayPick = t.value; document.querySelectorAll('.day').forEach(x => x.value = dayPick); }
  else if (t.id === 's-interval') api.set({ interval: +t.value }); else if (t.id === 's-ask') api.set({ askEvery: +t.value });
  else if (t.id === 's-day' && t.value) api.set({ dayStart: t.value }); else if (t.id === 's-night' && t.value) api.set({ nightStart: t.value });
  else if (t.id === 's-auto') api.set({ autoStart: t.checked });
  else if (t.classList.contains('slot')) api.set({ slots: [...document.querySelectorAll('.slot')].map(x => x.value) });
});
api.onState(render); api.state().then(render);
if (mode === 'card') new ResizeObserver(() => api.resize(Math.ceil($('#card').getBoundingClientRect().height) + 20)).observe($('#card'));
