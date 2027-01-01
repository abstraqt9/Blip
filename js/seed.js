// Sample data for the prototype: a full year of plausible activity ending
// today. Deterministic, so a reset always gives the same picture.

const pad = (n) => String(n).padStart(2, '0');
const iso = (d, h, m) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:${pad(m)}`;

function rng(seedValue) {
  let a = seedValue;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The default category tree: used by the sample data and as the starting set
// for a newly created Sheet.
export function starterCategories() {
  // The last argument is the need/want default; a sub-category may carry its own as a fourth item.
  const cat = (id, name, type, color, icon, subs, cls = '') => [
    { id, name, parent: '', type, color, icon, class: cls },
    ...subs.map(([sid, sname, sicon, scls = '']) => ({ id: sid, name: sname, parent: id, type, color: '', icon: sicon, class: scls })),
  ];
  return [
    ...cat('food', 'Food', 'expense', '#FF9153', '🍽️', [['eating-out', 'Eating out', '🍜', 'want'], ['groceries', 'Groceries', '🛒'], ['coffee', 'Coffee', '☕', 'want'], ['snacks', 'Snacks', '🍫', 'want'], ['mess', 'Mess fee', '🍛']], 'need'),
    ...cat('transport', 'Transport', 'expense', '#7DB0FF', '🚌', [['cabs', 'Cabs', '🚕', 'want'], ['metro', 'Metro', '🚇'], ['autos', 'Autos', '🛺']], 'need'),
    ...cat('shopping', 'Shopping', 'expense', '#4FD1C5', '🛍️', [['clothes', 'Clothes', '👕'], ['gadgets', 'Gadgets', '🎧'], ['home', 'Home', '🛋️', 'need']], 'want'),
    ...cat('bills', 'Bills', 'expense', '#8FD694', '🧾', [['phone', 'Phone', '📱'], ['internet', 'Internet', '🌐'], ['electricity', 'Electricity', '💡']], 'need'),
    ...cat('subscriptions', 'Subscriptions', 'expense', '#B79CFF', '🔁', [['software', 'Software', '💻'], ['music', 'Music', '🎵'], ['storage', 'Storage', '☁️']], 'want'),
    ...cat('entertainment', 'Entertainment', 'expense', '#F78FB3', '🎬', [['movies', 'Movies', '🍿'], ['games', 'Games', '🎮'], ['events', 'Events', '🎟️']], 'want'),
    ...cat('health', 'Health', 'expense', '#E5C852', '❤️', [['pharmacy', 'Pharmacy', '💊'], ['gym', 'Gym', '🏋️'], ['doctor', 'Doctor', '🩺']], 'need'),
    ...cat('education', 'Education', 'expense', '#6FD3F2', '🎓', [['courses', 'Courses', '🧑‍💻'], ['books', 'Books', '📚'], ['fees', 'Fees', '📝']], 'need'),
    ...cat('travel', 'Travel', 'expense', '#F2A6FF', '🧳', [['trains', 'Trains', '🚆'], ['stays', 'Stays', '🏨'], ['flights', 'Flights', '✈️']], 'want'),
    ...cat('personal', 'Personal care', 'expense', '#D9B38C', '🧼', [['haircut', 'Haircut', '💈'], ['toiletries', 'Toiletries', '🧴']], 'need'),
    ...cat('gifts-given', 'Gifts', 'expense', '#FF7A8A', '🎁', [], 'want'),
    ...cat('other', 'Other', 'expense', '#8B9199', '📦', []),
    ...cat('freelance', 'Freelance', 'income', '#C8F250', '💼', [['client-projects', 'Client projects', '🧑‍💻'], ['bonuses', 'Bonuses', '🎉']]),
    ...cat('stipend', 'Stipend', 'income', '#7DB0FF', '💰', []),
    ...cat('interest', 'Interest', 'income', '#4FD1C5', '🏦', []),
    ...cat('gifts', 'Gifts received', 'income', '#F78FB3', '🎀', []),
  ];
}

// Raise this when the sample data changes, so devices still on sample data pick up the new set.
export const SAMPLE_VERSION = 9;

export function seed(today) {
  const r = rng(20261212);
  const between = (lo, hi) => Math.round(lo + r() * (hi - lo));
  const round10 = (n) => Math.round(n / 10) * 10;
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  const chance = (p) => r() < p;

  const accounts = [
    { id: 'main-savings', name: 'Main Savings', kind: 'bank', currency: 'INR', opening: 96000, archived: false, icon: '🏦' },
    { id: 'emergency-fund', name: 'Emergency fund', kind: 'bank', currency: 'INR', opening: 40000, archived: false, icon: '🛟' },
    { id: 'cash', name: 'Cash', kind: 'cash', currency: 'INR', opening: 3500, archived: false, icon: '💵' },
    { id: 'upi-wallet', name: 'UPI wallet', kind: 'wallet', currency: 'INR', opening: 2500, archived: false, icon: '📲' },
    { id: 'usd-account', name: 'USD account', kind: 'bank', currency: 'USD', opening: 780, archived: false, icon: '🇺🇸' },
    { id: 'freelance-payouts', name: 'Freelance payouts', kind: 'wallet', currency: 'USD', opening: 0, archived: false, icon: '💼' },
    { id: 'index-funds', name: 'Index funds', kind: 'investment', currency: 'INR', opening: 30000, archived: false, icon: '📈' },
    { id: 'fixed-deposit', name: 'Fixed deposit', kind: 'investment', currency: 'INR', opening: 50000, archived: false, icon: '🔒' },
    { id: 'aarav', name: 'Aarav', kind: 'receivable', currency: 'INR', opening: 0, archived: false, icon: '' },
    { id: 'meera', name: 'Meera', kind: 'receivable', currency: 'INR', opening: 0, archived: false, icon: '' },
    { id: 'zoya', name: 'Zoya', kind: 'receivable', currency: 'INR', opening: 0, archived: false, icon: '' },
    { id: 'dev', name: 'Dev', kind: 'receivable', currency: 'INR', opening: 0, archived: false, icon: '' },
    { id: 'kabir', name: 'Kabir', kind: 'payable', currency: 'INR', opening: 0, archived: false, icon: '' },
    { id: 'isha', name: 'Isha', kind: 'payable', currency: 'INR', opening: 0, archived: false, icon: '' },
  ];
  const categories = starterCategories();
  const budgets = [
    { category: '*', amount: 36000 },
  ];

  const MONTHS = 12;
  const start = new Date(today.getFullYear(), today.getMonth() - (MONTHS - 1), 1);
  const rates = [];
  for (let i = 0; i < MONTHS; i++) {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
    rates.push({ date: iso(d, 0, 0).slice(0, 10), usd_inr: Math.round((85.4 + (i * 4) / (MONTHS - 1) + (r() - 0.5) * 0.3) * 100) / 100 });
  }
  rates[MONTHS - 1].usd_inr = 89.4;
  const rateFor = (d) => { const k = iso(d, 0, 0).slice(0, 10); let x = rates[0].usd_inr; for (const q of rates) if (q.date <= k) x = q.usd_inr; return x; };

  const ledger = [];
  let n = 0;
  const bal = {};
  accounts.forEach((a) => { bal[a.id] = a.opening; });
  const write = (ts, type, amount, account, extra = {}) => {
    const acc = accounts.find((a) => a.id === account);
    if (type === 'expense') bal[account] -= amount;
    else if (type === 'income' || type === 'refund') bal[account] += amount;
    else { bal[account] -= amount; bal[extra.to_account] += extra.to_amount || amount; }
    ledger.push({
      id: 's' + (n++).toString(36).padStart(5, '0'), ts, type, amount, currency: acc.currency, account,
      to_account: '', to_amount: '', category: '', subcategory: '', note: '', tags: '', source: 'sample',
      updated_at: ts, deleted: false, place: '', flag: '', class: '', bundle: '', budget: '', sub: '', ...extra,
    });
  };
  // Pocket accounts are refilled from savings just before they would run dry.
  const refill = { 'upi-wallet': [2000, 'Top up wallet'], cash: [2000, 'ATM withdrawal'] };
  // A day's events are collected first and applied in time order, so running
  // balances (and the refills they trigger) follow the clock.
  let queue = [];
  const add = (ts, ...rest) => queue.push({ ts, run: () => write(ts, ...rest) });
  const spend = (d, h, m, amount, account, category, subcategory, note, tags = '') => queue.push({
    ts: iso(d, h, m),
    run: () => {
      const top = refill[account];
      if (top && bal[account] < amount + 300) write(iso(d, h, Math.max(0, m - 5)), 'transfer', top[0], 'main-savings', { to_account: account, note: top[1] });
      write(iso(d, h, m), 'expense', amount, account, { category, subcategory, note, tags });
    },
  });
  const flush = () => { queue.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0)).forEach((e) => e.run()); queue = []; };

  const breakfasts = ['Poha', 'Idli plate', 'Paratha', 'Omelette and toast', 'Sandwich'];
  const lunches = ['Canteen lunch', 'Thali', 'Rajma chawal', 'Dosa place', 'Chole kulche', 'Fried rice', 'Biryani'];
  const snacks = ['Chai and samosa', 'Momos', 'Maggi', 'Juice', 'Vada pav', 'Bhel'];
  const dinners = ['Rolls', 'Pizza with friends', 'Dhaba dinner', 'Burger', 'Noodles', 'Pasta', 'Kebab plate'];
  const coffees = ['Coffee', 'Cold coffee', 'Filter coffee', 'Cappuccino'];
  const shops = [['clothes', 'T-shirts'], ['clothes', 'Jeans'], ['clothes', 'Hoodie'], ['gadgets', 'Earphones'], ['gadgets', 'Phone case'], ['gadgets', 'USB cable'], ['home', 'Bedsheet'], ['home', 'Desk lamp'], ['home', 'Water bottle']];
  const books = ['Textbook', 'Paperbacks', 'Notebook set', 'Problem book'];

  const dayMs = 86400000;
  const daysBack = (k) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - k);
  const nowH = today.getHours();
  const total = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - start) / dayMs);
  const tripStart = Math.max(0, total - 96), tripEnd = tripStart + 4;
  const festival = Math.max(0, total - 50);

  for (let i = 0; i <= total; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const isToday = i === total;
    const ok = (h) => !isToday || h < nowH;   // strictly an earlier hour: nothing today is dated later than now
    const dom = d.getDate();
    const dow = d.getDay();
    const weekend = dow === 0 || dow === 6;
    const trip = i >= tripStart && i <= tripEnd;
    const tag = '';   // the trip is a bundle (below): its days are enough, nothing is tagged
    const pocket = () => (chance(0.72) ? 'upi-wallet' : 'cash');

    if (chance(weekend ? 0.3 : 0.55) && ok(9)) spend(d, between(8, 9), between(0, 59), round10(between(110, 220)), 'upi-wallet', 'food', 'coffee', pick(coffees), tag);
    if (chance(0.3) && ok(9)) spend(d, between(7, 9), between(0, 59), round10(between(40, 90)), 'cash', 'food', 'eating-out', pick(breakfasts), tag);
    if (chance(trip ? 0.95 : 0.72) && ok(14)) spend(d, between(12, 14), between(0, 59), round10(between(trip ? 250 : 80, trip ? 600 : 240)), pocket(), 'food', 'eating-out', pick(lunches), tag);
    if (chance(0.38) && ok(17)) spend(d, between(16, 17), between(0, 59), round10(between(30, 90)), pocket(), 'food', 'eating-out', pick(snacks), tag);
    if (chance(trip ? 0.95 : weekend ? 0.6 : 0.4) && ok(21)) spend(d, between(19, 21), between(0, 59), round10(between(trip ? 400 : 160, trip ? 1200 : weekend ? 900 : 420)), 'upi-wallet', 'food', 'eating-out', pick(dinners), tag);
    if (chance(0.17) && !trip && ok(18)) spend(d, between(17, 19), between(0, 59), between(280, 950), 'main-savings', 'food', 'groceries', 'Groceries');
    if (chance(trip ? 0.8 : 0.2) && ok(19)) spend(d, between(10, 22), between(0, 59), round10(between(120, 380)), 'upi-wallet', 'transport', 'cabs', 'Cab', tag);
    if (chance(0.16) && !trip && ok(11)) spend(d, between(9, 18), between(0, 59), round10(between(30, 90)), 'cash', 'transport', 'autos', 'Auto');
    if (chance(0.07) && !trip && ok(9)) spend(d, 9, between(0, 30), 300, 'upi-wallet', 'transport', 'metro', 'Metro card top-up');
    if (chance(i > festival - 6 && i < festival + 3 ? 0.4 : 0.07) && ok(17)) { const s = pick(shops); spend(d, between(15, 18), between(0, 59), round10(between(350, 2400)), 'main-savings', 'shopping', s[0], s[1]); }
    if (chance(weekend ? 0.28 : 0.04) && ok(21)) spend(d, between(18, 21), between(0, 59), round10(between(220, 480)), 'upi-wallet', 'entertainment', 'movies', 'Movie ticket');
    if (chance(0.025) && ok(22)) spend(d, between(21, 23), between(0, 59), round10(between(300, 1200)), 'main-savings', 'entertainment', 'games', 'Game purchase');
    if (chance(0.04) && ok(12)) spend(d, between(10, 20), between(0, 59), round10(between(120, 520)), 'cash', 'health', 'pharmacy', 'Pharmacy');
    if (chance(0.03) && ok(16)) spend(d, between(14, 17), between(0, 59), round10(between(250, 900)), 'main-savings', 'education', 'books', pick(books));
    if (chance(0.035) && ok(18)) spend(d, between(11, 19), between(0, 59), round10(between(80, 320)), 'upi-wallet', 'personal', 'toiletries', 'Toiletries');

    if (dom === 1 && ok(10)) add(iso(d, 10, 0), 'income', 8000, 'main-savings', { category: 'stipend', note: 'Monthly stipend' });
    if (dom === 2 && ok(9)) spend(d, 9, 30, 3500, 'main-savings', 'food', 'mess', 'Mess fee');
    if (dom === 2 && ok(9)) add(iso(d, 9, 45), 'transfer', 2000, 'main-savings', { to_account: 'emergency-fund', note: 'Emergency fund' });
    if (dom === 3 && ok(7)) spend(d, 7, 30, 119, 'main-savings', 'subscriptions', 'music', 'Music, monthly');
    if (dom === 5 && ok(7)) spend(d, 7, 10, 800, 'main-savings', 'health', 'gym', 'Gym membership');
    // Subscriptions beyond the monthly ones: a yearly plan, one bought for good, one given up.
    if (i === Math.max(2, total - 205) && ok(9)) spend(d, 9, 0, 1499, 'main-savings', 'subscriptions', 'software', 'Password manager, 1 year');
    if (i === Math.max(1, total - 290) && ok(9)) spend(d, 9, 5, 399, 'main-savings', 'subscriptions', 'software', 'Wallpaper app, lifetime');
    if (dom === 14 && i > total - 250 && i < total - 130 && ok(9)) spend(d, 9, 10, 199, 'main-savings', 'subscriptions', 'music', 'Video streaming');
    if (dom === 5 && ok(16)) add(iso(d, 16, 20), 'income', round10(between(320, 540)), 'freelance-payouts', { category: 'freelance', subcategory: 'client-projects', note: 'Acme payout', tags: 'client-acme' });
    if (dom === 6 && ok(11)) {
      const waiting = Math.round(bal['freelance-payouts'] * 100) / 100;
      if (waiting > 0) add(iso(d, 11, 5), 'transfer', waiting, 'freelance-payouts', { to_account: 'usd-account', note: 'Withdraw payouts' });
    }
    if (dom === 7 && ok(9)) add(iso(d, 9, 0), 'transfer', 5000, 'main-savings', { to_account: 'index-funds', note: 'Monthly SIP' });
    if (dom === 8 && ok(8)) spend(d, 8, 15, 599, 'main-savings', 'bills', 'internet', 'Internet');
    if (dom === 10 && ok(12)) add(iso(d, 12, 10), 'transfer', 420, 'usd-account', { to_account: 'main-savings', to_amount: Math.round(420 * rateFor(d)), note: 'Convert to rupees' });
    if (dom === 11 && ok(8)) spend(d, 8, 0, 10, 'usd-account', 'subscriptions', 'software', 'Notes app, monthly');
    if (dom === 12 && ok(8)) spend(d, 8, 5, 299, 'upi-wallet', 'bills', 'phone', 'Phone recharge');
    if (dom === 18 && chance(0.6) && ok(18)) add(iso(d, 18, 40), 'income', round10(between(150, 400)), 'freelance-payouts', { category: 'freelance', subcategory: 'client-projects', note: 'Nova payout', tags: 'client-nova' });
    if (dom === 20 && ok(8)) spend(d, 8, 0, 2.99, 'usd-account', 'subscriptions', 'storage', 'Cloud storage');
    if (dom === 22 && ok(10)) spend(d, 10, 0, round10(between(380, 760)), 'main-savings', 'bills', 'electricity', 'Electricity share');
    if (dom === 15 && i % 2 === 0 && ok(12)) spend(d, 12, 30, 250, 'cash', 'personal', 'haircut', 'Haircut');
    if (dom === 28 && d.getMonth() % 3 === 2 && ok(6)) add(iso(d, 6, 0), 'income', between(420, 560), 'main-savings', { category: 'interest', note: 'Savings interest' });
    if (dom === 25 && i % 61 < 31 && ok(7)) spend(d, 7, 20, 650, 'main-savings', 'travel', 'trains', 'Train home');

    if (i === tripStart && ok(6)) { spend(d, 6, 10, 1840, 'main-savings', 'travel', 'trains', 'Train to Goa'); spend(d, 15, 0, 4200, 'main-savings', 'travel', 'stays', 'Hostel, 4 nights'); }
    if (i === tripStart + 2 && ok(11)) spend(d, 11, 0, 1500, 'upi-wallet', 'entertainment', 'events', 'Scuba session');
    if (i === tripEnd && ok(20)) spend(d, 20, 30, 1840, 'main-savings', 'travel', 'trains', 'Train back');
    if (i === festival && ok(11)) add(iso(d, 11, 0), 'income', 5000, 'main-savings', { category: 'gifts', note: 'Festival gift from family' });
    if (i === festival + 1 && ok(13)) spend(d, 13, 0, 1200, 'main-savings', 'gifts-given', '', 'Gifts for family');
    if (i === Math.max(0, total - 170) && ok(12)) spend(d, 12, 0, 4500, 'main-savings', 'shopping', 'gadgets', 'Mechanical keyboard');
    if (i === Math.max(0, total - 131) && ok(9)) spend(d, 9, 0, 15, 'usd-account', 'education', 'courses', 'Online course');
    if (i === Math.max(0, total - 40) && ok(9)) spend(d, 9, 0, 19, 'usd-account', 'education', 'courses', 'Online course');
    if (i === Math.max(0, total - 75) && ok(10)) spend(d, 10, 0, 1500, 'main-savings', 'education', 'fees', 'Exam fee');
    if (i === Math.max(0, total - 22) && ok(17)) spend(d, 17, 0, 600, 'cash', 'health', 'doctor', 'Clinic visit');
    if (i === Math.max(0, total - 8) && ok(19)) spend(d, 19, 0, 1150, 'main-savings', 'gifts-given', '', 'Birthday gift');
    flush();
  }

  const person = (k, h, amount, from, to, note) => { if (k <= total) write(iso(daysBack(k), h, 15), 'transfer', amount, from, { to_account: to, note }); };
  person(200, 18, 3000, 'isha', 'main-savings', 'Rent shortfall');
  person(170, 19, 3000, 'main-savings', 'isha', 'Paid back in full');
  person(150, 13, 2000, 'main-savings', 'dev', 'Lab kit');
  person(120, 20, 2000, 'dev', 'main-savings', 'Paid back');
  person(101, 18, 20000, 'kabir', 'main-savings', 'For the laptop repair');
  person(70, 19, 4000, 'main-savings', 'kabir', 'First repayment');
  person(40, 19, 4000, 'main-savings', 'kabir', 'Second repayment');
  person(10, 19, 4000, 'main-savings', 'kabir', 'Third repayment');
  person(60, 16, 1500, 'main-savings', 'zoya', 'Cab share for the month');
  person(30, 16, 500, 'zoya', 'upi-wallet', 'Part repayment');
  person(14, 21, 5000, 'main-savings', 'aarav', 'Trip advance');
  person(2, 13, 3500, 'main-savings', 'meera', 'Concert tickets');

  // Extras added after the main run, with their own random stream so the days above stay as they were:
  // a late-night snack habit, a refund, a few places, and two rows "logged from chat" that want a look.
  let q = 20260611;
  const r2 = () => { q = (q * 1103515245 + 12345) % 2147483648; return q / 2147483648; };
  const nibbles = ['Chips', 'Chocolate', 'Instant noodles', 'Biscuits', 'Ice cream'];
  for (let k = Math.min(total, 150); k >= 0; k--) {
    const d = daysBack(k);
    if (r2() < 0.34) write(iso(d, Math.floor(r2() * 3), 5 + Math.floor(r2() * 50)), 'expense', 40 + 10 * Math.floor(r2() * 12), 'main-savings', { category: 'food', subcategory: 'snacks', note: nibbles[Math.floor(r2() * nibbles.length)] });
    if (r2() < 0.05 && (k > 0 || nowH >= 16)) write(iso(d, 16, 5 + Math.floor(r2() * 50)), 'expense', 40 + 10 * Math.floor(r2() * 8), 'main-savings', { category: 'food', subcategory: 'snacks', note: nibbles[Math.floor(r2() * nibbles.length)] });
  }
  if (total >= 5) write(iso(daysBack(5), 15, 20), 'refund', 890, 'main-savings', { category: 'shopping', subcategory: 'clothes', note: 'T-shirt returned', place: 'Online store' });
  ledger.forEach((row, i) => {
    if (row.subcategory === 'coffee' && i % 2 === 0) row.place = 'Campus cafe';
    if (row.subcategory === 'movies') row.place = 'City cinema';
  });
  const recentSpends = ledger.filter((row) => row.type === 'expense' && row.subcategory === 'eating-out').sort((a, b) => (a.ts < b.ts ? 1 : -1));
  if (recentSpends[1]) Object.assign(recentSpends[1], { source: 'claude', flag: 'guessed the category from “' + recentSpends[1].note + '”' });
  if (recentSpends[3]) Object.assign(recentSpends[3], { source: 'claude', flag: 'no account named: assumed ' + accounts.find((a) => a.id === recentSpends[3].account).name });

  const goal = (id, text, kind, extra) => ({ id, text, kind, category: '', subcategory: '', word: '', period: '', limit: '', days: '', created: iso(daysBack(45), 0, 0).slice(0, 10), archived: false, ...extra });
  const goals = [
    goal('g-coffee', 'Spend less on coffee', 'less', { category: 'food', subcategory: 'coffee' }),
    goal('g-weekday', 'Under ₹1,200 on most weekdays', 'cap', { period: 'day', limit: 1200, days: 'weekdays' }),
    goal('g-cabs', 'Keep cabs under ₹1,500 a month', 'cap', { category: 'transport', subcategory: 'cabs', period: 'month', limit: 1500 }),
    goal('g-earn', 'Earn ₹60,000 a month', 'earn', { period: 'month', limit: 60000 }),
    goal('g-food', 'Keep food under ₹14,000 a month', 'cap', { category: 'food', period: 'month', limit: 14000 }),
    goal('g-shopping', 'Shopping under ₹4,000 a month', 'cap', { category: 'shopping', period: 'month', limit: 4000 }),
  ];

  ledger.sort((a, b) => (a.ts < b.ts ? -1 : 1));

  // Each subscription's payments name it in their `sub` column.
  const subOf = { 'Music, monthly': 'music-streaming', 'Notes app, monthly': 'notes-app', 'Cloud storage': 'cloud-storage', 'Gym membership': 'gym', 'Password manager, 1 year': 'password-manager', 'Wallpaper app, lifetime': 'wallpaper-app', 'Video streaming': 'video-streaming' };
  for (const row of ledger) if (subOf[row.note]) row.sub = subOf[row.note];
  const aSub = (id, name, icon, cycle, note = '') => ({ id, name, icon, cycle, ended: '', archived: false, note });
  const subs = [aSub('music-streaming', 'Music streaming', 'media', 'month'), aSub('notes-app', 'Notes app', 'ai', 'month'), aSub('cloud-storage', 'Cloud storage', 'subscriptions', 'month'), aSub('gym', 'Gym', 'health', 'month', 'Not an app: anything paid for again and again belongs here'),
    aSub('password-manager', 'Password manager', 'tech', 'year'), aSub('wallpaper-app', 'Wallpaper app', 'fun', 'once'), aSub('video-streaming', 'Video streaming', 'media', 'month')].filter((x) => ledger.some((row) => row.sub === x.id));

  // One note of the kind Claude writes after looking through the ledger: its figures are worked out here.
  const since = iso(daysBack(89), 0, 0);
  const spends = ledger.filter((row) => row.type === 'expense' && row.currency === 'INR' && row.ts >= since);
  const small = spends.filter((row) => row.amount < 100), sumOf = (list) => list.reduce((t, row) => t + row.amount, 0);
  const pct = (x) => Math.round(x * 100) + '%';
  const notes = spends.length ? [{
    id: 'n-small', created: iso(daysBack(1), 0, 0).slice(0, 10), from: 'claude', tone: 'note', tag: 'Proportion',
    title: `Small buys are ${pct(small.length / spends.length)} of your entries but ${pct(sumOf(small) / sumOf(spends))} of the money`,
    body: 'Over the last 90 days, purchases under ₹100 are a large share of what you log and a small share of what you spend. Cutting them will be felt daily and barely move the total; the few large purchases decide the month.',
    facts: `Under ₹100: ${small.length} of ${spends.length} | Their total: ₹${Math.round(sumOf(small)).toLocaleString('en-IN')} | All spending: ₹${Math.round(sumOf(spends)).toLocaleString('en-IN')}`,
    q: '', expires: '', seen: '',
  }] : [];
  const pots = [
    { id: 'p-guitar', name: 'Guitar', icon: '🎸', account: 'main-savings', saved: 12000, target: 20000, archived: false },
    { id: 'p-laptop', name: 'New laptop', icon: '💻', account: 'main-savings', saved: 30000, target: 90000, archived: false },
  ];
  const dayOf = (k) => iso(daysBack(k), 0, 0).slice(0, 10);
  const bundles = total >= 100 ? [{ id: 'goa-trip', name: 'Goa trip', icon: '🏖️', from: dayOf(total - tripStart), to: dayOf(total - tripEnd), archived: false }] : [];
  // Repeats: the monthly entries above, from their next due day on (so nothing is added twice today).
  const nextOn = (dom) => { const d = new Date(today.getFullYear(), today.getMonth() + (today.getDate() >= dom ? 1 : 0), dom); return iso(d, 0, 0).slice(0, 10); };
  const rule = (id, amount, account, category, subcategory, note, dom, extra) => ({ id, type: 'expense', amount, account, to_account: '', category, subcategory, note, tags: '', every: 'month', step: 1, start: nextOn(dom), until: '', check: false, archived: false, ...extra });
  const recurring = [
    rule('r-mess', 3500, 'main-savings', 'food', 'mess', 'Mess fee', 2),
    rule('r-music', 119, 'main-savings', 'subscriptions', 'music', 'Music, monthly', 3),
    rule('r-notes', 10, 'usd-account', 'subscriptions', 'software', 'Notes app, monthly', 11),
    rule('r-cloud', 2.99, 'usd-account', 'subscriptions', 'storage', 'Cloud storage', 20),
  ];
  return { schema: 1, sample: SAMPLE_VERSION, accounts, categories, budgets, rates, goals, pots, bundles, subs, notes, recurring, ledger };
}
