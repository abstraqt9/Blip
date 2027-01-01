// What Blip notices: a short, ranked list of things worth knowing about recent
// spending, and how each of the owner's goals is going.
//
// Everything here is arithmetic on the ledger, so it is instant, works offline
// and is the same every time. Each notice carries the numbers behind it.
// Comparisons are like for like: this month to today against the same days of
// the previous three months, or the last 30 days against the 90 before.

import * as S from './store.js';
import * as F from './format.js';

const pad = (n) => String(n).padStart(2, '0');
const monthStart = (month) => `${month}-01`;
const monthDay = (month, day) => `${month}-${pad(Math.min(day, S.daysInMonth(month)))}`;

function labelFor(key) {
  const [cat, sub] = key.split('/');
  const c = S.category(cat), s = sub && S.subcategory(cat, sub);
  return { name: (s || c || { name: 'Other' }).name, icon: (s && s.icon) || (c && c.icon) || '', q: (s || c || { name: '' }).name };
}

const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

// This period's spending per sub-category beside the same stretch of each of the three periods before.
// From the 7th on, a period is the month up to today's date; before that, a run of 30 days.
// `budgetOnly` compares only what the monthly budget counts, for anything said about the budget.
function compare(budgetOnly) {
  const today = S.today();
  const month = S.currentMonth();
  const dom = Number(today.slice(8));
  const early = dom < 7;
  const cur = early ? S.spendBetween(S.addDays(today, -29), today, budgetOnly) : S.spendBetween(monthStart(month), today, budgetOnly);
  const wins = [1, 2, 3].map((k) => {
    if (early) return S.spendBetween(S.addDays(today, -29 - 30 * k), S.addDays(today, -30 * k), budgetOnly);
    const m = S.shiftMonth(month, -k);
    return S.spendBetween(monthStart(m), monthDay(m, dom), budgetOnly);
  });
  const keys = new Set(cur.by.keys());
  wins.forEach((w) => w.by.forEach((v, k) => keys.add(k)));
  const moves = [...keys].map((key) => {
    const now = cur.by.get(key) || { total: 0, count: 0 };
    const past = wins.map((w) => w.by.get(key) || { total: 0, count: 0 });
    const base = past.reduce((t, x) => t + x.total, 0) / 3;
    return {
      key, now: now.total, count: now.count, base, diff: now.total - base,
      months: past.filter((x) => x.total > 0).length,           // how many of the three earlier periods had any
      usualCount: past.reduce((t, x) => t + x.count, 0) / 3,
      high: Math.max(...past.map((x) => x.total)), low: Math.min(...past.map((x) => x.total)),
    };
  });
  return { moves, when: early ? 'in the last 30 days' : 'so far this month', by: early ? 'over 30 days' : `by the ${ordinal(dom)}` };
}

// ---- goals ----------------------------------------------------------------

// How one goal is going: 'ahead', 'level' or 'behind', a line of evidence, and a share for a bar.
export function goalStatus(g) {
  const today = S.today();
  const month = S.currentMonth();
  const dom = Number(today.slice(8));
  const scope = S.goalScope(g);
  const sum = (m) => { let t = 0; m.forEach((v) => { t += v; }); return t; };

  if (g.kind === 'earn') {
    // Income arrives in lumps, so being behind an even pace mid-month means little: only call it late on.
    // Measured after business costs (the owner's choice): what the work brought in, not what was billed.
    const ms = S.monthStats(month), got = ms.income, daysIn = S.daysInMonth(month);
    const after = ms.costs > 0 ? ` after ${F.rupees(ms.costs)} costs` : '';
    const state = got >= g.limit ? 'ahead' : dom >= 22 && got < 0.75 * g.limit ? 'behind' : 'level';
    return { state, share: Math.min(1, got / g.limit), mark: dom / daysIn, amount: Math.max(0, g.limit - got), earn: true,
      line: got >= g.limit ? `${F.rupees(got)} earned this month${after}, ${F.rupees(got - g.limit)} past the goal` : `${F.rupees(got)} of ${F.rupees(g.limit)} earned this month${after}, ${F.rupees(g.limit - got)} to go` };
  }

  if (g.kind === 'less') {
    const cur = sum(S.scopedByDay(scope, monthStart(month), today));
    let usual = 0;
    for (let k = 1; k <= 3; k++) { const m = S.shiftMonth(month, -k); usual += sum(S.scopedByDay(scope, monthStart(m), monthDay(m, dom))) / 3; }
    const diff = cur - usual;
    const state = usual < 1 ? 'level' : diff <= -0.1 * usual ? 'ahead' : diff <= 0.05 * usual ? 'level' : 'behind';
    const line = usual < 1 ? `${F.rupees(cur)} so far this month; nothing earlier to compare with`
      : `${F.rupees(cur)} so far this month, ${Math.abs(diff) < 1 ? 'the same as' : F.rupees(Math.abs(diff)) + (diff > 0 ? ' more than' : ' less than')} usual by now`;
    return { state, line, share: usual > 0 ? Math.min(1.5, cur / usual) / 1.5 : 0, mark: 1 / 1.5, amount: Math.max(0, diff) };
  }
  if (g.period === 'day') {
    const byDay = S.scopedByDay(scope, monthStart(month), today);
    let days = 0, ok = 0;
    for (let d = 1; d <= dom; d++) {
      const day = `${month}-${pad(d)}`;
      if (g.days === 'weekdays' && S.weekdayOf(day) > 4) continue;
      days++;
      if ((byDay.get(day) || 0) <= g.limit) ok++;
    }
    const share = days ? ok / days : 1;
    return { state: share >= 0.7 ? (share >= 0.9 ? 'ahead' : 'level') : 'behind', share, mark: 0.7, amount: (days - ok) * g.limit,
      line: `${ok} of ${days} ${g.days === 'weekdays' ? 'weekdays' : 'days'} under ${F.rupees(g.limit)} this month` };
  }
  const from = g.period === 'week' ? S.addDays(today, -S.weekdayOf(today)) : monthStart(month);
  const total = sum(S.scopedByDay(scope, from, today));
  const span = g.period === 'week' ? 7 : S.daysInMonth(month);
  const gone = g.period === 'week' ? S.weekdayOf(today) + 1 : dom;
  const state = total > g.limit ? 'behind' : total > g.limit * (gone / span) * 1.15 ? 'level' : 'ahead';
  return { state, share: Math.min(1, total / g.limit), mark: gone / span, amount: Math.max(0, total - g.limit),
    line: `${F.rupees(total)} of ${F.rupees(g.limit)} this ${g.period}${total > g.limit ? `, ${F.rupees(total - g.limit)} over` : ''}` };
}

// The limits that sit inside a month: goals that cap one kind of spending per month. For each,
// what was spent in that month. A cap on all spending is the month's budget itself, so it is left out.
export function monthLimits(month) {
  const to = month === S.currentMonth() ? S.today() : `${month}-${pad(S.daysInMonth(month))}`;
  return S.goals().filter((g) => g.kind === 'cap' && g.period === 'month' && g.limit > 0 && (g.category || g.word || g.class)).map((g) => {
    let spent = 0;
    S.scopedByDay(S.goalScope(g), monthStart(month), to).forEach((v) => { spent += v; });
    const c = g.category && S.category(g.category), sub = g.subcategory && S.subcategory(g.category, g.subcategory);
    return { goal: g, label: scopeLabel(g), icon: (sub && sub.icon) || (c && c.icon) || '', spent, limit: g.limit };
  });
}

// What a scope usually costs in a month: the average of the last three whole months.
export function usualMonth(scope) {
  let total = 0;
  for (let k = 1; k <= 3; k++) { const m = S.shiftMonth(S.currentMonth(), -k); S.scopedByDay(scope, monthStart(m), `${m}-${pad(S.daysInMonth(m))}`).forEach((v) => { total += v; }); }
  return total / 3;
}

// A goal said in words, for when the owner sets the rule and writes no sentence.
export function goalText(g) {
  const money = F.rupees(Number(g.limit) || 0);
  if (g.kind === 'earn') return `Earn ${money} a month`;
  const what = scopeLabel(g), all = what === 'All spending';
  if (g.kind === 'less') return all ? 'Spend less than usual' : `Spend less on ${what}`;
  if (g.period === 'day') return `${all ? 'Spend' : what} under ${money} on most ${g.days === 'weekdays' ? 'weekdays' : 'days'}`;
  return `Keep ${all ? 'spending' : what} under ${money} a ${g.period}`;
}

// ---- notices --------------------------------------------------------------

// Each notice: { id, tone: 'warn' | 'good' | 'note', tag, icon, title, body, facts: [[label, value]], q, href, weight }
export function notices() {
  const out = [];
  const today = S.today();
  const month = S.currentMonth();
  const dom = Number(today.slice(8));
  const daysIn = S.daysInMonth(month);
  const stats = S.monthStats(month);
  const { moves, when, by } = compare();
  const bucket = (x, step) => Math.floor(Math.abs(x) / step);

  // A habit running above or below usual. To count as a habit and not a one-off or a bill that
  // moved date, it needs several expenses, a clear margin, and to beat each of the last three periods.
  const margin = (m) => Math.max(300, 0.3 * m.base);
  const ups = moves.filter((m) => m.count >= 3 && m.diff >= margin(m) && m.now > m.high).sort((a, b) => b.diff - a.diff);
  const downs = moves.filter((m) => dom >= 10 && m.months === 3 && m.usualCount >= 3 && -m.diff >= margin(m) && m.now < m.low).sort((a, b) => a.diff - b.diff);
  // What is pushing the budget: the largest jump among the things the budget counts. An expense left
  // out of the budget (a one-off, a trip) must not be named as the reason the budget is over.
  const driver = compare(true).moves.filter((m) => m.diff > 0).sort((a, b) => b.diff - a.diff)[0];
  // A goal on exactly one sub-category already reports on it; do not say the same thing twice.
  const held = new Set(S.goals().filter((g) => g.category && g.subcategory && !g.word && !g.class).map((g) => `${g.category}/${g.subcategory}`));
  ups.filter((m) => !held.has(m.key)).slice(0, 2).forEach((m) => {
    const l = labelFor(m.key);
    out.push({
      id: `up:${m.key}:${month}:${bucket(m.diff, 500)}`, tone: 'warn', tag: 'Trend', icon: l.icon, q: l.q, weight: 3e6 + m.diff,
      title: m.base < 1 ? `${l.name} is new: ${F.rupees(m.now)} ${when}` : `${l.name} is running ${F.rupees(m.diff)} above usual`,
      body: `${F.rupees(m.now)} ${when} across ${F.count(m.count, 'expense')}. ${m.base < 1 ? 'There was nothing here in the three months before.' : `You usually spend about ${F.rupees(m.base)} ${by}, and this is more than in any of the last three months.`}`,
      facts: [['Now', F.rupees(m.now)], ['Usual', F.rupees(m.base)], ['Extra', F.rupees(m.diff, { sign: 'always' })]],
    });
  });
  downs.filter((m) => !held.has(m.key)).slice(0, 1).forEach((m) => {
    const l = labelFor(m.key);
    out.push({
      id: `down:${m.key}:${month}:${bucket(m.diff, 500)}`, tone: 'good', tag: 'Trend', icon: l.icon, q: l.q, weight: -m.diff,
      title: `${l.name} is ${F.rupees(-m.diff)} below usual`,
      body: `${F.rupees(m.now)} ${when}, against about ${F.rupees(m.base)} ${by}. That is less than in any of the last three months.`,
      facts: [['Now', F.rupees(m.now)], ['Usual', F.rupees(m.base)], ['Saved', F.rupees(-m.diff)]],
    });
  });

  // Within one category, money shifting from one sub-category to another.
  const recent = S.spendBetween(S.addDays(today, -29), today), before = S.spendBetween(S.addDays(today, -119), S.addDays(today, -30));
  let shift = null;
  for (const c of S.categories('expense')) {
    const subs = S.subcategories(c.id);
    if (subs.length < 2) continue;
    const tot = (w, f) => subs.reduce((s, x) => s + ((w.by.get(`${c.id}/${x.id}`) || {})[f] || 0), 0);
    const tNow = tot(recent, 'total'), tBefore = tot(before, 'total');
    if (tNow < 600 || tBefore < 600 || tot(recent, 'count') < 6 || tot(before, 'count') < 12) continue;
    for (const x of subs) {
      const nowV = (recent.by.get(`${c.id}/${x.id}`) || {}).total || 0, beforeV = (before.by.get(`${c.id}/${x.id}`) || {}).total || 0;
      const d = nowV / tNow - beforeV / tBefore;
      if (d >= 0.15 && nowV >= 400 && (!shift || d > shift.d)) shift = { c, x, d, nowShare: nowV / tNow, beforeShare: beforeV / tBefore, nowV };
    }
  }
  if (shift) {
    out.push({
      id: `shift:${shift.c.id}/${shift.x.id}:${month}:${Math.round(shift.nowShare * 10)}`, tone: 'note', tag: 'Shift', icon: shift.x.icon || shift.c.icon, q: shift.x.name, weight: 1e6 + shift.nowV,
      title: `More of your ${shift.c.name.toLowerCase()} money is going on ${shift.x.name.toLowerCase()}`,
      body: `${shift.x.name} is ${F.percent(shift.nowShare)} of ${shift.c.name.toLowerCase()} spending in the last 30 days, up from ${F.percent(shift.beforeShare)} over the three months before.`,
      facts: [['Last 30 days', F.percent(shift.nowShare)], ['Before', F.percent(shift.beforeShare)], ['Spent', F.rupees(shift.nowV)]],
    });
  }

  // The month's budget against an even pace, and category budgets close to their limit.
  const budget = S.budgetFor('*'), counted = stats.budgeted;
  if (budget > 0) {
    const share = dom / daysIn, over = counted - budget * share, left = budget - counted, daysLeft = daysIn - dom + 1;
    const why = driver && labelFor(driver.key);
    if (left < 0) {
      out.push({ id: `budget:over:${month}:${bucket(left, 1000)}`, tone: 'warn', tag: 'Budget', icon: '', href: '#budgets', weight: 5e6 - left,
        title: `Over this month's budget by ${F.rupees(-left)}`,
        body: `${F.rupees(counted)} spent against ${F.rupees(budget)}, with ${F.count(daysLeft, 'day')} to go.${why ? ` ${why.name} is the biggest reason.` : ''}`,
        facts: [['Spent', F.rupees(counted)], ['Budget', F.rupees(budget)], ['Over', F.rupees(-left)]] });
    } else if (over > 0.08 * budget) {
      out.push({ id: `budget:pace:${month}:${bucket(over, 1000)}`, tone: 'warn', tag: 'Budget', icon: '', href: '#budgets', weight: 4e6 + over,
        title: `${F.rupees(over)} ahead of an even pace this month`,
        body: `${F.rupees(left)} is left for ${F.count(daysLeft, 'day')}: about ${F.rupees(left / daysLeft)} a day keeps you inside the budget.${why ? ` ${why.name} is ${F.rupees(driver.diff)} above its usual, the largest jump.` : ''}`,
        facts: [['Spent', F.rupees(counted)], ['Even pace', F.rupees(budget * share)], ['A day from here', F.rupees(left / daysLeft)]] });
    } else if (dom >= 10 && -over > 0.1 * budget) {
      out.push({ id: `budget:under:${month}:${bucket(over, 1000)}`, tone: 'good', tag: 'Budget', icon: '', href: '#budgets', weight: -over,
        title: `${F.rupees(-over)} under an even pace this month`,
        body: `${F.rupees(counted)} spent by day ${dom}; an even pace would be ${F.rupees(budget * share)}.`,
        facts: [['Spent', F.rupees(counted)], ['Even pace', F.rupees(budget * share)], ['Left', F.rupees(left)]] });
    }
  }

  // Goals that are slipping, and goals going well.
  for (const g of S.goals()) {
    const st = goalStatus(g);
    if (st.state === 'behind') out.push({ id: `goal:${g.id}:${month}:behind:${bucket(st.amount, 500)}`, tone: 'warn', tag: 'Goal', icon: '', href: '#home', weight: 3.2e6 + st.amount,
      title: st.earn ? `Behind on “${g.text}”` : `Slipping on “${g.text}”`, body: st.line.charAt(0).toUpperCase() + st.line.slice(1) + '.', facts: [] });
    // A month's limit nearly used while still running ahead of an even pace.
    else if (g.kind === 'cap' && g.period === 'month' && st.state === 'level' && st.share >= 0.85 && dom / daysIn <= 0.9) out.push({ id: `goal:${g.id}:${month}:near`, tone: 'warn', tag: 'Goal', icon: '', href: '#budgets', weight: 3.4e6 + st.share,
      title: `Nearly at the limit on “${g.text}”`, body: `${st.line.charAt(0).toUpperCase() + st.line.slice(1)}, with ${F.count(daysIn - dom + 1, 'day')} left in the month.`, facts: [] });
    else if (st.state === 'ahead' && dom >= 7) out.push({ id: `goal:${g.id}:${month}:ahead`, tone: 'good', tag: 'Goal', icon: '', href: '#home', weight: 500,
      title: st.earn ? `Reached: “${g.text}”` : `On track with “${g.text}”`, body: st.line.charAt(0).toUpperCase() + st.line.slice(1) + '.', facts: [] });
  }

  // A single large expense: the biggest of the last week, and, while a monthly budget is set, the
  // biggest this month that the budget still counts (a one-off is worth a decision all month).
  const amounts = [];
  const hasBudget = S.budgetFor('*') > 0;
  let big = null, bigCounted = null;
  for (const t of S.transactions()) {
    if (t.type !== 'expense') continue;
    const v = S.toInr(t.amount, t.currency, S.dayKey(t.ts));
    if (S.dayKey(t.ts) >= S.addDays(today, -89)) amounts.push(v);
    if (S.dayKey(t.ts) >= S.addDays(today, -6) && (!big || v > big.v)) big = { t, v };
    if (hasBudget && S.monthKey(t.ts) === month && S.inBudget(t) && (!bigCounted || v > bigCounted.v)) bigCounted = { t, v };
  }
  amounts.sort((a, b) => a - b);
  const median = amounts.length ? amounts[Math.floor(amounts.length / 2)] : 0;
  for (const one of [big, bigCounted && (!big || bigCounted.t.id !== big.t.id) ? bigCounted : null]) {
    if (!one || one.v < Math.max(2000, 8 * median)) continue;
    const l = labelFor(one.t.category + '/' + one.t.subcategory);
    const counts = hasBudget && S.inBudget(one.t) && S.monthKey(one.t.ts) === month;
    out.push({ id: `big:${one.t.id}`, tone: 'note', tag: 'One-off', icon: l.icon, q: one.t.note || l.q, weight: (counts ? 4.5e6 : 1e6) + one.v / 10, leaveOut: counts ? one.t.id : '',
      title: `${F.rupees(one.v)} on ${one.t.note || l.name} stands out`,
      body: `${F.dayLong(S.dayKey(one.t.ts))}. A typical expense of yours is about ${F.rupees(median)}.${counts ? ' It counts toward this month\'s budget. If it is not part of an ordinary month, leave it out: it stays in your spending and only the budget ignores it.' : ''}`,
      facts: [['This one', F.rupees(one.v)], ['Typical', F.rupees(median)]] });
  }

  // Entries another writer (Claude in chat) was unsure about.
  const toCheck = S.flagged();
  if (toCheck.length) {
    const newest = toCheck[0];
    out.push({ id: `check:${toCheck.length}:${newest.id}`, tone: 'note', tag: 'To check', icon: '', review: true, weight: 6e6,
      title: `${toCheck.length} ${toCheck.length === 1 ? 'entry' : 'entries'} ${toCheck.every((x) => x.source === 'repeat') ? 'added by repeats ' : toCheck.some((x) => x.source === 'repeat') ? 'added for you ' : toCheck.every((x) => x.source === 'claude') ? 'logged from chat ' : ''}${toCheck.length === 1 ? 'needs' : 'need'} a look`,
      body: `Something was assumed when ${toCheck.length === 1 ? 'it was' : 'they were'} added or filed, for example “${newest.flag}”. Confirm or fix ${toCheck.length === 1 ? 'it' : 'them'} so the numbers can be trusted.`,
      facts: [['Waiting', String(toCheck.length)], ['Worth', F.rupees(toCheck.reduce((t, x) => t + S.toInr(x.amount, x.currency, S.dayKey(x.ts)), 0))], ['Oldest', F.shortDate(toCheck[toCheck.length - 1].ts)]] });
  }

  // Entries that repeats added on their own, until the owner has seen them. The ones that need
  // checking are already raised above, so they are left out here.
  const auto = S.transactions().filter((t) => t.source === 'repeat' && !t.flag && S.dayKey(t.ts) >= S.addDays(today, -21) && !S.isAcked('rep:' + t.id));
  if (auto.length) {
    const name = (t) => t.note || (S.category(t.category) || { name: 'Transfer' }).name;
    const each = auto.slice(0, 4).map((t) => `${name(t)} ${F.money(t.amount, t.currency)} on ${F.shortDate(t.ts)}`).join(' · ');
    const total = auto.filter((t) => t.type === 'expense').reduce((sum, t) => sum + S.toInr(t.amount, t.currency, S.dayKey(t.ts)), 0);
    out.push({ id: `repeats:${auto[0].id}:${auto.length}`, acks: auto.map((t) => 'rep:' + t.id), tone: 'note', tag: 'Repeats', icon: '', href: '#repeats', weight: 5.5e6,   // the ledger itself changed: only entries to check come first
      title: auto.length === 1 ? `Added ${name(auto[0])}: ${F.money(auto[0].amount, auto[0].currency)}` : `${auto.length} repeats were added`,
      body: `${each}${auto.length > 4 ? ` and ${auto.length - 4} more` : ''}. ${auto.length === 1 ? 'It is' : 'They are'} in Activity like any other entry: change or delete ${auto.length === 1 ? 'it' : 'one'} there if this time was different.`,
      facts: auto.length > 1 ? [['Added', String(auto.length)], ['Spending in them', F.rupees(total)]] : [] });
  }

  // Pots: an account that now holds less than was set aside in it, and a pot that reached its target.
  const balNow = S.balances();
  for (const a of S.realAccounts()) {
    const set = S.potted(a.id);
    if (set > 0 && (balNow[a.id] || 0) < set - 0.004) {
      const short = set - (balNow[a.id] || 0), names = S.pots().filter((p) => p.account === a.id).map((p) => p.name);
      out.push({ id: `pot:short:${a.id}:${bucket(short, 500)}`, tone: 'warn', tag: 'Pots', icon: '', href: '#wallet', weight: 5.2e6 + short,
        title: `${a.name} has dipped into your pots by ${F.money(short, a.currency, { whole: true })}`,
        body: `You set aside ${F.money(set, a.currency, { whole: true })} there (${names.join(', ')}) but it holds ${F.money(balNow[a.id] || 0, a.currency, { whole: true })}. Top the account up, or lower a pot so the numbers are honest.`,
        facts: [['Set aside', F.money(set, a.currency, { whole: true })], ['In the account', F.money(balNow[a.id] || 0, a.currency, { whole: true })], ['Short', F.money(short, a.currency, { whole: true })]] });
    }
  }
  for (const p of S.pots()) {
    if (!(p.target > 0) || p.saved < p.target) continue;
    const a = S.account(p.account) || { currency: 'INR', name: '' };
    out.push({ id: `pot:full:${p.id}:${p.target}`, tone: 'good', tag: 'Pots', icon: p.icon, href: '#wallet', weight: 800,
      title: `The ${p.name} pot is full`, body: `${F.money(p.saved, a.currency, { whole: true })} is set aside in ${a.name}, which is the target you set.`, facts: [] });
  }

  // What Claude wrote after looking through the ledger (the notes tab).
  for (const n of S.claudeNotes()) {
    out.push({ id: 'note:' + n.id, note: n.id, tone: n.tone, tag: n.tag || 'Note', icon: '', q: n.q, weight: 5.5e6, by: 'claude',
      title: n.title, body: n.body,
      facts: (n.facts || '').split('|').map((f) => f.split(':')).filter((f) => f.length >= 2).slice(0, 3).map((f) => [f[0].trim(), f.slice(1).join(':').trim()]) });
  }

  out.push(...habits());
  return out.sort((a, b) => b.weight - a.weight);
}

// ---- habits: when something tends to happen --------------------------------

// Chance of seeing k or more hits in n tries when each try hits with probability q.
function tail(n, k, q) {
  if (k <= 0) return 1;
  if (q <= 0) return 0;
  let term = Math.pow(1 - q, n), total = 0;      // P(X = 0)
  for (let i = 0; i <= n; i++) {
    if (i >= k) total += term;
    term *= ((n - i) / (i + 1)) * (q / (1 - q));
  }
  return Math.min(1, total);
}

const DAY_NAMES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];

// Things that cluster late at night or on one weekday, over the last 90 days.
// Each candidate (a sub-category, or a note written often) is compared with all spending:
// if coffee were bought like everything else, how surprising is this many on one weekday?
// Many candidates are tested at once, so the bar is set by the number of tests, not 1 in 20.
function habits() {
  const today = S.today(), from = S.addDays(today, -89);
  const rows = S.transactions().filter((t) => t.type === 'expense' && S.dayKey(t.ts) >= from && S.dayKey(t.ts) <= today);
  if (rows.length < 60) return [];
  const isNight = (t) => { const h = Number(t.ts.slice(11, 13)); return h >= 22 || h < 5; };
  const timed = (t) => t.ts.slice(11, 16) !== '00:00';   // exactly midnight means "time not known"
  const groups = new Map();
  const put = (key, name, icon, q, t) => { let g = groups.get(key); if (!g) { g = { key, name, icon, q, rows: [] }; groups.set(key, g); } g.rows.push(t); };
  for (const t of rows) {
    const l = labelFor(t.category + '/' + t.subcategory);
    put('c:' + t.category + '/' + t.subcategory, l.name, l.icon, l.q, t);
    const note = (t.note || '').trim().toLowerCase();
    if (note && note !== l.name.toLowerCase()) put('n:' + note, t.note.trim(), l.icon, t.note.trim(), t);
  }
  const cands = [...groups.values()].filter((g) => g.rows.length >= 10);
  const allTimed = rows.filter(timed);
  const baseNight = allTimed.length ? allTimed.filter(isNight).length / allTimed.length : 0;
  const baseDay = [0, 1, 2, 3, 4, 5, 6].map((d) => rows.filter((t) => S.weekdayOf(S.dayKey(t.ts)) === d).length / rows.length);
  const bar = 0.01 / Math.max(1, cands.length * 8);   // eight looks at each candidate: night, and seven weekdays
  const quarter = today.slice(0, 5) + 'q' + Math.ceil(Number(today.slice(5, 7)) / 3);
  const rupees = (list) => list.reduce((s, t) => s + S.toInr(t.amount, t.currency, S.dayKey(t.ts)), 0);
  const found = [];
  for (const g of cands) {
    const tl = g.rows.filter(timed), night = tl.filter(isNight);
    if (tl.length >= 10 && night.length >= 6 && night.length / tl.length >= Math.max(0.3, 1.5 * baseNight)) {
      const p = tail(tl.length, night.length, baseNight);
      if (p < bar) found.push({ kind: 'night', g, p, share: night.length / tl.length, base: baseNight, n: night.length, of: tl.length, money: rupees(night) });
    }
    for (let d = 0; d < 7; d++) {
      const on = g.rows.filter((t) => S.weekdayOf(S.dayKey(t.ts)) === d);
      if (on.length < 6 || on.length / g.rows.length < Math.max(0.3, 1.5 * baseDay[d])) continue;
      const p = tail(g.rows.length, on.length, baseDay[d]);
      if (p < bar) found.push({ kind: 'day', d, g, p, share: on.length / g.rows.length, base: baseDay[d], n: on.length, of: g.rows.length, money: rupees(on) });
    }
  }
  // One notice per kind: the least likely to be chance. A note inside a sub-category already reported adds nothing.
  const out = [];
  for (const kind of ['night', 'day']) {
    const best = found.filter((f) => f.kind === kind).sort((a, b) => a.p - b.p)[0];
    if (!best) continue;
    const { g } = best, name = g.name;
    out.push(kind === 'night' ? {
      id: `habit:night:${g.key}:${quarter}`, tone: 'note', tag: 'Habit', icon: g.icon, q: g.q, weight: 2.5e6 + best.money,
      title: best.share >= 0.5 ? `Most of your ${name.toLowerCase()} spending happens late at night` : `${name} is bought late at night far more than most things`,
      body: `${best.n} of your last ${best.of} were between 10 pm and 5 am, ${F.rupees(best.money)} in all over 90 days. Across everything you buy, only ${F.percent(best.base)} falls in those hours.`,
      facts: [['Late at night', F.percent(best.share)], ['All spending', F.percent(best.base)], ['Spent then', F.rupees(best.money)]],
    } : {
      id: `habit:day:${g.key}:${best.d}:${quarter}`, tone: 'note', tag: 'Habit', icon: g.icon, q: g.q, weight: 2.4e6 + best.money,
      title: `Your ${name.toLowerCase()} spending clusters on ${DAY_NAMES[best.d]}`,
      body: `${best.n} of the last ${best.of} fell on ${DAY_NAMES[best.d]}, ${F.rupees(best.money)} in all over 90 days. An even spread would put about ${F.percent(best.base)} there.`,
      facts: [[DAY_NAMES[best.d], F.percent(best.share)], ['If evenly spread', F.percent(best.base)], ['Spent then', F.rupees(best.money)]],
    });
  }
  return out;
}

// The notices not yet acknowledged, most important first.
export const openNotices = () => notices().filter((n) => !S.isAcked(n.id)).slice(0, 6);

// ---- reading a goal written in plain words -------------------------------

const STOP = new Set(['spend', 'spends', 'spending', 'spent', 'less', 'more', 'money', 'than', 'most', 'under', 'keep', 'weekday', 'weekdays', 'weekend', 'weekends', 'month', 'monthly', 'week', 'weekly', 'days', 'daily', 'each', 'every', 'with', 'from', 'that', 'this', 'below', 'within', 'over', 'limit', 'expense', 'expenses', 'total', 'around', 'about', 'rupees', 'save', 'stop', 'buying', 'eating', 'fewer', 'only', 'much', 'many', 'want', 'should', 'need', 'make', 'have', 'stay']);

// A first reading of a goal sentence: the rule, the limit and what it covers.
// It fills the form; the owner corrects anything it got wrong before saving.
export function guessGoal(text) {
  const s = text.toLowerCase().replace(/,/g, '');
  const out = { kind: 'less', category: '', subcategory: '', word: '', period: 'month', limit: '', days: '', class: '' };
  // "wants" or "needs" narrows whatever else is found. The plural only (or "type want"): "I want
  // to spend less" and "this needs to drop" are not about the kind of spending.
  if (/\bwants\b|\btype want\b|\bwant type\b/.test(s)) out.class = 'want';
  else if (/\bneeds\b(?! to\b)|\btype need\b|\bneed type\b/.test(s)) out.class = 'need';
  const num = s.match(/(\d+(?:\.\d+)?)\s*(k\b|l\b|lakh|lac\b)?/);
  if (num) { out.kind = 'cap'; out.limit = String(Number(num[1]) * (num[2] === 'k' ? 1000 : num[2] ? 100000 : 1)); }
  if (/\b(earn|earning|income|make|freelance)\b/.test(s)) { out.kind = 'earn'; return out; }
  if (/weekday/.test(s)) { out.period = 'day'; out.days = 'weekdays'; }
  else if (/\b(a day|per day|daily|days|each day|every day)\b/.test(s)) out.period = 'day';
  else if (/\bweek(ly)?\b/.test(s)) out.period = 'week';
  const has = (name) => { const n = name.toLowerCase(); return n.length > 2 && (s.includes(n) || (n.endsWith('s') && s.includes(n.slice(0, -1)))); };
  const cats = S.categories('expense');
  for (const c of cats) {
    const sub = S.subcategories(c.id).find((x) => has(x.name));
    if (sub) { out.category = c.id; out.subcategory = sub.id; return out; }
  }
  const cat = cats.find((c) => has(c.name) || has(c.name.split(/\s|&/)[0]));
  if (cat) { out.category = cat.id; return out; }
  // No category by that name: look for a word the owner writes in their notes ("chocolate").
  const notes = S.transactions().filter((t) => t.type === 'expense' && t.note).map((t) => t.note.toLowerCase());
  let best = null;
  for (const raw of new Set(s.match(/[a-z]{4,}/g) || [])) {
    if (STOP.has(raw)) continue;
    const w = raw.endsWith('s') ? raw.slice(0, -1) : raw;
    const n = notes.reduce((k, note) => k + (note.includes(w) ? 1 : 0), 0);
    if (n >= 2 && (!best || n > best.n)) best = { w, n };
  }
  if (best) out.word = best.w;
  return out;
}

// The whole rule, spelled out for the goal's own sheet: every word, and where it is looked for.
export function scopeFull(g) {
  if (g.kind === 'earn') return 'Income entered in the month, less business costs.';
  const c = g.category && S.category(g.category), sub = g.subcategory && S.subcategory(g.category, g.subcategory);
  const kind = g.class === 'need' ? 'needs' : g.class === 'want' ? 'wants' : '';
  const ws = S.scopeWords(g.word).map((w) => `“${w}”`);
  const filed = sub ? `${c.name} › ${sub.name}` : c ? c.name : '';
  const words = ws.length ? `mentioning ${ws.length > 1 ? ws.slice(0, -1).join(', ') + ' or ' + ws[ws.length - 1] : ws[0]} in the note, place or tags` : '';
  const what = filed && words ? (g.match === 'any' ? `Expenses in ${filed}, plus any expense ${words}` : `Expenses in ${filed} ${words}`) : filed ? `Expenses in ${filed}` : words ? `Any expense ${words}` : 'All spending';
  return `${what}${kind ? `, ${kind} only` : ''}. Refunds come off.`;
}

// What a goal covers, in words.
export function scopeLabel(g) {
  if (g.kind === 'earn') return 'Income';
  const c = g.category && S.category(g.category), sub = g.subcategory && S.subcategory(g.category, g.subcategory);
  // Narrowed to needs or to wants: "Wants" for all spending, "Food (wants)" inside a category.
  const kind = g.class === 'need' ? 'needs' : g.class === 'want' ? 'wants' : '';
  const base = sub || c ? (sub || c).name + (kind ? ` (${kind})` : '') : kind ? kind[0].toUpperCase() + kind.slice(1) : 'All spending';
  const ws = S.scopeWords(g.word);
  if (!ws.length) return base;
  const said = ws.slice(0, 3).map((w) => `“${w}”`).join(', ') + (ws.length > 3 ? ` and ${ws.length - 3} more` : '');
  if (base === 'All spending') return `Anything mentioning ${said}`;
  return g.match === 'any' && c ? `${base}, plus anything mentioning ${said}` : `${base} mentioning ${said}`;
}
