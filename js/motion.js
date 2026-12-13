// Motion helpers: numbers that count to their value, a toast, a "just saved"
// marker for list rows. All of it stands still when the device asks for
// reduced motion.

import { html, useState, useEffect, useRef } from '../vendor/htm-preact.js';

export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Eases from the value last shown to `target`.
export function useCountUp(target, ms = 700) {
  const still = reduced();
  const [shown, setShown] = useState(still ? target : 0);
  const from = useRef(still ? target : 0);
  useEffect(() => {
    if (reduced()) { from.current = target; setShown(target); return undefined; }
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / ms);
      const v = a + (target - a) * (1 - Math.pow(1 - p, 3));
      from.current = v; setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

export function Num({ value, fmt, cls }) {
  const v = useCountUp(value);
  return html`<span class=${cls || ''}>${fmt(v)}</span>`;
}

// ---- toast ----------------------------------------------------------------
let toasts = [];
const watchers = new Set();
const emit = () => watchers.forEach((f) => f());

export function toast(text, more = '') {
  const id = Date.now() + Math.random();
  toasts = [...toasts.slice(-1), { id, text, more }];
  emit();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emit(); }, more ? 3800 : 2600);
}

export function Toasts() {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); watchers.add(f); return () => watchers.delete(f); }, []);
  return html`<div class="toasts" role="status" aria-live="polite">${toasts.map((t) => html`<div key=${t.id} class=${'toast' + (t.more ? ' two' : '')}><i class="blip"></i><span>${t.text}${t.more && html`<small>${t.more}</small>`}</span></div>`)}</div>`;
}

// ---- the row that was just saved glows once --------------------------------
let fresh = { id: '', at: 0 };
export const markFresh = (id) => { fresh = { id, at: Date.now() }; };
export const isFresh = (id) => fresh.id === id && Date.now() - fresh.at < 2500;

export const buzz = () => { try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* not supported */ } };
