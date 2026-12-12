// Sample data for the prototype: about six months of plausible activity
// ending today. Deterministic, so a reset always gives the same picture.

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
  const cat = (id, name, type, color, subs) => [
    { id, name, parent: '', type, color },
    ...subs.map(([sid, sname]) => ({ id: sid, name: sname, parent: id, type, color: '' })),
  ];
  return [
    ...cat('food', 'Food', 'expense', '#FF9153', [['eating-out', 'Eating out'], ['groceries', 'Groceries'], ['coffee', 'Coffee']]),
    ...cat('shopping', 'Shopping', 'expense', '#4FD1C5', [['clothes', 'Clothes'], ['books', 'Books'], ['gadgets', 'Gadgets']]),
    ...cat('transport', 'Transport', 'expense', '#7DB0FF', [['cabs', 'Cabs'], ['metro', 'Metro']]),
    ...cat('subscriptions', 'Subscriptions', 'expense', '#B79CFF', [['software', 'Software'], ['music', 'Music']]),
    ...cat('entertainment', 'Entertainment', 'expense', '#F78FB3', [['movies', 'Movies'], ['games', 'Games']]),
    ...cat('health', 'Health', 'expense', '#E5C852', [['pharmacy', 'Pharmacy'], ['gym', 'Gym']]),
    ...cat('other', 'Other', 'expense', '#8B9199', []),
    ...cat('freelance', 'Freelance', 'income', '#C8F250', [['client-projects', 'Client projects'], ['bonuses', 'Bonuses']]),
    ...cat('stipend', 'Stipend', 'income', '#7DB0FF', []),
    ...cat('interest', 'Interest', 'income', '#4FD1C5', []),
    ...cat('gifts', 'Gifts', 'income', '#F78FB3', []),
  ];
}

export function seed(today) {
  const r = rng(20261212);
  const between = (lo, hi) => Math.round(lo + r() * (hi - lo));
  const round10 = (n) => Math.round(n / 10) * 10;
  const pick = (xs) => xs[Math.floor(r() * xs.length)];

  const accounts = [
    { id: 'main-savings', name: 'Main Savings', kind: 'bank', currency: 'INR', opening: 150000, archived: false },
    { id: 'cash', name: 'Cash', kind: 'cash', currency: 'INR', opening: 6000, archived: false },
    { id: 'upi-wallet', name: 'UPI wallet', kind: 'wallet', currency: 'INR', opening: 3000, archived: false },
    { id: 'usd-account', name: 'USD account', kind: 'bank', currency: 'USD', opening: 700, archived: false },
    { id: 'freelance-payouts', name: 'Freelance payouts', kind: 'wallet', currency: 'USD', opening: 0, archived: false },
    { id: 'index-funds', name: 'Index funds', kind: 'investment', currency: 'INR', opening: 32000, archived: false },
    { id: 'aarav', name: 'Aarav', kind: 'receivable', currency: 'INR', opening: 0, archived: false },
    { id: 'meera', name: 'Meera', kind: 'receivable', currency: 'INR', opening: 0, archived: false },
    { id: 'kabir', name: 'Kabir', kind: 'payable', currency: 'INR', opening: 0, archived: false },
  ];

  const categories = starterCategories();

  const budgets = [
    { category: '*', amount: 24000 },
    { category: 'food', amount: 9000 },
    { category: 'shopping', amount: 4000 },
    { category: 'transport', amount: 3000 },
    { category: 'subscriptions', amount: 1500 },
    { category: 'entertainment', amount: 2000 },
    { category: 'health', amount: 1500 },
  ];

  const start = new Date(today.getFullYear(), today.getMonth() - 5, 1);
  const rates = [];
  const rateSteps = [86.9, 87.4, 87.8, 88.3, 88.9, 89.4];
  for (let i = 0; i < 6; i++) {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
    rates.push({ date: iso(d, 0, 0).slice(0, 10), usd_inr: rateSteps[i] });
  }
  const rateFor = (d) => { const k = iso(d, 0, 0).slice(0, 10); let x = rates[0].usd_inr; for (const q of rates) if (q.date <= k) x = q.usd_inr; return x; };

  const ledger = [];
  let n = 0;
  const add = (ts, type, amount, account, extra = {}) => {
    const acc = accounts.find((a) => a.id === account);
    ledger.push({
      id: 's' + (n++).toString(36).padStart(4, '0'), ts, type, amount, currency: acc.currency, account,
      to_account: '', to_amount: '', category: '', subcategory: '', note: '', tags: '', source: 'sample',
      updated_at: ts, deleted: false, ...extra,
    });
  };
  const spend = (d, h, m, amount, account, category, subcategory, note) => add(iso(d, h, m), 'expense', amount, account, { category, subcategory, note });

  const eats = ['Chai and samosa', 'Canteen lunch', 'Dosa place', 'Biryani', 'Momos', 'Thali', 'Pizza with friends', 'Rolls'];
  const shops = [['clothes', 'T-shirts'], ['clothes', 'Jeans'], ['books', 'Textbook'], ['books', 'Paperbacks'], ['gadgets', 'Earphones'], ['gadgets', 'Phone case']];

  const dayMs = 86400000;
  const daysBack = (k) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - k);
  const nowH = today.getHours();
  const total = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - start) / dayMs);

  for (let i = 0; i <= total; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const isToday = i === total;
    const ok = (h) => !isToday || h <= nowH;
    const dom = d.getDate();

    if (r() < 0.45 && ok(9)) spend(d, between(8, 9), between(0, 59), round10(between(120, 220)), 'upi-wallet', 'food', 'coffee', 'Coffee');
    if (r() < 0.62 && ok(14)) spend(d, between(13, 14), between(0, 59), round10(between(60, 320)), r() < 0.5 ? 'cash' : 'upi-wallet', 'food', 'eating-out', pick(eats));
    if (r() < 0.22 && ok(21)) spend(d, between(20, 21), between(0, 59), round10(between(180, 520)), 'upi-wallet', 'food', 'eating-out', pick(eats));
    if (r() < 0.15 && ok(18)) spend(d, between(17, 18), between(0, 59), between(300, 900), 'main-savings', 'food', 'groceries', 'Groceries');
    if (r() < 0.2 && ok(19)) spend(d, between(10, 19), between(0, 59), round10(between(120, 380)), 'upi-wallet', 'transport', 'cabs', 'Cab');
    if (r() < 0.08 && ok(9)) spend(d, 9, between(0, 30), 300, 'upi-wallet', 'transport', 'metro', 'Metro card top-up');
    if (r() < 0.06 && ok(17)) { const s = pick(shops); spend(d, between(15, 17), between(0, 59), round10(between(400, 2400)), 'main-savings', 'shopping', s[0], s[1]); }
    if (r() < 0.07 && ok(21)) spend(d, between(18, 21), between(0, 59), round10(between(200, 480)), 'upi-wallet', 'entertainment', r() < 0.7 ? 'movies' : 'games', r() < 0.7 ? 'Movie ticket' : 'Game purchase');
    if (r() < 0.04 && ok(12)) spend(d, between(10, 12), between(0, 59), round10(between(150, 600)), 'cash', 'health', 'pharmacy', 'Pharmacy');

    if (dom === 1 && ok(10)) add(iso(d, 10, 0), 'income', 8000, 'main-savings', { category: 'stipend', note: 'Monthly stipend' });
    if (dom === 3 && ok(7)) spend(d, 7, 30, 119, 'main-savings', 'subscriptions', 'music', 'Music, monthly');
    if (dom === 5 && ok(16)) add(iso(d, 16, 20), 'income', round10(between(300, 520)), 'freelance-payouts', { category: 'freelance', subcategory: 'client-projects', note: 'Freelance payout' });
    if (dom === 6 && ok(11)) {
      const paid = ledger.filter((t) => t.account === 'freelance-payouts' && t.type === 'income').slice(-1)[0];
      if (paid) add(iso(d, 11, 5), 'transfer', paid.amount, 'freelance-payouts', { to_account: 'usd-account', note: 'Withdraw payout' });
    }
    if (dom === 7 && ok(9)) add(iso(d, 9, 0), 'transfer', 5000, 'main-savings', { to_account: 'index-funds', note: 'Monthly SIP' });
    if (dom === 10 && ok(12)) add(iso(d, 12, 10), 'transfer', 200, 'usd-account', { to_account: 'main-savings', to_amount: Math.round(200 * rateFor(d)), note: 'Convert to rupees' });
    if (dom === 11 && ok(8)) spend(d, 8, 0, 10, 'usd-account', 'subscriptions', 'software', 'Notes app, monthly');
    if (dom === 15 && ok(8)) add(iso(d, 8, 0), 'transfer', 1500, 'main-savings', { to_account: 'upi-wallet', note: 'Top up wallet' });
    if (dom === 16 && ok(8)) add(iso(d, 8, 5), 'transfer', 2000, 'main-savings', { to_account: 'cash', note: 'ATM withdrawal' });
  }

  const person = (k, h, amount, from, to, note) => { if (k <= total) add(iso(daysBack(k), h, 15), 'transfer', amount, from, { to_account: to, note }); };
  person(71, 18, 20000, 'kabir', 'main-savings', 'For the laptop repair');
  person(40, 19, 4000, 'main-savings', 'kabir', 'First repayment');
  person(12, 19, 4000, 'main-savings', 'kabir', 'Second repayment');
  person(14, 21, 5000, 'main-savings', 'aarav', 'Trip advance');
  person(2, 13, 3500, 'main-savings', 'meera', 'Concert tickets');

  ledger.sort((a, b) => (a.ts < b.ts ? -1 : 1));
  return { schema: 1, accounts, categories, budgets, rates, ledger };
}
