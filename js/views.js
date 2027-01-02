// The screens. Each reads derived numbers from the store and renders them.

import { html, useState, useEffect, useLayoutEffect, useRef } from '../vendor/htm-preact.js';
import * as S from './store.js';
import * as F from './format.js';
import { Icon, NavIcon, Glyph, Mark, TxRow, txView, MARKS, Seg, Select, MonthNav, Bar, StackBar, Ring, Donut, Columns, More, PairColumns, Heatmap, MiniMonths, ScrubChart, PaceChart, Sparkline, Sheet, ConfirmButton, SubIcon, ico, iconed, isPic, hasIcon, firstIcon, DEFAULT_PIC } from './components.js';
import { PICS } from './pack.js';
import { Num, reduced, toast } from './motion.js';
import { newDraft, WhenPicker } from './txsheet.js';
import * as Sync from './sync.js';
import * as I from './insights.js';
import * as V from './voice.js';
import * as Rates from './rates.js';

const Header = ({ title, sub, back, children }) => html`<header class="viewhead">
  ${back && html`<a class="iconbtn" href=${back} aria-label="Back"><${Icon} name="left" stroke=${2} /></a>`}
  <div class="grow">${sub && html`<div class="meta subline">${sub}</div>`}<h1>${title}</h1></div>
  <div class="actions">${children}</div>
</header>`;

const CardHead = ({ title, href, link, children }) => html`<div class="cardhead"><h2>${title}</h2>${children}${href && html`<a class="more" href=${href}>${link || 'More'}<${Icon} name="right" size=${14} stroke=${2} /></a>`}</div>`;

// Where spending stands against a budget on this day of the month.
function pace(month, spent, budget) {
  if (month !== S.currentMonth() || !budget) return null;
  const share = new Date().getDate() / S.daysInMonth(month);
  const diff = spent - budget * share;
  return { share, diff, text: Math.abs(diff) < 1 ? 'On pace' : `${F.rupees(Math.abs(diff))} ${diff > 0 ? 'over' : 'under'} pace` };
}

// A change against an earlier figure, as an arrow and a percentage. For spending, up is bad.
function Delta({ now, before, goodWhenUp }) {
  if (!(before > 0)) return null;
  const d = (now - before) / before;
  if (Math.abs(d) < 0.005) return html`<span class="delta">same</span>`;
  const up = d > 0;
  // From next to nothing, a percentage is noise ("up 1229072%"): say what it was instead.
  if (d > 9.99) return html`<span class=${'delta ' + (goodWhenUp ? 'good' : 'bad')}><${Icon} name="up" size=${12} stroke=${2.25} />from ${F.rupees(before)}</span>`;
  return html`<span class=${'delta ' + (up === !!goodWhenUp ? 'good' : 'bad')}><${Icon} name=${up ? 'up' : 'fall'} size=${12} stroke=${2.25} />${F.percent(Math.abs(d))}</span>`;
}

// One line on where the data stands; tapping it syncs, or signs in if the pass ran out.
export function SyncPill() {
  if (S.mode() !== 'real') return html`<a class="pill" href="#prefs"><i class="dot" style=${{ background: 'var(--warn)' }}></i>Sample data · not saved to a Sheet</a>`;
  if (!Sync.linked()) return html`<a class="pill act" href="#prefs"><i class="dot" style=${{ background: 'var(--warn)' }}></i>On this device only · connect your Sheet</a>`;
  const st = Sync.status();
  const n = S.pendingCount();
  const waiting = n ? `${F.count(n, 'change')} to upload` : '';
  if (st.phase === 'syncing') return html`<span class="pill"><i class="dot live" style=${{ background: 'var(--usd)' }}></i>Syncing…</span>`;
  if (st.phase === 'key') return html`<a class="pill act" href="#prefs"><i class="dot" style=${{ background: 'var(--warn)' }}></i>Password not accepted${waiting && ' · ' + waiting}</a>`;
  if (st.phase === 'offline') return html`<button type="button" class="pill" onClick=${() => Sync.sync()}><i class="dot" style=${{ background: 'var(--dim)' }}></i>Offline${waiting && ' · ' + waiting}</button>`;
  if (st.phase === 'error') return html`<a class="pill" href="#prefs"><i class="dot" style=${{ background: 'var(--warn)' }}></i>Sync problem · see Preferences</a>`;
  const last = S.syncMeta().lastSyncAt;
  return html`<button type="button" class="pill" onClick=${() => Sync.sync()}><i class="dot" style=${{ background: 'var(--accent)' }}></i>${waiting || (last ? 'Synced ' + F.timeLabel(last) : 'Not synced yet')}</button>`;
}

// Short facts worked out from this month's ledger.
// Four figures for Home, few enough to sit on one row in a medium window. The priciest weekday
// and the busiest time of day were here too; they have their own cards on Insights > Spending.
function highlights(month) {
  const out = [];
  const stats = S.monthStats(month);
  const big = S.largestExpense(month);
  if (big) out.push({ k: 'Biggest expense', v: F.rupees(big.value), d: `${txView(big.t).title} · ${F.shortDate(big.t.ts)}` });
  if (stats.income > 0) out.push({ k: 'Savings rate', v: F.percent(Math.max(0, stats.income - stats.spent) / stats.income), d: `${F.rupees(stats.income - stats.spent)} kept of ${F.rupees(stats.income)}${stats.costs > 0 ? ' after costs' : ''}` });
  const days = S.monthDays(month).filter((d) => !d.future);
  if (days.length) out.push({ k: 'No-spend days', v: String(days.filter((d) => d.spent === 0).length), d: `of ${days.length} days so far` });
  const freq = new Map();
  for (const t of S.transactions()) {
    if (t.type !== 'expense' || S.monthKey(t.ts) !== month) continue;
    const key = t.category + '/' + t.subcategory;
    const e = freq.get(key) || { t, n: 0, total: 0 };
    e.n++; e.total += S.toInr(t.amount, t.currency, S.dayKey(t.ts));
    freq.set(key, e);
  }
  const top = [...freq.values()].sort((a, b) => b.n - a.n)[0];
  if (top) {
    const c = S.category(top.t.category), s = top.t.subcategory && S.subcategory(top.t.category, top.t.subcategory);
    out.push({ k: 'Most frequent', v: (s || c || { name: 'Other' }).name, d: `${F.count(top.n, 'time')} · ${F.rupees(top.total)}` });
  }
  return out;
}

// Where to break a line of tiles into rows. `needs` is the width each tile's text needs. Uses as few
// rows as will hold every tile at that width, and of the ways to do that, the one whose fullest row
// is least full, so the rows come out as even as the text allows. Returns the indexes that start a new row.
function tileRows(needs, room, gap) {
  const n = needs.length;
  const upto = [0];
  for (const w of needs) upto.push(upto[upto.length - 1] + w);
  const span = (i, j) => upto[j] - upto[i] + gap * (j - i - 1);   // width of tiles i..j-1 side by side
  let best = [null, Array.from({ length: n + 1 }, (_, j) => ({ w: j ? span(0, j) : 0, cut: [] }))];
  for (let rows = 1; rows <= n; rows++) {
    const now = best[rows];
    if (now[n].w <= room || rows === n) return now[n].cut;
    const next = Array.from({ length: n + 1 }, () => ({ w: Infinity, cut: [] }));
    for (let j = rows + 1; j <= n; j++) {
      for (let i = rows; i < j; i++) {                              // the last row holds tiles i..j-1
        const w = Math.max(now[i].w, span(i, j));
        if (w < next[j].w) next[j] = { w, cut: [...now[i].cut, i] };
      }
    }
    best[rows + 1] = next;
  }
  return [];
}

// A row of small tiles. On a phone it scrolls sideways. On a wide screen it stays on one row for as
// long as every tile's text fits; when it cannot, it takes a second row and shares the tiles between
// the rows as evenly as their text allows. Each tile is as narrow as its text, and the tiles of a row
// share what is left over, so no single tile is stretched to fill the row.
function Tiles({ children }) {
  const box = useRef(null);
  const [cuts, setCuts] = useState('');
  const tiles = [].concat(children).flat(Infinity).filter(Boolean);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => {
      const kids = [...el.querySelectorAll(':scope > .mini')];
      if (!kids.length || getComputedStyle(el).flexWrap !== 'wrap') return;     // the phone layout scrolls instead
      const needs = kids.map((k) => { const keep = k.style.cssText; k.style.flex = '0 0 auto'; k.style.width = 'max-content'; const w = Math.ceil(k.getBoundingClientRect().width); k.style.cssText = keep; return w; });
      const next = tileRows(needs, el.clientWidth, 10).join(',');
      setCuts((old) => (old === next ? old : next));
    };
    fit();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    if (watch) watch.observe(el);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);   // widths change once the typeface arrives
    return () => { if (watch) watch.disconnect(); };
  });
  const starts = new Set(cuts ? cuts.split(',').map(Number) : []);
  return html`<div class="scroller" ref=${box}>${tiles.map((t, i) => (starts.has(i) ? [html`<i class="rowbreak" aria-hidden="true"></i>`, t] : t))}</div>`;
}

// ---- Home: what Blip noticed, the budget, goals ---------------------------

const TONE = { warn: 'Heads up', good: 'Good news', note: 'Worth a look' };

// The top card: one notice at a time, most important first. "Got it" clears it for good.
// Talking to Claude. The app cannot call Claude, so this is a link: the address of the Claude
// project or chat that reads the Sheet, which the owner pastes once in Preferences. Until then
// it leads there. (It replaced a button that left a request in the Sheet for Claude's next run:
// nothing made that run happen, so a question could wait for ever.)
export const claudeLink = () => { const v = String(S.pref('claude') || '').trim(); return /^(https:\/\/|claude:\/\/)\S+$/i.test(v) ? v : ''; };
function AskLine({ bare }) {
  const link = claudeLink(), last = !bare && S.lastClaudeNote();
  return html`<div class=${'askline' + (bare ? ' bare' : '')}>
    <a class="more plain" id=${bare ? 'talk-quiet' : 'talk'} href=${link || '#prefs'} target=${link ? '_blank' : null} rel=${link ? 'noopener' : null}><${Icon} name="chat" size=${14} stroke=${2} />Talk to Claude</a>
    ${last && html`<span>Claude last wrote ${F.shortDate(last)}</span>`}
  </div>`;
}

// With nothing to report there is no notice card: what it offered sits beside the mood line.
function QuietActions() {
  const cleared = S.ackedCount();
  return html`<span class="moodacts">
    ${cleared > 0 && html`<button type="button" class="more plain" onClick=${() => S.unackAll()}>Show cleared notes</button>`}
    <${AskLine} bare />
  </span>`;
}

function NoticeCard({ ui }) {
  const list = I.openNotices();
  const [at, setAt] = useState(0);
  const foot = html`<${AskLine} />`;
  const i = Math.max(0, Math.min(at, list.length - 1));
  const n = list[i];
  const cleared = S.ackedCount();
  // Nothing to report: no card at all. Home's mood line says so and carries the two actions (QuietActions).
  if (!n) return null;
  return html`<section class=${'card big span2 notice t-' + n.tone} aria-live="polite">
    <div class="cardhead">
      <h2 class="brandline"><${Mark} size=${18} />Blip noticed</h2>
      ${list.length > 1 && html`<div class="pager">
        <button type="button" class="iconbtn ghost sm" aria-label="Previous note" disabled=${i === 0} onClick=${() => setAt(i - 1)}><${Icon} name="left" size=${16} stroke=${2} /></button>
        <span class="meta">${i + 1} of ${list.length}</span>
        <button type="button" class="iconbtn ghost sm" aria-label="Next note" disabled=${i === list.length - 1} onClick=${() => setAt(i + 1)}><${Icon} name="right" size=${16} stroke=${2} /></button>
      </div>`}
    </div>
    <div class="noticebody" key=${n.id}>
      <span class="tone">${hasIcon(n.icon) && html`<span aria-hidden="true">${ico(n.icon)}</span>`}${n.by === 'claude' ? 'From Claude' : TONE[n.tone]} · ${n.tag}</span>
      <h3>${n.title}</h3>
      <p class="body">${n.body}</p>
      ${n.facts.length > 0 && html`<div class="facts">${n.facts.map(([k, v]) => html`<div class="stack"><span class="meta">${k}</span><span class="strong">${v}</span></div>`)}</div>`}
    </div>
    <div class="actions">
      <button type="button" class="btn primary" onClick=${() => { if (n.note) S.ackNote(n.note); else { (n.acks || []).forEach((id) => S.ack(id)); S.ack(n.id); } setAt(Math.min(i, list.length - 2)); }}><${Icon} name="check" size=${16} stroke=${2.25} />Got it</button>
      ${n.review ? html`<button type="button" class="btn" onClick=${() => ui.review()}>Check them</button>`
        : n.leaveOut ? html`<button type="button" class="btn" onClick=${() => { S.setInBudget(n.leaveOut, 'out'); S.ack(n.id); toast('Left out of this month\'s budget', 'Still counted as spending. Undo it from the entry\'s "More details".'); setAt(Math.min(i, list.length - 2)); }}>Leave out of the budget</button>`
        : n.q ? html`<button type="button" class="btn" onClick=${() => ui.search(n.q)}>See the expenses</button>`
        : n.href && n.href !== '#home' ? html`<a class="btn" href=${n.href}>${n.href === '#wallet' ? 'Open pots' : n.href === '#repeats' ? 'Open repeats' : 'Open budgets'}</a>` : null}
    </div>
    ${foot}
  </section>`;
}

// This month's budget: what is left, the pace, and the limits (goals that cap a month) closest to being used up.
function BudgetCard({ month, stats }) {
  const monthName = F.monthLabel(month).split(' ')[0];
  const budget = S.budgetFor('*');
  const spent = stats.budgeted;   // one-offs left out of the budget are not counted here
  const p = pace(month, spent, budget);
  const dom = new Date().getDate();
  const daysLeft = S.daysInMonth(month) - dom + 1;
  const left = budget - spent;
  const tight = I.monthLimits(month).sort((a, b) => b.spent / b.limit - a.spent / a.limit).slice(0, 3);
  // With no limits set, the card says where the budget went instead: its largest entries this month.
  const worth = (t) => S.toInr(t.amount, t.currency, S.dayKey(t.ts));
  const largest = tight.length ? [] : S.transactions().filter((t) => t.type === 'expense' && S.monthKey(t.ts) === month && S.inBudget(t)).sort((a, b) => worth(b) - worth(a)).slice(0, 3);
  return html`<a class="card budgetcard" href="#budgets">
    <${CardHead} title=${monthName + ' budget'}><span class="more">Budgets<${Icon} name="right" size=${14} stroke=${2} /></span><//>
    ${budget > 0 ? html`
      <div class="between end">
        <div class="stack"><${Num} cls=${'num xl' + (left < 0 ? ' warn' : '')} value=${Math.abs(left)} fmt=${F.rupees} /><span class="meta">${left < 0 ? 'over' : 'left of'} ${F.rupees(budget)}</span></div>
        <div class="stack right"><span class=${'strong ' + (left > 0 ? 'pos' : 'warn')}>${F.rupees(Math.max(0, left) / daysLeft)}</span><span class="meta">a day for ${F.count(daysLeft, 'day')}</span></div>
      </div>
      <${Bar} used=${spent} total=${budget} pace=${p && p.share} warn=${left < 0} />
      <div class="between"><span class="meta">${F.rupees(spent)} spent${stats.outside > 0 ? ` · ${F.rupees(stats.outside)} left out` : ''}</span>${p && html`<span class=${p.diff > 0 ? 'warn small' : 'pos small'}>${p.text}</span>`}</div>
      ${largest.length > 0 && html`<div class="tightrows" id="budget-largest">
        <span class="tiny dim">Largest this month</span>
        ${largest.map((t) => { const x = txView(t); return html`<div class="toprow"><span class="tname"><span aria-hidden="true">${ico(x.emoji, '·')}</span>${x.title}</span><span class="tval">${F.rupees(worth(t))}</span></div>`; })}
      </div>`}
      ${tight.length > 0 && html`<div class="tightrows">${tight.map((t) => html`<div class="tightrow">
        <span class="tname"><span aria-hidden="true">${ico(t.icon)}</span>${t.label}</span>
        <${Bar} used=${t.spent} total=${t.limit} warn=${t.spent > t.limit} />
        <span class=${'tval' + (t.spent > t.limit ? ' warn' : '')}>${F.percent(t.spent / t.limit)}</span>
      </div>`)}</div>`}`
    : html`<p class="meta">No monthly budget yet. Set one to see what is left to spend and how much a day keeps you inside it.</p><span class="strip quiet"><span>Set a budget</span><${Icon} name="right" size=${16} stroke=${2} /></span>`}
  </a>`;
}

const STATE_WORD = { ahead: 'On track', level: 'Holding', behind: 'Slipping' };
const EARN_WORD = { ahead: 'Reached', level: 'In progress', behind: 'Behind' };
const stateWord = (st) => (st.earn ? EARN_WORD : STATE_WORD)[st.state];

// Goals in the owner's own words, each with how it is going right now.
function GoalsCard({ onAdd, onOpen }) {
  const goals = S.goals();
  return html`<section class="card goals">
    <${CardHead} title="Goals"><button type="button" class="more plain" onClick=${onAdd}><${Icon} name="plus" size=${14} stroke=${2.25} />Add a goal</button><//>
    ${goals.length === 0 && html`<p class="meta">Write a goal the way you would say it, like "spend less on coffee" or "under ₹150 on most weekdays". Blip keeps score against what you actually do.</p>`}
    <div class="rows">
      ${goals.map((g) => { const st = I.goalStatus(g); return html`<button type="button" class=${'goalrow ' + st.state} onClick=${() => onOpen(g)}>
        <span class="between"><span class="title">${g.text}</span><span class="state">${stateWord(st)}</span></span>
        <span class="bar"><span class="fill" style=${{ width: Math.round(st.share * 100) + '%' }}></span>${st.mark != null && html`<span class="pace" style=${{ left: Math.round(st.mark * 100) + '%' }}></span>`}</span>
        <span class="meta">${st.line}</span>
      </button>`; })}
    </div>
  </section>`;
}

const BLANK_GOAL = { text: '', kind: 'less', category: '', subcategory: '', word: '', period: 'month', limit: '', days: '', class: '' };

// Write a goal, or look at one. Typing the sentence fills in the rule; every field can be corrected.
// `preset` starts a new goal from a rule instead of a sentence (the Budgets screen adds a month's limit this way).
function GoalSheet({ goal, preset, onClose, ui }) {
  const [f, setF] = useState({ ...BLANK_GOAL, ...(preset || {}) });
  const [own, setOwn] = useState(!!preset);   // true once the owner edits the rule by hand: stop guessing
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(goal && goal.kind !== 'less' ? String(goal.limit) : '');
  if (goal) {
    const st = I.goalStatus(goal);
    const saveLimit = (e) => { e.preventDefault(); if (!(Number(limit) > 0)) return setError('Enter an amount above zero.'); S.setGoalLimit(goal, Number(limit)); onClose(); };
    return html`<${Sheet} title="Goal" onClose=${onClose}>
      <div class="form">
        <h3 class="goaltitle">${goal.text}</h3>
        <div class=${'strip quiet goalstate ' + st.state}><span>${stateWord(st)}</span><b>${st.line}</b></div>
        ${goal.kind !== 'less' && html`<form class="pair limitform" onSubmit=${saveLimit}>
          <div class="stack"><label for="goal-newlimit">${goal.kind === 'earn' ? 'Amount a month (₹)' : `Limit a ${goal.period} (₹)`}</label>
            <input id="goal-newlimit" type="number" inputmode="decimal" min="1" step="any" value=${limit} onInput=${(e) => { setError(''); setLimit(e.target.value); }} /></div>
          <button type="submit" class="btn" disabled=${Number(limit) === Number(goal.limit)}>Save amount</button>
        </form>`}
        ${error && html`<p class="error" role="alert">${error}</p>`}
        <p class="meta">${goal.kind === 'earn' ? `Met when income recorded in the month reaches ${F.rupees(goal.limit)}. Refunds and transfers between your own accounts do not count.`
          : goal.kind === 'less' ? 'Counts as on track when you spend at least 10% less than your usual by this day of the month.'
          : goal.period === 'day' ? `Counts as on track when at least 7 in 10 ${goal.days === 'weekdays' ? 'weekdays' : 'days'} stay under ${F.rupees(goal.limit)}.`
          : `Counts as on track while the ${goal.period}'s total stays under ${F.rupees(goal.limit)}.`}</p>
        <div class="stack"><span class="formlabel withinfo">What it counts<${More} id="goal-tuned" say=${goal.tuned ? `Claude checked this rule against your entries on ${F.shortDate(goal.tuned)}` : 'The app’s first reading of your sentence. Claude checks it against your entries at the next review.'} /></span>
          <p class="rule" id="goal-rule">${I.scopeFull(goal)}</p></div>
        ${ui && html`<button type="button" class="btn wide" id="goal-entries" onClick=${() => { onClose(); ui.showGoal(goal); }}><${Icon} name="list" size=${16} />See the entries it counts${goal.kind === 'cap' && goal.period === 'week' ? ' this week' : ' this month'}</button>`}
        <${ConfirmButton} label="Remove this goal" confirmLabel="Tap again to remove" onConfirm=${() => { S.archiveGoal(goal); onClose(); }} />
      </div>
    <//>`;
  }
  const set = (patch) => { setOwn(true); setF((x) => ({ ...x, ...patch })); };
  const subs = f.category ? S.subcategories(f.category).filter((x) => !x.archived) : [];
  const save = (e) => {
    e.preventDefault();
    if (!f.text.trim() && !own) return setError('Write the goal in a few words.');
    if (f.kind !== 'less' && !(Number(f.limit) > 0)) return setError(f.kind === 'earn' ? 'Enter the amount to earn in a month.' : 'Enter the limit in rupees.');
    S.addGoal({ ...f, text: f.text.trim() || I.goalText(f) }); onClose();
  };
  const scope = { category: f.category, subcategory: f.subcategory, word: f.word.trim(), class: f.class };
  const usual = f.kind === 'cap' && f.period === 'month' && (f.category || scope.word || f.class) ? I.usualMonth(scope) : null;
  const wholeMonth = f.kind === 'cap' && f.period === 'month' && !f.category && !scope.word && !f.class;
  return html`<${Sheet} title=${preset ? 'New limit' : 'New goal'} onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      <label for="goal-text">${preset ? 'In your own words (optional)' : 'Your goal, in your own words'}</label>
      <input id="goal-text" type="text" value=${f.text} placeholder=${!preset ? 'e.g. Spend less on coffee' : Number(f.limit) > 0 ? I.goalText(f) : 'Leave empty and Blip words it'} onInput=${(e) => { const text = e.target.value; setF((x) => (own ? { ...x, text } : { class: x.class || '', ...I.guessGoal(text), text })); }} />
      ${!preset && f.text.trim() && html`<p class="meta" id="goal-read">Blip reads this as: <b>${I.goalText(f)}</b>${f.kind === 'cap' && !(Number(f.limit) > 0) ? ' (no amount yet)' : ''}. Change anything below if that is not what you meant.</p>`}
      ${!preset && html`<span class="formlabel">How Blip should check it</span>
      <${Seg} small options=${[['less', 'Spend less'], ['cap', 'Stay under a limit'], ['earn', 'Earn at least']]} value=${f.kind} onPick=${(kind) => set({ kind })} />`}
      ${f.kind === 'earn' && html`<label for="goal-earn">Income in a month (₹)</label>
        <input id="goal-earn" type="number" inputmode="decimal" min="1" step="any" value=${f.limit} onInput=${(e) => set({ limit: e.target.value })} placeholder="100000" />`}
      ${f.kind === 'cap' && preset && html`<label for="goal-limit">Limit for a month (₹)</label>
        <input id="goal-limit" type="number" inputmode="decimal" min="1" step="any" value=${f.limit} onInput=${(e) => set({ limit: e.target.value })} placeholder="3000" />`}
      ${f.kind === 'cap' && !preset && html`<div class="pair">
        <div class="stack"><label for="goal-limit">Limit (₹)</label><input id="goal-limit" type="number" inputmode="decimal" min="1" step="any" value=${f.limit} onInput=${(e) => set({ limit: e.target.value })} placeholder="150" /></div>
        <div class="stack"><span class="formlabel">For each</span><${Seg} small id="goal-period" options=${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']]} value=${f.period} onPick=${(period) => set({ period })} /></div>
      </div>`}
      ${f.kind === 'cap' && f.period === 'day' && html`<span class="formlabel">Which days</span>
        <${Seg} small id="goal-days" options=${[['', 'Every day'], ['weekdays', 'Weekdays only']]} value=${f.days} onPick=${(days) => set({ days })} />`}
      ${f.kind !== 'earn' && html`<span class="formlabel">What it covers</span>
      <${Select} id="goal-cat" label="Category" value=${f.category} onChange=${(category) => set({ category, subcategory: '' })}
        options=${[['', 'All spending'], ...S.categories('expense').filter((c) => !c.archived).map((c) => [c.id, iconed(c.icon, c.name)])]} />
      ${subs.length > 0 && html`<${Select} id="goal-sub" label="Sub-category" value=${f.subcategory} onChange=${(subcategory) => set({ subcategory })}
        options=${[['', `All of ${S.category(f.category).name}`], ...subs.map((x) => [x.id, iconed(x.icon, x.name)])]} />`}
      <span class="formlabel">Needs or wants</span>
      <${Seg} small id="goal-class" options=${[['', 'Both'], ['need', 'Needs only'], ['want', 'Wants only']]} value=${f.class} onPick=${(cls) => set({ class: cls })} />
      <label for="goal-word">Only expenses mentioning (optional)</label>
      <input id="goal-word" type="text" value=${f.word} placeholder="e.g. chocolate, cocoa" onInput=${(e) => set({ word: e.target.value })} />`}
      <p class="meta">${f.kind === 'earn' ? 'Counts income entries in the month. It is only called slipping late in the month, because income arrives in lumps.' : f.kind === 'less' ? 'Compared with what you usually spend on this by the same day of the month, over the last three months.'
        : f.period === 'day' ? '"Most days" means at least 7 in 10.' : 'Checked against the running total.'}${usual != null ? (usual > 0 ? ` You have spent about ${F.rupees(usual)} a month on this over the last three months.` : ' Nothing was spent on this in the last three months.') : ''}${wholeMonth ? ' A limit on all spending for a month is the monthly budget itself: set that in Insights > Budgets instead.' : ''}</p>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <button type="submit" class="btn primary wide">${preset ? 'Add limit' : 'Add goal'}</button>
    </form>
  <//>`;
}

// ---- Home ---------------------------------------------------------------

export function Home({ ui }) {
  const cols = useCols();
  const feel = V.mood();
  const live = S.bundles().find((x) => x.from <= S.today() && S.today() <= x.to);   // a bundle happening today
  const today = S.today();
  const [weekDay, setWeekDay] = useState(today);
  const [heatDay, setHeatDay] = useState(today);
  const [flowAt, setFlowAt] = useState(5);
  const [goalSheet, setGoalSheet] = useState(null);   // null, 'new', or a goal
  const nw = S.netWorth();
  const series = S.netWorthSeries(12);
  // The trend beside the figure where the card is wide enough: every day of the last three months.
  // Its caption steps through the other spans; the screen always opens on three months.
  const [trendAt, setTrendAt] = useState(null);
  const [trendSpan, setTrendSpan] = useState(0);
  const [trendDays, trendName] = TREND_SPANS[trendSpan];
  const trend = S.netWorthDaily().filter((q) => q.day >= S.addDays(today, -trendDays));
  const trendDay = trend.length > 1 ? trend[trendAt == null ? trend.length - 1 : Math.min(trendAt, trend.length - 1)] : null;
  const month = S.currentMonth();
  const monthName = F.monthLabel(month).split(' ')[0];
  const stats = S.monthStats(month);
  const prev = series.length > 1 ? series[series.length - 2].total : nw.total;
  const delta = nw.total - prev;
  const held = nw.inr + nw.usdInInr || 1;
  const dom = new Date().getDate();

  const two = S.recentDays(14);
  const week = two.slice(7), before = two.slice(0, 7);
  const weekTotal = week.reduce((s, d) => s + d.spent, 0), beforeTotal = before.reduce((s, d) => s + d.spent, 0);
  const todayStats = S.dayStats(today);
  const picked = S.dayStats(weekDay);

  const lastThrough = S.statsThrough(S.shiftMonth(month, -1), dom);
  const cats = S.categories('expense').map((c) => ({ ...c, value: stats.byCat[c.id] || 0, before: lastThrough.byCat[c.id] || 0 })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
  const bal = S.balances(), moved = S.accountChanges();
  const heat = S.monthDays(month);
  const heatStats = S.dayStats(heatDay);
  const recent = S.transactions().slice(0, 7);
  const facts = highlights(month);
  // Accounts by broad kind, in rupees: what sits in banks, in cash, in wallets, in investments.
  // Each account has its own row on Wallet; Home only needs the shape of it.
  const groups = [['bank', 'Bank'], ['cash', 'Cash'], ['wallet', 'Wallets'], ['investment', 'Investments']].map(([kind, label]) => {
    const list = S.realAccounts().filter((a) => a.kind === kind);
    const inr = (a, x) => S.toInr(x || 0, a.currency);
    // A group shows the picture of the largest account in it that has one.
    const pictured = list.filter((a) => hasIcon(a.icon)).sort((a, b) => inr(b, bal[b.id]) - inr(a, bal[a.id]))[0];
    return { kind, label, icon: pictured ? pictured.icon : '', count: list.length, total: list.reduce((sum, a) => sum + inr(a, bal[a.id]), 0), moved: list.reduce((sum, a) => sum + inr(a, moved[a.id]), 0) };
  }).filter((g) => g.count > 0);
  const empty = S.transactions().length === 0;
  const flow = [];
  for (let i = 5; i >= 0; i--) { const m = S.shiftMonth(month, -i); const st = S.monthStats(m); flow.push({ m, label: F.monthShort(m).slice(0, 1), name: F.monthLabel(m), a: st.income, b: st.spent, earned: st.earned, costs: st.costs }); }
  const picked6 = flow[flowAt];
  const openPeople = S.people().map((p) => ({ p, owes: p.kind === 'receivable', amount: Math.abs(bal[p.id] || 0) })).filter((x) => x.amount > 0.004).sort((a, b) => b.amount - a.amount);

  const whereCard = cats.length > 0 && html`<section class="elastic card">
        <${CardHead} title="Where it went" href="#insights" link="Spending" />
        <${StackBar} parts=${cats.map((c) => ({ name: c.name, value: c.value, color: c.color }))} />
        <div class="rows spread">
          ${cats.slice(0, 6).map((c) => html`<div class="row static slim">
            <${Glyph} row=${c} size=${32} /><span class="grow"><span class="title">${c.name}</span><span class="meta">${F.percent(c.value / stats.spent)} of spending</span></span>
            <span class="amt"><span class="title">${F.rupees(c.value)}</span><${Delta} now=${c.value} before=${c.before} /></span>
          </div>`)}
        </div>
        <p class="tiny dim">Arrows compare with the same days of last month.</p>
      </section>`;
  const heatCard = !empty && html`<section class="card">
        <${CardHead} title=${monthName + ' day by day'} />
        <${Heatmap} days=${heat} selected=${heatDay} onSelect=${setHeatDay} />
        <p class="readline"><span class="strong">${heatDay === today ? 'Today' : F.dayLong(heatDay)}</span><span>${F.rupees(heatStats.spent)} · ${F.count(heatStats.count, 'expense')}</span></p>
      </section>`;
  const goalsCard = html`<${GoalsCard} onAdd=${() => setGoalSheet('new')} onOpen=${setGoalSheet} />`;
  const lentCard = openPeople.length > 0 && html`<section class="card">
        <${CardHead} title="Lent and borrowed" href="#people" link="All" />
        <div class="rows">
          ${openPeople.slice(0, 4).map((x) => html`<div class="row static slim">
            <span class=${'avatar sm' + (x.owes ? '' : ' owe')} aria-hidden="true">${x.p.name.slice(0, 1).toUpperCase()}</span>
            <span class="grow"><span class="title">${x.p.name}</span><span class="meta">${x.owes ? 'owes you' : 'you owe'}</span></span>
            <span class=${'title' + (x.owes ? '' : ' warn')}>${F.money(x.amount, x.p.currency)}</span>
          </div>`)}
        </div>
        <a class="strip quiet foot" href="#people"><span>Owed to you <b>${F.rupees(nw.owedToYou)}</b></span><span>You owe <b class="warn">${F.rupees(nw.youOwe)}</b></span></a>
      </section>`;
  const cashCard = !empty && html`<section class="elastic card">
        <${CardHead} title="Cash flow"><div class="legend"><span><i class="dot" style=${{ background: 'var(--accent)' }}></i>In</span><span><i class="dot" style=${{ background: 'var(--text)' }}></i>Out</span></div><//>
        <${PairColumns} fill items=${flow} on=${flowAt} pick=${setFlowAt} height=${92} />
        <div class="stats3 wide3">
          <div class="stack"><span class="meta withinfo">${picked6.name.split(' ')[0]} in${picked6.costs > 0 && html`<${More} id="flow-costs" say=${`${F.rupees(picked6.earned)} earned, ${F.rupees(picked6.costs)} business costs`} />`}</span><span class="strong pos nowrap">${F.rupees(picked6.a)}</span></div>
          <div class="stack"><span class="meta">Out</span><span class="strong">${F.rupees(picked6.b)}</span></div>
          <div class="stack"><span class="meta">Kept</span><span class=${'strong' + (picked6.a - picked6.b < 0 ? ' warn' : '')}>${F.rupees(picked6.a - picked6.b)}</span></div>
        </div>
      </section>`;
  const recentCard = html`<section class="recent">
        <${CardHead} title="Recent" href="#activity" link="See all" />
        ${recent.length
          ? html`<div class="card list">${recent.map((t) => html`<${TxRow} t=${t} onOpen=${ui.editTx} />`)}</div>`
          : html`<p class="empty">${S.realAccounts().length ? 'No transactions yet. Add your first with the + button.' : 'Start by adding an account in Wallet, then record your first transaction.'}</p>`}
      </section>`;
  // With nothing to report there is no notice card. On a three-column screen that would leave Today
  // alone in a row, so it joins the cards below and net worth sits beside the budget.
  const calm = !empty && I.openNotices().length === 0;
  const todayBelow = calm && cols === 3;
  const todayCard = html`<section class="card">
        <${CardHead} title="Today" href="#activity" link="Activity" />
        <div class="between end">
          <div class="stack"><${Num} cls="num xl" value=${todayStats.spent} fmt=${F.rupees} /><span class="meta">${todayStats.count ? F.count(todayStats.count, 'expense') + ' today' : 'Nothing spent yet today'}</span></div>
          <div class="stack right"><span class="strong">${F.rupees(weekTotal)}</span><span class="meta">last 7 days <${Delta} now=${weekTotal} before=${beforeTotal} /></span></div>
        </div>
        <${Columns} items=${week.map((d) => ({ label: F.weekdayLetter(d.day), name: F.dayLong(d.day), value: d.spent }))} on=${week.findIndex((d) => d.day === weekDay)} pick=${(i) => setWeekDay(week[i].day)} height=${64} fill />
        <p class="readline"><span class="strong">${weekDay === today ? 'Today' : F.dayLong(weekDay)}</span><span>${F.rupees(picked.spent)} · ${F.count(picked.count, 'expense')}</span></p>
      </section>`;
  const stack = [...(todayBelow ? [['today', todayCard, 270]] : []), ['where', whereCard, 300], ['heat', heatCard, 330], ['goals', goalsCard, 300], ['lent', lentCard, 250], ['cash', cashCard, 260], ['recent', recentCard, 400]];
  return html`<div class="view">
    <${Header} title=${F.greeting()} sub=${html`<span>${F.todayLabel()}</span><span class="pillrow"><${SyncPill} /></span>`}>
      <a class="iconbtn" href="#categories" aria-label="Categories and tags"><${NavIcon} name="categories" size=${22} /></a>
      <a class="iconbtn" href="#prefs" aria-label="Preferences"><${NavIcon} name="prefs" size=${22} /></a>
    <//>
    <div class="moodrow">
      <p class=${'moodline ' + feel.tone} key=${feel.line}><${Mark} size=${22} tone=${feel.tone} /><span>${feel.line}</span></p>
      ${calm && html`<${QuietActions} />`}
    </div>
    ${live && html`<a class="strip bundlestrip" href="#bundles"><span><span aria-hidden="true">${ico(live.icon, ico(DEFAULT_PIC.bundle))}</span> <b>${live.name}</b> · day ${S.bundleDays({ from: live.from, to: today })} of ${S.bundleDays(live)}</span><span><b>${F.rupees(S.bundleStats(live).total)}</b> so far</span><${Icon} name="right" size=${16} stroke=${2} /></a>`}

    <div class="dash">
      ${!empty && html`<${NoticeCard} ui=${ui} />`}

      <section class="card big span2 nwcard"><div class="nwgrid">
        <div class="nwside">
        <div class="split">
          <div class="stack">
            <a class="meta more" href="#networth">Net worth<${Icon} name="right" size=${14} stroke=${2} /></a>
            <${Num} cls="hero" value=${nw.total} fmt=${F.rupees} />
            <span class=${delta >= 0 ? 'pos small' : 'warn small'}>${F.rupees(delta, { sign: 'always' })} since 1 ${monthName.slice(0, 3)}</span>
          </div>
          <${Sparkline} series=${series} />
        </div>
        <div class="splitbar"><span style=${{ flex: Math.max(1, nw.inr / held * 100), background: 'var(--accent)' }}></span><span style=${{ flex: Math.max(1, nw.usdInInr / held * 100), background: 'var(--usd)' }}></span></div>
        <div class="two">
          <div class="stack"><span class="meta"><i class="dot" style=${{ background: 'var(--accent)' }}></i>Held in INR</span><span class="strong lg">${F.rupees(nw.inr)}</span></div>
          <div class="stack"><span class="meta"><i class="dot" style=${{ background: 'var(--usd)' }}></i>Held in USD</span><span class="strong lg">${F.money(nw.usd, 'USD')}</span>${S.hasRate() && html`<span class="meta dim">≈ ${F.rupees(nw.usdInInr)} at ${S.rateNow()}</span>`}</div>
        </div>
        <a class="strip" href="#people"><span>Owed to you <b>${F.rupees(nw.owedToYou)}</b></span><span>You owe <b class="warn">${F.rupees(nw.youOwe)}</b></span><${Icon} name="right" size=${16} stroke=${2} /></a>
        </div>
        ${trendDay && html`<div class="nwtrend" id="nw-trend">
          <div class="between">${trendAt == null
              ? html`<button class="meta more plain" id="nw-span" title="Change the period" onClick=${() => { setTrendSpan((trendSpan + 1) % TREND_SPANS.length); setTrendAt(null); }}>${trendName}<${Icon} name="sort" size=${13} stroke=${2} /></button>`
              : html`<span class="meta nwday">${F.dayLong(trendDay.day)}</span>`}
            ${trendAt == null ? html`<span class=${'small ' + (trendDay.total - trend[0].total >= 0 ? 'pos' : 'warn')}>${F.rupees(trendDay.total - trend[0].total, { sign: 'always' })}</span>` : html`<span class="strong">${F.rupees(trendDay.total)}</span>`}</div>
          <${ScrubChart} points=${trend.map((q) => ({ day: q.day, v: q.total }))} index=${trendAt} onScrub=${setTrendAt} onOpen=${() => { location.hash = '#networth'; }} key=${trendSpan} fit />
        </div>`}
      </div></section>

      ${!todayBelow && todayCard}

      <${BudgetCard} month=${month} stats=${stats} />

      ${facts.length > 0 && html`<section class="wide">
        <${CardHead} title="Highlights" href="#insights" link="Insights" />
        <${Tiles}>
          ${facts.map((f) => html`<div class="mini fact"><span class="meta">${f.k}</span><span class="num">${f.v}</span><span class="tiny dim">${f.d}</span></div>`)}
        <//>
      </section>`}

      ${groups.length > 0 && html`<section class="wide">
        <${CardHead} title="Accounts" href="#wallet" link="Wallet" />
        <${Tiles}>
          ${groups.map((g) => html`<a class="mini" href="#wallet" data-kind=${g.kind}>
            <span class="tile sm emoji" aria-hidden="true">${ico(g.icon)}</span>
            <span class="meta">${g.label}${g.count > 1 ? ` · ${g.count}` : ''}</span>
            <span class="strong">${F.rupees(g.total)}</span>
            <span class=${'tiny ' + (g.moved >= 0 ? 'pos' : 'warn')}>${Math.abs(g.moved) < 0.5 ? 'No change' : F.rupees(g.moved, { sign: 'always' })}</span>
          </a>`)}
        <//>
      </section>`}


    </div>
    <${Stack} cols=${cols} cards=${stack} />
    ${goalSheet && html`<${GoalSheet} goal=${goalSheet === 'new' ? null : goalSheet} ui=${ui} onClose=${() => setGoalSheet(null)} />`}
  </div>`;
}

// ---- Activity -----------------------------------------------------------

export function Activity({ ui, filters, setFilters }) {
  const [searching, setSearching] = useState(!!filters.q);
  const month = filters.month;
  // How much the screen covers: one month, the calendar year that month is in, or everything.
  const range = filters.range || 'month', year = month.slice(0, 4), thisMonth = S.currentMonth();
  const covered = S.monthsCovered();
  // Any stretch of days: this week until other dates are chosen. The arrows move it by its own length.
  const custom = range === 'custom', today0 = S.today();
  const from = filters.from || S.addDays(today0, -S.weekdayOf(today0)), to = filters.to && filters.to >= from ? filters.to : S.addDays(from, 6);
  const span = Math.round((new Date(to) - new Date(from)) / 864e5) + 1;
  const stepDays = (n) => setFilters({ from: S.addDays(from, n * span), to: S.addDays(to, n * span) });
  const monthsIn = (a, b) => { const out = []; for (let m = a.slice(0, 7); m <= b.slice(0, 7); m = S.shiftMonth(m, 1)) out.push(m); return out; };
  const months = custom ? monthsIn(from, to) : range === 'month' ? [month] : range === 'year' ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`) : covered;
  const inRange = (t) => range === 'all' || (custom ? S.dayKey(t.ts) >= from && S.dayKey(t.ts) <= to : range === 'year' ? t.ts.slice(0, 4) === year : S.monthKey(t.ts) === month);
  const goal = filters.goal ? S.goals().find((g) => g.id === filters.goal) : null;
  const stats = custom ? S.rangeStats(from, to) : months.reduce((sum, m) => { const s = S.monthStats(m); sum.income += s.income; sum.earned += s.earned; sum.costs += s.costs; sum.spent += s.spent; sum.count += s.count; sum.outsideCount += s.outsideCount; return sum; }, { income: 0, earned: 0, costs: 0, spent: 0, count: 0, outsideCount: 0 });
  const spanName = (a, b) => { const y = (d) => (d.slice(0, 4) === today0.slice(0, 4) ? '' : ' ' + d.slice(0, 4)); return a === b ? F.shortDate(a) + y(a) : `${F.shortDate(a)}${y(a) === y(b) ? '' : y(a)} to ${F.shortDate(b)}${y(b)}`; };
  const rangeName = custom ? spanName(from, to) : range === 'month' ? F.monthLabel(month) : range === 'year' ? year : 'all time';
  // A long range can hold thousands of entries: draw them a couple of hundred at a time.
  const [limit, setLimit] = useState(200);
  // Where the filter chips sit on one scrolling line, keep the chosen one in sight.
  useEffect(() => { const on = document.querySelector('.actmain .chips .chip.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [filters.type]);
  useEffect(() => { setLimit(200); }, [range, month, from, to, filters.goal, filters.type, filters.account, filters.category, filters.sub, filters.cls, filters.tag, filters.q, filters.sort]);
  const q = filters.q.trim().toLowerCase();
  // "Recently added" is about when an entry arrived, not when the money moved: an expense from
  // last month logged today belongs at the top. So that order looks across every date.
  const byAdded = (filters.sort || 'new') === 'added';
  const rows = S.transactions().filter((t) => {
    if (filters.type === 'review') return !!t.flag;
    if (!byAdded && !inRange(t)) return false;
    // Through a goal: exactly the entries it adds up, by the rule that scores it.
    if (goal && !S.goalCounts(goal, t)) return false;
    // By the monthly budget: what it counts, or what it leaves out. Either still obeys the other filters.
    const byBudget = filters.type === 'budget' || filters.type === 'outside';
    if (byBudget && ((t.type !== 'expense' && t.type !== 'refund') || S.inBudget(t) !== (filters.type === 'budget'))) return false;
    if (filters.account && t.account !== filters.account && t.to_account !== filters.account) return false;
    if (filters.category && t.category !== filters.category) return false;
    if (filters.category && filters.sub && t.subcategory !== filters.sub) return false;
    // 'none': expenses marked neither a need nor a want, so the owner can find and settle them.
    if (filters.cls === 'none' ? (t.type !== 'expense' && t.type !== 'refund') || S.classOf(t) !== '' : filters.cls && S.classOf(t) !== filters.cls) return false;
    if (filters.tag && !(t.tags || '').split(',').includes(filters.tag)) return false;
    const kind = t.type === 'transfer' ? S.describe(t).kind : t.type === 'refund' ? 'expense' : t.type === 'cost' ? 'income' : t.type;
    if (filters.type !== 'all' && !byBudget && kind !== filters.type) return false;
    if (q) {
      const c = S.category(t.category), a = S.account(t.account);
      const sub = t.subcategory && S.subcategory(t.category, t.subcategory);
      const hay = [t.note, t.tags, t.place, c && c.name, t.subcategory, sub && sub.name, a && a.name, String(t.amount)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  // Order: by date (grouped into days) or by amount (one flat list, each row carrying its date).
  // A balance set by hand is not a movement of money, so it has no place in a ranking by amount.
  const sort = filters.sort || 'new', byAmount = sort === 'big' || sort === 'small';
  const worth = (t) => S.toInr(t.amount, t.currency, S.dayKey(t.ts));
  const added = S.addedAt(), addedOn = (t) => added.get(t.id) || t.updated_at;
  const listed = byAdded ? [...rows].sort((a, b) => (addedOn(a) < addedOn(b) ? 1 : addedOn(a) > addedOn(b) ? -1 : a.ts < b.ts ? 1 : -1))
    : sort === 'old' ? [...rows].reverse()
    : byAmount ? rows.filter((t) => t.type !== 'set').sort((a, b) => (sort === 'big' ? worth(b) - worth(a) : worth(a) - worth(b))) : rows;
  const shown = listed.slice(0, limit);
  const days = [];
  for (const t of byAmount ? [] : shown) {
    const k = S.dayKey(byAdded ? addedOn(t) : t.ts);
    let g = days[days.length - 1];
    if (!g || g.day !== k) { g = { day: k, rows: [], spent: 0 }; days.push(g); }
    g.rows.push(t);
    if (t.type === 'expense') g.spent += S.toInr(t.amount, t.currency, S.dayKey(t.ts));
    else if (t.type === 'refund') g.spent -= S.toInr(t.amount, t.currency, S.dayKey(t.ts));
  }
  const [filtering, setFiltering] = useState(false);
  const acc = filters.account && S.account(filters.account);
  const fcat = filters.category && S.category(filters.category);
  const fsub = fcat && filters.sub && S.subcategory(filters.category, filters.sub);
  // The filters that are on, each with what turning it off means.
  const counted = goal ? rows.reduce((sum, t) => sum + S.goalCounts(goal, t) * S.toInr(t.amount, t.currency, S.dayKey(t.ts)), 0) : 0;
  const active = [
    goal && [`Goal: ${goal.text}`, { goal: '' }],
    acc && [`${acc.name} only`, { account: '' }],
    fcat && [fcat.name, { category: '', sub: '' }],
    fsub && [fsub.name, { sub: '' }],
    filters.cls && [filters.cls === 'need' ? 'Needs' : filters.cls === 'want' ? 'Wants' : 'Neither need nor want', { cls: '' }],
    filters.tag && ['#' + filters.tag, { tag: '' }],
  ].filter(Boolean);
  const toCheck = S.flagged().length;
  const chips = [...(toCheck || filters.type === 'review' ? [['review', `To check · ${toCheck}`]] : []), ['all', 'All'], ['expense', 'Expenses'], ['income', 'Income'], ['transfer', 'Transfers'], ['people', 'Lent and borrowed'],
    ...(stats.outsideCount || filters.type === 'outside' || filters.type === 'budget' ? [['budget', `In budget · ${stats.count - stats.outsideCount}`], ['outside', `Outside budget · ${stats.outsideCount}`]] : [])];
  // What the list on the left adds up to: the entries shown, grouped. Inside one category it goes a level down.
  const sideKind = filters.type === 'income' ? 'income' : 'expense';
  const groups = new Map();
  let sideTotal = 0, sideCount = 0;
  for (const t of rows) {
    if (t.type !== sideKind && !(sideKind === 'expense' && t.type === 'refund') && !(sideKind === 'income' && t.type === 'cost')) continue;
    const v = S.toInr(t.amount, t.currency, S.dayKey(t.ts)) * (t.type === 'refund' || t.type === 'cost' ? -1 : 1);
    const c = S.category(t.category), sub = t.subcategory && S.subcategory(t.category, t.subcategory);
    const g = fcat ? { key: 's:' + t.subcategory, name: sub ? sub.name : `Other ${fcat.name}`, row: sub && hasIcon(sub.icon) ? sub : c, color: c && c.color } : { key: 'c:' + t.category, id: t.category, name: c ? c.name : 'No category', row: c, color: c && c.color };
    const cur = groups.get(g.key) || { ...g, value: 0, count: 0 };
    cur.value += v; if (t.type !== 'refund') { cur.count++; sideCount++; }
    groups.set(g.key, cur); sideTotal += v;
  }
  // Under Income a category of business costs comes out below zero, and is shown so: it is part of the sum.
  const split = [...groups.values()].filter((g) => (sideKind === 'income' ? Math.abs(g.value) > 0.004 : g.value > 0)).sort((a, b) => b.value - a.value);
  const soon = S.repeatsBetween(S.addDays(S.today(), 1), S.addDays(S.today(), 30)).slice(0, 3);
  const inDays = (day) => { const n = Math.round((new Date(day) - new Date(S.today())) / 864e5); return n === 1 ? 'tomorrow' : `in ${n} days`; };
  // The bars beside the list: the days of a month, or the months of a longer range.
  // Chosen dates are drawn by day up to two months, and by month beyond that.
  const byDay = range === 'month' || (custom && span <= 62);
  const lastOf = (m) => `${m}-${String(S.daysInMonth(m)).padStart(2, '0')}`;
  const strip = custom ? (byDay ? S.daysBetween(from, to) : months.map((m) => ({ month: m, spent: S.rangeStats(`${m}-01` < from ? from : `${m}-01`, lastOf(m) > to ? to : lastOf(m)).spent, future: m > thisMonth })))
    : byDay ? S.monthDays(month) : (range === 'year' ? months : covered.slice(-36)).map((m) => ({ month: m, spent: S.monthStats(m).spent, future: m > thisMonth }));
  const dayTick = (d, i) => (!custom ? ([0, 7, 14, 21, 28].includes(i) ? String(i + 1) : '') : span <= 7 ? F.WEEKDAYS[S.weekdayOf(d.day)].slice(0, 1) : span <= 16 || i % 7 === 0 ? String(Number(d.day.slice(8))) : '');
  const elapsed = byDay ? strip.filter((d) => !d.future).length || 1 : 1;
  // A long range is averaged per month, over the days it really covers (from the first entry, up to today).
  const fromDay = custom ? from : `${months[0] < covered[0] ? covered[0] : months[0]}-01`, lastMonth = months[months.length - 1] > thisMonth ? thisMonth : months[months.length - 1];
  const toDay = custom ? (to > today0 ? today0 : to) : lastMonth === thisMonth ? S.today() : `${lastMonth}-${String(S.daysInMonth(lastMonth)).padStart(2, '0')}`;
  const spanDays = Math.max(1, Math.round((new Date(toDay) - new Date(fromDay)) / 864e5) + 1);
  const big = custom ? stats.largest : months.reduce((best, m) => { const b = S.largestExpense(m); return b && (!best || b.value > best.value) ? b : best; }, null);
  // Jumping to a day needs the list to be in days: sorted by amount, go back to by date first.
  const jump = (i) => { const go = () => { const el = document.getElementById('day-' + strip[i].day); if (el) el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); };
    if (byAmount || byAdded) { setFilters({ sort: 'new' }); setTimeout(go, 60); } else go(); };
  // Back to how Activity opens: this month, newest first, everything shown, no search.
  const changed = range !== 'month' || month !== thisMonth || sort !== 'new' || filters.type !== 'all' || !!(filters.account || filters.category || filters.sub || filters.cls || filters.tag || filters.q || filters.goal);
  const reset = () => { setSearching(false); setFilters({ type: 'all', account: '', category: '', sub: '', cls: '', tag: '', q: '', goal: '', from: '', to: '', month: thisMonth, sort: 'new', range: 'month' }); };
  const stepYear = (n) => { const m = S.shiftMonth(month, 12 * n); setFilters({ month: m > thisMonth ? thisMonth : m }); };
  const dayName = (day) => F.dayLabel(day) + (day.slice(0, 4) === thisMonth.slice(0, 4) ? '' : ' ' + day.slice(0, 4));
  return html`<div class="view">
    <${Header} title="Activity">
      <a class="iconbtn" href="#repeats" aria-label=${`Repeats, ${S.repeats().length} set up`} title="Repeats"><${Icon} name="repeat" /></a>
      <button type="button" class=${'iconbtn' + (active.length ? ' has' : '')} aria-label=${active.length ? `Filters, ${active.length} on` : 'Filters'} onClick=${() => setFiltering('filters')}><${NavIcon} name="prefs" size=${22} />${active.length > 0 && html`<i class="badge">${active.length}</i>`}</button>
      <button type="button" class="iconbtn" aria-label="Search" aria-pressed=${searching} onClick=${() => { setSearching(!searching); if (searching) setFilters({ q: '' }); }}><${Icon} name="search" /></button>
    <//>
    ${searching && html`<div><label class="sr" for="tx-search">Search transactions</label>
      <input id="tx-search" class="search" type="search" placeholder="Search notes, categories, accounts, tags" value=${filters.q} onInput=${(e) => setFilters({ q: e.target.value })} /></div>`}
    <div class="actgrid">
    <aside class="actside">
      <section class="card tight">
        <div class="rangehead">
          <${Seg} small tabs id="act-range" options=${[['month', 'Month'], ['year', 'Year'], ['all', 'All time']]} value=${range} onPick=${(r) => setFilters({ range: r })} />
          ${custom && html`<div class="monthnav">
            <button type="button" class="iconbtn ghost sm" id="dates-back" aria-label=${`Back ${F.count(span, 'day')}`} onClick=${() => stepDays(-1)}><${Icon} name="left" size=${18} stroke=${2} /></button>
            <button type="button" class="monthname datesbtn" id="dates-pick" aria-label=${`${rangeName}. Choose dates`} onClick=${() => setFiltering('dates')}>${rangeName}</button>
            <button type="button" class="iconbtn ghost sm" id="dates-on" aria-label=${`On ${F.count(span, 'day')}`} disabled=${to >= today0} onClick=${() => stepDays(1)}><${Icon} name="right" size=${18} stroke=${2} /></button>
          </div>`}
          ${range === 'month' && html`<${MonthNav} month=${month} onChange=${(m) => setFilters({ month: m })} />`}
          ${range === 'year' && html`<div class="monthnav">
            <button type="button" class="iconbtn ghost sm" aria-label="Previous year" disabled=${year <= covered[0].slice(0, 4)} onClick=${() => stepYear(-1)}><${Icon} name="left" size=${18} stroke=${2} /></button>
            <span class="monthname yr" key=${year}>${year}</span>
            <button type="button" class="iconbtn ghost sm" aria-label="Next year" disabled=${year >= thisMonth.slice(0, 4)} onClick=${() => stepYear(1)}><${Icon} name="right" size=${18} stroke=${2} /></button>
          </div>`}
          ${range === 'all' && html`<div class="monthnav plain"><span class="monthname">${covered.length > 1 ? `${F.monthShort(covered[0])} ${covered[0].slice(0, 4)} to ${F.monthShort(covered[covered.length - 1])} ${covered[covered.length - 1].slice(0, 4)}` : F.monthLabel(covered[0])}</span></div>`}
        </div>
        <div class="three">
          <div class="stack"><span class="meta withinfo">In${stats.costs > 0 && html`<${More} id="act-costs" say=${`${F.rupees(stats.earned)} earned, ${F.rupees(stats.costs)} business costs`} />`}</span><span class="strong pos nowrap">${F.rupees(stats.income, { sign: 'always' })}</span></div>
          <div class="stack"><span class="meta">Out</span><span class="strong out">${F.rupees(-stats.spent)}</span></div>
          <div class="stack"><span class="meta">Saved</span><span class="strong">${F.rupees(stats.income - stats.spent)}</span></div>
        </div>
        <div class="three">
          <div class="stack"><span class="meta">Expenses</span><span class="strong">${stats.count.toLocaleString('en-IN')}</span></div>
          <div class="stack"><span class="meta">${byDay ? 'A day' : 'A month'}</span><span class="strong">${F.rupees(byDay ? stats.spent / elapsed : (stats.spent / spanDays) * 30.44)}</span></div>
          <div class="stack"><span class="meta">Largest</span><span class="strong">${big ? F.rupees(big.value) : '–'}</span></div>
        </div>
      </section>
      <section class="card">
        <${CardHead} title=${byDay ? 'Spending by day' : 'Spending by month'}><span class="meta" id="strip-hint">${byDay ? 'Tap a bar to jump to that day' : 'Tap a bar to open that month'}</span><//>
        ${byDay ? html`<${Columns} items=${strip.map((d, i) => ({ label: dayTick(d, i), name: F.dayLong(d.day), value: d.spent, dim: d.future }))}
          on=${strip.findIndex((d) => d.day === S.today())} pick=${jump} height=${56} fill soft />`
        : html`<${Columns} items=${strip.map((d) => ({ label: strip.length <= 12 ? F.monthShort(d.month).slice(0, 1) : d.month.slice(5) === '01' ? "'" + d.month.slice(2, 4) : '', name: F.monthLabel(d.month), value: d.spent, dim: d.future }))}
          on=${strip.findIndex((d) => d.month === thisMonth)} pick=${(i) => setFilters({ range: 'month', month: strip[i].month })} height=${56} fill />`}
      </section>
      ${split.length > 0 && html`<section class="card list wideonly" id="act-split">
        <${CardHead} title=${sideKind === 'income' ? 'Where it came from' : fcat ? `Inside ${fcat.name}` : 'Where it went'}><span class="meta">${sideCount.toLocaleString('en-IN')} ${sideKind === 'income' ? (sideCount === 1 ? 'entry' : 'entries') : sideCount === 1 ? 'expense' : 'expenses'} shown · ${F.rupees(sideTotal)}</span><//>
        ${split.slice(0, 6).map((g) => html`<${g.id ? 'button' : 'div'} type=${g.id ? 'button' : null} class=${'row slim' + (g.id ? '' : ' static')} onClick=${g.id ? () => setFilters({ category: g.id }) : null}>
          <${Glyph} row=${g.row || {}} size=${32} /><span class="grow"><span class="title">${g.name}</span><span class="catbar"><i style=${{ width: Math.max(0, g.value / split[0].value) * 100 + '%', background: g.color || 'var(--muted)' }}></i></span></span>
          <span class="meta share">${g.value > 0 && sideTotal > 0 ? Math.round((g.value / sideTotal) * 100) + '%' : ''}</span><span class=${'title fixed' + (g.value < 0 ? ' out' : '')}>${F.rupees(g.value)}</span>
        <//>`)}
        ${split.length > 6 && html`<p class="meta more-line">and ${split.length - 6} smaller, ${F.rupees(split.slice(6).reduce((sum, g) => sum + g.value, 0))} in all</p>`}
      </section>`}
      ${soon.length > 0 && html`<section class="card list wideonly" id="act-soon">
        <${CardHead} title="Coming up" href="#repeats" link="Repeats" />
        ${soon.map(({ rule: r, day }) => { const a = S.account(r.account), c = S.category(r.category), sub = r.subcategory && S.subcategory(r.category, r.subcategory);
          return html`<a class="row slim" href="#repeats">
            <${Glyph} row=${(sub && hasIcon(sub.icon) ? sub : c) || { icon: DEFAULT_PIC.transfer }} fallback="transfer" size=${32} /><span class="grow"><span class="title">${repeatName(r)}</span><span class="meta">${F.dayLong(day)} · ${inDays(day)}</span></span>
            <span class=${'title fixed' + (r.type === 'income' ? ' pos' : '')}>${r.type === 'income' ? '+' : r.type === 'expense' ? '−' : ''}${F.money(r.amount, a ? a.currency : 'INR')}</span>
          </a>`; })}
      </section>`}
    </aside>
    <div class="actmain">
    <div class="chips">
      ${chips.map(([id, label]) => html`<button type="button" class=${'chip' + (filters.type === id ? ' on' : '')} aria-pressed=${filters.type === id} onClick=${() => setFilters({ type: id })}>${label}</button>`)}
    </div>
    ${active.length > 0 && html`<div class="chips">
      ${active.map(([label, clear]) => html`<button type="button" class="chip on filterchip" aria-label=${'Remove filter: ' + label} onClick=${() => setFilters(clear)}>${label}<${Icon} name="close" size=${14} stroke=${2.25} /></button>`)}
      ${active.length > 1 && html`<button type="button" class="chip" onClick=${() => setFilters({ account: '', category: '', sub: '', cls: '', tag: '', goal: '' })}>Clear all</button>`}
    </div>`}
    ${filtering && html`<${FilterSheet} start=${filtering} from=${from} to=${to} dates=${custom ? rangeName : ''} filters=${filters} setFilters=${setFilters} count=${rows.length} onClose=${() => setFiltering(false)} />`}
    ${filters.type === 'budget' && html`<p class="meta para">What the monthly budget counts: spending and refunds, less trips and other bundles, one-offs, and categories you left out.</p>`}
    ${filters.type === 'outside' && html`<p class="meta para">Spending the monthly budget leaves out: trips and other bundles, one-offs, and categories you marked. It still counts everywhere else. To change one, open it and use "Monthly budget" under More details.</p>`}
    ${filters.type === 'review' && listed.length > 0 && html`<div class="reviewbar">
      <p class="meta">Entries logged from chat where something was assumed. Tap the tick on a row to approve it, or the row itself to fix it.</p>
      <${ConfirmButton} cls="btn primary" label=${`Approve all ${rows.length}`} confirmLabel=${`Tap again: all ${rows.length} look right`} onConfirm=${() => { const n = S.confirmFlags(rows.map((t) => t.id)); toast(`${n} ${n === 1 ? 'entry' : 'entries'} approved`); }} />
    </div>`}
    ${(listed.length > 0 || changed) && html`<div class="listbar">
      <span class="meta">${listed.length.toLocaleString('en-IN')} ${listed.length === 1 ? 'entry' : 'entries'}${goal ? html` · <b id="goal-counted">${F.rupees(counted)}</b> counted` : ''}${byAdded ? ' · every date, by when it was added' : range === 'month' ? '' : ' · ' + rangeName}</span>
      <span class="listacts">
        ${changed && html`<button type="button" class="more plain" id="act-reset" onClick=${reset}>Reset</button>`}
        ${listed.length > 0 && html`<${Select} compact id="act-sort" label="Sort the list" value=${sort} onChange=${(s) => setFilters({ sort: s })} options=${[['new', 'Newest first'], ['old', 'Oldest first'], ['big', 'Largest first'], ['small', 'Smallest first'], ['added', 'Recently added']]} />`}
      </span>
    </div>`}
    ${listed.length === 0 && html`<p class="empty">${filters.type === 'review' ? 'Nothing left to check.' : `Nothing here for ${rangeName} with these filters.`}</p>`}
    ${byAmount && html`<div class="daylist flat"><section>
      ${shown.map((t) => html`<${TxRow} key=${t.id} t=${t} onOpen=${ui.editTx} day />`)}
    </section></div>`}
    <div class="daylist">
      ${days.map((g) => html`<section id=${(byAdded ? 'added-' : 'day-') + g.day}>
        <div class="dayhead"><span>${byAdded ? 'Added ' + dayName(g.day).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase()) : dayName(g.day)}</span><span>${byAdded ? `${g.rows.length} ${g.rows.length === 1 ? 'entry' : 'entries'}` : g.spent ? F.rupees(-g.spent) : ''}</span></div>
        ${g.rows.map((t) => (byAdded ? html`<${TxRow} key=${t.id} t=${t} onOpen=${ui.editTx} time day by />` : html`<${TxRow} t=${t} onOpen=${ui.editTx} time />`))}
      </section>`)}
    </div>
    ${listed.length > shown.length && html`<button type="button" class="btn wide" id="act-more" onClick=${() => setLimit(limit + 200)}>Show ${Math.min(200, listed.length - shown.length)} more · ${(listed.length - shown.length).toLocaleString('en-IN')} not shown yet</button>`}
    </div>
    </div>
  </div>`;
}

// Narrow Activity by dates, account, category and its sub-category, need or want, and tag. The
// filters apply as they are made. Dates are a second view of the same sheet (so the dimmed
// background never blinks between the two): a ready-made stretch or a first and last day is
// chosen there, applied with its button, and the sheet returns to the filters. Opened straight on
// the dates (from the dates shown in the card), it closes instead.
function FilterSheet({ filters, setFilters, count, onClose, start, from, to, dates }) {
  const [view, setView] = useState(start);   // 'filters', 'dates', or the calendar for 'from' or 'to'
  const [d, setD] = useState({ from, to });
  const tags = S.allTags();
  const fcat = filters.category && S.category(filters.category);
  const fsubs = fcat ? S.subcategories(fcat.id).filter((x) => !x.archived || x.id === filters.sub) : [];
  if (view === 'from' || view === 'to') return html`<${Sheet} title=${view === 'from' ? 'First day' : 'Last day'} onClose=${() => setView('dates')}>
    <${WhenPicker} key=${view} dayOnly value=${d[view] + 'T12:00'} onDone=${(day) => { setD((x) => (view === 'from' ? { from: day, to: x.to < day ? day : x.to } : { to: day, from: x.from > day ? day : x.from })); setView('dates'); }} /><//>`;
  if (view === 'dates') {
    const t = S.today(), monday = S.addDays(t, -S.weekdayOf(t));
    const quick = [['This week', monday, S.addDays(monday, 6)], ['Last week', S.addDays(monday, -7), S.addDays(monday, -1)], ['Last 7 days', S.addDays(t, -6), t], ['Last 30 days', S.addDays(t, -29), t], ['Last 90 days', S.addDays(t, -89), t]];
    const leave = () => (start === 'dates' ? onClose() : setView('filters'));
    return html`<${Sheet} title="Dates" onClose=${leave}>
      <div class="form">
        <div class="chips wrap">${quick.map(([label, a, b]) => html`<button type="button" class=${'chip' + (d.from === a && d.to === b ? ' on' : '')} aria-pressed=${d.from === a && d.to === b} onClick=${() => setD({ from: a, to: b })}>${label}</button>`)}</div>
        <div class="pair">
          <div class="stack"><span class="formlabel">First day</span><button type="button" id="dates-from" class="selectbtn" onClick=${() => setView('from')}><span>${F.dayLong(d.from)}</span><${Icon} name="right" size=${16} stroke=${2} /></button></div>
          <div class="stack"><span class="formlabel">Last day</span><button type="button" id="dates-to" class="selectbtn" onClick=${() => setView('to')}><span>${F.dayLong(d.to)}</span><${Icon} name="right" size=${16} stroke=${2} /></button></div>
        </div>
        <button type="button" class="btn primary wide" id="dates-done" onClick=${() => { setFilters({ range: 'custom', from: d.from, to: d.to }); leave(); }}>Use these ${F.count(Math.round((new Date(d.to) - new Date(d.from)) / 864e5) + 1, 'day')}</button>
      </div>
    <//>`;
  }
  return html`<${Sheet} title="Filters" onClose=${onClose}>
    <div class="form">
      <span class="formlabel">Dates</span>
      <button type="button" id="filter-dates" class="selectbtn" onClick=${() => { setD({ from, to }); setView('dates'); }}><span>${dates || 'Choose dates'}</span><${Icon} name="right" size=${16} stroke=${2} /></button>
      <span class="formlabel">Account</span>
      <${Select} id="filter-account" label="Account" value=${filters.account} onChange=${(account) => setFilters({ account })}
        options=${[['', 'Any account'], ...S.realAccounts().map((a) => [a.id, iconed(a.icon, a.name)]), ...S.people().map((a) => [a.id, a.name])]} />
      <span class="formlabel">Category</span>
      <${Select} id="filter-category" label="Category" value=${filters.category} onChange=${(category) => setFilters({ category, sub: '' })}
        options=${[['', 'Any category'], ...S.categories().filter((c) => !c.archived || c.id === filters.category).map((c) => [c.id, iconed(c.icon, c.name)])]} />
      ${fsubs.length > 0 && html`<${Select} id="filter-sub" label="Sub-category" value=${filters.sub || ''} onChange=${(sub) => setFilters({ sub })}
        options=${[['', `All of ${fcat.name}`], ...fsubs.map((x) => [x.id, iconed(x.icon, x.name)])]} />`}
      <span class="formlabel">Need or want</span>
      <${Seg} small id="filter-class" options=${[['', 'Any'], ['need', 'Needs'], ['want', 'Wants'], ['none', 'Neither']]} value=${filters.cls} onPick=${(cls) => setFilters({ cls })} />
      ${tags.length > 0 && html`<span class="formlabel">Tag</span>
        <${Select} id="filter-tag" label="Tag" value=${filters.tag} onChange=${(tag) => setFilters({ tag })} options=${[['', 'Any tag'], ...tags.map(([t, n]) => [t, `#${t} · ${n}`])]} />`}
      <button type="button" class="btn primary wide" onClick=${onClose}>Show ${F.count(count, 'transaction')}</button>
      <button type="button" class="btn wide" onClick=${() => setFilters({ account: '', category: '', sub: '', cls: '', tag: '' })}>Clear filters</button>
      <span class="formlabel">The marks on a row</span>
      <div class="legendmarks">${MARKS.map(([kind, icon, say]) => html`<span><span class=${'mark-' + kind}><${Icon} name=${icon} size=${14} stroke=${2} /></span>${say.split(':')[0]}</span>`)}</div>
    </div>
  <//>`;
}

// ---- Wallet -------------------------------------------------------------

// ---- Repeats ------------------------------------------------------------

const EVERY = [['week:1', 'Every week'], ['month:1', 'Every month'], ['month:3', 'Every 3 months'], ['year:1', 'Every year']];
const entries = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
const repeatName = (r) => r.note || (r.type === 'transfer' ? 'Transfer' : (S.category(r.category) || { name: 'Untitled' }).name);

// Entries that add themselves: what is set up, when each falls due next, and what they come to.
export function Repeats({ ui }) {
  const [sheet, setSheet] = useState(null);   // null, 'new', or a rule
  const cols = useCols();
  const today = S.today();
  const rules = S.repeats().map((r) => ({ r, next: S.nextRepeat(r, S.addDays(today, 1)), acc: S.account(r.account) })).sort((a, b) => ((a.next || '9') < (b.next || '9') ? -1 : 1));
  const perMonth = (type) => rules.filter((x) => x.r.type === type && x.next).reduce((sum, x) => sum + S.repeatMonthly(x.r), 0);
  const out = perMonth('expense'), inn = perMonth('income');
  const soon = S.repeatsBetween(S.addDays(today, 1), S.addDays(today, 30));
  const soonOut = soon.filter((x) => x.rule.type === 'expense').reduce((sum, x) => sum + S.toInr(x.rule.amount, (S.account(x.rule.account) || {}).currency || 'INR'), 0);
  const added = S.transactions().filter((t) => t.source === 'repeat').slice(0, 5);
  const days = (day) => { const n = Math.round((new Date(day) - new Date(today)) / 864e5); return n === 1 ? 'tomorrow' : `in ${n} days`; };
  const sumCard = html`<section class="card">
    <span class="meta">Committed each month</span>
    <${Num} cls="num xxl" value=${out} fmt=${F.rupees} />
    <div class="statgrid">
      <div class="stack"><span class="meta">Next 30 days</span><span class="strong lg">${F.rupees(soonOut)}</span><span class="tiny dim">${entries(soon.length)} to be added</span></div>
      <div class="stack"><span class="meta">${inn > 0 ? 'Income each month' : 'Share of budget'}</span><span class=${'strong lg' + (inn > 0 ? ' pos' : '')}>${inn > 0 ? F.rupees(inn) : S.budgetFor('*') > 0 ? F.percent(out / S.budgetFor('*')) : '–'}</span><span class="tiny dim">${inn > 0 ? 'from repeats' : S.budgetFor('*') > 0 ? 'of ' + F.rupees(S.budgetFor('*')) : 'no monthly budget set'}</span></div>
    </div>
    <p class="meta">What repeating expenses come to in a month. Weekly and yearly ones are spread over the months they cover.</p>
  </section>`;
  const listCard = html`<section class="card list">
    ${rules.map(({ r, next, acc }) => { const c = S.category(r.category), sub = r.subcategory && S.subcategory(r.category, r.subcategory);
      return html`<button type="button" class="row repeatrow" onClick=${() => setSheet(r)}>
        ${r.type === 'transfer' ? html`<${Glyph} row=${{ icon: DEFAULT_PIC.transfer }} fallback="transfer" />` : html`<${Glyph} row=${(sub && hasIcon(sub.icon) ? sub : c) || {}} />`}
        <span class="grow"><span class="title">${repeatName(r)}</span><span class="meta">${F.every(r.every, r.step)}${next ? ' · next ' + F.shortDate(next + 'T00:00') : ' · ended'}${r.check ? ' · you check it' : ''}</span></span>
        <span class="amt"><span class=${'title ' + (r.type === 'income' ? 'pos' : r.type === 'expense' ? 'out' : 'move')}>${r.type === 'income' ? '+' : r.type === 'expense' ? '−' : ''}${F.money(r.amount, acc ? acc.currency : 'INR')}</span>${next && html`<span class="meta">${days(next)}</span>`}</span>
      </button>`; })}
  </section>`;
  const addedCard = added.length > 0 && html`<section class="card list">
    <${CardHead} title="Added lately" />
    ${added.map((t) => { const v = txView(t); return html`<button type="button" class="row tx" key=${t.id} onClick=${() => ui.editTx(t)}>
      ${v.emoji ? html`<span class="tile emoji" aria-hidden="true">${ico(v.emoji)}</span>` : html`<span class="tile" style=${{ color: v.color }}><${Icon} name=${v.icon} size=${18} /></span>`}
      <span class="grow"><span class="title">${v.title}</span><span class="meta">${F.dayLong(S.dayKey(t.ts))}${t.flag ? ' · to check' : ''}</span></span>
      <span class="amt"><span class=${'title ' + v.tone}>${v.amount}</span></span>
    </button>`; })}
  </section>`;
  return html`<div class="view">
    <${Header} title="Repeats" back="#activity">
      <button type="button" class="btn primary" onClick=${() => setSheet('new')}><${Icon} name="plus" size=${16} stroke=${2.25} />New repeat</button>
    <//>
    ${rules.length === 0 ? html`<section class="card"><h2>Nothing repeats yet</h2>
      <p class="meta para">Rent, a subscription, a salary: set it up once and Blip adds the entry on the day it falls due, every time. You can also turn any new entry into a repeat from its "More details".</p></section>`
    : html`<${Stack} cols=${cols} cards=${[['list', listCard, 80 * rules.length], ['sum', sumCard, 240], ['added', addedCard, 60 + 66 * added.length]]} />`}
    ${sheet && html`<${RepeatSheet} rule=${sheet === 'new' ? null : sheet} onClose=${() => setSheet(null)} />`}
  </div>`;
}

function RepeatSheet({ rule, onClose }) {
  const today = S.today();
  const first = S.realAccounts()[0];
  const [f, setF] = useState(rule ? { ...rule, amount: String(rule.amount), start: S.nextRepeat(rule, S.addDays(today, 1)) || rule.start, moved: false }
    : { type: 'expense', amount: '', account: first ? first.id : '', to_account: '', category: '', subcategory: '', note: '', tags: '', every: 'month', step: 1, start: today, until: '', check: false, moved: true });
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => { setError(''); setF((x) => ({ ...x, ...patch })); };
  if (picking) return html`<${Sheet} title=${rule ? 'Next on' : 'First on'} onClose=${() => setPicking(false)}>
    <${WhenPicker} dayOnly allowFuture value=${f.start + 'T12:00'} onDone=${(day) => { set({ start: day, moved: true }); setPicking(false); }} /><//>`;
  const acc = S.account(f.account);
  const others = S.realAccounts().filter((a) => a.id !== f.account && acc && a.currency === acc.currency);
  const cats = S.categories(f.type === 'income' ? 'income' : 'expense').filter((c) => !c.archived || c.id === f.category);
  const subs = f.category ? S.subcategories(f.category) : [];
  const behind = f.moved && f.start < today ? S.repeatDays({ ...f, step: Number(f.step) }, f.start, today).length : 0;
  const save = (e) => {
    e.preventDefault();
    if (!(Number(f.amount) > 0)) return setError('Enter an amount above zero.');
    if (!f.account) return setError('Choose an account.');
    if (f.type === 'transfer' && !f.to_account) return setError('Choose the account it goes to.');
    if (f.type !== 'transfer' && !f.category) return setError('Choose a category.');
    // An untouched date keeps the rule's own start, so its days stay where they were.
    const saved = S.saveRepeat(rule, { ...f, start: rule && !f.moved ? rule.start : f.start });
    const next = S.nextRepeat(saved, S.addDays(today, 1));
    toast(rule ? 'Repeat saved' : `${repeatName(saved)} will repeat`, behind ? `${entries(Math.min(behind, 24))} up to today ${behind === 1 ? 'was' : 'were'} added.` : next ? `Next on ${F.dayLong(next)}.` : '');
    onClose();
  };
  return html`<${Sheet} title=${rule ? 'Repeat' : 'New repeat'} onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      ${!rule && html`<${Seg} small id="repeat-type" options=${[['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']]} value=${f.type} onPick=${(type) => set({ type, category: '', subcategory: '', to_account: '' })} />`}
      <div class="pair">
        <div class="stack"><label for="repeat-amount">Amount${acc ? ` (${acc.currency === 'USD' ? '$' : '₹'})` : ''}</label>
          <input id="repeat-amount" type="number" inputmode="decimal" min="0" step="any" value=${f.amount} onInput=${(e) => set({ amount: e.target.value })} placeholder="649" /></div>
        <div class="stack"><span class="formlabel">How often</span>
          <${Select} id="repeat-every" label="How often" value=${`${f.every}:${f.step}`} onChange=${(v) => set({ every: v.split(':')[0], step: Number(v.split(':')[1]) })}
            options=${EVERY.some(([v]) => v === `${f.every}:${f.step}`) ? EVERY : [[`${f.every}:${f.step}`, F.every(f.every, f.step)], ...EVERY]} /></div>
      </div>
      <label for="repeat-note">Name</label>
      <input id="repeat-note" type="text" value=${f.note} onInput=${(e) => set({ note: e.target.value })} placeholder="e.g. Rent, Netflix" />
      <span class="formlabel">${f.type === 'income' ? 'Received into' : f.type === 'transfer' ? 'From' : 'Paid from'}</span>
      <${Select} id="repeat-account" label="Account" value=${f.account} onChange=${(account) => set({ account, to_account: '' })} options=${S.realAccounts().map((a) => [a.id, iconed(a.icon, a.name)])} />
      ${f.type === 'transfer' && html`<span class="formlabel">To</span>
        <${Select} id="repeat-to" label="To account" value=${f.to_account} placeholder="Choose an account" onChange=${(to_account) => set({ to_account })} options=${others.map((a) => [a.id, iconed(a.icon, a.name)])} />`}
      ${f.type !== 'transfer' && html`<span class="formlabel">Category</span>
        <${Select} id="repeat-cat" label="Category" value=${f.category} placeholder="Choose a category" onChange=${(category) => set({ category, subcategory: '' })} options=${cats.map((c) => [c.id, iconed(c.icon, c.name)])} />
        ${subs.length > 0 && html`<${Select} id="repeat-sub" label="Sub-category" value=${f.subcategory} onChange=${(subcategory) => set({ subcategory })} options=${[['', `All of ${(S.category(f.category) || {}).name || ''}`], ...subs.map((x) => [x.id, iconed(x.icon, x.name)])]} />`}`}
      <div class="pair">
        <div class="stack"><span class="formlabel">${rule ? 'Next on' : 'First on'}</span><button type="button" id="repeat-start" class="selectbtn" onClick=${() => setPicking(true)}><span>${F.dayLong(f.start)}</span><${Icon} name="right" size=${16} stroke=${2} /></button></div>
        <div class="stack"><span class="formlabel">The amount</span><${Seg} small id="repeat-check" options=${[['', 'Is fixed'], ['check', 'Varies']]} value=${f.check ? 'check' : ''} onPick=${(v) => set({ check: v === 'check' })} /></div>
      </div>
      <p class="meta">${f.check ? 'Each one is added with this amount and put under "To check", so you can correct it against the real bill.' : 'Each one is added as it stands. Change or delete a single one in Activity if a month turns out different.'}${behind ? ` This date is in the past: ${entries(Math.min(behind, 24))} up to today will be added now.` : ''}</p>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <button type="submit" class="btn primary wide">${rule ? 'Save' : 'Start repeating'}</button>
      ${rule && html`<${ConfirmButton} label="Stop this repeat" confirmLabel="Tap again: entries already added stay" onConfirm=${() => { S.archiveRepeat(rule); toast('Repeat stopped. Its past entries are untouched.'); onClose(); }} />`}
    </form>
  <//>`;
}


// The icons to choose from: the app's own pictures (icons/pack). `first` says which lead, an
// account's or a category's. The owner uses no emoji, so none are offered; one already in the
// Sheet is still drawn.
function IconChoices({ value, onPick, first = 'categories' }) {
  const groups = ['categories', 'accounts', 'trips', 'other'];
  const pics = [first, ...groups.filter((g) => g !== first)].flatMap((g) => PICS[g] || []);
  return html`<div class="picgrid">${pics.map((n) => html`<button type="button" class=${'piccell' + (value === n ? ' on' : '')} aria-label=${`Use the ${n.replace(/-/g, ' ')} picture`} aria-pressed=${value === n} title=${n.replace(/-/g, ' ')} onClick=${() => onPick(n)}>${ico(n)}</button>`)}</div>`;
}

// Choose the picture for an account or a category.
function IconSheet({ row, onClose }) {
  const use = (icon) => { S.setIcon(row, icon); onClose(); };
  return html`<${Sheet} title=${'Icon · ' + row.name} onClose=${onClose}>
    <${IconChoices} value=${row.icon} onPick=${use} first=${S.account(row.id) === row ? 'accounts' : 'categories'} />
    ${row.icon && html`<button type="button" class="btn wide" onClick=${() => use('')}>Remove the icon</button>`}
  <//>`;
}

export function Wallet({ ui }) {
  const [adding, setAdding] = useState(false);
  const [iconFor, setIconFor] = useState(null);
  const [pot, setPot] = useState(null);   // null, 'new', or a pot
  const [manage, setManage] = useState(null);
  const [ordering, setOrdering] = useState(false);   // true while accounts are being rearranged
  const bal = S.balances(), moved = S.accountChanges();
  const nw = S.netWorth();
  const real = S.realAccounts();
  const groups = [
    ['Cash and bank · INR', real.filter((a) => a.kind !== 'investment' && a.currency === 'INR')],
    ['Foreign currency · USD', real.filter((a) => a.kind !== 'investment' && a.currency === 'USD')],
    ['Investments', real.filter((a) => a.kind === 'investment')],
  ].filter(([, list]) => list.length);
  const owedBy = S.people().filter((p) => p.kind === 'receivable' && Math.abs(bal[p.id]) > 0.004).length;
  const owedTo = S.people().filter((p) => p.kind === 'payable' && Math.abs(bal[p.id]) > 0.004).length;
  const worth = (list) => list.reduce((s, a) => s + S.toInr(bal[a.id] || 0, a.currency), 0);
  const inv = worth(real.filter((a) => a.kind === 'investment'));
  const mix = [
    { name: 'Cash and bank', value: worth(real.filter((a) => a.kind !== 'investment' && a.currency === 'INR')), color: 'var(--accent)' },
    { name: 'Dollars', value: worth(real.filter((a) => a.kind !== 'investment' && a.currency === 'USD')), color: 'var(--usd)' },
    { name: 'Investments', value: inv, color: '#B79CFF' },
    { name: 'Owed to you', value: nw.owedToYou, color: '#4FD1C5' },
  ].filter((m) => m.value > 0);
  const groupBlock = ([label, list]) => {
        const usd = list.every((a) => a.currency === 'USD');
        const mixed = !usd && list.some((a) => a.currency === 'USD');
        const sum = mixed ? worth(list) : list.reduce((s, a) => s + bal[a.id], 0);   // a group that mixes currencies is totalled in rupees
        return html`<div class="stack gap">
          <div class="between grouphead"><h2 class="grouplabel">${label}</h2><span class="strong">${F.money(sum, usd ? 'USD' : 'INR')}${usd && html` <span class="meta dim">≈ ${F.rupees(S.toInr(sum, 'USD'))}</span>`}</span></div>
          <section class="card list">
            ${list.map((a) => html`<div class="row static">
              <button type="button" class="iconpick" aria-label=${'Change the icon for ' + a.name} onClick=${() => setIconFor(a)}><${Glyph} row=${a} fallback="wallet" /></button>
              <button type="button" class="rowmain" aria-label=${'Manage ' + a.name} onClick=${() => setManage(a)}>
                <span class="grow"><span class="title">${a.name}</span><span class=${'meta ' + (Math.abs(moved[a.id]) < 0.005 ? '' : moved[a.id] > 0 ? 'pos' : 'warn')}>${Math.abs(moved[a.id]) < 0.005 ? 'No change this month' : F.money(moved[a.id], a.currency, { sign: 'always' }) + ' this month'}</span>
                  ${S.potted(a.id) > 0 && html`<span class="meta">${F.money(S.potted(a.id), a.currency, { whole: true })} in pots · ${F.money(bal[a.id] - S.potted(a.id), a.currency, { whole: true })} free</span>`}</span>
                <span class="amt"><span class="title">${F.money(bal[a.id], a.currency)}</span>${a.currency === 'USD' && html`<span class="meta dim">≈ ${F.rupees(S.toInr(bal[a.id], 'USD'))}</span>`}</span>
              </button>
              ${ordering && html`<span class="mover">
                <button type="button" class="iconbtn ghost sm" aria-label=${'Move ' + a.name + ' up'} disabled=${list.indexOf(a) === 0} onClick=${() => S.moveAccount(a, -1, list)}><${Icon} name="up" size=${16} stroke=${2} /></button>
                <button type="button" class="iconbtn ghost sm" aria-label=${'Move ' + a.name + ' down'} disabled=${list.indexOf(a) === list.length - 1} onClick=${() => S.moveAccount(a, 1, list)}><${Icon} name="fall" size=${16} stroke=${2} /></button>
              </span>`}
            </div>`)}
          </section>
        </div>`;
      };
  const potsBlock = html`<div class="stack gap">
      <div class="between grouphead"><h2 class="grouplabel">Pots</h2><button type="button" class="more plain" onClick=${() => setPot('new')}><${Icon} name="plus" size=${14} stroke=${2.25} />Add a pot</button></div>
      ${S.pots().length === 0 ? html`<p class="meta para">A pot sets money aside inside one of your accounts for something you are saving towards. The money stays where it is; Blip shows it as not yours to spend.</p>`
        : html`<section class="card list pots">${S.pots().map((p) => { const a = S.account(p.account) || { name: '?', currency: 'INR' }; return html`<button type="button" class="row potrow" onClick=${() => setPot(p)}>
          <span class="tile emoji" aria-hidden="true">${ico(p.icon, ico(DEFAULT_PIC.pot))}</span>
          <span class="grow"><span class="between"><span class="title">${p.name}</span><span class=${'title' + (p.saved < 0 ? ' warn' : '')}>${F.money(p.saved, a.currency, { whole: true })}</span></span>
            ${p.target > 0 && html`<${Bar} used=${Math.max(0, p.saved)} total=${p.target} color="var(--accent)" />`}
            <span class="between"><span class="meta">in ${a.name}</span><span class="meta">${p.saved < 0 ? 'Below zero' : p.target > 0 ? (p.saved >= p.target ? 'Full' : `${F.percent(p.saved / p.target)} of ${F.money(p.target, a.currency, { whole: true })}`) : 'No target'}</span></span></span>
        </button>`; })}</section>`}
    </div>`;
  const tilesBlock = html`<div class="two tiles">
      <a class="card" href="#people"><span class="meta">Owed to you · ${F.count(owedBy, 'person').replace('persons', 'people')}</span><span class="strong lg">${F.rupees(nw.owedToYou)}</span></a>
      <a class="card" href="#people"><span class="meta">You owe · ${F.count(owedTo, 'person').replace('persons', 'people')}</span><span class="strong lg warn">${F.rupees(nw.youOwe)}</span></a>
    </div>`;
  return html`<div class="view">
    <${Header} title="Wallet">
      ${real.length > 1 && html`<button type="button" class=${'iconbtn' + (ordering ? ' pressed' : '')} aria-label="Reorder accounts" aria-pressed=${ordering} onClick=${() => setOrdering(!ordering)}><${Icon} name=${ordering ? 'check' : 'sort'} /></button>`}
      <button type="button" class="iconbtn" aria-label="Add account" onClick=${() => setAdding(true)}><${Icon} name="plus" /></button>
    <//>
    <section class="card">
      <div class="three flat">
        <div class="stack"><span class="meta">Assets</span><${Num} cls="strong lg" value=${nw.assets} fmt=${F.rupees} /></div>
        <div class="stack"><span class="meta">Owed</span><span class="strong lg warn">${F.rupees(nw.youOwe)}</span></div>
        <div class="stack"><span class="meta">Net worth</span><${Num} cls="strong lg pos" value=${nw.total} fmt=${F.rupees} /></div>
      </div>
      ${mix.length > 0 && html`<${StackBar} parts=${mix} />
        <div class="legend">${mix.map((m) => html`<span><i class="dot" style=${{ background: m.color }}></i>${m.name} ${F.percent(m.value / nw.assets)}</span>`)}</div>`}
    </section>
    ${ordering && html`<p class="meta pad">Use the arrows to move an account within its group. The order is used everywhere accounts are listed. Press the tick when you are done.</p>`}
    ${groups.length === 0 && html`<p class="empty">No accounts yet. Add your bank account, cash or wallet with the + button, with its balance today.</p>`}
    <div class="cols">
      <div class="stack gap wide-gap">${groups.slice(0, 1).map(groupBlock)}${potsBlock}</div>
      <div class="stack gap wide-gap">${groups.slice(1).map(groupBlock)}${tilesBlock}</div>
    </div>
    ${adding && html`<${AccountSheet} onClose=${() => setAdding(false)} />`}
    ${manage && html`<${AccountSheet} account=${manage} ui=${ui} onClose=${() => setManage(null)} />`}
    ${iconFor && html`<${IconSheet} row=${iconFor} onClose=${() => setIconFor(null)} />`}
    ${pot && html`<${PotSheet} pot=${pot === 'new' ? null : pot} onClose=${() => setPot(null)} />`}
  </div>`;
}

// Set money aside inside an account, or change a pot.
function PotSheet({ pot, onClose }) {
  const holders = S.realAccounts().filter((a) => a.kind !== 'investment');
  const [f, setF] = useState(pot ? { name: pot.name, icon: pot.icon, account: pot.account, saved: String(Math.abs(pot.saved)), neg: pot.saved < 0, target: pot.target === '' ? '' : String(pot.target) }
    : { name: '', icon: DEFAULT_PIC.pot, account: holders[0] ? holders[0].id : '', saved: '', neg: false, target: '' });
  const [error, setError] = useState('');
  // What a pot is for, its icon, its account and its target are set once. On a pot that exists
  // they stay folded behind its header, so the sheet opens on the amount set aside.
  const [editing, setEditing] = useState(!pot);
  const acc = S.account(f.account);
  // The amount is typed without a sign (a phone's number pad has no minus) and a switch says
  // whether the pot is below zero. Below zero it sets nothing aside, so it cannot fall short.
  const others = acc ? S.potted(acc.id) - (pot && pot.account === acc.id ? Math.max(0, Number(pot.saved) || 0) : 0) : 0;
  const balance = acc ? S.balances()[acc.id] || 0 : 0;
  const amount = (Number(f.saved) || 0) * (f.neg ? -1 : 1);
  const free = balance - others - Math.max(0, amount);
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError('Say what the pot is for.');
    if (!acc) return setError('Choose the account that holds the money.');
    if (!(Number(f.saved) >= 0)) return setError(f.neg ? 'Enter how far below zero the pot is.' : 'Enter how much to set aside.');
    if (free < -0.004) return setError(`${acc.name} does not hold that much: it would be ${F.money(-free, acc.currency, { whole: true })} short.`);
    S.savePot(pot, { ...f, saved: amount }); toast(pot ? 'Pot updated' : 'Pot added'); onClose();
  };
  return html`<${Sheet} title=${pot ? 'Pot' : 'New pot'} onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      ${pot && html`<button type="button" class="row detailrow" id="pot-edit" aria-expanded=${editing} onClick=${() => setEditing(!editing)}>
        <${Glyph} row=${{ icon: f.icon }} fallback="wallet" /><span class="grow"><span class="title">${f.name.trim() || 'Unnamed'}</span><span class="meta">${acc ? 'Kept in ' + acc.name : 'No account'}${Number(f.target) > 0 && acc ? ' · target ' + F.money(Number(f.target), acc.currency, { whole: true }) : ''}</span></span>
        <span class="meta">${editing ? 'Close' : 'Edit'}</span><span class=${'chev' + (editing ? ' open' : '')}><${Icon} name="down" size=${16} stroke=${2} /></span></button>`}
      ${editing && html`
      <label for="pot-name">What it is for</label>
      <input id="pot-name" type="text" value=${f.name} placeholder="e.g. Guitar" onInput=${(e) => setF({ ...f, name: e.target.value })} />
      <span class="formlabel">Icon</span>
      <${IconChoices} value=${f.icon} onPick=${(icon) => setF({ ...f, icon })} first="accounts" />
      <span class="formlabel">Kept in</span>
      <${Select} id="pot-acc" label="Account" value=${f.account} onChange=${(account) => setF({ ...f, account })} options=${holders.map((a) => [a.id, iconed(a.icon, a.name)])} />
      ${pot && html`<label for="pot-target">Target (optional)</label><input id="pot-target" type="number" inputmode="decimal" min="0" step="any" value=${f.target} placeholder="20000" onInput=${(e) => setF({ ...f, target: e.target.value })} />`}
      `}
      ${pot ? html`<label for="pot-saved">${f.neg ? 'Below zero by' : 'Set aside now'}</label><input id="pot-saved" type="number" inputmode="decimal" min="0" step="any" value=${f.saved} placeholder="5000" onInput=${(e) => setF({ ...f, saved: e.target.value })} />`
      : html`<div class="pair">
        <div class="stack"><label for="pot-saved">${f.neg ? 'Below zero by' : 'Set aside now'}</label><input id="pot-saved" type="number" inputmode="decimal" min="0" step="any" value=${f.saved} placeholder="5000" onInput=${(e) => setF({ ...f, saved: e.target.value })} /></div>
        <div class="stack"><label for="pot-target">Target (optional)</label><input id="pot-target" type="number" inputmode="decimal" min="0" step="any" value=${f.target} placeholder="20000" onInput=${(e) => setF({ ...f, target: e.target.value })} /></div>
      </div>`}
      <button type="button" class="more plain potneg" id="pot-neg" role="switch" aria-checked=${f.neg} onClick=${() => setF({ ...f, neg: !f.neg })}>${f.neg ? 'Below zero · set money aside instead' : 'The pot is below zero?'}</button>
      ${acc && html`<div class=${'strip quiet' + (free < 0 ? ' short' : '')}><span>Free in ${acc.name} after this</span><b class=${free < 0 ? 'warn' : 'pos'}>${F.money(free, acc.currency, { whole: true })}</b></div>`}
      <p class="meta">${f.neg ? 'More was taken from the pot than was put in. It sets nothing aside and frees nothing: the account still has only what it holds.' : 'The money does not move. It stays in the account and in your net worth; Blip just stops counting it as free to spend.'}</p>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <button type="submit" class="btn primary wide">${pot ? 'Save' : 'Add pot'}</button>
      ${pot && html`<${ConfirmButton} label="Close this pot and free the money" confirmLabel="Tap again to close it" onConfirm=${() => { S.archivePot(pot); toast('Pot closed'); onClose(); }} />`}
    </form>
  <//>`;
}

const ACCOUNT_KINDS = [['bank', 'Bank'], ['cash', 'Cash'], ['wallet', 'Wallet'], ['investment', 'Investment']];

// Add an account, or manage one: rename it, change its icon or type, see its entries, archive it.
function AccountSheet({ account, onClose, ui }) {
  const [f, setF] = useState(account ? { name: account.name, kind: account.kind, currency: account.currency, opening: '', icon: account.icon || '' } : { name: '', kind: 'bank', currency: 'INR', opening: '', icon: '' });
  const [error, setError] = useState('');
  const [rate, setRate] = useState('');
  // Name, icon and type are chosen once. On an account that exists they stay folded away, so the
  // sheet opens on what one comes for: the balance, its transactions, a correction, archiving.
  const [editing, setEditing] = useState(!account);
  const kindName = (ACCOUNT_KINDS.find((k) => k[0] === f.kind) || ['', f.kind])[1];
  const needsRate = !account && f.currency === 'USD' && !S.hasRate();
  const balance = account ? S.balances()[account.id] || 0 : 0;
  const set = account ? S.potted(account.id) : 0;
  const empty = Math.abs(balance) < 0.005 && set === 0;
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError('Give the account a name.');
    if (needsRate) { if (!(Number(rate) > 0)) return setError('Enter today\'s rupees-per-dollar rate.'); S.setRateToday(Number(rate)); }
    if (account) { S.updateAccount(account, f); toast('Account updated'); } else S.addAccount(f);
    onClose();
  };
  return html`<${Sheet} title=${account ? 'Account' : 'New account'} onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      ${account && html`<div class="acchero">
        <span class="meta">Balance</span><span class="num xxl">${F.money(balance, account.currency)}</span>
        ${set > 0 && html`<span class="meta">${F.money(set, account.currency, { whole: true })} in pots · ${F.money(balance - set, account.currency, { whole: true })} free</span>`}
        <div class="actions"><button type="button" class="btn" onClick=${() => { onClose(); ui.showAccount(account.id); }}><${Icon} name="list" size=${16} />See its transactions</button>
          <button type="button" class="btn" onClick=${() => { onClose(); ui.setBalance(account.id); }}>Correct the balance</button></div>
      </div>`}
      ${account && html`<button type="button" class="row detailrow" id="acc-edit" aria-expanded=${editing} onClick=${() => setEditing(!editing)}>
        <${Glyph} row=${{ icon: f.icon }} fallback="wallet" /><span class="grow"><span class="title">${f.name || 'Unnamed'}</span><span class="meta">${kindName} · ${account.currency === 'USD' ? 'Dollars' : 'Rupees'}</span></span>
        <span class="meta">${editing ? 'Close' : 'Edit'}</span><span class=${'chev' + (editing ? ' open' : '')}><${Icon} name="down" size=${16} stroke=${2} /></span></button>`}
      ${editing && html`
      <label for="acc-name">Name</label>
      <input id="acc-name" type="text" value=${f.name} onInput=${(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Salary account" />
      <span class="formlabel">Icon</span>
      <${IconChoices} value=${f.icon} onPick=${(icon) => setF({ ...f, icon: f.icon === icon ? '' : icon })} first="accounts" />
      <span class="formlabel">Type</span>
      <${Seg} small id="acc-kind" options=${ACCOUNT_KINDS} value=${f.kind} onPick=${(kind) => setF({ ...f, kind })} />
      ${!account && html`<span class="formlabel">Currency</span>
        <${Seg} small id="acc-cur" options=${[['INR', 'Rupees ₹'], ['USD', 'Dollars $']]} value=${f.currency} onPick=${(currency) => setF({ ...f, currency })} />
        ${needsRate && html`<label for="acc-rate">Rupees per dollar today</label>
          <input id="acc-rate" type="number" inputmode="decimal" step="0.01" min="1" value=${rate} onInput=${(e) => setRate(e.target.value)} placeholder="e.g. 89.40" />`}
        <label for="acc-open">Balance today</label>
        <input id="acc-open" type="number" inputmode="decimal" step="any" value=${f.opening} onInput=${(e) => setF({ ...f, opening: e.target.value })} placeholder="0" />`}
      `}
      ${error && html`<p class="error" role="alert">${error}</p>`}
      ${editing && html`<button type="submit" class="btn primary wide">${account ? 'Save changes' : 'Add account'}</button>`}
      ${account && (empty
        ? html`<${ConfirmButton} label="Archive this account" confirmLabel="Tap again to archive" onConfirm=${() => { S.archiveAccount(account); toast('Account archived. Its history stays.'); onClose(); }} />`
        : html`<p class="meta">To archive this account, empty it first${set > 0 ? ' and close its pots' : ''}: move the ${F.money(balance, account.currency, { whole: true })} out with a transfer. An archived account keeps its history and is never deleted.</p>`)}
    </form>
  <//>`;
}

// ---- Lent and borrowed --------------------------------------------------

export function People({ ui }) {
  const bal = S.balances();
  const nw = S.netWorth();
  const txs = S.transactions();
  const card = (p) => {
    const mine = txs.filter((t) => t.account === p.id || t.to_account === p.id);
    const owes = p.kind === 'receivable';
    const outstanding = owes ? bal[p.id] : -bal[p.id];
    // Only transfers are lending and repaying. An expense "from" a person is a loan written off.
    const moves = mine.filter((t) => t.type === 'transfer');
    const lost = mine.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const given = moves.filter((t) => (owes ? t.to_account === p.id : t.account === p.id)).reduce((s, t) => s + t.amount, 0);
    const back = moves.filter((t) => (owes ? t.account === p.id : t.to_account === p.id));
    const say = (t) => { const d = S.describe(t); return d ? d.label : t.type === 'expense' ? 'Written off' : t.type === 'set' ? 'Balance set' : t.type === 'refund' ? 'Refund' : 'Entry'; };
    const returned = back.reduce((s, t) => s + (owes ? t.amount : Number(t.to_amount === '' ? t.amount : t.to_amount)), 0);
    const first = mine[mine.length - 1];
    const settled = outstanding < 0.005;
    return html`<section class=${'card' + (settled ? ' settled' : '')}>
      <div class="row static">
        <span class=${'avatar' + (owes ? '' : ' owe')} aria-hidden="true">${p.name.slice(0, 1).toUpperCase()}</span>
        <span class="grow"><span class="title">${p.name}</span><span class="meta">${first ? `${owes ? 'Lent' : 'Borrowed'} ${F.rupees(given)} · since ${F.shortDate(first.ts)}` : 'Nothing recorded yet'}</span></span>
        <span class="amt"><span class=${'strong lg' + (owes || settled ? '' : ' warn')}>${F.money(outstanding, p.currency)}</span><span class="meta">${settled ? (lost > 0 ? 'closed' : 'settled') : 'left'}</span></span>
      </div>
      ${(returned > 0 || lost > 0) && html`<div class="stack"><${Bar} used=${returned} total=${given} /><span class="meta">${[returned > 0 && `${F.rupees(returned)} repaid in ${F.count(back.length, 'payment')}`, lost > 0 && `${F.rupees(lost)} written off`].filter(Boolean).join(' · ')}</span></div>`}
      ${mine.length > 0 && html`<div class="timeline">
        ${mine.slice(0, 3).map((t) => html`<button type="button" class="tl" onClick=${() => ui.editTx(t)}><span class="meta">${F.shortDate(t.ts)}</span><span class="grow tlt">${say(t)}${t.note ? ' · ' + t.note : ''}</span><span>${F.money(t.amount, t.currency)}</span></button>`)}
      </div>`}
      ${!settled && html`<button type="button" class=${'btn wide' + (owes ? '' : ' primary')}
        onClick=${() => ui.openTx(newDraft({ mode: 'people', dir: owes ? 'repaid' : 'repay', person: p.id, expr: String(outstanding) }))}>${owes ? 'Record repayment' : 'Repay'}</button>`}
    </section>`;
  };
  const open = (p) => Math.abs(bal[p.id]) > 0.004;
  const sort = (list) => [...list].sort((a, b) => Number(open(b)) - Number(open(a)));
  const owed = sort(S.people().filter((p) => p.kind === 'receivable'));
  const owing = sort(S.people().filter((p) => p.kind === 'payable'));
  // Settled and closed loans are history: kept out of the way until asked for (the owner's choice).
  const [past, setPast] = useState(false);
  const settledCount = [...owed, ...owing].filter((p) => !open(p)).length;
  const column = (list, none) => {
    const shown = past ? list : list.filter(open);
    return shown.length ? shown.map(card) : html`<p class="empty">${list.length ? 'Nothing open.' : none}</p>`;
  };
  return html`<div class="view">
    <${Header} title="Lent and borrowed" back="#wallet">
      <button type="button" class="iconbtn" aria-label="Record lending or borrowing" onClick=${() => ui.openTx(newDraft({ mode: 'people' }))}><${Icon} name="plus" /></button>
    <//>
    <div class="two tiles">
      <div class="card"><span class="meta">Owed to you · ${owed.filter(open).length} open</span><${Num} cls="num xl" value=${nw.owedToYou} fmt=${F.rupees} /></div>
      <div class="card"><span class="meta">You owe · ${owing.filter(open).length} open</span><${Num} cls="num xl warn" value=${nw.youOwe} fmt=${F.rupees} /></div>
    </div>
    <div class="cols">
      <div class="stack gap"><h2 class="grouplabel">Owed to you</h2>${column(owed, 'Nobody owes you anything.')}</div>
      <div class="stack gap"><h2 class="grouplabel">You owe</h2>${column(owing, 'You owe nobody.')}</div>
    </div>
    ${settledCount > 0 && html`<button type="button" class="btn wide" id="people-past" aria-expanded=${past} onClick=${() => setPast(!past)}>${past ? 'Hide settled' : `Show ${settledCount} settled`}</button>`}
  </div>`;
}

// Cards in columns that end near each other. `cards` is a list of [key, card, rough height] in
// reading order; a card that is missing is skipped. Every way of sharing the cards out is tried
// (a few thousand at most) and the one with the shortest tallest column wins; among equals, the
// most even, then the one closest to reading order. The first card always leads the first column.
// The heights are the ones the cards really have: they are measured after drawing and before the
// screen paints, and the rough height only serves the first pass.
// Nothing is stretched to square the columns off: a card is as tall as its content.
function Stack({ cols, cards }) {
  const known = useRef({});
  const box = useRef(null);
  const [, redraw] = useState(0);
  const live = cards.filter(([, card]) => card).slice(0, 10);
  const n = Math.max(1, cols), hs = live.map(([key, , rough]) => (known.current[key] || rough) + 16);
  let best = null;
  const at = live.map(() => 0), tops = Array(n).fill(0);
  const tryFrom = (i) => {
    if (i === live.length) {
      const max = Math.max(...tops), spread = max - Math.min(...tops);
      if (!best || max < best.max - 1 || (max <= best.max + 1 && spread < best.spread - 1)) best = { max, spread, at: at.slice() };
      return;
    }
    for (let c = 0; c < (i === 0 ? 1 : n); c++) { at[i] = c; tops[c] += hs[i]; tryFrom(i + 1); tops[c] -= hs[i]; }
  };
  tryFrom(0);
  const out = Array.from({ length: n }, () => ({ keys: [], cards: [] }));
  live.forEach(([key, card], i) => { const to = out[best ? best.at[i] : 0]; to.keys.push(key); to.cards.push(card); });
  useLayoutEffect(() => {
    if (!box.current) return;
    let changed = false;
    [...box.current.children].forEach((col, i) => {
      if (col.children.length !== out[i].keys.length) return;
      [...col.children].forEach((el, j) => {
        const key = out[i].keys[j], h = el.offsetHeight, was = known.current[key];
        // A card that grows or shrinks a little must not send its neighbours to other columns.
        if (!was || Math.abs(was - h) > 24) { known.current[key] = h; changed = true; }
      });
    });
    if (changed) redraw((n) => n + 1);
  });
  return html`<div class="mcols" ref=${box}>${out.map((c) => html`<div class="mcol">${c.cards}</div>`)}</div>`;
}

// How many columns the screen has room for. Screens with cards of very different heights use this
// to stack cards into columns themselves, so no column ends short of the others.
function useCols() {
  const read = () => (window.matchMedia('(min-width: 1280px)').matches ? 3 : window.matchMedia('(min-width: 900px)').matches ? 2 : 1);
  const [n, setN] = useState(read());
  useEffect(() => { const f = () => setN(read()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return n;
}

// ---- Insights -----------------------------------------------------------

export function Insights({ tab, ui }) {
  const [month, setMonth] = useState(S.currentMonth());
  // Spending can be read for the month, the three months that end with it, or its calendar year.
  // Budgets are monthly, so there the month's name is not a button.
  const [span, setSpan] = useState(1);
  const backNow = () => { setMonth(S.currentMonth()); setSpan(1); };
  const tabs = [['insights', 'Spending', '#insights'], ['budgets', 'Budgets', '#budgets'], ['networth', 'Net worth', '#networth'], ['bundles', 'Bundles', '#bundles'], ['subs', html`<span class="mlong">Subscriptions</span><span class="mshort" aria-hidden="true">Subs</span>`, '#subs']];
  return html`<div class="view">
    <${Header} title="Insights" />
    <div class="toolbar"><${Seg} id="insight-tabs" options=${tabs} value=${tab} />${tab === 'insights' && html`<${MonthNav} steady month=${month} onChange=${setMonth} span=${span} onSpan=${setSpan} onReset=${backNow} />`}${tab === 'budgets' && html`<${MonthNav} steady month=${month} onChange=${setMonth} />`}</div>
    ${tab === 'insights' && html`<${Spending} month=${month} setMonth=${setMonth} span=${span} setSpan=${setSpan} />`}
    ${tab === 'budgets' && html`<${Budgets} month=${month} ui=${ui} />`}
    ${tab === 'networth' && html`<${NetWorthTab} />`}
    ${tab === 'bundles' && html`<${BundlesTab} ui=${ui} />`}
    ${tab === 'subs' && html`<${SubsTab} ui=${ui} />`}
  </div>`;
}

// "20 to 24 Oct 2026", "28 Oct to 2 Nov 2026", or one day.
function spanLabel(b) {
  const y = b.to.slice(0, 4);
  if (b.from === b.to) return `${F.shortDate(b.from)} ${y}`;
  return b.from.slice(0, 7) === b.to.slice(0, 7) ? `${Number(b.from.slice(8))} to ${F.shortDate(b.to)} ${y}` : `${F.shortDate(b.from)} to ${F.shortDate(b.to)} ${y}`;
}

// Trips, events and other stretches of days: what each cost, and on what.
function BundlesTab({ ui }) {
  const [openId, setOpenId] = useState('');
  const [edit, setEdit] = useState(null);   // null, 'new', or a bundle
  const [showLeft, setShowLeft] = useState(false);
  const [dayAt, setDayAt] = useState(null);
  const list = S.bundles();
  const today = S.today();
  const b = openId && S.bundle(openId);
  const sheet = edit && html`<${BundleSheet} bundle=${edit === 'new' ? null : edit} onClose=${() => setEdit(null)} onSaved=${(x) => setOpenId(x.id)} onRemoved=${() => setOpenId('')} />`;

  if (!b) {
    return html`<div class="stack gap">
      <div class="between"><p class="meta para">A bundle gathers everything you spend over a stretch of days: a trip, a festival, moving house. Nothing needs tagging; the dates do the work.</p>
        <button type="button" class="btn primary nowrap" onClick=${() => setEdit('new')}><${Icon} name="plus" size=${16} stroke=${2.25} />New bundle</button></div>
      ${list.length === 0 && html`<section class="card"><h2>No bundles yet</h2><p class="meta para">Make one for your next trip, or tell Claude the dates in chat. Past entries inside those dates join it at once.</p></section>`}
      <div class="catcols">
        ${list.map((x) => { const st = S.bundleStats(x); const state = today < x.from ? 'Upcoming' : today <= x.to ? `Day ${S.bundleDays({ from: x.from, to: today })} of ${st.days}` : ''; return html`<button type="button" class="card bundlecard" aria-label=${'Open ' + x.name} onClick=${() => { setOpenId(x.id); setDayAt(null); setShowLeft(false); }}>
          <span class="cathead"><span class="cattile" aria-hidden="true">${ico(x.icon, ico(DEFAULT_PIC.bundle))}</span>
            <span class="grow"><span class="title">${x.name}</span><span class="meta">${spanLabel(x)} · ${F.count(st.days, 'day')}</span></span>
            ${state && html`<span class="classchip need">${state}</span>`}
            <span class="amt"><span class="num">${F.rupees(st.total)}</span></span></span>
          ${st.byCat.length > 0 && html`<${StackBar} parts=${st.byCat.map((p) => ({ name: p.c.name, value: p.value, color: p.c.color || 'var(--muted)' }))} />`}
          <span class="meta">${st.count ? `${F.count(st.count, 'expense')} · ${F.rupees(st.total / st.days)} a day${st.byCat[0] ? ` · mostly ${st.byCat[0].c.name.toLowerCase()}` : ''}` : 'Nothing spent in it yet'}</span>
        </button>`; })}
      </div>
      ${sheet}
    </div>`;
  }

  const st = S.bundleStats(b);
  const perDay = st.total / st.days, extra = perDay - st.usualPerDay;
  const at = dayAt == null ? st.byDay.reduce((best, d, i) => (d.spent > st.byDay[best].spent ? i : best), 0) : Math.min(dayAt, st.byDay.length - 1);
  return html`<div class="dash" style=${{ '--cat': 'var(--accent)' }}>
    <section class="card big span2 bundlehead">
      <div class="between"><button type="button" class="more plain" onClick=${() => setOpenId('')}><${Icon} name="left" size=${14} stroke=${2} />All bundles</button>
        <button type="button" class="btn sm" onClick=${() => setEdit(b)}><${Icon} name="pencil" size=${14} />Edit</button></div>
      <div class="cathead static"><span class="cattile lg" aria-hidden="true">${ico(b.icon, ico(DEFAULT_PIC.bundle))}</span>
        <span class="grow"><h2 class="bundlename">${b.name}</h2><span class="meta">${spanLabel(b)} · ${F.count(st.days, 'day')}${today < b.from ? ' · upcoming' : today <= b.to ? ' · happening now' : ''} · ${b.budget === 'in' ? 'counts toward the budget' : 'outside the monthly budget'}</span></span></div>
      <div class="stats3 wide3">
        <div class="stack"><span class="meta">Spent</span><${Num} cls="num xl" value=${st.total} fmt=${F.rupees} /><span class="tiny dim">${F.count(st.count, 'expense')}</span></div>
        <div class="stack"><span class="meta">A day</span><span class="num xl">${F.rupees(perDay)}</span><span class="tiny dim">over ${F.count(st.days, 'day')}</span></div>
        <div class="stack"><span class="meta">Against ordinary days</span><span class=${'num xl ' + (extra > 0 ? 'warn' : 'pos')}>${st.usualPerDay > 0 ? F.rupees(extra, { sign: 'always' }) : '–'}</span><span class="tiny dim">${st.usualPerDay > 0 ? `a day; you usually spend ${F.rupees(st.usualPerDay)}` : 'no earlier spending to compare'}</span></div>
      </div>
    </section>

    ${st.byDay.length > 1 && html`<section class="card">
      <${CardHead} title="Day by day" />
      <${Columns} fill soft items=${st.byDay.map((d, i) => ({ label: st.byDay.length > 10 && i % 2 ? '' : String(Number(d.day.slice(8))), name: F.dayLong(d.day), value: d.spent }))} on=${at} pick=${setDayAt} height=${96} />
      <p class="readline"><span class="strong">${F.dayLong(st.byDay[at].day)}</span><span>${F.rupees(st.byDay[at].spent)}</span></p>
    </section>`}

    <section class="card">
      <${CardHead} title="Where it went" />
      ${st.byCat.length === 0 && html`<p class="meta">Nothing spent in it yet.</p>`}
      <div class="rows spread">
        ${st.byCat.slice(0, 6).map((p) => html`<div class="meter"><span class="between"><span class="title">${iconed(p.c.icon, p.c.name)}</span><span class="title">${F.rupees(p.value)}</span></span>
          <${Bar} used=${p.value} total=${st.byCat[0].value} color=${p.c.color || 'var(--text)'} /><span class="meta">${F.percent(p.value / st.total)} of the bundle</span></div>`)}
      </div>
    </section>

    <section class="span2 recent">
      <${CardHead} title=${`In this bundle · ${st.rows.length}`}><span class="meta">Open an entry to take it out</span><//>
      ${st.rows.length ? html`<div class="card list">${st.rows.map((t) => html`<${TxRow} t=${t} onOpen=${ui.editTx} time />`)}</div>` : html`<p class="empty">No entries on these days yet.</p>`}
      ${st.left.length > 0 && html`<button type="button" class="strip quiet plainbtn" aria-expanded=${showLeft} onClick=${() => setShowLeft(!showLeft)}><span>${st.left.length} on these days ${st.left.length === 1 ? 'was' : 'were'} kept out</span><b>${showLeft ? 'Hide' : 'Show'}</b></button>`}
      ${showLeft && html`<div class="card list">${st.left.map((t) => html`<${TxRow} t=${t} onOpen=${ui.editTx} time />`)}</div>`}
    </section>
    ${sheet}
  </div>`;
}

// Name a stretch of days.
function BundleSheet({ bundle, onClose, onSaved, onRemoved }) {
  const today = S.today();
  const [f, setF] = useState(bundle ? { name: bundle.name, icon: bundle.icon || '', from: bundle.from, to: bundle.to, budget: bundle.budget || '' } : { name: '', icon: DEFAULT_PIC.bundle, from: today, to: today, budget: '' });
  const [picking, setPicking] = useState('');   // '', 'from' or 'to'
  const [error, setError] = useState('');
  if (picking) return html`<${Sheet} title=${picking === 'from' ? 'First day' : 'Last day'} onClose=${() => setPicking('')}>
    <${WhenPicker} dayOnly allowFuture value=${f[picking] + 'T12:00'} onDone=${(day) => { setF((x) => (picking === 'from' ? { ...x, from: day, to: x.to < day ? day : x.to } : { ...x, to: day, from: x.from > day ? day : x.from })); setPicking(''); }} /><//>`;
  const preview = { type: 'expense', bundle: '' };
  const inside = S.transactions().filter((t) => t.type === 'expense' && t.bundle !== '-' && !t.bundle && S.dayKey(t.ts) >= f.from && S.dayKey(t.ts) <= f.to).length;
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError('Give the bundle a name.');
    const saved = S.saveBundle(bundle, f); toast(bundle ? 'Bundle saved' : `${saved.name} created`); onSaved(saved); onClose();
  };
  return html`<${Sheet} title=${bundle ? 'Bundle' : 'New bundle'} onClose=${onClose}>
    <form class="form catform" onSubmit=${save} style=${{ '--cat': 'var(--accent)' }}>
      <div class="catpreview"><span class="cattile lg" aria-hidden="true">${ico(f.icon, ico(DEFAULT_PIC.bundle))}</span>
        <div class="grow"><label class="sr" for="bundle-name">Name</label>
          <input id="bundle-name" class="nameinput" type="text" value=${f.name} placeholder="e.g. Shangarh trip" onInput=${(e) => { setError(''); setF({ ...f, name: e.target.value }); }} />
          <span class="meta">${spanLabel(f)} · ${F.count(S.bundleDays(f), 'day')}</span></div></div>
      <span class="formlabel">Icon</span>
      <${IconChoices} value=${f.icon} onPick=${(icon) => setF({ ...f, icon })} first="trips" />
      <div class="pair">
        <div class="stack"><span class="formlabel">First day</span><button type="button" id="bundle-from" class="selectbtn" onClick=${() => setPicking('from')}><span>${F.dayLong(f.from)}</span><${Icon} name="right" size=${16} stroke=${2} /></button></div>
        <div class="stack"><span class="formlabel">Last day</span><button type="button" id="bundle-to" class="selectbtn" onClick=${() => setPicking('to')}><span>${F.dayLong(f.to)}</span><${Icon} name="right" size=${16} stroke=${2} /></button></div>
      </div>
      <p class="meta">${inside ? `${F.count(inside, 'expense')} already recorded on these days will join it.` : 'No expenses are recorded on these days yet.'} Later you can take any entry out, or put one in from outside the dates, from that entry's "More details".</p>
      <span class="formlabel">Monthly budget</span>
      <${Seg} small id="bundle-budget" options=${[['', 'Left out'], ['in', 'Counts toward it']]} value=${f.budget} onPick=${(budget) => setF({ ...f, budget })} />
      <p class="meta">${f.budget === 'in' ? 'What you spend in it counts toward the month like any other spending.' : 'What you spend in it stays out of the monthly budget, so a trip does not wreck the month. It still shows everywhere as spending.'}</p>
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <button type="submit" class="btn primary wide">${bundle ? 'Save' : 'Create bundle'}</button>
      ${bundle && html`<${ConfirmButton} label="Remove this bundle" confirmLabel="Tap again: its entries become ordinary spending" onConfirm=${() => { S.archiveBundle(bundle); toast('Bundle removed. Its entries are untouched.'); onRemoved(); onClose(); }} />`}
    </form>
  <//>`;
}

// ---- subscriptions --------------------------------------------------------
const CYCLES = [['month', 'Monthly'], ['quarter', 'Every 3 months'], ['year', 'Yearly'], ['once', 'Once'], ['', 'As needed']];
const cycleName = (c) => (CYCLES.find((x) => x[0] === (c || '')) || CYCLES[4])[1];
// "5 Feb", or "5 Feb 2026" when that is not this year.
const dayYear = (day) => F.shortDate(day) + (day.slice(0, 4) === S.today().slice(0, 4) ? '' : ' ' + day.slice(0, 4));
// Where a subscription stands, in a few words.
function subLine(x, st) {
  if (st.status === 'new') return 'No payments linked yet';
  if (st.status === 'owned') return `Bought once · ${dayYear(st.last.day)}`;
  if (st.status === 'ended') return x.cycle === 'once' && st.last ? `Bought once · ${dayYear(st.last.day)}` : `Ended ${dayYear(st.until)}`;
  if (st.status === 'lapsed') return st.months ? `Ran out ${dayYear(st.until)}` : `Last paid ${dayYear(st.last.day)}`;
  if (st.status === 'due') return `${cycleName(x.cycle)} · ran out ${dayYear(st.until)}`;
  return st.months ? `${cycleName(x.cycle)} · until ${dayYear(st.until)}` : `As needed · last paid ${dayYear(st.last.day)}`;
}
const paidLine = (st) => `${F.count(st.payments.length, 'payment')}${st.first ? ` since ${dayYear(st.first.day)}` : ''}`;

// What is paid for again and again, or once for good: what runs now and what it costs a month,
// what was really paid, what runs out soon, and everything that was ever tried.
function SubsTab({ ui }) {
  const [openId, setOpenId] = useState('');
  const [edit, setEdit] = useState(null);   // null, 'new', or a subscription
  const [monthAt, setMonthAt] = useState(null);
  const [showPast, setShowPast] = useState(false);
  const o = S.subsOverview();
  const x = openId && S.sub(openId);
  const sheet = edit && html`<${SubSheet} sub=${edit === 'new' ? null : edit} onClose=${() => setEdit(null)} onSaved=${(y) => setOpenId(y.id)} onRemoved=${() => setOpenId('')} />`;
  const year = S.today().slice(0, 4);
  const row = ({ s: y, st }, right, small) => html`<button type="button" class="row subrow" aria-label=${'Open ' + y.name} onClick=${() => { setOpenId(y.id); const m = document.querySelector('main'); if (m) m.scrollTop = 0; }}>
    <span class="cattile" aria-hidden="true"><${SubIcon} icon=${y.icon} /></span>
    <span class="grow"><span class="title">${y.name}${st.status === 'due' && html`<span class="classchip want subdue">Renewed?</span>`}</span><span class="meta">${subLine(y, st)}</span></span>
    <span class="amt"><span class="num">${right}</span><span class="tiny dim">${small}</span></span>
  </button>`;

  if (!x) {
    // The month shown first is the latest one with a payment in it: on the 1st the new month is still empty.
    const paidLast = o.months.reduce((k, q, i) => (q.paid > 0 ? i : k), o.months.length - 1);
    const at = monthAt == null ? paidLast : monthAt, m = o.months[at];
    const parts = [...m.parts].sort((a, b) => b[1] - a[1]);
    return html`<div class="dash" style=${{ '--cat': 'var(--accent)' }}>
      <section class="card big wide subshead" id="subs-head">
        <div class="stack gap">
          <div class="between"><h2>Subscriptions</h2><button type="button" class="btn sm" id="sub-new" onClick=${() => setEdit('new')}><${Icon} name="plus" size=${14} stroke=${2.25} />Add</button></div>
          <div class="stats3 wide3 substats">
            <div class="stack"><span class="meta withinfo">A month<${More} id="subs-rate" say=${`What the ones running now cost a month. A yearly plan counts as a twelfth of its price, so this is steadier than what leaves your account in any one month.`} /></span><${Num} cls="num xl" value=${o.rate} fmt=${F.rupees} /><span class="tiny dim" id="subs-rate-note">${F.rupees(o.rate * 12)} a year</span></div>
            <div class="stack"><span class="meta">Last 12 months</span><span class="num xl" id="subs-paid">${F.rupees(o.last12)}</span><span class="tiny dim">paid · ${F.rupees(o.thisYear)} in ${year}</span></div>
            <div class="stack"><span class="meta">Of spending</span><span class="num xl">${o.spent12 > 0 ? F.percent(o.share) : '–'}</span><span class="tiny dim">in those 12 months</span></div>
          </div>
        </div>
        ${o.all.length > 0 && html`<div class="stack gap">
          <${Columns} fill soft items=${o.months.map((q) => ({ label: F.monthShort(q.month)[0], name: F.monthLabel(q.month), value: q.paid }))} on=${at} pick=${setMonthAt} height=${84} />
          <p class="readline"><span class="strong">Paid in ${F.monthLabel(m.month)}</span><span>${F.rupees(m.paid)}</span></p>
          <p class="meta" id="subs-month">${parts.length ? parts.slice(0, 4).map(([name, v]) => `${name} ${F.rupees(v)}`).join(' · ') + (parts.length > 4 ? ` · ${parts.length - 4} more` : '') : 'Nothing paid for a subscription that month.'}</p>
        </div>`}
      </section>

      ${o.all.length === 0 && html`<section class="card wide"><h2>None yet</h2><p class="meta para">Tell Claude what you pay for ("YouTube Premium, 89 a month") or log the payment as usual: Claude adds the subscription here and links what you paid. You can also add one yourself and link its payments from an entry's "More details".</p></section>`}

      ${o.running.length > 0 && html`<section class=${o.ahead.length ? 'span2' : 'wide'} id="subs-running">
        <${CardHead} title=${`Running · ${o.running.length}`}><span class="meta">A month, yearly plans spread out</span><//>
        <div class="card list">${o.running.map((y) => row(y, y.st.status === 'new' ? '–' : F.rupees(y.st.rate), y.st.status === 'new' ? '' : y.st.months === 12 ? `${F.rupees(y.st.last.amount)} a year` : `${F.rupees(y.st.last12)} in 12 months`))}</div>
      </section>`}

      ${o.ahead.length > 0 && html`<section class="card" id="subs-ahead">
        <${CardHead} title="Larger renewals ahead" />
        <div class="rows">${o.ahead.map(({ s: y, st }) => html`<button type="button" class="row slim subrow" onClick=${() => setOpenId(y.id)}>
          <span class="tile emoji" aria-hidden="true"><${SubIcon} icon=${y.icon} /></span>
          <span class="grow"><span class="title">${y.name}</span><span class="meta">${st.status === 'due' ? 'Ran out' : 'Paid until'} ${dayYear(st.until)}</span></span>
          <span class="num">${F.rupees(st.last.amount)}</span></button>`)}</div>
        <p class="meta">Plans paid by the year or the quarter: one payment of that size lands if each renews.</p>
      </section>`}

      ${o.owned.length > 0 && html`<section class="wide" id="subs-owned">
        <${CardHead} title=${`Bought once · ${o.owned.length}`}><span class="meta">What each has cost</span><//>
        <div class="card list">${o.owned.map((y) => row(y, F.rupees(y.st.total), `${F.rupees(y.st.perMonthHeld)} a month so far`))}</div>
      </section>`}

      ${o.past.length > 0 && html`<section class="wide" id="subs-past">
        <button type="button" class="strip quiet plainbtn" aria-expanded=${showPast} onClick=${() => setShowPast(!showPast)}><span>${o.past.length} you no longer pay for · ${F.rupees(o.past.reduce((t, y) => t + y.st.last12, 0))} in the last 12 months</span><b>${showPast ? 'Hide' : 'Show'}</b></button>
        ${showPast && html`<div class="card list">${o.past.map((y) => row(y, F.rupees(y.st.total), paidLine(y.st)))}</div>`}
      </section>`}
      ${sheet}
    </div>`;
  }

  const st = S.subStats(x);
  const months = o.months.map((q) => ({ month: q.month, paid: st.payments.filter((p) => p.day.slice(0, 7) === q.month).reduce((t, p) => t + p.amount, 0) }));
  return html`<div class="dash" style=${{ '--cat': 'var(--accent)' }}>
    <section class="card big wide bundlehead">
      <div class="between"><button type="button" class="more plain" id="sub-back" onClick=${() => setOpenId('')}><${Icon} name="left" size=${14} stroke=${2} />All subscriptions</button>
        <button type="button" class="btn sm" id="sub-edit" onClick=${() => setEdit(x)}><${Icon} name="pencil" size=${14} />Edit</button></div>
      <div class="cathead static"><span class="cattile lg" aria-hidden="true"><${SubIcon} icon=${x.icon} /></span>
        <span class="grow"><h2 class="bundlename">${x.name}</h2><span class="meta" id="sub-line">${subLine(x, st)}${x.note ? ` · ${x.note}` : ''}</span></span></div>
      <div class="stats3 wide3 substats">
        ${st.running ? html`<div class="stack"><span class="meta">A month</span><span class="num xl" id="sub-rate">${F.rupees(st.rate)}</span><span class="tiny dim">${st.months === 12 ? `${F.rupees(st.last.amount)} a year, paid at once` : st.months === 3 ? `${F.rupees(st.last.amount)} every 3 months` : st.months ? `${F.rupees(st.rate * 12)} a year at this price` : 'the last 90 days, evened out'}</span></div>`
        : st.status === 'owned' ? html`<div class="stack"><span class="meta">A month of having it</span><span class="num xl">${F.rupees(st.perMonthHeld)}</span><span class="tiny dim">over ${F.count(st.monthsHeld, 'month')} so far, and falling</span></div>`
        : html`<div class="stack"><span class="meta">A month</span><span class="num xl">–</span><span class="tiny dim">${st.status === 'new' ? 'link a payment to see it' : 'not running now'}</span></div>`}
        <div class="stack"><span class="meta">Last 12 months</span><span class="num xl">${F.rupees(st.last12)}</span><span class="tiny dim">${F.rupees(st.thisYear)} so far in ${year}</span></div>
        <div class="stack"><span class="meta">In all</span><span class="num xl">${F.rupees(st.total)}</span><span class="tiny dim">${paidLine(st)}</span></div>
      </div>
    </section>

    ${months.filter((q) => q.paid > 0).length > 1 && html`<section class="card wide">
      <${CardHead} title="Paid each month" />
      <${Columns} fill items=${months.map((q) => ({ label: F.monthShort(q.month)[0], name: F.monthLabel(q.month), value: q.paid }))} height=${72} label="Paid each month" />
    </section>`}

    <section class="wide recent">
      <${CardHead} title=${`Payments · ${st.rows.length}`}><span class="meta">Open one to change what it pays for</span><//>
      ${st.rows.length ? html`<div class="card list">${st.rows.map((t) => html`<${TxRow} t=${t} onOpen=${ui.editTx} day />`)}</div>` : html`<p class="empty">No payments linked yet. Open the entry that paid for it, then "More details", then "Subscription".</p>`}
    </section>
    ${sheet}
  </div>`;
}

// Name a subscription and say how long one payment covers.
function SubSheet({ sub, onClose, onSaved, onRemoved }) {
  const [f, setF] = useState(sub ? { name: sub.name, icon: sub.icon || '', cycle: sub.cycle || '', ended: sub.ended || '', note: sub.note || '' } : { name: '', icon: DEFAULT_PIC.sub, cycle: 'month', ended: '', note: '' });
  const [picking, setPicking] = useState(false);
  const [pics, setPics] = useState(false);
  const [error, setError] = useState('');
  if (picking) return html`<${Sheet} title="Ended on" onClose=${() => setPicking(false)}>
    <${WhenPicker} dayOnly value=${(f.ended || S.today()) + 'T12:00'} onDone=${(day) => { setF((y) => ({ ...y, ended: day })); setPicking(false); }} /><//>`;
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError('Give it a name.');
    const saved = S.saveSub(sub, f); toast(sub ? 'Subscription saved' : `${saved.name} added`); onSaved(saved); onClose();
  };
  return html`<${Sheet} title=${sub ? 'Subscription' : 'New subscription'} onClose=${onClose}>
    <form class="form catform" onSubmit=${save} style=${{ '--cat': 'var(--accent)' }}>
      <div class="catpreview"><span class="cattile lg" aria-hidden="true"><${SubIcon} icon=${f.icon} /></span>
        <div class="grow"><label class="sr" for="sub-name">Name</label>
          <input id="sub-name" class="nameinput" type="text" value=${f.name} placeholder="e.g. YouTube Premium" onInput=${(e) => { setError(''); setF({ ...f, name: e.target.value }); }} />
          <span class="meta">${cycleName(f.cycle)}${f.ended ? ` · ended ${dayYear(f.ended)}` : ''}</span></div></div>
      <span class="formlabel">One payment covers</span>
      <${Seg} small id="sub-cycle" options=${CYCLES.map(([id, label]) => [id, id === 'month' ? 'A month' : id === 'quarter' ? '3 months' : id === 'year' ? 'A year' : id === 'once' ? 'For good' : 'Varies'])} value=${f.cycle} onPick=${(cycle) => setF({ ...f, cycle })} />
      <p class="meta">${f.cycle === 'once' ? 'Bought one time and kept, like a lifetime unlock. It never runs out.' : f.cycle === '' ? 'No fixed length, like data top-ups. It counts as running while you keep paying.' : 'Blip reads whether it is running from the last payment: paid on the 5th, covered until the 5th a ' + (f.cycle === 'year' ? 'year' : f.cycle === 'quarter' ? 'quarter' : 'month') + ' later.'}</p>
      <div class="stack"><span class="formlabel">Ended</span>
        <div class="pair"><button type="button" id="sub-ended" class="selectbtn" onClick=${() => setPicking(true)}><span>${f.ended ? F.dayLong(f.ended) + ' ' + f.ended.slice(0, 4) : 'Not ended'}</span><${Icon} name="right" size=${16} stroke=${2} /></button>
          ${f.ended ? html`<button type="button" class="btn" onClick=${() => setF({ ...f, ended: '' })}>Clear</button>` : html`<button type="button" class="btn" id="sub-end-today" onClick=${() => setF({ ...f, ended: S.today() })}>Ended today</button>`}</div></div>
      <label class="stack" for="sub-note"><span class="formlabel">Note (optional)</span><input id="sub-note" type="text" value=${f.note} placeholder="The plan, what it is for" onInput=${(e) => setF({ ...f, note: e.target.value })} /></label>
      <button type="button" class="field morebtn" aria-expanded=${pics} onClick=${() => setPics(!pics)}><span class="meta">Picture</span><span class="moresum">${/^https:/.test(f.icon) ? 'From the web · Claude finds an app\'s own icon' : 'One of Blip\'s'}<${Icon} name="down" size=${16} stroke=${2} /></span></button>
      ${pics && html`<${IconChoices} value=${f.icon} onPick=${(icon) => setF({ ...f, icon })} first="categories" />`}
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <button type="submit" class="btn primary wide">${sub ? 'Save' : 'Add subscription'}</button>
      ${sub && html`<${ConfirmButton} label="Remove this subscription" confirmLabel="Tap again: its payments stay as ordinary spending" onConfirm=${() => { S.archiveSub(sub); toast('Removed. Its payments are untouched.'); onRemoved(); onClose(); }} />`}
    </form>
  <//>`;
}

function Spending({ month, setMonth, span = 1, setSpan }) {
  const cols = useCols();
  const [open, setOpen] = useState('');
  const [day, setDay] = useState(S.today());
  // `win` is the months being read: the month, the three that end with it, or its calendar year.
  const many = span > 1, isYear = span === 12, year = month.slice(0, 4), now = S.currentMonth(), today = S.today();
  const win = isYear ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`) : S.spanMonths(month, span);
  const stats = many ? S.spanStats(win) : S.monthStats(month);
  const cats = S.categories('expense').map((c) => ({ ...c, value: stats.byCat[c.id] || 0 })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
  // The bars: the year's twelve months, or the six months that end with this one.
  const months = (isYear ? win : S.spanMonths(month, 6)).map((m) => ({ m, v: S.monthStats(m).spent }));
  const past = months.filter((x) => x.v > 0 && (isYear ? x.m < now : x.m !== month));
  const avg = past.length ? past.reduce((s, x) => s + x.v, 0) / past.length : 0;
  // The last month read, and how far into it: all of it, or up to today.
  const last = isYear ? (year === now.slice(0, 4) ? now : `${year}-12`) : month;
  const spanDays = last === now ? new Date().getDate() : S.daysInMonth(last);
  const lastDay = `${last}-${String(spanDays).padStart(2, '0')}`;
  // Every day read: no earlier than the first entry, no later than today.
  const firstOf = win[0] + '-01', fromDay = firstOf < S.firstDay() && S.firstDay() <= lastDay ? S.firstDay() : firstOf;
  const heat = S.monthDays(month);
  const calendars = many ? win.map((m) => ({ month: m, days: S.monthDays(m) })) : [];
  const read = many ? calendars.flatMap((c) => c.days).filter((d) => d.day >= fromDay && d.day <= lastDay) : heat;
  const sel = read.find((d) => d.day === day && !d.future) || read.find((d) => d.day === today) || (many ? read[read.length - 1] : heat[0]);
  const selStats = S.dayStats(sel.day);
  const wk = many ? [0, 1, 2, 3, 4, 5, 6].map((w) => { const on = read.filter((d) => S.weekdayOf(d.day) === w); return on.length ? on.reduce((t, d) => t + d.spent, 0) / on.length : 0; }) : S.weekdayAverages();
  const wkTop = wk.indexOf(Math.max(...wk));
  const [wkPick, setWkAt] = useState(null);
  const wkAt = wkPick == null ? wkTop : wkPick;
  const parts = S.dayparts(many ? win : month);
  // Like for like: the stretch of the same length before this one (for a year, the year before),
  // its last month through the same day. One that begins before the first entry is not whole,
  // so it is not compared with.
  const before = isYear ? win.filter((m) => m <= last).map((m) => S.shiftMonth(m, -12)) : S.spanMonths(S.shiftMonth(month, -span), span);
  const prevSame = many && before[0] + '-01' < S.firstDay() ? 0 : before.slice(0, -1).reduce((t, m) => t + S.monthStats(m).spent, 0) + S.statsThrough(before[before.length - 1], spanDays).spent;
  const against = isYear ? `Against ${Number(year) - 1}${last === now ? ', same days' : ''}` : many ? 'Against the 3 months before' : `Against ${F.monthShort(S.shiftMonth(month, -1))}, same days`;
  const perDay = stats.spent / (many ? Math.max(1, read.length) : spanDays);
  const notes = S.topNotes(many ? win : month, 4);
  const noteMax = notes.length ? notes[0].total : 1;
  const period = isYear ? year : many ? 'these three months' : F.monthLabel(month);
  // The sub-categories (or categories with none) that count as wants by default, largest first.
  const wants = Object.entries(stats.bySub).map(([k, value]) => { const [c, sub] = k.split('/'); const row = (sub && S.subcategory(c, sub)) || S.category(c); return { name: row ? row.name : 'Other', value, cls: S.defaultClass(c, sub) }; })
    .filter((w) => w.cls === 'want' && w.value > 0).sort((a, b) => b.value - a.value).slice(0, 3);
  const chartCard = html`<section class="elastic card chartcard">
      <div class="charttop">
        <${Donut} parts=${cats.map((c) => ({ id: c.id, name: c.name, value: c.value, color: c.color }))} total=${stats.spent} label="Spent" active=${open} />
        <div class="chartstats">
          <div class="stack"><span class="meta">${against}</span><span class="strong lg">${prevSame > 0 ? F.rupees(stats.spent - prevSame, { sign: 'always' }) : '–'}</span></div>
          <div class="stack"><span class="meta">A day, on average</span><span class="strong lg">${F.rupees(perDay)}</span></div>
          <div class="stack"><span class="meta">Biggest slice</span><span class="strong lg">${cats.length ? `${cats[0].name} · ${F.percent(cats[0].value / stats.spent)}` : '–'}</span></div>
        </div>
      </div>
      <div class="between"><span class="meta">${isYear ? `${year} · tap a bar to open that month` : 'Six months · tap a bar to open that month'}</span><span class="meta">${avg ? 'avg ' + F.compactRupees(avg) : ''}</span></div>
      <${Columns} fill items=${months.map((x) => ({ label: months.length > 6 ? F.monthShort(x.m).slice(0, 1) : F.monthShort(x.m), name: F.monthLabel(x.m), value: x.v }))} on=${isYear ? months.map((_, i) => i) : many ? [3, 4, 5] : 5} pick=${(i) => { setMonth(months[i].m); if (many && setSpan) setSpan(1); }} height=${84} />
    </section>`;
  const listCard = html`<section class="elastic card list">
      ${cats.length === 0 && html`<p class="empty">No spending recorded in ${period}.</p>`}
      ${cats.map((c) => {
        const subs = S.subcategories(c.id).map((s) => ({ ...s, value: stats.bySub[c.id + '/' + s.id] || 0 })).filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
        const direct = stats.bySub[c.id + '/'] || 0;
        const isOpen = open === c.id;
        return html`<button type="button" class="row" aria-expanded=${isOpen} onClick=${() => setOpen(isOpen ? '' : c.id)}>
            <${Glyph} row=${c} size=${32} /><span class="grow"><span class="title">${c.name}</span><span class="catbar"><i style=${{ width: (c.value / cats[0].value) * 100 + '%', background: c.color }}></i></span></span>
            <span class="meta share">${Math.round((c.value / stats.spent) * 100)}%</span><span class="title fixed">${F.rupees(c.value)}</span>
            <span class="chev"><${Icon} name=${isOpen ? 'down' : 'right'} size=${16} stroke=${2} /></span>
          </button>
          ${isOpen && html`<div class="subs">
            ${subs.map((s) => html`<div class="subrow"><span class="subicon" aria-hidden="true">${ico(s.icon, '·')}</span><span class="grow">${s.name}</span><span>${F.rupees(s.value)}</span></div>`)}
            ${direct > 0 && html`<div class="subrow"><span class="subicon" aria-hidden="true">·</span><span class="grow">No sub-category</span><span>${F.rupees(direct)}</span></div>`}
          </div>`}`;
      })}
    </section>`;
  const needsCard = stats.spent > 0 && html`<section class="card">
      <${CardHead} title="Needs and wants" href="#categories" link="Set per category" />
      <${StackBar} parts=${[{ name: 'Needs', value: stats.byClass.need, color: 'var(--accent)' }, { name: 'Wants', value: stats.byClass.want, color: 'var(--usd)' }, { name: 'Not set', value: stats.byClass[''], color: 'var(--dim)' }]} />
      <div class="stats3 wide3">
        <div class="stack"><span class="meta"><i class="dot" style=${{ background: 'var(--accent)' }}></i>Needs</span><span class="strong lg">${F.rupees(stats.byClass.need)}</span><span class="meta">${F.percent(stats.byClass.need / stats.spent)}</span></div>
        <div class="stack"><span class="meta"><i class="dot" style=${{ background: 'var(--usd)' }}></i>Wants</span><span class="strong lg">${F.rupees(stats.byClass.want)}</span><span class="meta">${F.percent(stats.byClass.want / stats.spent)}</span></div>
        <div class="stack"><span class="meta"><i class="dot" style=${{ background: 'var(--dim)' }}></i>Not set</span><span class="strong lg">${F.rupees(stats.byClass[''])}</span><span class="meta">${F.percent(stats.byClass[''] / stats.spent)}</span></div>
      </div>
      ${wants.length > 0 && html`<p class="readline"><span class="strong">Biggest wants</span><span>${wants.map((w) => `${w.name} ${F.rupees(w.value)}`).join(' · ')}</span></p>`}
    </section>`;
  const dayCard = html`<section class="card">
      <${CardHead} title="Day by day" />
      ${many ? html`<${MiniMonths} months=${calendars.map((c) => ({ month: c.month, days: c.days.map((d) => ({ ...d, before: d.day < fromDay })) }))} selected=${sel.day} onSelect=${setDay} />` : html`<${Heatmap} days=${heat} selected=${sel.day} onSelect=${setDay} />`}
      <p class="readline"><span class="strong">${F.dayLong(sel.day)}${many ? ' ' + sel.day.slice(0, 4) : ''}</span><span>${F.rupees(selStats.spent)} · ${F.count(selStats.count, 'expense')}</span></p>
    </section>`;
  const weekdayCard = html`<section class="elastic card">
      <${CardHead} title="By weekday"><span class="meta">${many ? 'average over the period' : 'average, last 12 weeks'}</span><//>
      <${Columns} fill items=${wk.map((v, i) => ({ label: F.WEEKDAYS[i], name: F.WEEKDAYS[i], value: v }))} on=${wkAt} pick=${setWkAt} height=${96} />
      <p class="readline"><span class="strong">${F.WEEKDAYS[wkAt]}s${wkAt === wkTop ? ' cost most' : ''}</span><span>${F.rupees(wk[wkAt])} on average${wkAt !== wkTop && wk[wkTop] > 0 ? ` · ${F.percent(wk[wkAt] / wk[wkTop])} of ${F.WEEKDAYS[wkTop]}s` : ''}</span></p>
    </section>`;
  const timeCard = html`<section class="card">
      <${CardHead} title="By time of day" />
      <div class="rows">
        ${parts.map((p) => html`<div class="meter"><span class="between"><span><span class="title">${p.label}</span> <span class="meta">${p.hint}</span></span><span class="title">${F.rupees(p.total)}</span></span>
          <${Bar} used=${p.total} total=${Math.max(...parts.map((x) => x.total), 1)} color="var(--usd)" /><span class="meta">${F.count(p.count, 'expense')}</span></div>`)}
      </div>
    </section>`;
  const notesCard = html`<section class="card">
      <${CardHead} title="What it went on"><span class="meta">by note</span><//>
      <div class="rows">
        ${notes.length === 0 && html`<p class="meta">${many ? 'Nothing in this period.' : 'Nothing yet this month.'}</p>`}
        ${notes.map((x) => html`<div class="meter"><span class="between"><span class="title">${x.label}</span><span class="title">${F.rupees(x.total)}</span></span>
          <${Bar} used=${x.total} total=${noteMax} color=${x.color || 'var(--text)'} /><span class="meta">${F.count(x.count, 'time')}</span></div>`)}
      </div>
    </section>`;
  return html`<${Stack} cols=${cols} cards=${[['chart', chartCard, 380], ['list', listCard, 450], ['needs', needsCard, 200], ['day', dayCard, isYear ? 360 : many ? 220 : 320], ['weekday', weekdayCard, 215], ['time', timeCard, 330], ['notes', notesCard, 330]]} />`;
}

// The month's plan: one total, the pace against it, and the limits set inside it. A limit on one
// kind of spending is a goal (kept in goals, shown on Home too); this screen is where it is read
// against the month.
function Budgets({ month, ui }) {
  const [editing, setEditing] = useState(false);
  const [goalSheet, setGoalSheet] = useState(null);   // null, 'new', or a goal
  const stats = S.monthStats(month);
  const overall = S.budgetFor('*');
  const spent = stats.budgeted;   // what the budget counts; stats.outside is real spending it leaves out
  const p = pace(month, spent, overall);
  const isNow = month === S.currentMonth();
  const dom = new Date().getDate();
  const total = S.daysInMonth(month);
  const daysLeft = isNow ? total - dom + 1 : 0;
  const left = overall - spent;
  const projected = isNow ? (spent / dom) * total : spent;
  // The entries behind the number: what the budget counts this month, largest or latest first.
  const [order, setOrder] = useState('big');
  const signed = (t) => S.toInr(t.amount, t.currency, S.dayKey(t.ts)) * (t.type === 'refund' ? -1 : 1);
  const counted = S.transactions().filter((t) => S.monthKey(t.ts) === month && (t.type === 'expense' || t.type === 'refund') && S.inBudget(t));
  const countedTop = (order === 'big' ? [...counted].sort((a, b) => signed(b) - signed(a)) : counted).slice(0, 6);
  // The same entries added up by where they were filed: each category, and inside it each sub-category.
  const [openCat, setOpenCat] = useState('');
  const byCat = new Map();
  for (const t of counted) {
    const g = byCat.get(t.category) || { id: t.category, value: 0, subs: new Map() };
    g.value += signed(t); g.subs.set(t.subcategory || '', (g.subs.get(t.subcategory || '') || 0) + signed(t));
    byCat.set(t.category, g);
  }
  const countedCats = [...byCat.values()].filter((g) => g.value > 0).sort((a, b) => b.value - a.value);
  const countedSum = countedCats.reduce((x, g) => x + g.value, 0);
  const limits = I.monthLimits(month);
  // "Left to spend" overstates what is free while known bills are still to come this month.
  const coming = isNow ? S.repeatsBetween(S.addDays(S.today(), 1), `${month}-${String(total).padStart(2, '0')}`).filter((x) => x.rule.type === 'expense') : [];
  const comingSum = coming.reduce((sum, x) => sum + S.toInr(x.rule.amount, (S.account(x.rule.account) || {}).currency || 'INR'), 0);
  const row = (l) => {
    const near = l.spent / l.limit >= 0.85;
    return html`<button type="button" class="budgetrow" onClick=${() => setGoalSheet(l.goal)}>
      <span class="between baseline"><span class="title">${hasIcon(l.icon) && html`<span class="inlineicon" aria-hidden="true">${ico(l.icon)}</span>`}${l.label}${near && html` <span class="warn small">${l.spent > l.limit ? F.rupees(l.spent - l.limit) + ' over' : F.rupees(l.limit - l.spent) + ' left'}</span>`}</span>
        <span><span class="title">${F.rupees(l.spent)}</span> <span class="meta">of ${F.rupees(l.limit)}</span></span></span>
      <${Bar} used=${l.spent} total=${l.limit} pace=${isNow ? dom / total : null} warn=${near} />
    </button>`;
  };
  return html`<div class="dash budgets">
    <section class="card">
      ${overall > 0 ? html`<div class="between end">
        <div class="stack"><span class="meta">${left >= 0 ? 'Left to spend' : 'Over budget by'}</span><${Num} cls="num xxl" value=${Math.abs(left)} fmt=${F.rupees} /></div>
        ${isNow && left > 0 && html`<div class="stack right"><span class="strong pos">${F.rupees(left / daysLeft)} a day</span><span class="meta">for ${F.count(daysLeft, 'day')}</span></div>`}
      </div>
      <${Bar} used=${spent} total=${overall} pace=${p && p.share} warn=${left < 0} />
      <div class="between"><span class="meta">${F.rupees(spent)} of ${F.rupees(overall)}</span>${p && html`<span class=${p.diff > 0 ? 'warn small' : 'pos small'}>${p.text}</span>`}</div>
      ${coming.length > 0 && html`<a class="strip quiet comingline" href="#repeats"><span>${F.count(coming.length, 'repeat')} to come · ${F.rupees(comingSum)}</span>${left > 0 && html`<b>${F.rupees(Math.max(0, left - comingSum))} free after</b>`}</a>`}`
      : html`<div class="stack"><span class="meta">Spent in ${F.monthLabel(month)}</span><${Num} cls="num xxl" value=${spent} fmt=${F.rupees} /></div>
      <p class="meta">No monthly budget yet. Set one and this screen shows what is left and how much a day keeps you inside it.</p>`}
      ${stats.outsideCount > 0 && html`<button type="button" class="strip quiet outline" id="budget-outside" onClick=${() => ui.showOutside(month)}><span>${F.count(stats.outsideCount, 'expense')} left out of the budget</span><b>${F.rupees(stats.outside)}<${Icon} name="right" size=${14} stroke=${2} /></b></button>`}
      <div class="statgrid fill">
        <div class="stack"><span class="meta">${stats.outside > 0 ? 'Counted so far' : 'Spent so far'}</span><span class="strong lg">${F.rupees(spent)}</span><span class="tiny dim">${F.count(stats.count - stats.outsideCount, 'expense')}</span></div>
        <div class="stack"><span class="meta">${isNow ? 'An even pace by today' : 'Budget'}</span><span class="strong lg">${overall > 0 ? F.rupees(isNow ? overall * dom / total : overall) : '–'}</span><span class="tiny dim">${isNow ? `day ${dom} of ${total}` : F.monthLabel(month)}</span></div>
        <div class="stack"><span class="meta">${isNow ? 'At this rate, month end' : 'Ended at'}</span><span class=${'strong lg ' + (projected > overall && overall > 0 ? 'warn' : 'pos')}>${F.rupees(projected)}</span><span class="tiny dim">${overall > 0 ? (projected > overall ? F.rupees(projected - overall) + ' over' : F.rupees(overall - projected) + ' under') : 'no budget set'}</span></div>
        <div class="stack"><span class="meta">Needs · wants</span><span class="strong lg">${stats.spent > 0 ? `${F.percent(stats.byClass.need / stats.spent)} · ${F.percent(stats.byClass.want / stats.spent)}` : '–'}</span><span class="tiny dim">of what was spent</span></div>
      </div>
      <button type="button" class="btn wide" onClick=${() => setEditing(true)}>${overall > 0 ? 'Change monthly budget' : 'Set a monthly budget'}</button>
    </section>
    <section class="card">
      <${CardHead} title="Spending against an even pace" />
      <${PaceChart} days=${S.monthDays(month).map((d) => ({ ...d, spent: d.budgeted }))} budget=${overall} />
      <div class="legend"><span><i class="dash solid"></i>Spent so far</span><span><i class="dash dotted"></i>Even pace to budget</span></div>
    </section>
    <section class="card span2 limits">
      <${CardHead} title="Limits inside the month"><button type="button" class="more plain" onClick=${() => setGoalSheet('new')}><${Icon} name="plus" size=${14} stroke=${2.25} />Add a limit</button><//>
      ${limits.length === 0 ? html`<p class="meta">A limit keeps one kind of spending under an amount each month, such as food under ₹14,000. It is a goal: it also shows under Goals on Home, and Blip tells you when it is close.</p>`
        : html`<div class="budgetlist">${limits.map(row)}</div>`}
    </section>
    <section class="card span2 counted">
      <${CardHead} title="Counted toward the budget" />
      ${counted.length > 1 && html`<${Seg} small tabs id="counted-order" options=${[['big', 'Largest'], ['new', 'Latest'], ['cat', 'By category']]} value=${order} onPick=${setOrder} />`}
      ${counted.length === 0 ? html`<p class="meta">Nothing in ${F.monthLabel(month)} counts toward the budget yet.</p>`
        : html`${order === 'cat' ? html`<div class="countedcats">
            ${[countedCats.slice(0, Math.ceil(countedCats.length / 2)), countedCats.slice(Math.ceil(countedCats.length / 2))].map((half) => html`<div class="catcol">${half.map((g) => {
              const c = S.category(g.id) || { id: g.id, name: g.id || 'Uncategorised', color: '', icon: '' }, isOpen = openCat === g.id;
              const subs = [...g.subs.entries()].filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
              return html`<button type="button" class="row" aria-expanded=${isOpen} onClick=${() => setOpenCat(isOpen ? '' : g.id)}>
                  <${Glyph} row=${c} size=${32} /><span class="grow"><span class="title">${c.name}</span><span class="catbar"><i style=${{ width: (g.value / countedCats[0].value) * 100 + '%', background: c.color || 'var(--text)' }}></i></span></span>
                  <span class="meta share">${Math.round((g.value / countedSum) * 100)}%</span><span class="title fixed">${F.rupees(g.value)}</span>
                  <span class="chev"><${Icon} name=${isOpen ? 'down' : 'right'} size=${16} stroke=${2} /></span>
                </button>
                ${isOpen && html`<div class="subs">
                  ${subs.map(([id, v]) => { const x = id && S.subcategory(g.id, id); return html`<button type="button" class="subrow link" onClick=${() => ui.showBudget(month, 'new', g.id, id)} disabled=${!id}><span class="subicon" aria-hidden="true">${ico(x && x.icon, '·')}</span><span class="grow">${x ? x.name : id || 'No sub-category'}</span><span>${F.rupees(v)}</span>${id && html`<${Icon} name="right" size=${14} stroke=${2} />`}</button>`; })}
                  <button type="button" class="subrow link" onClick=${() => ui.showBudget(month, 'new', g.id)}><span class="subicon" aria-hidden="true"></span><span class="grow">All of ${c.name} in Activity</span><${Icon} name="right" size=${14} stroke=${2} /></button>
                </div>`}`;
            })}</div>`)}
          </div>` : html`<div class="countedlist">${countedTop.map((t) => html`<${TxRow} key=${t.id} t=${t} onOpen=${ui.editTx} day />`)}</div>`}
          <button type="button" class="btn wide" id="counted-all" onClick=${() => ui.showBudget(month, order === 'cat' ? 'new' : order)}>${order === 'cat' || counted.length > countedTop.length ? `View all ${counted.length} in Activity` : 'Open these in Activity'}</button>`}
    </section>
    ${editing && html`<${BudgetSheet} amount=${overall} onClose=${() => setEditing(false)} />`}
    ${goalSheet && html`<${GoalSheet} goal=${goalSheet === 'new' ? null : goalSheet} preset=${{ kind: 'cap', period: 'month' }} ui=${ui} onClose=${() => setGoalSheet(null)} />`}
  </div>`;
}

function BudgetSheet({ amount, onClose }) {
  const [v, setV] = useState(amount ? String(amount) : '');
  const save = (e) => { e.preventDefault(); S.setBudget('*', Math.max(0, Number(v) || 0)); onClose(); };
  return html`<${Sheet} title="Monthly budget" onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      <label for="budget-amount">Rupees per month, for all spending</label>
      <input id="budget-amount" type="number" inputmode="numeric" step="100" min="0" value=${v} onInput=${(e) => setV(e.target.value)} placeholder="0 removes the budget" />
      <button type="submit" class="btn primary wide">Save budget</button>
    </form>
  <//>`;
}

// The spans Home's net worth chart steps through, in the order a click takes them.
const TREND_SPANS = [[91, 'Past 3 months'], [182, 'Past 6 months'], [365, 'Past year'], [30, 'Past month']];
const RANGES = [['1W', 7, 'Past week'], ['1M', 30, 'Past month'], ['3M', 91, 'Past 3 months'], ['6M', 182, 'Past 6 months'], ['YTD', 0, 'This year'], ['1Y', 365, 'Past year'], ['MAX', -1, 'All time']];
const SERIES = [['total', 'Net worth'], ['cash', 'Bank'], ['usd', 'Dollars'], ['inv', 'Invested']];
const SERIES_NAME = { total: 'Net worth', cash: 'Cash and bank', usd: 'Dollars', inv: 'Investments' };

function NetWorthTab() {
  const [range, setRange] = useState('6M');
  const [series, setSeries] = useState('total');
  const [idx, setIdx] = useState(null);
  const all = S.netWorthDaily();
  const today = S.today();
  const [, days, rangeName] = RANGES.find((r) => r[0] === range);
  const from = days < 0 ? all[0].day : days === 0 ? today.slice(0, 4) + '-01-01' : S.addDays(today, -days);
  let pts = all.filter((p) => p.day >= from);
  if (pts.length < 2) pts = all.slice(-2);
  if (pts.length < 2) return html`<p class="empty">A trend appears once there are a couple of days of history.</p>`;
  const at = idx == null ? pts.length - 1 : Math.min(idx, pts.length - 1);
  const first = pts[0], cur = pts[at];
  const v = cur[series], v0 = first[series], change = v - v0;
  const vals = pts.map((p) => p[series]);
  const hi = Math.max(...vals), lo = Math.min(...vals);
  const dayOf = (val) => pts[vals.indexOf(val)].day;
  const signed = (x) => F.rupees(x, { sign: 'always' });
  const rel = (x, base) => (Math.abs(base) > 0.5 ? ` (${x >= 0 ? '+' : '−'}${(Math.abs(x / base) * 100).toFixed(1)}%)` : '');

  const groups = [['Cash and bank', 'cash', 1], ['Dollars', 'usd', 1], ['Investments', 'inv', 1], ['Owed to you', 'owed', 1], ['You owe', 'owe', -1]]
    .map(([name, key, good]) => ({ name, key, good, now: cur[key], moved: cur[key] - first[key] })).filter((g) => Math.abs(g.now) > 0.5 || Math.abs(g.moved) > 0.5);
  const assets = cur.cash + cur.usd + cur.inv + cur.owed || 1;
  const b0 = S.balances(first.day + 'T23:59'), b1 = S.balances(cur.day + 'T23:59');
  const movers = S.accounts().map((a) => ({ a, now: b1[a.id] || 0, moved: (b1[a.id] || 0) - (b0[a.id] || 0) }))
    .filter((m) => Math.abs(m.moved) > 0.005).sort((p, q) => Math.abs(S.toInr(q.moved, q.a.currency)) - Math.abs(S.toInr(p.moved, p.a.currency))).slice(0, 6);
  const months = S.netWorthSeries(12);
  const steps = months.slice(1).map((m, i) => ({ label: F.monthShort(m.month).slice(0, 1), name: F.monthLabel(m.month), value: Math.abs(m.total - months[i].total), dim: m.total < months[i].total }));
  const [stepPick, setStepAt] = useState(null);
  const stepAt = stepPick == null || stepPick >= steps.length ? steps.length - 1 : stepPick;

  return html`<div class="dash">
    <section class="card span2">
      <${Seg} small tabs options=${SERIES} value=${series} onPick=${(k) => { setSeries(k); setIdx(null); }} />
      <div class="stack nwhead">
        <span class="meta">${SERIES_NAME[series]}${idx != null ? ' on ' + F.dayLong(cur.day) : ' today'}</span>
        ${idx == null ? html`<${Num} cls="hero" value=${v} fmt=${F.rupees} />` : html`<span class="hero">${F.rupees(v)}</span>`}
        <span class=${'small ' + (change >= 0 ? 'pos' : 'warn')}>${signed(change)}${rel(change, v0)}
          <span class="meta"> ${idx == null ? `${rangeName.toLowerCase()} · ${F.shortDate(first.day)} to ${F.shortDate(cur.day)}` : `since ${F.shortDate(first.day)}`}</span></span>
      </div>
      <${ScrubChart} key=${series + range} points=${pts.map((p) => ({ day: p.day, v: p[series] }))} index=${idx} onScrub=${setIdx} />
      <${Seg} small tabs options=${RANGES.map(([k]) => [k, k])} value=${range} onPick=${(k) => { setRange(k); setIdx(null); }} />
      <p class="tiny dim">Drag across the chart to read any day. Dollars are valued at each day's exchange rate; today uses ₹${S.rateNow()}.</p>
    </section>

    <section class="card">
      <${CardHead} title=${rangeName} />
      <div class="statgrid fill" key=${series + range}>
        <div class="stack"><span class="meta">Change</span><span class=${'strong lg ' + (change >= 0 ? 'pos' : 'warn')}>${signed(change)}</span><span class="tiny dim">${rel(change, v0).trim() || 'from a standing start'}</span></div>
        <div class="stack"><span class="meta">A month, on average</span><span class="strong lg">${signed(change / Math.max(1, vals.length / 30.4))}</span><span class="tiny dim">at this period's rate</span></div>
        <div class="stack"><span class="meta">Started at</span><span class="strong">${F.rupees(v0)}</span><span class="tiny dim">${F.shortDate(first.day)}</span></div>
        <div class="stack"><span class="meta">Average</span><span class="strong">${F.rupees(vals.reduce((sum, x) => sum + x, 0) / vals.length)}</span><span class="tiny dim">over ${F.count(vals.length, 'day')}</span></div>
        <div class="stack"><span class="meta">Highest</span><span class="strong pos">${F.rupees(hi)}</span><span class="tiny dim">${F.shortDate(dayOf(hi))}</span></div>
        <div class="stack"><span class="meta">Lowest</span><span class="strong">${F.rupees(lo)}</span><span class="tiny dim">${F.shortDate(dayOf(lo))}</span></div>
      </div>
    </section>

    <section class="card">
      <${CardHead} title=${idx == null ? 'Where it sits' : 'Where it sat on ' + F.shortDate(cur.day)} />
      <div class="rows spread">
        ${groups.map((g) => html`<div class="row static slim"><span class="grow"><span class="title">${g.name}</span>
            <span class="catbar"><i style=${{ width: Math.min(100, (Math.abs(g.now) / assets) * 100) + '%', background: g.good < 0 ? 'var(--warn)' : g.key === 'usd' ? 'var(--usd)' : 'var(--accent)' }}></i></span></span>
          <span class="amt"><span class=${'title' + (g.good < 0 ? ' warn' : '')}>${F.rupees(g.good < 0 ? -g.now : g.now)}</span>
            <span class=${'delta ' + (Math.abs(g.moved) < 0.5 ? '' : g.moved * g.good > 0 ? 'good' : 'bad')}>${Math.abs(g.moved) < 0.5 ? 'no change' : signed(g.moved)}</span></span></div>`)}
      </div>
    </section>

    ${movers.length > 0 && html`<section class="card">
      <${CardHead} title="What moved"><span class="meta">${F.shortDate(first.day)} to ${F.shortDate(cur.day)}</span><//>
      <div class="rows spread">
        ${movers.map((m) => html`<div class="row static slim">
          ${S.isPerson(m.a) ? html`<span class=${'avatar sm' + (m.a.kind === 'payable' ? ' owe' : '')} aria-hidden="true">${m.a.name.slice(0, 1).toUpperCase()}</span>` : html`<${Glyph} row=${m.a} fallback="wallet" size=${32} />`}
          <span class="grow"><span class="title">${m.a.name}</span><span class="meta">now ${F.money(m.now, m.a.currency)}</span></span>
          <span class=${'title ' + (m.moved > 0 ? 'pos' : 'warn')}>${F.money(m.moved, m.a.currency, { sign: 'always' })}</span>
        </div>`)}
      </div>
    </section>`}

    ${steps.length > 0 && html`<section class="card">
      <${CardHead} title="Added each month"><span class="meta">faded = fell</span><//>
      <${Columns} fill items=${steps} on=${stepAt} pick=${setStepAt} height=${96} />
      <p class="readline"><span class="strong">${steps[stepAt].name}</span><span class=${steps[stepAt].dim ? 'warn' : 'pos'}>${steps[stepAt].dim ? '−' : '+'}${F.rupees(steps[stepAt].value)}</span></p>
    </section>`}
  </div>`;
}

// ---- Categories and tags ------------------------------------------------

const CAT_COLORS = ['#FF9153', '#F2B84B', '#E5C852', '#8FD694', '#4FD1C5', '#6FD3F2', '#7DB0FF', '#B79CFF', '#F2A6FF', '#F78FB3', '#FF7A8A', '#8B9199'];
const CLASS_LABEL = { need: 'Need', want: 'Want' };

export function Categories({ ui }) {
  const [tab, setTab] = useState('expense');
  const [edit, setEdit] = useState(null);       // { row } to change one, { parent } or { type } to add one
  const [showHidden, setShowHidden] = useState(false);
  const month = S.currentMonth();
  const stats = S.monthStats(month);
  const txs = S.transactions();
  // This month's money and all-time entries, per category and per 'category/sub-category'.
  const incomeBy = {}, entries = {};
  for (const t of txs) {
    if (!t.category) continue;
    entries[t.category] = (entries[t.category] || 0) + 1;
    entries[t.category + '/' + t.subcategory] = (entries[t.category + '/' + t.subcategory] || 0) + 1;
    if ((t.type === 'income' || t.type === 'cost') && S.monthKey(t.ts) === month) {
      const v = S.toInr(t.amount, t.currency, S.dayKey(t.ts)) * (t.type === 'cost' ? -1 : 1);
      incomeBy[t.category] = (incomeBy[t.category] || 0) + v;
      incomeBy[t.category + '/' + t.subcategory] = (incomeBy[t.category + '/' + t.subcategory] || 0) + v;
    }
  }
  const amountOf = (c) => (c.parent ? (tab === 'income' ? incomeBy : stats.bySub)[c.parent + '/' + c.id] : (tab === 'income' ? incomeBy : stats.byCat)[c.id]) || 0;
  const entriesOf = (c) => (c.parent ? entries[c.parent + '/' + c.id] : entries[c.id]) || 0;
  const all = tab === 'tags' ? [] : S.categories(tab);
  const shown = all.filter((c) => !c.archived), hidden = all.filter((c) => c.archived);
  const hiddenSubs = shown.flatMap((c) => S.subcategories(c.id).filter((x) => x.archived).map((x) => [x, c]));
  const total = shown.reduce((sum, c) => sum + (tab === 'income' ? amountOf(c) : Math.max(0, amountOf(c))), 0);
  const tags = S.allTags();

  const card = (c) => {
    const subs = S.subcategories(c.id).filter((x) => !x.archived);
    const amount = amountOf(c), n = entriesOf(c);
    return html`<section class="card catcard" style=${{ '--cat': c.color || 'var(--muted)' }}>
      <button type="button" class="cathead" aria-label=${'Edit ' + c.name} onClick=${() => setEdit({ row: c })}>
        <span class="cattile" aria-hidden="true">${ico(c.icon, c.name.slice(0, 1).toUpperCase())}</span>
        <span class="grow"><span class="title">${c.name}</span>
          <span class="meta">${amount > 0 ? F.rupees(amount) + ' this month' : amount < -0.004 ? F.rupees(amount) + ' this month, in costs' : 'Nothing this month'}${n ? ` · ${n} ${n === 1 ? 'entry' : 'entries'}` : ''}</span></span>
        ${tab === 'expense' && c.class && html`<span class=${'classchip ' + c.class}>${CLASS_LABEL[c.class]}</span>`}
        ${tab === 'expense' && c.budget === 'out' && html`<span class="classchip">Outside budget</span>`}
        <span class="chev"><${Icon} name="right" size=${16} stroke=${2} /></span>
      </button>
      ${total > 0 && amount > 0 && html`<span class="catshare" role="img" aria-label=${F.percent(amount / total) + ' of this month'}><i style=${{ width: Math.max(2, (amount / total) * 100) + '%' }}></i></span>`}
      <div class="subchips">
        ${subs.map((x) => html`<button type="button" class="subchip" aria-label=${'Edit ' + x.name} onClick=${() => setEdit({ row: x, parent: c })}>
          ${hasIcon(x.icon) && html`<span aria-hidden="true">${ico(x.icon)}</span>`}${x.name}${amountOf(x) > 0 && html`<b>${F.rupees(amountOf(x))}</b>`}</button>`)}
        <button type="button" class="subchip add" aria-label=${'Add a sub-category to ' + c.name} onClick=${() => setEdit({ parent: c })}><${Icon} name="plus" size=${14} stroke=${2.25} />Sub-category</button>
      </div>
    </section>`;
  };

  return html`<div class="view">
    <${Header} title="Categories" back="#home">
      ${tab !== 'tags' && html`<button type="button" class="iconbtn" aria-label=${'Add ' + (tab === 'income' ? 'an income' : 'an expense') + ' category'} onClick=${() => setEdit({ type: tab })}><${Icon} name="plus" /></button>`}
    <//>
    <div class="toolbar"><${Seg} options=${[['expense', 'Expense'], ['income', 'Income'], ['tags', 'Tags']]} value=${tab} onPick=${(t) => { setTab(t); setShowHidden(false); }} />
      ${tab !== 'tags' && html`<span class="meta">${F.count(shown.length, 'categor').replace(/rs$/, 'ries').replace(/r$/, 'ry')} · ${F.rupees(total)} ${tab === 'income' ? 'received, after costs,' : 'spent'} in ${F.monthLabel(month).split(' ')[0]}</span>`}</div>

    ${tab !== 'tags' && shown.length === 0 && html`<section class="card"><h2>No ${tab} categories yet</h2><p class="meta para">Add one with the + button. A category can hold sub-categories, an icon, a colour, and for expenses whether it is a need or a want.</p></section>`}
    ${tab !== 'tags' && html`<div class="catcols">${shown.map(card)}</div>`}

    ${tab !== 'tags' && hidden.length + hiddenSubs.length > 0 && html`<section class="card hiddencats">
      <button type="button" class="between plainbtn" aria-expanded=${showHidden} onClick=${() => setShowHidden(!showHidden)}>
        <span class="strong">Hidden · ${hidden.length + hiddenSubs.length}</span><span class="meta">${showHidden ? 'Close' : 'Not offered for new entries; their history still counts'}</span></button>
      ${showHidden && html`<div class="rows">
        ${hidden.map((c) => html`<div class="row static slim"><${Glyph} row=${c} size=${32} /><span class="grow"><span class="title">${c.name}</span><span class="meta">${entriesOf(c)} entries</span></span>
          <button type="button" class="btn sm" onClick=${() => S.archiveCategory(c, false)}>Show again</button></div>`)}
        ${hiddenSubs.map(([x, c]) => html`<div class="row static slim"><${Glyph} row=${x} size=${32} /><span class="grow"><span class="title">${x.name}</span><span class="meta">in ${c.name} · ${entriesOf(x)} entries</span></span>
          <button type="button" class="btn sm" onClick=${() => S.archiveCategory(x, false)}>Show again</button></div>`)}
      </div>`}
    </section>`}

    ${tab === 'tags' && (tags.length
      ? html`<section class="card list">${tags.map(([tag, n]) => html`<button type="button" class="row" onClick=${() => ui.showTag(tag)}><span class="tile">#</span><span class="grow"><span class="title">${tag}</span><span class="meta">${F.count(n, 'transaction')}</span></span><span class="chev"><${Icon} name="right" size=${16} stroke=${2} /></span></button>`)}</section>
        <p class="meta pad">A tag cuts across categories: one trip, one client, one project. Type #name in any transaction's note to add one. Tap a tag to see its transactions.</p>`
      : html`<section class="card"><h2>No tags yet</h2><p class="meta para">A tag cuts across categories: one trip, one client, one project. Type #name in any transaction's note and it shows up here with a count.</p></section>`)}
    ${edit && html`<${CategorySheet} key=${(edit.row ? edit.row.parent + '/' + edit.row.id : 'new') + (edit.parent ? edit.parent.id : '')} target=${edit} type=${tab} ui=${ui} amountOf=${amountOf} entriesOf=${entriesOf} onSwitch=${setEdit} onClose=${() => setEdit(null)} />`}
  </div>`;
}

// Add or change a category or a sub-category: name, icon, colour, need or want, and its sub-categories.
function CategorySheet({ target, type, ui, amountOf, entriesOf, onSwitch, onClose }) {
  const row = target.row || null;
  const parent = target.parent || (row && row.parent ? S.category(row.parent) : null);
  const kind = row ? row.type : parent ? parent.type : target.type || type;
  const isSub = !!parent;
  const [f, setF] = useState(row ? { name: row.name, icon: row.icon || '', color: row.color || CAT_COLORS[0], class: row.class || '', budget: row.budget || '' }
    : { name: '', icon: '', color: CAT_COLORS[S.categories(kind).length % CAT_COLORS.length], class: '', budget: '' });
  const [sub, setSub] = useState('');
  const [error, setError] = useState('');
  // A category is set up once. On one that exists, its name, icon, colour, need or want and budget
  // setting stay folded behind its header (as on an account), so the sheet opens on what one comes
  // for: its sub-categories, its transactions, hiding it.
  const [editing, setEditing] = useState(!row);
  const shownClass = f.class || (isSub ? parent.class : '') || '';
  const leftOut = f.budget === 'out' || (isSub && parent.budget === 'out');
  const set = (patch) => { setError(''); setF((x) => ({ ...x, ...patch })); };
  const tint = isSub ? parent.color || 'var(--muted)' : f.color;
  const subs = row && !isSub ? S.subcategories(row.id).filter((x) => !x.archived) : [];
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError('Give it a name.');
    if (row) { S.updateCategory(row, f); toast('Saved'); }
    else { S.addCategory({ name: f.name, parent: isSub ? parent.id : '', type: kind, icon: f.icon, color: f.color, class: f.class, budget: f.budget }); toast(`${f.name.trim()} added`); }
    onClose();
  };
  const addSub = () => { if (!sub.trim()) return; S.addCategory({ name: sub, parent: row.id, type: kind }); setSub(''); };
  const inherit = isSub && parent.class ? `Same as ${parent.name} (${CLASS_LABEL[parent.class]})` : isSub ? `Same as ${parent.name}` : 'Not set';
  return html`<${Sheet} title=${row ? (isSub ? 'Sub-category' : 'Category') : isSub ? 'New sub-category in ' + parent.name : `New ${kind} category`} onClose=${onClose}>
    <form class="form catform" onSubmit=${save} style=${{ '--cat': tint }}>
      ${row ? html`<button type="button" class="catpreview fold" id="cat-edit" aria-expanded=${editing} onClick=${() => setEditing(!editing)}>
        <span class="cattile lg" aria-hidden="true">${ico(f.icon, f.name.trim().slice(0, 1).toUpperCase() || '?')}</span>
        <span class="grow"><span class="catname">${f.name.trim() || 'Unnamed'}${shownClass && html`<span class=${'classchip ' + shownClass}>${CLASS_LABEL[shownClass]}</span>`}</span>
          <span class="meta">${amountOf(row) > 0 ? F.rupees(amountOf(row)) + ' this month · ' : ''}${entriesOf(row)} ${entriesOf(row) === 1 ? 'entry' : 'entries'} in all${isSub ? ' · in ' + parent.name : ''}${leftOut ? ' · left out of the budget' : ''}</span></span>
        <span class="meta">${editing ? 'Close' : 'Edit'}</span><span class=${'chev' + (editing ? ' open' : '')}><${Icon} name="down" size=${16} stroke=${2} /></span></button>`
      : html`<div class="catpreview">
        <span class="cattile lg" aria-hidden="true">${ico(f.icon, f.name.trim().slice(0, 1).toUpperCase() || '?')}</span>
        <div class="grow"><label class="sr" for="cat-name">Name</label>
          <input id="cat-name" class="nameinput" type="text" value=${f.name} placeholder=${isSub ? 'e.g. Coffee' : 'e.g. Food'} onInput=${(e) => set({ name: e.target.value })} /></div>
      </div>`}

      ${editing && html`
      ${row && html`<label for="cat-name">Name</label>
        <input id="cat-name" type="text" value=${f.name} onInput=${(e) => set({ name: e.target.value })} />`}
      <span class="formlabel">Icon</span>
      <${IconChoices} value=${f.icon} onPick=${(e) => set({ icon: f.icon === e ? '' : e })} />

      ${!isSub && html`<span class="formlabel">Colour</span>
        <div class="swatches">${CAT_COLORS.map((c) => html`<button type="button" class=${'swatch' + (f.color === c ? ' on' : '')} style=${{ background: c }} aria-label=${'Colour ' + c} aria-pressed=${f.color === c} onClick=${() => set({ color: c })}></button>`)}</div>`}

      ${kind === 'expense' && html`<span class="formlabel">Need or want</span>
        <${Seg} small id="cat-class" options=${[['', inherit], ['need', 'Need'], ['want', 'Want']]} value=${f.class} onPick=${(v) => set({ class: v })} />
        <span class="formlabel">Monthly budget</span>
        ${isSub && parent.budget === 'out' ? html`<p class="meta">Left out, because all of ${parent.name} is.</p>`
          : html`<${Seg} small id="cat-budget" options=${[['', 'Counts toward it'], ['out', 'Left out']]} value=${f.budget} onPick=${(v) => set({ budget: v })} />
            ${f.budget === 'out' && html`<p class="meta">For spending that is not part of an ordinary month, such as fees or big one-off purchases. It still shows everywhere as spending; only the monthly budget ignores it. One expense can be counted anyway from its "More details".</p>`}`}`}
      `}
      ${error && html`<p class="error" role="alert">${error}</p>`}
      ${editing && html`<button type="submit" class="btn primary wide">${row ? 'Save changes' : 'Add'}</button>`}

      ${row && !isSub && html`<span class="formlabel">Sub-categories</span>
        <div class="card list sublist">
          ${subs.map((x) => html`<button type="button" class="row slim" onClick=${() => onSwitch({ row: x, parent: row })}>
            <span class="tile sm emoji" aria-hidden="true">${ico(x.icon, '·')}</span><span class="grow"><span class="title">${x.name}</span></span>
            ${x.class && html`<span class=${'classchip ' + x.class}>${CLASS_LABEL[x.class]}</span>`}<span class="meta">${amountOf(x) > 0 ? F.rupees(amountOf(x)) : ''}</span><span class="chev"><${Icon} name="right" size=${16} stroke=${2} /></span></button>`)}
          <div class="inline subadd"><label class="sr" for="cat-sub">New sub-category</label>
            <input id="cat-sub" type="text" value=${sub} placeholder=${'New sub-category in ' + row.name} onInput=${(e) => setSub(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } }} />
            <button type="button" class="btn" onClick=${addSub}>Add</button></div>
        </div>`}

      ${row && entriesOf(row) > 0 && html`<button type="button" class="btn wide" onClick=${() => { onClose(); ui.showCategory(isSub ? parent.id : row.id, isSub ? row.name : ''); }}>See its transactions this month</button>`}
      ${row && isSub && html`<button type="button" class="btn wide" onClick=${() => onSwitch({ row: parent })}>Back to ${parent.name}</button>`}
      ${row && html`<${ConfirmButton} label=${'Hide this ' + (isSub ? 'sub-category' : 'category')} confirmLabel="Tap again to hide it" onConfirm=${() => { S.archiveCategory(row, true); toast('Hidden. Its history stays.'); onClose(); }} />
        <p class="meta">Hiding takes it out of the lists you choose from. Past entries keep it and still count. You can bring it back from "Hidden" at the bottom of the page.</p>`}
    </form>
  <//>`;
}

// ---- Preferences --------------------------------------------------------

const SETUP_STEPS = [
  'Open your Sheet in Google Sheets on a computer. In the menu choose Extensions, then Apps Script.',
  'Delete whatever is in the editor and paste the Blip script (the button below copies it).',
  'On the PASSWORD line near the top, replace change-me with a password of your own. Press the save icon.',
  'Press Deploy, then New deployment. For the type choose Web app. Set "Execute as" to Me and "Who has access" to Anyone. Press Deploy and allow it when Google asks.',
  'Copy the web app address it shows (it ends in /exec). Paste it here with your password.',
];

// Preferences. The owner asked for it to be organised by how often a thing is needed: a status
// line and whatever set-up is still missing at the top, then three tabs. General holds what one
// actually changes; Sheet and Data hold the connection and the moving of data, which are rare.

const copyTo = async (text, done, say) => { try { await navigator.clipboard.writeText(text); say(done); } catch (e) { say('Copying was blocked by the browser.'); } };
const copyScript = async (say) => { try { const res = await fetch('./script/Code.gs'); await copyTo(await res.text(), 'Script copied. Paste it into the Apps Script editor.', say); } catch (e) { say('Could not fetch the script. It is in the project under script/Code.gs.'); } };

// One line on how the data stands, with the one control worth keeping at hand: sync now.
function SyncLine() {
  const real = S.mode() === 'real', link = S.link(), meta = S.syncMeta(), st = Sync.status(), n = S.pendingCount();
  const text = !real ? 'Sample data, kept in this browser only.'
    : !link ? `${F.count(S.transactions().length, 'transaction')} on this device only. Nothing is backed up and Claude cannot see it until you connect your Sheet.`
    : st.phase === 'syncing' ? (st.message || 'Syncing…')
    : n ? `${n} ${n === 1 ? 'change is' : 'changes are'} waiting to upload.`
    : meta.lastSyncAt ? `Up to date. Last synced ${F.dayLabel(S.dayKey(meta.lastSyncAt))} at ${F.timeLabel(meta.lastSyncAt)}.` : 'Connected. Not synced yet.';
  return html`<section class="card syncline">
    <div class="between">
      <p class="meta para" id="sync-status">${text}${real && link && link.title ? ` Sheet: ${link.title}.` : ''}</p>
      ${real && link && html`<button type="button" class="btn" id="sync-now" disabled=${st.phase === 'syncing'} onClick=${() => Sync.sync()}>Sync now</button>`}
    </div>
    ${st.message && st.phase !== 'syncing' && html`<p class=${st.phase === 'error' || st.phase === 'key' ? 'error' : 'meta'} role="status">${st.message}</p>`}
  </section>`;
}

// Connecting the Sheet: shown at the top of the page for as long as no Sheet is connected.
function ConnectForm() {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [help, setHelp] = useState(false);
  const [said, setSaid] = useState('');
  const st = Sync.status();
  return html`<form class="form" onSubmit=${(e) => { e.preventDefault(); Sync.connect(url, key); }}>
      <label for="link-url">Web app address, or a link copied from a connected device</label>
      <input id="link-url" type="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" value=${url} onInput=${(e) => setUrl(e.target.value)} />
      <label for="link-key">Password</label>
      <input id="link-key" type="password" autocomplete="off" placeholder=${/#connect=/.test(url) ? 'Not needed: the link carries it' : 'The one you set in the script'} value=${key} onInput=${(e) => setKey(e.target.value)} />
      <button type="submit" class="btn primary wide" disabled=${st.phase === 'syncing'}>${st.phase === 'syncing' ? 'Connecting…' : 'Connect the Sheet'}</button>
      <button type="button" class="btn wide" aria-expanded=${help} onClick=${() => setHelp(!help)}>${help ? 'Hide the steps' : 'How to set this up (once, about five minutes)'}</button>
      ${help && html`<ol class="steps">${SETUP_STEPS.map((t) => html`<li>${t}</li>`)}</ol>
        <button type="button" class="btn wide" onClick=${() => copyScript(setSaid)}>Copy the script</button>
        <p class="meta">There is no sign-in and nothing expires. The address and the password together are the key to your Sheet's Blip tabs, so keep them to yourself.</p>`}
      ${said && html`<p class="meta" role="status">${said}</p>`}
    </form>`;
}

// Where "Talk to Claude" goes. Kept on this device, like the other preferences: the address is
// the owner's own and has no place in the app's code.
function ClaudeLink() {
  const [v, setV] = useState(S.pref('claude') || '');
  const [said, setSaid] = useState('');
  const save = (e) => {
    e.preventDefault();
    const text = v.trim();
    if (text && !/^(https:\/\/|claude:\/\/)\S+$/i.test(text)) return setSaid('That does not look like an address. It should start with https://');
    S.setPref('claude', text); setSaid(''); toast(text ? 'Saved. “Talk to Claude” on Home opens it' : 'Removed');
  };
  return html`<div class="stack" id="claude-card">
    <p class="meta para">Paste the address of the Claude project or chat you use for your money. “Talk to Claude” on Home then opens it. Kept on this device only.</p>
    <form class="inline" onSubmit=${save}>
      <label class="sr" for="claude-link">Address of your Claude project or chat</label>
      <input id="claude-link" type="url" autocomplete="off" placeholder="https://claude.ai/…" value=${v} onInput=${(e) => { setV(e.target.value); setSaid(''); }} />
      <button type="submit" class="btn primary">Save</button>
    </form>
    ${said && html`<p class="meta" role="status">${said}</p>`}
  </div>`;
}

// A setting with two states, as a switch.
function Switch({ id, on, label, onChange }) {
  return html`<button type="button" id=${id} class="switchrow" role="switch" aria-checked=${on} onClick=${() => onChange(!on)}><span class="strong">${label}</span><span class="track" aria-hidden="true"></span></button>`;
}

export function Prefs() {
  // Which version this device is actually running (the number of the offline cache in use).
  const [version, setVersion] = useState('');
  useEffect(() => { try { caches.keys().then((keys) => { const n = keys.map((k) => Number((/^blip-v(\d+)$/.exec(k) || [])[1])).filter(Boolean); if (n.length) setVersion(String(Math.max(...n))); }).catch(() => {}); } catch (e) { /* no cache storage here */ } }, []);
  const [tab, setTab] = useState('general');
  const [rate, setRate] = useState(S.hasRate() ? String(S.rateNow()) : '');
  const [copied, setCopied] = useState('');
  const [said, setSaid] = useState('');
  const [sheetSaid, setSheetSaid] = useState('');
  const real = S.mode() === 'real', link = S.link(), meta = S.syncMeta(), n = S.pendingCount();
  const count = S.transactions().length;
  const lastRate = S.lastRate(), dollars = S.accounts().some((a) => a.currency === 'USD');
  const [checking, setChecking] = useState(false);
  const [rateSaid, setRateSaid] = useState('');
  const checkRate = async () => {
    setChecking(true);
    const n = await Rates.refresh(true);
    setChecking(false);
    const now = S.lastRate();
    setRateSaid(n < 0 ? Rates.status() : n > 0 ? `Updated: ₹${now.usd_inr} for ${F.dayLong(now.date)}${n > 1 ? `, and ${n - 1} earlier ${n === 2 ? 'day' : 'days'} filled in` : ''}.` : 'Already up to date.');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(S.ledgerCsv()); setCopied('Copied. Paste it into a spreadsheet.'); }
    catch (e) { setCopied('Copying was blocked by the browser.'); }
  };
  const pickFile = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = S.importFile(JSON.parse(await f.text()));
      if (r.refile) {
        const ent = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
        const parts = [r.moved ? `Refiled ${ent(r.moved)}${r.flagged ? ` (${r.flagged} marked to check)` : ''}` : 'No entries needed moving',
          r.categories ? 'the categories are updated' : '', r.already ? `${r.already} were already filed that way` : '',
          r.changed ? `${r.changed} left alone, changed since the file was made` : '', r.missing ? `${r.missing} in the file ${r.missing === 1 ? 'is' : 'are'} no longer here` : '',
          r.left ? `${ent(r.left)} still filed under hidden categories` : ''].filter(Boolean);
        setSaid(parts.join('; ') + '.');
        toast(r.moved ? `Refiled ${ent(r.moved)}` : 'Nothing to refile');
        return;
      }
      setSaid(`Imported ${F.count(r.added, 'transaction')}${r.updated ? `, ${r.updated} updated` : ''}${r.already ? `, ${r.already} were already here` : ''}${r.skipped.length ? `, ${r.skipped.length} could not be read (first: ${r.skipped[0].tab} row ${r.skipped[0].row}, ${r.skipped[0].reason})` : ''}.`);
      toast(r.added || !r.updated ? `Imported ${F.count(r.added, 'transaction')}` : `Updated ${F.count(r.updated, 'transaction')}`);
    } catch (err) { setSaid(err instanceof SyntaxError ? 'That file is not readable as an import file.' : err.message); }
  };
  // Set-up that is still missing comes to the top of the page, and leaves once it is done.
  const needSheet = !(real && link), needClaude = !claudeLink();
  return html`<div class="view narrow">
    <${Header} title="Preferences" back="#home" />

    <${SyncLine} />

    ${(needSheet || needClaude) && html`<section class="card" id="setup-card">
      <${CardHead} title="Finish setting up" />
      ${needSheet && html`<div class="stack">
        <span class="strong">Connect your Sheet</span>
        ${!real && html`<p class="meta para">You are looking at sample data. Bring in your own by connecting your Google Sheet, or by importing a file (under Data). Either one replaces the sample data on this device.</p>`}
        <${ConnectForm} />
      </div>`}
      ${needClaude && html`<div class="stack"><span class="strong">Talk to Claude</span><${ClaudeLink} /></div>`}
    </section>`}

    <${Seg} small tabs id="prefs-tabs" options=${[['general', 'General'], ['sheet', 'Sheet'], ['data', 'Data']]} value=${tab} onPick=${setTab} />

    <div class="stack gap" id="prefs-general" hidden=${tab !== 'general'}>
      <section class="card">
        <${CardHead} title="Blip's voice" />
        <${Switch} id="voice" on=${V.playful()} label="With character" onChange=${(on) => S.setPref('voice', on ? 'playful' : 'plain')} />
        <p class="meta">${V.playful() ? 'Blip comments on what it sees: a line on Home, a remark when you save. Every line is built from your numbers.' : 'Blip states the figures and nothing else.'}</p>
        <p class="voicesample"><${Mark} size=${18} tone=${V.mood().tone} />${V.mood().line}</p>
      </section>
      <section class="card" id="rate-card">
        <h2>Exchange rate</h2>
      ${lastRate ? html`<div class="between end">
          <div class="stack"><span class="num xl">₹${lastRate.usd_inr}</span><span class="meta">per dollar · ${lastRate.source === 'auto' ? 'fetched' : 'set by hand'} for ${F.dayLong(lastRate.date)}</span></div>
          ${real && dollars && html`<button type="button" class="btn" disabled=${checking} onClick=${checkRate}>${checking ? 'Checking…' : 'Check now'}</button>`}
        </div>` : html`<p class="meta para">No rate yet. One is fetched as soon as you add a dollar account.</p>`}
      <p class="meta para">${!real ? 'With your own data, Blip fetches the day\'s rate by itself once you hold a dollar account.' : !dollars ? 'You hold no dollar account, so no rate is fetched.' : 'Blip fetches the day\'s rate by itself and fills in days it missed. It is a reference rate (European Central Bank): a bank or a payout service gives you less, and what a transfer really fetched is recorded on the transfer.'} Dollar balances are valued at the latest rate; past dollar entries keep the rate of their own day.</p>
      ${rateSaid && html`<p class="meta" role="status">${rateSaid}</p>`}
      <form class="inline" onSubmit=${(e) => { e.preventDefault(); const v = Number(rate); if (v > 0) { S.setRateToday(v); setRateSaid(`Set to ₹${v} for today. A fetched rate will take over from tomorrow.`); } }}>
        <label for="pref-rate" class="meta">Set by hand</label>
        <input id="pref-rate" type="number" step="0.01" min="1" value=${rate} onInput=${(e) => setRate(e.target.value)} /><button type="submit" class="btn">Save</button>
      </form>
      </section>
      ${!needClaude && html`<section class="card"><${CardHead} title="Talk to Claude" /><${ClaudeLink} /></section>`}
    </div>

    <div class="stack gap" id="prefs-sheet" hidden=${tab !== 'sheet'}>
      <section class="card">
        <h2>Your Sheet</h2>
        ${real && link ? html`
          <p class="meta para">Everything Blip records is kept in your Google Sheet${link.title ? `, “${link.title}”` : ''}. This device holds a copy so the app opens instantly and works offline.</p>
          ${link.sheet && html`<a class="btn wide" href=${link.sheet} target="_blank" rel="noopener">Open the Sheet</a>`}
          <button type="button" class="btn wide" onClick=${() => copyTo(Sync.deviceLink(), 'Link copied. Open it on the other device. It carries your password, so do not share it.', setSheetSaid)}>Copy a link for another device</button>
          <button type="button" class="btn wide" id="copy-script" onClick=${() => copyScript(setSheetSaid)}>Copy the script (to update it in your Sheet)</button>
          ${sheetSaid && html`<p class="meta" role="status">${sheetSaid}</p>`}`
        : html`<p class="meta para">No Sheet is connected. Connect one under “Finish setting up” at the top of this page.</p>`}
        ${real && meta.skipped.length > 0 && html`<div class="stack">
          <p class="error">${meta.skipped.length} ${meta.skipped.length === 1 ? 'row' : 'rows'} in the Sheet could not be read and ${meta.skipped.length === 1 ? 'is' : 'are'} left out here:</p>
          ${meta.skipped.slice(0, 8).map((k) => html`<p class="meta">${k.tab}, row ${k.row}: ${k.reason}</p>`)}
          ${meta.skipped.length > 8 && html`<p class="meta">and ${meta.skipped.length - 8} more.</p>`}
        </div>`}
        ${real && link && html`<${ConfirmButton} cls="btn danger wide" label="Disconnect and go back to sample data"
          confirmLabel=${n ? `Tap again: ${n} unsynced ${n === 1 ? 'change' : 'changes'} will be lost` : 'Tap again to disconnect'} onConfirm=${() => Sync.disconnect()} />`}
      </section>
    </div>

    <div class="stack gap" id="prefs-data" hidden=${tab !== 'data'}>
      <section class="card">
        <h2>On this device</h2>
        <p class="meta para">${real ? (link ? 'A copy of your Sheet' : 'Your data, on this device only') : 'Sample data, kept in this browser only'}: ${count} transactions, stored as ${S.ledgerRowCount()} ledger rows.</p>
        <label class="btn wide filebtn"><input class="sr" id="import-file" type="file" accept=".json,application/json" onChange=${pickFile} />Import a file</label>
        ${said && html`<p class="meta" role="status">${said}</p>`}
        <button type="button" class="btn wide" onClick=${copy}>Copy ledger as CSV</button>
        ${copied && html`<p class="meta" role="status">${copied}</p>`}
        ${!real && html`<${ConfirmButton} label="Reset the sample data" confirmLabel="Tap again to erase and reset" onConfirm=${() => S.resetToSample()} cls="btn danger wide" />`}
        ${real && !link && html`<${ConfirmButton} cls="btn danger wide" label="Erase this device and go back to sample data"
          confirmLabel=${`Tap again: ${F.count(count, 'transaction')} on this device will be erased`} onConfirm=${() => Sync.disconnect()} />`}
      </section>
    </div>

    <section class="about"><${Mark} size=${36} /><div class="stack"><span class="strong">Blip</span><span class="meta">Every expense is a blip. <a class="inlinelink" href="./privacy.html">Privacy</a> · Pictures from <a class="inlinelink" href="https://www.thiings.co" target="_blank" rel="noopener">thiings.co</a>${version && html` · <span id="app-version">Version ${version}</span>`}</span></div></section>
  </div>`;
}
