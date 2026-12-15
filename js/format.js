// Money and date formatting. Rupees use Indian digit grouping (1,84,250).

const inr0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const symbol = (currency) => (currency === 'USD' ? '$' : '₹');

export function money(amount, currency = 'INR', opts = {}) {
  if (Math.abs(amount) < 0.005) amount = 0;   // never show a minus sign on nothing
  const neg = amount < 0;
  const abs = Math.abs(amount);
  const body = currency === 'USD' ? usd2.format(abs) : (Number.isInteger(Math.round(abs * 100) / 100) || opts.whole ? inr0.format(abs) : inr2.format(abs));
  const sign = opts.sign === 'always' ? (neg ? '−' : '+') : opts.sign === 'never' ? '' : (neg ? '−' : '');
  return sign + symbol(currency) + body;
}

export const rupees = (amount, opts = {}) => money(Math.round(amount), 'INR', { whole: true, ...opts });

export function compactRupees(amount) {
  const a = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  if (a >= 100000) return sign + '₹' + (a / 100000).toFixed(a >= 1000000 ? 1 : 2).replace(/\.?0+$/, '') + 'L';
  if (a >= 1000) return sign + '₹' + (a / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return sign + '₹' + Math.round(a);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parse = (ts) => { const [d, t = '00:00'] = ts.split('T'); const [y, m, dd] = d.split('-').map(Number); const [h, mi] = t.split(':').map(Number); return new Date(y, m - 1, dd, h, mi); };

export const monthLabel = (month) => { const [y, m] = month.split('-').map(Number); return `${MONTHS_LONG[m - 1]} ${y}`; };
export const monthShort = (month) => MONTHS[Number(month.split('-')[1]) - 1];

export function dayLabel(day) {
  const d = parse(day);
  const today = new Date();
  const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - d) / 86400000);
  const base = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (diff === 0) return 'Today, ' + base;
  if (diff === 1) return 'Yesterday, ' + base;
  return base;
}

export const shortDate = (ts) => { const d = parse(ts); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const timeLabel = (ts) => { const d = parse(ts); const h = d.getHours(); return `${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
export const todayLabel = () => { const d = new Date(); return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; };

const parseDay = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
export const weekdayLetter = (day) => 'SMTWTFS'[parseDay(day).getDay()];
export const weekdayShort = (day) => DAYS[parseDay(day).getDay()];
export const dayLong = (day) => { const d = parseDay(day); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const percent = (x) => `${Math.round(x * 100)}%`;
// How often a repeat comes round: "Every month", "Every 3 months".
export const every = (unit, step = 1) => (Number(step) > 1 ? `Every ${step} ${unit}s` : `Every ${unit}`);
export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export function greeting() { const h = new Date().getHours(); return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
