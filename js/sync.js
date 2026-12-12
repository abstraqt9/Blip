// Google sign-in and the two-way sync between the local store and the Sheet.
//
// Sign-in is a full-page trip to Google and back (it survives being a
// home-screen app, where pop-up windows do not). Google hands a browser-only
// app a pass that lasts about an hour; renewing it is another trip.

import { CLIENT_ID, SCOPE, SHEET_TITLE } from './config.js';
import * as S from './store.js';
import { DATA_TABS, dataRange, newSpreadsheet, formatRequests } from './schema.js';

const AUTH_KEY = 'blip.auth';
const FLOW_KEY = 'blip.flow';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';

// phase: idle | syncing | auth (needs sign-in) | offline | error
const state = { phase: 'idle', message: '', needsLink: false };
let running = false, again = false, timer = 0, quiet = false;

// Store updates made by sync itself must not be mistaken for the owner's edits.
const mute = (fn) => { quiet = true; try { return fn(); } finally { quiet = false; } };

export const status = () => state;
function set(phase, message = '', extra = {}) { Object.assign(state, { phase, message, needsLink: false }, extra); mute(S.touch); }

class AuthError extends Error {}

// ---- sign-in ------------------------------------------------------------

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
const write = (key, v) => { try { v == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* ignore */ } };

function token() { const a = read(AUTH_KEY); return a && a.exp > Date.now() + 60000 ? a.token : ''; }
export const signedIn = () => !!token();
const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

// Leave for Google. `intent` says what to do on return: 'connect' or 'sync'.
export function signIn(intent = 'sync') {
  const stateParam = Math.random().toString(36).slice(2) + Date.now().toString(36);
  write(FLOW_KEY, { state: stateParam, intent, route: location.hash.slice(1) });
  const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: redirectUri(), response_type: 'token', scope: SCOPE, state: stateParam, include_granted_scopes: 'true' });
  const hint = S.syncMeta().hint;
  if (hint) q.set('login_hint', hint);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
}

// Call once at start-up, before routing: picks the pass out of the address
// Google sent us back to. Returns the intent the trip was started with.
export function consumeRedirect() {
  const hash = location.hash.slice(1);
  if (!/(^|&)(access_token|error)=/.test(hash)) return '';
  const q = new URLSearchParams(hash);
  const flow = read(FLOW_KEY);
  write(FLOW_KEY, null);
  history.replaceState(null, '', location.pathname + location.search + '#' + ((flow && flow.route) || 'prefs'));
  if (!flow || q.get('state') !== flow.state) { set('error', 'That sign-in could not be confirmed. Please try again.'); return ''; }
  if (q.get('error')) { set('error', q.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : 'Google sign-in failed: ' + q.get('error')); return ''; }
  write(AUTH_KEY, { token: q.get('access_token'), exp: Date.now() + (Number(q.get('expires_in')) || 3600) * 1000 });
  return flow.intent;
}

// ---- Google API ---------------------------------------------------------

async function api(url, opts = {}) {
  const t = token();
  if (!t) throw new AuthError();
  const res = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + t, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  if (res.status === 401) { write(AUTH_KEY, null); throw new AuthError(); }
  if (!res.ok) {
    let body = {};
    try { body = await res.json(); } catch (e) { /* no json */ }
    const err = new Error((body.error && body.error.message) || res.statusText || 'Request failed');
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}
const post = (url, body) => api(url, { method: 'POST', body: JSON.stringify(body) });

async function findSheets() {
  const q = `name = '${SHEET_TITLE}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`;
  const res = await api(`${DRIVE}?q=${encodeURIComponent(q)}&orderBy=createdTime&fields=${encodeURIComponent('files(id,name)')}&spaces=drive`);
  return res.files || [];
}

async function createSheet() {
  const made = await post(SHEETS, newSpreadsheet(SHEET_TITLE));
  await post(`${SHEETS}/${made.spreadsheetId}:batchUpdate`, { requests: formatRequests() });
  return made.spreadsheetId;
}

async function pull(id) {
  const ranges = DATA_TABS.map((t) => 'ranges=' + encodeURIComponent(dataRange(t))).join('&');
  const res = await api(`${SHEETS}/${id}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`);
  const raw = {};
  DATA_TABS.forEach((t, i) => { raw[t] = (res.valueRanges[i] && res.valueRanges[i].values) || []; });
  return raw;
}

// ---- sync ---------------------------------------------------------------

function explain(e) {
  if (e instanceof AuthError) return set('auth', 'Sign in again to sync.');
  if (e instanceof TypeError) return set('offline', 'No connection. Changes are kept on this device and will sync later.');
  if (e.status === 404) return set('error', 'The Sheet could not be found. It may have been deleted or moved to the bin.');
  if (e.status === 403 && /has not been used|is disabled/i.test(e.message)) return set('error', 'A Google API is switched off for this project: ' + e.message);
  set('error', 'Sync failed: ' + e.message);
}

export async function sync() {
  const id = S.syncMeta().sheetId;
  if (S.mode() !== 'real' || !id) return;
  if (!signedIn()) return set('auth', 'Sign in again to sync.');
  if (running) { again = true; return; }
  running = true;
  set('syncing');
  try {
    const raw = await pull(id);
    const result = mute(() => S.applyPull(raw));
    if (result.writes.length) {
      await post(`${SHEETS}/${id}/values:batchUpdate`, { valueInputOption: 'RAW', data: result.writes.map((w) => ({ range: `${w.tab}!A2`, values: w.values })) });
    }
    if (result.append.length) {
      await post(`${SHEETS}/${id}/values/${encodeURIComponent('ledger!A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: result.append });
    }
    mute(() => S.commitPush(result));
    set('idle');
  } catch (e) { explain(e); }
  running = false;
  if (again) { again = false; sync(); }
}

// Bind this device to the owner's Sheet: find the one the app made before, or
// make it. Never creates a second Sheet when the search itself failed.
export async function connect(sheetId = '') {
  set('syncing', 'Looking for your Sheet…');
  try {
    let id = sheetId;
    if (!id) {
      let files;
      try { files = await findSheets(); } catch (e) {
        if (e.status === 403) return set('error', 'Could not check your Drive for an existing Sheet, because the Google Drive API is off for this project. Turn it on and connect again. Or, if a Sheet already exists, paste its link; if this is the first device, create it.', { needsLink: true });
        throw e;
      }
      id = files.length ? files[0].id : await createSheet();
    }
    const raw = await pull(id);
    mute(() => { S.enterRealMode(id); S.applyPull(raw); S.useStarterCategories(); });
  } catch (e) { return explain(e); }
  await sync();
}

// For the very first device when Drive cannot be searched: make the Sheet anyway.
export async function connectNew() {
  set('syncing', 'Creating your Sheet…');
  let id;
  try { id = await createSheet(); } catch (e) { return explain(e); }
  await connect(id);
}

export function connectWithLink(link) {
  const m = /\/d\/([A-Za-z0-9_-]{20,})/.exec(link) || /^([A-Za-z0-9_-]{20,})$/.exec(link.trim());
  if (!m) return set('error', 'That does not look like a Google Sheets link.', { needsLink: true });
  if (signedIn()) return connect(m[1]);
  write('blip.link', m[1]);
  signIn('connect');
}

export function disconnect() {
  write(AUTH_KEY, null);
  mute(S.resetToSample);
  set('idle');
}

// Run what the sign-in trip was for, then keep the Sheet current: shortly
// after each local change, and whenever the app comes back to the foreground.
export function start(intent) {
  if (intent === 'connect') {
    const linked = read('blip.link');
    write('blip.link', null);
    connect(linked || '');
  } else if (S.mode() === 'real') sync();

  S.subscribe(() => {
    if (quiet || S.mode() !== 'real' || !S.pendingCount()) return;
    if (running) { again = true; return; }
    if (!signedIn()) { if (state.phase !== 'auth') set('auth', 'Sign in again to sync.'); return; }
    clearTimeout(timer);
    timer = setTimeout(sync, 1500);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.mode() === 'real' && signedIn()) sync();
  });
}
