// App shell: routing by #hash, navigation, and the transaction sheet.

import { html, render, useState, useEffect, useErrorBoundary, useRef } from '../vendor/htm-preact.js';
import * as S from './store.js';
import { Icon, Mark, NavIcon } from './components.js';
import { Toasts } from './motion.js';
import { TxSheet, BalanceSheet, newDraft, draftFrom } from './txsheet.js';
import { Home, Activity, Repeats, Wallet, People, Insights, Categories, Prefs, SyncPill } from './views.js';
import * as Sync from './sync.js';
import * as Rates from './rates.js';

const ROUTES = ['home', 'activity', 'insights', 'budgets', 'networth', 'wallet', 'people', 'categories', 'prefs', 'bundles', 'repeats', 'subs'];
const routeNow = () => { const h = location.hash.slice(1); return ROUTES.includes(h) ? h : 'home'; };

const TABS = [['home', 'Home', 'home'], ['activity', 'Activity', 'activity'], ['insights', 'Insights', 'insights'], ['wallet', 'Wallet', 'wallet']];
const SIDE = [...TABS, ['people', 'Lent and borrowed', 'people'], ['subs', 'Subscriptions', 'subs'], ['categories', 'Categories', 'categories'], ['prefs', 'Preferences', 'prefs']];
const section = (route) => (route === 'budgets' || route === 'networth' || route === 'bundles' || route === 'subs' ? 'insights' : route === 'people' ? 'wallet' : route === 'repeats' ? 'activity' : route);

// If a screen fails while drawing, say so and offer a way out. Without this, one broken screen
// leaves the whole app looking alive but answering no taps.
function Screen({ children }) {
  const [error] = useErrorBoundary();
  const box = useRef(null);
  // A screen that failed half-way leaves its remains on the page; clear everything but this message.
  useEffect(() => {
    if (!error || !box.current) return;
    for (const el of [...box.current.parentNode.children]) if (el !== box.current) el.remove();
  });
  if (!error) return children;
  const leave = (hash) => { location.hash = hash; location.reload(); };
  return html`<div class="view narrow" ref=${box}><section class="card">
    <h2>This screen hit a problem</h2>
    <p class="meta para">The rest of Blip still works and your data is untouched. If it keeps happening, tell Claude what it says below.</p>
    <p class="error">${String((error && error.message) || error)}</p>
    <button type="button" class="btn primary wide" onClick=${() => leave('home')}>Go to Home</button>
    <button type="button" class="btn wide" onClick=${() => location.reload()}>Try this screen again</button>
  </section></div>`;
}

function App() {
  const [route, setRoute] = useState(routeNow());
  const [, bump] = useState(0);
  const [sheet, setSheet] = useState(null);
  const [balance, setBalance] = useState(null);   // { account, row } while a balance is being set
  const [filters, setF] = useState({ type: 'all', account: '', category: '', sub: '', cls: '', tag: '', goal: '', q: '', goal: '', from: '', to: '', month: S.currentMonth(), sort: 'new', range: 'month' });

  useEffect(() => {
    const onHash = () => { setRoute(routeNow()); const m = document.querySelector('main'); if (m) m.scrollTop = 0; };
    window.addEventListener('hashchange', onHash);
    const off = S.subscribe(() => bump((n) => n + 1));
    // Only now is the screen listening for updates, so only now may sync start:
    // a fast answer from Google must not arrive before anyone can show it.
    Sync.start(intent);
    // Keys for a keyboard: N starts a new entry, 1 to 7 open the sections in the order of the
    // sidebar. They stand aside whenever a key would mean something else: while typing in a field
    // or on the amount keypad, while anything is open on top of the page, and with Cmd, Ctrl or
    // Alt held (those belong to the browser).
    const onKey = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const at = document.activeElement;
      if (at && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) || at.closest('.amountpad, [role="slider"]'))) return;
      if (document.querySelector('.scrim, .selectlist')) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); setSheet(newDraft()); }
      else if (/^[1-8]$/.test(e.key)) { e.preventDefault(); location.hash = SIDE[Number(e.key) - 1][0]; }
    };
    document.addEventListener('keydown', onKey);
    // The day's exchange rate, once the owner holds dollars. It checks its own clock, so asking often costs nothing.
    Rates.refresh();
    const offRates = S.subscribe(() => { Rates.refresh(); });
    return () => { window.removeEventListener('hashchange', onHash); document.removeEventListener('keydown', onKey); off(); offRates(); };
  }, []);

  const setFilters = (patch) => setF((f) => ({ ...f, ...patch }));
  const ui = {
    openTx: (draft) => setSheet(draft || newDraft()),
    editTx: (t) => (t.type === 'set' ? setBalance({ account: t.account, row: t }) : setSheet(draftFrom(t))),
    setBalance: (account) => setBalance({ account, row: null }),
    showAccount: (id) => { setFilters({ account: id, type: 'all', q: '', category: '', sub: '', cls: '', tag: '', goal: '', range: 'month' }); location.hash = 'activity'; },
    showCategory: (category, q = '', sub = '') => { setFilters({ account: '', type: 'all', q, category, sub, cls: '', tag: '', goal: '', range: 'month' }); location.hash = 'activity'; },
    showTag: (tag) => { setFilters({ account: '', type: 'all', q: '', category: '', sub: '', cls: '', tag, goal: '' }); location.hash = 'activity'; },
    showBudget: (month, sort = 'new', category = '', sub = '') => { setFilters({ account: '', type: 'budget', q: '', category, sub, cls: '', tag: '', goal: '', month: month || S.currentMonth(), range: 'month', sort }); location.hash = 'activity'; },
    // The entries a goal adds up, over the stretch it is scored on: this week for a weekly limit,
    // this month otherwise. Activity filters by the goal's own rule, so the list is exact.
    showGoal: (g) => { const t = S.today(), monday = S.addDays(t, -S.weekdayOf(t)), week = g.kind === 'cap' && g.period === 'week';
      setFilters({ account: '', type: 'all', q: '', category: '', sub: '', cls: '', tag: '', goal: g.id, month: S.currentMonth(), range: week ? 'custom' : 'month', from: week ? monday : '', to: week ? S.addDays(monday, 6) : '', sort: 'new' }); location.hash = 'activity'; },
    showOutside: (month) => { setFilters({ account: '', type: 'outside', q: '', category: '', sub: '', cls: '', tag: '', goal: '', month: month || S.currentMonth(), range: 'month' }); location.hash = 'activity'; },
    review: () => { setFilters({ account: '', type: 'review', q: '', category: '', sub: '', cls: '', tag: '', goal: '' }); location.hash = 'activity'; },
    search: (q) => { setFilters({ account: '', type: 'all', q, category: '', sub: '', cls: '', tag: '', goal: '', month: S.currentMonth(), range: 'month' }); location.hash = 'activity'; },
  };
  const here = section(route);

  return html`<div class="shell">
    <nav class="side" aria-label="Sections">
      <a class="brand" href="#home"><${Mark} size=${30} /><span>Blip</span></a>
      <button type="button" class="btn primary wide" title="New transaction (N)" aria-keyshortcuts="N" onClick=${() => ui.openTx()}><${Icon} name="plus" size=${18} stroke=${2.25} /> New transaction</button>
      ${SIDE.map(([id, label, icon], i) => html`<a href=${'#' + id} title=${`${label} (${i + 1})`} aria-keyshortcuts=${String(i + 1)} class=${(id === 'people' || id === 'categories' || id === 'prefs' || id === 'subs' ? route === id : here === id && route !== 'people' && route !== 'subs') ? 'on' : ''}
        aria-current=${route === id ? 'page' : null}><${NavIcon} name=${icon} size=${22} />${label}</a>`)}
      <div class="sidefoot"><${SyncPill} /></div>
    </nav>

    <main>
      <${Screen} key=${here === 'insights' ? 'insights' : route}>
      ${route === 'home' && html`<${Home} ui=${ui} />`}
      ${route === 'activity' && html`<${Activity} ui=${ui} filters=${filters} setFilters=${setFilters} />`}
      ${route === 'repeats' && html`<${Repeats} ui=${ui} />`}
      ${here === 'insights' && html`<${Insights} tab=${route} ui=${ui} />`}
      ${route === 'wallet' && html`<${Wallet} ui=${ui} />`}
      ${route === 'people' && html`<${People} ui=${ui} />`}
      ${route === 'categories' && html`<${Categories} ui=${ui} />`}
      ${route === 'prefs' && html`<${Prefs} />`}
      <//>
    </main>

    <nav class="tabs" aria-label="Main">
      ${TABS.slice(0, 2).map(([id, label, icon]) => html`<a href=${'#' + id} class=${here === id ? 'on' : ''} aria-current=${route === id ? 'page' : null}><${NavIcon} name=${icon} size=${24} />${label}</a>`)}
      <button type="button" class="fab" aria-label="New transaction" onClick=${() => ui.openTx()}><${Icon} name="plus" size=${24} stroke=${2.25} /></button>
      ${TABS.slice(2).map(([id, label, icon]) => html`<a href=${'#' + id} class=${here === id ? 'on' : ''} aria-current=${route === id ? 'page' : null}><${NavIcon} name=${icon} size=${24} />${label}</a>`)}
    </nav>

    ${sheet && html`<${TxSheet} key=${sheet.id || 'new'} initial=${sheet} onClose=${() => setSheet(null)} />`}
    ${balance && html`<${BalanceSheet} account=${balance.account} row=${balance.row} onClose=${() => setBalance(null)} />`}
    <${Toasts} />
  </div>`;
}

S.init();
// Repeats fall due with the calendar, not with a tap: look again whenever the app comes back into view.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { S.runRepeats(); Rates.refresh(); } });
// The app never zooms (the owner asked: quick taps on the keypad were read as a double-tap zoom).
// The viewport and `touch-action` in the styles do it; this stops an iPhone's own pinch gesture,
// which it reports through these events of its own.
for (const name of ['gesturestart', 'gesturechange']) document.addEventListener(name, (e) => e.preventDefault(), { passive: false });
const intent = Sync.consumeRedirect();
render(html`<${App} />`, document.getElementById('app'));

// Offline support when served as a real site (https or localhost). Sandboxed
// previews refuse service workers; the app works without one.
try {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    // When a new version takes over, load it straight away instead of running old code against it.
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
  }
} catch (e) { /* not available here */ }
