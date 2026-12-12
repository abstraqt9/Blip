// Small shared pieces: icons, the transaction row, charts, and sheet chrome.

import { html, useState, useEffect } from '../vendor/htm-preact.js';
import * as S from './store.js';
import * as F from './format.js';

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
  back: 'M21 5H9l-6 7 6 7h12zM16 9.5l-5 5M11 9.5l5 5',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  food: 'M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1.5-3 4-3 7h3v11',
  transport: 'M5 16V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v8M5 16h14M5 16v3M19 16v3M5 11h14M8.5 13.5h.01M15.5 13.5h.01',
  shopping: 'M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2',
  subscriptions: 'M4 12a8 8 0 0 1 14-5l2 2M20 5v4h-4M20 12a8 8 0 0 1-14 5l-2-2M4 19v-4h4',
  entertainment: 'M5 5h14v14H5zM10 9l5 3-5 3z',
  health: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  income: 'M17 7 7 17M7 9v8h8',
  transfer: 'M4 8h14l-3-3M20 16H6l3 3',
  dot: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
};

export function Icon({ name, size = 20, stroke = 1.75 }) {
  return html`<svg aria-hidden="true" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width=${stroke} stroke-linecap="round" stroke-linejoin="round"><path d=${PATHS[name] || PATHS.dot} /></svg>`;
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

export function TxRow({ t, onOpen }) {
  const v = txView(t);
  return html`<button class="row tx" onClick=${() => onOpen(t)}>
    <span class="tile" style=${{ color: v.color }}><${Icon} name=${v.icon} size=${18} /></span>
    <span class="grow"><span class="title">${v.title}</span><span class="meta">${v.meta}</span></span>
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

export function Donut({ parts, total, label }) {
  const R = 52, C = 2 * Math.PI * R;
  let offset = 0;
  const desc = parts.map((p) => `${p.name} ${Math.round((p.value / (total || 1)) * 100)} percent`).join(', ');
  return html`<div class="donut">
    <svg role="img" aria-label=${'Spending by category: ' + (desc || 'nothing yet')} width="132" height="132" viewBox="0 0 132 132" fill="none" stroke-width="16">
      <circle cx="66" cy="66" r=${R} stroke="var(--line)" />
      <g transform="rotate(-90 66 66)">
        ${parts.map((p) => {
          const len = (p.value / (total || 1)) * C;
          const el = html`<circle cx="66" cy="66" r=${R} stroke=${p.color} stroke-dasharray=${`${Math.max(0, len - 2)} ${C}`} stroke-dashoffset=${-offset} />`;
          offset += len;
          return el;
        })}
      </g>
    </svg>
    <div class="center"><span class="meta">${label}</span><span class="num">${F.rupees(total)}</span></div>
  </div>`;
}

// Two lines on one zero-based scale: total net worth and the part held in dollars.
export function LineChart({ series, height = 200, labels = true }) {
  if (series.length < 2) return html`<p class="meta">A trend appears once there are two months of data.</p>`;
  const W = 600, H = 200;
  const max = Math.max(...series.map((s) => s.total)) * 1.08 || 1;
  const x = (i) => ((i + 0.5) * W) / series.length;
  const y = (v) => H - (Math.max(0, v) / max) * H;
  const path = (key) => series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s[key]).toFixed(1)}`).join('');
  const area = (key) => `${path(key)}L${x(series.length - 1).toFixed(1)} ${H}L${x(0).toFixed(1)} ${H}Z`;
  const step = max > 600000 ? 200000 : max > 250000 ? 100000 : 50000;
  const grid = [];
  for (let v = step; v < max; v += step) grid.push(v);
  const first = series[0], last = series[series.length - 1];
  return html`<div class="linechart">
    <div class="plot" style=${{ height: height + 'px' }}>
      <svg role="img" aria-label=${`Net worth went from ${F.compactRupees(first.total)} in ${F.monthLabel(first.month)} to ${F.compactRupees(last.total)} in ${F.monthLabel(last.month)}`}
        width="100%" height=${height} viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" fill="none">
        ${grid.map((v) => html`<path d=${`M0 ${y(v).toFixed(1)}H${W}`} stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke" />`)}
        <path d=${area('total')} fill="var(--accent)" fill-opacity="0.1" />
        <path d=${area('usdInInr')} fill="var(--usd)" fill-opacity="0.18" />
        <path d=${path('total')} stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
        <path d=${path('usdInInr')} stroke="var(--usd)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
      </svg>
      ${labels && grid.map((v) => html`<span class="gridlabel" style=${{ top: `calc(${(y(v) / H) * 100}% - 16px)` }}>${F.compactRupees(v)}</span>`)}
    </div>
    ${labels && html`<div class="xlabels" style=${{ gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` }}>
      ${series.map((s, i) => html`<span class=${i === series.length - 1 ? 'now' : ''}>${F.monthShort(s.month)}</span>`)}
    </div>`}
  </div>`;
}

export function Sparkline({ series }) {
  if (series.length < 2) return null;
  const W = 96, H = 44;
  const vals = series.map((s) => s.total);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const pts = vals.map((v, i) => [4 + (i * (W - 8)) / (vals.length - 1), H - 4 - ((v - lo) / span) * (H - 8)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  const end = pts[pts.length - 1];
  return html`<svg aria-hidden="true" width=${W} height=${H} viewBox="0 0 ${W} ${H}" fill="none">
    <path d=${d} stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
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
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return html`<button type="button" class=${cls} onClick=${() => (armed ? onConfirm() : setArmed(true))}>${armed ? confirmLabel : label}</button>`;
}
