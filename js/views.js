// The screens. Each reads derived numbers from the store and renders them.

import { html, useState } from '../vendor/htm-preact.js';
import * as S from './store.js';
import * as F from './format.js';
import { Icon, TxRow, Seg, MonthNav, Bar, Donut, LineChart, Sparkline, Sheet, ConfirmButton } from './components.js';
import { newDraft } from './txsheet.js';
import * as Sync from './sync.js';

const Header = ({ title, sub, back, children }) => html`<header class="viewhead">
  ${back && html`<a class="iconbtn" href=${back} aria-label="Back"><${Icon} name="left" stroke=${2} /></a>`}
  <div class="grow">${sub && html`<div class="meta">${sub}</div>`}<h1>${title}</h1></div>
  <div class="actions">${children}</div>
</header>`;

// Where spending stands against a budget on this day of the month.
function pace(month, spent, budget) {
  if (month !== S.currentMonth() || !budget) return null;
  const share = new Date().getDate() / S.daysInMonth(month);
  const diff = spent - budget * share;
  return { share, diff, text: Math.abs(diff) < 1 ? 'On pace' : `${F.rupees(Math.abs(diff))} ${diff > 0 ? 'over' : 'under'} pace` };
}

// One line on where the data stands; tapping it syncs, or signs in if the pass ran out.
export function SyncPill() {
  if (S.mode() !== 'real') return html`<a class="pill" href="#prefs"><i class="dot" style=${{ background: 'var(--warn)' }}></i>Sample data · not saved to a Sheet</a>`;
  const st = Sync.status();
  const n = S.pendingCount();
  const waiting = n ? `${n} ${n === 1 ? 'change' : 'changes'} to upload` : '';
  if (st.phase === 'syncing') return html`<span class="pill"><i class="dot" style=${{ background: 'var(--usd)' }}></i>Syncing…</span>`;
  if (st.phase === 'auth' || !Sync.signedIn()) return html`<button type="button" class="pill act" onClick=${() => Sync.signIn('sync')}><i class="dot" style=${{ background: 'var(--warn)' }}></i>Sign in to sync${waiting && ' · ' + waiting}</button>`;
  if (st.phase === 'offline') return html`<button type="button" class="pill" onClick=${() => Sync.sync()}><i class="dot" style=${{ background: 'var(--dim)' }}></i>Offline${waiting && ' · ' + waiting}</button>`;
  if (st.phase === 'error') return html`<a class="pill" href="#prefs"><i class="dot" style=${{ background: 'var(--warn)' }}></i>Sync problem · see Preferences</a>`;
  const last = S.syncMeta().lastSyncAt;
  return html`<button type="button" class="pill" onClick=${() => Sync.sync()}><i class="dot" style=${{ background: 'var(--accent)' }}></i>${waiting || (last ? 'Synced ' + F.timeLabel(last) : 'Not synced yet')}</button>`;
}

// ---- Home ---------------------------------------------------------------

export function Home({ ui }) {
  const nw = S.netWorth();
  const series = S.netWorthSeries(6);
  const month = S.currentMonth();
  const stats = S.monthStats(month);
  const budget = S.budgetFor('*');
  const p = pace(month, stats.spent, budget);
  const prev = series.length > 1 ? series[series.length - 2].total : nw.total;
  const delta = nw.total - prev;
  const held = nw.inr + nw.usdInInr || 1;
  const recent = S.transactions().slice(0, 6);
  return html`<div class="view">
    <${Header} title="Overview" sub=${F.todayLabel()}>
      <a class="iconbtn" href="#categories" aria-label="Categories and tags"><${Icon} name="tree" /></a>
      <a class="iconbtn" href="#prefs" aria-label="Preferences"><${Icon} name="sliders" /></a>
    <//>
    <div class="pillrow"><${SyncPill} /></div>
    <div class="cols">
      <section class="card big">
        <div class="split">
          <div class="stack">
            <span class="meta">Net worth</span>
            <span class="hero">${F.rupees(nw.total)}</span>
            <span class=${delta >= 0 ? 'pos small' : 'warn small'}>${F.rupees(delta, { sign: 'always' })} since ${F.monthLabel(month).split(' ')[0]} began</span>
          </div>
          <${Sparkline} series=${series} />
        </div>
        <div class="splitbar"><span style=${{ flex: Math.max(1, nw.inr / held * 100), background: 'var(--accent)' }}></span><span style=${{ flex: Math.max(1, nw.usdInInr / held * 100), background: 'var(--usd)' }}></span></div>
        <div class="two">
          <div class="stack"><span class="meta"><i class="dot" style=${{ background: 'var(--accent)' }}></i>Held in INR</span><span class="strong lg">${F.rupees(nw.inr)}</span></div>
          <div class="stack"><span class="meta"><i class="dot" style=${{ background: 'var(--usd)' }}></i>Held in USD</span><span class="strong lg">${F.money(nw.usd, 'USD')}</span>${S.hasRate() && html`<span class="meta dim">≈ ${F.rupees(nw.usdInInr)} at ${S.rateNow()}</span>`}</div>
        </div>
        <a class="strip" href="#people"><span>Owed to you <b>${F.rupees(nw.owedToYou)}</b></span><span>You owe <b class="warn">${F.rupees(nw.youOwe)}</b></span><${Icon} name="right" size=${16} stroke=${2} /></a>
      </section>

      <a class="card" href="#budgets">
        <div class="between"><span class="meta">Spent in ${F.monthLabel(month).split(' ')[0]}</span><span class="meta">${budget ? 'of ' + F.rupees(budget) : 'no budget set'}</span></div>
        <div class="between baseline"><span class="num xl">${F.rupees(stats.spent)}</span>${p && html`<span class=${p.diff > 0 ? 'warn small' : 'pos small'}>${p.text}</span>`}</div>
        <${Bar} used=${stats.spent} total=${budget} pace=${p && p.share} warn=${stats.spent > budget && budget > 0} />
        <div class="between"><span class="meta dim">Income ${F.rupees(stats.income)}</span><span class="meta dim">Saved ${F.rupees(stats.income - stats.spent)}</span></div>
      </a>
    </div>

    <div class="between"><h2>Recent</h2><a class="link" href="#activity">See all</a></div>
    ${recent.length
      ? html`<section class="card list">${recent.map((t) => html`<${TxRow} t=${t} onOpen=${ui.editTx} />`)}</section>`
      : html`<p class="empty">${S.realAccounts().length ? 'No transactions yet. Add your first with the + button.' : 'Start by adding an account in Wallet, then record your first transaction.'}</p>`}
  </div>`;
}

// ---- Activity -----------------------------------------------------------

export function Activity({ ui, filters, setFilters }) {
  const [searching, setSearching] = useState(!!filters.q);
  const month = filters.month;
  const stats = S.monthStats(month);
  const q = filters.q.trim().toLowerCase();
  const rows = S.transactions().filter((t) => {
    if (S.monthKey(t.ts) !== month) return false;
    if (filters.account && t.account !== filters.account && t.to_account !== filters.account) return false;
    const kind = t.type === 'transfer' ? S.describe(t).kind : t.type;
    if (filters.type !== 'all' && kind !== filters.type) return false;
    if (q) {
      const c = S.category(t.category), a = S.account(t.account);
      const hay = [t.note, t.tags, c && c.name, t.subcategory, a && a.name, String(t.amount)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const days = [];
  for (const t of rows) {
    const k = S.dayKey(t.ts);
    let g = days[days.length - 1];
    if (!g || g.day !== k) { g = { day: k, rows: [], spent: 0 }; days.push(g); }
    g.rows.push(t);
    if (t.type === 'expense') g.spent += S.toInr(t.amount, t.currency, k);
  }
  const acc = filters.account && S.account(filters.account);
  const chips = [['all', 'All'], ['expense', 'Expenses'], ['income', 'Income'], ['transfer', 'Transfers'], ['people', 'Lent and borrowed']];
  return html`<div class="view">
    <${Header} title="Activity">
      <button type="button" class="iconbtn" aria-label="Search" aria-pressed=${searching} onClick=${() => { setSearching(!searching); if (searching) setFilters({ q: '' }); }}><${Icon} name="search" /></button>
    <//>
    ${searching && html`<div><label class="sr" for="tx-search">Search transactions</label>
      <input id="tx-search" class="search" type="search" placeholder="Search notes, categories, accounts, tags" value=${filters.q} onInput=${(e) => setFilters({ q: e.target.value })} /></div>`}
    <section class="card tight">
      <${MonthNav} month=${month} onChange=${(m) => setFilters({ month: m })} />
      <div class="three">
        <div class="stack"><span class="meta">In</span><span class="strong pos">${F.rupees(stats.income, { sign: 'always' })}</span></div>
        <div class="stack"><span class="meta">Out</span><span class="strong">${F.rupees(-stats.spent)}</span></div>
        <div class="stack"><span class="meta">Saved</span><span class="strong">${F.rupees(stats.income - stats.spent)}</span></div>
      </div>
    </section>
    <div class="chips">
      ${chips.map(([id, label]) => html`<button type="button" class=${'chip' + (filters.type === id ? ' on' : '')} aria-pressed=${filters.type === id} onClick=${() => setFilters({ type: id })}>${label}</button>`)}
    </div>
    ${acc && html`<div class="chips"><button type="button" class="chip on" onClick=${() => setFilters({ account: '' })}>${acc.name} only · clear</button></div>`}
    ${days.length === 0 && html`<p class="empty">Nothing here for ${F.monthLabel(month)} with these filters.</p>`}
    <div class="daylist">
      ${days.map((g) => html`<section>
        <div class="dayhead"><span>${F.dayLabel(g.day)}</span><span>${g.spent ? F.rupees(-g.spent) : ''}</span></div>
        ${g.rows.map((t) => html`<${TxRow} t=${t} onOpen=${ui.editTx} />`)}
      </section>`)}
    </div>
  </div>`;
}

// ---- Wallet -------------------------------------------------------------

export function Wallet({ ui }) {
  const [adding, setAdding] = useState(false);
  const bal = S.balances();
  const nw = S.netWorth();
  const real = S.realAccounts();
  const groups = [
    ['Cash and bank · INR', real.filter((a) => a.kind !== 'investment' && a.currency === 'INR')],
    ['Foreign currency · USD', real.filter((a) => a.kind !== 'investment' && a.currency === 'USD')],
    ['Investments', real.filter((a) => a.kind === 'investment')],
  ].filter(([, list]) => list.length);
  const owedBy = S.people().filter((p) => p.kind === 'receivable' && Math.abs(bal[p.id]) > 0.004).length;
  const owedTo = S.people().filter((p) => p.kind === 'payable' && Math.abs(bal[p.id]) > 0.004).length;
  const plural = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
  return html`<div class="view">
    <${Header} title="Wallet">
      <button type="button" class="iconbtn" aria-label="Add account" onClick=${() => setAdding(true)}><${Icon} name="plus" /></button>
    <//>
    <section class="card three">
      <div class="stack"><span class="meta">Assets</span><span class="strong">${F.rupees(nw.assets)}</span></div>
      <div class="stack"><span class="meta">Owed</span><span class="strong warn">${F.rupees(nw.youOwe)}</span></div>
      <div class="stack"><span class="meta">Net worth</span><span class="strong pos">${F.rupees(nw.total)}</span></div>
    </section>
    ${groups.length === 0 && html`<p class="empty">No accounts yet. Add your bank account, cash or wallet with the + button, with its balance today.</p>`}
    <div class="cols">
      ${groups.map(([label, list]) => {
        const usd = list[0].currency === 'USD';
        const sum = list.reduce((s, a) => s + bal[a.id], 0);
        return html`<div class="stack gap">
          <div class="between grouphead"><h2 class="grouplabel">${label}</h2><span class="strong">${F.money(sum, usd ? 'USD' : 'INR')}${usd && html` <span class="meta dim">≈ ${F.rupees(S.toInr(sum, 'USD'))}</span>`}</span></div>
          <section class="card list">
            ${list.map((a) => html`<button type="button" class="row" onClick=${() => ui.showAccount(a.id)}>
              <span class="grow title">${a.name}</span>
              <span class="amt"><span class="title">${F.money(bal[a.id], a.currency)}</span>${a.currency === 'USD' && html`<span class="meta dim">≈ ${F.rupees(S.toInr(bal[a.id], 'USD'))}</span>`}</span>
            </button>`)}
          </section>
        </div>`;
      })}
    </div>
    <div class="two tiles">
      <a class="card" href="#people"><span class="meta">Owed to you · ${plural(owedBy)}</span><span class="strong lg">${F.rupees(nw.owedToYou)}</span></a>
      <a class="card" href="#people"><span class="meta">You owe · ${plural(owedTo)}</span><span class="strong lg warn">${F.rupees(nw.youOwe)}</span></a>
    </div>
    ${adding && html`<${AccountSheet} onClose=${() => setAdding(false)} />`}
  </div>`;
}

function AccountSheet({ onClose }) {
  const [f, setF] = useState({ name: '', kind: 'bank', currency: 'INR', opening: '' });
  const [error, setError] = useState('');
  const [rate, setRate] = useState('');
  const needsRate = f.currency === 'USD' && !S.hasRate();
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError('Give the account a name.');
    if (needsRate) { if (!(Number(rate) > 0)) return setError('Enter today\'s rupees-per-dollar rate.'); S.setRateToday(Number(rate)); }
    S.addAccount(f); onClose();
  };
  return html`<${Sheet} title="New account" onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      <label for="acc-name">Name</label>
      <input id="acc-name" type="text" value=${f.name} onInput=${(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Salary account" />
      <label for="acc-kind">Type</label>
      <select id="acc-kind" value=${f.kind} onChange=${(e) => setF({ ...f, kind: e.target.value })}>
        <option value="bank">Bank</option><option value="cash">Cash</option><option value="wallet">Wallet</option><option value="investment">Investment</option>
      </select>
      <label for="acc-cur">Currency</label>
      <select id="acc-cur" value=${f.currency} onChange=${(e) => setF({ ...f, currency: e.target.value })}>
        <option value="INR">INR ₹</option><option value="USD">USD $</option>
      </select>
      ${needsRate && html`<label for="acc-rate">Rupees per dollar today</label>
        <input id="acc-rate" type="number" inputmode="decimal" step="0.01" min="1" value=${rate} onInput=${(e) => setRate(e.target.value)} placeholder="e.g. 89.40" />`}
      <label for="acc-open">Balance today</label>
      <input id="acc-open" type="number" inputmode="decimal" step="any" value=${f.opening} onInput=${(e) => setF({ ...f, opening: e.target.value })} placeholder="0" />
      ${error && html`<p class="error" role="alert">${error}</p>`}
      <button type="submit" class="btn primary wide">Add account</button>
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
    const given = mine.filter((t) => (owes ? t.to_account === p.id : t.account === p.id)).reduce((s, t) => s + t.amount, 0);
    const back = mine.filter((t) => (owes ? t.account === p.id : t.to_account === p.id));
    const returned = back.reduce((s, t) => s + (owes ? t.amount : Number(t.to_amount === '' ? t.amount : t.to_amount)), 0);
    const first = mine[mine.length - 1];
    const settled = outstanding < 0.005;
    return html`<section class="card">
      <div class="row static">
        <span class=${'avatar' + (owes ? '' : ' owe')} aria-hidden="true">${p.name.slice(0, 1).toUpperCase()}</span>
        <span class="grow"><span class="title">${p.name}</span><span class="meta">${first ? `${owes ? 'Lent' : 'Borrowed'} ${F.rupees(given)} · since ${F.shortDate(first.ts)}` : 'Nothing recorded yet'}</span></span>
        <span class="amt"><span class=${'strong lg' + (owes ? '' : ' warn')}>${F.money(outstanding, p.currency)}</span><span class="meta">${settled ? 'settled' : 'left'}</span></span>
      </div>
      ${returned > 0 && html`<div class="stack"><${Bar} used=${returned} total=${given} /><span class="meta">${F.rupees(returned)} repaid in ${back.length} ${back.length === 1 ? 'payment' : 'payments'}</span></div>`}
      ${!settled && html`<button type="button" class=${'btn wide' + (owes ? '' : ' primary')}
        onClick=${() => ui.openTx(newDraft({ mode: 'people', dir: owes ? 'repaid' : 'repay', person: p.id, expr: String(outstanding) }))}>${owes ? 'Record repayment' : 'Repay'}</button>`}
    </section>`;
  };
  const owed = S.people().filter((p) => p.kind === 'receivable');
  const owing = S.people().filter((p) => p.kind === 'payable');
  return html`<div class="view">
    <${Header} title="Lent and borrowed" back="#wallet">
      <button type="button" class="iconbtn" aria-label="Record lending or borrowing" onClick=${() => ui.openTx(newDraft({ mode: 'people' }))}><${Icon} name="plus" /></button>
    <//>
    <div class="two tiles">
      <div class="card"><span class="meta">Owed to you</span><span class="num xl">${F.rupees(nw.owedToYou)}</span></div>
      <div class="card"><span class="meta">You owe</span><span class="num xl warn">${F.rupees(nw.youOwe)}</span></div>
    </div>
    <div class="cols">
      <div class="stack gap"><h2 class="grouplabel">Owed to you</h2>${owed.length ? owed.map(card) : html`<p class="empty">Nobody owes you anything.</p>`}</div>
      <div class="stack gap"><h2 class="grouplabel">You owe</h2>${owing.length ? owing.map(card) : html`<p class="empty">You owe nobody.</p>`}</div>
    </div>
  </div>`;
}

// ---- Insights -----------------------------------------------------------

export function Insights({ tab }) {
  const [month, setMonth] = useState(S.currentMonth());
  const tabs = [['insights', 'Spending', '#insights'], ['budgets', 'Budgets', '#budgets'], ['networth', 'Net worth', '#networth']];
  return html`<div class="view">
    <${Header} title="Insights" />
    <${Seg} options=${tabs} value=${tab} />
    ${tab !== 'networth' && html`<section class="card tight"><${MonthNav} month=${month} onChange=${setMonth} /></section>`}
    ${tab === 'insights' && html`<${Spending} month=${month} />`}
    ${tab === 'budgets' && html`<${Budgets} month=${month} />`}
    ${tab === 'networth' && html`<${NetWorthTab} />`}
  </div>`;
}

function Spending({ month }) {
  const [open, setOpen] = useState('');
  const stats = S.monthStats(month);
  const cats = S.categories('expense').map((c) => ({ ...c, value: stats.byCat[c.id] || 0 })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value);
  const months = [];
  for (let i = 5; i >= 0; i--) { const m = S.shiftMonth(month, -i); months.push({ m, v: S.monthStats(m).spent }); }
  const max = Math.max(...months.map((x) => x.v), 1);
  const past = months.slice(0, 5).filter((x) => x.v > 0);
  const avg = past.length ? past.reduce((s, x) => s + x.v, 0) / past.length : 0;
  return html`<div class="cols">
    <section class="card chartcard">
      <${Donut} parts=${cats.map((c) => ({ name: c.name, value: c.value, color: c.color }))} total=${stats.spent} label="Spent" />
      <div class="grow stack">
        <div class="between"><span class="meta">Six months</span><span class="meta">${avg ? 'avg ' + F.compactRupees(avg) : ''}</span></div>
        <div class="bars" role="img" aria-label=${'Monthly spending: ' + months.map((x) => `${F.monthShort(x.m)} ${F.compactRupees(x.v)}`).join(', ')}>
          ${months.map((x) => html`<span class=${x.m === month ? 'now' : ''} style=${{ height: Math.max(2, (x.v / max) * 76) + 'px' }}></span>`)}
        </div>
        <div class="barlabels">${months.map((x) => html`<span class=${x.m === month ? 'now' : ''}>${F.monthShort(x.m).slice(0, 1)}</span>`)}</div>
      </div>
    </section>
    <section class="card list">
      ${cats.length === 0 && html`<p class="empty">No spending recorded in ${F.monthLabel(month)}.</p>`}
      ${cats.map((c) => {
        const subs = S.subcategories(c.id).map((s) => ({ ...s, value: stats.bySub[c.id + '/' + s.id] || 0 })).filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
        const direct = stats.bySub[c.id + '/'] || 0;
        const isOpen = open === c.id;
        return html`<button type="button" class="row" aria-expanded=${isOpen} onClick=${() => setOpen(isOpen ? '' : c.id)}>
            <span class="dot" style=${{ background: c.color }}></span><span class="grow title">${c.name}</span>
            <span class="meta share">${Math.round((c.value / stats.spent) * 100)}%</span><span class="title fixed">${F.rupees(c.value)}</span>
            <span class="chev"><${Icon} name=${isOpen ? 'down' : 'right'} size=${16} stroke=${2} /></span>
          </button>
          ${isOpen && subs.map((s) => html`<div class="subrow"><span class="grow">${s.name}</span><span>${F.rupees(s.value)}</span></div>`)}
          ${isOpen && direct > 0 && html`<div class="subrow"><span class="grow">No sub-category</span><span>${F.rupees(direct)}</span></div>`}`;
      })}
    </section>
  </div>`;
}

function Budgets({ month }) {
  const [editing, setEditing] = useState(null);
  const stats = S.monthStats(month);
  const overall = S.budgetFor('*');
  const p = pace(month, stats.spent, overall);
  const isNow = month === S.currentMonth();
  const daysLeft = isNow ? S.daysInMonth(month) - new Date().getDate() + 1 : 0;
  const left = overall - stats.spent;
  const cats = S.categories('expense').map((c) => ({ c, budget: S.budgetFor(c.id), spent: stats.byCat[c.id] || 0 }));
  const withBudget = cats.filter((x) => x.budget > 0);
  const without = cats.filter((x) => !x.budget);
  const restBudget = Math.max(0, overall - withBudget.reduce((s, x) => s + x.budget, 0));
  const restSpent = without.reduce((s, x) => s + x.spent, 0);
  const row = (label, spent, budget, onEdit) => {
    const near = budget > 0 && spent / budget >= 0.85;
    return html`<button type="button" class="budgetrow" onClick=${onEdit}>
      <span class="between baseline"><span class="title">${label}${near && html` <span class="warn small">${spent > budget ? F.rupees(spent - budget) + ' over' : F.rupees(budget - spent) + ' left'}</span>`}</span>
        <span><span class="title">${F.rupees(spent)}</span> <span class="meta">of ${F.rupees(budget)}</span></span></span>
      <${Bar} used=${spent} total=${budget} pace=${isNow ? new Date().getDate() / S.daysInMonth(month) : null} warn=${near} />
    </button>`;
  };
  return html`<div class="cols">
    <section class="card">
      <div class="between end">
        <div class="stack"><span class="meta">${left >= 0 ? 'Left to spend' : 'Over budget by'}</span><span class="num xxl">${F.rupees(Math.abs(left))}</span></div>
        ${isNow && left > 0 && html`<div class="stack right"><span class="strong pos">${F.rupees(left / daysLeft)} a day</span><span class="meta">for ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}</span></div>`}
      </div>
      <${Bar} used=${stats.spent} total=${overall} pace=${p && p.share} warn=${left < 0} />
      <div class="between"><span class="meta">${F.rupees(stats.spent)} of ${F.rupees(overall)}</span>${p && html`<span class=${p.diff > 0 ? 'warn small' : 'pos small'}>${p.text}</span>`}</div>
      <button type="button" class="btn wide" onClick=${() => setEditing({ id: '*', name: 'Whole month', amount: overall })}>Change monthly budget</button>
    </section>
    <section class="card list">
      ${withBudget.map((x) => row(x.c.name, x.spent, x.budget, () => setEditing({ id: x.c.id, name: x.c.name, amount: x.budget })))}
      ${row('Everything else', restSpent, restBudget, null)}
      ${without.filter((x) => x.c.id !== 'other').length > 0 && html`<div class="chips wrap pad">
        ${without.map((x) => html`<button type="button" class="chip" onClick=${() => setEditing({ id: x.c.id, name: x.c.name, amount: 0 })}>Set budget for ${x.c.name}</button>`)}
      </div>`}
    </section>
    ${editing && html`<${BudgetSheet} item=${editing} onClose=${() => setEditing(null)} />`}
  </div>`;
}

function BudgetSheet({ item, onClose }) {
  const [v, setV] = useState(item.amount ? String(item.amount) : '');
  const save = (e) => { e.preventDefault(); S.setBudget(item.id, Math.max(0, Number(v) || 0)); onClose(); };
  return html`<${Sheet} title=${'Budget · ' + item.name} onClose=${onClose}>
    <form class="form" onSubmit=${save}>
      <label for="budget-amount">Rupees per month</label>
      <input id="budget-amount" type="number" inputmode="numeric" step="100" min="0" value=${v} onInput=${(e) => setV(e.target.value)} placeholder="0 removes the budget" />
      <button type="submit" class="btn primary wide">Save budget</button>
    </form>
  <//>`;
}

function NetWorthTab() {
  const nw = S.netWorth();
  const series = S.netWorthSeries(12);
  const bal = S.balances();
  const inv = S.realAccounts().filter((a) => a.kind === 'investment').reduce((s, a) => s + S.toInr(bal[a.id], a.currency), 0);
  const lines = [
    ['Cash and bank, INR', nw.inr - inv, ''], ['Held in USD', nw.usdInInr, F.money(nw.usd, 'USD')], ['Investments', inv, ''],
    ['Owed to you', nw.owedToYou, ''], ['You owe', -nw.youOwe, ''],
  ];
  return html`<div class="cols">
    <section class="card">
      <div class="between end">
        <div class="stack"><span class="meta">Net worth today</span><span class="num xxl">${F.rupees(nw.total)}</span></div>
        <div class="legend"><span><i class="dot" style=${{ background: 'var(--accent)' }}></i>Total</span><span><i class="dot" style=${{ background: 'var(--usd)' }}></i>Held in USD</span></div>
      </div>
      <${LineChart} series=${series} />
      <p class="meta dim">Each month is valued at that month's exchange rate. Today uses ₹${S.rateNow()} per dollar.</p>
    </section>
    <section class="card list">
      ${lines.map(([label, v, extra]) => html`<div class="row static"><span class="grow title">${label}</span>
        <span class="amt"><span class=${'title' + (v < 0 ? ' warn' : '')}>${F.rupees(v)}</span>${extra && html`<span class="meta dim">${extra}</span>`}</span></div>`)}
    </section>
  </div>`;
}

// ---- Categories and tags ------------------------------------------------

export function Categories() {
  const [tab, setTab] = useState('expense');
  const [open, setOpen] = useState('food');
  const [draft, setDraft] = useState('');
  const [subDraft, setSubDraft] = useState('');
  const [renaming, setRenaming] = useState(null);
  const tags = S.allTags();
  const add = (e) => { e.preventDefault(); if (!draft.trim()) return; const c = S.addCategory({ name: draft, parent: '', type: tab }); setDraft(''); setOpen(c.id); };
  const addSub = (parent) => (e) => { e.preventDefault(); if (!subDraft.trim()) return; S.addCategory({ name: subDraft, parent, type: tab }); setSubDraft(''); };
  const nameOrInput = (c) => renaming === c
    ? html`<form class="inline grow" onSubmit=${(e) => { e.preventDefault(); const v = e.target.elements.name.value; if (v.trim()) S.renameCategory(c, v); setRenaming(null); }}>
        <label class="sr" for="rename-cat">Rename ${c.name}</label><input id="rename-cat" name="name" type="text" value=${c.name} /><button type="submit" class="btn">Save</button></form>`
    : html`<span class="grow title">${c.name}</span>`;
  return html`<div class="view narrow">
    <${Header} title="Categories" back="#home" />
    <${Seg} options=${[['expense', 'Expense'], ['income', 'Income'], ['tags', 'Tags']]} value=${tab} onPick=${(t) => { setTab(t); setOpen(''); setRenaming(null); }} />
    ${tab !== 'tags' && html`<section class="card list">
      ${S.categories(tab).map((c) => {
        const subs = S.subcategories(c.id);
        const isOpen = open === c.id;
        return html`<div class="row static">
            <span class="dot" style=${{ background: c.color }}></span>${nameOrInput(c)}
            ${renaming !== c && html`<button type="button" class="iconbtn ghost" aria-label=${'Rename ' + c.name} onClick=${() => setRenaming(c)}><${Icon} name="pencil" size=${16} /></button>
              <button type="button" class="iconbtn ghost" aria-expanded=${isOpen} aria-label=${`${c.name}: ${subs.length} sub-categories`} onClick=${() => { setOpen(isOpen ? '' : c.id); setSubDraft(''); }}>
                <span class="meta">${subs.length || ''}</span><${Icon} name=${isOpen ? 'down' : 'right'} size=${16} stroke=${2} /></button>`}
          </div>
          ${isOpen && html`<div class="subtree">
            ${subs.map((s) => html`<div class="subrow">${renaming === s ? nameOrInput(s) : html`<span class="grow">${s.name}</span>
              <button type="button" class="iconbtn ghost" aria-label=${'Rename ' + s.name} onClick=${() => setRenaming(s)}><${Icon} name="pencil" size=${14} /></button>`}</div>`)}
            <form class="inline" onSubmit=${addSub(c.id)}><label class="sr" for=${'sub-' + c.id}>New sub-category in ${c.name}</label>
              <input id=${'sub-' + c.id} type="text" placeholder=${'New sub-category in ' + c.name} value=${subDraft} onInput=${(e) => setSubDraft(e.target.value)} /><button type="submit" class="btn">Add</button></form>
          </div>`}`;
      })}
    </section>
    <form class="inline" onSubmit=${add}><label class="sr" for="new-cat">New category</label>
      <input id="new-cat" type="text" placeholder=${`New ${tab} category`} value=${draft} onInput=${(e) => setDraft(e.target.value)} /><button type="submit" class="btn primary">Add</button></form>`}
    ${tab === 'tags' && (tags.length
      ? html`<section class="card list">${tags.map(([tag, n]) => html`<div class="row static"><span class="grow title">#${tag}</span><span class="meta">${n} ${n === 1 ? 'transaction' : 'transactions'}</span></div>`)}</section>`
      : html`<section class="card"><h2>No tags yet</h2><p class="meta para">A tag cuts across categories: one trip, one client, one project. Type #name in any transaction's note and it shows up here with a count.</p></section>`)}
  </div>`;
}

// ---- Preferences --------------------------------------------------------

export function Prefs() {
  const [rate, setRate] = useState(S.hasRate() ? String(S.rateNow()) : '');
  const [copied, setCopied] = useState('');
  const [hint, setHintText] = useState(S.syncMeta().hint);
  const [link, setLink] = useState('');
  const real = S.mode() === 'real';
  const meta = S.syncMeta();
  const st = Sync.status();
  const n = S.pendingCount();
  const copy = async () => {
    try { await navigator.clipboard.writeText(S.ledgerCsv()); setCopied('Copied. Paste it into a spreadsheet.'); }
    catch (e) { setCopied('Copying was blocked by the browser.'); }
  };
  const connect = () => { S.setHint(hint); Sync.signIn('connect'); };
  return html`<div class="view narrow">
    <${Header} title="Preferences" back="#home" />

    <section class="card">
      <h2>Google Sheet</h2>
      ${!real && html`
        <p class="meta para">Connect to keep your real data in a spreadsheet in your own Google Drive. The app can only open the one file it creates. Connecting replaces the sample data on this device.</p>
        <div class="form">
          <label for="pref-hint">Google account (optional: skips the account chooser)</label>
          <input id="pref-hint" type="email" autocomplete="email" placeholder="you@gmail.com" value=${hint} onInput=${(e) => setHintText(e.target.value)} />
        </div>
        <button type="button" class="btn primary wide" onClick=${connect}>Connect Google Sheets</button>`}
      ${real && html`
        <p class="meta para">${st.phase === 'syncing' ? (st.message || 'Syncing…')
          : n ? `${n} ${n === 1 ? 'change is' : 'changes are'} waiting to upload.`
          : meta.lastSyncAt ? `Up to date. Last synced ${F.dayLabel(S.dayKey(meta.lastSyncAt))} at ${F.timeLabel(meta.lastSyncAt)}.` : 'Connected. Not synced yet.'}</p>
        ${Sync.signedIn() && st.phase !== 'auth'
          ? html`<button type="button" class="btn wide" disabled=${st.phase === 'syncing'} onClick=${() => Sync.sync()}>Sync now</button>`
          : html`<button type="button" class="btn primary wide" onClick=${() => Sync.signIn('sync')}>Sign in to sync</button>`}
        <a class="btn wide" href=${`https://docs.google.com/spreadsheets/d/${meta.sheetId}/edit`} target="_blank" rel="noopener">Open the Sheet</a>`}
      ${st.message && st.phase !== 'syncing' && html`<p class=${st.phase === 'error' ? 'error' : 'meta'} role="status">${st.message}</p>`}
      ${st.needsLink && html`<form class="inline" onSubmit=${(e) => { e.preventDefault(); Sync.connectWithLink(link); }}>
        <label class="sr" for="pref-link">Link to the Sheet</label>
        <input id="pref-link" type="url" placeholder="Paste the Sheet's link" value=${link} onInput=${(e) => setLink(e.target.value)} /><button type="submit" class="btn">Use it</button>
      </form>
      <button type="button" class="btn wide" onClick=${() => Sync.connectNew()}>First device: create the Sheet</button>`}
      ${real && meta.skipped.length > 0 && html`<div class="stack">
        <p class="error">${meta.skipped.length} ${meta.skipped.length === 1 ? 'row' : 'rows'} in the Sheet could not be read and ${meta.skipped.length === 1 ? 'is' : 'are'} left out here:</p>
        ${meta.skipped.slice(0, 8).map((k) => html`<p class="meta">${k.tab}, row ${k.row}: ${k.reason}</p>`)}
        ${meta.skipped.length > 8 && html`<p class="meta">and ${meta.skipped.length - 8} more.</p>`}
      </div>`}
      ${real && html`<${ConfirmButton} label="Disconnect and go back to sample data" confirmLabel=${n ? `Tap again: ${n} unsynced ${n === 1 ? 'change' : 'changes'} will be lost` : 'Tap again to disconnect'} onConfirm=${() => Sync.disconnect()} cls="btn danger wide" />`}
    </section>

    <section class="card">
      <h2>Exchange rate</h2>
      <form class="inline" onSubmit=${(e) => { e.preventDefault(); const v = Number(rate); if (v > 0) S.setRateToday(v); }}>
        <label for="pref-rate" class="meta">₹ per $ today</label>
        <input id="pref-rate" type="number" step="0.01" min="1" value=${rate} onInput=${(e) => setRate(e.target.value)} /><button type="submit" class="btn">Save</button>
      </form>
      <p class="meta dim">Dollar balances are valued at this rate. Past dollar spending keeps the rate of its own date.</p>
    </section>

    <section class="card">
      <h2>On this device</h2>
      <p class="meta para">${real ? 'A copy of your Sheet, so the app opens and records instantly and works offline' : 'Sample data, kept in this browser only'}: ${S.transactions().length} transactions, stored as ${S.ledgerRowCount()} ledger rows.</p>
      <button type="button" class="btn wide" onClick=${copy}>Copy ledger as CSV</button>
      ${copied && html`<p class="meta" role="status">${copied}</p>`}
      ${!real && html`<${ConfirmButton} label="Reset the sample data" confirmLabel="Tap again to erase and reset" onConfirm=${() => S.resetToSample()} cls="btn danger wide" />`}
      <a class="link" href="./privacy.html">Privacy</a>
    </section>
  </div>`;
}
