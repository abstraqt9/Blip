// Data layer. Every table here mirrors one tab of the Google Sheet (see
// SCHEMA.md and schema.js). The ledger is append-only: an edit or delete is a
// new row with the same id, and the row with the latest updated_at wins.
//
// Two modes. 'sample' is the demo data and never leaves the device. 'real' is
// the owner's data, mirrored to their Sheet by sync.js.

import { seed, starterCategories, SAMPLE_VERSION } from './seed.js';
import { REFERENCE_TABS, KEY, toCells, fromCells, isBlank, problem } from './schema.js';

const STORE_KEY = 'finance-tracker.v1';
const listeners = new Set();
let state = null;
let version = 0;
const memo = new Map();

const blankSync = () => ({ link: null, sheetId: '', hint: '', lastSyncAt: '', dirty: { accounts: 0, categories: 0, budgets: 0, rates: 0, goals: 0, pots: 0, bundles: 0, notes: 0, recurring: 0, seen: 0, subs: 0 }, dropped: {}, skipped: [] });

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.ledger) && Array.isArray(s.accounts)) {
        if (!s.mode) s.mode = 'sample';
        s.sync = { ...blankSync(), ...(s.sync || {}) };
        s.sync.dirty = { ...blankSync().dirty, ...(s.sync.dirty || {}) };
        if (!s.sync.dropped) s.sync.dropped = {};
        if (!Array.isArray(s.goals)) s.goals = [];
        if (!Array.isArray(s.notes)) s.notes = [];
        if (!Array.isArray(s.pots)) s.pots = [];
        if (!Array.isArray(s.bundles)) s.bundles = [];
        if (!Array.isArray(s.subs)) s.subs = [];
        if (!Array.isArray(s.recurring)) s.recurring = [];
        if (!s.prefs) s.prefs = {};
        // Dismissed notices used to be kept on the device alone, as { id: day }. They are a table now.
        if (!Array.isArray(s.seen)) {
          s.seen = Object.entries(s.seen || {}).map(([id, day]) => ({ id, at: `${String(day).slice(0, 10)}T00:00:00`, undone: false }));
          if (s.mode === 'real' && s.seen.length) s.sync.dirty.seen++;
        }
        // Sample data is not the owner's: when a newer sample set ships, replace it.
        if (s.mode === 'sample' && s.sample !== SAMPLE_VERSION) return null;
        return s;
      }
    }
  } catch (e) { /* storage unavailable: run in memory */ }
  return null;
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* in-memory only */ }
}

function changed() {
  version++;
  memo.clear();
  save();
  listeners.forEach((fn) => fn());
}

const sample = () => ({ ...seed(new Date()), mode: 'sample', seen: [], prefs: (state && state.prefs) || {}, sync: blankSync() });

export function init() {
  state = load();
  if (!state) { state = sample(); save(); }
  else if (foldBudgets()) save();
  runRepeats();
}

// A limit on one category ("keep Food under ₹14,000 a month") is a goal, and goals are the one
// place it is kept. The budgets tab holds the month's total only. A category row with an amount,
// left by an older version of the app or written by someone else, is turned into a goal here and
// its amount set to 0 (rows are merged with the Sheet by key, so a row cannot simply vanish).
function foldBudgets() {
  let folded = false;
  for (const b of state.budgets) {
    if (b.category === '*' || !(b.amount > 0)) continue;
    const c = state.categories.find((x) => !x.parent && x.id === b.category);
    const has = state.goals.some((g) => !g.archived && g.kind === 'cap' && g.period === 'month' && g.category === b.category && !g.subcategory && !g.word && !g.class);
    if (c && !has) state.goals.push({ id: newId(), text: `Keep ${c.name} under ₹${Number(b.amount).toLocaleString('en-IN')} a month`, kind: 'cap', category: b.category, subcategory: '', word: '', period: 'month', limit: b.amount, days: '', created: today(), archived: false });
    b.amount = 0;
    folded = true;
  }
  if (folded) { dirty('budgets'); dirty('goals'); }
  return folded;
}

export function resetToSample() { state = sample(); changed(); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function touch() { listeners.forEach((fn) => fn()); }
export const mode = () => state.mode;

function cached(key, fn) {
  if (!memo.has(key)) memo.set(key, fn());
  return memo.get(key);
}

export const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
const pad = (n) => String(n).padStart(2, '0');
export const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const stamp = () => { const d = new Date(); return `${isoLocal(d)}:${pad(d.getSeconds())}`; };
const secondAfter = (ts) => { const d = new Date(new Date(ts).getTime() + 1000); return Number.isNaN(d.getTime()) ? stamp() : `${isoLocal(d)}:${pad(d.getSeconds())}`; };
export const monthKey = (ts) => ts.slice(0, 7);
export const dayKey = (ts) => ts.slice(0, 10);

// ---- reference tables -------------------------------------------------

// In the owner's chosen order: numbered accounts first, the rest in the order of their rows.
const place = (a, i) => (a.sort === '' || a.sort == null ? 1e6 + i : Number(a.sort));
export const accounts = () => cached('accounts', () => state.accounts.map((a, i) => [place(a, i), a]).sort((x, y) => x[0] - y[0]).map((x) => x[1]).filter((a) => !a.archived));

// Move an account one step up (-1) or down (+1) among `group`, the accounts shown beside it.
export function moveAccount(a, step, group) {
  const at = group.indexOf(a), other = group[at + step];
  if (at < 0 || !other) return;
  const all = state.accounts.map((x, i) => [place(x, i), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const i = all.indexOf(a), j = all.indexOf(other);
  all[i] = other; all[j] = a;
  all.forEach((x, n) => { x.sort = n + 1; });
  dirty('accounts'); changed();
}
export const account = (id) => state.accounts.find((a) => a.id === id);
export const isPerson = (a) => !!a && (a.kind === 'receivable' || a.kind === 'payable');
export const realAccounts = () => accounts().filter((a) => !isPerson(a));
export const people = () => accounts().filter(isPerson);

export const categories = (type) => state.categories.filter((c) => !c.parent && (!type || c.type === type));
export const subcategories = (parent) => state.categories.filter((c) => c.parent === parent);
export const category = (id) => state.categories.find((c) => !c.parent && c.id === id);
export const subcategory = (parent, id) => state.categories.find((c) => c.parent === parent && c.id === id);
export const budgets = () => state.budgets;
export const budgetFor = (cat) => { const b = state.budgets.find((x) => x.category === cat); return b ? b.amount : 0; };

const dirty = (tab) => { if (state.mode === 'real') state.sync.dirty[tab]++; };

// ---- exchange rate ----------------------------------------------------

export const hasRate = () => state.rates.length > 0;
export function rateOn(date) {
  const rs = state.rates;
  if (!rs.length) return 0;
  let r = rs[0].usd_inr;
  for (const x of rs) { if (x.date <= date) r = x.usd_inr; else break; }
  return r;
}
export const rateNow = () => (state.rates.length ? state.rates[state.rates.length - 1].usd_inr : 0);
export const toInr = (amount, currency, date) => (currency === 'USD' ? amount * (date ? rateOn(date) : rateNow()) : amount);

// A rate typed by the owner. It stands for today even if a fetched one arrives later.
export function setRateToday(value) {
  const today = dayKey(isoLocal(new Date()));
  const last = state.rates[state.rates.length - 1];
  if (last && last.date === today) { last.usd_inr = value; last.source = ''; } else state.rates.push({ date: today, usd_inr: value, source: '' });
  dirty('rates');
  changed();
}
export const lastRate = () => state.rates[state.rates.length - 1] || null;
// Rates fetched for the owner: [[day, rupees per dollar]]. Only days after the last one on record
// are added, so nothing typed by hand or imported is ever overwritten; the one exception is a rate
// fetched earlier for the same day, which is brought up to date. Returns how many rows changed.
export function addRates(rows) {
  const t = today();
  let n = 0;
  for (const [date, value] of [...rows].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (date > t) continue;
    const last = state.rates[state.rates.length - 1];
    if (!last || date > last.date) { state.rates.push({ date, usd_inr: value, source: 'auto' }); n++; }
    else if (date === last.date && last.source === 'auto' && last.usd_inr !== value) { last.usd_inr = value; n++; }
  }
  if (n) { dirty('rates'); changed(); }
  return n;
}

// ---- ledger (append-only) ---------------------------------------------

export function transactions() {
  return cached('tx', () => {
    const latest = new Map();
    for (const row of state.ledger) {
      const cur = latest.get(row.id);
      if (!cur || row.updated_at >= cur.updated_at) latest.set(row.id, row);
    }
    return [...latest.values()].filter((r) => !r.deleted).sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
  });
}

// When each entry was first written: the earliest stamp among the versions of its id. An edit, a
// confirmation or a refile adds a later version; none of them makes the entry new.
export const addedAt = () => cached('added', () => {
  const first = new Map();
  for (const r of state.ledger) { const c = first.get(r.id); if (!c || r.updated_at < c) first.set(r.id, r.updated_at); }
  return first;
});
export const ledgerRowCount = () => state.ledger.length;
// Every version of one entry, oldest first as written.
export const versions = (id) => state.ledger.filter((r) => r.id === id);
// The months the ledger covers, oldest first, always reaching the current month: ['2026-01', ...].
export function monthsCovered() {
  return cached('span', () => {
    const now = currentMonth();
    let first = now, last = now;
    for (const t of transactions()) { const m = monthKey(t.ts); if (m < first) first = m; if (m > last) last = m; }
    const out = [];
    for (let m = first; m <= last; m = shiftMonth(m, 1)) out.push(m);
    return out;
  });
}

// Rows another writer was unsure about, newest first. Confirming one keeps it as it is and clears the flag.
export const flagged = () => transactions().filter((t) => t.flag);
export function confirmFlag(id) { return confirmFlags([id]); }
// Confirm several at once. Returns how many were confirmed.
export function confirmFlags(ids) {
  const want = new Set(ids), at = stamp();
  const rows = transactions().filter((t) => t.flag && want.has(t.id));
  for (const cur of rows) {
    const { _p, ...row } = cur;
    const next = { ...row, flag: '', updated_at: stampAfter(row.id, at) };
    if (state.mode === 'real') next._p = true;
    state.ledger.push(next);
  }
  if (rows.length) changed();
  return rows.length;
}

// The stamp for a new version of an entry: now, or one second after the newest version it
// replaces, whichever is later. The latest stamp wins, and another writer's can be ahead of this
// device's clock (chat has no clock and guesses "now" a few minutes high): without this, a delete
// or an approval made straight after chat logged something ranked as older and was undone.
function stampAfter(id, now = stamp()) {
  let last = '';
  for (const r of state.ledger) if (r.id === id && r.updated_at > last) last = r.updated_at;
  return last >= now ? secondAfter(last) : now;
}

function append(row) {
  row.updated_at = stampAfter(row.id, row.updated_at);
  if (state.mode === 'real') row._p = true;
  state.ledger.push(row);
  changed();
  return row;
}

export function saveTransaction(tx) {
  return append({
    id: tx.id || newId(), ts: tx.ts, type: tx.type, amount: tx.amount, currency: tx.currency,
    account: tx.account, to_account: tx.to_account || '', to_amount: tx.to_amount || '',
    category: tx.category || '', subcategory: tx.subcategory || '', note: tx.note || '',
    tags: tx.tags || '', source: 'app', updated_at: stamp(), deleted: false,
    class: tx.class === 'need' || tx.class === 'want' ? tx.class : '',
    bundle: tx.bundle || '', budget: tx.budget === 'in' || tx.budget === 'out' ? tx.budget : '', sub: tx.sub || '',
    place: (tx.place || '').trim(), flag: '',   // a row saved here has been seen by the owner, so any flag is cleared
  });
}

export function deleteTransaction(id) {
  const cur = transactions().find((t) => t.id === id);
  if (!cur) return;
  const { _p, ...row } = cur;
  append({ ...row, source: 'app', updated_at: stamp(), deleted: true, flag: '' });
}

// ---- reference edits --------------------------------------------------

export function updateAccount(a, { name, kind, icon }) {
  a.name = name.trim(); a.icon = icon || '';
  if (kind && !isPerson(a)) a.kind = kind;
  dirty('accounts'); changed();
}
// Hides an account. Its history stays, so it may only be archived once it is empty: an account
// that still held money would go on counting towards net worth with nowhere to see it.
export function archiveAccount(a) { a.archived = true; dirty('accounts'); changed(); }


const slug = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || newId();

export function addAccount({ name, kind, currency, opening, icon = '' }) {
  let id = slug(name);
  while (state.accounts.some((a) => a.id === id)) id += '-' + newId().slice(0, 3);
  const a = { id, name: name.trim(), kind, currency, opening: Number(opening) || 0, archived: false, icon, sort: '' };
  state.accounts.push(a);
  dirty('accounts');
  changed();
  return a;
}

export function addCategory({ name, parent, type, icon = '', color = '', class: cls = '', budget = '' }) {
  let id = slug(name);
  while (state.categories.some((c) => c.id === id && (c.parent || '') === (parent || ''))) id += '-' + newId().slice(0, 3);
  const palette = ['#FF9153', '#4FD1C5', '#7DB0FF', '#B79CFF', '#F78FB3', '#E5C852', '#8FD694', '#F2A6FF'];
  const c = { id, name: name.trim(), parent: parent || '', type, color: parent ? '' : color || palette[categories().length % palette.length], icon, class: cls, archived: false, budget: budget === 'out' ? 'out' : '' };
  state.categories.push(c);
  dirty('categories');
  changed();
  return c;
}

export function renameCategory(cat, name) { cat.name = name.trim(); dirty('categories'); changed(); }
export function updateCategory(cat, { name, icon, color, class: cls, budget }) {
  cat.name = name.trim(); cat.icon = icon || ''; cat.class = cls || ''; cat.budget = budget === 'out' ? 'out' : '';
  if (!cat.parent && color) cat.color = color;
  dirty('categories'); changed();
}
// Hide a category from the lists you choose from, or bring it back. Its history is untouched.
export function archiveCategory(cat, hidden) { cat.archived = !!hidden; dirty('categories'); changed(); }

// Need or want. A category carries the default; a sub-category left blank follows its parent;
// a single expense can overrule both.
export function setClass(row, cls) { row.class = cls; dirty('categories'); changed(); }
export function defaultClass(catId, subId) {
  const sub = subId && subcategory(catId, subId), c = category(catId);
  return (sub && sub.class) || (c && c.class) || '';
}
export const classOf = (t) => (t.type !== 'expense' && t.type !== 'refund' ? '' : t.class || defaultClass(t.category, t.subcategory));

// ---- inside or outside the monthly budget ---------------------------------
// A one-off (an exam fee, a laptop) is spending like any other: it lowers the account and shows in
// every total. It is only the monthly budget that can leave it out, because that budget steers the
// month's ordinary spending. A category can be left out as a whole; one expense can say otherwise.
export function defaultBudget(catId, subId) {
  const sub = subId && subcategory(catId, subId), c = category(catId);
  return (sub && sub.budget === 'out') || (c && c.budget === 'out') ? 'out' : '';
}
// What decides whether the budget counts an entry, and the answer: the entry itself, then the
// bundle it is in (a trip is left out unless the bundle says it counts), then its category.
export function budgetRule(t) {
  if (t.budget === 'in' || t.budget === 'out') return { by: 'entry', counts: t.budget === 'in' };
  const b = bundleOf(t);
  if (b && b.budget !== 'in') return { by: 'bundle', counts: false, bundle: b };
  const out = defaultBudget(t.category, t.subcategory) === 'out';
  return { by: out ? 'category' : '', counts: !out };
}
export const inBudget = (t) => budgetRule(t).counts;
// Put one entry inside or outside the budget ('' goes back to what its category says).
export function setInBudget(id, value) {
  const cur = transactions().find((t) => t.id === id);
  if (!cur) return;
  const { _p, ...row } = cur;
  append({ ...row, budget: value === 'in' || value === 'out' ? value : '', updated_at: stamp() });
}

// ---- subscriptions: what is paid for again and again, or once for good ----
// A subscription holds no amounts. What it costs comes from the ledger rows that name it in their
// `sub` column, and whether it is running comes from the last payment and the cycle.
const CYCLE_MONTHS = { month: 1, quarter: 3, year: 12 };
const GRACE_DAYS = { month: 10, quarter: 15, year: 30 };   // how long a renewal may go unrecorded before it reads as lapsed
export const subs = () => state.subs.filter((x) => !x.archived);
export const sub = (id) => state.subs.find((x) => x.id === id && !x.archived);
export const addMonths = (day, n) => { const [y, m, d] = day.split('-').map(Number); const last = new Date(y, m - 1 + n + 1, 0); return dayStr(new Date(last.getFullYear(), last.getMonth(), Math.min(d, last.getDate()))); };
const squash = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// The subscription a note plainly names ("youtube" for YouTube Premium, "chat gpt" for ChatGPT Plus),
// or '' when none or more than one fits. Used for an entry typed in the app; Claude links the rest.
export function guessSub(note) {
  const n = squash(note);
  if (n.length < 4) return '';
  const fits = subs().filter((x) => { const name = squash(x.name); return name.length >= 4 && (n.includes(name) || name.startsWith(n)); });
  return fits.length === 1 ? fits[0].id : '';
}
export function saveSub(x, f) {
  const values = { name: f.name.trim(), icon: f.icon || '', cycle: CYCLE_MONTHS[f.cycle] || f.cycle === 'once' ? f.cycle : '', ended: f.ended || '', note: (f.note || '').trim() };
  if (x) Object.assign(x, values);
  else {
    let id = slug(f.name);
    while (state.subs.some((y) => y.id === id)) id += '-' + newId().slice(0, 3);
    x = { id, ...values, archived: false };
    state.subs.push(x);
  }
  dirty('subs'); changed();
  return x;
}
export function archiveSub(x) { x.archived = true; dirty('subs'); changed(); }
// Say which subscription an entry pays for (its id), that it pays for none ('-'), or nothing ('').
export function setSub(id, value) {
  const cur = transactions().find((t) => t.id === id);
  if (!cur || (cur.sub || '') === value) return;
  const { _p, ...row } = cur;
  append({ ...row, sub: value, updated_at: stamp() });
}
// One subscription in figures. `rate` is what it costs a month while it runs (a year's price over
// twelve); `last12` and `thisYear` are what was really paid. The two differ on purpose: a yearly
// plan is one large payment and a small monthly cost.
export function subStats(x) {
  return cached('sub:' + x.id, () => {
    const t0 = today(), yearAgo = addMonths(t0, -12), year = t0.slice(0, 4);
    const rows = [], byDay = new Map();
    let total = 0, last12 = 0, thisYear = 0;
    for (const t of transactions()) {
      // Spending only. The share of a charge logged as a business cost comes off income and is the
      // work's to carry: it is not counted here even if it names the subscription.
      if (t.sub !== x.id || (t.type !== 'expense' && t.type !== 'refund')) continue;
      const day = dayKey(t.ts), v = toInr(t.amount, t.currency, day) * (t.type === 'refund' ? -1 : 1);
      rows.push(t); byDay.set(day, (byDay.get(day) || 0) + v);
      total += v;
      if (day > yearAgo) last12 += v;
      if (day.slice(0, 4) === year) thisYear += v;
    }
    rows.sort((a, b) => (a.ts < b.ts ? 1 : -1));
    const payments = [...byDay].filter(([, v]) => v > 0).map(([day, amount]) => ({ day, amount })).sort((a, b) => (a.day < b.day ? -1 : 1));
    const first = payments[0] || null, last = payments[payments.length - 1] || null;
    const n = CYCLE_MONTHS[x.cycle] || 0;
    let status = 'new', until = '', rate = 0;
    if (x.ended && x.ended <= t0) { status = 'ended'; until = x.ended; }
    else if (!last) status = 'new';
    else if (x.cycle === 'once') status = 'owned';
    else if (n) { until = addMonths(last.day, n); status = t0 <= until ? 'active' : t0 <= addDays(until, GRACE_DAYS[x.cycle]) ? 'due' : 'lapsed'; }
    else { until = addDays(last.day, 45); status = t0 <= until ? 'active' : 'lapsed'; }
    const running = status === 'active' || status === 'due';
    if (running && n) rate = last.amount / n;
    else if (running) rate = payments.filter((p) => p.day > addDays(t0, -90)).reduce((sum, p) => sum + p.amount, 0) / 3;
    // Bought once: what each month of having it has cost so far.
    const monthsHeld = first ? Math.max(1, Math.round((dateOf(t0) - dateOf(first.day)) / 86400000 / 30.44)) : 0;
    return { rows, payments, first, last, total, last12, thisYear, status, running, until, rate, months: n, monthsHeld, perMonthHeld: monthsHeld ? total / monthsHeld : 0 };
  });
}
// The whole tab: every subscription with its figures, what the running ones cost a month, what
// was paid in each of the last twelve months, and what runs out in the next thirty days.
export function subsOverview() {
  return cached('subs', () => {
    const t0 = today(), yearAgo = addMonths(t0, -12);
    const all = subs().map((x) => ({ s: x, st: subStats(x) }));
    const by = (f) => (a, b) => (f(a) < f(b) ? 1 : f(a) > f(b) ? -1 : a.s.name < b.s.name ? -1 : 1);
    const running = all.filter((x) => x.st.running || x.st.status === 'new').sort(by((x) => x.st.rate));
    const owned = all.filter((x) => x.st.status === 'owned').sort(by((x) => (x.st.last ? x.st.last.day : '')));
    const past = all.filter((x) => x.st.status === 'ended' || x.st.status === 'lapsed').sort(by((x) => x.st.until));
    const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
    const months = [];
    for (let i = 11; i >= 0; i--) months.push({ month: addMonths(t0.slice(0, 8) + '01', -i).slice(0, 7), paid: 0, parts: new Map() });
    const at = new Map(months.map((m) => [m.month, m]));
    for (const x of all) for (const p of x.st.payments) { const m = at.get(p.day.slice(0, 7)); if (m) { m.paid += p.amount; m.parts.set(x.s.name, (m.parts.get(x.s.name) || 0) + p.amount); } }
    // The payments large enough to plan for: plans paid by the quarter or the year, soonest first.
    const ahead = running.filter((x) => x.st.months > 1).sort((a, b) => (a.st.until < b.st.until ? -1 : 1));
    const last12 = sum(all, (x) => x.st.last12);
    const spent12 = rangeStats(addDays(yearAgo, 1), t0).spent;
    return { all, running, owned, past, months, ahead,
      rate: sum(running, (x) => x.st.rate),
      last12, thisYear: sum(all, (x) => x.st.thisYear), spent12, share: spent12 > 0 ? Math.max(0, last12) / spent12 : 0 };
  });
}

// ---- bundles: a stretch of days with a name (a trip, an event) -----------

export const bundles = () => state.bundles.filter((b) => !b.archived).sort((a, b) => (a.from < b.from ? 1 : -1));
export const bundle = (id) => state.bundles.find((b) => b.id === id && !b.archived);
export const bundleDays = (b) => Math.round((dateOf(b.to) - dateOf(b.from)) / 86400000) + 1;
// The bundle an entry belongs to: the one it names, else the one covering its date (the shortest, if two overlap).
export function bundleOf(t) {
  if (t.type !== 'expense' && t.type !== 'refund') return null;
  if (t.bundle === '-') return null;
  if (t.bundle) return bundle(t.bundle) || null;
  const day = dayKey(t.ts);
  let best = null;
  for (const b of state.bundles) if (!b.archived && b.from <= day && day <= b.to && (!best || bundleDays(b) < bundleDays(best))) best = b;
  return best;
}
export function saveBundle(b, f) {
  const values = { name: f.name.trim(), icon: f.icon || '', from: f.from, to: f.to, budget: f.budget === 'in' ? 'in' : '' };
  if (b) Object.assign(b, values);
  else {
    let id = slug(f.name);
    while (state.bundles.some((x) => x.id === id)) id += '-' + newId().slice(0, 3);
    b = { id, ...values, archived: false };
    state.bundles.push(b);
  }
  dirty('bundles'); changed();
  return b;
}
export function archiveBundle(b) { b.archived = true; dirty('bundles'); changed(); }
// Put one entry into a bundle (its id), take it out of every bundle ('-'), or go back to deciding by date ('').
export function setBundle(id, value) {
  const cur = transactions().find((t) => t.id === id);
  if (!cur || (cur.bundle || '') === value) return;
  const { _p, ...row } = cur;
  append({ ...row, bundle: value, updated_at: stamp() });
}
// Everything a bundle's page shows: its entries, the total, the split by category and by day,
// and what the same number of ordinary days usually costs (from the 90 days before it began).
export function bundleStats(b) {
  return cached('bundle:' + b.id, () => {
    const rows = [], left = [], cats = new Map(), days = new Map();
    let total = 0, count = 0, usual = 0;
    const before = addDays(b.from, -90);
    for (const t of transactions()) {
      if (t.type !== 'expense' && t.type !== 'refund') continue;
      const day = dayKey(t.ts), v = toInr(t.amount, t.currency, day) * (t.type === 'refund' ? -1 : 1);
      const mine = bundleOf(t);
      if (mine === b) {
        rows.push(t); total += v; if (t.type === 'expense') count++;
        cats.set(t.category, (cats.get(t.category) || 0) + v);
        days.set(day, (days.get(day) || 0) + v);
      } else if (day >= b.from && day <= b.to && t.bundle === '-') left.push(t);
      else if (!mine && day >= before && day < b.from) usual += v;
    }
    const n = bundleDays(b);
    const byDay = [];
    for (let i = 0; i < Math.min(n, 60); i++) { const day = addDays(b.from, i); byDay.push({ day, spent: Math.max(0, days.get(day) || 0) }); }
    const byCat = [...cats.entries()].map(([id, value]) => ({ c: category(id) || { id, name: 'Other', color: '', icon: '' }, value })).filter((x) => x.value > 0).sort((x, y) => y.value - x.value);
    return { rows, left, total, count, byCat, byDay, days: n, usualPerDay: usual / 90 };
  });
}

// ---- pots: money set aside inside a real account ------------------------

export const pots = () => state.pots.filter((p) => !p.archived);
// A pot below zero has had more taken out of it than was put in. It sets nothing aside, and it
// frees nothing either: what an account has free can never be more than what it holds.
export const potted = (accountId) => pots().reduce((s, p) => s + (p.account === accountId ? Math.max(0, Number(p.saved) || 0) : 0), 0);
export function savePot(pot, f) {
  const values = { name: f.name.trim(), icon: f.icon || '', account: f.account, saved: Number(f.saved) || 0, target: f.target === '' || f.target == null ? '' : Number(f.target) };
  if (pot) Object.assign(pot, values); else state.pots.push({ id: newId(), ...values, archived: false });
  dirty('pots'); changed();
}
export function archivePot(pot) { pot.archived = true; dirty('pots'); changed(); }

// Set the emoji shown for a category row or an account row.
export function setIcon(row, icon) {
  row.icon = icon;
  dirty(state.accounts.includes(row) ? 'accounts' : 'categories');
  changed();
}

export function setBudget(cat, amount) {
  const b = state.budgets.find((x) => x.category === cat);
  if (b) b.amount = amount; else state.budgets.push({ category: cat, amount });
  dirty('budgets');
  changed();
}

// ---- goals and acknowledged notices ------------------------------------

export const goals = () => state.goals.filter((g) => !g.archived);

export function addGoal(g) {
  const earn = g.kind === 'earn';
  const row = {
    id: newId(), text: g.text.trim(), kind: g.kind,
    category: earn ? '' : g.category || '', subcategory: earn ? '' : g.subcategory || '', word: earn ? '' : (g.word || '').trim(),
    period: earn ? 'month' : g.kind === 'cap' ? g.period : '', limit: g.kind === 'less' ? '' : Number(g.limit), days: g.kind === 'cap' && g.period === 'day' ? g.days || '' : '',
    created: today(), archived: false, class: !earn && (g.class === 'need' || g.class === 'want') ? g.class : '',
    match: !earn && g.match === 'any' ? 'any' : '', tuned: g.tuned || '',
  };
  state.goals.push(row);
  dirty('goals');
  changed();
  return row;
}
export function archiveGoal(goal) { goal.archived = true; dirty('goals'); changed(); }
// Change a goal's limit. Where the sentence spells out the old amount, it is brought up to date.
export function setGoalLimit(goal, limit) {
  const was = '₹' + Number(goal.limit).toLocaleString('en-IN'), now = '₹' + Number(limit).toLocaleString('en-IN');
  if (goal.text.includes(was)) goal.text = goal.text.replace(was, now);
  goal.limit = Number(limit);
  dirty('goals'); changed();
}

// ---- repeats: entries that add themselves --------------------------------

export const repeats = () => state.recurring.filter((r) => !r.archived);
// The repeat an entry belongs to: one it added, or the entry it was first set up from.
export const repeatOf = (t) => (t && t.id ? state.recurring.find((r) => t.id.startsWith(r.id + '-')) : null) || null;
export const repeatRowId = (ruleId, day) => `${ruleId}-${day.slice(2).replace(/-/g, '')}`;

// The k-th day a repeat falls on, counted from its start. Monthly and yearly keep the start's
// day of the month; in a shorter month that becomes the month's last day.
function repeatDay(r, k) {
  const step = Math.max(1, Number(r.step) || 1);
  if (r.every === 'week') return addDays(r.start, 7 * step * k);
  const [y, m, d] = r.start.split('-').map(Number);
  const at = new Date(y, m - 1 + (r.every === 'year' ? 12 : 1) * step * k, 1);
  const last = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(Math.min(d, last))}`;
}
// The days a repeat falls on between two days, both included.
export function repeatDays(r, from, to) {
  const out = [];
  for (let k = 0; k < 6000; k++) {
    const day = repeatDay(r, k);
    if (day > to || (r.until && day > r.until)) break;
    if (day >= from) out.push(day);
  }
  return out;
}
export const nextRepeat = (r, from = today()) => repeatDays(r, from, addDays(from, 366 * 2 * Math.max(1, Number(r.step) || 1)))[0] || '';
// What a repeat comes to per month, in rupees.
export function repeatMonthly(r) {
  const acc = account(r.account), step = Math.max(1, Number(r.step) || 1);
  const each = toInr(r.amount, acc ? acc.currency : 'INR');
  return r.every === 'week' ? each * 52 / 12 / step : r.every === 'year' ? each / 12 / step : each / step;
}
// Everything repeats will add between two days: [{ rule, day }], soonest first.
export function repeatsBetween(from, to) {
  const out = [];
  for (const r of repeats()) for (const day of repeatDays(r, from, to)) out.push({ rule: r, day });
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

const repeatFields = (f) => ({
  type: f.type, amount: Number(f.amount), account: f.account, to_account: f.type === 'transfer' ? f.to_account || '' : '',
  category: f.type === 'transfer' ? '' : f.category || '', subcategory: f.type === 'transfer' ? '' : f.subcategory || '', note: (f.note || '').trim(), tags: f.tags || '',
  every: f.every, step: Math.max(1, Math.round(Number(f.step) || 1)), start: f.start, until: f.until || '', check: !!f.check,
});
export function saveRepeat(rule, f, id) {
  let row = rule;
  if (row) Object.assign(row, repeatFields(f));
  else { row = { id: id || newId(), ...repeatFields(f), archived: false }; state.recurring.push(row); }
  dirty('recurring');
  if (!runRepeats()) changed();
  return row;
}
export function archiveRepeat(rule) { rule.archived = true; dirty('recurring'); changed(); }

// Add the ledger row for every day a repeat has fallen due, up to today. A row's id is fixed by
// its rule and its day, and so is its updated_at: two devices that both do this write the very
// same row, and anything the owner later does to it (an edit, a delete) is newer and wins.
// A deleted one is still in the ledger, so it is not added again. Returns how many were added.
export function runRepeats() {
  const t = today();
  const have = new Set(state.ledger.map((r) => r.id));
  let added = 0;
  for (const r of state.recurring) {
    if (r.archived || !r.start || r.start > t) continue;
    const from = account(r.account), to = r.type === 'transfer' ? account(r.to_account) : null;
    if (!from || (r.type === 'transfer' && (!to || to.currency !== from.currency))) continue;
    // A start typed years back by mistake must not flood the ledger: only the latest two dozen.
    for (const day of repeatDays(r, r.start, t).slice(-24)) {
      const id = repeatRowId(r.id, day);
      if (have.has(id)) continue;
      const row = { id, ts: `${day}T00:00`, type: r.type, amount: Number(r.amount), currency: from.currency, account: r.account, to_account: to ? to.id : '', to_amount: '',
        category: r.category || '', subcategory: r.subcategory || '', note: r.note || '', tags: r.tags || '', source: 'repeat', updated_at: `${day}T00:00:00`, deleted: false,
        place: '', flag: r.check ? 'added by a repeat: check the amount' : '', class: '', bundle: '', budget: '', sub: r.type === 'expense' ? guessSub(r.note) : '' };
      if (state.mode === 'real') row._p = true;
      state.ledger.push(row); have.add(id); added++;
    }
  }
  if (added) changed();
  return added;
}

// ---- notes: what Claude found, and what the owner asked ------------------

// Claude's observations that are still to be read: not cleared, not expired. Newest first.
export const claudeNotes = () => state.notes.filter((n) => n.from === 'claude' && !n.seen && (!n.expires || n.expires >= today())).sort((a, b) => (a.created < b.created ? 1 : -1));
export const lastClaudeNote = () => state.notes.filter((n) => n.from === 'claude').map((n) => n.created).sort().pop() || '';
export function ackNote(id) {
  const n = state.notes.find((x) => x.id === id);
  if (!n || n.seen) return;
  n.seen = today(); dirty('notes'); changed();
}
// Rows with `from` 'app' are questions an earlier version of the app left for Claude. The app no
// longer writes them (the owner talks to Claude directly); the tab still carries them, untouched.

// Choices about the app itself, kept on this device only (such as Blip's voice).
export const pref = (key) => (state.prefs || {})[key];
export function setPref(key, value) { state.prefs = { ...(state.prefs || {}), [key]: value }; changed(); }

// Which notices the owner has acknowledged. Kept on this device only.
// They are shared through the Sheet, so a notice dismissed on one device stays dismissed on the
// others. A row is never removed by hand: "show them again" marks it undone, which the other
// devices then learn. Rows only matter while their notice could still appear, so old ones lapse.
const SEEN_DAYS = 120;
const seenMap = () => cached('seen', () => new Map(state.seen.map((r) => [r.id, r])));
export const isAcked = (id) => { const r = seenMap().get(id); return !!r && !r.undone; };
export function ack(id) {
  const r = seenMap().get(id);
  if (r) { r.at = stamp(); r.undone = false; } else state.seen.push({ id, at: stamp(), undone: false });
  dirty('seen'); changed();
}
export function unackAll() {
  const at = stamp();
  for (const r of state.seen) if (!r.undone) { r.undone = true; r.at = at; }
  dirty('seen'); changed();
}
export const ackedCount = () => state.seen.filter((r) => !r.undone).length;
// Two copies of the dismissals become one: for each notice the later change wins, and rows too
// old to matter are dropped. The same rule on every device, so they all arrive at the same table.
function mergeSeen(a, b) {
  const oldest = `${addDays(today(), -SEEN_DAYS)}T00:00:00`;
  const by = new Map();
  for (const r of [...a, ...b]) {
    if (r.at < oldest) continue;
    const cur = by.get(r.id);
    if (!cur || r.at > cur.at) by.set(r.id, r);
  }
  return [...by.values()].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : x.id < y.id ? -1 : 1));
}

// ---- sync support (used by sync.js) -----------------------------------

export const syncMeta = () => state.sync;
export const pendingCount = () => state.ledger.filter((r) => r._p).length + REFERENCE_TABS.filter((t) => state.sync.dirty[t] > 0).length;
export function setHint(hint) { state.sync.hint = hint.trim(); save(); }

// The connection to the owner's Sheet: { url, key, setup, title, sheet }, or null when this device
// keeps its data to itself. Kept with the data, on this device only.
export const link = () => state.sync.link || null;
export function setLink(v) { state.sync.link = v; save(); }

// Bring in a file made by tools/moneythings_to_blip.py (or any file laid out like Blip's tables).
// Rows are checked like rows read from the Sheet, added to what is here, and queued for upload.
// What the owner may have changed in the app since an earlier import; a later import leaves these alone.
const OWNERS = { accounts: ['name', 'icon', 'sort', 'archived'], categories: ['name', 'icon', 'color', 'class', 'archived', 'budget'] };

export function importFile(file) {
  if (file && file.blip_refile === 1) return refile(file);
  if (!file || file.blip_import !== 1 || !Array.isArray(file.ledger)) throw new Error('That is not a Blip import file.');
  if (state.mode !== 'real') state = { schema: 1, mode: 'real', accounts: [], categories: [], budgets: [], rates: [], goals: [], pots: [], bundles: [], subs: [], notes: [], recurring: [], ledger: [], seen: [], prefs: state.prefs || {}, sync: blankSync() };
  const result = { added: 0, updated: 0, already: 0, skipped: [] };
  for (const tab of REFERENCE_TABS) {
    const byKey = new Map(state[tab].map((r) => [KEY[tab](r), r]));
    let n = 0;
    (file[tab] || []).forEach((raw, i) => {
      const row = fromCells(tab, toCells(tab, raw));
      const why = problem(tab, row);
      if (why) return result.skipped.push({ tab, row: i + 1, reason: why });
      const mine = byKey.get(KEY[tab](row));
      if (mine) for (const col of OWNERS[tab] || []) row[col] = mine[col];
      byKey.set(KEY[tab](row), row); n++;
    });
    if (!n) continue;
    state[tab] = [...byKey.values()];
    if (tab === 'rates') state.rates.sort((a, b) => (a.date < b.date ? -1 : 1));
    state.sync.dirty[tab] = (state.sync.dirty[tab] || 0) + 1;
  }
  const ids = new Set(state.accounts.map((a) => a.id));
  const have = new Map(state.ledger.map((r) => [KEY.ledger(r), r]));
  const same = (a, b) => JSON.stringify(toCells('ledger', a)) === JSON.stringify(toCells('ledger', b));
  file.ledger.forEach((raw, i) => {
    const row = fromCells('ledger', toCells('ledger', raw));
    const why = problem('ledger', row, ids);
    if (why) return result.skipped.push({ tab: 'ledger', row: i + 1, reason: why });
    const mine = have.get(KEY.ledger(row));
    if (!mine) { row._p = true; have.set(KEY.ledger(row), row); state.ledger.push(row); result.added++; return; }
    if (same(mine, row)) { result.already++; return; }
    // The same entry, described differently by a newer file. Still only on this device: correct it in
    // place. Already in the Sheet: add the corrected version as a newer row, as any edit would.
    if (mine._p) Object.assign(mine, row, { _p: true });
    else state.ledger.push({ ...row, updated_at: stampAfter(row.id), _p: true });
    result.updated++;
  });
  foldBudgets();
  changed();
  return result;
}

// A refile file changes how entries already here are filed: a new set of categories, and the
// entries that move with it. It is how a redesign of the categories agreed in chat is carried out,
// by the app, on the ledger the device already holds.
//   categories  rows to set, in the order they should be listed. A row gives its id and parent and
//               whatever changes (name, class, archived, budget...); the rest stays as it is here.
//               `was` names the parent a sub-category is leaving: it keeps its icon and the like,
//               everything filed under it follows, and the old row comes off the list.
//   entries     [id, category now, sub-category now, new category, new sub-category, flag]
//               one entry each. An entry no longer filed where the file expects (the owner edited
//               it since) is left alone and counted.
//   pairs       [category, sub-category, new category, new sub-category]: whatever is still filed
//               under the first moves to the second. This covers entries added after the file was
//               made, and repeats and goals too.
//   drop        [parent, id] rows to take off the list. A row something is still filed under is
//               hidden instead: history never loses its category.
// Each move is an ordinary correction (a newer row with the same id), so the earlier filing stays
// in the Sheet. The whole file is checked before anything is changed.
function refile(file) {
  if (state.mode !== 'real' || !state.ledger.length) throw new Error('This file refiles entries already in Blip. Open it on a device that holds your data.');
  const key = KEY.categories, list = (v) => (Array.isArray(v) ? v : []);
  const have = new Map(state.categories.map((c) => [key(c), c]));
  const entries = list(file.entries), pairs = [...list(file.pairs)], drop = [...list(file.drop)];
  const named = new Map();
  list(file.categories).forEach((raw, i) => {
    const { was, ...given } = raw || {};
    const parent = given.parent || '', moving = was != null && was !== parent;
    const base = have.get(`${parent}/${given.id}`) || (moving && have.get(`${was}/${given.id}`)) || { type: 'expense', color: '', icon: '', class: '', archived: false, budget: '' };
    const row = fromCells('categories', toCells('categories', { ...base, ...given, parent }));
    const why = problem('categories', row);
    if (why) throw new Error(`Nothing was changed: category ${i + 1} in the file cannot be read (${why}).`);
    named.set(key(row), row);
    if (moving) { drop.push([was, row.id]); pairs.push([was, row.id, parent, row.id]); }
  });
  // The file's rows first, in its order (that is the order they are listed in), then the rest.
  let next = [...named.values(), ...state.categories.filter((c) => !named.has(key(c)))];
  const has = (c, s, rows = next) => rows.some((r) => !r.parent && r.id === c) && (!s || rows.some((r) => r.parent === c && r.id === s));
  const gone = new Set(drop.map(([p, id]) => `${p || ''}/${id}`));
  const after = next.filter((c) => !gone.has(key(c)));
  for (const r of after) if (r.parent && !after.some((c) => !c.parent && c.id === r.parent)) throw new Error(`Nothing was changed: ${r.name} is under "${r.parent}", which is not a category.`);
  for (const [where, c, s] of [...entries.map((e) => [`entry ${e[0]}`, e[3], e[4] || '']), ...pairs.map((p) => [`${p[0]}/${p[1]}`, p[2], p[3] || ''])]) {
    if (!has(c, s, after)) throw new Error(`Nothing was changed: the file moves ${where} to ${c}${s ? '/' + s : ''}, which is not a category.`);
  }

  const result = { refile: true, moved: 0, flagged: 0, already: 0, changed: 0, missing: 0, left: 0, categories: false };
  const live = new Map(transactions().map((t) => [t.id, t]));
  const at = stamp();
  const move = (cur, c, s, flag) => {
    const { _p, ...row } = cur;
    // A row is known by its id and the second it was written, so a correction must carry a later second.
    const moved = { ...row, category: c, subcategory: s, flag: flag || row.flag || '', updated_at: row.updated_at >= at ? secondAfter(row.updated_at) : at, _p: true };
    state.ledger.push(moved); live.set(moved.id, moved);
    result.moved++; if (flag) result.flagged++;
  };
  const filed = (t) => t.type === 'expense' || t.type === 'refund' || t.type === 'income' || t.type === 'cost';
  for (const [id, fc, fs, tc, ts, flag] of entries) {
    const cur = live.get(id);
    if (!cur || !filed(cur)) { result.missing++; continue; }
    if (cur.category === tc && (cur.subcategory || '') === (ts || '')) { result.already++; continue; }
    if (cur.category !== fc || (cur.subcategory || '') !== (fs || '')) { result.changed++; continue; }
    move(cur, tc, ts || '', flag || '');
  }
  let refs = false;
  for (const [fc, fs, tc, ts] of pairs) {
    const at2 = (r) => r.category === fc && (r.subcategory || '') === (fs || '');
    for (const cur of [...live.values()]) if (filed(cur) && at2(cur)) move(cur, tc, ts || '', '');
    // A repeat is filed like an entry. A goal follows only when it names the sub-category: one on
    // a whole category covers everything under it and is not an entry filed "with no sub-category".
    for (const tab of ['recurring', 'goals']) for (const r of state[tab]) if (at2(r) && (fs || tab === 'recurring')) { r.category = tc; r.subcategory = ts || ''; state.sync.dirty[tab]++; refs = true; }
  }
  // Take the dropped rows off the list, unless something is still filed there.
  const inUse = (p, id) => {
    const here = (r) => (p ? r.category === p && r.subcategory === id : r.category === id);
    return [...live.values()].some(here) || state.recurring.some(here) || state.goals.some(here) || (!p && next.some((r) => r.parent === id && !gone.has(key(r))));
  };
  next = next.filter((c) => !gone.has(key(c)) || inUse(c.parent, c.id)).map((c) => (gone.has(key(c)) && !c.archived ? { ...c, archived: true } : c));
  const hidden = new Set(next.filter((c) => c.archived).map(key));
  for (const t of live.values()) if (filed(t) && t.category && (hidden.has('/' + t.category) || (t.subcategory && hidden.has(`${t.category}/${t.subcategory}`)))) result.left++;
  if (!sameRows('categories', next, state.categories)) {
    // Rows that left the list must not come back from the Sheet's copy at the next sync.
    const kept = new Set(next.map(key));
    state.sync.dropped.categories = [...new Set([...(state.sync.dropped.categories || []), ...state.categories.map(key).filter((k) => !kept.has(k))])];
    state.categories = next; state.sync.dirty.categories++; result.categories = true;
  }
  if (result.moved || result.categories || refs) changed();
  return result;
}

// Leave sample mode: empty tables, ready for the first pull or an import.
export function enterRealMode(sheetId = '') {
  state = { schema: 1, mode: 'real', accounts: [], categories: [], budgets: [], rates: [], goals: [], pots: [], bundles: [], subs: [], notes: [], recurring: [], ledger: [], seen: [], prefs: state.prefs || {}, sync: { ...blankSync(), sheetId, hint: state.sync.hint } };
  changed();
}

// A brand-new Sheet has no categories: start from the default set and queue it for upload.
export function useStarterCategories() {
  if (state.categories.length) return;
  state.categories = starterCategories();
  dirty('categories');
  changed();
}

const sameRows = (tab, a, b) => a.length === b.length && a.every((r, i) => JSON.stringify(toCells(tab, r)) === JSON.stringify(toCells(tab, b[i])));

// Fold what the Sheet holds into the local tables and say what still has to
// be written back. `raw` maps each tab to its rows of cells below the header.
//
// The Sheet is the record: a local row it lacks is kept only if it was never
// uploaded. A reference table with local edits is merged row by row, local
// winning; otherwise the Sheet's copy replaces the local one. Rows that cannot
// be read are skipped and listed, never altered.
export function applyPull(raw) {
  const skipped = [];
  let writes = [];
  const unreadable = new Set();
  for (const tab of REFERENCE_TABS) {
    const remote = [];
    let bad = 0;
    (raw[tab] || []).forEach((cells, i) => {
      if (isBlank(cells)) return;
      const row = fromCells(tab, cells);
      const why = problem(tab, row);
      if (why) { bad++; skipped.push({ tab, row: i + 2, reason: why }); } else remote.push(row);
    });
    if (bad) unreadable.add(tab);
    let merged = remote;
    if (tab === 'seen') {
      // Dismissals never conflict: the two sides are joined, whichever of them changed.
      merged = mergeSeen(remote, state.seen);
      if (!bad && !sameRows(tab, merged, remote)) writes.push({ tab, values: merged.map((r) => toCells(tab, r)) });
    } else if (state.sync.dirty[tab] > 0) {
      // This device's rows, in its order, then any the Sheet has that it lacks (another writer added
      // them). The one thing never taken back from the Sheet is a row this device took off the list.
      const mine = new Set(state[tab].map((r) => KEY[tab](r))), off = new Set(state.sync.dropped[tab] || []);
      merged = [...state[tab], ...remote.filter((r) => !mine.has(KEY[tab](r)) && !off.has(KEY[tab](r)))];
      // Rates are kept in date order in the Sheet too, so its last row is always the latest rate.
      if (tab === 'rates') merged.sort((a, b) => (a.date < b.date ? -1 : 1));
      // An unreadable row in the tab would be overwritten by a rewrite, so wait until it is fixed.
      if (!bad && !sameRows(tab, merged, remote)) writes.push({ tab, values: merged.map((r) => toCells(tab, r)) });
    }
    if (tab === 'rates') merged.sort((a, b) => (a.date < b.date ? -1 : 1));
    state[tab] = merged;
  }
  // Category budgets found in the Sheet become goals; both tabs are then written back as they now stand.
  if (foldBudgets()) {
    writes = writes.filter((w) => w.tab !== 'budgets' && w.tab !== 'goals');
    for (const tab of ['budgets', 'goals']) if (!unreadable.has(tab)) writes.push({ tab, values: state[tab].map((r) => toCells(tab, r)) });
  }

  const ids = new Set(state.accounts.map((a) => a.id));
  const remoteLedger = [];
  (raw.ledger || []).forEach((cells, i) => {
    if (isBlank(cells)) return;
    const row = fromCells('ledger', cells);
    const why = problem('ledger', row, ids);
    if (why) skipped.push({ tab: 'ledger', row: i + 2, reason: why }); else remoteLedger.push(row);
  });
  const remoteKeys = new Set(remoteLedger.map(KEY.ledger));
  const pending = state.ledger.filter((r) => r._p && !remoteKeys.has(KEY.ledger(r)));
  state.ledger = [...remoteLedger, ...pending];
  state.sync.skipped = skipped;
  changed();
  // The status tab: rewritten only when a figure in it has changed.
  const status = statusRows((raw.ledger || []).length + pending.length);
  const statusThere = (raw.status || []).filter((cells) => !isBlank(cells)).map((cells) => fromCells('status', cells));
  if (!sameRows('status', status, statusThere)) writes.push({ tab: 'status', values: status.map((r) => toCells('status', r)) });
  return {
    append: pending.map((r) => toCells('ledger', r)),
    appendKeys: pending.map(KEY.ledger),
    writes,
    blocked: REFERENCE_TABS.filter((t) => state.sync.dirty[t] > 0 && skipped.some((s) => s.tab === t)),
    dirtyAt: { ...state.sync.dirty },
  };
}

// A copy of the headline figures, for readers of the Sheet (an assistant in chat) who should not
// have to add up the whole ledger to know a balance. It is written after each sync and never read
// back: the ledger stays the record and every figure in the app is still worked out from it.
// Nothing here depends on the device or the moment of writing, so two devices holding the same
// data write the same rows and do not keep overwriting each other.
// `ledgerRows`: how many rows the Sheet's ledger has below its header once this sync is done.
export function statusRows(ledgerRows) {
  const rows = [];
  const put = (key, value, text) => rows.push({ key, value: value === '' ? '' : Math.round(value * 100) / 100, text: text || '' });
  let asOf = '';
  for (const r of state.ledger) if (r.updated_at > asOf) asOf = r.updated_at;
  put('ledger_as_of', '', asOf);
  put('ledger_rows', ledgerRows, 'rows of the ledger tab, below its header, that these figures cover');
  const bal = balances();
  // Every account in a fixed order (by id), an archived one only if it still holds something.
  for (const a of [...state.accounts].sort((x, y) => (x.id < y.id ? -1 : 1))) {
    const b = bal[a.id] || 0;
    if (a.archived && !b) continue;
    put('balance:' + a.id, b, `${a.name} · ${a.currency}${a.kind === 'receivable' ? ' · owes you when positive' : a.kind === 'payable' ? ' · you owe when negative' : ''}`);
    const aside = potted(a.id);
    if (aside) put('free:' + a.id, b - aside, `${a.name} after its pots · ${a.currency}`);
  }
  put('net_worth', netWorth().total, 'rupees, with dollars at the latest rate');
  if (hasRate()) put('rate', rateNow(), `rupees per dollar, ${lastRate().date}`);
  const month = currentMonth(), stats = monthStats(month), budget = budgetFor('*');
  put('month', '', month);
  put('month:spent', stats.spent, 'all spending this month, refunds taken off');
  put('month:counted', stats.budgeted, 'the part of it the monthly budget counts');
  put('month:outside', stats.outside, 'the part the monthly budget leaves out');
  put('month:income', stats.income, 'income this month, business costs taken off');
  put('budget', budget, 'the monthly budget (0 means none is set)');
  if (budget > 0) put('budget:left', budget - stats.budgeted, 'the budget less what it counts');
  put('to_check', flagged().length, 'entries flagged for the owner to check');
  return rows;
}

// The writes from applyPull reached the Sheet: clear the "not uploaded" marks,
// unless something changed again while the upload was in flight.
export function commitPush(result) {
  const done = new Set(result.appendKeys);
  for (const r of state.ledger) if (r._p && done.has(KEY.ledger(r))) delete r._p;
  for (const tab of REFERENCE_TABS) {
    if (result.blocked.includes(tab)) continue;
    if (state.sync.dirty[tab] === result.dirtyAt[tab]) { state.sync.dirty[tab] = 0; delete state.sync.dropped[tab]; }
  }
  state.sync.lastSyncAt = stamp();
  changed();
}

// ---- derived numbers --------------------------------------------------

// What one row does to the balances.
function apply(bal, t) {
  if (t.type === 'expense' || t.type === 'cost') bal[t.account] -= t.amount;
  else if (t.type === 'income' || t.type === 'refund') bal[t.account] += t.amount;
  else if (t.type === 'set') bal[t.account] = t.amount;      // the real balance was known: start again from it
  else if (t.type === 'transfer') {
    bal[t.account] -= t.amount;
    bal[t.to_account] += (t.to_amount === '' ? t.amount : Number(t.to_amount));
  }
}
// Oldest first. Within one minute, a balance that was set comes after the entries it already accounts for.
// The first time at or after `ts` that an account's balance was set by hand. From that moment
// the account's balance rests on the figure set, so nothing dated earlier can change what it
// holds now. (An entry at the very same minute comes before the figure: see `inOrder`.)
export function setAfter(accountId, ts) {
  let first = null;
  for (const t of transactions()) if (t.type === 'set' && t.account === accountId && t.ts >= ts && (!first || t.ts < first.ts)) first = t;
  return first;
}
const inOrder = () => cached('asc', () => [...transactions()].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : (a.type === 'set') - (b.type === 'set'))));

// Balance of every account in its own currency, counting rows up to `until`.
export function balances(until) {
  return cached('bal:' + (until || ''), () => {
    const bal = {};
    for (const a of state.accounts) bal[a.id] = a.opening || 0;
    for (const t of inOrder()) {
      if (until && t.ts > until) break;
      apply(bal, t);
    }
    return bal;
  });
}

// Net worth in INR, split by where it sits. `until` values holdings at that date's rate.
export function netWorth(until) {
  const bal = balances(until);
  const rate = until ? rateOn(dayKey(until)) : rateNow();
  const out = { total: 0, inr: 0, usd: 0, usdInInr: 0, owedToYou: 0, youOwe: 0, assets: 0 };
  for (const a of state.accounts) {
    const b = bal[a.id] || 0;
    const v = a.currency === 'USD' ? b * rate : b;
    out.total += v;
    if (a.kind === 'receivable') out.owedToYou += v;
    else if (a.kind === 'payable') out.youOwe += -v;
    else if (a.currency === 'USD') { out.usd += b; out.usdInInr += v; }
    else out.inr += v;
  }
  out.assets = out.inr + out.usdInInr + out.owedToYou;
  return out;
}

// Spending and income for one month, in INR at each day's rate.
export function monthStats(month) {
  return cached('month:' + month, () => {
    // budgeted: the part of `spent` the monthly budget counts. outside: the part it leaves out.
    // income: what was earned less what earning it cost. earned and costs are its two halves.
    const out = { spent: 0, income: 0, earned: 0, costs: 0, byCat: {}, bySub: {}, byClass: { need: 0, want: 0, '': 0 }, count: 0, budgeted: 0, outside: 0, outsideCount: 0 };
    for (const t of transactions()) {
      if (monthKey(t.ts) !== month) continue;
      const v = toInr(t.amount, t.currency, dayKey(t.ts));
      if (t.type === 'expense' || t.type === 'refund') {
        out.byClass[classOf(t)] += t.type === 'refund' ? -v : v;
        if (inBudget(t)) out.budgeted += t.type === 'refund' ? -v : v;
        else { out.outside += t.type === 'refund' ? -v : v; if (t.type === 'expense') out.outsideCount++; }
      }
      if (t.type === 'expense') {
        out.spent += v; out.count++;
        out.byCat[t.category] = (out.byCat[t.category] || 0) + v;
        const k = t.category + '/' + t.subcategory;
        out.bySub[k] = (out.bySub[k] || 0) + v;
      } else if (t.type === 'refund') {
        // Money back for an earlier expense: spending in that category falls; it is not income.
        out.spent -= v;
        out.byCat[t.category] = (out.byCat[t.category] || 0) - v;
        const k = t.category + '/' + t.subcategory;
        out.bySub[k] = (out.bySub[k] || 0) - v;
      } else if (t.type === 'income') { out.income += v; out.earned += v; }
      // A business cost: money out that earning the income took. Income falls; it is not spending.
      else if (t.type === 'cost') { out.income -= v; out.costs += v; }
    }
    return out;
  });
}

// The `n` months that end with `month`, oldest first.
export const spanMonths = (month, n) => Array.from({ length: n }, (_, i) => shiftMonth(month, i - n + 1));
// monthStats added up over several months: what Insights reads for three months or a year.
export function spanStats(months) {
  return cached('span:' + months.join(','), () => {
    const out = { spent: 0, count: 0, byCat: {}, bySub: {}, byClass: { need: 0, want: 0, '': 0 } };
    for (const m of months) {
      const x = monthStats(m);
      out.spent += x.spent; out.count += x.count;
      for (const k of Object.keys(x.byCat)) out.byCat[k] = (out.byCat[k] || 0) + x.byCat[k];
      for (const k of Object.keys(x.bySub)) out.bySub[k] = (out.bySub[k] || 0) + x.bySub[k];
      for (const k of Object.keys(x.byClass)) out.byClass[k] += x.byClass[k];
    }
    return out;
  });
}
// The day of the earliest entry, or today when there is none.
export function firstDay() {
  return cached('firstday', () => transactions().reduce((min, t) => { const d = dayKey(t.ts); return d < min ? d : min; }, today()));
}
// Several months may be given where one is expected, as a list.
const monthSet = (m) => new Set(Array.isArray(m) ? m : [m]);
const monthsKey = (m) => (Array.isArray(m) ? m.join(',') : m);

// The same sums over any stretch of days (both ends included), with its largest expense.
export function rangeStats(from, to) {
  return cached(`range:${from}:${to}`, () => {
    const out = { spent: 0, income: 0, earned: 0, costs: 0, count: 0, outsideCount: 0, largest: null };
    for (const t of transactions()) {
      const d = dayKey(t.ts);
      if (d < from || d > to) continue;
      const v = toInr(t.amount, t.currency, d);
      if (t.type === 'expense') { out.spent += v; out.count++; if (!inBudget(t)) out.outsideCount++; if (!out.largest || v > out.largest.value) out.largest = { t, value: v }; }
      else if (t.type === 'refund') out.spent -= v;
      else if (t.type === 'income') { out.income += v; out.earned += v; }
      else if (t.type === 'cost') { out.income -= v; out.costs += v; }
    }
    return out;
  });
}
// Each day of a stretch, with what was spent on it.
export function daysBetween(from, to) {
  const t = today(), out = [];
  for (let day = from; day <= to && out.length < 400; day = addDays(day, 1)) out.push({ day, future: day > t, ...dayStats(day) });
  return out;
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export const currentMonth = () => monthKey(isoLocal(new Date()));
export const daysInMonth = (month) => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };

// End-of-month net worth for the last `n` months (the current month is valued today).
export function netWorthSeries(n) {
  return cached('series:' + n, () => {
    const now = currentMonth();
    const txs = transactions();
    const first = txs.length ? monthKey(txs[txs.length - 1].ts) : now;
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const m = shiftMonth(now, -i);
      if (m < first) continue;
      const until = i === 0 ? '' : `${m}-${pad(daysInMonth(m))}T23:59`;
      const nw = netWorth(until);
      out.push({ month: m, total: nw.total, usdInInr: nw.usdInInr });
    }
    return out;
  });
}

// What a person-account row means in words, from the two accounts involved.
export function describe(t) {
  if (t.type !== 'transfer') return null;
  const from = account(t.account), to = account(t.to_account);
  if (to && to.kind === 'receivable') return { kind: 'people', label: 'Lent to ' + to.name, person: to };
  if (from && from.kind === 'receivable') return { kind: 'people', label: from.name + ' repaid you', person: from };
  if (from && from.kind === 'payable') return { kind: 'people', label: 'Borrowed from ' + from.name, person: from };
  if (to && to.kind === 'payable') return { kind: 'people', label: 'Repaid ' + to.name, person: to };
  return { kind: 'transfer', label: (from ? from.name : '?') + ' → ' + (to ? to.name : '?') };
}

export function allTags() {
  const counts = {};
  for (const t of transactions()) for (const tag of (t.tags || '').split(',').filter(Boolean)) counts[tag] = (counts[tag] || 0) + 1;
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

// The ledger tab as CSV text, columns in schema order.
export function ledgerCsv() {
  const cols = ['id', 'ts', 'type', 'amount', 'currency', 'account', 'to_account', 'to_amount', 'category', 'subcategory', 'note', 'tags', 'source', 'updated_at', 'deleted', 'place', 'flag', 'class', 'bundle', 'budget', 'sub'];
  const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(','), ...state.ledger.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}

// ---- series for the widgets ---------------------------------------------

const dateOf = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
export const dayStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => dayStr(new Date());
export const addDays = (day, n) => { const d = dateOf(day); d.setDate(d.getDate() + n); return dayStr(d); };
export const weekdayOf = (day) => (dateOf(day).getDay() + 6) % 7; // Monday = 0

function spendingByDay() {
  return cached('days', () => {
    const m = new Map();
    for (const t of transactions()) {
      if (t.type !== 'expense' && t.type !== 'refund') continue;
      const k = dayKey(t.ts);
      const e = m.get(k) || { spent: 0, count: 0, budgeted: 0 };
      const v = toInr(t.amount, t.currency, k);
      if (inBudget(t)) e.budgeted += t.type === 'refund' ? -v : v;   // what the budget's pace line follows
      if (t.type === 'expense') { e.spent += v; e.count++; }
      m.set(k, e);
    }
    return m;
  });
}
export const dayStats = (day) => spendingByDay().get(day) || { spent: 0, count: 0, budgeted: 0 };

// The last `n` days, oldest first, ending today.
export function recentDays(n) {
  const t = today();
  return Array.from({ length: n }, (_, i) => { const day = addDays(t, i - n + 1); return { day, ...dayStats(day) }; });
}

// Every day of a month; days after today are marked `future`.
export function monthDays(month) {
  const t = today();
  return Array.from({ length: daysInMonth(month) }, (_, i) => { const day = `${month}-${pad(i + 1)}`; return { day, future: day > t, ...dayStats(day) }; });
}

// Average spend for each weekday (Monday first) over the last `span` days.
export function weekdayAverages(span = 84) {
  const sums = Array(7).fill(0), counts = Array(7).fill(0), t = today();
  for (let i = 0; i < span; i++) { const day = addDays(t, -i); const w = weekdayOf(day); sums[w] += dayStats(day).spent; counts[w]++; }
  return sums.map((s, i) => (counts[i] ? s / counts[i] : 0));
}

// Spending in a month (or a list of months) split by the time of day it happened.
export function dayparts(month) {
  return cached('parts:' + monthsKey(month), () => {
    const has = monthSet(month);
    const parts = [
      { label: 'Morning', hint: '5am to noon', from: 5, to: 12, total: 0, count: 0 },
      { label: 'Afternoon', hint: 'noon to 5pm', from: 12, to: 17, total: 0, count: 0 },
      { label: 'Evening', hint: '5pm to 10pm', from: 17, to: 22, total: 0, count: 0 },
      { label: 'Night', hint: '10pm to 5am', from: 22, to: 29, total: 0, count: 0 },
    ];
    for (const t of transactions()) {
      if (t.type !== 'expense' || !has.has(monthKey(t.ts))) continue;
      let h = Number(t.ts.slice(11, 13)); if (h < 5) h += 24;
      const p = parts.find((x) => h >= x.from && h < x.to);
      p.total += toInr(t.amount, t.currency, dayKey(t.ts)); p.count++;
    }
    return parts;
  });
}

// What a goal counts: its category and sub-category, need or want, and words.
export const goalScope = (g) => ({ category: g.category, subcategory: g.subcategory, word: g.word, class: g.class, match: g.match });
export const scopeWords = (list) => String(list || '').split(',').map((w) => w.trim()).filter(Boolean);
// The words are a list ("coffee, cappuccino, latte"): any one is enough. Each is looked for at
// the start of a word in the note, the place and the tags, so "tea" finds "teas" and "Tea
// stall" but not "steak".
const wordTests = new Map();
function wordTest(list) {
  if (!wordTests.has(list)) {
    const ws = scopeWords(list).map((w) => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    wordTests.set(list, ws.length ? new RegExp('(^|[^\\p{L}\\p{N}])(' + ws.join('|') + ')', 'iu') : null);
  }
  return wordTests.get(list);
}
// Does an expense fall inside a goal's scope? Category and words must both hold, unless the
// goal says either is enough (`match` any). Need or want always applies.
export function inScope(t, scope) {
  if (scope.class && classOf(t) !== scope.class) return false;
  const re = scope.word ? wordTest(scope.word) : null;
  const inCat = (!scope.category || t.category === scope.category) && (!scope.subcategory || t.subcategory === scope.subcategory);
  const inWord = !re || re.test(`${t.note || ''} ${t.place || ''} ${t.tags || ''}`);
  return scope.match === 'any' && scope.category && re ? inCat || inWord : inCat && inWord;
}
// The entries a goal adds up, and what each counts for: spending less refunds, or for an
// earning goal income less business costs. Activity lists exactly these.
export function goalCounts(g, t) {
  if (g.kind === 'earn') return t.type === 'income' ? 1 : t.type === 'cost' ? -1 : 0;
  return (t.type === 'expense' || t.type === 'refund') && inScope(t, goalScope(g)) ? (t.type === 'refund' ? -1 : 1) : 0;
}

// Spending between two days (inclusive): the total, a count, and both again per 'category/sub-category'.
// `budgetOnly` keeps to what the monthly budget counts (no one-offs, trips or left-out categories).
export function spendBetween(from, to, budgetOnly) {
  return cached(`win:${from}:${to}:${budgetOnly ? 'b' : ''}`, () => {
    const by = new Map();
    let total = 0, count = 0;
    for (const t of transactions()) {
      if (t.type !== 'expense' && t.type !== 'refund') continue;
      if (budgetOnly && !inBudget(t)) continue;
      const d = dayKey(t.ts);
      if (d < from || d > to) continue;
      const back = t.type === 'refund';
      const v = toInr(t.amount, t.currency, d) * (back ? -1 : 1);
      total += v; if (!back) count++;
      const k = t.category + '/' + t.subcategory;
      const e = by.get(k) || { total: 0, count: 0 };
      e.total += v; if (!back) e.count++;
      by.set(k, e);
    }
    return { total, count, by };
  });
}

// Spending inside a scope for each day between two days: Map of day to rupees.
export function scopedByDay(scope, from, to) {
  const out = new Map();
  for (const t of transactions()) {
    if ((t.type !== 'expense' && t.type !== 'refund') || !inScope(t, scope)) continue;
    const d = dayKey(t.ts);
    if (d < from || d > to) continue;
    out.set(d, (out.get(d) || 0) + toInr(t.amount, t.currency, d) * (t.type === 'refund' ? -1 : 1));
  }
  return out;
}

// What the money went on, grouped by the note written on each expense.
export function topNotes(month, n = 5) {
  return cached(`notes:${monthsKey(month)}:${n}`, () => {
    const m = new Map(), has = monthSet(month);
    for (const t of transactions()) {
      if (t.type !== 'expense' || !has.has(monthKey(t.ts))) continue;
      const c = category(t.category);
      const label = t.note || (c ? c.name : 'Other');
      const e = m.get(label) || { label, total: 0, count: 0, color: c ? c.color : '' };
      e.total += toInr(t.amount, t.currency, dayKey(t.ts)); e.count++;
      m.set(label, e);
    }
    return [...m.values()].sort((a, b) => b.total - a.total).slice(0, n);
  });
}

// Spending in a month counting only days 1..upto: for like-for-like comparisons.
export function statsThrough(month, upto) {
  return cached(`thru:${month}:${upto}`, () => {
    const out = { spent: 0, byCat: {} };
    for (const t of transactions()) {
      if ((t.type !== 'expense' && t.type !== 'refund') || monthKey(t.ts) !== month || Number(t.ts.slice(8, 10)) > upto) continue;
      const v = toInr(t.amount, t.currency, dayKey(t.ts)) * (t.type === 'refund' ? -1 : 1);
      out.spent += v; out.byCat[t.category] = (out.byCat[t.category] || 0) + v;
    }
    return out;
  });
}

export function largestExpense(month) {
  let best = null, bestV = 0;
  for (const t of transactions()) {
    if (t.type !== 'expense' || monthKey(t.ts) !== month) continue;
    const v = toInr(t.amount, t.currency, dayKey(t.ts));
    if (v > bestV) { best = t; bestV = v; }
  }
  return best && { t: best, value: bestV };
}

// Net worth at the end of every day from the day before the first transaction
// to today, split by where it sits. Dollars are valued at each day's rate.
export function netWorthDaily() {
  return cached('nwdaily', () => {
    const txs = inOrder();
    const last = today();
    const first = txs.length ? addDays(dayKey(txs[0].ts), -1) : last;
    const bal = {};
    for (const a of state.accounts) bal[a.id] = a.opening || 0;
    const out = [];
    let i = 0;
    for (let day = first; day <= last; day = addDays(day, 1)) {
      for (; i < txs.length && dayKey(txs[i].ts) <= day; i++) {
        apply(bal, txs[i]);
      }
      const rate = rateOn(day);
      const p = { day, cash: 0, usd: 0, inv: 0, owed: 0, owe: 0 };
      for (const a of state.accounts) {
        const v = a.currency === 'USD' ? bal[a.id] * rate : bal[a.id];
        if (a.kind === 'receivable') p.owed += v;
        else if (a.kind === 'payable') p.owe -= v;
        else if (a.kind === 'investment') p.inv += v;
        else if (a.currency === 'USD') p.usd += v;
        else p.cash += v;
      }
      p.total = p.cash + p.usd + p.inv + p.owed - p.owe;
      out.push(p);
    }
    return out;
  });
}

// How much each account's balance moved since the end of last month, in its own currency.
export function accountChanges() {
  return cached('acctchange', () => {
    const prev = shiftMonth(currentMonth(), -1);
    const then = balances(`${prev}-${pad(daysInMonth(prev))}T23:59`), now = balances();
    const out = {};
    for (const a of state.accounts) out[a.id] = (now[a.id] || 0) - (then[a.id] || 0);
    return out;
  });
}
