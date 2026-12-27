// Pure logic: money, goals, totals and merging. No page code in here.
export const SECTIONS = ['entries', 'incomes', 'dayNotes', 'monthNotes', 'monthGoals', 'settings'];
export const emptyDb = () => ({ v: 1, entries: {}, incomes: {}, dayNotes: {}, monthNotes: {}, monthGoals: {}, settings: {} });
export const DEFAULT_GOAL = { first: '2027-01', base: 300000, step: 100000 };

const pad = n => String(n).padStart(2, '0');
export const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = day => day.slice(0, 7);
export const daysIn = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
export const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); return dateKey(new Date(y, mo - 1 + n, 1)).slice(0, 7); };
export const shiftDay = (day, n) => { const [y, m, d] = day.split('-').map(Number); return dateKey(new Date(y, m - 1, d + n)); };
export const monthsBetween = (a, b) => { const [y, m] = a.split('-').map(Number), [z, n] = b.split('-').map(Number); return (z - y) * 12 + n - m; };
export const validMonth = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export const validDay = d => /^\d{4}-(0[1-9]|1[0-2])-\d\d$/.test(d) && +d.slice(8) >= 1 && +d.slice(8) <= daysIn(monthOf(d));

// Money is kept in whole cents. Returns null when the text is not an amount.
export function parseMoney(text, allowZero = false) {
  const s = String(text).replace(/[$\s]/g, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d{0,2})?$/.test(s) || !/\d/.test(s)) return null;
  const c = Math.round(parseFloat(s.replace(/,/g, '')) * 100);
  return c > 1e12 || (c === 0 && !allowZero) ? null : c;
}
export function money(c, { sign = false, cents = true } = {}) {
  const n = Math.abs(c) / 100;
  const s = n.toLocaleString('en-CA', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return (c < 0 ? '\u2212' : sign && c > 0 ? '+' : '') + '$' + s;
}
export function shortMoney(c) {
  const n = Math.abs(c) / 100, sg = c < 0 ? '\u2212' : c > 0 ? '+' : '';
  if (n >= 1e6) return sg + (n / 1e6).toFixed(1) + 'm';
  if (n >= 9999.5) return sg + (n / 1000).toFixed(n >= 99950 ? 0 : 1) + 'k';
  if (n > 0 && n < 1) return sg + n.toFixed(2);
  return sg + Math.round(n).toLocaleString('en-CA');
}

export const live = o => Object.entries(o).filter(([, r]) => !r.del).map(([id, r]) => ({ id, ...r }));
export const goalPlan = db => ({ ...DEFAULT_GOAL, ...(db.settings.goal?.value || {}) });
export function goalFor(db, m) {
  const own = db.monthGoals[m];
  if (own && !own.del) return own.value;
  const g = goalPlan(db);
  return g.base + g.step * Math.max(0, monthsBetween(g.first, m));
}
export const dayEntries = (db, day) => live(db.entries).filter(e => e.day === day).sort((a, b) => a.at - b.at);
export function sum(list) {
  let profit = 0, loss = 0;
  for (const e of list) e.type === 'loss' ? loss += e.amt : profit += e.amt;
  return { profit, loss, net: profit - loss };
}
export function monthStats(db, m, today) {
  const entries = live(db.entries).filter(e => monthOf(e.day) === m);
  const incomes = live(db.incomes).filter(i => i.month === m).sort((a, b) => a.at - b.at);
  const days = {}, sources = {};
  for (const e of entries) {
    const v = e.type === 'loss' ? -e.amt : e.amt;
    days[e.day] = (days[e.day] || 0) + v;
    const k = e.src || 'No label';
    sources[k] = (sources[k] || 0) + v;
  }
  const s = sum(entries), other = incomes.reduce((a, i) => a + i.amt, 0);
  const goal = goalFor(db, m), total = s.net + other, left = goal - total;
  const now = monthOf(today), n = daysIn(m);
  const daysLeft = m < now ? 0 : m > now ? n : n - +today.slice(8) + 1;
  return { ...s, other, incomes, days, sources, goal, total, left, daysLeft,
    perDay: left > 0 && daysLeft ? Math.ceil(left / daysLeft) : 0 };
}

// The newest edit of each record wins; deletions stay as markers so they reach every device.
export function merge(a, b) {
  const out = emptyDb();
  for (const s of SECTIONS) {
    out[s] = { ...(a?.[s] || {}) };
    for (const [k, r] of Object.entries(b?.[s] || {})) {
      const mine = out[s][k];
      if (!mine || r.t > mine.t || (r.t === mine.t && JSON.stringify(r) > JSON.stringify(mine))) out[s][k] = r;
    }
  }
  return out;
}
export const canon = db => JSON.stringify(SECTIONS.map(s => Object.entries(db[s] || {}).sort(([a], [b]) => a < b ? -1 : 1)));

const text = x => typeof x === 'string';
const cents = x => Number.isSafeInteger(x) && x >= 0;
const CHECK = {
  entries: r => r.del || (validDay(r.day) && ['profit', 'loss'].includes(r.type) && cents(r.amt) && text(r.src)),
  incomes: r => r.del || (validMonth(r.month) && cents(r.amt) && text(r.name)),
  dayNotes: r => text(r.value), monthNotes: r => text(r.value),
  monthGoals: r => r.del || cents(r.value),
  settings: r => r.value && validMonth(r.value.first) && cents(r.value.base) && cents(r.value.step),
};
// Throws if the text is not a PNL file, so a bad file can never replace good data.
export function readDb(json) {
  const raw = typeof json === 'string' ? JSON.parse(json) : json;
  if (!raw || raw.v !== 1) throw new Error('This is not a PNL backup file.');
  const out = emptyDb();
  for (const s of SECTIONS) for (const [k, r] of Object.entries(raw[s] || {})) {
    if (!r || typeof r.t !== 'number' || !CHECK[s](r)) throw new Error('This PNL file is damaged, so nothing was changed.');
    out[s][k] = r;
  }
  return out;
}
