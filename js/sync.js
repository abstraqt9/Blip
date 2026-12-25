// The two-way sync between the local store and the owner's Google Sheet.
//
// The app does not sign in to Google. A small script that lives in the Sheet
// (script/Code.gs, published by the owner as a web app) reads and writes the
// Sheet on the app's behalf. The app holds that web app's address and a
// password the owner chose; together they are the key, and they never expire.

import * as S from './store.js';
import { TABLES, DATA_TABS, SCHEMA_DOC } from './schema.js';

// Raise this whenever tabs or columns change: the app then asks the script to
// add what is missing before the next sync.
const SETUP = 16;

// phase: idle | syncing | key (password rejected) | offline | error
const state = { phase: 'idle', message: '' };
let running = false, again = false, timer = 0, quiet = false, arriving = null;

// Store updates made by sync itself must not be mistaken for the owner's edits.
const mute = (fn) => { quiet = true; try { return fn(); } finally { quiet = false; } };

export const status = () => state;
function set(phase, message = '') { Object.assign(state, { phase, message }); mute(S.touch); }
export const linked = () => !!S.link();

// What the script needs to know about each tab: its columns, and which hold numbers or TRUE/FALSE.
const spec = () => Object.fromEntries(DATA_TABS.map((t) => [t, { cols: TABLES[t].cols, plain: TABLES[t].cols.map((c, i) => (TABLES[t].numeric.includes(c) || TABLES[t].bool.includes(c) ? i : -1)).filter((i) => i >= 0) }]));

async function call(link, body) {
  // Sent as plain text on purpose: that keeps the browser from asking the script's
  // permission first, a question a Google script cannot answer.
  const res = await fetch(link.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: link.key, ...body }) });
  let answer = null;
  try { answer = await res.json(); } catch (e) { /* not a Blip script */ }
  if (!answer) { const err = new Error('That address did not answer like a Blip link. Check that it is the web app address ending in /exec, and that access is set to "Anyone".'); err.code = 'address'; throw err; }
  if (!answer.ok) { const err = new Error(answer.error || 'The link refused the request.'); err.code = answer.code || ''; throw err; }
  return answer;
}

const pull = (link, setup) => call(link, { op: 'pull', tabs: spec(), ...(setup ? { setup: { doc: SCHEMA_DOC } } : {}) });

function explain(e) {
  if (e instanceof TypeError) return set('offline', 'No connection. Changes are kept on this device and will sync later.');
  if (e.code === 'key') return set('key', 'The password was not accepted. Enter the one set in the script.');
  if (e.code === 'setup') return set('error', e.message);
  set('error', 'Sync failed: ' + e.message);
}

export async function sync() {
  const link = S.link();
  if (S.mode() !== 'real' || !link) return;
  if (running) { again = true; return; }
  running = true;
  set('syncing');
  try {
    const got = await pull(link, link.setup !== SETUP);
    const result = mute(() => { S.setLink({ ...link, setup: SETUP, title: got.title || '', sheet: got.sheet || '' }); return S.applyPull(got.data); });
    if (result.writes.length || result.append.length) await call(link, { op: 'push', writes: result.writes, append: result.append });
    mute(() => S.commitPush(result));
    set('idle');
    // The Sheet may have brought a new repeat, or one changed by another writer: add what is now due.
    S.runRepeats();
  } catch (e) { explain(e); }
  running = false;
  if (again) { again = false; sync(); }
}

// Bind this device to the Sheet behind a web app address. Data already on the
// device (an import, or entries made before connecting) is kept and uploaded;
// sample data is not.
export async function connect(url, key) {
  // A device link pasted where the address goes carries both halves of the key: use them. This is
  // the way in for an app on a phone's home screen, which has no address bar to open a link in.
  const pasted = /#connect=([A-Za-z0-9+/=]+)/.exec(url);
  if (pasted) { try { const v = JSON.parse(atob(pasted[1])); if (v.u && v.k) { url = v.u; key = v.k; } } catch (e) { /* not a device link: treat it as an address */ } }
  const link = { url: url.trim(), key: key.trim() };
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(link.url)) return set('error', 'That is not a web app address. It starts with https://script.google.com/macros/s/ and ends with /exec.');
  if (!link.key) return set('error', 'Enter the password you set in the script.');
  set('syncing', 'Reaching your Sheet…');
  try {
    const got = await pull(link, true);
    mute(() => {
      if (S.mode() !== 'real') S.enterRealMode();
      S.setLink({ ...link, setup: SETUP, title: got.title || '', sheet: got.sheet || '' });
      const result = S.applyPull(got.data);
      if (!S.categories().length && !result.append.length) S.useStarterCategories();
    });
  } catch (e) { return explain(e); }
  await sync();
}

// One address that carries both halves of the key, for setting up another device.
export function deviceLink() {
  const link = S.link();
  return link ? `${location.origin}${location.pathname}#connect=${btoa(JSON.stringify({ u: link.url, k: link.key }))}` : '';
}

// Call once at start-up, before routing: if the app was opened with a device
// link, take the key out of the address bar and say a connection is wanted.
export function consumeRedirect() {
  const m = /^#connect=(.+)$/.exec(location.hash);
  if (!m) return '';
  history.replaceState(null, '', location.pathname + location.search + '#prefs');
  try { const v = JSON.parse(atob(m[1])); if (v.u && v.k) { arriving = v; return 'connect'; } } catch (e) { /* not a device link */ }
  set('error', 'That device link could not be read. Copy it again from a connected device.');
  return '';
}

// Stop syncing on this device and return it to sample data. The Sheet is untouched.
export function disconnect() {
  mute(S.resetToSample);
  set('idle');
}

// Keep the Sheet current: shortly after each local change, and whenever the
// app comes back to the foreground.
export function start(intent) {
  if (intent === 'connect' && arriving) { const v = arriving; arriving = null; connect(v.u, v.k); }
  else if (S.mode() === 'real' && linked()) sync();

  S.subscribe(() => {
    if (quiet || S.mode() !== 'real' || !linked() || !S.pendingCount()) return;
    if (running) { again = true; return; }
    clearTimeout(timer);
    timer = setTimeout(sync, 1500);
  });
  // A device link opened while the app is already running.
  window.addEventListener('hashchange', () => {
    if (!/^#connect=/.test(location.hash)) return;
    const wanted = consumeRedirect();
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    if (wanted === 'connect' && arriving) { const v = arriving; arriving = null; connect(v.u, v.k); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.mode() === 'real' && linked()) sync();
  });
}
