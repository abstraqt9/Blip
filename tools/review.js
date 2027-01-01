// A digest of the owner's Sheet for an assistant doing a review: the figures, computed by the app's
// own code, so the assistant judges numbers instead of adding up thousands of rows by eye.
//
//   node tools/review.js <sheet.json> [--mode daily|weekly|monthly] [--tz Asia/Kolkata]
//   node tools/review.js <sheet.json> --rule '{"category":"food","subcategory":"","word":"coffee, latte","class":"","match":""}'
//
// The second form tries a goal's rule out instead of printing a digest: what it would count over
// the last 90 days, by note, and what it leaves uncounted in the same sub-categories.
//
// <sheet.json> is the Sheet as the Google Sheets connector returns it from one get_spreadsheet call
// with grid data for every tab ({content:{sheets:[{properties:{title},data:[{rowData:[{values:
// [{formattedValue}]}]}]}]}}). The rows are loaded into the app exactly as a sync would load them
// (in a headless browser, nothing leaves this machine) and the app's functions are asked.
// It reads only. Printing a digest changes nothing in the Sheet.
//
// daily    what arrived in the last 36 hours, possible duplicates, days with nothing logged
// weekly   the same over 8 days, plus eight weeks of spending, this month against the last three,
//          notes that keep coming back, net worth and what moved it, goals
// monthly  the weekly digest plus the month just ended, closed
// Every mode also lists goals whose rule nobody has checked against the ledger yet (goalsToSharpen),
// and payments that look like a subscription but name none yet (subscriptions.toLink).

const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const args = process.argv.slice(2), opts = {};
let file = '';
for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) opts[args[i].slice(2)] = args[++i]; else if (!file) file = args[i]; }
const mode = opts.mode || 'daily', tz = opts.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
let tryRule = null;
if (opts.rule) { try { tryRule = JSON.parse(opts.rule); } catch (e) { console.error('--rule is not JSON: ' + e.message); process.exit(2); } }
if (!file || !['daily', 'weekly', 'monthly'].includes(mode)) { console.error('usage: node tools/review.js <sheet.json> [--mode daily|weekly|monthly] [--tz Area/City]'); process.exit(2); }

// Sheets shows a timestamp it took for a date as "2026-12-15 4:18:00". Spell it back the app's way.
const stamp = (v) => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(v); return m ? `${m[1]}T${m[2].padStart(2, '0')}:${m[3]}${m[4] ? ':' + m[4] : ''}` : v; };
const dump = JSON.parse(fs.readFileSync(file, 'utf8'));
const sheets = (dump.content || dump).sheets || [];
const tabs = {}, heads = {}, goalRow = {};
for (const s of sheets) {
  const rows = (((s.data || [])[0] || {}).rowData || []).map((r) => (r.values || []).map((c) => stamp(String((c && c.formattedValue) ?? ''))));
  if (s.properties.title === 'goals') rows.forEach((r, i) => { if (i && r[0]) goalRow[r[0]] = i + 1; });
  heads[s.properties.title] = rows[0] || [];
  tabs[s.properties.title] = rows.slice(1).filter((r) => r.some((c) => c !== ''));
}
if (!tabs.ledger || !tabs.accounts) { console.error('That file does not hold a ledger and an accounts tab.'); process.exit(2); }

const root = path.join(__dirname, '..');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };

(async () => {
  const server = http.createServer((req, res) => {
    const f = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); res.end(b); } });
  }).listen(0, '127.0.0.1');
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ serviceWorkers: 'block', timezoneId: tz })).newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/#home`);
  await page.waitForSelector('h1');

  const digest = await page.evaluate(async ({ tabs, heads, mode, tryRule, goalRow }) => {
    const S = await import('./js/store.js'), I = await import('./js/insights.js'), { TABLES } = await import('./js/schema.js');
    for (const t of Object.keys(TABLES)) if (heads[t] && heads[t].length && heads[t].some((h, i) => h !== (TABLES[t].cols[i] || '')) ) return { error: `The ${t} tab's header is not the one this version of the app expects: ${heads[t].join(', ')}` };
    S.enterRealMode();
    S.applyPull(tabs);
    const R = (x) => Math.round(x * 100) / 100, R0 = (x) => Math.round(x);
    const tx = S.transactions(), today = S.today(), month = S.currentMonth(), added = S.addedAt();
    const inr = (t) => S.toInr(t.amount, t.currency, S.dayKey(t.ts));
    const catName = (c, s) => { const a = S.category(c), b = s && S.subcategory(c, s); return [a ? a.name : c, b ? b.name : s].filter(Boolean).join(' › '); };
    const accName = (id) => (S.account(id) || { name: id }).name;
    const filed = (t) => t.type === 'expense' || t.type === 'refund' || t.type === 'income' || t.type === 'cost';
    const everFlagged = new Set(tabs.ledger.filter((r) => r[16]).map((r) => r[0]));
    const row = (t) => ({ id: t.id, date: t.ts, added: added.get(t.id), type: t.type, amount: t.amount, currency: t.currency, account: accName(t.account), ...(t.to_account ? { to: accName(t.to_account), to_amount: t.to_amount || undefined } : {}),
      ...(filed(t) ? { filed: catName(t.category, t.subcategory), ids: `${t.category}/${t.subcategory}`, class: S.classOf(t) || undefined, budget: S.inBudget(t) ? undefined : 'left out' } : {}),
      note: t.note || '', place: t.place || undefined, tags: t.tags || undefined, source: t.source, flag: t.flag || undefined, checkedBefore: !t.flag && everFlagged.has(t.id) ? true : undefined, bundle: (S.bundleOf(t) || {}).name });

    // What a goal's rule counts over the last 90 days, by note, and what it leaves out beside it.
    const from90 = S.addDays(today, -89), spend = tx.filter((t) => (t.type === 'expense' || t.type === 'refund') && S.dayKey(t.ts) >= from90);
    const byNote = (rows, n) => { const m = new Map(); for (const t of rows) { const k = `${t.category}/${t.subcategory}|${(t.note || '').trim().toLowerCase()}|${t.place || ''}`; const e = m.get(k) || { filed: catName(t.category, t.subcategory), note: (t.note || '').trim(), place: t.place || undefined, tags: t.tags || undefined, times: 0, total: 0 }; e.times++; e.total += inr(t) * (t.type === 'refund' ? -1 : 1); m.set(k, e); }
      return [...m.values()].sort((a, b) => b.times - a.times || b.total - a.total).slice(0, n).map((e) => ({ ...e, total: R0(e.total) })); };
    const trial = (scope, n = 30) => { const hit = spend.filter((t) => S.inScope(t, scope)), subs = new Set(hit.map((t) => `${t.category}/${t.subcategory}`)), miss = spend.filter((t) => !S.inScope(t, scope) && subs.has(`${t.category}/${t.subcategory}`));
      return { days: `${from90} to ${today}`, entries: hit.length, total: R0(hit.reduce((s, t) => s + inr(t) * (t.type === 'refund' ? -1 : 1), 0)), thisMonth: R0(hit.filter((t) => S.monthKey(t.ts) === month).reduce((s, t) => s + inr(t) * (t.type === 'refund' ? -1 : 1), 0)), counted: byNote(hit, n), sameSubcategoriesNotCounted: byNote(miss, n) }; };
    const ruleOf = (g) => ({ category: g.category || '', subcategory: g.subcategory || '', word: g.word || '', class: g.class || '', match: g.match || '' });
    if (tryRule) return { rule: ruleOf(tryRule), ...trial(ruleOf(tryRule), 60) };

    const out = { mode, today, ledgerRows: S.ledgerRowCount(), entries: tx.length, unreadable: (S.syncMeta().skipped || []).slice(0, 8) };

    // How things stand.
    const ms = S.monthStats(month), budget = S.budgetFor('*'), nw = S.netWorth();
    out.now = { netWorth: R0(nw.total), month, spent: R0(ms.spent), countedTowardBudget: R0(ms.budgeted), leftOutOfBudget: R0(ms.outside), income: R0(ms.income), budget: budget || null, budgetLeft: budget ? R0(budget - ms.budgeted) : null,
      dayOfMonth: Number(today.slice(8)), daysInMonth: S.daysInMonth(month), toCheck: S.flagged().length };

    // What arrived lately, by when it was written (not by its date).
    const hours = mode === 'daily' ? 36 : 24 * 8;
    const since = S.isoLocal(new Date(Date.now() - hours * 3600e3));
    const fresh = tx.filter((t) => (added.get(t.id) || '') >= since).sort((a, b) => ((added.get(a.id) || '') < (added.get(b.id) || '') ? -1 : 1));
    out.arrived = { sinceHours: hours, count: fresh.length, entries: fresh.slice(-60).map(row) };

    // Pairs that could be one purchase logged twice: same kind, amount and account, a day apart at most.
    const recent = tx.filter((t) => t.type !== 'set' && S.dayKey(t.ts) >= S.addDays(today, -10));
    const dup = [];
    for (let i = 0; i < recent.length; i++) for (let j = i + 1; j < recent.length; j++) {
      const a = recent[i], b = recent[j];
      if (a.type === b.type && a.amount === b.amount && a.account === b.account && (a.to_account || '') === (b.to_account || '') && Math.abs(new Date(S.dayKey(a.ts)) - new Date(S.dayKey(b.ts))) <= 864e5) dup.push([row(a), row(b)]);
    }
    out.possibleDuplicates = dup.slice(0, 10);

    // Days with no spending logged, yesterday back ten days: a gap in logging, or a day at home.
    const haveDay = new Set(tx.filter((t) => t.type === 'expense').map((t) => S.dayKey(t.ts)));
    out.daysWithNoExpense = [...Array(10)].map((_, i) => S.addDays(today, -(i + 1))).filter((d) => !haveDay.has(d));

    // What the app already tells the owner, and what Claude already wrote: do not repeat either.
    out.appAlreadyShows = I.notices().filter((n) => n.by !== 'claude').map((n) => n.title).slice(0, 12);
    out.notesAlreadyWritten = (tabs.notes || []).filter((r) => r[2] === 'claude').slice(-15).map((r) => ({ created: r[1], tag: r[4], title: r[5], expires: r[9] || undefined, clearedByOwner: r[10] || undefined }));
    out.openQuestionsFromOwner = (tabs.notes || []).filter((r) => r[2] === 'app' && !r[10]).map((r) => ({ id: r[0], asked: r[1], question: r[5] }));
    out.ownersRules = (tabs.claude || []).map((r) => r[0]).filter(Boolean);
    // Goals still on the app's first reading of the owner's sentence: their rule wants checking against how they really write such entries.
    // Only when the dump carries the `tuned` column: fetched without it, every goal would look unchecked.
    if (!(heads.goals || []).includes('tuned')) out.goalsToSharpen = [];
    else out.goalsToSharpen = S.goals().filter((g) => g.kind !== 'earn' && !g.tuned).map((g) => ({ id: g.id, sheetRow: goalRow[g.id] || null, text: g.text, kind: g.kind, period: g.period || undefined, limit: g.limit || undefined, created: g.created, rule: ruleOf(g), standsAt: (I.goalStatus(g) || {}).line, last90days: trial(S.goalScope(g)) }));
    // Subscriptions: recent payments that look like one but name none in their `sub` column, beside the
    // ones already known, so each can be linked or a new subscription added. Only when the dump carries
    // that column and the subs tab: fetched without them, every payment would look unlinked.
    if (!(heads.ledger || []).includes('sub') || !heads.subs) out.subscriptions = null;
    else {
      const since = S.addDays(today, -45), soon = S.addDays(today, 14);
      const subCat = (t) => { const c = S.category(t.category); return /subscri/i.test(t.category) || /subscri/i.test((c && c.name) || ''); };
      const wordy = /subscri|renew|premium|membership|\bplan\b|\bpro\b|\bplus\b|recharge|1 ?(year|month)\b/i;
      const known = S.subs().map((x) => { const st = S.subStats(x); return { id: x.id, name: x.name, cycle: x.cycle || 'as needed', status: st.status, lastPaid: st.last ? st.last.day : undefined, lastAmount: st.last ? R(st.last.amount) : undefined, paidUntil: st.until || undefined, aMonth: st.rate ? R(st.rate) : undefined }; });
      out.subscriptions = {
        toLink: tx.filter((t) => (t.type === 'expense' || t.type === 'cost') && !t.sub && S.dayKey(t.ts) >= since && (subCat(t) || S.guessSub(t.note) || wordy.test(t.note || '')))
          .map((t) => ({ id: t.id, date: t.ts, type: t.type, amount: t.amount, currency: t.currency, account: accName(t.account), filed: catName(t.category, t.subcategory), note: t.note || undefined, looksLike: S.guessSub(t.note) || undefined })),
        known,
        renewalsWithin14Days: S.subsOverview().ahead.filter((x) => x.st.until <= soon).map((x) => ({ id: x.s.id, name: x.s.name, paidUntil: x.st.until, lastAmount: R(x.st.last.amount) })),
      };
    }
    if (mode === 'daily') return out;

    // Eight full weeks (Monday to Sunday) and the week so far.
    const dow = (new Date(today).getDay() + 6) % 7, monday = S.addDays(today, -dow);
    const top = (by, n) => { const cats = new Map(); for (const [k, v] of by) { const c = k.split('/')[0]; cats.set(c, (cats.get(c) || 0) + v.total); } return [...cats].sort((a, b) => b[1] - a[1]).slice(0, n).map(([c, v]) => [catName(c, ''), R0(v)]); };
    out.weeks = [...Array(9)].map((_, i) => { const from = S.addDays(monday, -7 * (8 - i)), to = i === 8 ? today : S.addDays(from, 6); const w = S.spendBetween(from, to); return { from, to, partial: i === 8 || undefined, spent: R0(w.total), entries: w.count, top: top(w.by, 5) }; });

    // This month to today's day, against the same days of each of the three months before.
    const dom = today.slice(8), prev = [1, 2, 3].map((k) => S.shiftMonth(month, -k));
    const upTo = (m) => { const last = String(Math.min(Number(dom), S.daysInMonth(m))).padStart(2, '0'); return S.spendBetween(`${m}-01`, `${m}-${last}`); };
    const cur = upTo(month), before = prev.map(upTo);
    const keys = new Set([...cur.by.keys(), ...before.flatMap((w) => [...w.by.keys()])]);
    out.monthToDate = { days: `1 to ${Number(dom)}`, thisMonth: R0(cur.total), previousThree: before.map((w) => R0(w.total)), months: prev,
      bySubcategory: [...keys].map((k) => { const [c, s] = k.split('/'); const now = (cur.by.get(k) || { total: 0, count: 0 }), was = before.map((w) => R0((w.by.get(k) || { total: 0 }).total)); return { filed: catName(c, s), now: R0(now.total), entries: now.count, previousThree: was }; })
        .filter((x) => Math.max(x.now, ...x.previousThree) >= 300).sort((a, b) => Math.max(b.now, ...b.previousThree) - Math.max(a.now, ...a.previousThree)).slice(0, 30) };
    out.needOrWant = { thisMonth: Object.fromEntries(Object.entries(ms.byClass).map(([k, v]) => [k || 'not set', R0(v)])), lastMonth: Object.fromEntries(Object.entries(S.monthStats(prev[0]).byClass).map(([k, v]) => [k || 'not set', R0(v)])) };

    // Notes that keep coming back: what the small, repeated spending is.
    const from8 = S.addDays(monday, -56), rep = new Map();
    for (const t of tx) { if (t.type !== 'expense' || S.dayKey(t.ts) < from8) continue; const k = (t.note || '').trim().toLowerCase(); if (!k) continue; const e = rep.get(k) || { note: t.note.trim(), times: 0, total: 0, last4w: 0, first4w: 0 }; e.times++; e.total += inr(t); if (S.dayKey(t.ts) >= S.addDays(today, -28)) e.last4w += inr(t); else e.first4w += inr(t); rep.set(k, e); }
    out.repeatedNotes = { window: `${from8} to ${today}`, list: [...rep.values()].filter((e) => e.times >= 4).sort((a, b) => b.total - a.total).slice(0, 20).map((e) => ({ note: e.note, times: e.times, total: R0(e.total), earlier4weeks: R0(e.first4w), latest4weeks: R0(e.last4w) })) };

    // Net worth, and what moved it. The parts add up to the change.
    const moved = (days) => {
      const from = S.addDays(today, -days) + 'T23:59', a = S.netWorth(from), win = tx.filter((t) => t.ts > from);
      const sum = (type) => win.filter((t) => t.type === type).reduce((s, t) => s + inr(t), 0);
      const before = (ts) => { const d = new Date(ts); d.setMinutes(d.getMinutes() - 1); return S.isoLocal(d); };
      const sets = win.filter((t) => t.type === 'set').reduce((s, t) => { const acc = S.account(t.account); const was = S.balances(before(t.ts))[t.account] || 0; return s + S.toInr(t.amount - was, acc ? acc.currency : 'INR', S.dayKey(t.ts)); }, 0);
      const spent = sum('expense') - sum('refund'), income = sum('income') - sum('cost'), change = nw.total - a.total;
      return { days, from: R0(a.total), to: R0(nw.total), change: R0(change), spending: R0(-spent), income: R0(income), balancesSetByHand: R0(sets), exchangeRateAndConversions: R0(change + spent - income - sets) };
    };
    out.netWorthMoved = [moved(7), moved(30)];
    out.goals = S.goals().map((g) => { const st = I.goalStatus(g); return { id: g.id, sheetRow: goalRow[g.id] || null, goal: g.text || I.goalText(g), state: st && st.state, detail: st && (st.label || st.line || ''),
      ...(g.kind === 'earn' ? {} : { rule: ruleOf(g), ruleCheckedOn: g.tuned || undefined, last90days: trial(S.goalScope(g), 12) }) }; });
    out.largestThisMonth = tx.filter((t) => t.type === 'expense' && S.monthKey(t.ts) === month).sort((a, b) => inr(b) - inr(a)).slice(0, 8).map(row);
    if (mode === 'weekly') return out;

    // The month just ended, closed.
    const m = prev[0], st = S.monthStats(m), three = [1, 2, 3].map((k) => S.monthStats(S.shiftMonth(m, -k)));
    const names = (o) => Object.entries(o).map(([k, v]) => [catName(k, ''), R0(v)]).sort((a, b) => b[1] - a[1]);
    out.monthClosed = { month: m, spent: R0(st.spent), income: R0(st.income), saved: R0(st.income - st.spent), countedTowardBudget: R0(st.budgeted), leftOutOfBudget: R0(st.outside), entries: st.count,
      previousThree: three.map((x, i) => ({ month: S.shiftMonth(m, -(i + 1)), spent: R0(x.spent), income: R0(x.income) })),
      byCategory: names(st.byCat), byCategoryPreviousThreeAverage: names(Object.fromEntries([...new Set(three.flatMap((x) => Object.keys(x.byCat)))].map((k) => [k, three.reduce((s, x) => s + (x.byCat[k] || 0), 0) / 3]))),
      needOrWant: Object.fromEntries(Object.entries(st.byClass).map(([k, v]) => [k || 'not set', R0(v)])),
      largest: tx.filter((t) => t.type === 'expense' && S.monthKey(t.ts) === m).sort((a, b) => inr(b) - inr(a)).slice(0, 10).map(row),
      netWorthAtEnd: R0(S.netWorth(`${m}-${String(S.daysInMonth(m)).padStart(2, '0')}T23:59`).total), netWorthAtStart: R0(S.netWorth(`${S.shiftMonth(m, -1)}-${String(S.daysInMonth(S.shiftMonth(m, -1))).padStart(2, '0')}T23:59`).total) };
    return out;
  }, { tabs, heads, mode, tryRule, goalRow });

  await browser.close(); server.close();
  if (digest.error) { console.error(digest.error); process.exit(1); }
  console.log(JSON.stringify(digest, null, 1));
})().catch((e) => { console.error(e.message); process.exit(1); });
