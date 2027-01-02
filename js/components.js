// Shared pieces: icons, the transaction row, charts and small widgets, sheet chrome.

import { html, render, useState, useEffect, useLayoutEffect, useRef } from '../vendor/htm-preact.js';
import * as S from './store.js';
import * as F from './format.js';
import { isFresh } from './motion.js';
import { PACK } from './pack.js';

const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5.5M12 7.6h.01',
  plus: 'M12 5v14M5 12h14',
  chat: 'M20.5 11.5a8 8 0 0 1-11.9 7L4 20l1.4-4.3A8 8 0 1 1 20.5 11.5z',
  sort: 'M8 5v14M4.5 15.5 8 19l3.5-3.5M16 19V5M12.5 8.5 16 5l3.5 3.5',
  chart: 'M5 20V11M12 20V4M19 20v-6',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2zM16.5 14h.01',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  tree: 'M6 4v12a2 2 0 0 0 2 2h4M6 9h6M14 7h6v4h-6zM14 16h6v4h-6z',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M17 11l2 2 3.5-3.5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  close: 'M6 6l12 12M18 6 6 18',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  up: 'M12 19V5M6 11l6-6 6 6',
  fall: 'M12 5v14M6 13l6 6 6-6',
  back: 'M21 5H9l-6 7 6 7h12zM16 9.5l-5 5M11 9.5l5 5',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  food: 'M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1.5-3 4-3 7h3v11',
  transport: 'M5 16V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v8M5 16h14M5 16v3M19 16v3M5 11h14M8.5 13.5h.01M15.5 13.5h.01',
  shopping: 'M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2',
  bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  subscriptions: 'M4 12a8 8 0 0 1 14-5l2 2M20 5v4h-4M20 12a8 8 0 0 1-14 5l-2-2M4 19v-4h4',
  entertainment: 'M5 5h14v14H5zM10 9l5 3-5 3z',
  health: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  education: 'M3 9l9-5 9 5-9 5zM7 11.5V16c1.5 1.5 3.2 2 5 2s3.5-.5 5-2v-4.5',
  travel: 'M7 4h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2zM5 11h14M9 15h.01M15 15h.01M8 21l1.5-3M16 21l-1.5-3',
  personal: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z',
  'gifts-given': 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5 0-4-.5-4-2.5S10.5 3 12 7c1.5-4 4-4 4-2.5S13.5 7 12 7',
  income: 'M17 7 7 17M7 9v8h8',
  transfer: 'M4 8h14l-3-3M20 16H6l3 3',
  repeat: 'M16.5 3 20 6.5 16.5 10M4 11.5v-2a3 3 0 0 1 3-3h13M7.5 21 4 17.5 7.5 14M20 12.5v2a3 3 0 0 1-3 3H4',
  // The small marks on a transaction row (see MARKS below).
  undo: 'M9 14 4.5 9.5 9 5M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3',
  shield: 'M12 3.5 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6l-7-2.5Z',
  diamond: 'M12 3.5 20.5 12 12 20.5 3.5 12 12 3.5Z',
  slash: 'M12 3.5a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17ZM6 6l12 12',
  dot: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
};

export function Icon({ name, size = 20, stroke = 1.75 }) {
  return html`<svg aria-hidden="true" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width=${stroke} stroke-linecap="round" stroke-linejoin="round"><path d=${PATHS[name] || PATHS.dot} /></svg>`;
}

// Navigation icons, drawn for Blip. They share one idea with the brand mark: every icon carries
// a blip (a solid dot) as its focal point, over a softly filled shape. Parts: .nf is the soft fill,
// .nd the dot, .nr a ring that pings once when the icon becomes the current one.
const NAV = {
  // a house whose door is the blip
  home: (h) => h`<path class="nf" d="M4 10.4 12 3.8l8 6.6v7.3a2.8 2.8 0 0 1-2.8 2.8H6.8A2.8 2.8 0 0 1 4 17.7z" /><path d="M4 10.4 12 3.8l8 6.6v7.3a2.8 2.8 0 0 1-2.8 2.8H6.8A2.8 2.8 0 0 1 4 17.7z" /><circle class="nr" cx="12" cy="14.6" r="2" /><circle class="nd" cx="12" cy="14.6" r="2" />`,
  // a trace across a screen, ending in the latest blip
  activity: (h) => h`<rect class="nf" x="3" y="4.5" width="18" height="15" rx="4.2" /><rect x="3" y="4.5" width="18" height="15" rx="4.2" /><path d="M5.9 12.9h2l1.9-4.3 2.9 7 1.7-4.2" /><circle class="nr" cx="17" cy="11.2" r="1.9" /><circle class="nd" cx="17" cy="11.2" r="1.9" />`,
  // three bars, with the blip marking the peak
  insights: (h) => h`<rect class="nf" x="2.9" y="14" width="5.2" height="6.6" rx="2" /><rect class="nf" x="9.4" y="9.2" width="5.2" height="11.4" rx="2" /><rect class="nf" x="15.9" y="12" width="5.2" height="8.6" rx="2" />
    <rect x="2.9" y="14" width="5.2" height="6.6" rx="2" /><rect x="9.4" y="9.2" width="5.2" height="11.4" rx="2" /><rect x="15.9" y="12" width="5.2" height="8.6" rx="2" /><circle class="nr" cx="12" cy="4.4" r="2.1" /><circle class="nd" cx="12" cy="4.4" r="2.1" />`,
  // a wallet whose clasp is the blip
  wallet: (h) => h`<path class="nf" d="M3 8.2A3.2 3.2 0 0 1 6.2 5h10.3a2 2 0 0 1 2 2v1.4H19a2 2 0 0 1 2 2v7.1a2 2 0 0 1-2 2H6.2A3.2 3.2 0 0 1 3 16.3z" /><path d="M3 8.2A3.2 3.2 0 0 1 6.2 5h10.3a2 2 0 0 1 2 2v1.4H19a2 2 0 0 1 2 2v7.1a2 2 0 0 1-2 2H6.2A3.2 3.2 0 0 1 3 16.3zM3.2 8.4h15" /><circle class="nr" cx="16.6" cy="13.9" r="1.8" /><circle class="nd" cx="16.6" cy="13.9" r="1.8" />`,
  // a person, and the money that sits between you
  people: (h) => h`<circle class="nf" cx="9" cy="8" r="3.4" /><circle cx="9" cy="8" r="3.4" /><path d="M2.8 19.8a6.2 6.2 0 0 1 12.4 0" /><path d="M18.4 6.4a4.4 4.4 0 0 1 0 6.6" /><circle class="nr" cx="18.2" cy="17.4" r="1.9" /><circle class="nd" cx="18.2" cy="17.4" r="1.9" />`,
  // tiles, one of them the blip
  categories: (h) => h`<rect class="nf" x="3.5" y="3.5" width="7.4" height="7.4" rx="2.4" /><rect class="nf" x="13.1" y="3.5" width="7.4" height="7.4" rx="2.4" /><rect class="nf" x="3.5" y="13.1" width="7.4" height="7.4" rx="2.4" />
    <rect x="3.5" y="3.5" width="7.4" height="7.4" rx="2.4" /><rect x="13.1" y="3.5" width="7.4" height="7.4" rx="2.4" /><rect x="3.5" y="13.1" width="7.4" height="7.4" rx="2.4" /><circle class="nr" cx="16.8" cy="16.8" r="2.7" /><circle class="nd" cx="16.8" cy="16.8" r="2.7" />`,
  // a payment coming round again, the blip at its centre
  subs: (h) => h`<circle class="nf" cx="12" cy="12" r="8.6" /><path d="M20.4 10.4A8.6 8.6 0 0 0 5.4 6.6" /><path d="M5 3.2v3.8h3.8" /><path d="M3.6 13.6a8.6 8.6 0 0 0 15 3.8" /><path d="M19 20.8V17h-3.8" /><circle class="nr" cx="12" cy="12" r="2.3" /><circle class="nd" cx="12" cy="12" r="2.3" />`,
  // two sliders whose knobs are blips
  prefs: (h) => h`<path d="M3.5 8h3M12.6 8h7.9M3.5 16h7.9M17.5 16h3" /><circle class="nf" cx="9.6" cy="8" r="2.9" /><circle cx="9.6" cy="8" r="2.9" /><circle class="nr" cx="14.4" cy="16" r="2.6" /><circle class="nd" cx="14.4" cy="16" r="2.6" />`,
};

export function NavIcon({ name, size = 24 }) {
  return html`<svg class="navicon" aria-hidden="true" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${(NAV[name] || NAV.home)(html)}</svg>`;
}

// An icon is an emoji, or the name of one of the app's own pictures (icons/pack/<name>.webp), which
// is how the Sheet's icon column spells it: "food", "hdfc". A name this version has no picture for
// shows as no icon at all, never as a word.
const named = (v) => /^[a-z][a-z0-9-]*$/.test(v || '');
export const isPic = (v) => named(v) && PACK.has(v);
export const hasIcon = (v) => !!v && (!named(v) || PACK.has(v));
export const ico = (v, fallback = '') => (isPic(v) ? html`<img class="pic" src=${`./icons/pack/${v}.webp`} alt="" decoding="async" draggable=${false} onError=${(e) => { e.target.style.visibility = 'hidden'; }} />` : hasIcon(v) ? v : fallback);
// A name with its icon in front, for lists and menus (plain text when the icon is an emoji).
export const iconed = (icon, name) => (isPic(icon) ? html`<span class="iconed">${ico(icon)}<span>${name}</span></span>` : hasIcon(icon) ? `${icon} ${name}` : name);
// Pictures the app reaches for by itself, when the set has them: the icon of a pot or a trip that
// has none, and of the rows that belong to no category (a transfer, a balance set by hand, lending).
const own = (name) => (PACK.has(name) ? name : '');
export const DEFAULT_PIC = { pot: own('jar'), bundle: own('trips'), sub: own('subscriptions'), transfer: own('transfer'), set: own('balance'), people: own('lending') };
// A subscription's picture: one of the app's own, or an image from the web (an app's icon, a
// site's favicon) given as an https address. One that cannot be loaded, offline for instance,
// gives way to the plain subscription picture.
export function SubIcon({ icon }) {
  const [bad, setBad] = useState('');
  const web = /^https:\/\//.test(icon || '');
  if (web && bad !== icon) return html`<img class="pic web" src=${icon} alt="" decoding="async" referrerpolicy="no-referrer" draggable=${false} onError=${() => setBad(icon)} />`;
  return ico(web ? '' : icon, ico(DEFAULT_PIC.sub));
}
// The first of these that can be drawn: a sub-category's own icon, else its category's.
export const firstIcon = (...vs) => vs.find(hasIcon) || '';

// The picture for an account or category: its icon, or a plain glyph if it has none.
export function Glyph({ row, fallback = 'dot', size = 36 }) {
  const cls = 'tile' + (size < 36 ? ' sm' : size > 36 ? ' lg' : '');
  return row && hasIcon(row.icon)
    ? html`<span class=${cls + ' emoji'} aria-hidden="true">${ico(row.icon)}</span>`
    : html`<span class=${cls} style=${{ color: (row && row.color) || 'var(--muted)' }}><${Icon} name=${fallback} size=${size < 36 ? 15 : 18} /></span>`;
}

// The brand mark: a dot sending out a ring, like a blip on a radar.
export function Mark({ size = 28, tone = '' }) {
  return html`<svg class=${'mark ' + tone} aria-hidden="true" width=${size} height=${size} viewBox="0 0 64 64" fill="none">
    <circle class="ring2" cx="32" cy="32" r="25" stroke="var(--mark, var(--accent))" stroke-width="3" opacity="0.25" />
    <circle class="ring1" cx="32" cy="32" r="16" stroke="var(--mark, var(--accent))" stroke-width="4" opacity="0.6" />
    <circle cx="32" cy="32" r="7.5" fill="var(--mark, var(--accent))" />
  </svg>`;
}

// Everything a list row needs to show one transaction.
// The small marks a row can carry, in the order they are drawn, and what each one means.
// Only things the row does not already say in words: its place, bundle and tags are written out.
export const MARKS = [
  ['refund', 'undo', 'Refund: money back for an earlier expense'],
  ['need', 'shield', 'Need'],
  ['want', 'diamond', 'Want'],
  ['outside', 'slash', 'Left out of the monthly budget'],
];
// Which marks an entry carries: [[kind, icon, what to say on hover]].
export function marksOf(t) {
  const out = [];
  const add = (kind, say) => { const m = MARKS.find((x) => x[0] === kind); out.push([kind, m[1], say || m[2]]); };
  const spending = t.type === 'expense' || t.type === 'refund';
  if (t.type === 'refund') add('refund');
  if (spending) {
    const cls = S.classOf(t);
    if (cls) add(cls);
    const rule = S.budgetRule(t);
    if (!rule.counts) add('outside', rule.by === 'bundle' ? `Left out of the monthly budget (${rule.bundle.name} is)` : rule.by === 'category' ? 'Left out of the monthly budget (its category is)' : 'Left out of the monthly budget');
  }
  return out;
}
const Marks = ({ t }) => { const list = marksOf(t); return list.length ? html`<span class="marks">${list.map(([kind, icon, say]) => html`<span class=${'mark-' + kind} role="img" aria-label=${say} title=${say}><${Icon} name=${icon} size=${14} stroke=${2} /></span>`)}</span>` : null; };

// Tags an entry has that its note does not already spell out (a tag typed in the note as #trip is
// on the row's first line; one that came from an import or from chat would otherwise be invisible).
const hiddenTags = (t) => (t.tags || '').split(',').map((x) => x.trim()).filter((x) => x && !(t.note || '').toLowerCase().includes('#' + x.toLowerCase())).map((x) => '#' + x).join(' ');

export function txView(t) {
  const acc = S.account(t.account);
  const accName = acc ? acc.name : t.account;
  const foreign = t.currency === 'USD';
  const approx = foreign ? '≈ ' + F.rupees(S.toInr(t.amount, 'USD', S.dayKey(t.ts))) : '';
  if (t.type === 'set') {
    return { title: t.note || 'Balance set', meta: `${accName} · balance from here on`, amount: F.money(t.amount, t.currency), sub: '', positive: false, tone: '', emoji: DEFAULT_PIC.set, color: 'var(--muted)', icon: 'dot' };
  }
  if (t.type === 'expense' || t.type === 'income' || t.type === 'refund' || t.type === 'cost') {
    const c = S.category(t.category);
    const sub = t.subcategory && S.subcategory(t.category, t.subcategory);
    const path = [c ? c.name : 'Uncategorised', sub ? sub.name : ''].filter(Boolean).join(' › ');
    const back = t.type === 'refund', cost = t.type === 'cost', outward = t.type === 'expense' || cost;
    return {
      title: t.note || (back ? 'Refund' : cost ? 'Business cost' : sub ? sub.name : c ? c.name : 'Transaction'),
      meta: [back ? 'Refund' : cost ? 'Business cost' : '', path, t.place, accName, (() => { const b = S.bundleOf(t); return b ? `${named(b.icon) ? '' : b.icon || ''} ${b.name}`.trim() : ''; })(), hiddenTags(t)].filter(Boolean).join(' · '),
      amount: F.money(outward ? -t.amount : t.amount, t.currency, { sign: 'always' }),
      sub: approx,
      positive: !outward,
      tone: outward ? 'out' : 'pos',   // the amount's colour: money spent, or money received
      emoji: firstIcon(sub && sub.icon, c && c.icon),
      color: t.type === 'income' || cost ? 'var(--accent)' : (c && c.color) || 'var(--muted)',
      icon: t.type === 'income' || cost ? 'income' : (PATHS[t.category] ? t.category : 'dot'),
    };
  }
  const d = S.describe(t);
  const to = S.account(t.to_account);
  const cross = to && acc && to.currency !== acc.currency;
  if (d.kind === 'people') {
    const other = d.person.id === t.account ? to : acc;
    return {
      title: d.label, meta: [t.note, other ? other.name : '', hiddenTags(t)].filter(Boolean).join(' · '),
      amount: F.money(t.amount, t.currency), sub: 'not spending', positive: false, tone: 'move', color: 'var(--muted)', icon: 'people', emoji: DEFAULT_PIC.people,
    };
  }
  return {
    title: d.label, meta: [t.note || 'Transfer', hiddenTags(t)].filter(Boolean).join(' · '),
    amount: F.money(t.amount, t.currency), sub: cross ? '→ ' + F.money(Number(t.to_amount), to.currency) : '',
    positive: false, tone: 'move', color: 'var(--muted)', icon: 'transfer', emoji: DEFAULT_PIC.transfer,   // moved, neither spent nor received
  };
}

// `time` shows the time of day before the details; `day` shows the date too (for lists not grouped by day).
// `by` adds who wrote the entry, where the list is about how entries arrived rather than when they happened.
const WRITERS = { claude: 'from chat', repeat: 'a repeat', import: 'imported' };
export function TxRow({ t, onOpen, time, day, by }) {
  const v = txView(t);
  const when = [[day ? F.shortDate(t.ts) + (t.ts.slice(0, 4) === S.today().slice(0, 4) ? '' : ' ' + t.ts.slice(0, 4)) : '', time && t.ts.slice(11) !== '00:00' ? F.timeLabel(t.ts) : ''].filter(Boolean).join(', '), by ? WRITERS[t.source] || '' : ''].filter(Boolean).join(' · ');
  // An entry waiting to be checked can be approved from the row itself, without opening it.
  if (t.flag) {
    return html`<div class=${'row tx static review' + (isFresh(t.id) ? ' fresh' : '')}>
      <button type="button" class="rowmain" onClick=${() => onOpen(t)}>
        ${v.emoji ? html`<span class="tile emoji" aria-hidden="true">${ico(v.emoji)}</span>` : html`<span class="tile" style=${{ color: v.color }}><${Icon} name=${v.icon} size=${18} /></span>`}
        <span class="grow"><span class="title">${v.title}</span><span class="meta">${when ? when + ' · ' : ''}${v.meta}</span><span class="flagline">Check: ${t.flag}</span></span>
        <${Marks} t=${t} />
        <span class="amt"><span class=${'title ' + v.tone}>${v.amount}</span>${v.sub && html`<span class="meta">${v.sub}</span>`}</span>
      </button>
      <button type="button" class="okbtn" aria-label=${`Looks right: ${v.title}, ${v.amount}`} title="Looks right" onClick=${() => S.confirmFlag(t.id)}><${Icon} name="check" size=${18} stroke=${2.25} /></button>
    </div>`;
  }
  return html`<button class=${'row tx' + (isFresh(t.id) ? ' fresh' : '')} onClick=${() => onOpen(t)}>
    ${v.emoji ? html`<span class="tile emoji" aria-hidden="true">${ico(v.emoji)}</span>` : html`<span class="tile" style=${{ color: v.color }}><${Icon} name=${v.icon} size=${18} /></span>`}
    <span class="grow"><span class="title">${v.title}</span><span class="meta">${when ? when + ' · ' : ''}${v.meta}</span>${t.flag && html`<span class="flagline">Check: ${t.flag}</span>`}</span>
    <${Marks} t=${t} />
    <span class="amt"><span class=${'title ' + v.tone}>${v.amount}</span>${v.sub && html`<span class="meta">${v.sub}</span>`}</span>
  </button>`;
}

// `tabs`: a switch between views that sits straight on a card, with no track of its own. The chosen
// one is underlined in the accent instead of filled; a choice inside a form keeps the filled pill.
export function Seg({ options, value, onPick, small, tabs, id }) {
  const at = options.findIndex(([v]) => v === value);
  return html`<div id=${id} data-value=${value} class=${'seg' + (small ? ' small' : '') + (tabs ? ' underline' : '')} style=${{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`, '--n': options.length, '--i': Math.max(0, at) }}>
    ${at >= 0 && html`<span class="thumb" aria-hidden="true"></span>`}
    ${options.map(([id, label, href]) => href
      ? html`<a href=${href} class=${value === id ? 'on' : ''} aria-current=${value === id ? 'page' : null}>${label}</a>`
      : html`<button type="button" class=${value === id ? 'on' : ''} aria-pressed=${value === id} onClick=${() => onPick(id)}>${label}</button>`)}
  </div>`;
}

// The spans Insights can read, in the order a click on the month's name takes them: the month,
// the three months that end with it, and the calendar year it is in.
export const SPANS = [1, 3, 12];
export function periodLabel(month, span) {
  if (span === 12) return month.slice(0, 4);
  if (span === 1) return F.monthLabel(month);
  const from = S.shiftMonth(month, -2), y = month.slice(0, 4);
  return from.slice(0, 4) === y ? `${F.monthShort(from)} – ${F.monthShort(month)} ${y}` : `${F.monthShort(from)} ${from.slice(2, 4)} – ${F.monthShort(month)} ${y.slice(2)}`;
}
// With `onSpan` the month's name is a button that steps through SPANS, and on a year the arrows
// move a year. `steady` is the form Insights uses: the name keeps one width whatever it says and
// the way back to this month is an icon that keeps its place when there is nothing to go back
// from, so nothing beside the control moves. `onReset` is what that icon does.
export function MonthNav({ month, onChange, span = 1, onSpan = null, steady = false, onReset = null }) {
  const now = S.currentMonth(), year = span === 12;
  const atNow = year ? month.slice(0, 4) >= now.slice(0, 4) : month >= now;
  const step = year ? 12 : 1, unit = year ? 'year' : 'month';
  const next = () => { const to = S.shiftMonth(month, step); onChange(to > now ? now : to); };
  const away = month !== now || span !== 1;
  const reset = onReset || (() => onChange(now));
  return html`<div class=${'monthnav' + (steady ? ' steady' : '')}>
    <button type="button" class="iconbtn ghost sm" aria-label=${'Previous ' + unit} onClick=${() => onChange(S.shiftMonth(month, -step))}><${Icon} name="left" size=${18} stroke=${2} /></button>
    ${onSpan ? html`<button type="button" class="monthname spanbtn" id="span-pick" key=${month + span} title="Month, three months or a year" onClick=${() => onSpan(SPANS[(SPANS.indexOf(span) + 1) % SPANS.length])}>${periodLabel(month, span)}<${Icon} name="sort" size=${13} stroke=${2} /></button>`
      : html`<span class="monthname" key=${month}><span class="mlong">${F.monthLabel(month)}</span><span class="mshort" aria-hidden="true">${F.monthShort(month)} ${month.slice(0, 4)}</span></span>`}
    <button type="button" class="iconbtn ghost sm" aria-label=${'Next ' + unit} disabled=${atNow} onClick=${next}><${Icon} name="right" size=${18} stroke=${2} /></button>
    ${steady ? html`<button type="button" class="iconbtn ghost sm backnow" aria-label="Back to this month" title="Back to this month" disabled=${!away} onClick=${reset}><${Icon} name="undo" size=${16} stroke=${2} /></button>`
      : !atNow && html`<button type="button" class="nowbtn" aria-label="This month" title="This month" onClick=${() => onChange(now)}><${Icon} name="undo" size=${15} stroke=${2} /><span>This month</span></button>`}
  </div>`;
}

// A budget-style bar: fill = share used, tick = where today should be.
export function Bar({ used, total, pace, warn, color }) {
  const pct = total > 0 ? Math.min(100, (used / total) * 100) : 0;
  return html`<div class="bar">
    <div class=${'fill' + (warn ? ' warn' : '')} style=${{ width: pct + '%', background: color || null }}></div>
    ${pace != null && html`<div class="pace" style=${{ left: Math.min(100, pace * 100) + '%' }}></div>`}
  </div>`;
}

// One bar cut into coloured shares.
export function StackBar({ parts }) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0) || 1;
  return html`<div class="stackbar" role="img" aria-label=${parts.map((p) => `${p.name} ${F.percent(p.value / total)}`).join(', ')}>
    ${parts.filter((p) => p.value > 0).map((p, i) => html`<span style=${{ flex: p.value / total, background: p.color, animationDelay: i * 60 + 'ms' }}></span>`)}
  </div>`;
}

// A ring that fills to a share (0 to 1), with a label in the middle.
export function Ring({ share, label, size = 72 }) {
  const R = 30, C = 2 * Math.PI * R;
  const s = Math.max(0, Math.min(1, share));
  return html`<div class="ring" style=${{ width: size + 'px', height: size + 'px' }}>
    <svg aria-hidden="true" width=${size} height=${size} viewBox="0 0 72 72" fill="none" stroke-width="7">
      <circle cx="36" cy="36" r=${R} stroke="var(--line)" />
      <circle class="arc" cx="36" cy="36" r=${R} stroke="var(--accent)" stroke-linecap="round" transform="rotate(-90 36 36)" stroke-dasharray=${`${s * C} ${C}`} />
    </svg>
    <span class="center strong">${label}</span>
  </div>`;
}

export function Donut({ parts, total, label, active }) {
  const R = 52, C = 2 * Math.PI * R;
  let offset = 0;
  const desc = parts.map((p) => `${p.name} ${Math.round((p.value / (total || 1)) * 100)} percent`).join(', ');
  return html`<div class="donut">
    <svg role="img" aria-label=${'Spending by category: ' + (desc || 'nothing yet')} width="132" height="132" viewBox="0 0 132 132" fill="none">
      <circle cx="66" cy="66" r=${R} stroke="var(--line)" stroke-width="16" />
      <g transform="rotate(-90 66 66)">
        ${parts.map((p, i) => {
          const len = (p.value / (total || 1)) * C;
          const el = html`<circle class="arc" cx="66" cy="66" r=${R} stroke=${p.color} stroke-width=${active === p.id ? 21 : 16}
            opacity=${active && active !== p.id ? 0.35 : 1} stroke-dasharray=${`${Math.max(0, len - 2)} ${C}`} stroke-dashoffset=${-offset} style=${{ animationDelay: i * 70 + 'ms' }} />`;
          offset += len;
          return el;
        })}
      </g>
    </svg>
    <div class="center"><span class="meta">${label}</span><span class=${'num' + (F.rupees(total).length > 7 ? ' long' : '')}>${F.rupees(total)}</span></div>
  </div>`;
}

// Daily spending runs from a ₹50 chai to an ₹18,000 fee, and most months have a handful of big
// days, not one. On a straight scale those leave every ordinary day a speck. A `soft` chart draws
// heights by the square root instead (a day four times as big stands twice as tall), which keeps
// every day readable and the order of the big ones intact. Because the scale is bent, two round
// amounts are ruled across it, so a height can still be read as money.
const ROUND = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000];
export function softGuides(max) {
  if (!(max > 0)) return [];
  const near = (v) => ROUND.reduce((a, b) => (Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a));
  return [...new Set([near(max * 0.12), near(max * 0.5)])].filter((v) => v <= max * 0.85).map((v) => ({ value: v, at: Math.sqrt(v / max) }));
}

// A figure's small print, kept behind a mark beside it: shown on hover, on focus and on a tap.
export function More({ id, say }) {
  const [open, setOpen] = useState(false);
  return html`<span class="moreinfo"><button type="button" id=${id} class=${'infobtn' + (open ? ' open' : '')} aria-label=${say} aria-expanded=${open} onClick=${() => setOpen(!open)} onBlur=${() => setOpen(false)}><${Icon} name="info" size=${14} stroke=${2} /></button><span class="bubble" role="tooltip">${say}</span></span>`;
}

// Vertical bars with labels. `pick` makes them buttons; `on` marks one. `soft` bends the scale
// so a few big bars do not flatten the rest (see softGuides).
export function Columns({ items, on, pick, height = 84, label, fill, soft }) {
  const max = Math.max(...items.map((x) => x.value), 1);
  const tall = (v) => (soft ? Math.sqrt(Math.max(0, v) / max) : v / max);
  const guides = soft ? softGuides(max) : [];
  return html`<div class=${'columns' + (fill ? ' fill' : '') + (guides.length ? ' soft' : '')} role=${pick ? null : 'img'} aria-label=${pick ? null : `${label}: ${items.map((x) => `${x.label} ${F.compactRupees(x.value)}`).join(', ')}`}
    style=${{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
    ${guides.length > 0 && html`<span class="guides" aria-hidden="true">${guides.map((g) => html`<i style=${{ bottom: g.at * 100 + '%' }}><b>${F.compactRupees(g.value).replace('₹', '')}</b></i>`)}</span>`}
    ${items.map((x, i) => {
      const bar = html`<span class="colbar" style=${fill ? { minHeight: height + 'px' } : { height: height + 'px' }}><i style=${{ height: Math.max(3, tall(x.value) * 100) + '%', animationDelay: i * 35 + 'ms' }}></i></span><span class="collabel">${x.label}</span>
        <span class=${'coltip' + (i >= items.length / 2 ? ' right' : '')} aria-hidden="true">${x.name || x.label} · ${F.rupees(x.value)}</span>`;
      const isOn = Array.isArray(on) ? on.includes(i) : on === i;
      const cls = 'col' + (isOn ? ' on' : '') + (x.dim ? ' dim' : '');
      return pick
        ? html`<button type="button" class=${cls} aria-pressed=${isOn} aria-label=${`${x.name || x.label}: ${F.rupees(x.value)}`} onClick=${() => pick(i)}>${bar}</button>`
        : html`<div class=${cls}>${bar}</div>`;
    })}
  </div>`;
}

// Two bars per period, side by side: money in and money out.
export function PairColumns({ items, on, pick, height = 84, fill }) {
  const max = Math.max(...items.map((x) => Math.max(x.a, x.b)), 1);
  return html`<div class=${'columns' + (fill ? ' fill' : '')} style=${{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
    ${items.map((x, i) => html`<button type="button" class=${'col' + (on === i ? ' on' : '')} aria-pressed=${on === i}
      aria-label=${`${x.name}: in ${F.rupees(x.a)}, out ${F.rupees(x.b)}`} onClick=${() => pick(i)}>
      <span class="colbar pair" style=${fill ? { minHeight: height + 'px' } : { height: height + 'px' }}>
        <i class="in" style=${{ height: Math.max(3, (x.a / max) * 100) + '%', animationDelay: i * 35 + 'ms' }}></i>
        <i class="out" style=${{ height: Math.max(3, (x.b / max) * 100) + '%', animationDelay: i * 35 + 60 + 'ms' }}></i>
      </span><span class="collabel">${x.label}</span></button>`)}
  </div>`;
}

// A month as a calendar of squares, darker where more was spent.
export function Heatmap({ days, selected, onSelect }) {
  const max = Math.max(...days.map((d) => d.spent), 1);
  const lead = S.weekdayOf(days[0].day);
  const today = S.today();
  const level = (d) => (d.future ? 'f' : d.spent === 0 ? 0 : Math.min(4, 1 + Math.floor((d.spent / max) * 3.999)));
  return html`<div class="heat">
    ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l) => html`<span class="heathead" aria-hidden="true">${l}</span>`)}
    ${Array.from({ length: lead }, () => html`<span></span>`)}
    ${days.map((d, i) => html`<button type="button" class=${`cell l${level(d)}` + (d.day === today ? ' today' : '') + (d.day === selected ? ' on' : '')} disabled=${d.future}
      aria-pressed=${d.day === selected} aria-label=${`${F.dayLong(d.day)}: ${d.future ? 'not yet' : F.rupees(d.spent)}`} style=${{ animationDelay: i * 14 + 'ms' }}
      onClick=${() => onSelect(d.day)}>${Number(d.day.slice(8))}</button>`)}
  </div>`;
}

// Several months at once, each a small calendar of its own: three in a row for three months,
// four in a row for a year. Every one is drawn six weeks deep, so the block keeps its shape
// whichever months it shows. A square is a day, shaded by what was spent on it; pointing at or
// dragging over one reads that day. The shading follows the square root of the amount, so one
// very large day does not wash out the rest.
export function MiniMonths({ months, selected, onSelect }) {
  const max = Math.max(...months.flatMap((m) => m.days.map((d) => d.spent)), 1);
  const level = (d) => (d.future ? 'f' : d.spent <= 0 ? 0 : Math.min(4, 1 + Math.floor(Math.sqrt(d.spent / max) * 3.999)));
  const read = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); if (el && el.dataset && el.dataset.day && !el.disabled) onSelect(el.dataset.day); };
  return html`<div class=${'minimonths' + (months.length > 3 ? ' year' : '')} onPointerDown=${read} onPointerMove=${read}>
    ${months.map((m) => { const lead = S.weekdayOf(m.days[0].day); return html`<div class="minimonth">
      <span class="minihead">${F.monthShort(m.month)}</span>
      <div class="minigrid">
        ${Array.from({ length: lead }, () => html`<span class="wcell none"></span>`)}
        ${m.days.map((d) => html`<button type="button" class=${`wcell l${level(d)}` + (d.day === selected ? ' on' : '')} data-day=${d.day} disabled=${d.future || d.before}
          aria-pressed=${d.day === selected} aria-label=${`${F.dayLong(d.day)}: ${d.future ? 'not yet' : F.rupees(d.spent)}`} onClick=${() => onSelect(d.day)}></button>`)}
        ${Array.from({ length: 42 - lead - m.days.length }, () => html`<span class="wcell none"></span>`)}
      </div>
    </div>`; })}
  </div>`;
}

// A daily line you can drag across, like a share-price chart. `index` is the
// day being read (null = the latest); `onScrub` reports a new one, or null on release.
// With `fit` the plot takes the height its place gives it (set by the styles around it) in place
// of a fixed `height`. With `onOpen` a click or tap on the plot (not a drag across it) calls it,
// as does Enter.
export function ScrubChart({ points, index, onScrub, height = 220, fit = false, onOpen = null }) {
  const press = useRef(null);
  const box = useRef(null);
  const dragging = useRef(false);
  const n = points.length;
  const vals = points.map((p) => p.v);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.16;
  const bottom = lo - pad, top = hi + pad;
  const W = 600, H = 200;
  const x = (i) => (n > 1 ? (i / (n - 1)) * W : W / 2);
  const y = (v) => H - ((v - bottom) / (top - bottom)) * H;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
  const avg = vals.reduce((sum, v) => sum + v, 0) / n;
  const iHi = vals.indexOf(hi), iLo = vals.lastIndexOf(lo);
  const at = index == null ? n - 1 : Math.min(index, n - 1);
  const pct = (i) => (x(i) / W) * 100;
  const side = (i) => (pct(i) > 62 ? ' left' : '');
  const pick = (e) => {
    const r = box.current.getBoundingClientRect();
    onScrub(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (n - 1)));
  };
  const down = (e) => { dragging.current = true; press.current = { x: e.clientX, y: e.clientY, moved: false }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ } pick(e); };
  const move = (e) => { if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 6) press.current.moved = true;
    if (dragging.current || e.pointerType === 'mouse') pick(e); };
  const up = (e) => { const tap = e.type === 'pointerup' && press.current && !press.current.moved; press.current = null;
    dragging.current = false; if (e.pointerType !== 'mouse') onScrub(null); if (tap && onOpen) onOpen(); };
  const key = (e) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: n - 1 }[e.key];
    if (to != null) { onScrub(Math.max(0, Math.min(n - 1, to))); e.preventDefault(); }
    else if (e.key === 'Escape') onScrub(null);
    else if (e.key === 'Enter' && onOpen) onOpen();
  };
  const mid = Math.floor((n - 1) / 2);
  return html`<div class="scrub">
    <div class=${'plot' + (onOpen ? ' opens' : '')} ref=${box} style=${fit ? null : { height: height + 'px' }} tabindex="0" role="slider" aria-label="Day on the chart"
      aria-valuemin="0" aria-valuemax=${n - 1} aria-valuenow=${at} aria-valuetext=${`${F.dayLong(points[at].day)}: ${F.rupees(points[at].v)}`}
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} onPointerLeave=${(e) => { if (e.pointerType === 'mouse') onScrub(null); }} onKeyDown=${key}>
      <svg class="wipe" aria-hidden="true" width="100%" height=${fit ? '100%' : height} viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" fill="none">
        <path d=${`M0 ${y(avg).toFixed(1)}H${W}`} stroke="var(--dim)" stroke-width="1" stroke-dasharray="2 6" vector-effect="non-scaling-stroke" />
        <path d=${`${line}L${W} ${H}L0 ${H}Z`} fill="var(--accent)" fill-opacity="0.12" />
        <path d=${line} stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
      </svg>
      <span class=${'tag hi' + side(iHi)} style=${{ left: pct(iHi) + '%', top: (y(hi) / H) * 100 + '%' }}>${F.compactRupees(hi)}</span>
      <span class=${'tag lo' + side(iLo)} style=${{ left: pct(iLo) + '%', top: (y(lo) / H) * 100 + '%' }}>${F.compactRupees(lo)}</span>
      <span class="tag avg" style=${{ top: (y(avg) / H) * 100 + '%' }}>avg ${F.compactRupees(avg)}</span>
      ${index != null && html`<span class="marker" style=${{ left: pct(at) + '%' }}></span>`}
      <span class=${'markdot' + (index == null ? ' live' : '')} style=${{ left: pct(at) + '%', top: (y(points[at].v) / H) * 100 + '%' }}></span>
    </div>
    <div class="between"><span class="meta">${F.shortDate(points[0].day)}</span><span class="meta">${F.shortDate(points[mid].day)}</span><span class="meta">${F.shortDate(points[n - 1].day)}</span></div>
  </div>`;
}

// Spending so far this month (solid) against an even pace to the budget (dashed).
export function PaceChart({ days, budget }) {
  const W = 600, H = 150, n = days.length;
  let run = 0;
  const pts = days.filter((d) => !d.future).map((d, i) => { run += d.spent; return [i, run]; });
  const top = Math.max(budget, run, 1) * 1.08;
  const x = (i) => ((i + 1) / n) * W, y = (v) => H - (v / top) * H;
  const line = 'M0 ' + H + pts.map(([i, v]) => `L${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const end = pts.length ? pts[pts.length - 1] : [0, 0];
  return html`<div class="pacechart">
    <svg class="wipe" role="img" aria-label=${`Spent ${F.rupees(run)} by day ${pts.length} of ${n}, against a budget of ${F.rupees(budget)}`} width="100%" height=${H} viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" fill="none">
      ${budget > 0 && html`<path d=${`M0 ${H}L${W} ${y(budget).toFixed(1)}`} stroke="var(--dim)" stroke-width="1.5" stroke-dasharray="5 5" vector-effect="non-scaling-stroke" />`}
      <path d=${`${line}L${x(end[0]).toFixed(1)} ${H}Z`} fill="var(--text)" fill-opacity="0.08" />
      <path d=${line} stroke=${run > budget && budget > 0 ? 'var(--warn)' : 'var(--text)'} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
    </svg>
    <div class="between"><span class="meta">1</span><span class="meta">${Math.ceil(n / 2)}</span><span class="meta">${n}</span></div>
  </div>`;
}

export function Sparkline({ series }) {
  if (series.length < 2) return null;
  const W = 112, H = 48;
  const vals = series.map((s) => s.total);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const pts = vals.map((v, i) => [6 + (i * (W - 16)) / (vals.length - 1), H - 8 - ((v - lo) / span) * (H - 16)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  const end = pts[pts.length - 1];
  return html`<svg class="spark" aria-hidden="true" width=${W} height=${H} viewBox="0 0 ${W} ${H}" fill="none">
    <path class="wipe" d=${d} stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    <circle class="ping" cx=${end[0]} cy=${end[1]} r="3" fill="var(--accent)" />
    <circle cx=${end[0]} cy=${end[1]} r="3" fill="var(--accent)" />
  </svg>`;
}

// Modal chrome: a bottom sheet on a phone, a centred dialog on a wide screen.
// Draws its children in a layer attached to the page itself. A sheet opened from inside a card
// would otherwise be boxed in by that card: an element that is (or was) animated with a transform
// becomes the frame for anything "fixed" inside it.
function Layer({ children }) {
  const node = useRef(null);
  if (!node.current) { node.current = document.createElement('div'); node.current.className = 'layer'; document.body.appendChild(node.current); }
  useLayoutEffect(() => { render(children, node.current); });
  useEffect(() => () => { render(null, node.current); node.current.remove(); }, []);
  return null;
}

export function Sheet({ title, onClose, children, action }) {
  // One sheet can show several views in turn (filters, then dates), each closing its own way:
  // Escape must do what the view now showing does, not what the first one did.
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return html`<${Layer}><div class="scrim" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="sheet" role="dialog" aria-modal="true" aria-label=${title}>
      <span class="grabber" aria-hidden="true"></span>
      <div class="sheethead">
        <button type="button" class="iconbtn" aria-label="Close" onClick=${onClose}><${Icon} name="close" /></button>
        <h2>${title}</h2>
        <span class="sheetaction">${action}</span>
      </div>
      ${children}
    </div>
  </div><//>`;
}

// A drop-down in the app's own style. The choices float over the page, anchored to the button,
// so opening one never changes the size of whatever it sits in. `options` is a list of [value, label].
// `compact` draws it as a small text button (for a toolbar); its list is then wider than the button.
export function Select({ id, value, options, onChange, label, placeholder = 'Choose', compact }) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null);
  const btn = useRef(null), list = useRef(null);
  const cur = options.find((o) => o[0] === value);
  useEffect(() => {
    if (!open) return undefined;
    const r = btn.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 16, above = r.top - 16;
    const up = below < 200 && above > below;     // open upwards when there is little room underneath
    const w = Math.max(r.width, 200);
    setBox({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)), width: w, maxHeight: Math.max(120, Math.min(336, up ? above : below)), ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
    const close = () => setOpen(false);
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const onScroll = (e) => { if (!list.current || !list.current.contains(e.target)) close(); };
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => { document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', close); window.removeEventListener('scroll', onScroll, true); };
  }, [open]);
  return html`<div class=${'select' + (open ? ' open' : '') + (compact ? ' compact' : '')}>
    <button type="button" ref=${btn} id=${id} data-value=${value} class="selectbtn" aria-haspopup="listbox" aria-expanded=${open} aria-label=${label} onClick=${() => setOpen(!open)}>
      <span class=${cur ? '' : 'dim'}>${cur ? cur[1] : placeholder}</span><${Icon} name="down" size=${16} stroke=${2} /></button>
    ${open && box && html`<${Layer}>
      <div class="selectveil" onClick=${() => setOpen(false)}></div>
      <div class="selectlist" role="listbox" aria-label=${label} ref=${list} style=${box}>
        ${options.map(([v, text]) => html`<button type="button" role="option" aria-selected=${v === value} class=${'selectopt' + (v === value ? ' on' : '')} onClick=${() => { onChange(v); setOpen(false); }}>
          <span>${text}</span>${v === value && html`<${Icon} name="check" size=${16} stroke=${2.25} />`}</button>`)}
      </div>
    <//>`}
  </div>`;
}

// A button that asks for a second tap before doing something destructive.
export function ConfirmButton({ label, confirmLabel, onConfirm, cls = 'btn danger' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return undefined; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return html`<button type="button" class=${cls} onClick=${() => (armed ? onConfirm() : setArmed(true))}>${armed ? confirmLabel : label}</button>`;
}
