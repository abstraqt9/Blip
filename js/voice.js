// Blip's voice: one line on Home about how things stand, and a short remark when something
// is saved. Every line is built from the ledger, so it is true as well as short.
// The owner can switch the voice to plain in Preferences; then the lines are facts only.

import * as S from './store.js';
import * as F from './format.js';
import * as I from './insights.js';

const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
// The same choice all day, a different one tomorrow.
const pick = (list, salt = '') => list[hash(S.today() + salt) % list.length];
export const playful = () => S.pref('voice') !== 'plain';

// One line for the top of Home, and the mood it is said in: calm, glad, watch or sleepy.
export function mood() {
  const fun = playful();
  const say = (tone, lively, plain) => ({ tone, line: fun ? (Array.isArray(lively) ? pick(lively, tone) : lively) : plain });
  const today = S.today(), month = S.currentMonth();
  const txs = S.transactions();
  if (!txs.length) return say('calm', 'Clean slate. Tell me the first thing you buy.', 'No transactions yet.');

  const hour = new Date().getHours(), dom = Number(today.slice(8)), daysIn = S.daysInMonth(month);
  const stats = S.monthStats(month), budget = S.budgetFor('*');
  const day = S.dayStats(today);
  const last30 = S.spendBetween(S.addDays(today, -30), S.addDays(today, -1)).total / 30;
  const left = budget - stats.budgeted, over = stats.budgeted - budget * (dom / daysIn), daysLeft = daysIn - dom + 1;   // the budget counts only what is inside it
  const flagged = S.flagged().length;
  const earnedToday = txs.some((t) => t.type === 'income' && S.dayKey(t.ts) === today);
  let streak = 0;
  while (streak < 30 && S.dayStats(S.addDays(today, -streak)).count === 0) streak++;

  if (flagged) return say('watch', [`I guessed on ${flagged === 1 ? 'one entry' : flagged + ' entries'}. Check my work?`, `${flagged === 1 ? 'One entry needs' : flagged + ' entries need'} your eyes. I had to assume things.`], `${flagged} ${flagged === 1 ? 'entry' : 'entries'} to check.`);
  if (budget > 0 && left < 0) return say('watch', [`Over budget by ${F.rupees(-left)}. No lecture, just the number.`, `${F.rupees(-left)} past the budget. We go again next month.`], `Over budget by ${F.rupees(-left)}.`);
  if (day.spent > 500 && last30 > 0 && day.spent > 1.8 * last30) return say('watch', [`${F.rupees(day.spent)} today. That is ${(day.spent / last30).toFixed(1)} normal days in one.`, `Big day: ${F.rupees(day.spent)}. Your usual is about ${F.rupees(last30)}.`], `${F.rupees(day.spent)} spent today; usual is ${F.rupees(last30)}.`);
  if (hour < 5) return say('sleepy', ['Up late. So am I.', 'Little that is bought after midnight is a need. I am counting anyway.', 'It is late. The ledger will still be here in the morning.'], day.count ? `${F.rupees(day.spent)} spent today.` : 'Nothing spent today.');
  if (earnedToday) return say('glad', ['Money came in today. A pot might like some of it.', 'Payday energy. Decide where it goes before it decides for you.'], 'Income recorded today.');
  if (budget > 0 && over > 0.08 * budget) return say('watch', [`${F.rupees(over)} ahead of pace. ${F.rupees(Math.max(0, left) / daysLeft)} a day gets you home.`, `Running hot by ${F.rupees(over)}. ${F.count(daysLeft, 'day')} to cool it down.`], `${F.rupees(over)} over an even pace.`);
  if (day.count === 0 && hour >= 15) return streak >= 2
    ? say('glad', [`${streak} days without spending. Who are you?`, `Day ${streak} of nothing spent. I checked twice.`], `${streak} days with nothing spent.`)
    : say('glad', ['Nothing spent today. I am suspicious, but pleased.', 'A quiet wallet today. Long may it last.'], 'Nothing spent today.');
  if (budget > 0 && dom >= 10 && -over > 0.1 * budget) return say('glad', [`${F.rupees(-over)} under pace. Quietly impressive.`, `You are ${F.rupees(-over)} inside the budget's pace. Carry on.`], `${F.rupees(-over)} under an even pace.`);
  const wk = S.weekdayAverages(), top = wk.indexOf(Math.max(...wk));
  if (wk[top] > 0 && S.weekdayOf(today) === top) return say('calm', `${F.WEEKDAYS[top]} is your priciest day on record. Just saying.`, `${F.WEEKDAYS[top]}s cost you most on average.`);
  return say('calm', ['All quiet. I will ping if something moves.', 'Steady. Nothing to report, which is a report.', 'Nothing unusual. I am watching the numbers so you need not.'], day.count ? `${F.rupees(day.spent)} spent today.` : 'Nothing spent yet today.');
}

// A short remark after an expense is saved, or '' when there is nothing worth saying.
// `row` is the saved ledger row; it is already part of the totals.
export function afterSave(row) {
  if (!playful() || row.type !== 'expense') return '';
  const month = S.monthKey(row.ts), dayKey = S.dayKey(row.ts);
  if (month !== S.currentMonth()) return '';
  const value = S.toInr(row.amount, row.currency, dayKey);
  const stats = S.monthStats(month);
  const cat = S.category(row.category), sub = row.subcategory && S.subcategory(row.category, row.subcategory);
  const name = (sub || cat || { name: 'that' }).name.toLowerCase();
  const crossed = I.monthLimits(month).find((l) => S.inScope(row, l.goal) && l.spent >= l.limit && l.spent - value < l.limit);
  if (crossed) return `That takes ${crossed.label.toLowerCase()} past its limit for the month.`;
  const whole = S.budgetFor('*');
  if (whole > 0 && S.inBudget(row) && stats.budgeted >= whole && stats.budgeted - value < whole) return 'And that is the month\'s budget gone.';
  const same = S.transactions().filter((t) => t.type === 'expense' && S.monthKey(t.ts) === month && t.category === row.category && t.subcategory === row.subcategory).length;
  if (same === 1) return `First ${name} of the month.`;
  if (same >= 5 && same % 5 === 0) return `${name.charAt(0).toUpperCase() + name.slice(1)} number ${same} this month.`;
  if (dayKey === S.today() && S.dayStats(dayKey).count === 1) return 'First spend of the day.';
  const late = Number(row.ts.slice(11, 13));
  if (row.ts.slice(11, 16) !== '00:00' && late < 5 && S.classOf(row) === 'want') return 'A want, after midnight. Noted.';
  return '';
}
