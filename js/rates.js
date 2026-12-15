// Keeps the rupees-per-dollar rate current, so the owner never has to type it.
//
// Once the owner holds a dollar account, the app asks a public rate service a few times a day and
// records one rate per day in the `rates` table. Days the app was not opened are filled in from
// the same answer, so the net worth line is valued at each day's own rate. The request carries
// nothing about the owner: it only names the two currencies and a start date.
//
// This is a reference (mid-market) rate. A bank or a payout service gives less; what a transfer
// really fetched is recorded on that transfer, not here.

import * as S from './store.js';

const round = (v) => Math.round(Number(v) * 10000) / 10000;
const SOURCES = [
  { name: 'Frankfurter (European Central Bank)',
    url: (from) => `https://api.frankfurter.dev/v2/rates?base=USD&quotes=INR&from=${from}`,
    read: (j) => (Array.isArray(j) ? j.filter((r) => r && r.quote === 'INR').map((r) => [String(r.date), round(r.rate)]) : []) },
  { name: 'ExchangeRate-API',
    url: () => 'https://open.er-api.com/v6/latest/USD',
    read: (j) => (j && j.result === 'success' && j.rates && j.rates.INR ? [[new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10), round(j.rates.INR)]] : []) },
];
const GAP = 6 * 3600e3;        // look again after six hours: the day's rate is published in the evening, India time
const RETRY = 10 * 60e3;       // after a failure (no connection), wait ten minutes before trying again
const MAX_FILL = 60;           // days of gap filled in at once

let busy = false, lastTry = 0, said = '';
export const status = () => said;

// Fetch what is missing. `force` skips the waiting times (the "Check now" button). Resolves to
// how many days were added or changed, or -1 if no source could be reached.
export async function refresh(force) {
  if (busy || S.mode() !== 'real' || !S.accounts().some((a) => a.currency === 'USD')) return 0;
  const now = Date.now();
  if (!force && (now - (Number(S.pref('rateChecked')) || 0) < GAP || now - lastTry < RETRY)) return 0;
  busy = true; lastTry = now;
  try {
    const today = S.today(), last = S.lastRate();
    const earliest = S.addDays(today, -MAX_FILL);
    const from = last && last.date > earliest ? last.date : earliest;
    for (const src of SOURCES) {
      try {
        const res = await fetch(src.url(from), { cache: 'no-store' });
        if (!res.ok) continue;
        const rows = src.read(await res.json()).filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && v > 1 && v < 1000);
        if (!rows.length) continue;
        const n = S.addRates(rows);
        S.setPref('rateChecked', now);
        said = '';
        return n;
      } catch (e) { /* this source is unreachable or answered oddly: try the next */ }
    }
    said = 'The rate service could not be reached. The last rate is kept, and Blip will try again.';
    return -1;
  } finally { busy = false; }
}
