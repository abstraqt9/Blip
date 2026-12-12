// Data layer. Every table here mirrors one tab of the Google Sheet schema
// (see SCHEMA.md): the app only ever appends rows to `ledger`; edits and
// deletes are new rows with the same id, and the newest row per id wins.

import { seed } from './seed.js';

const KEY = 'finance-tracker.v1';
const listeners = new Set();
let state = null;
let version = 0;
const memo = new Map();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.ledger) && Array.isArray(s.accounts)) return s;
    }
  } catch (e) { /* storage unavailable: run in memory */ }
  return null;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* in-memory only */ }
}

function changed() {
  version++;
  memo.clear();
  save();
  listeners.forEach((fn) => fn());
}

export function init() {
  state = load();
  if (!state) { state = seed(new Date()); save(); }
}

export function resetToSample() {
  state = seed(new Date());
  changed();
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getVersion() { return version; }

function cached(key, fn) {
  if (!memo.has(key)) memo.set(key, fn());
  return memo.get(key);
}

export const newId = () => Math.random().toString(36).slice(2, 10);
const pad = (n) => String(n).padStart(2, '0');
export const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const monthKey = (ts) => ts.slice(0, 7);
export const dayKey = (ts) => ts.slice(0, 10);

// ---- reference tables -------------------------------------------------

export const accounts = () => state.accounts.filter((a) => !a.archived);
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

// ---- exchange rate ----------------------------------------------------

export function rateOn(date) {
  const rs = state.rates;
  let r = rs[0].usd_inr;
  for (const x of rs) { if (x.date <= date) r = x.usd_inr; else break; }
  return r;
}
export const rateNow = () => state.rates[state.rates.length - 1].usd_inr;
export const toInr = (amount, currency, date) => currency === 'USD' ? amount * (date ? rateOn(date) : rateNow()) : amount;

export function setRateToday(value) {
  const today = dayKey(isoLocal(new Date()));
  const last = state.rates[state.rates.length - 1];
  if (last.date === today) last.usd_inr = value; else state.rates.push({ date: today, usd_inr: value });
  changed();
}

// ---- ledger (append-only) ---------------------------------------------

export function transactions() {
  return cached('tx', () => {
    const latest = new Map();
    for (const row of state.ledger) latest.set(row.id, row);
    return [...latest.values()].filter((r) => !r.deleted).sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));
  });
}

export const ledgerRowCount = () => state.ledger.length;

export function saveTransaction(tx) {
  const now = isoLocal(new Date());
  const row = {
    id: tx.id || newId(), ts: tx.ts, type: tx.type, amount: tx.amount, currency: tx.currency,
    account: tx.account, to_account: tx.to_account || '', to_amount: tx.to_amount || '',
    category: tx.category || '', subcategory: tx.subcategory || '', note: tx.note || '',
    tags: tx.tags || '', source: 'app', updated_at: now, deleted: false,
  };
  state.ledger.push(row);
  changed();
  return row;
}

export function deleteTransaction(id) {
  const cur = transactions().find((t) => t.id === id);
  if (!cur) return;
  state.ledger.push({ ...cur, updated_at: isoLocal(new Date()), deleted: true });
  changed();
}

// ---- reference edits --------------------------------------------------

const slug = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || newId();

export function addAccount({ name, kind, currency, opening }) {
  let id = slug(name);
  while (state.accounts.some((a) => a.id === id)) id += '-' + newId().slice(0, 3);
  const a = { id, name: name.trim(), kind, currency, opening: Number(opening) || 0, archived: false };
  state.accounts.push(a);
  changed();
  return a;
}

export function addCategory({ name, parent, type }) {
  let id = slug(name);
  while (state.categories.some((c) => c.id === id && (c.parent || '') === (parent || ''))) id += '-' + newId().slice(0, 3);
  const palette = ['#FF9153', '#4FD1C5', '#7DB0FF', '#B79CFF', '#F78FB3', '#E5C852', '#8FD694', '#F2A6FF'];
  const color = parent ? '' : palette[categories().length % palette.length];
  const c = { id, name: name.trim(), parent: parent || '', type, color };
  state.categories.push(c);
  changed();
  return c;
}

export function renameCategory(cat, name) { cat.name = name.trim(); changed(); }

export function setBudget(cat, amount) {
  const b = state.budgets.find((x) => x.category === cat);
  if (b) b.amount = amount; else state.budgets.push({ category: cat, amount });
  changed();
}

// ---- derived numbers --------------------------------------------------

// Balance of every account in its own currency, counting rows up to `until`.
export function balances(until) {
  return cached('bal:' + (until || ''), () => {
    const bal = {};
    for (const a of state.accounts) bal[a.id] = a.opening || 0;
    for (const t of transactions()) {
      if (until && t.ts > until) continue;
      if (t.type === 'expense') bal[t.account] -= t.amount;
      else if (t.type === 'income') bal[t.account] += t.amount;
      else if (t.type === 'transfer') {
        bal[t.account] -= t.amount;
        bal[t.to_account] += (t.to_amount === '' ? t.amount : Number(t.to_amount));
      }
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
    const out = { spent: 0, income: 0, byCat: {}, bySub: {}, count: 0 };
    for (const t of transactions()) {
      if (monthKey(t.ts) !== month) continue;
      const v = toInr(t.amount, t.currency, dayKey(t.ts));
      if (t.type === 'expense') {
        out.spent += v; out.count++;
        out.byCat[t.category] = (out.byCat[t.category] || 0) + v;
        const k = t.category + '/' + t.subcategory;
        out.bySub[k] = (out.bySub[k] || 0) + v;
      } else if (t.type === 'income') out.income += v;
    }
    return out;
  });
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
    const first = transactions().length ? monthKey(transactions()[transactions().length - 1].ts) : now;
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

// One tab of the sheet as CSV text, columns in schema order.
export function ledgerCsv() {
  const cols = ['id', 'ts', 'type', 'amount', 'currency', 'account', 'to_account', 'to_amount', 'category', 'subcategory', 'note', 'tags', 'source', 'updated_at', 'deleted'];
  const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(','), ...state.ledger.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}
