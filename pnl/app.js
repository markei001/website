import * as C from './core.js?v=5';
import { syncOnce, checkRepo } from './sync.js?v=5';
import { flyTo } from './galaxy.js?v=5';

const $ = id => document.getElementById(id);
const DB = 'pnl.data', CFG = 'pnl.sync';
const today = () => C.dateKey(new Date());
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const nice = (day, opt) => { const [y, m, d = 1] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-CA', opt); };
const monthName = m => nice(m, { month: 'long', year: 'numeric' });

let db = C.emptyDb(), cfg = null, storeOk = true, locked = false, view = { month: C.monthOf(today()), day: null };

/* ---------- saving ---------- */
function readStore() {
  let raw = null;
  try { raw = localStorage.getItem(DB); } catch { storeOk = false; }
  if (!raw) return C.emptyDb();
  try { return C.readDb(raw); }
  catch { locked = true; return C.emptyDb(); } // never write over something we could not read
}
function store() {
  if (locked) return status();
  db = C.merge(db, readStore()); // another tab may have saved
  try { localStorage.setItem(DB, JSON.stringify(db)); storeOk = true; } catch { storeOk = false; }
}
function put(section, key, rec) {
  const old = db[section][key];
  db[section][key] = { ...rec, t: Math.max(Date.now(), (old?.t || 0) + 1) };
  store(); status(); queueSync();
  if (!askedToKeep) { askedToKeep = true; navigator.storage?.persist?.().catch(() => {}); } // ask the browser not to clear it
}
let askedToKeep = false;

let timer, syncing = false, again = false, lastSync = null, syncErr = '';
function queueSync() { if (cfg) { clearTimeout(timer); timer = setTimeout(sync, 1500); } }
async function sync() {
  if (!cfg || locked) return;
  if (syncing) { again = true; return; }
  clearTimeout(timer);
  syncing = true; syncErr = ''; status();
  const used = cfg;
  try {
    const got = await syncOnce(used, () => db);
    const before = C.canon(db);
    db = C.merge(db, got); store();
    lastSync = new Date();
    if (C.canon(db) !== before) renderAll();
  } catch (e) { syncErr = e.message; }
  syncing = false;
  if (cfg !== used) syncErr = '';
  status();
  if (again) { again = false; queueSync(); }
}
function status() {
  const s = $('status');
  s.className = locked || !storeOk || syncErr ? 'bad' : '';
  s.textContent = locked ? 'Saved data can’t be read. Nothing will be saved.'
    : !storeOk ? 'This browser is blocking saving. Download a backup.'
    : syncErr ? 'Sync problem' : !cfg ? 'Saved on this device only' : syncing ? 'Syncing'
    : lastSync ? `Synced at ${lastSync.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}` : 'Saved on this device';
  $('openSave').textContent = cfg ? 'Sync' : 'Set up sync'; $('openSave').classList.toggle('todo', !cfg);
  $('syncForm').hidden = !!cfg; $('syncOn').hidden = !cfg;
  if (cfg) $('syncInfo').textContent = syncErr || `Syncing with ${cfg.repo}. ${lastSync ? s.textContent : ''}`;
}

/* ---------- drawing ---------- */
// Big two-line title: letters rise in, and the second line gets the amber to violet gradient.
function bigTitle(node, a, b) {
  let i = 0;
  const line = (t, cls) => el('span', { className: 'line ' + cls }, ...[...t].map((c, k) => {
    const s = el('span', { className: 'ch', textContent: c });
    s.style.setProperty('--i', i++); s.style.setProperty('--n', t.length); s.style.setProperty('--k', t.length > 1 ? k / (t.length - 1) : 0);
    return s;
  }));
  const art = el('span', {}, line(a, ''), line(b, 'hot'));
  art.setAttribute('aria-hidden', 'true');
  node.replaceChildren(el('span', { className: 'vh', textContent: `${a} ${b}` }), art);
}
const setMoney = (node, c, opt) => { node.textContent = C.money(c, opt); node.classList.toggle('neg', c < 0); };
function paceText(s) {
  if (s.left <= 0) return 'Goal reached';
  if (!s.daysLeft) return 'This month is over';
  return `${C.money(s.perDay)} a day for ${s.daysLeft} ${s.daysLeft === 1 ? 'day' : 'days'}`;
}
function leftText(s) { return s.left > 0 ? [C.money(s.left), 'left to reach the goal'] : [C.money(-s.left), s.left ? 'over the goal' : 'left to reach the goal']; }

function renderGoal(s, amt, label, pct) {
  $('goalH').textContent = s.left > 0 ? 'Left to earn' : 'Goal reached';
  $('gLeft').textContent = amt; $('gPace').textContent = s.left > 0 ? `${paceText(s)}.` : `${label}.`;
  $('gMeter').firstElementChild.style.width = pct + '%';
  $('gMeter').setAttribute('aria-valuenow', Math.floor(pct));
  $('gGoal').textContent = C.money(s.goal); setMoney($('gNet'), s.net, { sign: true }); $('gOther').textContent = C.money(s.other, { sign: true });
}
function renderTotals() {
  const now = today(), s = C.monthStats(db, view.month, now);
  const [amt, label] = leftText(s);
  const pct = s.goal ? Math.max(0, Math.min(100, s.total / s.goal * 100)) : 100;
  flyTo(pct / 100);
  renderGoal(s, amt, label, pct);
  if (view.day) {
    const t = C.sum(C.dayEntries(db, view.day));
    setMoney($('dNet'), t.net, { sign: true });
    $('dProfit').textContent = C.money(t.profit); $('dLoss').textContent = C.money(t.loss);
    $('dLeftL').textContent = s.left > 0 ? 'Left to reach the goal' : 'Goal reached, over by';
    $('dLeft').textContent = amt; $('dPace').textContent = s.left > 0 ? paceText(s) : '';
    return;
  }
  $('mEye').textContent = view.month === C.monthOf(now) ? `Day ${+now.slice(8)} of ${C.daysIn(view.month)}` : `${C.daysIn(view.month)} days`;
  const most = Math.max(1, ...Object.values(s.days).map(Math.abs));
  const first = new Date(+view.month.slice(0, 4), +view.month.slice(5) - 1, 1).getDay();
  $('days').replaceChildren(...Array.from({ length: C.daysIn(view.month) }, (_, i) => {
    const key = `${view.month}-${String(i + 1).padStart(2, '0')}`, has = key in s.days, v = s.days[key];
    const a = el('a', { href: '#' + key, className: (v > 0 ? 'p' : v < 0 ? 'l' : '') + (key === now ? ' today' : '') },
      el('span', { textContent: i + 1 }), el('b', { textContent: has ? C.shortMoney(v) || '0' : '' }));
    a.setAttribute('aria-label', `${nice(key, { month: 'long', day: 'numeric' })}, ${has ? C.money(v, { sign: true }) : 'nothing added'}`);
    if (key === now) a.setAttribute('aria-current', 'date');
    if (v) { const o = el('i', { className: 'orb' }); o.style.setProperty('--s', Math.sqrt(Math.abs(v) / most)); a.prepend(o); }
    if (!i) a.style.gridColumnStart = first + 1;
    return a;
  }));
  const src = Object.entries(s.sources).sort((a, b) => b[1] - a[1]);
  $('srcBox').hidden = !src.length;
  $('sources').replaceChildren(...src.map(([k, v]) => { const dd = el('dd'); setMoney(dd, v, { sign: true }); return el('div', {}, el('dt', { textContent: k }), dd); }));
}

function row(section, r, field, tag) {
  const label = r[field] || 'this item';
  const name = el('input', { value: r[field], maxLength: 60, autocomplete: 'off', placeholder: 'No label' });
  const amt = el('input', { value: (r.amt / 100).toFixed(2), className: 'amt', inputMode: 'decimal', autocomplete: 'off' });
  const del = el('button', { type: 'button', className: 'plain', textContent: 'Delete' });
  name.setAttribute('aria-label', 'Label'); amt.setAttribute('aria-label', `Amount for ${label}`); del.setAttribute('aria-label', `Delete ${label}`);
  const cur = () => db[section][r.id];
  name.oninput = () => { put(section, r.id, { ...cur(), [field]: name.value.trim() }); renderTotals(); };
  amt.oninput = () => { const c = C.parseMoney(amt.value); if (c) { put(section, r.id, { ...cur(), amt: c }); renderTotals(); } };
  amt.onchange = () => {
    const c = C.parseMoney(amt.value);
    if (!c) toast('Enter an amount above zero, like 25.50. The old amount was kept.');
    amt.value = (cur().amt / 100).toFixed(2);
  };
  del.onclick = () => {
    const old = cur();
    put(section, r.id, { del: true }); renderLists(); renderTotals();
    toast('Deleted', () => { put(section, r.id, old); renderLists(); renderTotals(); });
  };
  return el('li', {}, ...(tag ? [el('span', { className: 'tag' + (tag === 'Loss' ? ' neg' : ''), textContent: tag })] : []), name, amt, del);
}
const none = t => el('li', { className: 'none', textContent: t });
function renderLists() {
  if (view.day) {
    const list = C.dayEntries(db, view.day);
    $('entries').replaceChildren(...(list.length ? list.map(e => row('entries', e, 'src', e.type === 'loss' ? 'Loss' : 'Profit')) : [none('Nothing added yet. Add a profit or a loss above.')]));
    $('srcs').replaceChildren(...[...new Set(C.live(db.entries).map(e => e.src).filter(Boolean))].sort().map(value => el('option', { value })));
  } else {
    const list = C.monthStats(db, view.month, today()).incomes;
    $('incomes').replaceChildren(...(list.length ? list.map(i => row('incomes', i, 'name')) : [none('Money that doesn’t belong to one day goes here.')]));
  }
}
function setNote(node, rec) { if (document.activeElement !== node) node.value = rec?.value || ''; }
let waiting = false;
function renderAll() {
  renderTotals();
  setNote($('mNote'), db.monthNotes[view.month]);
  if (view.day) setNote($('dNote'), db.dayNotes[view.day]);
  if (document.activeElement?.closest?.('.list')) waiting = true; else renderLists(); // don't replace a row being typed in
}
document.addEventListener('focusout', () => setTimeout(() => {
  if (waiting && !document.activeElement?.closest?.('.list')) { waiting = false; renderLists(); }
}, 250));

/* ---------- moving around ---------- */
function route(first) {
  if (first !== true && location.hash.startsWith('#connect=')) { joinFromLink(); return; }
  const h = location.hash.slice(1);
  if (first !== true) keepTyped();
  document.activeElement?.blur?.();
  view = C.validDay(h) ? { month: C.monthOf(h), day: h, goal: false } : /-goal$/.test(h) && C.validMonth(h.slice(0, 7)) ? { month: h.slice(0, 7), day: null, goal: true } : { month: C.validMonth(h) ? h : C.monthOf(today()), day: null };
  $('month').hidden = !!view.day || view.goal; $('day').hidden = !view.day; $('goal').hidden = !view.goal;
  $('goalLink').href = `#${view.month}-goal`; view.goal ? $('goalLink').setAttribute('aria-current', 'page') : $('goalLink').removeAttribute('aria-current'); $('gBack').href = '#' + view.month; waiting = false;
  document.querySelectorAll('main .err').forEach(e => e.textContent = '');
  document.querySelectorAll('main form').forEach(f => f.reset());
  if (view.day) {
    bigTitle($('dTitle'), nice(view.day, { month: 'long' }), view.day.slice(8).replace(/^0/, '')); $('dWeek').textContent = nice(view.day, { weekday: 'long' });
    $('dBack').textContent = 'Back to ' + monthName(view.month); $('dBack').href = '#' + view.month;
    document.title = nice(view.day, { month: 'short', day: 'numeric' }) + ' | PNL';
  } else if (view.goal) {
    bigTitle($('gTitle'), nice(view.month, { month: 'long' }), 'goal');
    document.title = `${monthName(view.month)} goal | PNL`;
  } else { bigTitle($('mTitle'), nice(view.month, { month: 'long' }), view.month.slice(0, 4)); document.title = monthName(view.month) + ' | PNL'; }
  renderAll();
  if (first !== true) { scrollTo(0, 0); $(view.day ? 'dTitle' : view.goal ? 'gTitle' : 'mTitle').focus({ preventScroll: true }); }
}
addEventListener('hashchange', route);
const go = h => { location.hash = h; };
$('mPrev').onclick = () => { go(C.shiftMonth(view.month, -1)); };
$('mNext').onclick = () => { go(C.shiftMonth(view.month, 1)); };
$('gPrev').onclick = () => { go(C.shiftMonth(view.month, -1) + '-goal'); };
$('gNext').onclick = () => { go(C.shiftMonth(view.month, 1) + '-goal'); };
$('dPrev').onclick = () => { go(C.shiftDay(view.day, -1)); };
$('dNext').onclick = () => { go(C.shiftDay(view.day, 1)); };

/* ---------- adding ---------- */
// An amount that was typed but not added yet is added when you leave, so it never gets lost.
const DRAFT = 'pnl.draft', addForms = [...document.querySelectorAll('.side'), $('incForm')];
const draftOf = f => f.id === 'incForm' ? { month: view.month, label: f.elements.name.value.trim(), text: f.amt.value }
  : { day: view.day, type: f.dataset.type, label: f.src.value.trim(), text: f.amt.value };
const drafts = () => addForms.filter(f => f.amt.value.trim() && (f.id === 'incForm' ? view.goal : view.day)).map(draftOf);
function addRow(d, amt) {
  const id = newId();
  if (d.day) put('entries', id, { day: d.day, type: d.type, amt, src: d.label, at: Date.now() });
  else put('incomes', id, { month: d.month, name: d.label, amt, at: Date.now() });
  return id;
}
function saveDrafts() { try { const d = drafts(); d.length ? sessionStorage.setItem(DRAFT, JSON.stringify(d)) : sessionStorage.removeItem(DRAFT); } catch {} }
function addDrafts(list) {
  const done = [];
  for (const d of list) { const amt = C.parseMoney(d.text); if (amt) done.push([d.day ? 'entries' : 'incomes', addRow(d, amt), amt]); }
  try { sessionStorage.removeItem(DRAFT); } catch {}
  if (done.length) toast(`Added ${done.map(x => C.money(x[2])).join(' and ')}`, () => { done.forEach(([s, id]) => put(s, id, { del: true })); renderAll(); });
}
function keepTyped() { const list = drafts(); addForms.forEach(f => f.reset()); addDrafts(list); }
addForms.forEach(f => f.addEventListener('input', saveDrafts));
addEventListener('pagehide', () => { keepTyped(); renderAll(); });
function amountFrom(f) {
  const c = C.parseMoney(f.amt.value);
  f.querySelector('.err').textContent = c ? '' : 'Enter an amount above zero, like 25.50.';
  if (!c) f.amt.focus();
  return c;
}
document.querySelectorAll('.side').forEach(f => f.onsubmit = e => {
  e.preventDefault();
  const amt = amountFrom(f); if (!amt) return;
  addRow(draftOf(f), amt);
  f.reset(); saveDrafts(); f.amt.focus(); renderLists(); renderTotals();
});
$('incForm').onsubmit = e => {
  e.preventDefault();
  const f = e.target, amt = amountFrom(f); if (!amt) return;
  addRow(draftOf(f), amt);
  f.reset(); saveDrafts(); f.elements.name.focus(); renderLists(); renderTotals();
};
$('dNote').oninput = e => put('dayNotes', view.day, { value: e.target.value });
$('mNote').oninput = e => put('monthNotes', view.month, { value: e.target.value });

let toastT;
function toast(msg, undo) {
  const t = $('toast'), b = t.querySelector('button');
  t.firstElementChild.textContent = msg; b.hidden = !undo; t.hidden = false;
  b.onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 7000);
}

/* ---------- goal ---------- */
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
const plainAmt = c => (c / 100).toFixed(c % 100 ? 2 : 0);
$('openGoal').onclick = () => {
  const f = $('goalForm').elements, g = C.goalPlan(db), own = db.monthGoals[view.month];
  f.first.value = g.first; f.base.value = plainAmt(g.base); f.step.value = plainAmt(g.step);
  f.own.value = own && !own.del ? plainAmt(own.value) : '';
  $('ownL').textContent = `Different goal for ${monthName(view.month)} only`;
  $('goalForm').querySelector('.err').textContent = '';
  $('goalDlg').showModal();
};
$('goalForm').onsubmit = e => {
  e.preventDefault();
  const f = e.target.elements, base = C.parseMoney(f.base.value, true), step = C.parseMoney(f.step.value || '0', true);
  const own = f.own.value.trim() ? C.parseMoney(f.own.value, true) : undefined;
  const bad = !C.validMonth(f.first.value) ? 'Pick the first month, like 2027-01.' : base === null || step === null || own === null ? 'Enter goals as amounts, like 3000.' : '';
  e.target.querySelector('.err').textContent = bad;
  if (bad) return;
  put('settings', 'goal', { value: { first: f.first.value, base, step } });
  if (own !== undefined) put('monthGoals', view.month, { value: own });
  else if (db.monthGoals[view.month]) put('monthGoals', view.month, { del: true });
  $('goalDlg').close(); renderTotals();
};

/* ---------- sync and backup ---------- */
// The QR code holds this page's address plus the repo and token after the #, which browsers never send to a server.
$('showQr').onclick = async () => {
  const { default: qrcode } = await import('./qrcode.js?v=5');
  const q = qrcode(0, 'L');
  q.addData(`${location.origin}${location.pathname}#connect=${encodeURIComponent(`${cfg.repo}:${cfg.token}`)}`); q.make();
  const n = q.getModuleCount(), px = 6, pad = 4, cv = $('qr'), g = cv.getContext('2d');
  cv.width = cv.height = (n + pad * 2) * px;
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + pad) * px, (y + pad) * px, px, px);
  $('qrBox').hidden = false; $('qrBox').scrollIntoView({ block: 'nearest' });
};
$('saveDlg').addEventListener('close', () => { $('qrBox').hidden = true; $('qr').width = 0; });
// Opening that link only fills in the form. Nothing is connected until you press the button.
function joinFromLink() {
  const m = /^#connect=(.+)$/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname); // take the token out of the address bar and history
  let t = ''; try { t = decodeURIComponent(m[1]); } catch {}
  const [repo, token] = t.split(':');
  if (cfg) { $('saveDlg').showModal(); return; }
  if (!token) return;
  const f = $('syncForm').elements; f.repo.value = repo; f.token.value = token;
  $('steps').hidden = true; $('joinMsg').hidden = false;
  $('joinMsg').textContent = `Press “Start syncing” to connect this device to ${repo}. Only continue if that is your own repo.`;
  $('saveDlg').showModal();
}
$('openSave').onclick = () => { $('fileMsg').textContent = ''; $('saveDlg').showModal(); };
$('syncForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target.elements, err = e.target.querySelector('.err'), btn = e.target.querySelector('button');
  const next = { repo: f.repo.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, ''), token: f.token.value.trim() };
  if (!/^[\w.-]+\/[\w.-]+$/.test(next.repo) || !/^\w+$/.test(next.token)) { err.textContent = 'Enter the repo as name/repo and paste the token.'; return; }
  btn.disabled = true; err.textContent = '';
  try {
    await checkRepo(next);
    cfg = next; f.token.value = '';
    try { localStorage.setItem(CFG, JSON.stringify(cfg)); } catch { storeOk = false; }
    await sync();
  } catch (x) { err.textContent = x.message; }
  btn.disabled = false;
};
$('syncNow').onclick = sync;
$('syncOff').onclick = () => { cfg = null; lastSync = null; syncErr = ''; clearTimeout(timer); try { localStorage.removeItem(CFG); } catch {} status(); };
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' }));
  el('a', { href: url, download: `pnl-backup-${today()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const got = C.readDb(await f.text());
    db = C.merge(db, got); store(); status(); renderAll(); queueSync();
    $('fileMsg').textContent = 'Backup restored.';
  } catch (x) { $('fileMsg').textContent = x instanceof SyntaxError ? 'This is not a PNL backup file.' : x.message; }
};

addEventListener('storage', e => { if (e.key === DB && !locked) { db = C.merge(db, readStore()); renderAll(); } });
setInterval(() => { if (cfg && !document.hidden && navigator.onLine) sync(); }, 30000); // pick up changes from other devices
let seen = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (cfg) sync(); return; }
  if (seen !== today()) { seen = today(); renderAll(); }
  if (cfg) sync();
});

db = readStore();
try { cfg = JSON.parse(localStorage.getItem(CFG)); } catch {}
const joining = location.hash.startsWith('#connect=');
route(true); status(); if (joining) joinFromLink();
try { const d = JSON.parse(sessionStorage.getItem(DRAFT)); if (d?.length) { addDrafts(d); renderAll(); } } catch {}
 if (cfg) sync();
