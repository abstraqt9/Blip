// The review digest (tools/review.js) on a small made-up Sheet, in each of its modes. It leans on the
// app's own functions, so this fails when one of them is renamed or changes shape.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { TABLES } = (() => { const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'schema.js'), 'utf8'); const m = /export const TABLES = (\{[\s\S]*?\n\});/.exec(src); return { TABLES: Function(`return (${m[1]})`)() }; })();

const pad = (n) => String(n).padStart(2, '0');
const day = (back) => { const d = new Date(Date.now() - back * 864e5); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// `back` is in days. Whatever the hour this runs at, an entry from under a day and a half ago
// must count as just arrived, so those are stamped by the clock, not at a fixed time of day.
const at = (back) => { const d = new Date(Date.now() - back * 864e5); return `${day(back)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const led = (id, back, type, amount, extra = {}) => { const r = { id, ts: at(back), type, amount, currency: 'INR', account: 'bank', to_account: '', to_amount: '', category: '', subcategory: '', note: '', tags: '', source: 'app', updated_at: `${at(back)}:05`, deleted: 'FALSE', place: '', flag: '', class: '', bundle: '', budget: '', ...extra }; return TABLES.ledger.cols.map((c) => String(r[c] ?? '')); };
const sheet = {
  ledger: [led('aaaa0001', 40, 'income', 50000, { category: 'pay' }), led('aaaa0002', 35, 'expense', 900, { category: 'food', subcategory: 'coffee', note: 'Coffee' }),
    led('aaaa0003', 0.8, 'expense', 120, { category: 'food', subcategory: 'coffee', note: 'Coffee' }), led('aaaa0004', 0.8, 'expense', 120, { category: 'food', subcategory: 'coffee', note: 'Coffee', source: 'claude', flag: 'guessed the category' }),
    led('aaaa0005', 0.05, 'expense', 2500, { category: 'food', note: 'Dinner out' }), led('aaaa0006', 3, 'expense', 119, { category: 'subs', note: 'Music', sub: 'music' }), led('aaaa0007', 2, 'expense', 89, { category: 'subs', note: 'Video club' }), led('aaaa0008', 2, 'expense', 60, { category: 'subs', note: 'Top-up that is not one', sub: '-' }), ['aaaa0002', `${day(35)} 9:05`, 'expense', '950', 'INR', 'bank', '', '', 'food', 'coffee', 'Coffee beans', '', 'claude', `${day(34)} 8:00:00`, 'FALSE']],
  accounts: [['bank', 'Bank', 'bank', 'INR', '10000', 'FALSE', '', '']],
  categories: [['food', 'Food', '', 'expense', '#FF9153', '', 'need', 'FALSE', ''], ['coffee', 'Coffee', 'food', 'expense', '', '', 'want', 'FALSE', ''], ['pay', 'Pay', '', 'income', '#C8F250', '', '', 'FALSE', ''], ['subs', 'Subscriptions', '', 'expense', '#B79CFF', '', 'want', 'FALSE', '']],
  subs: [['music', 'Music', 'media', 'month', '', 'FALSE', '']],
  budgets: [['*', '20000']], rates: [], goals: [['g0000001', 'Less coffee', 'less', '', '', 'beans', '', '', '', day(3), 'FALSE', '', '', ''], ['g0000002', 'Food under 9000', 'cap', 'food', '', '', 'month', '9000', '', day(3), 'FALSE', '', '', day(1)]], pots: [], bundles: [], recurring: [], seen: [],
  notes: [['n0000001', day(3), 'claude', 'note', 'Pattern', 'Coffee is most of your small spending', 'b', 'f', '', '', ''], ['n0000002', day(2), 'app', 'note', 'Request', 'Why so much coffee?', '', '', '', '', '']],
  claude: [['Coffee I drink goes under Food › Coffee', day(9)]],
};
const cell = (v) => (v === '' ? {} : { formattedValue: v });
const dump = { content: { sheets: Object.entries(sheet).map(([title, rows]) => ({ properties: { title }, data: [{ rowData: [(TABLES[title] ? TABLES[title].cols : ['rule', 'since']), ...rows].map((r) => ({ values: r.map(cell) })) }] })) } };
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blip-review-')), 'sheet.json');
fs.writeFileSync(file, JSON.stringify(dump));

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const run = (mode) => JSON.parse(execFileSync('node', [path.join(__dirname, '..', 'tools', 'review.js'), file, '--mode', mode], { encoding: 'utf8' }));

const d = run('daily');
check(d.entries === 8 && d.ledgerRows === 9 && d.unreadable.length === 0, 'the Sheet is read as a sync reads it, a timestamp Sheets turned into a date included');
check(d.now.budget === 20000 && d.now.toCheck === 1 && d.now.netWorth === 10000 + 50000 - 950 - 120 - 120 - 2500 - 119 - 89 - 60, 'headline figures come from the app: ' + JSON.stringify(d.now));
check(d.arrived.entries.length === 3 && d.arrived.entries.some((e) => e.flag === 'guessed the category' && e.filed === 'Food › Coffee') && !('weeks' in d), 'a daily digest lists what arrived in the last day and a half, and stops there');
check(d.possibleDuplicates.length === 1 && d.possibleDuplicates[0].map((e) => e.id).sort().join() === 'aaaa0003,aaaa0004', 'two entries alike in amount, account and day are offered as a possible duplicate');
check(d.notesAlreadyWritten.length === 1 && d.openQuestionsFromOwner.length === 1 && d.ownersRules.length === 1, "the digest carries Claude's earlier notes, the owner's open questions and their rules");
check(d.subscriptions && d.subscriptions.toLink.length === 1 && d.subscriptions.toLink[0].id === 'aaaa0007' && d.subscriptions.known.length === 1 && d.subscriptions.known[0].status === 'active' && d.subscriptions.known[0].aMonth === 119,
  'a payment filed under subscriptions that names none is listed to be linked, beside the ones already known: ' + JSON.stringify(d.subscriptions));
const w = run('weekly');
check(w.weeks.length === 9 && w.monthToDate && w.netWorthMoved.length === 2 && w.netWorthMoved.every((m) => m.spending + m.income + m.balancesSetByHand + m.exchangeRateAndConversions === m.change) && !('monthClosed' in w), 'a weekly digest adds the weeks, the month so far, and what moved net worth (the parts add up)');
check(w.repeatedNotes.list.length === 0 && Array.isArray(w.goals) && w.largestThisMonth.length >= 1, 'and repeated notes, goals and the largest expenses');
check(d.goalsToSharpen.length === 1 && d.goalsToSharpen[0].sheetRow === 2 && d.goalsToSharpen[0].rule.word === 'beans' && d.goalsToSharpen[0].last90days.entries === 1 && d.goalsToSharpen[0].last90days.sameSubcategoriesNotCounted.some((e) => e.note === 'Coffee' && e.times === 2),
  'a goal nobody has checked is listed with what its rule counts and what it leaves out beside it: ' + JSON.stringify(d.goalsToSharpen[0].last90days).slice(0, 300));
const tried = JSON.parse(execFileSync('node', [path.join(__dirname, '..', 'tools', 'review.js'), file, '--rule', JSON.stringify({ category: 'food', word: 'coffee, dinner' })], { encoding: 'utf8' }));
check(tried.entries === 4 && tried.total === 950 + 120 + 120 + 2500 && tried.rule.match === '' && tried.sameSubcategoriesNotCounted.length === 0, 'a rule can be tried out before it is written: ' + JSON.stringify({ entries: tried.entries, total: tried.total }));
check(w.goals.length === 2 && w.goals[1].ruleCheckedOn === day(1) && w.goals[1].last90days.entries === 4, 'the weekly digest shows each goal with its rule and what it counts');
const m = run('monthly');
check(m.monthClosed && /^\d{4}-\d{2}$/.test(m.monthClosed.month) && m.monthClosed.previousThree.length === 3, 'a monthly digest closes the month before this one');
console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
process.exit(failed ? 1 : 0);
