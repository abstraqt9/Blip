// End-to-end check of the app in a phone-sized browser.
// Run from the repository root:  node tests/e2e.js
// Needs Playwright (preinstalled in Claude cloud sessions). Exits non-zero on any failure.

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

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + what); };
const num = (s) => Number(s.replace(/[^0-9.-]/g, ''));

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  // Reduced motion makes numbers show their final value at once, so they can be read straight away.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  // The checks assume a month with some days behind it. On the 1st the sample month is empty, so the
  // app is given a clock that starts mid-month and runs on from there.
  await ctx.clock.install({ time: new Date('2026-12-18T14:30:00') });
  const p = await ctx.newPage();
  const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(e.message));
  const key = (k) => p.click(`.keypad [aria-label="${k}"]`);
  const save = async () => { await p.click('.sheethead .btn.primary'); await p.waitForTimeout(150); };
  const hero = () => p.textContent('.hero');

  for (const route of ['home', 'activity', 'insights', 'budgets', 'networth', 'bundles', 'wallet', 'people', 'categories', 'prefs']) {
    await p.goto(base + '#' + route);
    await p.waitForSelector('h1');
  }
  check(errors.length === 0, 'every screen loads without errors');

  await p.goto(base + '#home');
  const start = await hero();

  await p.click('.fab');
  for (const k of ['1', '2', '0', 'Plus', '3', '5']) await key(k);
  check((await p.textContent('.bignum')).includes('155'), 'keypad adds 120 + 35');
  await p.fill('#tx-note', 'Test lunch #trip');
  await save();
  check((await p.textContent('.card.list')).includes('Test lunch #trip'), 'a new expense shows in Recent');
  check((await p.textContent('.toast')).includes('Saved'), 'saving shows a confirmation');
  check(num(start) - num(await hero()) === 155, 'an expense lowers net worth by its amount');

  await p.click('.card.list .row.tx >> nth=0');
  for (let i = 0; i < 3; i++) await key('Delete last digit');
  for (const k of ['2', '0', '0']) await key(k);
  await save();
  check(num(start) - num(await hero()) === 200, 'an edit replaces the old amount');
  await p.click('.card.list .row.tx >> nth=0');
  await p.click('.btn.danger'); await p.click('.btn.danger');
  await p.waitForTimeout(150);
  check((await hero()) === start, 'a delete restores net worth');

  await p.click('.fab');
  await p.click('.seg button:has-text("Transfer")');
  await p.click('.field:has-text("From")'); await p.click('.picker .row:has-text("USD account")');
  await p.click('.field:has-text("To")'); await p.click('.picker .row:has-text("Main Savings")');
  for (const k of ['1', '0', '0']) await key(k);
  check(num(await p.inputValue('#tx-arrives')) > 100, 'a dollar-to-rupee transfer pre-fills the amount that arrives');
  const dayRate = Number(await p.getAttribute('#tx-rate', 'placeholder'));
  check(Math.abs(Number(await p.inputValue('#tx-rate')) - dayRate) < 0.01, 'the transfer shows the rate it is using');
  await p.fill('#tx-rate', '85.5');
  check((await p.inputValue('#tx-arrives')) === '8550' && /less/.test(await p.textContent('#tx-ratenote')), 'typing a rate for this transfer works out what arrives and what the conversion cost');
  await p.fill('#tx-arrives', '9000');
  check((await p.inputValue('#tx-rate')) === '90', 'typing what arrived shows the rate that implies');
  await p.fill('#tx-rate', ''); await p.fill('#tx-arrives', String(Math.round(100 * dayRate)));
  await save();
  check((await hero()) === start, 'a transfer leaves net worth unchanged');

  const owed = (text) => num(text.split('You owe')[0]);
  const owedBefore = owed(await p.textContent('.strip'));
  await p.click('.fab');
  await p.click('.seg button:has-text("People")');
  await p.click('.field:has-text("Person")');
  await p.fill('#new-person', 'Rohan'); await p.click('.picker .inline .btn');
  for (const k of ['1', '0', '0', '0']) await key(k);
  await save();
  check((await hero()) === start, 'lending leaves net worth unchanged');
  check(owed(await p.textContent('.strip')) - owedBefore === 1000, 'lending raises what is owed to you by the amount lent');

  await p.click('.fab'); await save();
  check((await p.textContent('.error')).includes('above zero'), 'a zero amount is refused');
  await p.click('.sheethead .iconbtn');

  await p.goto(base + '#activity');
  await p.click('.chip:has-text("Lent and borrowed")');
  const rows = await p.locator('.daylist .row.tx').allTextContents();
  check(rows.length > 0 && rows.every((r) => /Lent to|repaid|Borrowed|Repaid/.test(r)), 'the people filter shows only people rows');

  await p.goto(base + '#wallet');
  await p.click('.rowmain:has-text("Cash")');
  check(/Balance/.test(await p.textContent('.sheet')) && /To archive this account, empty it first/.test(await p.textContent('.sheet')), 'tapping an account opens it, and an account holding money cannot be archived');
  check((await p.locator('#acc-name').count()) === 0 && (await p.locator('.sheet .picgrid').count()) === 0 && /Edit/.test(await p.textContent('#acc-edit')), 'an account opens on its balance, with name, icon and type folded away');
  await p.click('#acc-edit');
  await p.fill('#acc-name', 'Pocket cash'); await p.click('.sheet button[type="submit"]');
  check((await p.textContent('main')).includes('Pocket cash'), 'an account can be renamed');
  await p.click('.rowmain:has-text("Pocket cash")');
  await p.click('.sheet button:has-text("See its transactions")');
  await p.waitForSelector('.daylist');
  check((await p.textContent('main')).includes('Pocket cash only'), 'an account leads to its own transactions');
  await p.click('[aria-label^="Filters"]');
  await p.click('#filter-category'); await p.click('.selectopt:has-text("Food")');
  await p.click('#filter-class button:has-text("Wants")');
  await p.click('.sheet button:has-text("Show")');
  const filtered = await p.locator('.row.tx .meta').allTextContents();
  check(filtered.length > 0 && filtered.every((m) => /Food ›/.test(m) && /Pocket cash/.test(m)) && (await p.locator('.filterchip').count()) === 3, 'Activity can be filtered by account, category and need or want together');
  await p.click('.chip:has-text("Clear all")');
  check((await p.locator('.filterchip').count()) === 0, 'filters can be cleared');
  // Neither: the expenses with no need or want, and only those (never a transfer or income).
  await p.evaluate(async () => { const S = await import('./js/store.js'); const c = S.categories('expense')[0]; window.__cls = [c, ...S.subcategories(c.id)].map((x) => [x, x.class]); window.__cls.forEach(([x]) => S.setClass(x, '')); });
  await p.click('[aria-label^="Filters"]'); await p.click('#filter-class button:has-text("Neither")'); await p.click('.sheet button:has-text("Show")');
  const none = await p.evaluate(async () => { const S = await import('./js/store.js'); const want = S.transactions().filter((t) => (t.type === 'expense' || t.type === 'refund') && S.monthKey(t.ts) === S.currentMonth() && S.classOf(t) === '').length; return { want, rows: document.querySelectorAll('.daylist .row.tx').length, chip: document.querySelector('.filterchip').textContent, moved: document.querySelectorAll('.daylist .row.tx .move').length }; });
  check(none.want > 3 && none.rows === Math.min(none.want, 200) && none.moved === 0 && /Neither need nor want/.test(none.chip), 'Activity can show the expenses that are neither a need nor a want: ' + JSON.stringify(none));
  await p.evaluate(() => import('./js/store.js').then((S) => window.__cls.forEach(([x, cls]) => S.setClass(x, cls))));
  await p.click('#act-reset');
  // The underlined switches must be on screen at every width (they once shared a class name with
  // the phone's bottom bar and vanished on wide screens).
  const segs = [];
  for (const width of [390, 1280]) { await p.setViewportSize({ width, height: 844 }); await p.waitForTimeout(150); segs.push(await p.evaluate(() => { const r = document.querySelector('#act-range').getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); })); }
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(150);
  check(segs.every((x) => !/^0x|x0$/.test(x)), 'the Month, Year and All time switch is visible on a phone and on a wide screen: ' + segs.join(', '));
  await p.goto(base + '#wallet');
  await p.click('[aria-label="Add account"]'); await p.fill('#acc-name', 'Old wallet'); await p.click('.sheet button[type="submit"]');
  await p.click('.rowmain:has-text("Old wallet")');
  await p.click('.sheet button:has-text("Archive this account")'); await p.click('.sheet button:has-text("Tap again")');
  check(!(await p.textContent('main')).includes('Old wallet'), 'an empty account can be archived');

  await p.goto(base + '#categories');
  await p.waitForSelector('.catcard');
  await p.click('[aria-label="Add an expense category"]');
  await p.click('.sheet button[type="submit"]');
  check(/Give it a name/.test(await p.textContent('.sheet .error')), 'a category needs a name');
  await p.fill('#cat-name', 'Pets'); await p.click('.sheet .swatch >> nth=4'); await p.click('#cat-class button:has-text("Need")');
  await p.click('.sheet button[type="submit"]');
  await p.click('[aria-label="Add a sub-category to Pets"]');
  await p.fill('#cat-name', 'Vet visits'); await p.click('.sheet button[type="submit"]');
  check(/Vet visits/.test(await p.textContent('.catcard:has-text("Pets")')) && /Need/.test(await p.textContent('.catcard:has-text("Pets") .cathead')), 'a category and a sub-category can be added, with a colour and need or want');

  await p.click('[aria-label="Edit Pets"]');
  check((await p.locator('#cat-name').count()) === 0 && (await p.locator('.sheet .picgrid').count()) === 0 && (await p.locator('.sheet .swatch').count()) === 0 && (await p.locator('#cat-class').count()) === 0
    && /Pets/.test(await p.textContent('#cat-edit')) && /Edit/.test(await p.textContent('#cat-edit')) && (await p.locator('.sheet .sublist').count()) === 1,
    'a category opens on its sub-categories, with name, icon, colour and the rest folded behind Edit');
  await p.click('#cat-edit');
  await p.click('.sheet [aria-label="Use the hobbies picture"]');
  await p.fill('#cat-sub', 'Food and treats'); await p.click('.subadd .btn');
  check((await p.locator('.sublist .row').count()) === 2, 'sub-categories can be added from inside the category');
  await p.fill('#cat-name', 'Pets & co'); await p.click('.sheet button[type="submit"]');
  check((await p.getAttribute('[aria-label="Edit Pets & co"] .cattile img.pic', 'src')).includes('hobbies') && (await p.locator('.sheet input[placeholder*="emoji"]').count()) === 0 && /Food and treats/.test(await p.textContent('.catcard:has-text("Pets & co")')), 'a category can be renamed and given an icon');

  // An icon can be one of the app's own pictures instead of an emoji: stored by its name, drawn as an image.
  await p.click('[aria-label="Edit Pets & co"]'); await p.click('#cat-edit');
  await p.click('.sheet [aria-label="Use the groceries picture"]');
  await p.click('.sheet button[type="submit"]');
  await p.waitForSelector('[aria-label="Edit Pets & co"] .cattile img.pic');
  const petPic = await p.evaluate(async () => {
    const S = await import('./js/store.js'); const img = document.querySelector('[aria-label="Edit Pets & co"] .cattile img.pic');
    await img.decode().catch(() => {});
    return { icon: S.categories('expense').find((c) => c.name === 'Pets & co').icon, src: img.getAttribute('src'), drawn: img.naturalWidth, size: Math.round(img.getBoundingClientRect().width) };
  });
  check(petPic.icon === 'groceries' && /icons\/pack\/groceries\.webp$/.test(petPic.src) && petPic.drawn > 0 && petPic.size >= 46 && petPic.size <= 56, 'a category can be given one of the app\'s pictures, stored by its name: ' + JSON.stringify(petPic));
  // A picture's name must never be printed: give every category one and read each screen's text.
  const emojiBefore = await p.evaluate(async () => { const S = await import('./js/store.js'); const was = S.categories().flatMap((c) => [c, ...S.subcategories(c.id)]).map((c) => [c, c.icon]); was.forEach(([c]) => S.setIcon(c, 'meals-coffee')); window.__icons = was; return was.length; });
  const leaked = [];
  for (const route of ['home', 'activity', 'insights', 'budgets', 'bundles', 'wallet', 'categories']) { await p.goto(base + '#' + route); await p.waitForSelector('h1'); await p.waitForTimeout(120); if (/meals-coffee/.test(await p.textContent('main'))) leaked.push(route); }
  check(emojiBefore > 5 && leaked.length === 0, 'no screen prints the name of a picture in place of the picture' + (leaked.length ? ': ' + leaked.join(', ') : ''));
  await p.evaluate(() => import('./js/store.js').then((S) => window.__icons.forEach(([c, icon]) => S.setIcon(c, icon))));
  await p.goto(base + '#categories'); await p.waitForSelector('[aria-label="Edit Pets & co"]');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.setIcon(S.categories('expense').find((c) => c.name === 'Pets & co'), 'no-such-picture'); });
  await p.waitForFunction(() => !document.querySelector('[aria-label="Edit Pets & co"] .cattile img'));
  check(!/no-such-picture/.test(await p.textContent('main')) && (await p.textContent('[aria-label="Edit Pets & co"] .cattile')).trim() === 'P', 'an icon naming a picture this version lacks shows as no icon, never as a word');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.setIcon(S.categories('expense').find((c) => c.name === 'Pets & co'), '🐾'); });
  await p.click('[aria-label="Edit Food and treats"]'); await p.click('#cat-edit');
  check(/Same as Pets & co \(Need\)/.test(await p.textContent('#cat-class')), 'a sub-category follows its category for need or want until set');
  await p.click('.sheet button:has-text("Hide this sub-category")'); await p.click('.sheet button:has-text("Tap again")');
  check(!/Food and treats/.test(await p.textContent('.catcols')) && /Hidden · 1/.test(await p.textContent('.hiddencats')), 'a sub-category can be hidden');
  await p.click('.hiddencats .plainbtn'); await p.click('.hiddencats button:has-text("Show again")');
  check(/Food and treats/.test(await p.textContent('.catcols')), 'and brought back');

  await p.goto(base + '#budgets');
  await p.click('.btn:has-text("Change monthly budget")');
  await p.fill('#budget-amount', '30000'); await p.click('.form .btn.primary');
  // A limit on one kind of spending is a goal: added here, it is the same object Home lists under Goals.
  // A limit can be narrowed to wants (or needs) inside a category: only expenses classed that way count.
  const narrowed = await p.evaluate(async () => {
    const S = await import('./js/store.js'), I = await import('./js/insights.js');
    const g = S.addGoal({ text: '', kind: 'cap', category: 'food', period: 'month', limit: 3000, class: 'want' }); g.text = I.goalText(g);
    const month = S.currentMonth(), mine = (cls) => S.transactions().filter((t) => (t.type === 'expense' || t.type === 'refund') && S.monthKey(t.ts) === month && t.category === 'food' && (!cls || S.classOf(t) === cls)).reduce((s, t) => s + (t.type === 'refund' ? -1 : 1) * S.toInr(t.amount, t.currency, S.dayKey(t.ts)), 0);
    const row = I.monthLimits(month).find((x) => x.goal === g);
    const out = { text: g.text, label: I.scopeLabel(g), spent: Math.round(row.spent), wants: Math.round(mine('want')), all: Math.round(mine('')), allWants: I.scopeLabel({ kind: 'cap', class: 'want' }) };
    S.archiveGoal(g); return out;
  });
  check(narrowed.text === 'Keep Food (wants) under ₹3,000 a month' && narrowed.spent === narrowed.wants && narrowed.wants < narrowed.all && narrowed.allWants === 'Wants', 'a limit can cover only the wants inside a category: ' + JSON.stringify(narrowed));
  const limitsBefore = await p.locator('.limits .budgetrow').count();
  check(limitsBefore === 3 && /Food/.test(await p.textContent('.limits')) && /Cabs/.test(await p.textContent('.limits')), 'the Budgets screen lists the goals that cap a month');
  await p.click('.limits button:has-text("Add a limit")');
  await p.click('.sheet button[type="submit"]');
  check(/Enter the limit/.test(await p.textContent('.sheet .error')), 'a new limit needs an amount');
  await p.click('#goal-cat'); await p.waitForSelector('.selectopt');
  const offered = await p.locator('.selectopt').allTextContents();
  await p.click('.selectopt:has-text("Travel")');
  check((await p.locator('#goal-class button').count()) === 3 && offered.length > 3, 'a new limit offers needs only or wants only, beside the category: ' + offered.length + ' ' + (await p.locator('#goal-class button').count()));
  check(/a month on this over the last three months|Nothing was spent on this/.test(await p.textContent('.sheet')), 'the sheet says what you usually spend there');
  await p.fill('#goal-limit', '2500'); await p.click('.sheet button[type="submit"]');
  check((await p.locator('.limits .budgetrow').count()) === limitsBefore + 1 && /of ₹2,500/.test(await p.textContent('.limits')), 'a new limit appears on the Budgets screen');
  await p.click('.limits .budgetrow:has-text("Travel")');
  check(/Keep Travel under ₹2,500 a month/.test(await p.textContent('.sheet')), 'a limit added without a sentence is worded by the app');
  await p.fill('#goal-newlimit', '3000'); await p.click('.sheet button:has-text("Save amount")');
  check(/of ₹3,000/.test(await p.textContent('.limits')), 'a limit can be changed');
  await p.goto(base + '#home');
  check(/Keep Travel under ₹3,000 a month/.test(await p.textContent('.goals')), 'the same limit is a goal on Home, its sentence kept up to date');
  await p.click('.goalrow:has-text("Keep Travel under")');
  await p.click('.sheet button:has-text("Remove this goal")'); await p.click('.sheet button:has-text("Tap again")');
  await p.goto(base + '#budgets');
  check((await p.locator('.limits .budgetrow').count()) === limitsBefore, 'removing the goal removes the limit');
  // A category budget left by an older version becomes a goal when the app starts.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('finance-tracker.v1')); s.budgets.push({ category: 'health', amount: 2000 }); localStorage.setItem('finance-tracker.v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(300);
  check(/Health/.test(await p.textContent('.limits')) && /of ₹2,000/.test(await p.textContent('.limits')), 'an old category budget is turned into a goal');
  check(await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('finance-tracker.v1')); return s.budgets.every((b) => b.category === '*' || b.amount === 0) && s.goals.filter((g) => g.category === 'health' && g.kind === 'cap').length === 1; }), 'and is kept in one place only');
  await p.reload(); await p.waitForTimeout(300);
  check(await p.evaluate(() => JSON.parse(localStorage.getItem('finance-tracker.v1')).goals.filter((g) => g.category === 'health' && g.kind === 'cap').length === 1), 'starting again does not make it twice');
  await p.click('.limits .budgetrow:has-text("Health")');
  await p.click('.sheet button:has-text("Remove this goal")'); await p.click('.sheet button:has-text("Tap again")');
  check((await p.textContent('main')).includes('30,000'), 'the monthly budget can be changed');

  // Net worth: ranges, and reading a day by dragging across the chart.
  await p.goto(base + '#networth'); await p.waitForSelector('.scrub .plot');
  const headline = () => p.textContent('.nwhead');
  const idle = await headline();
  check(/today/.test(idle) && /past 6 months/.test(idle), 'net worth opens on today over the past six months');
  await p.click('.seg button:has-text("1M")');
  check(/past month/.test(await headline()), 'choosing a range changes the period');
  const plot = await p.locator('.scrub .plot').boundingBox();
  await p.mouse.move(plot.x + plot.width * 0.3, plot.y + plot.height / 2);
  const mid = await headline();
  check(/ on (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d/.test(mid) && /since/.test(mid) && mid !== idle, 'moving across the chart reads that day, with its change since the start');
  await p.mouse.move(plot.x + plot.width * 0.8, plot.y + plot.height / 2);
  check((await headline()) !== mid, 'a different point on the chart gives a different day');
  await p.mouse.move(plot.x - 40, plot.y - 40);
  check(/today/.test(await headline()), 'leaving the chart returns to today');
  await p.focus('.scrub .plot'); await p.keyboard.press('ArrowLeft');
  check(/ on /.test(await headline()), 'the chart can be stepped through with the arrow keys');
  await p.keyboard.press('Escape');
  await p.click('.seg button:has-text("Invested")');
  check(/Investments today/.test(await headline()), 'the chart can show one part of net worth');

  // Home: what Blip noticed, the budget card, goals.
  await p.goto(base + '#home'); await p.waitForSelector('.notice');
  const pager = async () => Number(((await p.textContent('.notice .pager .meta')).match(/of (\d+)/) || [])[1]);
  const firstNote = await p.textContent('.notice h3');
  const notes = await pager();
  check(notes >= 2 && firstNote.length > 10, 'the top card lists what Blip noticed');
  check((await p.locator('.notice .facts .stack').count()) >= 2, 'a notice shows the numbers behind it');
  await p.click('.notice [aria-label="Next note"]');
  check((await p.textContent('.notice h3')) !== firstNote, 'the notices can be paged through');
  await p.click('.notice [aria-label="Previous note"]');
  await p.click('.notice button:has-text("Got it")');
  const openTitles = () => p.evaluate(async () => (await import('./js/insights.js')).openNotices().map((n) => n.title));
  check((await p.textContent('.notice h3')) !== firstNote && !(await openTitles()).includes(firstNote), '"Got it" clears a notice and shows the next');
  check(/left of|over/.test(await p.textContent('.budgetcard')) && (await p.locator('.budgetcard .tightrow').count()) > 0, 'the budget card shows what is left and the tightest categories');
  const goalsBefore = await p.locator('.goalrow').count();
  check(goalsBefore === 6 && /On track|Holding|Slipping/.test(await p.textContent('.goals')), 'goals show how each is going');
  await p.click('.goals button:has-text("Add a goal")');
  await p.fill('#goal-text', 'less than 150rs spends on most weekdays');
  check((await p.inputValue('#goal-limit')) === '150' && (await p.getAttribute('#goal-period', 'data-value')) === 'day' && (await p.getAttribute('#goal-days', 'data-value')) === 'weekdays', 'a goal sentence is read into a limit, a period and days');
  await p.fill('#goal-text', 'Spend less on coffee please');
  check((await p.getAttribute('#goal-cat', 'data-value')) === 'food' && (await p.getAttribute('#goal-sub', 'data-value')) === 'coffee' && (await p.locator('#goal-limit').count()) === 0, 'a goal sentence is matched to a sub-category');
  // The sentence can say wants or needs, and the sheet says back what it understood before saving.
  const readBack = [];
  for (const [text, cls] of [['Limit 3000 for food under type wants monthly', 'want'], ['I want to spend less on coffee', ''], ['Keep needs under 9000', 'need']]) { await p.fill('#goal-text', text); readBack.push([(await p.getAttribute('#goal-class', 'data-value')) === cls, await p.textContent('#goal-read')]); }
  check(readBack.every((r) => r[0]) && /Keep Food \(wants\) under ₹3,000 a month/.test(readBack[0][1]) && /Keep Needs under ₹9,000 a month/.test(readBack[2][1]), 'a goal sentence can name wants or needs, and the sheet shows how it was read: ' + JSON.stringify(readBack));
  await p.fill('#goal-text', 'Spend less on coffee');
  await p.fill('#goal-text', 'Eating out under 2k a month');
  await p.click('.sheet button[type="submit"]');
  check((await p.locator('.goalrow').count()) === goalsBefore + 1 && /of ₹2,000 this month/.test(await p.textContent('.goals')), 'a new goal is added and scored at once');
  await p.click('.goalrow:has-text("Eating out under 2k")');
  check(await p.isVisible('#goal-entries'), 'an open goal offers its entries');
  await p.click('#goal-entries'); await p.waitForSelector('#act-reset');
  const goalRows = await p.evaluate(async () => { const S = await import('./js/store.js'); const g = S.goals().find((x) => /Eating out under 2k/.test(x.text)); return { want: S.transactions().filter((t) => S.monthKey(t.ts) === S.currentMonth() && (t.type === 'expense' || t.type === 'refund') && S.inScope(t, S.goalScope(g))).length, shown: document.querySelectorAll('.row.tx').length }; });
  check(/#activity/.test(p.url()) && goalRows.shown === goalRows.want, 'a goal opens the entries it counts this month in Activity: ' + JSON.stringify(goalRows));
  await p.click('#act-reset'); await p.goto(base + '#home'); await p.waitForSelector('.goalrow');
  await p.click('.goalrow:has-text("Eating out under 2k")');
  await p.click('.sheet button:has-text("Remove this goal")'); await p.click('.sheet button:has-text("Tap again")');
  check((await p.locator('.goalrow').count()) === goalsBefore, 'a goal can be removed');

  // A goal's words are a list, looked for at the start of a word in the note, the place and the tags.
  const words = await p.evaluate(async () => { const S = await import('./js/store.js'); const e = (note, extra) => ({ type: 'expense', category: 'food', subcategory: 'coffee', note, place: '', tags: '', ...extra });
    const sc = { word: 'coffee, cappuccino, tea' };
    return { plain: S.inScope(e('Coffee'), sc), other: S.inScope(e('Iced cappuccino'), sc), plural: S.inScope(e('two coffees'), sc), inside: S.inScope(e('steak dinner'), sc), place: S.inScope(e('lunch', { place: 'Tea Stall' }), sc), tag: S.inScope(e('lunch', { tags: 'work,coffee' }), sc), miss: S.inScope(e('lunch'), sc),
      both: S.inScope(e('lunch', { category: 'food', subcategory: 'eating-out' }), { category: 'food', subcategory: 'coffee', word: 'latte' }),
      eitherCat: S.inScope(e('lunch'), { category: 'food', subcategory: 'coffee', word: 'latte', match: 'any' }), eitherWord: S.inScope(e('latte', { category: 'gifts', subcategory: '' }), { category: 'food', subcategory: 'coffee', word: 'latte', match: 'any' }),
      neither: S.inScope(e('lunch', { category: 'gifts', subcategory: '' }), { category: 'food', subcategory: 'coffee', word: 'latte', match: 'any' }) }; });
  check(words.plain && words.other && words.plural && !words.inside && words.place && words.tag && !words.miss && !words.both && words.eitherCat && words.eitherWord && !words.neither, 'a goal can name several words, found in the note, place or tags, with its category or instead of it: ' + JSON.stringify(words));

  // A weekly goal opens Activity on this week, listing exactly what it adds up.
  const wk = await p.evaluate(async () => { const S = await import('./js/store.js'), I = await import('./js/insights.js'); const t = S.today(), monday = S.addDays(t, -S.weekdayOf(t));
    S.saveTransaction({ ts: `${monday}T09:00`, type: 'expense', amount: 140, currency: 'INR', account: 'main-savings', category: 'gifts', subcategory: '', note: 'Flat white for Asha', tags: '' });
    S.saveTransaction({ ts: `${S.addDays(monday, -2)}T09:00`, type: 'expense', amount: 999, currency: 'INR', account: 'main-savings', category: 'gifts', subcategory: '', note: 'flat white last week', tags: '' });
    const g = S.addGoal({ text: 'Weekly flat whites', kind: 'cap', period: 'week', limit: 500, word: 'flat white, cortado', tuned: t });
    return { id: g.id, monday, line: I.goalStatus(g).line, rule: I.scopeFull(g), label: I.scopeLabel(g) }; });
  await p.goto(base + '#activity'); await p.goto(base + '#home'); await p.waitForSelector('.goalrow');
  await p.click('.goalrow:has-text("Weekly flat whites")');
  const sheetRule = await p.textContent('#goal-rule');
  check(/“flat white” or “cortado” in the note, place or tags/.test(sheetRule) && /this week/.test(await p.textContent('#goal-entries')), 'an open goal spells out its whole rule: ' + sheetRule);
  await p.click('#goal-entries'); await p.waitForSelector('#goal-counted');
  const wkShown = await p.evaluate(() => ({ rows: [...document.querySelectorAll('.row.tx')].map((r) => r.textContent), counted: document.querySelector('#goal-counted').textContent, dates: document.querySelector('#dates-pick').textContent, chip: document.querySelector('.filterchip').textContent, bars: document.querySelector('#strip-hint').closest('.card').querySelectorAll('.col').length }));
  check(wkShown.rows.length === 1 && /Flat white for Asha/.test(wkShown.rows[0]) && wkShown.counted === '₹140' && /₹140 of ₹500 this week/.test(wk.line) && /Goal: Weekly flat whites/.test(wkShown.chip) && wkShown.bars === 7, 'a weekly goal opens this week in Activity with exactly the entries it counts: ' + JSON.stringify(wkShown));
  // The arrows move the chosen dates by their own length.
  await p.click('#dates-back'); await p.waitForTimeout(150);
  const back = await p.evaluate(() => ({ rows: [...document.querySelectorAll('.row.tx')].map((r) => r.textContent), counted: document.querySelector('#goal-counted').textContent, dates: document.querySelector('#dates-pick').textContent, onOff: document.querySelector('#dates-on').disabled }));
  check(back.rows.length === 1 && /last week/.test(back.rows[0]) && back.counted === '₹999' && back.dates !== wkShown.dates && !back.onOff, 'the arrow steps back one week, and the goal follows: ' + JSON.stringify(back));
  await p.click('#dates-on'); await p.waitForTimeout(150);
  check((await p.textContent('#dates-pick')) === wkShown.dates && (await p.isDisabled('#dates-on')), 'and forward again, no further than the stretch that holds today');
  // Other dates: a ready-made stretch, or a first and last day from the calendar.
  await p.click('.filterchip'); await p.click('#dates-pick'); await p.click('.sheet .chip:has-text("Last 30 days")'); await p.waitForTimeout(150);
  check((await p.locator('#strip-hint').locator('xpath=ancestor::section').locator('.col').count()) === 7 && /Use these 30 days/.test(await p.textContent('#dates-done')), 'a ready-made stretch is only chosen until its button is pressed');
  await p.click('#dates-done'); await p.waitForTimeout(150);
  check(!(await p.isVisible('.sheet')), 'opened from the dates in the card, the chooser closes when done');
  const thirty = await p.evaluate(async () => { const S = await import('./js/store.js'); const t = S.today(), from = S.addDays(t, -29); const want = S.transactions().filter((x) => S.dayKey(x.ts) >= from && S.dayKey(x.ts) <= t); const spent = want.reduce((s, x) => s + (x.type === 'expense' ? 1 : x.type === 'refund' ? -1 : 0) * S.toInr(x.amount, x.currency, S.dayKey(x.ts)), 0);
    const card = document.querySelector('#act-range').closest('.card'); return { bars: document.querySelector('#strip-hint').closest('.card').querySelectorAll('.col').length, out: card.querySelector('.strong.out').textContent, want: '−₹' + Math.round(spent).toLocaleString('en-IN'), listed: document.querySelector('.listbar .meta').textContent, n: Math.min(200, want.length), rows: document.querySelectorAll('.row.tx').length }; });
  check(thirty.bars === 30 && thirty.out === thirty.want && thirty.rows === thirty.n, 'thirty days of any month: a bar a day, and totals for just those days: ' + JSON.stringify(thirty));
  await p.click('#dates-pick'); await p.click('.sheet .chip:has-text("This week")'); await p.click('#dates-done'); await p.waitForTimeout(150);
  await p.click('#dates-pick'); await p.click('#dates-from'); await p.click('.calendar .cell:not([disabled]) >> nth=2'); await p.click('.when .btn.primary'); await p.click('#dates-to'); await p.click('.calendar .cell:not([disabled]) >> nth=4'); await p.click('.when .btn.primary');
  check(/Use these 3 days/.test(await p.textContent('#dates-done')), 'a first and a last day can be picked from the calendar');
  await p.click('#dates-done'); await p.waitForTimeout(150);
  check((await p.locator('#strip-hint').locator('xpath=ancestor::section').locator('.col').count()) === 3, 'and Activity then covers those three days');
  // Dates are reached from the filter button, not from a tab of their own.
  const tabsNow = await p.evaluate(() => ({ tabs: [...document.querySelectorAll('#act-range button')].map((b) => b.textContent), on: document.querySelectorAll('#act-range button.on').length }));
  check(tabsNow.tabs.join() === 'Month,Year,All time' && tabsNow.on === 0, 'with dates chosen the card shows them and no tab is marked: ' + JSON.stringify(tabsNow));
  await p.click('#act-range button:has-text("Month")'); await p.waitForTimeout(100);
  check(!(await p.isVisible('#dates-pick')) && (await p.isVisible('.monthnav .monthname')), 'a tab leaves the chosen dates');
  await p.click('button[aria-label^="Filters"]');
  const layer = await p.evaluate(() => { const s = document.querySelector('.scrim'); s.dataset.same = 'yes'; return document.querySelectorAll('.scrim').length; });
  await p.click('#filter-dates');
  check(layer === 1 && (await p.getAttribute('.scrim', 'data-same')) === 'yes' && (await p.isVisible('#dates-done')), 'the dates open inside the filter sheet: the dimmed background stays as it is');
  await p.click('.sheet button[aria-label="Close"]');
  check((await p.isVisible('#filter-dates')) && /Choose dates/.test(await p.textContent('#filter-dates')) && !(await p.isVisible('#dates-pick')), 'closing the dates goes back to the filters, with nothing chosen');
  await p.click('#filter-dates'); await p.click('.sheet .chip:has-text("Last 7 days")'); await p.click('#dates-done'); await p.waitForTimeout(150);
  const applied = await p.evaluate(() => ({ same: document.querySelector('.scrim').dataset.same, row: document.querySelector('#filter-dates').textContent, bars: document.querySelector('#strip-hint').closest('.card').querySelectorAll('.col').length }));
  check(applied.same === 'yes' && / to /.test(applied.row) && applied.bars === 7, 'confirming the dates applies them and returns to the filters: ' + JSON.stringify(applied));
  await p.click('.sheet .btn.primary'); await p.waitForTimeout(150);
  check(!(await p.isVisible('.sheet')) && (await p.isVisible('#dates-pick')), 'and the filters close as before');
  await p.click('#act-reset');
  check((await p.getAttribute('#act-range [aria-pressed="true"], #act-range [aria-selected="true"], #act-range .on', 'class')) !== null && !(await p.isVisible('#dates-pick')), 'Reset goes back to the month');
  await p.evaluate(async () => { const S = await import('./js/store.js'); for (const x of S.transactions().filter((x) => /flat white/i.test(x.note))) S.deleteTransaction(x.id); S.archiveGoal(S.goals().find((g) => g.text === 'Weekly flat whites')); });
  await p.goto(base + '#activity'); await p.goto(base + '#home'); await p.waitForSelector('.goalrow');
  await p.click('.goals button:has-text("Add a goal")');
  await p.fill('#goal-text', 'earn 1L a month');
  check((await p.inputValue('#goal-earn')) === '100000', 'an income goal is read from a sentence, lakhs included');
  await p.click('.sheet [aria-label="Close"]');
  check(/Earn ₹60,000 a month/.test(await p.textContent('.goals')) && /earned this month/.test(await p.textContent('.goals')), 'an income goal is scored against income');
  await p.evaluate(async () => (await import('./js/store.js')).unackAll());
  const allTitles = await p.evaluate(async () => (await import('./js/insights.js')).notices().map((n) => n.title));
  check(allTitles.some((t) => /late at night/.test(t)), 'a habit tied to the time of day is noticed');
  const titles = await openTitles();

  check(allTitles.some((t) => /Small buys are \d+% of your entries/.test(t)), 'a note from Claude sits among the notices');
  // Talk to Claude is a link the owner sets once: until then it leads to Preferences, where an
  // address is saved (and anything that is not a web or Claude address is refused).
  const talk0 = [await p.getAttribute('#talk', 'href'), await p.getAttribute('#talk', 'target')];
  check(talk0[0] === '#prefs' && !talk0[1], 'with no address set, Talk to Claude leads to Preferences: ' + JSON.stringify(talk0));
  await p.click('#talk'); await p.waitForSelector('#claude-link');
  await p.fill('#claude-link', 'javascript:alert(1)'); await p.click('#claude-card button[type="submit"]');
  const refused = /does not look like an address/.test(await p.textContent('#claude-card'));
  await p.fill('#claude-link', 'https://claude.example/project/abc'); await p.click('#claude-card button[type="submit"]');
  await p.goto(base + '#home'); await p.waitForSelector('#talk');
  check(refused && (await p.getAttribute('#talk', 'href')) === 'https://claude.example/project/abc' && (await p.getAttribute('#talk', 'target')) === '_blank' && (await p.locator('#ask-text').count()) === 0, 'an address saved in Preferences is where Talk to Claude goes, in a new tab');

  // Entries logged from chat with an assumption wait in a review list.
  check(/logged from chat/.test(titles[0]), 'entries flagged by another writer lead the notices');
  while (!(await p.locator('.notice [aria-label="Previous note"]').isDisabled())) await p.click('.notice [aria-label="Previous note"]');
  await p.click('.notice button:has-text("Check them")');
  await p.waitForSelector('.daylist');
  check((await p.locator('.row.tx').count()) === 2 && (await p.locator('.flagline').count()) === 2, 'the review list shows only the flagged entries, with the reason');
  await p.click('.row.tx .okbtn >> nth=0');
  check((await p.locator('.row.tx').count()) === 1, 'an entry can be approved from its row without opening it');
  await p.click('.row.tx .rowmain >> nth=0');
  check((await p.locator('#tx-place').count()) === 0, 'the transaction sheet starts with only category, account and note');
  await p.click('.morebtn');
  await p.fill('#tx-place', 'Test Canteen');
  await save();
  check((await p.textContent('main')).includes('Nothing left to check'), 'editing a flagged entry also clears its flag');
  await p.click('.chip:has-text("All")');
  await p.click('[aria-label="Search"]'); await p.fill('#tx-search', 'test canteen');
  check((await p.locator('.row.tx').count()) === 1 && /Test Canteen/.test(await p.textContent('.row.tx')), 'a place is saved, shown and searchable');
  await p.fill('#tx-search', ''); await p.click('[aria-label="Search"]');

  // A refund raises the account and lowers spending in its category; it is not income.
  await p.goto(base + '#home');
  const nwBefore = num(await hero());
  const stat = () => p.evaluate(async () => { const S = await import('./js/store.js'); const m = S.monthStats(S.currentMonth()); return { spent: Math.round(m.spent), income: Math.round(m.income), health: Math.round(m.byCat.health || 0) }; });
  const before = await stat();
  await p.click('.fab');
  for (const k of ['3', '0', '0']) await key(k);
  await p.click('.field:has-text("Category")'); await p.click('.picker .row:has-text("Health")');
  await p.click('.morebtn');
  await p.click('#tx-when');
  await p.click('.when .chip:has-text("Yesterday")'); await p.click('.when .chip:has-text("No time")');
  await p.click('.when .btn.primary');
  check((await p.textContent('#tx-when')).trim().endsWith('Yesterday'), 'the day and time are picked in the app\'s own picker, and the time can be left unknown');
  await p.click('#tx-when'); await p.click('.when .chip:has-text("Now")'); await p.click('.when .btn.primary');
  await p.click('#tx-refund');
  check((await p.textContent('.bignum')).includes('+'), 'a refund shows as money coming in');
  await p.fill('#tx-note', 'Refund test');
  await save();
  const after = await stat();
  check(num(await hero()) - nwBefore === 300, 'a refund raises net worth by its amount');
  check(before.spent - after.spent === 300 && before.health - after.health === 300 && after.income === before.income, 'a refund lowers spending in its category and is not counted as income');
  await p.click('.card.list .row.tx:has-text("Refund test")');
  check((await p.getAttribute('#tx-refund', 'aria-checked')) === 'true', 'a refund opens for editing as a refund');
  await p.click('.sheet [aria-label="Close"]');

  // A business cost is the mirror: money out that lowers income and is not spending.
  const stat2 = () => p.evaluate(async () => { const S = await import('./js/store.js'); const m = S.monthStats(S.currentMonth()); return { spent: Math.round(m.spent), income: Math.round(m.income), earned: Math.round(m.earned), costs: Math.round(m.costs), budgeted: Math.round(m.budgeted) }; });
  const nwCost = num(await hero()), bc0 = await stat2();
  await p.click('.fab');
  await p.click('.sheet .seg button:has-text("Income")');
  for (const k of ['4', '0', '0']) await key(k);
  await p.click('.field:has-text("Category")'); await p.click('.picker .row:has-text("Stipend")');
  await p.click('.field:has-text("Into")'); await p.click('.picker .row:has-text("Main Savings")');
  await p.click('.morebtn');
  await p.click('#tx-cost');
  check((await p.textContent('.bignum')).includes('−') && /Paid from/.test(await p.textContent('.sheet .fields')), 'a business cost shows as money going out, paid from an account');
  await p.fill('#tx-note', 'Cost test');
  await save();
  const bc1 = await stat2();
  check(nwCost - num(await hero()) === 400, 'a business cost lowers net worth by its amount');
  check(bc1.spent === bc0.spent && bc1.budgeted === bc0.budgeted && bc0.income - bc1.income === 400 && bc1.costs - bc0.costs === 400 && bc1.earned === bc0.earned, 'a business cost lowers income, leaves what was earned on show, and is not spending: ' + JSON.stringify([bc0, bc1]));
  await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  check(!(await p.isVisible('#act-costs + .bubble')), 'what income cost stays out of sight until asked for');
  const inFig = await p.evaluate(() => { const el = document.querySelector('#act-costs').closest('.stack').querySelector('.strong'); const r = el.getBoundingClientRect(), col = el.closest('.stack').getBoundingClientRect(); return { lines: Math.round(r.height / parseFloat(getComputedStyle(el).lineHeight)), fits: r.right <= col.right + 1 }; });
  check(inFig.lines === 1, 'on a phone the income figure stays on one line beside its mark: ' + JSON.stringify(inFig));
  await p.click('#act-costs');
  const costSay = await p.textContent('#act-costs + .bubble');
  check((await p.isVisible('#act-costs + .bubble')) && /earned/.test(costSay) && /₹400 business costs/.test(costSay), 'a mark beside the income figure says what was earned and what it cost: ' + costSay);
  await p.click('.chip:has-text("Income")');
  const costRow = await p.textContent('.row.tx:has-text("Cost test")');
  check(/Business cost/.test(costRow) && /−₹400/.test(costRow), 'a business cost is listed under Income, as a minus: ' + costRow.slice(0, 80));
  await p.click('.row.tx:has-text("Cost test")');
  check((await p.getAttribute('#tx-cost', 'aria-checked')) === 'true' && /Income/.test(await p.textContent('.sheet .seg button[aria-pressed="true"], .sheet .seg button.on')), 'a business cost opens for editing as one');
  await p.click('.btn.danger'); await p.click('.btn.danger');
  const bc2 = await stat2();
  check(bc2.income === bc0.income && bc2.costs === bc0.costs, 'deleting it restores income');
  await p.click('#act-reset'); await p.goto(base + '#home'); await p.waitForSelector('.hero');

  // Blip's voice: a line on Home, a remark on saving, and a switch to turn the character off.
  await p.goto(base + '#home'); await p.waitForSelector('.moodline');
  const lively = (await p.textContent('.moodline')).trim();
  check(lively.length > 8, 'Home opens with a line from Blip about how things stand');
  await p.click('.fab');
  for (const k of ['7', '0']) await key(k);
  await p.click('.field:has-text("Category")'); await p.click('.picker .chip:has-text("Flights")');
  await save();
  check(/of the month|of the day|number \d+/.test(await p.locator('.toast').last().textContent()), 'saving an expense can earn a remark built from the ledger');
  await p.goto(base + '#prefs'); await p.waitForSelector('#voice');
  await p.click('#voice');
  await p.goto(base + '#home'); await p.waitForSelector('.moodline');
  const plain = (await p.textContent('.moodline')).trim();
  check(plain !== lively && /\d|Nothing|No /.test(plain), 'the voice can be switched to plain facts');
  await p.goto(base + '#prefs'); await p.click('#voice');

  // A loan written off shows on the person's card, and a screen that fails does not freeze the app.
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.saveTransaction({ ts: S.isoLocal(new Date()), type: 'expense', amount: 400, currency: 'INR', account: 'zoya', category: 'other', note: 'Written off: cab share' }); });
  await p.goto(base + '#people'); await p.waitForSelector('h1');
  check(/₹400 written off/.test(await p.textContent('main')) && /Written off/.test(await p.textContent('.card:has-text("Zoya") .timeline')), 'a loan written off shows on the person without breaking the screen');
  await p.evaluate(async () => { const S = await import('./js/store.js'); const z = S.account('zoya'); window.__name = z.name; z.name = null; S.touch(); });
  await p.waitForFunction(() => /This screen hit a problem/.test(document.querySelector('main').textContent), null, { timeout: 5000 });
  errors.length = 0;   // the failure above was provoked on purpose
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.account('zoya').name = window.__name; });
  await p.click('.tabs a[href="#wallet"]'); await p.waitForSelector('.pots');
  check((await p.locator('.rowmain').count()) > 3, 'a screen that fails says so, and the rest of the app keeps answering');

  // Bundles: a stretch of days gathers its spending; one entry can be taken out or put in by hand.
  await p.goto(base + '#bundles'); await p.waitForSelector('.bundlecard');
  check(/Goa trip/.test(await p.textContent('.bundlecard')) && /5 days/.test(await p.textContent('.bundlecard')), 'the sample trip is a bundle with its dates');
  await p.click('button:has-text("New bundle")');
  await p.click('.sheet button[type="submit"]');
  check(/Give the bundle a name/.test(await p.textContent('.sheet .error')), 'a bundle needs a name');
  await p.fill('#bundle-name', 'Exam week');
  await p.click('#bundle-from'); await p.click('.when .chip:has-text("Yesterday")'); await p.click('.when .btn.primary');
  check(/2 days/.test(await p.textContent('.catpreview')), 'its first and last day are picked from a calendar');
  await p.click('.sheet button[type="submit"]');
  await p.waitForSelector('.bundlehead');
  const inBundle = () => p.evaluate(async () => { const S = await import('./js/store.js'); const b = S.bundles().find((x) => x.name === 'Exam week'); const st = S.bundleStats(b); return { total: Math.round(st.total), rows: st.rows.length, left: st.left.length }; });
  const b0 = await inBundle();
  check(b0.rows > 0 && /Exam week/.test(await p.textContent('.bundlehead')) && (await p.locator('.recent .row.tx').count()) === b0.rows, 'a new bundle takes in what was already spent on its days');
  await p.click('.fab');
  for (const k of ['2', '5', '0']) await key(k);
  await p.fill('#tx-note', 'Bundle test');
  await save();
  const b1 = await inBundle();
  check(b1.total - b0.total === 250 && b1.rows === b0.rows + 1, 'a new expense dated inside a bundle joins it without being told to');
  await p.click('.recent .row.tx:has-text("Bundle test")');
  await p.click('.morebtn');
  check(/Exam week · from the date/.test(await p.textContent('#tx-bundle')), 'the entry shows which bundle its date puts it in');
  await p.click('#tx-bundle'); await p.click('.picker .row:has-text("No bundle")');
  await save();
  const b2 = await inBundle();
  check(b2.total === b0.total && b2.left === 1 && /1 on these days was kept out/.test(await p.textContent('main')), 'an entry can be taken out of a bundle, and the bundle says so');
  await p.goto(base + '#home'); await p.waitForSelector('.bundlestrip');
  check(/Exam week/.test(await p.textContent('.bundlestrip')) && /day 2 of 2/.test(await p.textContent('.bundlestrip')), 'Home shows a bundle that is happening now');
  await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  await p.click('.row.tx:has-text("Bundle test")');
  check((await p.locator('#tx-bundle').count()) === 1, 'an entry with a bundle set by hand opens with its details showing');
  await p.click('#tx-bundle'); await p.click('.picker .row:has-text("Goa trip")');
  await save();
  check(/Goa trip/.test(await p.textContent('.row.tx:has-text("Bundle test")')), 'an entry can be put into a bundle from outside its dates');
  await p.goto(base + '#bundles'); await p.waitForSelector('.bundlecard');
  await p.click('[aria-label="Open Exam week"]'); await p.click('.bundlehead button:has-text("Edit")');
  await p.click('.sheet button:has-text("Remove this bundle")'); await p.click('.sheet button:has-text("Tap again")');
  check(!/Exam week/.test(await p.textContent('main')) && (await p.locator('.bundlecard').count()) === 1, 'a bundle can be removed, leaving its entries as ordinary spending');

  // Reordering accounts: the new order holds in Wallet, on Home and after a reload.
  await p.goto(base + '#wallet'); await p.waitForSelector('.pots');
  const names = () => p.locator('.cols .stack.gap >> nth=0').locator('.rowmain .grow > .title').allTextContents();
  const order0 = await names();
  await p.click('[aria-label="Reorder accounts"]');
  check(await p.locator(`[aria-label="Move ${order0[0]} up"]`).isDisabled(), 'the first account cannot move further up');
  await p.click(`[aria-label="Move ${order0[1]} up"]`);
  await p.click('[aria-label="Reorder accounts"]');
  const order1 = await names();
  check(order1[0] === order0[1] && order1[1] === order0[0] && (await p.locator('.mover').count()) === 0, 'an account can be moved up within its group');
  await p.reload(); await p.waitForSelector('.pots');
  check((await names())[0] === order0[1], 'the new order survives a reload');
  // Home shows accounts by broad kind, on one row under the highlights.
  await p.goto(base + '#home'); await p.waitForSelector('.scroller');
  const homeTiles = await p.evaluate(() => [...document.querySelectorAll('.dash > section.wide')].map((s) => ({ title: s.querySelector('h2').textContent, kinds: [...s.querySelectorAll('.mini[data-kind]')].map((x) => x.dataset.kind).join(), n: s.querySelectorAll('.mini').length })));
  check(homeTiles[0].title === 'Highlights' && homeTiles[1].title === 'Accounts' && homeTiles[1].kinds === 'bank,cash,wallet,investment', 'Home shows highlights first, then accounts as bank, cash, wallets and investments');
  check(homeTiles[0].n <= 4, 'the highlights are few enough for one row');
  const groupSum = await p.evaluate(async () => { const S = await import('./js/store.js'); const bal = S.balances(); const want = S.realAccounts().filter((a) => a.kind === 'bank').reduce((s, a) => s + S.toInr(bal[a.id] || 0, a.currency), 0); const shown = Number(document.querySelector('.mini[data-kind="bank"] .strong').textContent.replace(/[^0-9.-]/g, '')); return Math.abs(want - shown) < 1; });
  check(groupSum, 'a group shows the sum of its accounts');
  await p.goto(base + '#wallet'); await p.waitForSelector('.pots');
  await p.click('[aria-label="Reorder accounts"]'); await p.click(`[aria-label="Move ${order0[0]} up"]`); await p.click('[aria-label="Reorder accounts"]');
  check((await names())[0] === order0[0], 'and it can be moved back');

  // Setting a balance: from that moment the account holds that figure; later entries build on it.
  await p.goto(base + '#wallet'); await p.waitForSelector('.pots');
  const bal0 = await p.evaluate(async () => { const S = await import('./js/store.js'); return { nw: S.netWorth().total, fund: S.balances()['emergency-fund'], spent: S.monthStats(S.currentMonth()).spent, income: S.monthStats(S.currentMonth()).income }; });
  await p.click('.rowmain:has-text("Emergency fund")');
  await p.click('.sheet button:has-text("Correct the balance")');
  await p.fill('#bal-value', String(bal0.fund + 1234.5));
  await p.click('.sheet button[type="submit"]');
  const bal1 = await p.evaluate(async () => { const S = await import('./js/store.js'); const last = new Date(); last.setDate(0); const y = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}T23:59`; return { nw: S.netWorth().total, fund: S.balances()['emergency-fund'], then: S.balances(y)['emergency-fund'], spent: S.monthStats(S.currentMonth()).spent, income: S.monthStats(S.currentMonth()).income }; });
  check(Math.abs(bal1.fund - bal0.fund - 1234.5) < 0.01 && Math.abs(bal1.nw - bal0.nw - 1234.5) < 0.01, 'setting a balance makes the account hold that figure from then on');
  check(bal1.spent === bal0.spent && bal1.income === bal0.income && Math.abs(bal1.then - (bal0.fund - 2000)) < 0.01, 'it is neither spending nor income, and earlier balances are untouched');
  await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  await p.click('.row.tx:has-text("Balance set")');
  await p.click('.sheet button:has-text("Remove this correction")'); await p.click('.sheet button:has-text("Tap again")');
  check(Math.abs((await p.evaluate(async () => (await import('./js/store.js')).balances()['emergency-fund'])) - bal0.fund) < 0.01, 'a balance correction can be opened from Activity and removed');

  // Pots: money set aside inside an account shows as not free, without moving.
  await p.goto(base + '#wallet'); await p.waitForSelector('.pots');
  const nwPots = await p.evaluate(async () => Math.round((await import('./js/store.js')).netWorth().total));
  check((await p.locator('.potrow').count()) === 2 && /in pots · .* free/.test(await p.textContent('main')), 'pots are listed and their account shows what is free');
  await p.click('button:has-text("Add a pot")');
  await p.fill('#pot-name', 'Test bike'); await p.fill('#pot-saved', '99999999');
  await p.click('.sheet button[type="submit"]');
  check(/does not hold that much/.test(await p.textContent('.sheet .error')), 'a pot cannot set aside more than the account holds');
  await p.fill('#pot-saved', '5000'); await p.fill('#pot-target', '5000');
  await p.click('.sheet button[type="submit"]');
  const potState = await p.evaluate(async () => { const S = await import('./js/store.js'); return { potted: S.potted('main-savings'), nw: Math.round(S.netWorth().total) }; });
  check((await p.locator('.potrow').count()) === 3 && potState.potted === 47000 && potState.nw === nwPots, 'a new pot raises the amount set aside and leaves net worth alone');
  check((await p.evaluate(async () => (await import('./js/insights.js')).notices().map((n) => n.title))).some((t) => /Test bike pot is full/.test(t)), 'a pot that reaches its target is noticed');
  await p.click('.potrow:has-text("Test bike")');
  await p.click('.sheet button:has-text("Close this pot")'); await p.click('.sheet button:has-text("Tap again")');
  check((await p.locator('.potrow').count()) === 2, 'closing a pot frees its money');
  // A pot may be below zero: more was taken out than put in. It sets nothing aside and frees nothing.
  const beforeNeg = await p.evaluate(async () => { const S = await import('./js/store.js'); return { potted: S.potted('main-savings'), nw: Math.round(S.netWorth().total) }; });
  await p.click('button:has-text("Add a pot")');
  await p.fill('#pot-name', 'Test jar'); await p.fill('#pot-saved', '3000'); await p.click('#pot-neg');
  const negLabel = await p.textContent('label[for="pot-saved"]'), negFree = await p.textContent('.sheet .strip b');
  await p.click('.sheet button[type="submit"]'); await p.waitForTimeout(150);
  const negState = await p.evaluate(async () => { const S = await import('./js/store.js'); const { problem } = await import('./js/schema.js'); const q = S.pots().find((x) => x.name === 'Test jar');
    return { saved: q && q.saved, potted: S.potted('main-savings'), nw: Math.round(S.netWorth().total), ok: problem('pots', { ...q }) }; });
  const negRow = await p.textContent('.potrow:has-text("Test jar")');
  check(negState.saved === -3000 && negState.potted === beforeNeg.potted && negState.nw === beforeNeg.nw && negState.ok === '' && /Below zero by/.test(negLabel) && !/−/.test(negFree),
    'a pot can be below zero: it sets nothing aside, frees nothing and leaves net worth alone: ' + JSON.stringify([negState, negLabel, negFree]));
  check(/−₹3,000/.test(negRow) && /Below zero/.test(negRow), 'and is listed with its minus: ' + negRow);
  await p.click('.potrow:has-text("Test jar")');
  check((await p.inputValue('#pot-saved')) === '3000' && (await p.getAttribute('#pot-neg', 'aria-checked')) === 'true', 'opened again, it shows the amount and that it is below zero');
  check((await p.locator('#pot-name').count()) === 0 && (await p.locator('.sheet .picgrid').count()) === 0 && (await p.locator('#pot-target').count()) === 0 && /Test jar/.test(await p.textContent('#pot-edit')) && /Edit/.test(await p.textContent('#pot-edit')),
    'a pot that exists opens on its amount, with what it is for, its icon, account and target folded behind Edit');
  await p.click('#pot-edit');
  check((await p.inputValue('#pot-name')) === 'Test jar' && (await p.locator('.sheet .picgrid').count()) === 1 && (await p.locator('#pot-target').count()) === 1, 'and Edit unfolds them');
  await p.click('#pot-edit');
  await p.click('#pot-neg'); await p.click('.sheet button[type="submit"]'); await p.waitForTimeout(150);
  check((await p.evaluate(async () => { const S = await import('./js/store.js'); return S.pots().find((x) => x.name === 'Test jar').saved === 3000 && S.potted('main-savings'); })) === beforeNeg.potted + 3000, 'switched back, the same amount is set aside again');
  await p.click('.potrow:has-text("Test jar")');
  await p.click('.sheet button:has-text("Close this pot")'); await p.click('.sheet button:has-text("Tap again")');

  // Need or want: a default on the category, overruled on one expense.
  const classes = () => p.evaluate(async () => { const S = await import('./js/store.js'); const c = S.monthStats(S.currentMonth()).byClass; return { need: Math.round(c.need), want: Math.round(c.want), none: Math.round(c['']) }; });
  await p.goto(base + '#insights'); await p.waitForSelector('h1');
  check(/Needs and wants/.test(await p.textContent('main')) && /Biggest wants/.test(await p.textContent('main')), 'spending is split into needs and wants');
  const c0 = await classes();
  await p.goto(base + '#home');
  await p.click('.fab');
  for (const k of ['4', '0', '0']) await key(k);
  await p.click('.field:has-text("Category")'); await p.click('.picker .chip:has-text("Groceries")');
  await p.click('.morebtn');
  check(/Need · from the category/.test(await p.textContent('.field:has-text("Need or want")')), 'an expense takes need or want from its category');
  await p.click('.field:has-text("Need or want")'); await p.click('.field:has-text("Need or want")');
  check(/Want · set for this one/.test(await p.textContent('.field:has-text("Need or want")')), 'need or want can be overruled for one expense');
  await p.fill('#tx-note', 'Fancy cheese');
  await save();
  const c1 = await classes();
  check(c1.want - c0.want === 400 && c1.need === c0.need, 'the overruled expense counts as a want');
  await p.goto(base + '#categories'); await p.waitForSelector('h1');
  await p.click('[aria-label="Edit Gifts"]'); await p.click('#cat-edit'); await p.click('#cat-class button >> nth=0'); await p.click('.sheet button[type="submit"]');
  const c2 = await classes();
  check(c2.none > c1.none && c2.want < c1.want, 'changing a category from want changes how its spending is counted');

  // Leaving a one-off, or a whole category, out of the monthly budget.
  const budgetNow = () => p.evaluate(async () => { const S = await import('./js/store.js'); const s = S.monthStats(S.currentMonth()); return { spent: s.spent, budgeted: s.budgeted, outside: s.outside, n: s.outsideCount, today: S.dayStats(S.today()).budgeted }; });
  // Bundles made by earlier checks cover today, and a bundle keeps its days out of the budget: clear them first.
  await p.evaluate(async () => { const S = await import('./js/store.js'); const t = S.today(); S.bundles().filter((b) => b.from <= t && t <= b.to).forEach((b) => S.archiveBundle(b)); });
  const near = (x, y) => Math.abs(x - y) < 0.005;   // sums of rupees and converted dollars are not exact
  const bud0 = await budgetNow();
  await p.goto(base + '#home');
  await p.click('.fab');
  for (const k of ['9', '0', '0', '0']) await key(k);
  await p.fill('#tx-note', 'Exam fee test');
  await p.click('.morebtn');
  check(/Counts/.test(await p.textContent('#tx-budget')), 'an expense counts toward the monthly budget unless told otherwise');
  await p.click('#tx-budget');
  check(/Left out · set for this one/.test(await p.textContent('#tx-budget')), 'one expense can be left out of the budget');
  await save();
  const bud1 = await budgetNow();
  check(near(bud1.spent - bud0.spent, 9000) && near(bud1.budgeted, bud0.budgeted) && near(bud1.outside - bud0.outside, 9000) && bud1.n === bud0.n + 1, 'it is still spending, and the budget does not count it');
  await p.goto(base + '#budgets'); await p.waitForSelector('#budget-outside');
  check(new RegExp(`^${bud0.n + 1} expenses? left out of the budget`).test(await p.textContent('#budget-outside')) && (await p.textContent('#budget-outside')).includes((bud0.outside + 9000).toLocaleString('en-IN')), 'the Budgets screen says what is left out');
  await p.click('#budget-outside'); await p.waitForSelector('.daylist');
  check((await p.locator('.daylist .row.tx').count()) === bud0.n + 1 && /Exam fee test/.test(await p.textContent('.daylist')), 'and shows those entries on their own');
  await p.click('.daylist .row.tx:has-text("Exam fee test")'); await p.click('#tx-budget'); await save();
  check(near((await budgetNow()).budgeted - bud0.budgeted, 9000), 'an entry can be put back inside the budget');
  await p.click('.chip:has-text("All")');
  await p.goto(base + '#categories'); await p.waitForSelector('h1');
  await p.click('[aria-label="Edit Gifts"]'); await p.click('#cat-edit'); await p.click('#cat-budget button >> nth=1'); await p.click('.sheet button[type="submit"]');
  check(/Outside budget/.test(await p.textContent('.catcard:has-text("Gifts")')), 'a whole category can be left out of the budget');
  const bud2 = await budgetNow();
  check(bud2.outside > 0 && Math.abs(bud2.spent - bud2.budgeted - bud2.outside) < 0.01, 'its spending moves outside the budget, and the two parts still add up to all spending');
  await p.click('[aria-label="Edit Gifts"]'); await p.click('#cat-edit'); await p.click('#cat-budget button >> nth=0'); await p.click('.sheet button[type="submit"]');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.deleteTransaction(S.transactions().find((x) => x.note === 'Exam fee test').id); });

  // A bundle (a trip) is left out of the monthly budget unless it says otherwise.
  const bud3 = await budgetNow();
  await p.evaluate(async () => { const S = await import('./js/store.js'); const t = S.today(); window.__trip = S.saveBundle(null, { name: 'Budget trip test', icon: '🧳', from: t, to: t }); });
  const bud4 = await budgetNow();
  const todays = bud3.today;
  check(todays > 0 && Math.abs((bud3.budgeted - bud4.budgeted) - todays) < 0.01 && Math.abs(bud4.spent - bud3.spent) < 0.01, 'spending inside a bundle is left out of the budget and stays in spending');
  await p.goto(base + '#home'); await p.click('.fab'); await p.click('.morebtn');
  check(/Left out · Budget trip test is/.test(await p.textContent('#tx-budget')), 'a new entry says its bundle keeps it out of the budget');
  await p.click('.sheethead button >> nth=0');
  await p.goto(base + '#bundles'); await p.waitForSelector('h1');
  await p.click('.bundlecard:has-text("Budget trip test")'); await p.waitForSelector('.bundlehead');
  await p.click('.bundlehead .btn:has-text("Edit")');
  await p.click('#bundle-budget button >> nth=1'); await p.click('.sheet button[type="submit"]');
  check(Math.abs((await budgetNow()).budgeted - bud3.budgeted) < 0.01, 'a bundle can be set to count toward the budget');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.archiveBundle(S.bundles().find((b) => b.name === 'Budget trip test')); });

  // Activity: sorting, and amounts coloured by which way the money went.
  await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  await p.click('.chip:has-text("Expenses")');
  // What each row is worth in rupees: a dollar amount shows its rupee value underneath.
  const amounts = () => p.evaluate(() => [...document.querySelectorAll('.daylist.flat .row.tx .amt')].map((x) => { const n = (el) => Number(el.textContent.replace(/[^0-9.]/g, '')); const t = x.querySelector('.title'), m = x.querySelector('.meta'); return /\$/.test(t.textContent) && m ? n(m) : n(t); }));
  check((await p.getAttribute('#act-sort', 'data-value')) === 'new' && (await p.locator('.dayhead').count()) > 3, 'Activity starts newest first, grouped by day');
  const firstDay = await p.textContent('.dayhead >> nth=0');
  await p.click('#act-sort'); await p.click('.selectopt:has-text("Largest first")');
  const big = await amounts();
  check(big.length > 10 && big[0] >= big[1] && big[1] >= big[2] && big[0] === Math.max(...big) && (await p.locator('.dayhead').count()) === 0, 'sorted by amount, the largest comes first in one list');
  check(/^\d{1,2} [A-Z][a-z]{2}/.test((await p.textContent('.daylist.flat .row.tx >> nth=0 >> .meta')).trim()), 'and each row carries its date');
  await p.click('#act-sort'); await p.click('.selectopt:has-text("Smallest first")');
  const small = await amounts();
  check(small[0] <= small[1] && small[0] === Math.min(...small), 'smallest first reverses it');
  await p.click('#act-sort'); await p.click('.selectopt:has-text("Oldest first")');
  check((await p.textContent('.dayhead >> nth=0')) !== firstDay && (await p.locator('.daylist.flat').count()) === 0, 'oldest first puts the month\'s first day on top');
  await p.click('#act-sort'); await p.click('.selectopt:has-text("Newest first")');
  // Activity can be narrowed to one sub-category, and the choice leaves with its category.
  await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  const subPick = await p.evaluate(async () => { const S = await import('./js/store.js'); const y = S.currentMonth(); const n = new Map(); for (const t of S.transactions()) if (t.type === 'expense' && t.subcategory && t.ts.startsWith(y)) { const k = t.category + '/' + t.subcategory; n.set(k, (n.get(k) || 0) + 1); } const [k, count] = [...n.entries()].sort((a, b) => b[1] - a[1])[0]; const [c, s] = k.split('/'); const inCat = S.transactions().filter((t) => t.category === c && t.ts.startsWith(y) && (t.type === 'expense' || t.type === 'refund')); return { cat: S.category(c).name, sub: S.subcategory(c, s).name, count: inCat.filter((t) => t.subcategory === s).length, inCat: inCat.length }; });
  await p.click('[aria-label^="Filters"]');
  check((await p.locator('#filter-sub').count()) === 0, 'no sub-category is offered until a category is chosen');
  await p.click('#filter-category'); await p.click(`.selectopt:has-text("${subPick.cat}")`);
  await p.click('#filter-sub'); await p.click(`.selectopt:has-text("${subPick.sub}")`);
  await p.click('.sheet button:has-text("Show")');
  const subRows = await p.locator('.row.tx').count();
  check(subRows === subPick.count && subPick.count < subPick.inCat && (await p.locator(`.chip:has-text("${subPick.sub}")`).count()) > 0, `Activity filters by sub-category: ${subRows} of ${subPick.inCat} in ${subPick.cat} are ${subPick.sub} (expected ${subPick.count})`);
  await p.click(`.chip:has-text("${subPick.cat}")`);
  check((await p.locator(`.chip:has-text("${subPick.sub}")`).count()) === 0, 'removing the category removes its sub-category filter');
  await p.click('#act-reset');

  // A few big days must not flatten the month: heights follow the square root, with round amounts ruled across.
  const guides = await p.evaluate(async () => { const C = await import('./js/components.js'); return { oct: C.softGuides(11729).map((g) => g.value), nov: C.softGuides(37502).map((g) => g.value), small: C.softGuides(300).map((g) => g.value), none: C.softGuides(0).length, at: Math.round(C.softGuides(10000)[0].at * 100) }; });
  check(guides.oct.join() === '1000,5000' && guides.nov.join() === '5000,20000' && guides.none === 0 && guides.small.every((v) => v < 300) && guides.at === 32, 'a bent scale is ruled at two round amounts below its top: ' + JSON.stringify(guides));
  await p.evaluate(async () => { const S = await import('./js/store.js'); const m = S.currentMonth(); for (const [d, amount] of [['02', 90000], ['03', 40000], ['04', 100]]) S.saveTransaction({ ts: `${m}-${d}T09:00`, type: 'expense', amount, currency: 'INR', account: 'main-savings', category: 'health', subcategory: '', note: 'Bent scale test', tags: '' }); });
  await p.goto(base + '#home'); await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  const strip = await p.evaluate(async () => { const S = await import('./js/store.js'); const card = document.querySelector('#strip-hint').closest('.card'); const h = [...card.querySelectorAll('.colbar i')].map((b) => b.getBoundingClientRect().height); const days = S.monthDays(S.currentMonth()).map((d) => d.spent); const past = days.map((v, i) => [v, h[i]]).filter(([v]) => v > 0); const ordered = [...past].sort((a, b) => a[0] - b[0]).every((x, i, all) => i === 0 || x[1] >= all[i - 1][1] - 0.5); const typical = [...past].sort((a, b) => a[0] - b[0])[Math.floor(past.length / 2)]; return { ordered, tallest: Math.round(Math.max(...h)), typical: Math.round(typical[1]), typicalDay: Math.round(typical[0]), lines: card.querySelectorAll('.guides i').length, labels: [...card.querySelectorAll('.guides b')].map((b) => b.textContent).join() }; });
  check(strip.ordered && strip.typical >= 5 && strip.typical > strip.tallest * 0.08 && strip.lines === 2, 'with two huge days in the month an ordinary day still shows, bigger days are never shorter, and the scale is ruled: ' + JSON.stringify(strip));
  await p.evaluate(async () => { const S = await import('./js/store.js'); for (const t of S.transactions().filter((x) => x.note === 'Bent scale test')) S.deleteTransaction(t.id); });
  await p.goto(base + '#home'); await p.goto(base + '#activity'); await p.waitForSelector('.daylist');

  // With a pointer, resting on a bar says what that day came to; nothing leaves the card.
  await p.setViewportSize({ width: 1280, height: 844 }); await p.waitForTimeout(200);
  const tips = [];
  for (const nth of [0, 30]) { await p.hover(`.col:has(.coltip) >> nth=${nth}`); tips.push(await p.evaluate((n) => { const col = document.querySelectorAll('.col:has(.coltip)')[n], tip = col.querySelector('.coltip'), r = tip.getBoundingClientRect(), card = col.closest('.card').getBoundingClientRect(); return { shown: getComputedStyle(tip).display !== 'none', text: tip.textContent, inside: r.left >= card.left && r.right <= card.right }; }, nth)); }
  check(tips.every((x) => x.shown && x.inside && /₹/.test(x.text)) && /^[A-Z]/.test(tips[0].text), 'resting the pointer on a bar shows that day and its spending, inside the card: ' + JSON.stringify(tips));
  await p.mouse.move(5, 5); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(200);

  // An entry dated before a balance was set by hand: the sheet says it will not move that balance.
  const sn = await p.evaluate(async () => { const S = await import('./js/store.js'); const t = S.today(), other = S.realAccounts().find((a) => a.id !== 'main-savings' && a.currency === 'INR');
    S.saveTransaction({ ts: `${S.addDays(t, -5)}T12:00`, type: 'set', amount: 50000, currency: 'INR', account: 'main-savings', note: 'Set note test' });
    const old = S.saveTransaction({ ts: `${S.addDays(t, -8)}T09:00`, type: 'expense', amount: 300, currency: 'INR', account: 'main-savings', category: 'food', subcategory: '', note: 'Set note old', tags: '' });
    S.saveTransaction({ ts: `${S.addDays(t, -2)}T09:00`, type: 'expense', amount: 300, currency: 'INR', account: 'main-savings', category: 'food', subcategory: '', note: 'Set note new', tags: '' });
    S.saveTransaction({ ts: `${S.addDays(t, -9)}T09:00`, type: 'transfer', amount: 200, currency: 'INR', account: 'main-savings', to_account: other.id, note: 'Set note move', tags: '' });
    const before = S.balances()['main-savings']; S.saveTransaction({ ...old, amount: 900 }); return { other: other.name, same: S.balances()['main-savings'] === before }; });
  await p.goto(base + '#home'); await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  await p.click('.row.tx:has-text("Set note old")'); await p.waitForSelector('.sheet');
  const noteOld = (await p.isVisible('#tx-setnote')) ? await p.textContent('#tx-setnote') : '';
  await p.click('.sheet button[aria-label="Close"]');
  await p.click('.row.tx:has-text("Set note new")'); await p.waitForSelector('.sheet');
  const noteNew = await p.isVisible('#tx-setnote');
  await p.click('.sheet button[aria-label="Close"]');
  await p.click('.row.tx:has-text("Set note move")'); await p.waitForSelector('.sheet');
  const noteMove = (await p.isVisible('#tx-setnote')) ? await p.textContent('#tx-setnote') : '';
  await p.click('.sheet button[aria-label="Close"]');
  check(sn.same && /Main Savings had its balance set later \(13 Dec\): this entry no longer changes it\. The day’s totals still do\./.test(noteOld) && !noteNew && noteMove.includes(`${sn.other} still changes.`),
    'an entry dated before a balance was set says it will not move that balance, and which side of a transfer still does: ' + JSON.stringify({ same: sn.same, noteOld, noteNew, noteMove }));
  await p.evaluate(async () => { const S = await import('./js/store.js'); for (const x of S.transactions().filter((x) => /^Set note/.test(x.note))) S.deleteTransaction(x.id); });
  await p.goto(base + '#home'); await p.goto(base + '#activity'); await p.waitForSelector('.daylist');

  // Subscriptions: what runs and what it costs a month, what was really paid, and how a payment is linked.
  await p.goto(base + '#subs'); await p.waitForSelector('#subs-head');
  const so = await p.evaluate(async () => { const S = await import('./js/store.js'); const o = S.subsOverview(), of = (id) => o.all.find((x) => x.s.id === id).st;
    return { running: o.running.map((x) => x.s.id), rate: o.rate, sumRate: o.running.reduce((t, x) => t + x.st.rate, 0), yRate: of('password-manager').rate, yStatus: of('password-manager').status, mRate: of('music-streaming').rate, mUntil: of('music-streaming').until, wStatus: of('wallpaper-app').status, wHeld: of('wallpaper-app').perMonthHeld, vStatus: of('video-streaming').status, ahead: o.ahead.map((x) => x.s.id),
      head: document.querySelector('#subs-head .num.xl').textContent, rows: document.querySelectorAll('#subs-running .subrow').length, past: document.querySelector('#subs-past .strip').textContent,
      guess: [S.guessSub('music streaming, december'), S.guessSub('Music'), S.guessSub('streaming'), S.guessSub('cloud storage, 50 GB'), S.guessSub('chai')] }; });
  check(so.yStatus === 'active' && Math.abs(so.yRate - 1499 / 12) < 0.01 && so.mRate === 119 && so.mUntil === '2027-01-03' && so.wStatus === 'owned' && so.wHeld > 0 && so.wHeld < 399 && so.vStatus === 'lapsed',
    'a yearly plan costs a twelfth of its price a month, a monthly one runs a month from its last payment, one bought for good is kept, one no longer paid has lapsed: ' + JSON.stringify(so));
  check(Math.abs(so.rate - so.sumRate) < 0.01 && so.rows === so.running.length && !so.running.includes('video-streaming') && !so.running.includes('wallpaper-app') && so.ahead.join() === 'password-manager' && /^1 you no longer pay for/.test(so.past),
    'the monthly figure counts only what is running, the yearly plan is listed as a renewal ahead, and what lapsed is folded away');
  check(so.guess.join() === 'music-streaming,music-streaming,,cloud-storage,', 'a note that plainly names one subscription is read as it; a vague one is not: ' + so.guess.join());
  await p.click('#subs-past .strip'); await p.click('#subs-past .subrow'); await p.waitForSelector('#sub-line');
  check(/Ran out/.test(await p.textContent('#sub-line')) && (await p.locator('.recent .row.tx').count()) >= 2, 'a lapsed one opens with when it ran out and its payments');
  await p.click('#sub-back'); await p.click('#subs-running .subrow:has-text("Music streaming")'); await p.waitForSelector('#sub-rate');
  check((await p.textContent('#sub-rate')) === '₹119' && /Monthly · until 3 Jan 2027/.test(await p.textContent('#sub-line')), 'a running one shows what it costs a month and until when it is paid');
  await p.click('#sub-edit'); await p.click('#sub-cycle button:has-text("A year")'); await p.click('.sheet .btn.primary'); await p.waitForTimeout(150);
  check((await p.textContent('#sub-rate')) === '₹10' && /Yearly · until 3 Dec 2027/.test(await p.textContent('#sub-line')), 'saying one payment covers a year spreads it over twelve months');
  await p.click('#sub-edit'); await p.click('#sub-cycle button:has-text("A month")'); await p.click('#sub-end-today'); await p.click('.sheet .btn.primary'); await p.waitForTimeout(150);
  check(/Ended 18 Dec/.test(await p.textContent('#sub-line')), 'a subscription can be marked as ended');
  await p.click('#sub-back');
  check(/^2 you no longer pay for/.test(await p.textContent('#subs-past .strip')) && (await p.locator('#subs-running .subrow').count()) === so.rows - 1, 'and it leaves the running list');
  await p.evaluate(async () => { const S = await import('./js/store.js'); const x = S.sub('music-streaming'); S.saveSub(x, { ...x, ended: '' }); });
  // Linking: an entry names its subscription under More details; a new one is linked from its note.
  await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  await p.click('.row.tx:has-text("Internet")'); await p.waitForSelector('.sheet'); await p.click('.morebtn');
  const subBefore = await p.textContent('#tx-sub');
  await p.click('#tx-sub'); await p.click('.picker .row:has-text("Gym")'); await p.click('.sheetaction .btn.primary'); await p.waitForTimeout(150);
  const linkedNow = await p.evaluate(async () => { const S = await import('./js/store.js'); const t = S.transactions().find((x) => x.note === 'Internet' && x.sub === 'gym'); const n = S.subStats(S.sub('gym')).rows.filter((x) => x.note === 'Internet').length; if (t) S.setSub(t.id, ''); return { found: !!t, n }; });
  check(/None/.test(subBefore) && linkedNow.found && linkedNow.n === 1, 'an entry is linked to a subscription from its More details');
  await p.goto(base + '#home'); await p.waitForSelector('h1'); await p.keyboard.press('n'); await p.waitForSelector('#tx-quick');
  await p.fill('#tx-quick', 'music streaming 119 /subscriptions'); await p.click('.morebtn');
  const guessed = await p.textContent('#tx-sub');
  await p.click('.sheetaction .btn.primary'); await p.waitForTimeout(150);
  const newRow = await p.evaluate(async () => { const S = await import('./js/store.js'); const t = S.transactions().find((x) => /^music streaming$/i.test(x.note) && x.amount === 119 && S.dayKey(x.ts) === S.today()); if (t) S.deleteTransaction(t.id); return t ? t.sub : null; });
  check(/Music streaming · from the note/.test(guessed) && newRow === 'music-streaming', 'a new entry whose note names a subscription is linked to it: ' + JSON.stringify([guessed, newRow]));
  for (const w of [360, 390]) { await p.setViewportSize({ width: w, height: 800 }); await p.goto(base + '#subs'); await p.waitForSelector('#subs-head');
    const fit = await p.evaluate(() => [...document.querySelectorAll('#insight-tabs > a')].every((a) => a.scrollWidth <= a.clientWidth + 1) && document.documentElement.scrollWidth <= window.innerWidth);
    check(fit, `the five Insights tabs fit a phone ${w} wide`); }
  // A business cost that names a subscription is the work's to carry: nothing here counts it.
  const workShare = await p.evaluate(async () => { const S = await import('./js/store.js'); const x = S.sub('music-streaming'), before = S.subStats(x).total, rate = S.subsOverview().rate;
    const row = S.saveTransaction({ type: 'cost', amount: 900, currency: 'INR', account: S.accounts()[0].id, category: S.transactions().find((t) => t.type === 'income').category, note: 'Music streaming, work share', ts: S.today() + 'T10:00', sub: x.id });
    const out = { same: S.subStats(x).total === before && S.subsOverview().rate === rate, rows: S.subStats(x).rows.some((t) => t.id === row.id) }; S.deleteTransaction(row.id); return out; });
  check(workShare.same && !workShare.rows, 'a business cost naming a subscription adds nothing to it: ' + JSON.stringify(workShare));
  await p.setViewportSize({ width: 1100, height: 900 }); await p.goto(base + '#subs'); await p.waitForSelector('#subs-ahead');
  const sideBySide = await p.evaluate(() => { const a = document.querySelector('#subs-running').getBoundingClientRect(), b = document.querySelector('#subs-ahead').getBoundingClientRect(); return Math.abs(a.top - b.top) < 2 && b.left > a.right && Math.abs(a.width - b.width) < 2; });
  check(sideBySide, 'at a middling width what runs and the renewals ahead sit side by side');
  const sideNav = await p.evaluate(() => ({ links: [...document.querySelectorAll('nav.side a')].map((x) => x.getAttribute('href')), on: [...document.querySelectorAll('nav.side a.on')].map((x) => x.getAttribute('href')) }));
  check(sideNav.links.includes('#insights') && !sideNav.links.includes('#subs') && sideNav.on.length === 1 && sideNav.on[0] === '#insights', 'Subscriptions has no link of its own in the side navigation: Insights is the one lit: ' + JSON.stringify(sideNav));
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(base + '#activity'); await p.waitForSelector('.daylist');

  // The app does not zoom: the viewport says so, fields are 16px under a finger, and only panning is allowed.
  const zoom = await p.evaluate(() => ({ meta: document.querySelector('meta[name=viewport]').content, touch: getComputedStyle(document.querySelector('#app')).touchAction, btn: getComputedStyle(document.querySelector('button')).touchAction }));
  check(/maximum-scale=1/.test(zoom.meta) && /user-scalable=no/.test(zoom.meta) && zoom.touch === 'pan-x pan-y' && zoom.btn === 'pan-x pan-y', 'the page cannot be zoomed by a double tap or a pinch: ' + JSON.stringify(zoom));

  // Preferences: whatever set-up is missing sits at the top; the rest is behind three tabs.
  await p.goto(base + '#prefs'); await p.waitForSelector('#prefs-tabs');
  const prefs0 = await p.evaluate(() => { const vis = (sel) => { const e = document.querySelector(sel); return !!e && e.getBoundingClientRect().height > 0; }; const top = (sel) => document.querySelector(sel).getBoundingClientRect().top; return { setup: vis('#setup-card'), form: vis('#link-url'), above: top('#setup-card') < top('#prefs-tabs'), general: vis('#voice'), sheet: vis('#prefs-sheet'), data: vis('#import-file') || vis('#prefs-data'), claudeOnce: document.querySelectorAll('#claude-link').length }; });
  check(prefs0.setup && prefs0.form && prefs0.above && prefs0.general && !prefs0.sheet && !prefs0.data && prefs0.claudeOnce === 1, 'Preferences opens on General, with unfinished set-up above the tabs: ' + JSON.stringify(prefs0));
  await p.click('#prefs-tabs button:has-text("Data")');
  check(await p.isVisible('#prefs-data') && !(await p.isVisible('#voice')) && /Import a file/.test(await p.textContent('#prefs-data')) && /Reset the sample data/.test(await p.textContent('#prefs-data')), 'the Data tab holds import, export and reset');
  await p.click('#prefs-tabs button:has-text("Sheet")');
  check(await p.isVisible('#prefs-sheet') && /No Sheet is connected/.test(await p.textContent('#prefs-sheet')), 'the Sheet tab says so when nothing is connected');

  // No screen may make the window itself scroll: only the page inside it does. (Preferences once
  // did, through hidden labels placed against the whole document.)
  const tall = [];
  for (const route of ['home', 'activity', 'insights', 'wallet', 'categories', 'prefs']) { await p.goto(base + '#' + route); await p.waitForSelector('h1'); await p.waitForTimeout(100); if (await p.evaluate(() => document.scrollingElement.scrollHeight > innerHeight + 2)) tall.push(route); }
  check(tall.length === 0, 'the window never scrolls past the app' + (tall.length ? ': ' + tall.join(', ') : ''));
  await p.goto(base + '#activity'); await p.waitForSelector('#act-sort');
  // Another writer's version can be stamped ahead of this device's clock (chat guesses the time).
  // Deleting, approving or editing it must still win, at once.
  const ahead = await p.evaluate(async () => {
    const S = await import('./js/store.js'); const acc = S.realAccounts()[0].id, cat = S.categories('expense')[0].id;
    const d = new Date(Date.now() + 10 * 60000), future = S.isoLocal(d) + ':00';
    const plant = (id, flag) => { S.saveTransaction({ id, ts: S.today() + 'T09:00', type: 'expense', amount: 11, currency: 'INR', account: acc, category: cat, note: 'from the future' }); const row = S.versions(id).pop(); row.updated_at = future; row.flag = flag; row.source = 'claude'; };
    plant('ahead001', ''); plant('ahead002', 'guessed'); plant('ahead003', '');
    S.deleteTransaction('ahead001'); S.confirmFlag('ahead002'); S.saveTransaction({ ...S.transactions().find((t) => t.id === 'ahead003'), note: 'edited' });
    const live = (id) => S.transactions().find((t) => t.id === id);
    const out = { deleted: !live('ahead001'), approved: live('ahead002') && live('ahead002').flag === '', edited: live('ahead003') && live('ahead003').note === 'edited', stamp: live('ahead003').updated_at > future };
    S.deleteTransaction('ahead002'); S.deleteTransaction('ahead003');
    return out;
  });
  check(ahead.deleted && ahead.approved && ahead.edited && ahead.stamp, 'a delete, an approval and an edit win over a version stamped in the future: ' + JSON.stringify(ahead));
  // A timestamp Sheets took for a date comes back with a space and a one-digit hour. It is read
  // as written, and its updated_at must still sort after an earlier version spelt with a T.
  const respelt = await p.evaluate(async () => {
    const { fromCells, problem } = await import('./js/schema.js'); const S = await import('./js/store.js');
    const ids = new Set(S.realAccounts().map((a) => a.id)), acc = S.realAccounts()[0].id;
    const cells = (ts, at) => ['respell1', ts, 'expense', '10', 'INR', acc, '', '', 'food', '', 'x', '', 'app', at, 'FALSE'];
    const a = fromCells('ledger', cells('2026-12-17 1:48', '2026-12-17 1:48:24')), b = fromCells('ledger', cells('2026-02-08 0:00', '2026-12-17T01:44:52'));
    return { whyA: problem('ledger', a, ids), whyB: problem('ledger', b, ids), ts: a.ts, at: a.updated_at, midnight: b.ts, later: a.updated_at > b.updated_at };
  });
  check(respelt.whyA === '' && respelt.whyB === '' && respelt.ts === '2026-12-17T01:48' && respelt.at === '2026-12-17T01:48:24' && respelt.midnight === '2026-02-08T00:00' && respelt.later, 'a timestamp Sheets turned into a date is read as it was written, and still orders correctly: ' + JSON.stringify(respelt));
  // Recently added: by when an entry arrived, not when the money moved. One logged now for a day
  // three months back is missing from this month's list and leads that one, whatever the range.
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.saveTransaction({ id: 'lateone1', ts: S.addDays(S.today(), -95) + 'T10:15', type: 'expense', amount: 77, currency: 'INR', account: S.realAccounts()[0].id, category: S.categories('expense')[0].id, note: 'Logged late' }); });
  const inMonth = /Logged late/.test(await p.textContent('.actmain'));
  await p.click('#act-sort'); await p.click('.selectopt:has-text("Recently added")');
  const lateTop = await p.evaluate(() => ({ head: document.querySelector('.dayhead').textContent, row: document.querySelector('.daylist .row.tx').textContent, bar: document.querySelector('.listbar').textContent }));
  check(!inMonth && /^Added today/.test(lateTop.head) && /Logged late/.test(lateTop.row) && /every date/.test(lateTop.bar) && (await p.locator('#act-reset').count()) === 1, 'recently added lists entries by when they arrived, across every date: ' + JSON.stringify(lateTop).slice(0, 200));
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.deleteTransaction('lateone1'); });
  await p.click('#act-reset');
  check((await p.getAttribute('#act-sort', 'data-value')) === 'new' && !/Added/.test(await p.textContent('.dayhead >> nth=0')), 'Reset leaves the recently-added order');
  await p.click('.chip:has-text("All")');
  const tones = await p.evaluate(() => { const of = (sel) => { const el = document.querySelector(sel); return el ? el.className : 'missing'; }; return { out: of('.row.tx:not(:has(.pos)):not(:has(.move)) .amt .title'), all: [...new Set([...document.querySelectorAll('.daylist .row.tx .amt .title')].map((x) => x.className.replace('title', '').trim()))].sort().join() }; });
  check(/out/.test(tones.out) && /move/.test(tones.all) && /pos/.test(tones.all), 'expenses, income and transfers each have their own colour');

  // Activity over a year and over all time.
  await p.goto(base + '#activity'); await p.waitForSelector('.listbar');
  const entriesIn = async () => Number((await p.textContent('.listbar .meta')).split(' ')[0].replace(/,/g, ''));
  const outIn = async () => num(await p.textContent('.actside .three >> nth=0 >> .stack >> nth=1 >> .strong'));
  const monthEntries = await entriesIn(), monthOut = await outIn();
  await p.click('#act-range button:has-text("Year")');
  const yearEntries = await entriesIn(), yearOut = await outIn();
  check(yearEntries > monthEntries && yearOut > monthOut && /Spending by month/.test(await p.textContent('.actside')) && /A month/.test(await p.textContent('.actside')), 'Activity can cover the whole year, with totals and a bar for each month');
  await p.click('#act-range button:has-text("All time")');
  const allEntries = await entriesIn();
  check(allEntries >= yearEntries && allEntries > 200 && (await p.locator('.daylist .row.tx').count()) === 200 && (await p.locator('#act-more').count()) === 1, 'all time lists everything, drawn two hundred at a time');
  await p.click('#act-more');
  check((await p.locator('.daylist .row.tx').count()) === Math.min(400, allEntries), 'more can be shown on request');
  await p.click('.chip:has-text("Expenses")');
  await p.click('#act-sort'); await p.click('.selectopt:has-text("Largest first")');
  const top = await p.evaluate(async () => { const S = await import('./js/store.js'); let best = 0; for (const t of S.transactions()) if (t.type === 'expense') best = Math.max(best, S.toInr(t.amount, t.currency, S.dayKey(t.ts))); return Math.round(best); });
  check(Math.round((await amounts())[0]) === top, 'largest first over all time finds the largest expense on record');
  await p.click('#act-sort'); await p.click('.selectopt:has-text("Newest first")');
  await p.click('.chip:has-text("All")');
  await p.click('#act-range button:has-text("Year")');
  await p.click('.actside .columns .col >> nth=0');
  check((await p.getAttribute('#act-range', 'data-value')) === 'month' && /January/.test(await p.textContent('.monthname')), 'tapping a month\'s bar opens that month');
  await p.click('.nowbtn');

  // The small marks on a row: refund, need or want, outside the budget. Place, bundle and tags are words.
  await p.evaluate(async () => {
    const S = await import('./js/store.js'); const t = S.today();
    S.saveTransaction({ ts: t + 'T06:01', type: 'refund', amount: 300, currency: 'INR', account: 'main-savings', category: 'travel', subcategory: '', note: 'Marks test back #conf', tags: 'conf,work', place: 'Hostel desk', class: 'need', budget: 'out' });
    S.saveTransaction({ ts: t + 'T06:02', type: 'expense', amount: 40, currency: 'INR', account: 'main-savings', category: 'food', subcategory: 'coffee', note: 'Marks test plain' });
    S.saveTransaction({ ts: t + 'T06:03', type: 'income', amount: 500, currency: 'INR', account: 'main-savings', category: 'freelance', subcategory: '', note: 'Marks test pay' });
  });
  await p.goto(base + '#activity'); await p.waitForSelector('.daylist');
  const marks = (note) => p.evaluate((n) => { const row = [...document.querySelectorAll('.row.tx')].find((r) => r.textContent.includes(n)); return row ? [...row.querySelectorAll('.marks > span')].map((x) => x.className.replace('mark-', '')).join() : 'no row'; }, note);
  check((await marks('Marks test back')) === 'refund,need,outside', 'a row is marked as a refund, as a need or a want, and as left out of the budget');
  check((await marks('Marks test plain')) === 'want', 'an ordinary expense carries only its need-or-want mark, and none for being inside the budget');
  check((await marks('Marks test pay')) === '', 'income carries no marks');
  const backMeta = await p.textContent('.row.tx:has-text("Marks test back") .meta');
  check(/Hostel desk/.test(backMeta) && /#work/.test(backMeta) && !/#conf/.test(backMeta), 'place and tags are written in words, a tag only once');
  check(/Left out of the monthly budget/.test(await p.getAttribute('.row.tx:has-text("Marks test back") .mark-outside', 'title')), 'each mark says what it stands for');
  await p.click('[aria-label^="Filters"]');
  check((await p.locator('.legendmarks > span').count()) === 4, 'the filter sheet explains the marks');
  await p.click('.sheethead button >> nth=0');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.transactions().filter((x) => /^Marks test/.test(x.note)).forEach((x) => S.deleteTransaction(x.id)); });

  // Activity's two panes begin at a medium window, with the filter chips on one line there.
  const panes = async (w) => { await p.setViewportSize({ width: w, height: 765 }); await p.goto(base + '#activity'); await p.waitForSelector('.daylist .row.tx'); return p.evaluate(() => { const m = document.querySelector('.actmain').getBoundingClientRect(), s = document.querySelector('.actside').getBoundingClientRect(), c = document.querySelector('.actmain .chips').getBoundingClientRect(); return { side: s.left > m.right - 1, chipsHigh: Math.round(c.height), firstRow: Math.round(document.querySelector('.daylist .row.tx').getBoundingClientRect().y) }; }); };
  const narrow = await panes(920), medium = await panes(988);
  check(!narrow.side && medium.side, 'Activity is one column in a narrow window and two panes from a medium one');
  check(medium.chipsHigh < 60 && medium.firstRow < 260, 'in the medium window the chips stay on one line, so the list starts near the top');
  await p.click('.actmain .chips .chip:has-text("Lent and borrowed")');
  check(await p.evaluate(() => { const c = document.querySelector('.actmain .chips'), on = c.querySelector('.chip.on').getBoundingClientRect(), box = c.getBoundingClientRect(); return on.left >= box.left - 1 && on.right <= box.right + 1; }), 'the chosen chip is kept in sight');
  await p.click('.actmain .chips .chip:has-text("All")');
  await p.setViewportSize({ width: 390, height: 844 });

  // Budgets lists the entries the budget counts, and hands the whole list to Activity.
  await p.goto(base + '#budgets'); await p.waitForSelector('.counted');
  const countedAll = await p.evaluate(async () => { const S = await import('./js/store.js'); const m = S.currentMonth(); return S.transactions().filter((t) => S.monthKey(t.ts) === m && (t.type === 'expense' || t.type === 'refund') && S.inBudget(t)).length; });
  const worthOf = () => p.evaluate(() => [...document.querySelectorAll('.countedlist .row.tx .amt')].map((x) => { const n = (el) => Number(el.textContent.replace(/[^0-9.]/g, '')); const t = x.querySelector('.title'), m = x.querySelector('.meta'); return /\$/.test(t.textContent) && m ? n(m) : n(t); }));
  const topSix = await worthOf();
  check(topSix.length === Math.min(6, countedAll) && topSix[0] >= topSix[1] && topSix[1] >= topSix[2], 'Budgets lists the largest entries the budget counts, six at most');
  check((await p.locator('.countedlist .mark-outside').count()) === 0, 'nothing left out of the budget appears among them');
  await p.click('#counted-order button:has-text("Latest")');
  check((await worthOf()).join() !== topSix.join(), 'they can be listed latest first instead');
  await p.click('#counted-order button:has-text("Largest")');
  await p.click('#counted-order button:has-text("By category")');
  const catView = await p.evaluate(async () => { const S = await import('./js/store.js'); const rows = [...document.querySelectorAll('.countedcats .catcol > .row')]; const sum = rows.reduce((x, r) => x + Number(r.querySelector('.title.fixed').textContent.replace(/[^0-9.-]/g, '')), 0); return { rows: rows.length, sum, budgeted: Math.round(S.monthStats(S.currentMonth()).budgeted), first: rows[0].querySelector('.title').textContent }; });
  check(catView.rows > 1 && Math.abs(catView.sum - catView.budgeted) <= catView.rows, 'the counted entries can be added up by category, and the categories sum to what the budget counts: ' + JSON.stringify(catView));
  await p.click('.countedcats .catcol > .row >> nth=0');
  check((await p.locator('.countedcats .subs .subrow').count()) >= 1, 'a category opens to its sub-categories');
  await p.click('.countedcats .subs .subrow >> nth=-1');
  await p.waitForSelector('#act-reset');
  check(/#activity/.test(p.url()) && (await p.locator(`.chip:has-text("${catView.first}")`).count()) > 0 && (await p.locator('.chip.on:has-text("In budget"), .chip[aria-pressed="true"]:has-text("In budget")').count()) > 0, 'a category in the budget opens its counted entries in Activity');
  await p.click('#act-reset'); await p.goto(base + '#budgets'); await p.waitForSelector('.counted');
  await p.click('#counted-all'); await p.waitForSelector('.listbar');
  check(/In budget/.test(await p.textContent('.chip.on')) && (await p.getAttribute('#act-sort', 'data-value')) === 'big' && Number((await p.textContent('.listbar .meta')).split(' ')[0]) === countedAll, 'View all opens exactly those entries in Activity, in the same order');
  await p.click('.chip:has-text("All")'); await p.click('#act-sort'); await p.click('.selectopt:has-text("Newest first")');

  // The reason a budget notice gives never names spending the budget leaves out.
  const budgetNote = () => p.evaluate(async () => { const I = await import('./js/insights.js'); const n = I.notices().find((x) => x.tag === 'Budget' && /budget/i.test(x.title)); return n ? n.body : ''; });
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.setBudget('*', 1000); S.saveTransaction({ ts: S.today() + 'T07:00', type: 'expense', amount: 90000, currency: 'INR', account: 'main-savings', category: 'education', subcategory: '', note: 'Reason test fee' }); });
  check(/Education is the biggest reason/.test(await budgetNote()), 'a large expense the budget counts is named as the reason it is over');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.setInBudget(S.transactions().find((x) => x.note === 'Reason test fee').id, 'out'); });
  const afterOut = await budgetNote();
  check(afterOut !== '' && !/Education/.test(afterOut), 'left out of the budget, it is no longer named as the reason');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.deleteTransaction(S.transactions().find((x) => x.note === 'Reason test fee').id); S.setBudget('*', 30000); });

  // The typing line in New transaction: a sentence fills the form, on the device.
  const reads = await p.evaluate(async (lines) => {
    const S = await import('./js/store.js'); const Q = await import('./js/quick.js'); const T = await import('./js/txsheet.js');
    const base = T.newDraft(), name = (id) => (S.account(id) || { name: '' }).name;
    return Object.fromEntries(lines.map((line) => { const r = Q.read(line, base), x = { ...base, ...r.patch }; return [line, { mode: x.mode, dir: x.dir, amount: x.expr, cat: x.category + '/' + x.subcategory, acc: name(x.account), to: name(x.to_account), who: name(x.person), note: x.note, day: x.ts.slice(0, 10), time: x.ts.slice(11), refund: x.refund, arrives: x.arrives, missing: r.missing.join() }]; }));
  }, ['filter coffee 140', 'paid 450 for an auto to the station last night around 11, cash', 'momos 12 last night', 'lent aarav 500', 'meera paid me back 1200 into main savings', 'got 200 dollars from a client on freelance payouts', 'withdrew 100 usd from usd account to main savings 8960', 'emergency fund 5000 from main savings', 'refund of 899 for the tshirt', 'zzzthing 50', '12k laptop repair', 'chai at 2am']);
  const yest = await p.evaluate(async () => { const S = await import('./js/store.js'); return S.addDays(S.today(), -1); });
  const rd = (k) => reads[k];
  check(rd('filter coffee 140').amount === '140' && rd('filter coffee 140').cat === 'food/coffee' && rd('filter coffee 140').note === 'filter coffee', 'a typed line gives an amount, a note and the category that note was filed under before');
  check(/cash/i.test(rd('paid 450 for an auto to the station last night around 11, cash').acc) && rd('paid 450 for an auto to the station last night around 11, cash').day === yest && rd('paid 450 for an auto to the station last night around 11, cash').time === '23:00' && rd('paid 450 for an auto to the station last night around 11, cash').amount === '450' && rd('paid 450 for an auto to the station last night around 11, cash').note === 'auto to the station', 'it reads the account, "last night around 11" and leaves the filler words out of the note');
  check(rd('momos 12 last night').amount === '12' && rd('momos 12 last night').time === '00:00', 'a lone number is the amount, not a time');
  check(rd('lent aarav 500').mode === 'people' && rd('lent aarav 500').dir === 'lend' && rd('lent aarav 500').who === 'Aarav' && rd('meera paid me back 1200 into main savings').dir === 'repaid' && rd('meera paid me back 1200 into main savings').acc === 'Main Savings', 'lending and being paid back are read as such, with the person');
  check(rd('got 200 dollars from a client on freelance payouts').mode === 'income' && rd('got 200 dollars from a client on freelance payouts').acc === 'Freelance payouts', 'income into a named account is read');
  check(rd('withdrew 100 usd from usd account to main savings 8960').mode === 'transfer' && rd('withdrew 100 usd from usd account to main savings 8960').acc === 'USD account' && rd('withdrew 100 usd from usd account to main savings 8960').to === 'Main Savings' && rd('withdrew 100 usd from usd account to main savings 8960').arrives === '8960', 'a transfer between currencies takes both accounts and what arrived');
  check(rd('emergency fund 5000 from main savings').mode === 'transfer' && rd('emergency fund 5000 from main savings').to === 'Emergency fund', 'two of your own accounts and nothing else is a transfer');
  check(rd('refund of 899 for the tshirt').refund === true && rd('zzzthing 50').missing === 'category' && rd('zzzthing 50').cat === '/' && rd('chai at 2am').missing.includes('amount'), 'what it cannot tell is left empty and named, not guessed');
  check(rd('12k laptop repair').amount === '12000', 'k means thousand');
  // "/name" names the category outright, loosely matched, and is kept out of the note.
  const slash = await p.evaluate(async (lines) => {
    const Q = await import('./js/quick.js'); const T = await import('./js/txsheet.js');
    const base = T.newDraft();
    return Object.fromEntries(lines.map((line) => { const r = Q.read(line, base), x = { ...base, ...r.patch }; return [line, `${x.mode}|${x.category}/${x.subcategory}|${x.note}|${r.missing.join()}`]; }));
  }, ['candy 40 /snack', 'zzzthing 50 /groc', 'veg 120 /grocries', 'lunch 90 /food', 'filter coffee 140 /groceries', 'bonus 5000 /freelance', 'thing 50 /zzzq', 'dinner 300 /eating out', 'dinner 300 /eat out cash', 'candy 40 / snack', 'candy 40/snack', 'lunch 90 /client projects', '/food momos 125']);
  check(slash['candy 40 /snack'] === 'expense|food/snacks|candy|' && slash['zzzthing 50 /groc'] === 'expense|food/groceries|zzzthing|', '"/snack" means Snacks and "/groc" means Groceries: a category can be named in part');
  check(slash['veg 120 /grocries'].startsWith('expense|food/groceries|veg') && slash['lunch 90 /food'] === 'expense|food/|lunch|', 'a slip of the keys still finds it, and a top-level category can be named too');
  check(slash['filter coffee 140 /groceries'] === 'expense|food/groceries|filter coffee|', 'a named category wins over what the note was filed under before');
  check(slash['dinner 300 /eating out'] === 'expense|food/eating-out|dinner|' && slash['dinner 300 /eat out cash'] === 'expense|food/eating-out|dinner|' && slash['lunch 90 /client projects'].endsWith('|lunch|'), 'a category name of two words takes both, and neither is left in the note');
  check(slash['candy 40 / snack'] === 'expense|food/snacks|candy|' && slash['candy 40/snack'] === 'expense|food/snacks|candy|' && slash['/food momos 125'] === 'expense|food/|momos|', 'a space after the slash, or a slash stuck to the amount, reads the same; words that are not part of the name stay in the note');
  check(slash['bonus 5000 /freelance'].startsWith('income|freelance/') && /nothing like/.test(slash['thing 50 /zzzq']) && slash['thing 50 /zzzq'].startsWith('expense|/|thing'), 'an income category makes it income, and a name that fits nothing is left empty');
  await p.goto(base + '#home'); await p.click('.fab');
  await p.fill('#tx-quick', 'filter coffee 140 cash');
  check(/Expense · −₹140 · Food › Coffee · [\w ]*cash/i.test(await p.textContent('#tx-quickread')) && (await p.textContent('.bignum')).includes('140'), 'typing fills the form and says how it was read');
  await p.click('.field:has-text("Account")'); await p.click('.picker .row:has-text("Main Savings")');
  await p.fill('#tx-quick', 'filter coffee 160 cash');
  check(/Main Savings/.test(await p.textContent('#tx-quickread')) && (await p.textContent('.bignum')).includes('160'), 'a field changed by hand is kept while the typing goes on');
  await p.fill('#tx-quick', 'zzzthing 50');
  check(/still needs a category/.test(await p.textContent('#tx-quickread')), 'it says what is still needed');
  await p.press('#tx-quick', 'Enter');
  check(/Choose a category/.test(await p.textContent('.sheet .error')), 'and does not save without it');
  await p.fill('#tx-quick', 'Quick line test filter coffee 175');
  await p.press('#tx-quick', 'Enter'); await p.waitForTimeout(200);
  check((await p.evaluate(async () => (await import('./js/store.js')).transactions().filter((x) => x.note === 'Quick line test filter coffee').length)) === 1 && (await p.locator('.sheet').count()) === 0, 'Enter saves the entry');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.deleteTransaction(S.transactions().find((x) => x.note === 'Quick line test filter coffee').id); });
  await p.click('.fab'); await p.click('.row.tx >> nth=0').catch(() => {});
  await p.keyboard.press('Escape');

  // Home's net worth card: where it is wide the last three months are drawn beside the figures.
  const nwShape = async (w) => { await p.setViewportSize({ width: w, height: 900 }); await p.goto(base + '#home'); await p.waitForSelector('.nwcard');
    return p.evaluate(() => { const vis = (q) => { const e = document.querySelector(q); return !!e && e.getBoundingClientRect().width > 0; };
      const s = document.querySelector('.nwside').getBoundingClientRect(), t = document.querySelector('#nw-trend').getBoundingClientRect();
      return { chart: vis('#nw-trend .plot'), spark: vis('.nwcard .spark'), beside: t.width > 0 && t.left >= s.right && t.width > s.width, fits: document.documentElement.scrollWidth <= window.innerWidth }; }); };
  const nwWide = await nwShape(1172), nwPhone = await nwShape(390);
  check(nwWide.chart && !nwWide.spark && nwWide.beside && nwWide.fits, 'on a wide screen the net worth card draws three months beside the figures, the larger share of the card: ' + JSON.stringify(nwWide));
  check(!nwPhone.chart && nwPhone.spark && nwPhone.fits, 'on a phone it keeps the small line by the figure: ' + JSON.stringify(nwPhone));
  await p.setViewportSize({ width: 1172, height: 900 }); await p.goto(base + '#home'); await p.waitForSelector('#nw-trend .plot');
  const nwLevel = await p.evaluate(() => { const mid = (e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
    const t = document.querySelector('#nw-trend');
    return { top: Math.abs(mid(t.querySelector('.between .meta')) - mid(document.querySelector('.nwside a.more'))),
      foot: Math.abs(t.getBoundingClientRect().bottom - document.querySelector('.nwside .strip').getBoundingClientRect().bottom), plot: Math.round(t.querySelector('.plot').getBoundingClientRect().height) }; });
  check(nwLevel.top < 1.5 && nwLevel.foot < 1.5 && nwLevel.plot > 120, 'its caption is level with "Net worth" and the chart ends on the bottom edge of the owed strip: ' + JSON.stringify(nwLevel));
  const spanNames = [(await p.textContent('#nw-span')).trim()];
  for (let i = 0; i < 4; i++) { await p.click('#nw-span'); await p.waitForTimeout(80); spanNames.push((await p.textContent('#nw-span')).trim()); }
  check(spanNames.join(' > ') === 'Past 3 months > Past 6 months > Past year > Past month > Past 3 months', 'the caption steps through six months, a year and a month and comes back to three: ' + spanNames.join(' > '));
  await p.click('#nw-span'); await p.goto(base + '#wallet'); await p.goto(base + '#home'); await p.waitForSelector('#nw-span');
  check((await p.textContent('#nw-span')).trim() === 'Past 3 months', 'and Home always opens on three months');
  await p.locator('#nw-trend .plot').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  const openAt = await p.locator('#nw-trend .plot').boundingBox(); await p.mouse.move(openAt.x + openAt.width * 0.5, openAt.y + openAt.height * 0.8); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(200);
  check(await p.evaluate(() => location.hash) === '#networth', 'a click on the chart opens Net worth');
  await p.setViewportSize({ width: 1172, height: 900 }); await p.goto(base + '#home'); await p.waitForSelector('#nw-trend .plot'); await p.locator('#nw-trend .plot').scrollIntoViewIfNeeded(); await p.waitForTimeout(700);
  const nwPlot = await p.locator('#nw-trend .plot').boundingBox(); await p.mouse.move(nwPlot.x + nwPlot.width * 0.4, nwPlot.y + nwPlot.height / 2); await p.mouse.move(nwPlot.x + nwPlot.width * 0.41, nwPlot.y + nwPlot.height / 2); await p.waitForTimeout(200);
  const trendRead = await p.textContent('#nw-trend .between'); await p.mouse.move(5, 5); await p.waitForTimeout(100);
  check(/₹/.test(trendRead) && !/Past 3 months/.test(trendRead) && /Past 3 months/.test(await p.textContent('#nw-trend .between')), 'pointing at a day reads its net worth, and moving away returns to the three months: ' + trendRead);
  await p.setViewportSize({ width: 390, height: 844 });

  // Insights: Spending can be read for the month, the three months that end with it, or its year.
  await p.setViewportSize({ width: 1172, height: 900 }); await p.goto(base + '#insights'); await p.waitForSelector('#span-pick');
  const monthCal = await p.evaluate(() => { const cells = [...document.querySelectorAll('.heat .cell')]; const r = cells[10].getBoundingClientRect();
    const bg = (q) => { const e = document.querySelector(q); return e ? getComputedStyle(e).backgroundColor : ''; };
    return { n: cells.length, square: Math.abs(r.width - r.height) < 1.5 && r.width > 24, plain: bg('.heat .cell.l0'), spent: bg('.heat .cell.l4'), dashed: getComputedStyle(document.querySelector('.heat .cell.lf')).borderTopStyle }; });
  check(monthCal.n === 31 && monthCal.square && monthCal.spent && monthCal.spent !== monthCal.plain && monthCal.dashed === 'dashed', 'the month\'s calendar has square days, shaded by what was spent, with days to come dashed: ' + JSON.stringify(monthCal));
  const pillLevel = await p.evaluate(() => { const mid = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return (r.top + r.bottom) / 2; }; return Math.abs(mid('#insight-tabs') - mid('.toolbar .monthnav')); });
  check(pillLevel < 1.5, 'the month control sits level with the tabs: ' + pillLevel);
  const sumOf = (n) => p.evaluate(async (k) => { const S = await import('./js/store.js'); return Math.round(S.spanMonths(S.currentMonth(), k).reduce((t, m) => t + S.monthStats(m).spent, 0)); }, n);
  const ringNow = async () => (await p.textContent('.donut .center .num')).replace(/[^0-9]/g, '');
  const barShape = () => p.evaluate(() => ['#insight-tabs', '.toolbar .monthnav'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return Math.round(r.left) + ':' + Math.round(r.width); }).join(' '));
  const spanSeen = [(await p.textContent('#span-pick')).trim()], shapes = [await barShape()];
  check(await p.locator('.monthnav .backnow').isDisabled(), 'on this month there is nothing to go back from');
  await p.click('#span-pick'); await p.waitForTimeout(150); spanSeen.push((await p.textContent('#span-pick')).trim()); shapes.push(await barShape());
  const ring3 = await ringNow(), want3 = await sumOf(3), cals3 = await p.locator('.minimonths .minimonth').count(), cells3 = await p.locator('.minimonths .wcell').count(), cal3 = await p.locator('.heat').count();
  const head3 = await p.textContent('.chartstats');
  await p.click('#span-pick'); await p.waitForTimeout(150); spanSeen.push((await p.textContent('#span-pick')).trim()); shapes.push(await barShape());
  const ring12 = await ringNow(), want12 = await sumOf(12), bars12 = await p.locator('.chartcard .columns .col').count(), cals12 = await p.locator('.minimonths .minimonth').count(), cells12 = await p.locator('.minimonths .wcell').count();
  check(spanSeen.join(' > ') === 'December 2026 > Oct – Dec 2026 > 2026', 'the month\'s name steps through three months and the year: ' + spanSeen.join(' > '));
  check(ring3 === String(want3) && cals3 === 3 && cells3 === 126 && cal3 === 0 && /Against the 3 months before/.test(head3), 'three months adds the three up, compares with the three before and shows three small calendars: ' + JSON.stringify([ring3, want3, cals3, cells3]));
  check(ring12 === String(want12) && bars12 === 12 && cals12 === 12 && cells12 === 504 && /Against 2025/.test(await p.textContent('.chartstats')), 'a year adds up its twelve months and shows twelve bars and twelve calendars, each six weeks deep: ' + JSON.stringify([ring12, want12, bars12, cals12, cells12]));
  await p.locator('.minimonths').scrollIntoViewIfNeeded();
  const aDay = p.locator('.minimonths button.wcell:not([disabled])').nth(40), cellDay = await aDay.getAttribute('data-day'); await aDay.hover(); await p.waitForTimeout(100);
  check((await p.locator('.minimonths .wcell.on').getAttribute('data-day')) === cellDay, 'pointing at a day in a small calendar reads it');
  await p.click('[aria-label="Previous year"]'); await p.waitForTimeout(150); shapes.push(await barShape());
  check((await p.textContent('#span-pick')).trim() === '2025' && !(await p.locator('[aria-label="Next year"]').isDisabled()), 'on a year the arrows move a year');
  await p.click('[aria-label="Next year"]'); await p.waitForTimeout(150);
  check((await p.textContent('#span-pick')).trim() === '2026' && (await p.locator('[aria-label="Next year"]').isDisabled()), 'and stop at this year');
  await p.click('[aria-label="Previous year"]'); await p.click('.monthnav .backnow'); await p.waitForTimeout(150); shapes.push(await barShape());
  check((await p.textContent('#span-pick')).trim() === 'December 2026' && (await p.locator('.heat').count()) === 1 && (await p.locator('.monthnav .backnow').isDisabled()), 'the back icon returns to this month from any period');
  check(new Set(shapes).size === 1, 'the tabs and the month control keep their place and size whatever the period: ' + [...new Set(shapes)].join(' | '));
  await p.click('#span-pick'); await p.click('#span-pick'); await p.waitForTimeout(150);
  await p.click('.chartcard .columns .col >> nth=5'); await p.waitForTimeout(150);
  check((await p.textContent('#span-pick')).trim() === 'June 2026' && (await p.locator('.heat').count()) === 1, 'tapping a year\'s bar opens that month on its own: ' + (await p.textContent('#span-pick')).trim());
  await p.click('#insight-tabs a[href="#budgets"]'); await p.waitForTimeout(150);
  check((await p.locator('#span-pick').count()) === 0 && (await p.locator('.toolbar .monthname').count()) === 1, 'Budgets stays by the month');
  await p.setViewportSize({ width: 390, height: 844 });

  // Keys: N for a new entry, 1 to 7 for the sections, and neither while a key means something else.
  const routeNow = () => p.evaluate(() => location.hash);
  await p.goto(base + '#home'); await p.waitForSelector('h1');
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('2');
  check((await routeNow()) === '#activity', 'the key 2 opens Activity');
  await p.keyboard.press('7');
  check((await routeNow()) === '#prefs', 'and 7 opens Preferences, the seventh section');
  await p.keyboard.press('8');
  check((await routeNow()) === '#prefs', 'there is no eighth section: 8 does nothing');
  await p.keyboard.press('Control+1');
  check((await routeNow()) === '#prefs', 'with Ctrl held the key is left to the browser');
  await p.keyboard.press('1');
  await p.keyboard.press('n'); await p.waitForSelector('.sheet');
  check((await routeNow()) === '#home' && (await p.locator('.sheet #tx-quick').count()) === 1 && (await p.inputValue('#tx-quick')) === '', 'N starts a new entry, and the letter itself is not typed into it');
  await p.keyboard.press('3'); await p.keyboard.press('n');
  check((await routeNow()) === '#home' && (await p.inputValue('#tx-quick')) === '3n', 'while an entry is open the keys are just typing: ' + (await routeNow()) + ' ' + (await p.inputValue('#tx-quick')));
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  await p.goto(base + '#activity'); await p.click('[aria-label="Search"]'); await p.fill('#tx-search', ''); await p.focus('#tx-search');
  await p.keyboard.press('4'); await p.keyboard.press('n');
  check((await routeNow()) === '#activity' && (await p.inputValue('#tx-search')) === '4n' && (await p.locator('.sheet').count()) === 0, 'and in a text field they are typed, not acted on');
  await p.fill('#tx-search', ''); await p.click('[aria-label="Search"]');

  // Reset puts Activity back to how it opens: this month, newest first, everything, no search.
  await p.goto(base + '#activity'); await p.waitForSelector('.listbar');
  check((await p.locator('#act-reset').count()) === 0, 'there is no Reset while Activity is as it opens');
  const plainCount = await p.textContent('.listbar .meta');
  await p.click('#act-range button:has-text("Year")');
  await p.click('.actmain .chips .chip:has-text("Expenses")');
  await p.click('#act-sort'); await p.click('.selectopt:has-text("Largest first")');
  await p.click('[aria-label="Search"]'); await p.fill('#tx-search', 'coffee');
  check((await p.locator('#act-reset').count()) === 1 && (await p.textContent('.listbar .meta')) !== plainCount, 'once anything is changed, Reset appears');
  await p.click('#act-reset');
  check((await p.getAttribute('#act-range', 'data-value')) === 'month' && (await p.getAttribute('#act-sort', 'data-value')) === 'new' && /All/.test(await p.textContent('.actmain .chips .chip.on')) && (await p.locator('#tx-search').count()) === 0 && (await p.textContent('.listbar .meta')) === plainCount && (await p.locator('#act-reset').count()) === 0, 'Reset returns to this month, newest first, with no filter and no search');
  await p.click('[aria-label="Search"]'); await p.fill('#tx-search', 'zzzznothing');
  check((await p.locator('.daylist .row.tx').count()) === 0 && (await p.locator('#act-reset').count()) === 1, 'Reset is still offered when the filters leave nothing to show');
  await p.click('#act-reset');

  // Repeats: entries that add themselves.
  const noted = (note) => p.evaluate(async (n) => (await import('./js/store.js')).transactions().filter((x) => x.note === n).length, note);
  await p.goto(base + '#repeats'); await p.waitForSelector('h1');
  check((await p.locator('.repeatrow').count()) === 4 && /Committed each month/.test(await p.textContent('main')) && /Mess fee/.test(await p.textContent('main')), 'the Repeats screen lists what is set up and what it comes to');
  await p.goto(base + '#home');
  await p.click('.fab');
  for (const k of ['6', '4', '9']) await key(k);
  await p.fill('#tx-note', 'Stream sub');
  await p.click('.morebtn'); await p.click('#tx-repeat'); await p.click('#tx-repeat');
  check((await p.getAttribute('#tx-repeat', 'data-value')) === 'month:1', 'a new entry can be set to repeat every month');
  await save();
  check(/Every month from now on/.test((await p.locator('.toast').allTextContents()).join(' ')), 'saving says the entry will repeat and when it is next due');
  check((await noted('Stream sub')) === 1, 'the entry that starts a repeat is not added a second time');
  await p.reload(); await p.waitForTimeout(300);
  check((await noted('Stream sub')) === 1, 'nor after the app starts again');
  await p.goto(base + '#repeats'); await p.waitForSelector('h1');
  check((await p.locator('.repeatrow').count()) === 5 && /Stream sub/.test(await p.textContent('main')), 'the new repeat is listed');
  await p.click('.repeatrow:has-text("Stream sub")');
  await p.fill('#repeat-amount', '699'); await p.click('.sheet button[type="submit"]');
  check(/699/.test(await p.textContent('.repeatrow:has-text("Stream sub")')) && (await noted('Stream sub')) === 1, 'a repeat can be changed without touching what it already added');
  // A repeat that started in the past (as one written into the Sheet would) catches up when the app starts.
  await p.evaluate(() => {
    const day = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    const s = JSON.parse(localStorage.getItem('finance-tracker.v1'));
    const rule = (id, note, every, start, check) => ({ id, type: 'expense', amount: 1200, account: 'main-savings', to_account: '', category: 'health', subcategory: '', note, tags: '', every, step: 1, start, until: '', check, archived: false });
    s.recurring.push(rule('t-gym', 'Gym test', 'month', day(35), false), rule('t-power', 'Power test', 'week', day(8), true));
    localStorage.setItem('finance-tracker.v1', JSON.stringify(s));
  });
  const flaggedBefore = await p.evaluate(async () => (await import('./js/store.js')).flagged().length);
  await p.reload(); await p.waitForTimeout(400);
  check((await noted('Gym test')) === 2 && (await noted('Power test')) === 2, 'a repeat adds one entry for each day it has fallen due');
  check((await p.evaluate(async () => (await import('./js/store.js')).flagged().length)) === flaggedBefore + 2, 'entries from a repeat whose amount varies wait under To check');
  await p.goto(base + '#home'); await p.waitForSelector('.notice');
  check((await openTitles()).some((x) => /Added Gym test: ₹1,200/.test(x)), 'Home says what a repeat added lately');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.deleteTransaction(S.transactions().find((x) => x.note === 'Gym test').id); });
  await p.reload(); await p.waitForTimeout(400);
  check((await noted('Gym test')) === 1, 'a repeat entry that was deleted is not added again');
  await p.goto(base + '#activity'); await p.fill('#tx-search', 'Gym test').catch(async () => { await p.click('[aria-label="Search"]'); await p.fill('#tx-search', 'Gym test'); });
  await p.waitForTimeout(200);
  if ((await p.locator('.row.tx:has-text("Gym test")').count()) > 0) {
    await p.click('.row.tx:has-text("Gym test") >> nth=0');
    check(/Part of the repeat/.test(await p.textContent('.sheet')), 'an entry added by a repeat says so when opened');
    await p.click('.sheethead button >> nth=0');
  }
  await p.fill('#tx-search', ''); await p.click('[aria-label="Search"]');
  await p.goto(base + '#repeats'); await p.waitForSelector('h1');
  for (const name of ['Gym test', 'Power test', 'Stream sub']) {
    await p.click(`.repeatrow:has-text("${name}")`);
    await p.click('.sheet button:has-text("Stop this repeat")'); await p.click('.sheet button:has-text("Tap again")');
  }
  check((await p.locator('.repeatrow').count()) === 4 && (await noted('Power test')) === 2, 'a repeat can be stopped, and what it added stays');
  await p.evaluate(async () => { const S = await import('./js/store.js'); S.transactions().filter((x) => /Power test|Gym test|Stream sub/.test(x.note)).forEach((x) => S.deleteTransaction(x.id)); });

  await p.goto(base + '#people'); await p.reload(); await p.waitForSelector('h1');
  check((await p.textContent('main')).includes('Rohan'), 'data survives a reload');
  await p.goto(base + '#home'); await p.waitForSelector('.notice');
  check(!(await openTitles()).includes(firstNote) && (await p.textContent('.notice h3')) !== firstNote, 'a cleared notice stays cleared after a reload');

  // With nothing to report there is no notice card: its two actions sit beside the mood line.
  await p.goto(base + '#home'); await p.waitForSelector('.notice');
  await p.evaluate(async () => { const S = await import('./js/store.js'); const I = await import('./js/insights.js'); for (let i = 0; i < 40 && I.openNotices().length; i++) I.openNotices().forEach((n) => { if (n.note) S.ackNote(n.note); else { (n.acks || []).forEach((id) => S.ack(id)); S.ack(n.id); } }); });
  await p.waitForSelector('.moodacts');
  check((await p.locator('.notice').count()) === 0, 'with nothing to report the notice card is gone');
  check((await p.locator('.moodacts button:has-text("Show cleared notes")').count()) === 1 && /Talk to Claude/.test(await p.textContent('.moodacts')), 'and what it offered sits beside the mood line');
  const heroBox = await p.locator('.card.big .hero').boundingBox();
  check(heroBox.y < 0.3 * 844, 'on a phone, net worth starts in the top third of the screen');
  check((await p.locator('.viewhead .pillrow .pill').count()) === 1, 'the sync status sits beside the date');
  await p.click('.moodacts button:has-text("Show cleared notes")');
  await p.waitForSelector('.notice h3');
  check((await p.locator('.moodacts').count()) === 0, 'showing cleared notes brings the card back');

  check(errors.length === 0, 'no errors during the run' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  server.close();
  console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
