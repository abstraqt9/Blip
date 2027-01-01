// Checks connecting and sync against a stand-in for the script in the owner's
// Sheet (no real account is touched). Run from the repository root:  node tests/sync.js
//
// The stand-in keeps one spreadsheet in memory and answers the same requests
// the app sends to Google's sign-in, Sheets and Drive endpoints.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

// ---- the stand-in for the script that lives in the owner's Sheet ----------
// It answers the same three requests as script/Code.gs: pull (with or without
// set-up) and push, and refuses a wrong password.
const URL_OK = 'https://script.google.com/macros/s/TESTDEPLOYMENT/exec';
const google = {
  sheet: null,        // { tabs: { name: [[cells]] } }, header row first
  password: 'open-sesame',
  down: false,        // the network is unreachable
  calls: [],
  reset() { this.sheet = { tabs: {} }; this.password = 'open-sesame'; this.down = false; this.calls = []; },
  tab(name) { return this.sheet.tabs[name]; },
};
google.reset();
const CORS = { 'access-control-allow-origin': '*' };
const json = (route, body) => route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function wire(ctx) {
  await ctx.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  // The exchange-rate services: unreachable unless a check turns them on by setting google.fx.
  await ctx.route('https://api.frankfurter.dev/**', (route) => (google.fx ? route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(google.fx) }) : route.abort('internetdisconnected')));
  await ctx.route('https://open.er-api.com/**', (route) => route.abort('internetdisconnected'));
  await ctx.route('https://script.google.com/**', (route) => {
    const req = route.request();
    if (google.down) return route.abort('internetdisconnected');
    if (req.url() !== URL_OK) return route.fulfill({ status: 200, headers: CORS, contentType: 'text/html', body: '<html>Sign in to Google</html>' });
    const body = JSON.parse(req.postData());
    google.calls.push(body.op + (body.setup ? '+setup' : ''));
    if (body.key !== google.password) return json(route, { ok: false, code: 'key', error: 'The password does not match the one in the script.' });
    if (body.op === 'pull') {
      if (body.setup) {
        for (const [name, t] of Object.entries(body.tabs)) { const have = google.sheet.tabs[name]; if (have) have[0] = t.cols; else google.sheet.tabs[name] = [t.cols]; }
        google.sheet.tabs.schema = body.setup.doc;
      }
      const data = {};
      for (const name of Object.keys(body.tabs)) data[name] = (google.sheet.tabs[name] || [[]]).slice(1);
      return json(route, { ok: true, data, title: 'Blip ledger', sheet: 'https://docs.google.com/spreadsheets/d/test/edit' });
    }
    if (body.op === 'push') {
      for (const w of body.writes || []) google.sheet.tabs[w.tab] = [google.sheet.tabs[w.tab][0], ...w.values];
      if (body.append && body.append.length) google.tab('ledger').push(...body.append);
      return json(route, { ok: true });
    }
    return json(route, { ok: false, error: 'stand-in does not know ' + body.op });
  });
}

// ---- helpers -------------------------------------------------------------
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + what); };
const ledgerRows = () => google.tab('ledger').slice(1);
const col = (row, name) => row[google.tab('ledger')[0].indexOf(name)];

async function device(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  // The checks assume a month with some days behind it. On the 1st the sample month is empty, so the
  // app is given a clock that starts mid-month and runs on from there.
  await ctx.clock.install({ time: new Date('2026-12-18T14:30:00') });
  await wire(ctx);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(base + '#prefs');
  await p.waitForSelector('h1');
  return p;
}
const settled = (p) => p.waitForFunction(() => /Up to date|waiting to upload|could not|not accepted|problem|No connection/i.test(document.querySelector('main').textContent), null, { timeout: 8000 });
const upToDate = (p) => p.waitForFunction(() => /Up to date/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
async function connect(p, password = google.password) {
  await p.fill('#link-url', URL_OK); await p.fill('#link-key', password);
  await p.click('.btn:has-text("Connect the Sheet")');
  await p.waitForSelector('#sync-now', { timeout: 8000 });
  await upToDate(p);
}
async function addAccount(p, name, balance) {
  await p.goto(p.url().split('#')[0] + '#wallet');
  await p.click('[aria-label="Add account"]');
  await p.fill('#acc-name', name); await p.fill('#acc-open', String(balance));
  await p.click('.form .btn.primary');
}
async function addExpense(p, digits, note) {
  await p.click('.fab');
  for (const d of digits) await p.click(`.keypad [aria-label="${d}"]`);
  if ((await p.textContent('.field:has-text("Category")')).includes('Choose')) { await p.click('.field:has-text("Category")'); await p.click('.picker .chip >> nth=0'); }
  if ((await p.textContent('.field:has-text("Account")')).includes('Choose')) { await p.click('.field:has-text("Account")'); await p.click('.picker .row >> nth=0'); }
  await p.fill('#tx-note', note);
  await p.click('.sheethead .btn.primary');
}
// A sync on one device reaches another a moment later: wait for a result instead of reading it once.
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > end) return false; await new Promise((r) => setTimeout(r, 200)); } };
const syncNow = async (p) => { await p.goto(p.url().split('#')[0] + '#prefs'); await p.click('.btn:has-text("Sync now")'); await p.waitForTimeout(150); await settled(p); };
const text = (p) => p.textContent('main');

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();

  // 1. First device connects: the script sets up the tabs and the app leaves sample data behind.
  google.reset();
  const a = await device(browser, base);
  await connect(a);
  check(google.sheet && Object.keys(google.sheet.tabs).join() === 'ledger,accounts,categories,budgets,rates,goals,pots,bundles,notes,seen,status,subs,recurring,schema', 'connecting sets up the fourteen tabs in the Sheet');
  check(google.tab('schema').length > 30, 'the schema tab is filled in');
  check(ledgerRows().length === 0, 'no sample transaction reaches the Sheet');
  check(google.tab('accounts').length === 1, 'no sample account reaches the Sheet');
  check(google.tab('categories').length > 10, 'the starter categories are uploaded');
  await a.goto(base + '#home');
  check((await text(a)).includes('Start by adding an account'), 'the app starts empty after connecting');

  // 2. Local changes are uploaded.
  await addAccount(a, 'Main Savings', 50000);
  await a.goto(base + '#home');
  await addExpense(a, ['2', '5', '0'], 'Lunch');
  await a.goto(base + '#prefs'); await upToDate(a);
  check(google.tab('accounts').length === 2 && google.tab('accounts')[1][0] === 'main-savings', 'a new account is written to the accounts tab');
  check(ledgerRows().length === 1 && col(ledgerRows()[0], 'amount') === 250 && col(ledgerRows()[0], 'source') === 'app', 'a new expense is appended to the ledger tab as a number, marked app');
  check(typeof col(ledgerRows()[0], 'deleted') === 'boolean', 'deleted is written as TRUE/FALSE, not text');

  // 3. A row written straight into the Sheet (as Claude would) shows up in the app.
  google.tab('ledger').push(['cl4ude01', '2026-12-12T09:15', 'expense', 180, 'INR', 'main-savings', '', '', 'food', 'coffee', 'Coffee, via chat', '', 'claude', '2026-12-12T09:16:02', false]);
  await syncNow(a);
  await a.goto(base + '#activity');
  check((await text(a)).includes('Coffee, via chat'), 'a row added to the Sheet by another writer appears in the app');
  await a.goto(base + '#home');
  check((await a.textContent('.hero')).replace(/[^0-9]/g, '') === '49570', 'net worth reflects both writers (50,000 − 250 − 180)');

  // 3a. A row Claude was unsure about arrives flagged, with a place; confirming it in the app clears the flag in the Sheet.
  google.tab('ledger').push(['cl4ude02', '2026-12-12T00:00', 'expense', 90, 'INR', 'main-savings', '', '', 'food', 'coffee', 'Chai', '', 'claude', '2026-12-12T10:00:00', false, 'Tapri', 'guessed category']);
  google.tab('ledger').push(['cl4ude03', '2026-12-12T11:00', 'refund', 90, 'INR', 'main-savings', '', '', 'food', 'coffee', 'Chai refunded', '', 'claude', '2026-12-12T11:00:05', false, '', '']);
  await syncNow(a);
  await a.goto(base + '#home');
  check((await a.textContent('.hero')).replace(/[^0-9]/g, '') === '49570', 'a refund written by another writer cancels the expense in net worth');
  check(/logged from chat/.test(await a.textContent('.notice')), 'a flagged row from another writer is raised on Home');
  await a.goto(base + '#activity'); await a.click('.chip:has-text("To check")');
  check((await text(a)).includes('Check: guessed category') && (await text(a)).includes('Tapri'), 'the flag reason and the place are shown');
  await a.click('.row.tx:has-text("Chai")'); await a.click('.flagbox button:has-text("Looks right")');
  await a.goto(base + '#prefs'); await upToDate(a);
  const chai = ledgerRows().filter((r) => col(r, 'id') === 'cl4ude02');
  check(chai.length === 2 && col(chai[1], 'flag') === '' && col(chai[1], 'place') === 'Tapri' && col(chai[1], 'source') === 'claude', 'confirming appends a row with the flag cleared and everything else kept');

  // 3a2. Several flagged rows are approved in one go.
  google.tab('ledger').push(['cl4ude04', '2026-12-12T12:00', 'expense', 40, 'INR', 'main-savings', '', '', 'food', 'coffee', 'Tea', '', 'claude', '2026-12-12T12:00:05', false, '', 'guessed category']);
  google.tab('ledger').push(['cl4ude05', '2026-12-12T12:30', 'refund', 40, 'INR', 'main-savings', '', '', 'food', 'coffee', 'Tea refunded', '', 'claude', '2026-12-12T12:30:05', false, '', 'assumed the account']);
  await syncNow(a);
  await a.goto(base + '#activity'); await a.click('.chip:has-text("To check")');
  check((await a.locator('.row.tx .okbtn').count()) === 2, 'each flagged row offers a one-tap approve');
  await a.click('.reviewbar .btn'); await a.click('.reviewbar .btn');
  check((await text(a)).includes('Nothing left to check'), 'all flagged rows can be approved together, after a second tap');
  await a.goto(base + '#prefs'); await upToDate(a);
  const cleared = ledgerRows().filter((r) => ['cl4ude04', 'cl4ude05'].includes(col(r, 'id')));
  check(cleared.length === 4 && cleared.slice(2).every((r) => col(r, 'flag') === '' && col(r, 'source') === 'claude') && cleared.slice(2).map((r) => col(r, 'id')).sort().join() === 'cl4ude04,cl4ude05', 'approving together appends one cleared row for each');

  // 3b. Goals travel both ways: one written into the Sheet from chat, one added in the app.
  google.tab('goals').push(['g0alchat', 'Spend less on coffee', 'less', 'food', 'coffee', '', '', '', '', '2026-12-12', false]);
  await syncNow(a);
  await a.goto(base + '#home'); await a.waitForSelector('.goals');
  check((await a.textContent('.goals')).includes('Spend less on coffee'), 'a goal written into the Sheet by another writer appears in the app');
  await a.click('.goals button:has-text("Add a goal")');
  await a.fill('#goal-text', 'Under 150 on most weekdays');
  await a.click('.sheet button[type="submit"]');
  await a.goto(base + '#prefs'); await upToDate(a);
  const goalRows = google.tab('goals').slice(1);
  check(goalRows.length === 2 && goalRows[1][2] === 'cap' && goalRows[1][7] === 150 && goalRows[1][8] === 'weekdays' && goalRows[0][0] === 'g0alchat', 'a goal added in the app is written to the goals tab as a rule, beside the other writer\'s');

  // 3c. Notes: Claude's finding shows in the top card; "Got it" is written back; a request from the app reaches the Sheet.
  google.tab('notes').push(['n0teclde', '2026-12-12', 'claude', 'note', 'Pattern', 'Three subscriptions do the same job', 'Two of them were not opened this month.', 'Monthly: ₹2,400 | Overlap: 3', '', '', '']);
  await syncNow(a);
  await a.goto(base + '#home'); await a.waitForSelector('.notice');
  for (let i = 0; i < 6 && !/Three subscriptions/.test(await a.textContent('.notice h3')); i++) await a.click('.notice [aria-label="Next note"]');
  check(/From Claude · Pattern/.test(await a.textContent('.notice')) && /₹2,400/.test(await a.textContent('.notice .facts')), 'a note written by Claude shows in the top card with its figures');
  await a.click('.notice button:has-text("Got it")');
  await a.goto(base + '#prefs'); await upToDate(a);
  const noteRows = google.tab('notes').slice(1);
  check(noteRows.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(noteRows[0][10]), 'clearing a note from Claude is written to the notes tab');

  // 3d. A pot made in the app is written to the pots tab; an override of need/want travels in the ledger.
  await a.goto(base + '#wallet');
  await a.click('button:has-text("Add a pot")'); await a.fill('#pot-name', 'Guitar'); await a.fill('#pot-saved', '5000'); await a.click('.sheet button[type="submit"]');
  await a.goto(base + '#prefs'); await upToDate(a);
  const potRows = google.tab('pots').slice(1);
  check(potRows.length === 1 && potRows[0][1] === 'Guitar' && potRows[0][3] === 'main-savings' && potRows[0][4] === 5000 && potRows[0][6] === false, 'a pot is written to the pots tab');
  check(google.tab('categories')[0].includes('class') && google.tab('categories').some((r) => r[0] === 'groceries') && google.tab('ledger')[0].includes('class'), 'categories and the ledger carry the need/want column');

  // 3b. A category budget written into the Sheet becomes a goal there, once, and its amount is cleared.
  google.tab('budgets').push(['food', 14000]);
  await syncNow(a);
  const capRows = () => google.tab('goals').slice(1).filter((r) => r[2] === 'cap' && r[3] === 'food' && r[6] === 'month' && r[7] === 14000);
  check(capRows().length === 1 && /Keep Food under ₹14,000 a month/.test(capRows()[0][1]), 'a category budget in the Sheet is written back as a goal');
  check(google.tab('budgets').slice(1).some((r) => r[0] === 'food' && r[1] === 0) && !google.tab('budgets').slice(1).some((r) => r[0] === 'food' && r[1] > 0), 'and its amount in the budgets tab is set to 0');
  await syncNow(a); await syncNow(a);
  check(capRows().length === 1, 'syncing again does not make the goal twice');
  await a.goto(base + '#budgets');
  check(/Food/.test(await a.textContent('.limits')) && /of ₹14,000/.test(await a.textContent('.limits')), 'the limit shows on the Budgets screen');

  // 4. A second device is set up from a link copied on the first, with nothing typed.
  const deviceLink = await a.evaluate(async () => (await import('./js/sync.js')).deviceLink());
  const b = await device(browser, base);
  await b.goto(deviceLink);
  await b.waitForSelector('#sync-now', { timeout: 8000 });
  await upToDate(b);
  check(!b.url().includes('connect='), 'the device link is taken out of the address bar once used');
  await b.goto(base + '#activity');
  check((await text(b)).includes('Lunch') && (await text(b)).includes('Coffee, via chat'), 'a second device set up from the link shows everything');

  // 5. An edit on one device reaches the other; the latest row for an id wins.
  await b.click('.row.tx:has-text("Lunch")');
  await b.click('.keypad [aria-label="Delete last digit"]'); await b.click('.keypad [aria-label="Delete last digit"]'); await b.click('.keypad [aria-label="Delete last digit"]');
  for (const d of ['3', '0', '0']) await b.click(`.keypad [aria-label="${d}"]`);
  await b.click('.sheethead .btn.primary');
  await b.goto(base + '#prefs'); await upToDate(b);
  check(ledgerRows().length === 10, 'an edit appends a row and leaves the old one in place');
  await syncNow(a);
  await a.goto(base + '#home');
  check((await a.textContent('.hero')).replace(/[^0-9]/g, '') === '49520', 'the first device picks up the edit (50,000 − 300 − 180)');

  // 6. Rows that cannot be read are skipped and reported, and nothing breaks.
  google.tab('ledger').push(['bad00001', '2026-12-12T10:00', 'expense', 'lots', 'INR', 'main-savings', '', '', 'food', '', 'Broken amount', '', 'claude', '2026-12-12T10:00:00', false]);
  google.tab('ledger').push(['bad00002', '2026-12-12T10:05', 'expense', 40, 'INR', 'no-such-account', '', '', 'food', '', 'Unknown account', '', 'claude', '2026-12-12T10:05:00', false]);
  await syncNow(a);
  const prefs = await text(a);
  check(prefs.includes('2 rows in the Sheet could not be read') && prefs.includes('ledger, row 12') && prefs.includes('no-such-account'), 'unreadable rows are listed with their row numbers and reasons');
  await a.goto(base + '#home');
  check((await a.textContent('.hero')).replace(/[^0-9]/g, '') === '49520' && a.errors.length === 0, 'unreadable rows are left out without breaking the totals');
  check(ledgerRows().length === 12, 'the app does not alter or remove the unreadable rows');

  // 7. A rejected password or a lost connection keeps changes on the device; they upload once it works again.
  google.password = 'changed-in-the-script';
  await addExpense(a, ['9', '0'], 'While locked out');
  await a.waitForSelector('.pillrow .pill:has-text("Password not accepted")', { timeout: 8000 });
  check(!ledgerRows().some((r) => col(r, 'note') === 'While locked out'), 'with the password rejected, the new row stays on the device');
  check((await a.textContent('.pillrow .pill')).includes('1 change to upload'), 'the app says one change is waiting');
  google.password = 'open-sesame'; google.down = true;
  await a.goto(base + '#prefs'); await a.click('.btn:has-text("Sync now")');
  await a.waitForFunction(() => /No connection/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  check(!ledgerRows().some((r) => col(r, 'note') === 'While locked out'), 'with no connection the row still waits');
  google.down = false;
  await a.click('.btn:has-text("Sync now")'); await upToDate(a);
  check(ledgerRows().filter((r) => col(r, 'note') === 'While locked out').length === 1, 'once the link works again the waiting row is uploaded once');

  // 8. A wrong address or password at connection time is refused, and the device stays as it was.
  const c = await device(browser, base);
  await c.fill('#link-url', 'https://docs.google.com/spreadsheets/d/abc/edit'); await c.fill('#link-key', 'open-sesame');
  await c.click('.btn:has-text("Connect the Sheet")');
  check(/not a web app address/.test(await text(c)), 'a Sheet link is not mistaken for the web app address');
  await c.fill('#link-url', URL_OK.replace('TESTDEPLOYMENT', 'SOMEONEELSE'));
  await c.click('.btn:has-text("Connect the Sheet")');
  await c.waitForFunction(() => /did not answer like a Blip link/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  await c.fill('#link-url', URL_OK); await c.fill('#link-key', 'wrong');
  await c.click('.btn:has-text("Connect the Sheet")');
  await c.waitForFunction(() => /password was not accepted/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  check(/sample data/.test(await text(c)), 'a wrong password connects nothing and leaves the device on sample data');
  await connect(c);
  await c.goto(base + '#activity');
  check((await text(c)).includes('While locked out'), 'the right address and password connect a third device');

  // 8b. A repeat written into the Sheet (as Claude would) is turned into entries by the app: each
  // day once, however many devices are looking, and one that was deleted does not come back.
  const ago = (n) => { const x = new Date('2026-12-18T14:30:00'); x.setDate(x.getDate() - n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  google.tab('recurring').push(['rule0001', 'expense', 900, 'main-savings', '', 'bills', '', 'Broadband', '', 'month', 1, ago(35), '', false, false]);
  const broadband = () => ledgerRows().filter((r) => col(r, 'note') === 'Broadband');
  const liveIn = (p) => p.evaluate(async () => (await import('./js/store.js')).transactions().filter((x) => x.note === 'Broadband').length);
  const quiet = async (p) => { await p.waitForTimeout(2500); await p.goto(base + '#prefs'); await upToDate(p); };
  await syncNow(a); await quiet(a);
  check(broadband().length === 2 && broadband().every((r) => col(r, 'source') === 'repeat' && /^rule0001-\d{6}$/.test(col(r, 'id'))), 'a repeat in the Sheet becomes one entry for each day it fell due');
  await syncNow(b); await quiet(b);
  await syncNow(c); await quiet(c);
  check(broadband().length === 2 && (await liveIn(b)) === 2 && (await liveIn(c)) === 2, 'other devices see the same entries and add none of their own');
  // Two devices that both work it out before either has uploaded still describe one entry, not two.
  google.tab('recurring').push(['rule0002', 'expense', 150, 'main-savings', '', 'bills', '', 'Water can', '', 'week', 1, ago(3), '', true, false]);
  await Promise.all([syncNow(a), syncNow(b)]); await quiet(a); await quiet(b);
  const cans = ledgerRows().filter((r) => col(r, 'note') === 'Water can');
  check(new Set(cans.map((r) => col(r, 'id'))).size === 1 && cans.every((r) => col(r, 'updated_at') === cans[0][google.tab('ledger')[0].indexOf('updated_at')]), 'two devices adding the same repeat write the same row, so it counts once');
  check(/check the amount/.test(col(cans[0], 'flag')), 'a repeat whose amount varies is added flagged for checking');
  await a.evaluate(async () => { const S = await import('./js/store.js'); S.deleteTransaction(S.transactions().find((x) => x.note === 'Broadband').id); });
  await quiet(a); await syncNow(b); await quiet(b); await syncNow(a); await quiet(a);
  check((await liveIn(a)) === 1 && (await liveIn(b)) === 1, 'a repeat entry that was deleted stays deleted on every device');

  // 8c. A device link pasted into the address box connects with no password typed (an app on a
  // phone's home screen has no address bar to open the link in).
  const e2 = await device(browser, base);
  await e2.fill('#link-url', await a.evaluate(async () => (await import('./js/sync.js')).deviceLink()));
  await e2.click('.btn:has-text("Connect the Sheet")');
  await e2.waitForSelector('#sync-now', { timeout: 8000 });
  await e2.goto(base + '#activity');
  check((await text(e2)).includes('While locked out'), 'a device link pasted as the address connects the device');

  // 8d. With a dollar account, the day's exchange rate is fetched, missed days are filled in, and a
  // rate typed by hand is left alone.
  await a.evaluate(async () => { const S = await import('./js/store.js'); S.setRateToday(88); S.addAccount({ name: 'Dollar test', kind: 'bank', currency: 'USD', opening: 10 }); });
  await quiet(a);
  check(google.tab('rates').slice(1).length === 1 && google.tab('rates')[1][1] === 88, 'with no rate service reachable, the rate typed by hand stands');
  google.fx = [3, 2, 1, 0].map((n) => ({ date: ago(n), base: 'USD', quote: 'INR', rate: 92 - n / 10 }));
  check((await a.evaluate(async () => (await import('./js/rates.js')).refresh(true))) === 0, 'a fetched rate does not overwrite one typed today');
  // Yesterday's typed rate, then a fetch: today is added, earlier days are not rewritten.
  await a.evaluate(async (y) => { const S = await import('./js/store.js'); S.lastRate().date = y; S.touch(); }, ago(1));
  check((await a.evaluate(async () => (await import('./js/rates.js')).refresh(true))) === 1, 'a new day\'s rate is fetched');
  await quiet(a);
  const rateRows = google.tab('rates').slice(1);
  check(rateRows.length === 2 && rateRows[0][1] === 88 && rateRows[0][2] === '' && rateRows[1][0] === ago(0) && rateRows[1][1] === 92 && rateRows[1][2] === 'auto', 'the fetched rate is written to the Sheet beside the hand-set one, marked auto');
  google.fx = null;

  // 8e. "Got it" on a notice travels between devices, and so does "Show cleared notes".
  // Two devices that sync at the same moment can each miss what the other is just writing; the
  // next sync of each brings it in. So "they agree" is checked the way it happens: after a round
  // or two of syncing, not after exactly one.
  const converge = async (fn) => { for (let round = 0; round < 4; round++) { if (await until(fn, 2500)) return true; await syncNow(a); await syncNow(b); } return false; };
  const acked = (p, id) => p.evaluate(async (x) => (await import('./js/store.js')).isAcked(x), id);
  const ackOn = (p, id) => p.evaluate(async (x) => (await import('./js/store.js')).ack(x), id);
  const seenIds = () => google.tab('seen').slice(1).filter((r) => r[2] !== true).map((r) => r[0]).sort().join();
  await ackOn(a, 'test:one'); await quiet(a);
  check(seenIds() === 'test:one', 'a dismissed notice is written to the Sheet');
  await syncNow(b);
  check(await acked(b, 'test:one'), 'and is dismissed on the other device after its next sync');
  // Each device dismisses a different one before either has synced: both survive on both.
  await ackOn(a, 'test:two'); await ackOn(b, 'test:three');
  await quiet(a); await quiet(b); await syncNow(a); await quiet(a); await syncNow(b);
  check(await converge(async () => seenIds() === 'test:one,test:three,test:two' && (await acked(a, 'test:three')) && (await acked(b, 'test:two'))), 'dismissals made on two devices at once are joined, none lost');
  // Showing them again on one device shows them again on the other, even if that one has a change of its own waiting.
  await a.evaluate(async () => (await import('./js/store.js')).unackAll()); await quiet(a);
  await ackOn(b, 'test:four'); await quiet(b); await syncNow(a);
  check(await converge(async () => !(await acked(b, 'test:one')) && !(await acked(b, 'test:two')) && (await acked(b, 'test:four')) && (await acked(a, 'test:four')) && seenIds() === 'test:four'), '"Show cleared notes" reaches the other device, and a later dismissal still stands');
  // A device still holding dismissals the old way (on the device alone) uploads them.
  await b.evaluate(() => { const s = JSON.parse(localStorage.getItem('finance-tracker.v1')); s.seen = { 'test:old': '2026-12-01' }; localStorage.setItem('finance-tracker.v1', JSON.stringify(s)); });
  await b.reload(); await quiet(b);
  check(/test:old/.test(seenIds()) && (await acked(b, 'test:old')), 'dismissals kept the old way on a device are uploaded when it updates');
  google.tab('seen').push(['test:ancient', '2026-01-02T10:00:00', false]);
  await ackOn(a, 'test:five'); await quiet(a);
  check(!/test:ancient/.test(seenIds()) && !(await acked(a, 'test:ancient')), 'dismissals too old to matter are dropped');

  // 8f. The status tab: a copy of the headline figures, kept current, and not rewritten for nothing.
  const status = () => Object.fromEntries(google.tab('status').slice(1).map((r) => [r[0], r[1] === '' ? r[2] : r[1]]));
  await syncNow(a); await quiet(a);
  const appSays = await a.evaluate(async () => { const S = await import('./js/store.js'); const m = S.monthStats(S.currentMonth()); return { bal: S.balances()['main-savings'], net: Math.round(S.netWorth().total * 100) / 100, spent: Math.round(m.spent * 100) / 100, rows: S.ledgerRowCount() }; });
  check(status()['balance:main-savings'] === appSays.bal && status().net_worth === appSays.net && status()['month:spent'] === appSays.spent, 'the status tab carries the same balance, net worth and month total the app shows');
  check(status().ledger_rows === ledgerRows().length && /^\d{4}-\d{2}-\d{2}T/.test(status().ledger_as_of), 'and says how much of the ledger it covers');
  const pushes = () => google.calls.filter((c) => c === 'push').length;
  const before = pushes(), copy = JSON.stringify(google.tab('status'));
  await syncNow(b); await syncNow(a); await syncNow(b); await syncNow(a);
  check(pushes() === before && JSON.stringify(google.tab('status')) === copy, 'two devices with the same data do not keep rewriting it');
  // A row another writer appends (Claude in chat) is taken into the figures at the next sync.
  google.tab('ledger').push(['clstatus', ago(0) + 'T08:00', 'expense', 70, 'INR', 'main-savings', '', '', 'food', '', 'Status test', '', 'claude', ago(0) + 'T08:00:10', false]);
  await syncNow(a); await quiet(a);
  check(status()['balance:main-savings'] === appSays.bal - 70 && status().ledger_rows === ledgerRows().length, 'a row written by someone else is counted in the status tab after the next sync');

  // 9. Disconnecting returns to sample data and leaves the Sheet alone.
  const rowsBefore = ledgerRows().length;
  await c.goto(base + '#prefs');
  await c.click('#prefs-tabs button:has-text("Sheet")'); await c.click('.btn.danger'); await c.click('.btn.danger');
  await c.waitForSelector('.btn:has-text("Connect the Sheet")');
  check(ledgerRows().length === rowsBefore && /sample data/.test(await text(c)), 'disconnecting does not change the Sheet');

  // 10. Import first, connect after: the file's data lives on the device, then fills an empty Sheet.
  google.reset();
  const d = await device(browser, base);
  const row = (id, ts, type, amount, account, extra = {}) => ({ id, ts, type, amount, currency: 'INR', account, to_account: '', to_amount: '', category: '', subcategory: '', note: '', tags: '', source: 'import', updated_at: ts + ':00', deleted: false, place: '', flag: '', class: '', ...extra });
  const file = { blip_import: 1, accounts: [{ id: 'bank-a', name: 'Bank A', kind: 'bank', currency: 'INR', opening: 1000, archived: false, icon: '🏦' }, { id: 'p-asha', name: 'Asha', kind: 'receivable', currency: 'INR', opening: 0, archived: false, icon: '' }],
    categories: [{ id: 'food', name: 'Food', parent: '', type: 'expense', color: '#FF9153', icon: '🥘', class: 'need' }, { id: 'sweets', name: 'Sweets', parent: 'food', type: 'expense', color: '', icon: '🍬', class: 'want' }],
    budgets: [], rates: [], goals: [], pots: [], notes: [],
    ledger: [row('imp00001', '2026-11-02T00:00', 'expense', 120, 'bank-a', { category: 'food', subcategory: 'sweets', note: 'Chocolate' }), row('imp00002', '2026-11-03T10:00', 'transfer', 300, 'bank-a', { to_account: 'p-asha', note: 'Lent' }),
      row('imp00003', '2026-11-04T10:00', 'refund', 20, 'bank-a', { category: 'food', flag: 'refund: which category?' }), row('imp00004', '2026-11-05T10:00', 'expense', 50, 'nowhere', { category: 'food' })] };
  await d.setInputFiles('#import-file', { name: 'blip-import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await d.waitForFunction(() => /Imported 3 transactions/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  check(/1 could not be read/.test(await text(d)) && /3 transactions on this device only/.test(await text(d)), 'a file is imported onto the device, and a row it cannot read is reported');
  await d.goto(base + '#home');
  check((await d.textContent('.hero')).replace(/[^0-9]/g, '') === '900' && /On this device only/.test(await text(d)), 'imported data works before any Sheet is connected (1,000 − 120 + 20)');
  check(ledgerRows === ledgerRows && !google.tab('ledger'), 'nothing reaches a Sheet until one is connected');
  await d.setInputFiles('#import-file', []).catch(() => {});
  await d.goto(base + '#prefs');
  await d.setInputFiles('#import-file', { name: 'blip-import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await d.waitForFunction(() => /3 were already here/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  check(true, 'importing the same file twice adds nothing');
  await d.evaluate(async () => { const S = await import('./js/store.js'); S.updateAccount(S.account('bank-a'), { name: 'My bank', kind: 'bank', icon: '🏦' }); });
  file.ledger[0].note = 'Dark chocolate'; file.accounts[0].opening = 2000;
  await d.setInputFiles('#import-file', { name: 'blip-import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await d.waitForFunction(() => /1 updated/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  const again = await d.evaluate(async () => { const S = await import('./js/store.js'); return { note: S.transactions().find((x) => x.id === 'imp00001').note, rows: S.ledgerRowCount(), name: S.account('bank-a').name, opening: S.account('bank-a').opening }; });
  check(again.note === 'Dark chocolate' && again.rows === 3 && again.name === 'My bank' && again.opening === 2000, 'a newer file corrects entries in place, takes new figures, and keeps what the owner renamed');
  file.accounts[0].opening = 1000;
  await d.setInputFiles('#import-file', { name: 'blip-import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await d.waitForFunction(() => /2 were already here/.test(document.querySelector('main').textContent) || /3 were already here/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  await connect(d);
  check(ledgerRows().length === 3 && google.tab('accounts').length === 3 && google.tab('categories').length === 3, 'connecting afterwards uploads the imported data and adds no starter categories');
  check(col(ledgerRows()[0], 'ts') === '2026-11-02T00:00' && col(ledgerRows()[0], 'note') === 'Dark chocolate' && col(ledgerRows()[2], 'flag') === 'refund: which category?' && d.errors.length === 0, 'imported rows arrive in the Sheet as last imported');

  // 10b. A refile file: a new set of categories and the entries that move with it, applied by the
  //      app to the ledger it holds. Earlier filings stay in the Sheet; a second run changes nothing.
  const rf_fresh = await device(browser, base);
  const rfCat = (id, name, parent, extra = {}) => ({ id, name, parent, type: 'expense', color: parent ? '' : '#F78FB3', icon: '🍬', class: 'want', archived: false, budget: '', ...extra });
  const rf_plan = { blip_refile: 1,
    categories: [{ id: 'food', parent: '', name: 'Food & drink' }, rfCat('treats', 'Treats', ''), { id: 'sweets', parent: 'treats', was: 'food', name: 'Sweet things' }, rfCat('cake', 'Cake', 'treats', { budget: 'out' })],
    entries: [['imp00001', 'food', 'sweets', 'treats', 'cake', 'refiled: cake or sweets?'], ['imp00003', 'food', '', 'treats', 'sweets', ''], ['later001', 'food', 'sweets', 'treats', 'cake', ''], ['nope0000', 'food', '', 'treats', 'cake', '']] };
  const rf_asFile = (o) => ({ name: 'refile.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) });
  await rf_fresh.setInputFiles('#import-file', rf_asFile(rf_plan));
  await rf_fresh.waitForFunction(() => /holds your data/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  check(/sample data/.test(await text(rf_fresh)), 'a refile file is refused on a device showing sample data, which stays as it was');
  await rf_fresh.context().close();
  // Two entries made after the file was written: one the file expects elsewhere, one a pair still covers.
  await d.evaluate(async () => {
    const S = await import('./js/store.js');
    const tx = (id, sub, note) => S.saveTransaction({ id, ts: '2026-11-09T09:00', type: 'expense', amount: 40, currency: 'INR', account: 'bank-a', category: 'food', subcategory: sub, note });
    tx('later001', '', 'Tea'); tx('later002', 'sweets', 'Toffee');
    S.addGoal({ text: 'Fewer sweets', kind: 'cap', category: 'food', subcategory: 'sweets', period: 'month', limit: 500 });
  });
  await syncNow(d);
  const rf_before = ledgerRows().length;
  await d.setInputFiles('#import-file', rf_asFile({ ...rf_plan, pairs: [['food', 'sweets', 'treats', 'toffee']] }));
  await d.waitForFunction(() => /Nothing was changed/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  const rf_untouched = await d.evaluate(async () => { const S = await import('./js/store.js'); return S.ledgerRowCount() + ':' + S.category('food').name + ':' + S.pendingCount(); });
  check(rf_untouched === `${rf_before}:Food:0`, 'a refile file that names a category that does not exist changes nothing');
  await d.setInputFiles('#import-file', rf_asFile(rf_plan));
  await d.waitForFunction(() => /Refiled 3 entries/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  const rf_told = await text(d);
  check(/1 marked to check/.test(rf_told) && /categories are updated/.test(rf_told) && /1 left alone, changed since/.test(rf_told) && /1 in the file (is|are) no longer here/.test(rf_told) && !/hidden categories/.test(rf_told), 'the app says what a refile did: moved, flagged, left alone, missing');
  const rf_filed = await d.evaluate(async () => {
    const S = await import('./js/store.js');
    const at = (id) => { const t = S.transactions().find((x) => x.id === id); return `${t.category}/${t.subcategory}`; };
    return { a: at('imp00001'), b: at('imp00003'), c: at('later001'), e: at('later002'), flag: S.flagged().map((t) => t.id + ':' + t.flag).join(), note: S.transactions().find((x) => x.id === 'imp00001').note,
      cats: S.categories('expense').map((c) => c.icon + c.name + '>' + S.subcategories(c.id).map((x) => x.icon + x.name + x.class).join('+')).join(' | '), goal: S.goals().map((g) => `${g.category}/${g.subcategory}`).join(), out: S.inBudget(S.transactions().find((x) => x.id === 'imp00001')) };
  });
  check(rf_filed.a === 'treats/cake' && rf_filed.b === 'treats/sweets' && rf_filed.c === 'food/' && rf_filed.e === 'treats/sweets' && rf_filed.note === 'Dark chocolate', 'named entries move, one edited since is left where it is, and a pair carries a later entry along: ' + JSON.stringify(rf_filed));
  check(/imp00001:refiled: cake or sweets\?/.test(rf_filed.flag) && rf_filed.cats === '🥘Food & drink> | 🍬Treats>🍬Sweet thingswant+🍬Cakewant' && rf_filed.goal === 'treats/sweets' && rf_filed.out === false, 'a doubtful move is flagged, categories are renamed and re-parented keeping their icons, a goal follows, and a category left out of the budget takes its entries with it');
  await syncNow(d);
  const rf_hist = ledgerRows().filter((r) => col(r, 'id') === 'imp00001');
  check(ledgerRows().length === rf_before + 3 && rf_hist.length === 2 && col(rf_hist[0], 'subcategory') === 'sweets' && col(rf_hist[1], 'category') === 'treats' && col(rf_hist[1], 'updated_at') > col(rf_hist[0], 'updated_at'), 'each move reaches the Sheet as a newer row, with the earlier filing still there');
  check(google.tab('categories').length === 5 && !google.tab('categories').some((r) => r[0] === 'sweets' && r[2] === 'food') && google.tab('goals').slice(1).some((r) => r[3] === 'treats' && r[4] === 'sweets'), 'the Sheet holds the new categories, and a re-parented sub-category is listed once');
  await d.setInputFiles('#import-file', rf_asFile(rf_plan));
  await d.waitForFunction(() => /No entries needed moving/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  const rf_twice = await d.evaluate(async () => { const S = await import('./js/store.js'); return S.ledgerRowCount() + ':' + S.pendingCount(); });
  check(rf_twice === `${rf_before + 3}:0` && /2 were already filed that way/.test(await text(d)) && d.errors.length === 0, 'importing the same refile file again changes nothing');

  // 11. Every screen draws data shaped like a real import: a loan written off, balances set by hand,
  //     a refund, an archived account, dollars, and a person who has been repaid in full.
  const e = await device(browser, base);
  const acc = (id, name, kind, currency = 'INR', extra = {}) => ({ id, name, kind, currency, opening: 0, archived: false, icon: '', ...extra });
  const rich = { blip_import: 1, budgets: [], goals: [], pots: [], notes: [], bundles: [{ id: 'trip', name: 'Hill trip', icon: '🏔️', from: '2026-11-02', to: '2026-11-04', archived: false }], rates: [{ date: '2026-05-01', usd_inr: 96.5 }, { date: '2026-12-01', usd_inr: 92.4 }],
    accounts: [acc('bank', 'Bank', 'bank', 'INR', { opening: 5000 }), acc('usd', 'Dollar wallet', 'wallet', 'USD'), acc('stocks', 'US stocks', 'investment', 'USD'), acc('funds', 'Funds', 'investment'), acc('old', 'Old bank', 'bank', 'INR', { archived: true }),
      acc('p-rtj', 'Rtj', 'receivable'), acc('p-sayan', 'Sayan', 'receivable')],
    categories: [{ id: 'food', name: 'Food', parent: '', type: 'expense', color: '#FF9153', icon: '🥘', class: '' }, { id: 'others', name: 'Others', parent: '', type: 'expense', color: '#8B9199', icon: '🔔', class: '' },
      { id: 'written-off', name: 'Written off', parent: 'others', type: 'expense', color: '', icon: '', class: '' }, { id: 'freelance', name: 'Freelance', parent: '', type: 'income', color: '#C8F250', icon: '💰', class: '' }],
    ledger: [row('r0000001', '2026-11-01T10:00', 'income', 400, 'usd', { currency: 'USD', category: 'freelance' }), row('r0000002', '2026-11-02T10:00', 'transfer', 300, 'usd', { currency: 'USD', to_account: 'bank', to_amount: 27900 }),
      row('r0000003', '2026-11-03T00:00', 'expense', 250, 'bank', { category: 'food', note: 'chocolate' }), row('r0000004', '2026-11-04T10:00', 'transfer', 2000, 'bank', { to_account: 'p-rtj', note: 'Lent for a trip' }),
      row('r0000005', '2026-11-04T10:01', 'expense', 2000, 'p-rtj', { category: 'others', subcategory: 'written-off', note: 'Written off: trip', flag: 'written off in MoneyThings: the date is assumed' }),
      row('r0000006', '2026-11-05T10:00', 'transfer', 1000, 'bank', { to_account: 'p-sayan' }), row('r0000007', '2026-11-20T10:00', 'transfer', 1000, 'p-sayan', { to_account: 'bank' }),
      row('r0000008', '2026-11-06T10:00', 'set', 9000, 'funds', { note: 'Balance set in MoneyThings' }), row('r0000009', '2026-11-07T10:00', 'set', -665, 'bank'), row('r000000a', '2026-11-08T10:00', 'refund', 120, 'bank', { category: 'others' }),
      row('r000000b', '2026-12-02T10:00', 'set', 55.5, 'stocks', { currency: 'USD' }), row('r000000c', '2026-10-01T10:00', 'expense', 10, 'old', { category: 'food' })] };
  await e.setInputFiles('#import-file', { name: 'rich.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rich)) });
  await e.waitForFunction(() => /Imported 12 transactions/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
  const broken = [];
  for (const route of ['home', 'activity', 'insights', 'budgets', 'networth', 'bundles', 'wallet', 'people', 'categories', 'prefs']) {
    await e.goto(base + '#' + route); await e.waitForSelector('h1'); await e.waitForTimeout(150);
    if (/hit a problem/.test(await text(e))) broken.push(route);
  }
  check(broken.length === 0 && e.errors.length === 0, 'every screen draws import-shaped data' + (broken.length || e.errors.length ? ': ' + [...broken, ...e.errors].join(' | ') : ''));
  await e.goto(base + '#people');
  const hiddenFirst = !/Sayan/.test(await text(e)) && /Show \d+ settled/.test(await text(e));
  await e.click('#people-past');
  check(hiddenFirst, 'settled loans are kept out of the way until asked for');
  check(/written off/.test(await text(e)) && /settled|closed/.test(await text(e)), 'written-off and repaid loans both show on Lent and borrowed');
  await e.goto(base + '#bundles'); await e.waitForSelector('.bundlecard');
  check(/Hill trip/.test(await text(e)) && /₹2,250/.test(await e.textContent('.bundlecard')), 'an imported bundle gathers the spending on its days (250 + the 2,000 written off)');
  await e.goto(base + '#wallet');
  check((await text(e)).includes('₹455') && (await text(e)).includes('₹9,000') && !(await text(e)).includes('Old bank'), 'balances set by hand are honoured (−665, then +120 and +1,000), and an archived account is hidden');

  // A subscription, and the payment that names it, reach the Sheet and another device.
  google.reset();
  const f = await device(browser, base);
  await connect(f);
  await addAccount(f, 'Main Savings', 50000);
  await f.goto(base + '#home');
  await addExpense(f, ['9', '9'], 'Plan');
  const planId = await f.evaluate(async () => { const S = await import('./js/store.js'); const x = S.saveSub(null, { name: 'Test plan', icon: 'media', cycle: 'year', ended: '', note: '' }); S.setSub(S.transactions()[0].id, x.id); return x.id; });
  await syncNow(f);
  const planRow = google.tab('subs')[1] || [], paid = ledgerRows().filter((r) => col(r, 'sub') === planId);
  check(planRow[0] === planId && planRow[3] === 'year' && paid.length === 1 && col(paid[0], 'amount') === 99, 'a subscription is written to the subs tab and its payment names it in the ledger: ' + JSON.stringify([planRow, paid.length]));
  const g = await device(browser, base);
  await connect(g);
  const seenOnG = await g.evaluate(async (id) => { const S = await import('./js/store.js'); const x = S.sub(id); return x ? { total: S.subStats(x).total, rate: S.subStats(x).rate, status: S.subStats(x).status } : null; }, planId);
  check(seenOnG && seenOnG.total === 99 && seenOnG.status === 'active' && Math.abs(seenOnG.rate - 99 / 12) < 0.01, 'another device reads the subscription and what it costs: ' + JSON.stringify(seenOnG));

  check(a.errors.length + b.errors.length + c.errors.length + d.errors.length + e.errors.length === 0, 'no errors in any device' + ([...a.errors, ...b.errors, ...c.errors].length ? ': ' + [...a.errors, ...b.errors, ...c.errors].join(' | ') : ''));
  await browser.close();
  server.close();
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
