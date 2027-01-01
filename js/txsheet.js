// The add / edit transaction sheet: keypad, type switch, pickers.

import { html, useState, useEffect, useLayoutEffect, useRef } from '../vendor/htm-preact.js';
import * as S from './store.js';
import * as F from './format.js';
import { Icon, Glyph, Seg, Sheet, ConfirmButton, SubIcon, ico, hasIcon, DEFAULT_PIC } from './components.js';
import { toast, markFresh, buzz } from './motion.js';
import { afterSave } from './voice.js';
import * as Quick from './quick.js';

const DIRS = [['lend', 'I lent'], ['repaid', 'They repaid'], ['borrow', 'I borrowed'], ['repay', 'I repaid']];
const CLASS_NAME = { need: 'Need', want: 'Want' };
// How often an entry can repeat: '' is never, otherwise unit:step.
const REPEATS = ['', 'week:1', 'month:1', 'month:3', 'year:1'];
const repeatName = (v) => (v ? F.every(...v.split(':')) : 'Never');
const personKind = (dir) => (dir === 'lend' || dir === 'repaid' ? 'receivable' : 'payable');

function evaluate(expr) {
  const parts = expr.replace(/[+-]$/, '').match(/[+-]?[^+-]+/g) || ['0'];
  return Math.max(0, Math.round(parts.reduce((a, p) => a + (parseFloat(p) || 0), 0) * 100) / 100);
}

// A blank draft, pre-filled with whatever was used last for that kind of entry.
export function newDraft(patch = {}) {
  const txs = S.transactions();
  const lastExpense = txs.find((t) => t.type === 'expense');
  const first = S.realAccounts()[0];
  return {
    id: '', mode: 'expense', expr: '0', ts: S.isoLocal(new Date()), note: '',
    account: lastExpense ? lastExpense.account : first ? first.id : '', to_account: '',
    category: lastExpense ? lastExpense.category : '', subcategory: lastExpense ? lastExpense.subcategory : '',
    dir: 'lend', person: '', arrives: '', refund: false, cost: false, place: '', flag: '', cls: '', bundle: '', budget: '', sub: '', repeat: '', rate: '', ...patch,
  };
}

export function draftFrom(t) {
  const base = { id: t.id, expr: String(t.amount), ts: t.ts, note: t.note || '', to_account: '', category: '', subcategory: '', dir: 'lend', person: '', arrives: '', refund: false, cost: false, place: t.place || '', flag: t.flag || '', cls: t.class || '', bundle: t.bundle || '', budget: t.budget || '', sub: t.sub || '' };
  if (t.type === 'expense' || t.type === 'income') return { ...base, mode: t.type, account: t.account, category: t.category, subcategory: t.subcategory };
  if (t.type === 'refund') return { ...base, mode: 'expense', refund: true, account: t.account, category: t.category, subcategory: t.subcategory };
  if (t.type === 'cost') return { ...base, mode: 'income', cost: true, account: t.account, category: t.category, subcategory: t.subcategory };
  const from = S.account(t.account), to = S.account(t.to_account);
  const arrives = t.to_amount === '' ? '' : String(t.to_amount);
  if (S.isPerson(to)) return { ...base, mode: 'people', dir: to.kind === 'receivable' ? 'lend' : 'repay', person: to.id, account: from.id, arrives };
  if (S.isPerson(from)) return { ...base, mode: 'people', dir: from.kind === 'receivable' ? 'repaid' : 'borrow', person: from.id, account: to.id, arrives };
  return { ...base, mode: 'transfer', account: t.account, to_account: t.to_account, arrives };
}

// The two ends of the money movement for the draft, as account ids.
function ends(d) {
  if (d.mode === 'transfer') return [d.account, d.to_account];
  if (d.mode === 'people') return d.dir === 'lend' || d.dir === 'repay' ? [d.account, d.person] : [d.person, d.account];
  return [d.account, ''];
}

export function TxSheet({ initial, onClose }) {
  const [d, setD] = useState(initial);
  const [picking, setPicking] = useState(null);
  const [error, setError] = useState('');
  const [more, setMore] = useState(!!(initial.id && (initial.place || initial.refund || initial.cost || initial.cls || initial.bundle || initial.budget || (initial.sub && initial.sub !== '-'))));
  const padRef = useRef(null);
  // The line at the top of a new entry: type what happened and the form fills itself (quick.js).
  // A field the owner then changes by hand is theirs: later typing no longer overrides it.
  const [quick, setQuick] = useState('');
  const quickRef = useRef(null), mine = useRef(new Set());
  const set = (patch) => { setError(''); if (quick.trim()) Object.keys(patch).forEach((k) => mine.current.add(k)); setD((x) => ({ ...x, ...patch })); };
  const typeIt = (text) => {
    setQuick(text); setError('');
    if (!text.trim()) { mine.current.clear(); setD(initial); return; }
    const read = Quick.read(text, initial);
    setD((x) => { const next = { ...initial, ...read.patch }; mine.current.forEach((k) => { next[k] = x[k]; }); return next; });
  };
  // With a keyboard and a mouse the typing line is the natural place to start; on a phone focusing
  // it would raise the keyboard over the keypad, so there the amount stays first. Done as the
  // sheet is put on the page, not a frame later: keys typed straight after N must land in it.
  useLayoutEffect(() => {
    const typing = !initial.id && quickRef.current && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (typing) quickRef.current.focus(); else if (padRef.current) padRef.current.focus();
  }, []);

  const [fromId, toId] = ends(d);
  const from = S.account(fromId), to = S.account(toId);
  const cur = (d.mode === 'income' ? S.account(d.account) : from || S.account(d.account) || { currency: 'INR' }).currency;
  const amount = evaluate(d.expr);
  const cross = from && to && from.currency !== to.currency;
  const rate = S.rateOn(S.dayKey(d.ts));
  // Between currencies there are two ways to say what happened: the amount that arrived, or the rate
  // it went at. Either can be typed and the other follows. What is saved is the amount that arrived.
  const typedRate = Number(d.rate) > 0 ? Number(d.rate) : 0;
  const cents = (x) => Math.round(x * 100) / 100;
  const across = (r) => (from.currency === 'USD' ? amount * r : amount / r);
  // Pre-filled from the day's rate it is a round guess (whole rupees); from a typed rate it is exact.
  const arrival = d.arrives !== '' ? Number(d.arrives) : !cross ? 0 : typedRate ? cents(across(typedRate)) : !rate ? 0 : to.currency === 'INR' ? Math.round(across(rate)) : cents(across(rate));
  // Rupees and dollars in this transfer, whichever way it goes, and the rate they imply.
  const usd = cross ? (from.currency === 'USD' ? amount : arrival) : 0, inr = cross ? (from.currency === 'USD' ? arrival : amount) : 0;
  const implied = usd > 0 && inr > 0 ? Math.round((inr / usd) * 10000) / 10000 : 0;
  // Against the day's reference rate: what the conversion cost (a bank or payout service gives less).
  const fair = usd * rate, lost = from && from.currency === 'USD' ? fair - inr : inr - fair;

  const back = d.mode === 'expense' && d.refund;
  // A business cost is entered under Income, as its mirror: money out that lowers what was earned.
  const cost = d.mode === 'income' && d.cost;
  const sign = back ? '+' : d.mode === 'expense' || cost ? '−' : d.mode === 'income' ? '+' : '';

  const press = (k) => {
    let e = d.expr;
    const last = e.slice(-1), lastNum = e.split(/[+-]/).pop();
    if (k === 'del') e = e.slice(0, -1) || '0';
    else if (k === '=') e = String(evaluate(e));
    else if (k === '+' || k === '-') e = last === '+' || last === '-' ? e.slice(0, -1) + k : e + k;
    else if (k === '.') { if (!lastNum.includes('.')) e += lastNum === '' ? '0.' : '.'; }
    else if (e.length < 14 && !/\.\d\d$/.test(lastNum)) e = e === '0' ? (k === '00' ? '0' : k) : e + k;
    buzz();
    set({ expr: e, arrives: '' });
  };
  const onKey = (ev) => {
    const k = ev.key;
    if (/^[0-9]$/.test(k) || k === '.' || k === '+' || k === '-') { press(k); ev.preventDefault(); }
    else if (k === 'Backspace') { press('del'); ev.preventDefault(); }
    else if (k === 'Enter') { save(); ev.preventDefault(); }
  };

  // A new expense, income or same-currency transfer can be set to come round again.
  const canRepeat = !d.id && !back && !cost && (d.mode === 'expense' || d.mode === 'income' || (d.mode === 'transfer' && !cross));
  // The subscription this payment is for. A new entry whose note plainly names one is linked to it
  // unless the owner says otherwise; everything else is linked by hand here, or by Claude.
  const linkable = d.mode === 'expense' || cost;
  const subGuess = !d.id && linkable && !d.sub ? S.guessSub(d.note) : '';
  const subId = d.sub === '-' ? '' : d.sub || subGuess;
  const subText = subId ? (S.sub(subId) || { name: 'Removed subscription' }).name + (d.sub ? '' : ' · from the note') : 'None';
  const partOf = d.id ? S.repeatOf({ id: d.id }) : null;
  // An account whose balance was set by hand after this entry's date no longer depends on it.
  // Adding, changing or deleting the entry is still right; it just will not move that balance.
  const touched = [...new Set(d.mode === 'expense' || d.mode === 'income' ? [d.account] : ends(d))].map((id) => S.account(id)).filter(Boolean);
  const held = touched.map((a) => ({ a, set: S.setAfter(a.id, d.ts) })).filter((x) => x.set);
  const free = touched.filter((a) => !held.some((x) => x.a.id === a.id));
  const heldNote = held.length === 0 ? '' : `${held.map((x) => `${x.a.name} had its balance set later (${F.shortDate(x.set.ts)})`).join(', and ')}: this entry no longer changes ${held.length > 1 ? 'them' : 'it'}.${free.length ? ` ${free.map((a) => a.name).join(' and ')} still changes.` : ''}${d.mode === 'expense' || d.mode === 'income' ? ' The day’s totals still do.' : ''}`;
  // Whether the monthly budget counts this expense: its category decides unless this entry says otherwise.
  const usual = S.budgetRule({ type: 'expense', ts: d.ts, category: d.category, subcategory: d.subcategory, bundle: d.bundle, budget: '' });
  const catCounts = usual.counts;
  const counted = d.budget === 'in' ? true : d.budget === 'out' ? false : catCounts;
  const save = () => {
    if (!(amount > 0)) return setError('Enter an amount above zero.');
    const tags = (d.note.match(/#[\w-]+/g) || []).map((t) => t.slice(1).toLowerCase()).join(',');
    // The entry being saved is the repeat's first: it takes the id the repeat would give that day, so it is not added again.
    const repeats = canRepeat && d.repeat ? { id: S.newId(), every: d.repeat.split(':')[0], step: Number(d.repeat.split(':')[1]), start: S.dayKey(d.ts) } : null;
    const common = { id: repeats ? S.repeatRowId(repeats.id, repeats.start) : d.id, ts: d.ts, amount, note: d.note.trim(), tags, place: d.mode === 'expense' ? d.place : '', class: d.mode === 'expense' ? d.cls : '', bundle: d.mode === 'expense' ? d.bundle : '', budget: d.mode === 'expense' ? d.budget : '', sub: linkable ? (d.sub === '-' ? '-' : subId) : '' };
    let row;
    if (d.mode === 'expense' || d.mode === 'income') {
      if (!d.account) return setError('Choose an account.');
      if (!d.category) return setError('Choose a category.');
      row = S.saveTransaction({ ...common, type: back ? 'refund' : cost ? 'cost' : d.mode, currency: S.account(d.account).currency, account: d.account, category: d.category, subcategory: d.subcategory });
    } else {
      if (!from || !to) return setError(d.mode === 'people' ? 'Choose a person and an account.' : 'Choose both accounts.');
      if (from.id === to.id) return setError('Pick two different accounts.');
      if (cross && !(arrival > 0)) return setError('Enter the amount that arrives.');
      row = S.saveTransaction({ ...common, type: 'transfer', currency: from.currency, account: from.id, to_account: to.id, to_amount: cross ? arrival : '' });
    }
    let said = d.id ? '' : afterSave(row);
    if (repeats) {
      const rule = S.saveRepeat(null, { type: row.type, amount, account: row.account, to_account: row.to_account, category: row.category, subcategory: row.subcategory, note: row.note, tags, every: repeats.every, step: repeats.step, start: repeats.start }, repeats.id);
      const next = S.nextRepeat(rule, S.addDays(S.today(), 1));
      said = `${F.every(rule.every, rule.step)} from now on.${next ? ` Next on ${F.dayLong(next)}.` : ''}`;
    }
    markFresh(row.id);
    buzz();
    toast(`${d.id ? 'Updated' : 'Saved'} · ${sign}${F.money(amount, cur)}`, said);
    onClose();
  };

  const switchMode = (mode) => {
    const patch = { mode };
    if (mode === 'income' || mode === 'expense') {
      const lastOfType = S.transactions().find((t) => t.type === mode);
      const ok = S.category(d.category) && S.category(d.category).type === mode;
      if (!ok) { patch.category = lastOfType ? lastOfType.category : ''; patch.subcategory = lastOfType ? lastOfType.subcategory : ''; }
      if (mode === 'income' && lastOfType && !d.id) patch.account = lastOfType.account;
    }
    set(patch);
  };

  if (picking && picking.kind === 'sub') {
    const choose = (sub) => { set({ sub }); setPicking(null); };
    return html`<${Sheet} title="Subscription" onClose=${() => setPicking(null)}>
      <div class="picker">
        <button type="button" class="row" onClick=${() => choose(subGuess ? '-' : '')}><span class="tile">–</span><span class="grow"><span class="title">Not a subscription</span><span class="meta">Ordinary spending</span></span>${!subId && html`<${Icon} name="check" size=${18} stroke=${2.25} />`}</button>
        ${S.subs().sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1)).map((x) => html`<button type="button" class="row" onClick=${() => choose(x.id)}><span class="tile emoji" aria-hidden="true"><${SubIcon} icon=${x.icon} /></span><span class="grow"><span class="title">${x.name}</span></span>${subId === x.id && html`<${Icon} name="check" size=${18} stroke=${2.25} />`}</button>`)}
      </div>
    <//>`;
  }
  // Which bundle this entry sits in: by its date unless the owner says otherwise.
  const byDate = S.bundleOf({ type: 'expense', ts: d.ts, bundle: '' });
  const bundleText = d.bundle === '-' ? 'None · kept out' : d.bundle ? ((S.bundle(d.bundle) || { name: 'Removed bundle' }).name + ' · put in by hand') : byDate ? byDate.name + ' · from the date' : 'None';
  if (picking && picking.kind === 'bundle') {
    const choose = (bundle) => { set({ bundle }); setPicking(null); };
    return html`<${Sheet} title="Bundle" onClose=${() => setPicking(null)}>
      <div class="picker">
        <button type="button" class="row" onClick=${() => choose('')}><span class="tile">↻</span><span class="grow"><span class="title">Decide by date</span><span class="meta">${byDate ? `Its date falls in ${byDate.name}` : 'Its date falls in no bundle'}</span></span>${d.bundle === '' && html`<${Icon} name="check" size=${18} stroke=${2.25} />`}</button>
        <button type="button" class="row" onClick=${() => choose('-')}><span class="tile">–</span><span class="grow"><span class="title">No bundle</span><span class="meta">Ordinary spending, whatever the date</span></span>${d.bundle === '-' && html`<${Icon} name="check" size=${18} stroke=${2.25} />`}</button>
        ${S.bundles().map((b) => html`<button type="button" class="row" onClick=${() => choose(b.id)}><span class="tile emoji" aria-hidden="true">${ico(b.icon, ico(DEFAULT_PIC.bundle))}</span><span class="grow"><span class="title">${b.name}</span><span class="meta">${F.shortDate(b.from)} to ${F.shortDate(b.to)}</span></span>${d.bundle === b.id && html`<${Icon} name="check" size=${18} stroke=${2.25} />`}</button>`)}
      </div>
    <//>`;
  }
  if (picking && picking.kind === 'when') {
    return html`<${Sheet} title="When" onClose=${() => setPicking(null)}>
      <${WhenPicker} value=${d.ts} onDone=${(ts) => { set({ ts }); setPicking(null); }} />
    <//>`;
  }
  if (picking) {
    return html`<${Sheet} title=${picking.title} onClose=${() => setPicking(null)}>
      <${Picker} kind=${picking.kind} type=${d.mode} personKind=${personKind(d.dir)} exclude=${picking.exclude} fieldKey=${picking.key}
        onPick=${(patch) => { set(patch(d)); setPicking(null); }} />
    <//>`;
  }

  const catName = () => {
    const c = S.category(d.category); if (!c) return 'Choose';
    const s = d.subcategory && S.subcategory(d.category, d.subcategory);
    return s ? `${c.name} › ${s.name}` : c.name;
  };
  const accName = (id) => { const a = S.account(id); return a ? `${a.name} · ${a.currency}` : 'Choose'; };
  // The typed line, as the form now reads it: one glance tells whether it was understood. On a
  // phone the keyboard hides the fields, so this line is the whole feedback.
  const lacking = [!(amount > 0) && 'an amount', (d.mode === 'expense' || d.mode === 'income') && !d.category && 'a category (add /name, like /food)',
    d.mode === 'transfer' && !d.to_account && 'the account it went to', d.mode === 'people' && !d.person && 'the person'].filter(Boolean);
  const nameOf = (id) => (S.account(id) || { name: '?' }).name;
  const kindName = back ? 'Refund' : cost ? 'Business cost' : d.mode === 'people' ? DIRS.find((x) => x[0] === d.dir)[1] : d.mode[0].toUpperCase() + d.mode.slice(1);
  const readLine = [kindName, amount > 0 && `${sign}${F.money(amount, cur)}`,
    (d.mode === 'expense' || d.mode === 'income') && d.category && catName(),
    d.mode === 'transfer' ? `${nameOf(d.account)} → ${nameOf(d.to_account)}${cross ? ` (${F.money(arrival, to.currency)} arrives)` : ''}`
      : d.mode === 'people' ? `${nameOf(d.person)} · ${nameOf(d.account)}` : nameOf(d.account),
    whenLabel(d.ts)].filter(Boolean).join(' · ');
  const field = (label, value, open, id) => html`<button type="button" id=${id} class="field" onClick=${open}><span class="meta">${label}</span><span class="strong">${value}</span></button>`;
  const summary = [whenLabel(d.ts), d.mode === 'expense' && !counted && 'Outside budget', canRepeat && d.repeat && repeatName(d.repeat), d.mode === 'expense' && d.place, d.mode === 'expense' && d.refund && 'Refund', cost && 'Business cost', d.mode === 'expense' && d.cls && CLASS_NAME[d.cls], d.mode === 'expense' && d.bundle && d.bundle !== '-' && (S.bundle(d.bundle) || {}).name, linkable && subId && (S.sub(subId) || {}).name].filter(Boolean).join(' · ');
  const hasOp = /[+-]/.test(d.expr.slice(1));
  const keys = ['1', '2', '3', 'del', '4', '5', '6', '+', '7', '8', '9', '-', '.', '0', '00', '='];
  const keyLabel = { del: 'Delete last digit', '+': 'Plus', '-': 'Minus', '=': 'Equals', '.': 'Decimal point' };

  return html`<${Sheet} title=${d.id ? 'Edit transaction' : 'New transaction'} onClose=${onClose}
    action=${html`<button type="button" class="btn primary" onClick=${save}>Save</button>`}>
    ${!d.id && html`<div class="quick">
      <label class="sr" for="tx-quick">Type what happened</label>
      <input id="tx-quick" ref=${quickRef} type="text" autocomplete="off" autocapitalize="off" spellcheck=${false} enterkeyhint="done" placeholder="Type it: momos 125 cash last night" value=${quick}
        onInput=${(e) => typeIt(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} />
      ${quick.trim() && html`<p class=${'meta quickread' + (lacking.length ? ' needs' : '')} id="tx-quickread" aria-live="polite">${readLine}${lacking.length > 0 && html`<b> · still needs ${lacking.join(' and ')}</b>`}</p>`}
    </div>`}
    <${Seg} options=${[['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer'], ['people', 'People']]} value=${d.mode} onPick=${switchMode} />
    ${d.id && d.flag && html`<div class="flagbox" role="note">
      <span><b>Logged from chat, worth a check:</b> ${d.flag}</span>
      <button type="button" class="btn" onClick=${() => { S.confirmFlag(d.id); toast('Marked as checked'); onClose(); }}>Looks right</button>
    </div>`}

    <div class="amountpad" tabindex="0" ref=${padRef} onKeyDown=${onKey} aria-label="Amount. Type digits or use the keypad.">
      <span class="meta expr">${hasOp ? d.expr.replace(/-/g, ' − ').replace(/\+/g, ' + ') : ' '}</span>
      <span key=${d.expr} class=${'bignum pop' + ((d.mode === 'income' && !cost) || back ? ' pos' : '')}>${sign}${F.money(amount, cur)}</span>
      <span class="meta">${cross ? '' : cur === 'USD' ? `≈ ${F.rupees(amount * rate)} at ${rate}` : ' '}</span>
    </div>

    ${d.mode === 'people' && html`<${Seg} small options=${DIRS} value=${d.dir} onPick=${(dir) => set({ dir, person: personKind(dir) === personKind(d.dir) ? d.person : '' })} />`}

    <div class="card fields">
      ${(d.mode === 'expense' || d.mode === 'income') && field('Category', catName(), () => setPicking({ kind: 'category', title: 'Category' }))}
      ${d.mode === 'expense' && field(back ? 'Back into' : 'Account', accName(d.account), () => setPicking({ kind: 'account', title: back ? 'Refunded into' : 'Paid from', key: 'account' }))}
      ${d.mode === 'income' && field(cost ? 'Paid from' : 'Into', accName(d.account), () => setPicking({ kind: 'account', title: cost ? 'Paid from' : 'Received into', key: 'account' }))}
      ${d.mode === 'transfer' && field('From', accName(d.account), () => setPicking({ kind: 'account', title: 'From account', key: 'account' }))}
      ${d.mode === 'transfer' && field('To', accName(d.to_account), () => setPicking({ kind: 'account', title: 'To account', key: 'to_account', exclude: d.account }))}
      ${d.mode === 'people' && field('Person', S.account(d.person) ? S.account(d.person).name : 'Choose', () => setPicking({ kind: 'person', title: personKind(d.dir) === 'receivable' ? 'Who owes you' : 'Who you owe' }))}
      ${d.mode === 'people' && field(d.dir === 'lend' || d.dir === 'repay' ? 'From' : 'Into', accName(d.account), () => setPicking({ kind: 'account', title: 'Your account', key: 'account' }))}
      ${cross && html`<label class="field" for="tx-arrives"><span class="meta">Arrives as ${F.symbol(to.currency)}</span>
        <input id="tx-arrives" type="number" inputmode="decimal" step="any" value=${arrival} onInput=${(e) => set({ arrives: e.target.value, rate: '' })} /></label>
      <label class="field" for="tx-rate"><span class="meta">Rate · ₹ per $</span>
        <input id="tx-rate" type="number" inputmode="decimal" step="any" min="0" value=${d.rate !== '' ? d.rate : implied || ''} placeholder=${rate ? String(rate) : ''} onInput=${(e) => set({ rate: e.target.value, arrives: '' })} /></label>
      ${rate > 0 && usd > 0 && inr > 0 && Math.abs(lost) >= 1 && html`<p class="meta ratenote" id="tx-ratenote">The reference rate that day was ₹${rate}, which would be ${F.rupees(fair)}. ${lost > 0 ? `This transfer ${from.currency === 'USD' ? 'brought' : 'cost'} ${F.rupees(lost)} ${from.currency === 'USD' ? 'less' : 'more'} (${F.percent(lost / fair)}): the cost of converting.` : `This transfer did ${F.rupees(-lost)} better than that.`}</p>`}`}
      <label class="field" for="tx-note"><span class="meta">Note</span>
        <input id="tx-note" type="text" placeholder="Add a note or #tag" value=${d.note} onInput=${(e) => set({ note: e.target.value })} /></label>
      <button type="button" class="field morebtn" aria-expanded=${more} onClick=${() => setMore(!more)}>
        <span class="meta">More details</span><span class="moresum">${more ? '' : summary}<${Icon} name="down" size=${16} stroke=${2} /></span></button>
      ${more && html`<div class="morefields">
        ${field('When', whenLabel(d.ts), () => setPicking({ kind: 'when', title: 'When' }), 'tx-when')}
        ${canRepeat && html`<button type="button" id="tx-repeat" class="field" data-value=${d.repeat} aria-label="Repeat. Tap to change." onClick=${() => set({ repeat: REPEATS[(REPEATS.indexOf(d.repeat) + 1) % REPEATS.length] })}>
          <span class="meta">Repeat</span><span class="strong">${d.repeat ? repeatName(d.repeat) + ' · adds itself' : 'Never'}</span></button>`}
        ${d.mode === 'expense' && html`<label class="field" for="tx-place"><span class="meta">Place</span>
          <input id="tx-place" type="text" placeholder="Optional: shop, cafe, site" value=${d.place} onInput=${(e) => set({ place: e.target.value })} /></label>`}
        ${d.mode === 'expense' && html`<button type="button" class="field" aria-label="Need or want. Tap to change." onClick=${() => set({ cls: d.cls === '' ? 'need' : d.cls === 'need' ? 'want' : '' })}>
          <span class="meta">Need or want</span><span class="strong">${d.cls ? CLASS_NAME[d.cls] + ' · set for this one' : (CLASS_NAME[S.defaultClass(d.category, d.subcategory)] || 'Not set') + ' · from the category'}</span></button>`}
        ${d.mode === 'expense' && html`<button type="button" id="tx-budget" class="field" role="switch" aria-checked=${counted} aria-label="Counts toward the monthly budget. Tap to change." onClick=${() => set({ budget: counted === catCounts ? (counted ? 'out' : 'in') : '' })}>
          <span class="meta">Monthly budget</span><span class="strong">${counted ? 'Counts' : 'Left out'}${d.budget ? ' · set for this one' : usual.by === 'bundle' ? ` · ${usual.bundle.name} is` : usual.by === 'category' ? ' · from the category' : ''}</span></button>`}
        ${d.mode === 'expense' && S.bundles().length > 0 && field('Bundle', bundleText, () => setPicking({ kind: 'bundle' }), 'tx-bundle')}
        ${linkable && S.subs().length > 0 && field('Subscription', subText, () => setPicking({ kind: 'sub' }), 'tx-sub')}
        ${d.mode === 'expense' && html`<button type="button" id="tx-refund" class="field" role="switch" aria-checked=${d.refund} onClick=${() => set({ refund: !d.refund })}><span class="meta">Refund</span><span class="strong">${d.refund ? 'Yes: money back, lowers this category' : 'No'}</span></button>`}
        ${d.mode === 'income' && html`<button type="button" id="tx-cost" class="field" role="switch" aria-checked=${d.cost} onClick=${() => set({ cost: !d.cost })}><span class="meta">Business cost</span><span class="strong">${d.cost ? 'Yes: money out, lowers this income' : 'No'}</span></button>`}
      </div>`}
    </div>

    ${heldNote && html`<p class="meta repeatnote setnote" id="tx-setnote" role="note"><${Icon} name="info" size=${14} stroke=${2} /><span>${heldNote}</span></p>`}
    ${partOf && html`<p class="meta repeatnote"><${Icon} name="repeat" size=${14} stroke=${2} />Part of the repeat “${partOf.note || 'Untitled'}” (${F.every(partOf.every, partOf.step).toLowerCase()}). A change here touches this one only. <a href="#repeats" onClick=${onClose}>Open repeats</a></p>`}
    ${error && html`<p class="error" role="alert">${error}</p>`}

    <div class="keypad">
      ${keys.map((k) => html`<button type="button" class=${'key' + (k === '=' ? ' eq' : keyLabel[k] && k !== '.' ? ' op' : '')} aria-label=${keyLabel[k] || k} onClick=${() => press(k)}>
        ${k === 'del' ? html`<${Icon} name="back" size=${22} />` : k === '-' ? '−' : k}</button>`)}
    </div>

    ${d.id && html`<${ConfirmButton} label="Delete transaction" confirmLabel="Tap again to delete" onConfirm=${() => { S.deleteTransaction(d.id); toast('Deleted'); onClose(); }} />`}
  <//>`;
}

// Say what an account's balance really is at some moment. Entries after it build on that figure.
export function BalanceSheet({ account, row, onClose }) {
  const acc = S.account(account);
  const [value, setValue] = useState(row ? String(row.amount) : String(Math.round((S.balances()[account] || 0) * 100) / 100));
  const [ts, setTs] = useState(row ? row.ts : S.isoLocal(new Date()));
  const [note, setNote] = useState(row ? row.note || '' : '');
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  if (picking) return html`<${Sheet} title="As of when" onClose=${() => setPicking(false)}><${WhenPicker} value=${ts} onDone=${(v) => { setTs(v); setPicking(false); }} /><//>`;
  const save = (e) => {
    e.preventDefault();
    if (value.trim() === '' || !Number.isFinite(Number(value))) return setError('Enter the balance as a number.');
    const saved = S.saveTransaction({ id: row ? row.id : '', ts, type: 'set', amount: Number(value), currency: acc.currency, account, note: note.trim() });
    markFresh(saved.id); toast(`${acc.name} set to ${F.money(Number(value), acc.currency)}`); onClose();
  };
  return html`<${Sheet} title=${'Balance · ' + acc.name} onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      <label for="bal-value">The real balance (${acc.currency === 'USD' ? '$' : '₹'})</label>
      <input id="bal-value" type="number" inputmode="decimal" step="any" value=${value} onInput=${(e) => { setError(''); setValue(e.target.value); }} />
      <span class="formlabel">As of</span>
      <button type="button" id="bal-when" class="selectbtn" onClick=${() => setPicking(true)}><span>${whenLabel(ts)}</span><${Icon} name="right" size=${16} stroke=${2} /></button>
      <label for="bal-note">Note (optional)</label>
      <input id="bal-note" type="text" value=${note} placeholder="e.g. From the bank statement" onInput=${(e) => setNote(e.target.value)} />
      <p class="meta">From that moment the balance is this figure. Entries dated later add to it or take from it; balances before it stay as they were. It is not counted as income or spending.</p>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <button type="submit" class="btn primary wide">${row ? 'Save' : 'Set the balance'}</button>
      ${row && html`<${ConfirmButton} label="Remove this correction" confirmLabel="Tap again to remove" onConfirm=${() => { S.deleteTransaction(row.id); toast('Removed'); onClose(); }} />`}
    </form>
  <//>`;
}

// "Today, 5:46 am", "Yesterday", "Sat 12 Dec, 9:10 pm". Exactly midnight means the time is not known.
export function whenLabel(ts) {
  const day = S.dayKey(ts), today = S.today();
  const name = day === today ? 'Today' : day === S.addDays(today, -1) ? 'Yesterday' : F.dayLong(day);
  return ts.slice(11, 16) === '00:00' ? name : `${name}, ${F.timeLabel(ts)}`;
}

// Day and time, in the app's own style: quick choices, a month to tap, and the time.
export function WhenPicker({ value, onDone, dayOnly, allowFuture }) {
  const today = S.today();
  const [day, setDay] = useState(S.dayKey(value));
  const [time, setTime] = useState(value.slice(11, 16));
  const [month, setMonth] = useState(value.slice(0, 7));
  const known = time !== '00:00';
  const h24 = Number(time.slice(0, 2)), mins = time.slice(3, 5);
  const pm = h24 >= 12, h12 = ((h24 + 11) % 12) + 1;
  const pad = (n) => String(n).padStart(2, '0');
  const setHM = (h, m, isPm) => setTime(`${pad((Math.min(12, Math.max(1, h)) % 12) + (isPm ? 12 : 0))}:${pad(Math.min(59, Math.max(0, m)))}`);
  const now = () => { const n = S.isoLocal(new Date()); setDay(n.slice(0, 10)); setTime(n.slice(11, 16) === '00:00' ? '00:01' : n.slice(11, 16)); setMonth(n.slice(0, 7)); };
  const pick = (d) => { setDay(d); setMonth(d.slice(0, 7)); };
  const first = month + '-01', lead = S.weekdayOf(first), count = S.daysInMonth(month);
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${pad(i + 1)}`)];
  const quick = [['Now', now, false], ['Today', () => pick(today), day === today], ['Yesterday', () => pick(S.addDays(today, -1)), day === S.addDays(today, -1)], ['No time', () => setTime(known ? '00:00' : S.isoLocal(new Date()).slice(11, 16)), !known]].filter(([label]) => !dayOnly || label === 'Today' || label === 'Yesterday');
  const limit = allowFuture ? '9999-12-31' : today;
  return html`<div class="when">
    <div class="chips wrap">${quick.map(([label, run, on]) => html`<button type="button" class=${'chip' + (on ? ' on' : '')} aria-pressed=${on} onClick=${run}>${label}</button>`)}</div>
    <div class="card calendar">
      <div class="between">
        <button type="button" class="iconbtn ghost sm" aria-label="Previous month" onClick=${() => setMonth(S.shiftMonth(month, -1))}><${Icon} name="left" size=${18} stroke=${2} /></button>
        <span class="strong">${F.monthLabel(month)}</span>
        <button type="button" class="iconbtn ghost sm" aria-label="Next month" disabled=${month >= limit.slice(0, 7)} onClick=${() => setMonth(S.shiftMonth(month, 1))}><${Icon} name="right" size=${18} stroke=${2} /></button>
      </div>
      <div class="heat" key=${month}>
        ${F.WEEKDAYS.map((w) => html`<span class="heathead">${w.slice(0, 1)}</span>`)}
        ${cells.map((c) => (c ? html`<button type="button" class=${'cell' + (c === day ? ' picked' : '') + (c === today ? ' today' : '') + (c > limit ? ' lf' : '')} disabled=${c > limit} aria-pressed=${c === day} aria-label=${F.dayLong(c)} onClick=${() => setDay(c)}>${Number(c.slice(8))}</button>` : html`<span></span>`))}
      </div>
    </div>
    ${!dayOnly && html`<div class=${'card timerow' + (known ? '' : ' off')}>
      <span class="meta">Time</span>
      <div class="timebox">
        <label class="sr" for="when-h">Hour</label><input id="when-h" type="number" inputmode="numeric" min="1" max="12" disabled=${!known} value=${known ? h12 : ''} placeholder="–" onInput=${(e) => e.target.value && setHM(Number(e.target.value), Number(mins), pm)} />
        <span class="colon">:</span>
        <label class="sr" for="when-m">Minute</label><input id="when-m" type="number" inputmode="numeric" min="0" max="59" disabled=${!known} value=${known ? mins : ''} placeholder="–" onInput=${(e) => e.target.value !== '' && setHM(h12, Number(e.target.value), pm)} />
      </div>
      <${Seg} small options=${[['am', 'AM'], ['pm', 'PM']]} value=${known ? (pm ? 'pm' : 'am') : ''} onPick=${(v) => known && setHM(h12, Number(mins), v === 'pm')} />
    </div>`}
    <button type="button" class="btn primary wide" onClick=${() => onDone(dayOnly ? day : `${day}T${time}`)}>Done · ${dayOnly ? F.dayLong(day) : whenLabel(`${day}T${time}`)}</button>
  </div>`;
}

function Picker({ kind, type, personKind: pk, exclude, fieldKey, onPick }) {
  const [name, setName] = useState('');
  const bal = S.balances();
  if (kind === 'category') {
    const cats = S.categories(type).filter((c) => !c.archived);   // hidden categories are not offered for new entries
    return html`<div class="picker">
      ${cats.map((c) => html`<div class="pickgroup">
        <button type="button" class="row" onClick=${() => onPick(() => ({ category: c.id, subcategory: '' }))}>
          <${Glyph} row=${c} size=${32} /><span class="grow title">${c.name}</span>
        </button>
        ${S.subcategories(c.id).some((x) => !x.archived) && html`<div class="chips wrap">
          ${S.subcategories(c.id).filter((x) => !x.archived).map((s) => html`<button type="button" class="chip" onClick=${() => onPick(() => ({ category: c.id, subcategory: s.id }))}>${hasIcon(s.icon) && html`<span aria-hidden="true">${ico(s.icon)}</span>`}${s.name}</button>`)}
        </div>`}
      </div>`)}
    </div>`;
  }
  if (kind === 'person') {
    const list = S.people().filter((p) => p.kind === pk);
    const add = () => { if (!name.trim()) return; const a = S.addAccount({ name, kind: pk, currency: 'INR', opening: 0 }); onPick(() => ({ person: a.id })); };
    return html`<div class="picker">
      ${list.map((p) => html`<button type="button" class="row" onClick=${() => onPick(() => ({ person: p.id }))}>
        <span class="grow title">${p.name}</span><span class="meta">${F.money(Math.abs(bal[p.id] || 0), p.currency)}</span></button>`)}
      <form class="inline" onSubmit=${(e) => { e.preventDefault(); add(); }}>
        <label class="sr" for="new-person">New person</label>
        <input id="new-person" type="text" placeholder="New person's name" value=${name} onInput=${(e) => setName(e.target.value)} />
        <button type="submit" class="btn">Add</button>
      </form>
    </div>`;
  }
  const groups = [['Cash and bank', (a) => a.kind !== 'investment'], ['Investments', (a) => a.kind === 'investment']];
  if (!S.realAccounts().some((a) => a.id !== exclude)) return html`<p class="empty">No accounts to choose from yet. Add one in Wallet first.</p>`;
  return html`<div class="picker">
    ${groups.map(([label, test]) => {
      const list = S.realAccounts().filter((a) => test(a) && a.id !== exclude);
      return list.length > 0 && html`<h3 class="grouplabel">${label}</h3>
        ${list.map((a) => html`<button type="button" class="row" onClick=${() => onPick(() => ({ [fieldKey]: a.id, arrives: '' }))}>
          <${Glyph} row=${a} fallback="wallet" size=${32} /><span class="grow title">${a.name}</span><span class="meta">${F.money(bal[a.id] || 0, a.currency)}</span></button>`)}`;
    })}
  </div>`;
}
