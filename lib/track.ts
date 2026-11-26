'use client';
/* HAYUM analytics: consent, anonymous/session ids, attribution and the track() sender.

   Privacy rules enforced here (the database also enforces most of them):
   - NOTHING is stored or sent until the visitor has accepted (consent === 'granted').
   - Only the URL *path* is recorded, never the query string or hash (auth links carry tokens).
   - Auth callback / password-reset pages are never recorded.
   - No names, emails, passwords or payment data are ever passed in. Callers send only an
     event name, an optional product id and a few harmless properties.
   - track() never throws and never blocks the page: it is fire-and-forget. */
import { useSyncExternalStore } from 'react';
import { createClient } from '@/lib/supabase/client';

/* ---------- events (names must match ^[a-z][a-z0-9_]{1,49}$ in the database) ---------- */
export type EventName =
  | 'page_view' | 'product_view' | 'add_to_cart' | 'remove_from_cart' | 'view_cart'
  | 'wishlist_add' | 'wishlist_remove' | 'search' | 'login' | 'signup'
  | 'begin_checkout' | 'checkout_details_submitted' | 'payment_proof_clicked';

export type TrackOptions = {
  productId?: string;
  path?: string;                         // defaults to the current location.pathname
  props?: Record<string, string | number | boolean | null>;
};

/* ---------- safe storage (falls back to memory when storage is blocked) ---------- */
type Area = 'local' | 'session';
const mem: Record<string, string> = {};
const area = (a: Area) => { try { return a === 'local' ? window.localStorage : window.sessionStorage; } catch { return null; } };
function read(a: Area, key: string): string | null {
  try { const v = area(a)?.getItem(key); if (v !== undefined && v !== null) return v; } catch { /* fall through */ }
  return key in mem ? mem[key] : null;
}
function write(a: Area, key: string, v: string | null) {
  try { const s = area(a); if (!s) throw 0; if (v === null) s.removeItem(key); else s.setItem(key, v); }
  catch { if (v === null) delete mem[key]; else mem[key] = v; }
}

const CONSENT_KEY = 'hayum.consent';   // 'granted' | 'denied'
const AID_KEY = 'hayum.aid';           // anonymous visitor id (localStorage)
const SID_KEY = 'hayum.sid';           // session id (sessionStorage)
const ATTR_KEY = 'hayum.attr';         // referrer + utm for this session (sessionStorage)

/* ---------- consent ---------- */
export type ConsentState = 'granted' | 'denied' | 'unset';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function getConsent(): ConsentState {
  if (typeof window === 'undefined') return 'unset';
  const v = read('local', CONSENT_KEY);
  return v === 'granted' || v === 'denied' ? v : 'unset';
}

export function setConsent(v: 'granted' | 'denied') {
  write('local', CONSENT_KEY, v);
  if (v === 'denied') {                // declining (or withdrawing) wipes everything we stored
    write('local', AID_KEY, null);
    write('session', SID_KEY, null);
    write('session', ATTR_KEY, null);
  }
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('storage', cb);            // consent changed in another tab
  return () => { listeners.delete(cb); window.removeEventListener('storage', cb); };
}
/** Reactive consent state. 'unknown' on the server and first paint, so nothing flashes during hydration. */
export function useConsent(): ConsentState | 'unknown' {
  return useSyncExternalStore<ConsentState | 'unknown'>(subscribe, getConsent, () => 'unknown');
}

/* ---------- ids ---------- */
function newId(): string {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch { /* fall through */ }
  const b = new Uint8Array(16);
  try { crypto.getRandomValues(b); } catch { for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
function stableId(a: Area, key: string): string {
  const v = read(a, key);
  if (v && v.length >= 8 && v.length <= 64) return v;
  const id = newId();
  write(a, key, id);
  return id;
}

/* ---------- attribution (referrer + UTM), captured once per session, only after consent ---------- */
type Attribution = {
  referrer: string | null;
  utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  utm_term: string | null; utm_content: string | null;
};
const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
const clip = (v: string | null | undefined, max: number) => { const s = (v ?? '').trim().slice(0, max); return s || null; };

function attribution(): Attribution {
  let cached: Attribution | null = null;
  try { const raw = read('session', ATTR_KEY); cached = raw ? (JSON.parse(raw) as Attribution) : null; } catch { cached = null; }

  const q = new URLSearchParams(window.location.search);
  const hasUtm = UTM.some((k) => q.get(k));
  if (cached && !hasUtm) return cached;

  let referrer: string | null = cached?.referrer ?? null;
  if (!cached && document.referrer) {
    try {
      const r = new URL(document.referrer);
      if (r.origin !== window.location.origin) referrer = clip(r.origin + r.pathname, 500);   // external only; no query string
    } catch { /* ignore */ }
  }
  const a: Attribution = {
    referrer,
    utm_source: clip(q.get('utm_source'), 100), utm_medium: clip(q.get('utm_medium'), 100),
    utm_campaign: clip(q.get('utm_campaign'), 100), utm_term: clip(q.get('utm_term'), 100),
    utm_content: clip(q.get('utm_content'), 100),
  };
  write('session', ATTR_KEY, JSON.stringify(a));
  return a;
}

/* ---------- paths we never record ---------- */
const SKIP = ['/auth/callback', '/reset-password'];
function cleanPath(p: string): string | null {
  const path = p.split(/[?#]/)[0].slice(0, 300) || '/';
  return SKIP.some((s) => path === s || path.startsWith(s + '/')) ? null : path;
}

/* ---------- the sender ---------- */
export function track(event: EventName, opts: TrackOptions = {}): void {
  try {
    if (typeof window === 'undefined' || getConsent() !== 'granted') return;
    const page_path = cleanPath(opts.path ?? window.location.pathname);
    if (!page_path) return;

    let properties: Record<string, unknown> = opts.props ?? {};
    try { if (JSON.stringify(properties).length > 1500) properties = {}; } catch { properties = {}; }

    const row = {
      event_name: event,
      anonymous_id: stableId('local', AID_KEY),
      session_id: stableId('session', SID_KEY),
      page_path,
      product_id: clip(opts.productId, 100),
      ...attribution(),
      properties,
      /* user_id is deliberately omitted: the database fills it from the signed-in session
         (null for anonymous visitors), so it can never be spoofed from here. */
    };

    createClient().from('analytics_events').insert(row).then(
      ({ error }) => { if (error && process.env.NODE_ENV === 'development') console.debug('[track]', event, error.message); },
      () => { /* network failure: analytics must never affect the shop */ },
    );
  } catch { /* never break the page */ }
}
