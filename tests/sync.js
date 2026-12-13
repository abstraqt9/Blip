// Checks sign-in and sync against a stand-in for Google (no real account is
// touched). Run from the repository root:  node tests/sync.js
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

// ---- the stand-in for Google -------------------------------------------
const google = {
  sheet: null,        // { id, title, tabs: { name: [[cells]] } }
  driveOff: false,    // Drive API switched off for the project
  expire: false,      // next API call answers 401
  calls: [],
  reset() { this.sheet = null; this.driveOff = false; this.expire = false; this.calls = []; },
  tab(name) { return this.sheet.tabs[name]; },
};
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const json = (route, status, body) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function wire(ctx) {
  await ctx.route('https://accounts.google.com/**', (route) => {
    const u = new URL(route.request().url());
    const back = `${u.searchParams.get('redirect_uri')}#access_token=test-pass&token_type=Bearer&expires_in=3600&state=${u.searchParams.get('state')}`;
    route.fulfill({ status: 302, headers: { location: back } });
  });
  await ctx.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.route(/https:\/\/(sheets|www)\.googleapis\.com\/.*/, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const u = new URL(req.url());
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    google.calls.push(`${req.method()} ${u.pathname}`);
    if (google.expire) { google.expire = false; return json(route, 401, { error: { message: 'Invalid Credentials' } }); }

    if (u.hostname === 'www.googleapis.com') {
      if (google.driveOff) return json(route, 403, { error: { message: 'Google Drive API has not been used in project 1 before or it is disabled.' } });
      return json(route, 200, { files: google.sheet ? [{ id: google.sheet.id, name: google.sheet.title }] : [] });
    }
    const p = decodeURIComponent(u.pathname);
    if (p === '/v4/spreadsheets' && req.method() === 'POST') {
      const tabs = {};
      for (const s of body.sheets) tabs[s.properties.title] = s.data[0].rowData.map((r) => r.values.map((v) => v.userEnteredValue.stringValue));
      google.sheet = { id: 'sheet-' + 'x'.repeat(24), title: body.properties.title, tabs };
      return json(route, 200, { spreadsheetId: google.sheet.id });
    }
    if (!google.sheet || !p.includes(google.sheet.id)) return json(route, 404, { error: { message: 'Requested entity was not found.' } });
    if (p.endsWith(':batchUpdate') && !p.includes('/values')) return json(route, 200, { replies: [] });
    if (p.endsWith('/values:batchGet')) {
      const valueRanges = u.searchParams.getAll('ranges').map((r) => ({ range: r, values: google.tab(r.split('!')[0]).slice(1) }));
      return json(route, 200, { valueRanges });
    }
    if (p.endsWith(':append')) { google.tab('ledger').push(...body.values); return json(route, 200, { updates: { updatedRows: body.values.length } }); }
    if (p.endsWith('/values:batchUpdate')) {
      for (const d of body.data) { const t = google.tab(d.range.split('!')[0]); d.values.forEach((row, i) => { t[i + 1] = row; }); }
      return json(route, 200, {});
    }
    return json(route, 400, { error: { message: 'stand-in does not know ' + p } });
  });
}

// ---- helpers -------------------------------------------------------------
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + what); };
const ledgerRows = () => google.tab('ledger').slice(1);
const col = (row, name) => row[google.tab('ledger')[0].indexOf(name)];

async function device(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await wire(ctx);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(base + '#prefs');
  await p.waitForSelector('h1');
  return p;
}
const settled = (p) => p.waitForFunction(() => /Up to date|waiting to upload|could not|Sign in again|problem|No connection/i.test(document.querySelector('main').textContent), null, { timeout: 8000 });
const upToDate = (p) => p.waitForFunction(() => /Up to date/.test(document.querySelector('main').textContent), null, { timeout: 8000 });
async function connect(p) {
  await p.click('.btn:has-text("Connect Google Sheets")');
  await p.waitForSelector('.btn:has-text("Open the Sheet")', { timeout: 8000 });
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
const syncNow = async (p) => { await p.goto(p.url().split('#')[0] + '#prefs'); await p.click('.btn:has-text("Sync now")'); await p.waitForTimeout(150); await settled(p); };
const text = (p) => p.textContent('main');

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();

  // 1. First device connects: the app creates the Sheet and leaves sample data behind.
  google.reset();
  const a = await device(browser, base);
  await connect(a);
  check(google.sheet && Object.keys(google.sheet.tabs).join() === 'ledger,accounts,categories,budgets,rates,goals,pots,notes,schema', 'connecting creates a Sheet with the nine tabs');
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
  await a.click('.notice button:has-text("Ask Claude")'); await a.fill('#ask-text', 'Why was October expensive?'); await a.click('.sheet button[type="submit"]');
  check(/Asked Claude on/.test(await a.textContent('.askline')), 'a question for Claude shows as waiting');
  await a.goto(base + '#prefs'); await upToDate(a);
  const noteRows = google.tab('notes').slice(1);
  check(noteRows.length === 2 && /^\d{4}-\d{2}-\d{2}$/.test(noteRows[0][10]) && noteRows[1][2] === 'app' && noteRows[1][5] === 'Why was October expensive?' && noteRows[1][10] === '', 'clearing a note and asking a question are both written to the notes tab');

  // 3d. A pot made in the app is written to the pots tab; an override of need/want travels in the ledger.
  await a.goto(base + '#wallet');
  await a.click('button:has-text("Add a pot")'); await a.fill('#pot-name', 'Guitar'); await a.fill('#pot-saved', '5000'); await a.click('.sheet button[type="submit"]');
  await a.goto(base + '#prefs'); await upToDate(a);
  const potRows = google.tab('pots').slice(1);
  check(potRows.length === 1 && potRows[0][1] === 'Guitar' && potRows[0][3] === 'main-savings' && potRows[0][4] === 5000 && potRows[0][6] === false, 'a pot is written to the pots tab');
  check(google.tab('categories')[0].includes('class') && google.tab('categories').some((r) => r[0] === 'groceries') && google.tab('ledger')[0].includes('class'), 'categories and the ledger carry the need/want column');

  // 4. A second device finds the same Sheet and gets the same data.
  const b = await device(browser, base);
  await connect(b);
  check(google.calls.filter((c) => c === 'POST /v4/spreadsheets').length === 1, 'the second device reuses the Sheet instead of creating another');
  await b.goto(base + '#activity');
  check((await text(b)).includes('Lunch') && (await text(b)).includes('Coffee, via chat'), 'the second device shows everything');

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

  // 7. An expired pass keeps changes on the device, then uploads them after signing in.
  google.expire = true;
  await addExpense(a, ['9', '0'], 'While signed out');
  await a.waitForSelector('.pillrow .pill:has-text("Sign in to sync")', { timeout: 8000 });
  check(!ledgerRows().some((r) => col(r, 'note') === 'While signed out'), 'with the pass expired, the new row stays on the device');
  check((await a.textContent('.pillrow .pill')).includes('1 change to upload'), 'the app says one change is waiting');
  await a.click('.pillrow .pill:has-text("Sign in to sync")');
  await a.waitForSelector('.pillrow .pill:has-text("Synced")', { timeout: 8000 });
  check(ledgerRows().filter((r) => col(r, 'note') === 'While signed out').length === 1, 'after signing in again the waiting row is uploaded once');
  check(new URL(a.url()).hash === '#home', 'the sign-in trip returns to the screen it left, with no pass left in the address');

  // 8. If Drive cannot be searched, the app refuses to guess and asks for the link.
  const before = google.calls.filter((c) => c === 'POST /v4/spreadsheets').length;
  google.driveOff = true;
  const c = await device(browser, base);
  await c.click('.btn:has-text("Connect Google Sheets")');
  await c.waitForSelector('#pref-link', { timeout: 8000 });
  check(google.calls.filter((x) => x === 'POST /v4/spreadsheets').length === before, 'no second Sheet is created when the Drive search fails');
  await c.fill('#pref-link', `https://docs.google.com/spreadsheets/d/${google.sheet.id}/edit`);
  await c.click('form:has(#pref-link) .btn');
  await c.waitForSelector('.btn:has-text("Open the Sheet")', { timeout: 8000 });
  await c.goto(base + '#activity');
  check((await text(c)).includes('While signed out'), 'pasting the Sheet link connects a device to it');

  // 9. Disconnecting returns to sample data and leaves the Sheet alone.
  const rowsBefore = ledgerRows().length;
  await c.goto(base + '#prefs');
  await c.click('.btn.danger'); await c.click('.btn.danger');
  await c.waitForSelector('.btn:has-text("Connect Google Sheets")');
  check(ledgerRows().length === rowsBefore, 'disconnecting does not change the Sheet');

  // 10. First device with Drive search unavailable and no Sheet yet: it can still create one.
  google.reset(); google.driveOff = true;
  const d = await device(browser, base);
  await d.click('.btn:has-text("Connect Google Sheets")');
  await d.click('.btn:has-text("First device: create the Sheet")');
  await d.waitForSelector('.btn:has-text("Open the Sheet")', { timeout: 8000 });
  await upToDate(d);
  check(google.sheet && google.tab('categories').length > 10 && d.errors.length === 0, 'a first device can create the Sheet when Drive cannot be searched');

  check(a.errors.length + b.errors.length + c.errors.length === 0, 'no errors in any device' + ([...a.errors, ...b.errors, ...c.errors].length ? ': ' + [...a.errors, ...b.errors, ...c.errors].join(' | ') : ''));
  await browser.close();
  server.close();
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
