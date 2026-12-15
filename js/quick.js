// Reading a typed line into a transaction, on the device:
//
//   momos 125 splitwise            auto 80 last night 11 cash
//   lent rohan 500 from idfc       got 150 dollars on upwork
//   withdrew 100 usd from upwork to hdfc 8960
//
// There is no language model here and no network. It is look-up and arithmetic: the amount is the
// first number that is not a time or a date; accounts and people are matched by their names; and
// the category comes from the owner's own history (what "momos" was filed under before), falling
// back to the names of categories. What it cannot tell it leaves for the owner, and says so. It
// fills the form; the owner checks and saves.

import * as S from './store.js';

// Words that carry no meaning of their own once the rest has been read.
const FILLER = new Set(['a', 'an', 'the', 'for', 'on', 'of', 'to', 'into', 'from', 'via', 'using', 'with', 'in', 'my', 'i', 'me', 'at', 'by', 'and', 'paid', 'pay', 'spent', 'spend', 'bought', 'buy', 'was', 'is', 'it', 'some', 'around', 'about', 'got', 'had']);
// Words in an account's name that do not single it out.
const GENERIC = new Set(['bank', 'account', 'wallet', 'card', 'stocks', 'stock', 'funds', 'fund', 'money', 'savings', 'saving', 'the']);
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];   // Monday first, as in the store
const pad = (n) => String(n).padStart(2, '0');
const plain = (s) => s.toLowerCase().replace(/[.,;!?()"'’“”]+$/g, '').replace(/^[("'“”]+/g, '');

// ---- what the owner has filed before ---------------------------------------

// For each kind (expense, income): whole notes and single words, each with a count per
// 'category/sub-category'. Rebuilt only when the list of transactions changes.
let indexFor = null, index = null;
function history() {
  const txs = S.transactions();
  if (indexFor === txs) return index;
  const make = () => ({ notes: new Map(), words: new Map() });
  index = { expense: make(), income: make(), uses: new Map() };
  const bump = (map, key, place) => { let m = map.get(key); if (!m) map.set(key, (m = new Map())); m.set(place, (m.get(place) || 0) + 1); };
  for (const t of txs) {
    const kind = t.type === 'income' ? 'income' : t.type === 'expense' ? 'expense' : '';
    if (!kind || !t.category || !t.note) continue;
    const place = t.category + '/' + (t.subcategory || '');
    index.uses.set(place, (index.uses.get(place) || 0) + 1);
    const words = t.note.toLowerCase().replace(/#[\w-]+/g, ' ').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !FILLER.has(w)).map(stem);
    bump(index[kind].notes, words.join(' '), place);
    for (const w of new Set(words)) bump(index[kind].words, w, place);
  }
  indexFor = txs;
  return index;
}
// One form for a word and its plural.
const stem = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const best = (m) => { let top = '', n = 0, all = 0; if (m) m.forEach((v, k) => { all += v; if (v > n) { n = v; top = k; } }); return { top, n, all }; };

// Where a note belongs: [category, subcategory, how it was decided] or null.
function placeFor(words, kind) {
  const live = (place) => { const [c, s] = place.split('/'); const cat = S.category(c); return cat && cat.type === kind && !cat.archived && (!s || (S.subcategory(c, s) && !S.subcategory(c, s).archived)); };
  const h = history()[kind];
  const whole = best(h.notes.get(words.join(' ')));
  if (whole.n && live(whole.top)) return [...whole.top.split('/'), 'history'];
  // Word by word: each word votes for where it was filed most, weighted by how settled that is.
  const votes = new Map();
  for (const w of words) {
    const b = best(h.words.get(w));
    if (b.n >= 2 && b.n / b.all >= 0.6 && live(b.top)) votes.set(b.top, (votes.get(b.top) || 0) + b.n / b.all);
  }
  const voted = best(votes);
  if (voted.n) return [...voted.top.split('/'), 'history'];
  // A word that is the name of a sub-category or a category ("train", "groceries").
  const names = S.categories(kind).filter((c) => !c.archived).flatMap((c) => [[c, null], ...S.subcategories(c.id).filter((x) => !x.archived).map((x) => [c, x])]);
  for (const w of words) {
    const hit = names.find(([c, x]) => (x || c).name.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((n) => n.length >= 3 && stem(n) === w));
    if (hit) return [hit[0].id, hit[1] ? hit[1].id : '', 'name'];
  }
  return null;
}

// ---- a category named outright: "/sweet" --------------------------------------

const squash = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// How many single-letter edits turn one word into the other (stops counting past `max`).
function edits(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// How well a typed word fits a category's name, 0 for not at all. Loosely on purpose: "sweet"
// is Sweets, "groc" is Groceries, "eating" is Eating out, "grocries" is still Groceries.
const wordsOf = (s) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const near = (typed, word) => word.startsWith(typed) || stem(word) === stem(typed) || (typed.length >= 4 && edits(typed, word, 1) <= 1);
// Several typed words against a name of several words: each typed word must fit the name's word
// in the same place ("eat out" is Eating out; "mess food" is Mess food).
const wordsFit = (typed, name) => typed.length > 1 && typed.length <= name.length && typed.every((w, i) => near(w, name[i]));
function fits(query, name) {
  const q = squash(query), typed = wordsOf(query);
  const whole = squash(name), words = wordsOf(name);
  const slack = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  if (whole === q) return 100;
  if (wordsFit(typed, words)) return 90;
  if (stem(whole) === stem(q)) return 95;
  if (words.some((w) => w === q || stem(w) === stem(q))) return 85;
  if (q.length >= 2 && whole.startsWith(q)) return 80 - Math.min(20, whole.length - q.length);
  if (q.length >= 3 && words.some((w) => w.startsWith(q))) return 60;
  if (slack && edits(q, whole, slack) <= slack) return 50;
  if (slack && words.some((w) => w.length >= 4 && edits(q, w, slack) <= slack)) return 45;
  return 0;
}
// The category or sub-category a typed name means, among those of one kind: [category, subcategory] or null.
// Between equal fits, the one the owner uses more.
function named(query, kind) {
  if (!squash(query)) return null;
  const q = query;
  const uses = history().uses;
  let top = null;
  for (const c of S.categories(kind).filter((x) => !x.archived)) {
    for (const x of [null, ...S.subcategories(c.id).filter((y) => !y.archived)]) {
      const score = fits(q, (x || c).name);
      if (!score) continue;
      const used = x ? uses.get(c.id + '/' + x.id) || 0 : [...uses].reduce((n, [k, v]) => n + (k.startsWith(c.id + '/') ? v : 0), 0);
      if (!top || score > top.score || (score === top.score && used > top.used)) top = { score, used, place: [c.id, x ? x.id : ''] };
    }
  }
  return top ? top.place : null;
}

// ---- names of accounts and people -------------------------------------------

// Each account under the phrases that can mean it: its whole name, and any single word of the
// name that no other account shares ("hdfc" for HDFC Bank; not "bank").
function aliases(list) {
  const out = new Map();
  const seen = new Map();
  for (const a of list) for (const w of new Set(a.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean))) seen.set(w, (seen.get(w) || 0) + 1);
  for (const a of list) {
    const words = a.name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    out.set(words.join(' '), a);
    for (const w of words) if (w.length >= 3 && !GENERIC.has(w) && seen.get(w) === 1 && !out.has(w)) out.set(w, a);
  }
  return out;
}

// ---- the reading ------------------------------------------------------------

// Does a typed phrase of several words fit the name of some category, of either kind?
function aName(typed) {
  const q = typed.join('');
  for (const kind of ['expense', 'income']) for (const c of S.categories(kind)) {
    if (c.archived) continue;
    for (const x of [c, ...S.subcategories(c.id).filter((y) => !y.archived)]) if (squash(x.name) === q || wordsFit(typed, wordsOf(x.name))) return true;
  }
  return false;
}

// `base` is the blank draft the sheet opened with. Returns { patch, missing }: patch goes over
// the draft, and missing names what could not be told (shown to the owner).
export function read(text, base, now = new Date()) {
  // The slash that names a category, however it was typed: "/ snack", "40/snack" and "\snack" all mean "/snack".
  text = text.replace(/\\(?=\p{L})/gu, '/').replace(/(\S)\/(?=\p{L})/gu, '$1 /').replace(/\/\s+(?=\p{L})/gu, '/');
  const toks = text.trim().split(/\s+/).filter(Boolean).map((raw) => ({ raw, low: plain(raw), used: false }));
  const low = ' ' + toks.map((t) => t.low).join(' ') + ' ';
  const use = (i, n = 1) => { for (let k = i; k < i + n; k++) if (toks[k]) toks[k].used = true; };
  const find = (...words) => toks.findIndex((t, i) => !t.used && words.every((w, k) => toks[i + k] && toks[i + k].low === w));
  const today = S.today();

  // -- a category named outright: "/sweet". It is not part of the note.
  // A name of several words takes the words that follow, as far as they still fit a category's
  // name ("/eating out", "/meal & coffee"), so none of them is left behind in the note.
  let asked = '';
  const slashAt = toks.findIndex((t) => /^\/[\p{L}][\p{L}\p{N}&_-]*$/u.test(t.low));
  if (slashAt >= 0) {
    asked = toks[slashAt].low.slice(1); toks[slashAt].used = true;
    for (let k = 3; k >= 1; k--) {
      const more = toks.slice(slashAt + 1, slashAt + 1 + k);
      if (more.length < k) continue;
      const typed = [asked, ...more.map((t) => t.low)].flatMap(wordsOf);
      if (typed.length > 1 && aName(typed)) { asked = typed.join(' '); more.forEach((t) => { t.used = true; }); break; }
    }
  }

  // -- when: a day, then a time of day
  let day = '', hour = -1, minute = 0, night = false, morning = false;
  const dayWords = [[['day', 'before', 'yesterday'], -2], [['last', 'night'], -1, 'night'], [['yesterday', 'night'], -1, 'night'], [['yesterday', 'morning'], -1, 'morning'], [['yesterday'], -1],
    [['this', 'morning'], 0, 'morning'], [['tonight'], 0, 'night'], [['today'], 0]];
  for (const [words, back, part] of dayWords) {
    const i = find(...words);
    if (i < 0) continue;
    day = S.addDays(today, back); use(i, words.length);
    if (part === 'night') night = true; if (part === 'morning') morning = true;
    break;
  }
  if (!day) {
    // "12 dec", "dec 12", "on 12th", "on monday"
    const num = (t) => (t && /^\d{1,2}(st|nd|rd|th)?$/.test(t.low) ? parseInt(t.low, 10) : 0);
    const mon = (t) => (t && (t.low.length === 3 || /^(january|february|march|april|june|july|august|september|october|november|december)$/.test(t.low)) ? MONTHS.indexOf(t.low.slice(0, 3)) : -1);
    for (let i = 0; i < toks.length && !day; i++) {
      const a = toks[i], b = toks[i + 1];
      if (a.used || !b || b.used) continue;
      if (a.low === 'on' && b.low.length >= 3 && WEEKDAYS.includes(b.low.slice(0, 3)) && /^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|sday|nesday|urday)?$/.test(b.low)) {
        const gap = (S.weekdayOf(today) - WEEKDAYS.indexOf(b.low.slice(0, 3)) + 7) % 7;
        day = S.addDays(today, -gap); use(i, 2);
      } else if (a.low === 'on' && /^\d{1,2}(st|nd|rd|th)$/.test(b.low) && num(b) >= 1 && num(b) <= 31) {
        // a day of this month, or of last month if this month has not got that far
        const d = pad(num(b)), here = `${today.slice(0, 7)}-${d}`;
        day = here <= today ? here : `${S.shiftMonth(today.slice(0, 7), -1)}-${d}`; use(i, 2);
      } else {
        const d = num(a) && mon(b) >= 0 ? num(a) : mon(a) >= 0 && num(b) ? num(b) : 0;
        const m = num(a) && mon(b) >= 0 ? mon(b) : mon(a);
        if (!d || d > 31 || m < 0) continue;
        const here = `${now.getFullYear()}-${pad(m + 1)}-${pad(d)}`;
        day = here <= today ? here : `${now.getFullYear() - 1}-${pad(m + 1)}-${pad(d)}`; use(i, 2);
        if (toks[i - 1] && toks[i - 1].low === 'on') toks[i - 1].used = true;
      }
    }
  }
  // A clock time: "11pm", "2:30 am", "23:05", "at 11", "around 11". A bare number is a time only
  // when the sentence is about a night or a morning and another number is left to be the amount.
  const isNumber = (t) => /^(?:₹|rs\.?|inr|\$)?\d[\d,]*(?:\.\d+)?(k|l|lakh|lac)?(?:rs|inr|usd|\$|\/-)?$/.test(t.low);
  const numbers = toks.filter((t) => !t.used && isNumber(t)).length;
  for (let i = 0; i < toks.length && hour < 0; i++) {
    const t = toks[i]; if (t.used) continue;
    const next = toks[i + 1], prev = toks[i - 1];
    const led = !!prev && /^(at|around|by|about)$/.test(prev.low);
    let m = /^(\d{1,2})(?::(\d{2}))?(am|pm)$/.exec(t.low), ap = m ? m[3] : '', n = 1;
    if (!m) {
      m = /^(\d{1,2})(?::(\d{2}))?$/.exec(t.low);
      if (m && next && /^(am|pm)$/.test(next.low)) { ap = next.low; n = 2; }
      else if (m && !(m[2] || led || ((night || morning) && Number(m[1]) <= 12 && numbers >= 2))) m = null;
    }
    if (!m) continue;
    let h = Number(m[1]);
    const mi = m[2] ? Number(m[2]) : 0;
    if (h > 23 || mi > 59 || (ap && (h < 1 || h > 12))) continue;
    if (ap) h = (h % 12) + (ap === 'pm' ? 12 : 0);
    else if (h <= 12 && !m[2]) {
      if (night) h = h >= 6 && h <= 11 ? h + 12 : h % 12;                 // "last night 11" is 23:00; "last night 1" is 01:00
      else if (morning) h %= 12;
      else if (!day || day === today) { const cur = now.getHours() + now.getMinutes() / 60; h = (h % 12) + 12 <= cur ? (h % 12) + 12 : h % 12; }   // the latest such hour that has passed today
      else h = h === 12 ? 12 : h <= 7 ? h + 12 : h;                       // another day: 1 to 7 read as afternoon and evening, 8 to 11 as morning
    }
    hour = h; minute = mi; use(i, n);
    if (led) prev.used = true;
  }
  // "last night at 1am" is the small hours of today, not of yesterday.
  if (night && day === S.addDays(today, -1) && hour >= 0 && hour < 6) day = today;
  let ts = '';
  if (day || hour >= 0) ts = `${day || today}T${hour >= 0 ? `${pad(hour)}:${pad(minute)}` : day && day !== today ? '00:00' : base.ts.slice(11, 16)}`;
  if (ts && ts > S.isoLocal(now)) ts = '';   // never in the future: leave the time as it was

  // -- what kind of entry
  const has = (re) => re.test(low);
  const dollars = /\$|\busd\b|\bdollars?\b|\bbucks\b/.test(low);
  let mode = 'expense', dir = '', refund = false;
  if (has(/ (paid|gave|pays|sent) me back | repaid me | returned (it|the money|my money)? /)) { mode = 'people'; dir = 'repaid'; }
  else if (has(/ (lent|lend|loaned) /)) { mode = 'people'; dir = 'lend'; }
  else if (has(/ borrowed /)) { mode = 'people'; dir = 'borrow'; }
  else if (has(/ (paid|pay) back | repaid | (paid|gave) (him|her|them) back /)) { mode = 'people'; dir = 'repay'; }
  else if (has(/ refund(ed|s)? | money back | cashback /)) refund = true;
  else if (has(/ (transfer(red)?|moved|move|withdrew|withdraw|withdrawal|deposited|deposit|topped up|top up|invested|sip) /)) mode = 'transfer';
  else if (has(/ (received|earned|salary|stipend|income|credited|payout|got paid) /) || (has(/ got /) && (dollars || has(/ from /)))) mode = 'income';
  const typeWords = /^(lent|lend|loaned|borrowed|repaid|refund|refunded|refunds|cashback|transfer|transferred|moved|move|withdrew|withdraw|withdrawal|deposited|deposit|invested|sip|topped|top|up|received|earned|credited|got|gave|back|returned|sent)$/;

  // -- accounts and people, by name; the longest phrase first
  const own = aliases(S.realAccounts());
  const folk = aliases(S.people());
  const found = [];   // { account, role: 'from' | 'to' | '' }
  let person = null;
  for (let n = 3; n >= 1; n--) {
    for (let i = 0; i + n <= toks.length; i++) {
      if (toks.slice(i, i + n).some((t) => t.used)) continue;
      const phrase = toks.slice(i, i + n).map((t) => t.low).join(' ');
      const acc = own.get(phrase);
      const who = !acc && mode === 'people' ? folk.get(phrase) : null;
      if (!acc && !who) continue;
      const before = toks[i - 1] ? toks[i - 1].low : '';
      if (acc) found.push({ account: acc, at: i, role: /^(from|via|using)$/.test(before) ? 'from' : /^(to|into|in|on)$/.test(before) ? 'to' : '' });
      else person = person || who;
      use(i, n);
      if (/^(from|via|using|to|into|in|on)$/.test(before)) toks[i - 1].used = true;
    }
  }
  found.sort((a, b) => a.at - b.at);
  // Two of their own accounts and nothing else said ("emergency fund 5000 from main savings") is a transfer.
  const others = toks.filter((t) => !t.used && !FILLER.has(t.low) && !isNumber(t) && !/^(rs|inr|rupees?|usd|dollars?|bucks|₹|\$|k|l|lakh|lac|lakhs)$/.test(t.low)).length;
  if (mode === 'expense' && !refund && found.length >= 2 && (has(/ to | into /) || others === 0)) mode = 'transfer';

  // -- how much: the first number left, with k / lakh and a currency mark; a second one is what arrived
  const amounts = [];
  for (let i = 0; i < toks.length && amounts.length < 2; i++) {
    const t = toks[i]; if (t.used) continue;
    const m = /^(?:₹|rs\.?|inr|\$)?(\d[\d,]*(?:\.\d+)?)(k|l|lakh|lac)?(?:rs|inr|usd|\$|\/-)?$/.exec(t.low);
    if (!m) continue;
    let v = Number(m[1].replace(/,/g, '')); let n = 1;
    const unit = m[2] || (toks[i + 1] && /^(k|l|lakh|lac|lakhs)$/.test(toks[i + 1].low) ? (n = 2, toks[i + 1].low) : '');
    if (unit) v *= unit === 'k' ? 1000 : 100000;
    if (!(v > 0)) continue;
    amounts.push(Math.round(v * 100) / 100); use(i, n);
    if (toks[i + n] && /^(rs|inr|rupees?|usd|dollars?|bucks)$/.test(toks[i + n].low)) use(i + n);
  }
  toks.forEach((t) => { if (!t.used && /^(rs|inr|rupees?|usd|dollars?|bucks|₹|\$)$/.test(t.low)) t.used = true; });

  // A category named outright that is an income category makes the entry income.
  if (asked && mode === 'expense' && !refund && !named(asked, 'expense') && named(asked, 'income')) mode = 'income';

  // -- the words left are the note
  const rest = toks.filter((t) => !t.used && !(mode !== 'expense' || refund ? typeWords.test(t.low) : false));
  while (rest.length && FILLER.has(rest[0].low)) rest.shift();
  while (rest.length && FILLER.has(rest[rest.length - 1].low)) rest.pop();
  const note = rest.map((t) => t.raw.replace(/[,;]+$/, '')).join(' ');
  const noteWords = rest.flatMap((t) => t.low.replace(/^#/, '').split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length >= 3 && !FILLER.has(w) && !/^\d/.test(w)).map(stem);

  // -- put it together, on top of the blank draft
  const patch = { mode, note, refund, dir: dir || base.dir, person: '', to_account: '', arrives: '', rate: '' };
  const missing = [];
  if (amounts.length) patch.expr = String(amounts[0]); else missing.push('amount');
  if (ts) patch.ts = ts;

  const first = found[0] && found[0].account;
  const pickFrom = (found.find((f) => f.role === 'from') || found.find((f) => f.role !== 'to') || {}).account;
  const pickTo = (found.find((f) => f.role === 'to' && f.account !== pickFrom) || found.find((f) => f.account !== pickFrom) || {}).account;
  if (mode === 'expense' || mode === 'income') {
    const kind = mode;
    // Income, with nothing said: the account and category income last went to, as the sheet itself does.
    const lastOf = S.transactions().find((t) => t.type === kind);
    // A category named outright wins over anything worked out from the note.
    const place = asked ? named(asked, kind) : noteWords.length ? placeFor(noteWords, kind) : null;
    if (asked && !place) missing.push(`category (nothing like “/${asked}”)`);
    if (place) { patch.category = place[0]; patch.subcategory = place[1]; }
    else if (asked) { patch.category = ''; patch.subcategory = ''; }
    else if (kind === 'income') { patch.category = lastOf ? lastOf.category : ''; patch.subcategory = lastOf ? lastOf.subcategory : ''; if (noteWords.length) missing.push('category'); }
    else if (noteWords.length) { patch.category = ''; patch.subcategory = ''; missing.push('category'); }
    if (first) patch.account = first.id;
    else if (kind === 'income' && lastOf) patch.account = lastOf.account;
  } else if (mode === 'transfer') {
    patch.category = ''; patch.subcategory = '';
    // One account named: it is where the money went ("sip 5000 index funds", "to upi wallet"),
    // unless the sentence says it came from there ("withdrew 500 from upi wallet").
    let src = pickFrom, dst = pickTo;
    if (found.length === 1 && found[0].role !== 'from' && !has(/ (withdrew|withdraw|withdrawal) /)) { src = null; dst = found[0].account; }
    if (src) patch.account = src.id;
    if (dst && dst.id !== (src ? src.id : base.account)) patch.to_account = dst.id; else missing.push('where it went');
    const a = src || S.account(base.account), b = dst;
    if (a && b && a.currency !== b.currency && amounts.length > 1) patch.arrives = String(amounts[1]);
  } else {
    patch.category = ''; patch.subcategory = '';
    const kind = dir === 'lend' || dir === 'repaid' ? 'receivable' : 'payable';
    if (person && person.kind === kind) patch.person = person.id; else missing.push('who');
    if (first) patch.account = first.id;
  }
  // A dollar amount with no account named: the dollar account they use most recently, if there is one.
  if (dollars && !first && mode !== 'transfer') {
    const usd = S.realAccounts().filter((a) => a.currency === 'USD');
    const lastUsd = S.transactions().find((t) => t.currency === 'USD' && usd.some((a) => a.id === t.account));
    if (usd.length) patch.account = (lastUsd ? S.account(lastUsd.account) : usd[0]).id;
  }
  return { patch, missing };
}
