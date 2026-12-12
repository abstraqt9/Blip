// Shared pieces: icons, the transaction row, charts and small widgets, sheet chrome.

import { html, useState, useEffect } from '../vendor/htm-preact.js';
import * as S from './store.js';
import * as F from './format.js';
import { isFresh } from './motion.js';

const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  plus: 'M12 5v14M5 12h14',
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
  dot: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
};

export function Icon({ name, size = 20, stroke = 1.75 }) {
  return html`<svg aria-hidden="true" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width=${stroke} stroke-linecap="round" stroke-linejoin="round"><path d=${PATHS[name] || PATHS.dot} /></svg>`;
}

// The picture for an account or category: its emoji, or a plain glyph if it has none.
export function Glyph({ row, fallback = 'dot', size = 36 }) {
  const cls = 'tile' + (size < 36 ? ' sm' : size > 36 ? ' lg' : '');
  return row && row.icon
    ? html`<span class=${cls + ' emoji'} aria-hidden="true">${row.icon}</span>`
    : html`<span class=${cls} style=${{ color: (row && row.color) || 'var(--muted)' }}><${Icon} name=${fallback} size=${size < 36 ? 15 : 18} /></span>`;
}

// The brand mark: a dot sending out a ring, like a blip on a radar.
export function Mark({ size = 28 }) {
  return html`<svg class="mark" aria-hidden="true" width=${size} height=${size} viewBox="0 0 64 64" fill="none">
    <circle class="ring2" cx="32" cy="32" r="25" stroke="var(--accent)" stroke-width="3" opacity="0.25" />
    <circle class="ring1" cx="32" cy="32" r="16" stroke="var(--accent)" stroke-width="4" opacity="0.6" />
    <circle cx="32" cy="32" r="7.5" fill="var(--accent)" />
  </svg>`;
}

// Everything a list row needs to show one transaction.
export function txView(t) {
  const acc = S.account(t.account);
  const accName = acc ? acc.name : t.account;
  const foreign = t.currency === 'USD';
  const approx = foreign ? '≈ ' + F.rupees(S.toInr(t.amount, 'USD', S.dayKey(t.ts))) : '';
  if (t.type === 'expense' || t.type === 'income') {
    const c = S.category(t.category);
    const sub = t.subcategory && S.subcategory(t.category, t.subcategory);
    const path = [c ? c.name : 'Uncategorised', sub ? sub.name : ''].filter(Boolean).join(' › ');
    return {
      title: t.note || (sub ? sub.name : c ? c.name : 'Transaction'),
      meta: `${path} · ${accName}`,
      amount: F.money(t.type === 'expense' ? -t.amount : t.amount, t.currency, { sign: 'always' }),
      sub: approx,
      positive: t.type === 'income',
      emoji: (sub && sub.icon) || (c && c.icon) || '',
      color: t.type === 'income' ? 'var(--accent)' : (c && c.color) || 'var(--muted)',
      icon: t.type === 'income' ? 'income' : (PATHS[t.category] ? t.category : 'dot'),
    };
  }
  const d = S.describe(t);
  const to = S.account(t.to_account);
  const cross = to && acc && to.currency !== acc.currency;
  if (d.kind === 'people') {
    const other = d.person.id === t.account ? to : acc;
    return {
      title: d.label, meta: [t.note, other ? other.name : ''].filter(Boolean).join(' · '),
      amount: F.money(t.amount, t.currency), sub: 'not spending', positive: false, color: 'var(--muted)', icon: 'people',
    };
  }
  return {
    title: d.label, meta: t.note || 'Transfer',
    amount: F.money(t.amount, t.currency), sub: cross ? '→ ' + F.money(Number(t.to_amount), to.currency) : '',
    positive: false, color: 'var(--muted)', icon: 'transfer',
  };
}

export function TxRow({ t, onOpen, time }) {
  const v = txView(t);
  return html`<button class=${'row tx' + (isFresh(t.id) ? ' fresh' : '')} onClick=${() => onOpen(t)}>
    ${v.emoji ? html`<span class="tile emoji" aria-hidden="true">${v.emoji}</span>` : html`<span class="tile" style=${{ color: v.color }}><${Icon} name=${v.icon} size=${18} /></span>`}
    <span class="grow"><span class="title">${v.title}</span><span class="meta">${time ? F.timeLabel(t.ts) + ' · ' : ''}${v.meta}</span></span>
    <span class="amt"><span class=${'title' + (v.positive ? ' pos' : '')}>${v.amount}</span>${v.sub && html`<span class="meta">${v.sub}</span>`}</span>
  </button>`;
}

export function Seg({ options, value, onPick, small }) {
  return html`<div class=${'seg' + (small ? ' small' : '')} style=${{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    ${options.map(([id, label, href]) => href
      ? html`<a href=${href} class=${value === id ? 'on' : ''} aria-current=${value === id ? 'page' : null}>${label}</a>`
      : html`<button type="button" class=${value === id ? 'on' : ''} aria-pressed=${value === id} onClick=${() => onPick(id)}>${label}</button>`)}
  </div>`;
}

export function MonthNav({ month, onChange }) {
  const atNow = month >= S.currentMonth();
  return html`<div class="monthnav">
    <button type="button" class="iconbtn ghost" aria-label="Previous month" onClick=${() => onChange(S.shiftMonth(month, -1))}><${Icon} name="left" size=${18} stroke=${2} /></button>
    <span class="strong">${F.monthLabel(month)}</span>
    <button type="button" class="iconbtn ghost" aria-label="Next month" disabled=${atNow} onClick=${() => onChange(S.shiftMonth(month, 1))}><${Icon} name="right" size=${18} stroke=${2} /></button>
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
    <div class="center"><span class="meta">${label}</span><span class="num">${F.rupees(total)}</span></div>
  </div>`;
}

// Vertical bars with labels. `pick` makes them buttons; `on` marks one.
export function Columns({ items, on, pick, height = 84, label }) {
  const max = Math.max(...items.map((x) => x.value), 1);
  return html`<div class="columns" role=${pick ? null : 'img'} aria-label=${pick ? null : `${label}: ${items.map((x) => `${x.label} ${F.compactRupees(x.value)}`).join(', ')}`}
    style=${{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
    ${items.map((x, i) => {
      const bar = html`<span class="colbar" style=${{ height: height + 'px' }}><i style=${{ height: Math.max(3, (x.value / max) * 100) + '%', animationDelay: i * 35 + 'ms' }}></i></span><span class="collabel">${x.label}</span>`;
      const cls = 'col' + (on === i ? ' on' : '') + (x.dim ? ' dim' : '');
      return pick
        ? html`<button type="button" class=${cls} aria-pressed=${on === i} aria-label=${`${x.name || x.label}: ${F.rupees(x.value)}`} onClick=${() => pick(i)}>${bar}</button>`
        : html`<div class=${cls}>${bar}</div>`;
    })}
  </div>`;
}

// Two bars per period, side by side: money in and money out.
export function PairColumns({ items, on, pick, height = 84 }) {
  const max = Math.max(...items.map((x) => Math.max(x.a, x.b)), 1);
  return html`<div class="columns" style=${{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
    ${items.map((x, i) => html`<button type="button" class=${'col' + (on === i ? ' on' : '')} aria-pressed=${on === i}
      aria-label=${`${x.name}: in ${F.rupees(x.a)}, out ${F.rupees(x.b)}`} onClick=${() => pick(i)}>
      <span class="colbar pair" style=${{ height: height + 'px' }}>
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

// Two lines on one zero-based scale: total net worth and the part held in dollars.
export function LineChart({ series, height = 200 }) {
  const [sel, setSel] = useState(series.length - 1);
  if (series.length < 2) return html`<p class="meta">A trend appears once there are two months of data.</p>`;
  const i = Math.min(sel, series.length - 1);
  const W = 600, H = 200;
  const max = Math.max(...series.map((s) => s.total)) * 1.08 || 1;
  const x = (k) => ((k + 0.5) * W) / series.length;
  const y = (v) => H - (Math.max(0, v) / max) * H;
  const path = (key) => series.map((s, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(s[key]).toFixed(1)}`).join('');
  const area = (key) => `${path(key)}L${x(series.length - 1).toFixed(1)} ${H}L${x(0).toFixed(1)} ${H}Z`;
  const step = max > 600000 ? 200000 : max > 250000 ? 100000 : 50000;
  const grid = [];
  for (let v = step; v < max; v += step) grid.push(v);
  const first = series[0], last = series[series.length - 1], cur = series[i];
  const left = ((i + 0.5) / series.length) * 100 + '%';
  return html`<div class="linechart">
    <div class="readout"><span class="strong">${F.monthLabel(cur.month)}</span><span><i class="dot" style=${{ background: 'var(--accent)' }}></i>${F.rupees(cur.total)}</span><span><i class="dot" style=${{ background: 'var(--usd)' }}></i>${F.rupees(cur.usdInInr)} in USD</span></div>
    <div class="plot" style=${{ height: height + 'px' }}>
      <svg class="wipe" role="img" aria-label=${`Net worth went from ${F.compactRupees(first.total)} in ${F.monthLabel(first.month)} to ${F.compactRupees(last.total)} in ${F.monthLabel(last.month)}`}
        width="100%" height=${height} viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" fill="none">
        ${grid.map((v) => html`<path d=${`M0 ${y(v).toFixed(1)}H${W}`} stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke" />`)}
        <path d=${area('total')} fill="var(--accent)" fill-opacity="0.1" />
        <path d=${area('usdInInr')} fill="var(--usd)" fill-opacity="0.18" />
        <path d=${path('total')} stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
        <path d=${path('usdInInr')} stroke="var(--usd)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
      </svg>
      ${grid.map((v) => html`<span class="gridlabel" style=${{ top: `calc(${(y(v) / H) * 100}% - 16px)` }}>${F.compactRupees(v)}</span>`)}
      <span class="marker" style=${{ left }}></span>
      <span class="markdot" style=${{ left, top: (y(cur.total) / H) * 100 + '%', background: 'var(--accent)' }}></span>
      <span class="markdot" style=${{ left, top: (y(cur.usdInInr) / H) * 100 + '%', background: 'var(--usd)' }}></span>
      <div class="hits" style=${{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
        ${series.map((s, k) => html`<button type="button" aria-label=${`${F.monthLabel(s.month)}: ${F.rupees(s.total)}`} aria-pressed=${k === i} onClick=${() => setSel(k)} onMouseEnter=${() => setSel(k)} onFocus=${() => setSel(k)}></button>`)}
      </div>
    </div>
    <div class="xlabels" style=${{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
      ${series.map((s, k) => html`<span class=${k === i ? 'now' : ''}>${series.length > 8 ? F.monthShort(s.month).slice(0, 1) : F.monthShort(s.month)}</span>`)}
    </div>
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
export function Sheet({ title, onClose, children, action }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return html`<div class="scrim" onClick=${(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div class="sheet" role="dialog" aria-modal="true" aria-label=${title}>
      <div class="sheethead">
        <button type="button" class="iconbtn" aria-label="Close" onClick=${onClose}><${Icon} name="close" /></button>
        <h2>${title}</h2>
        <span class="sheetaction">${action}</span>
      </div>
      ${children}
    </div>
  </div>`;
}

// A button that asks for a second tap before doing something destructive.
export function ConfirmButton({ label, confirmLabel, onConfirm, cls = 'btn danger' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return undefined; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return html`<button type="button" class=${cls} onClick=${() => (armed ? onConfirm() : setArmed(true))}>${armed ? confirmLabel : label}</button>`;
}
