'use client';
/* HAYUM store: catalogue + likes, cart, accounts. Orders are created and read through lib/orders.ts (Supabase). */
import { useSyncExternalStore } from 'react';
import { createClient } from '@/lib/supabase/client';
import { track } from '@/lib/track';

/* ---------- catalogue (lives in lib/catalogue.ts; loaded from Supabase by the layout) ---------- */
export { byId, fmt, pct, getItems, getGroups, onlySize, isOut, itemStatus, maxQty, stockStatus, STOCK_LABEL, type StockStatus, type Item, type Size } from './catalogue';
import { byId, fmt, DELIVERY, getCatalogue, maxQty } from './catalogue';

import { INSTAGRAM as SITE_INSTAGRAM, CONTACT_NUMBER } from './site';
export const INSTAGRAM = SITE_INSTAGRAM;
export { DELIVERY } from './catalogue';
export const UPI_ID = 'lyshrmbadal@oksbi';
const UPI_NAME = 'HAYUM';
export const WHATSAPP = CONTACT_NUMBER;       // WhatsApp / contact number: edit it in lib/site.ts

/* ---------- safe storage + subscriptions ---------- */
type Kind = 'local' | 'session';
const mem: Record<string, string> = {};
const area = (k: Kind) => { try { return k === 'local' ? window.localStorage : window.sessionStorage; } catch { return null; } };
function readRaw(k: Kind, key: string): string | null {
  try { const v = area(k)?.getItem(key); if (v !== undefined) return v; } catch { /* fall through */ }
  return key in mem ? mem[key] : null;
}
function writeRaw(k: Kind, key: string, v: string | null) {
  try { const a = area(k); if (a) { v === null ? a.removeItem(key) : a.setItem(key, v); } else throw 0; }
  catch { if (v === null) delete mem[key]; else mem[key] = v; }
  emit();
}
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => { listeners.delete(cb); window.removeEventListener('storage', cb); };
}
const parse = <T,>(raw: string | null, d: T): T => { try { return raw == null ? d : (JSON.parse(raw) as T); } catch { return d; } };

/** Subscribe to one storage key; returns undefined on the server / first paint. */
function useRaw(k: Kind, key: string) {
  return useSyncExternalStore(subscribe, () => readRaw(k, key) ?? '', () => null as unknown as string);
}
const get = <T,>(key: string, d: T, k: Kind = 'local') => parse(readRaw(k, key), d);
const set = (key: string, v: unknown, k: Kind = 'local') => writeRaw(k, key, JSON.stringify(v));

/* ---------- types ---------- */
export type CartLine = { id: string; qty: number; size?: string };
export type User = { id: string; email: string; name: string; created: string; provider: string; admin?: boolean };
export type Address = { name: string; house: string; city?: string; address: string; pin: string; landmark: string; notes: string };   // city: orders placed before it existed have none
export type PaymentStatus = 'awaiting_payment' | 'proof_sent' | 'paid' | 'failed' | 'refunded';
export type FulfilmentStatus = 'pending' | 'confirmed' | 'packed' | 'shipped' | 'out_for_delivery' | 'delivered' | 'cancelled';
/** An order as saved in Supabase. `id` is the server-generated order number (HYM-XXXXXXXXXX); items carry name/price snapshots. */
export type Order = {
  id: string; date: string; items: { id: string | null; name: string; qty: number; price: number; size: string }[];
  subtotal: number; delivery: number; total: number; mrp: number; address: Address; phone: string | null;
  payment: PaymentStatus; fulfilment: FulfilmentStatus;
  trackingCarrier?: string | null; trackingNumber?: string | null;     // set by the admin once the order ships
};

/* ---------- where cart & likes live ----------
   Signed out -> this browser's localStorage (guest data).
   Signed in  -> the user's own rows in Supabase (`carts`, `wishlist_items`, protected by RLS), held in memory
                 here and written through. Guest items are merged into the account at login and the local copy
                 is wiped (also on logout), so one account can never see another's items on a shared browser. */
let authUser: User | null | undefined;      // undefined = auth not resolved yet
let userCart: CartLine[] | null = null;     // null while a signed-in user's data is still loading
let userLikes: string[] | null = null;
let dataLoaded = false;
let loadToken = 0;
let loadPromise: Promise<void> | null = null;
const CART_KEY = 'hayum.cart', LIKES_KEY = 'hayum.likes';
const guestCart = () => parse<CartLine[]>(readRaw('local', CART_KEY), []);
const guestLikes = () => parse<string[]>(readRaw('local', LIKES_KEY), []);

/* ---------- plain readers (use in event handlers) ---------- */
export const readLikes = () => (authUser ? userLikes ?? [] : guestLikes()).filter((id) => byId(id));
export const readCart = () => (authUser ? userCart ?? [] : guestCart()).filter((i) => byId(i.id) && i.qty > 0);
export const readUser = () => authUser ?? null;

/* ---------- hooks (reactive; empty on the server / first paint) ---------- */
const EMPTY_CART: CartLine[] = [], EMPTY_LIKES: string[] = [];
let cartCache: { src: unknown; cat: unknown; val: CartLine[] } = { src: undefined, cat: undefined, val: EMPTY_CART };
function cartSnapshot(): CartLine[] {
  const src: unknown = authUser ? userCart : readRaw('local', CART_KEY);
  const cat = getCatalogue();
  if (cartCache.src !== src || cartCache.cat !== cat) {
    const list = Array.isArray(src) ? (src as CartLine[]) : parse<CartLine[]>(src as string | null, []);
    cartCache = { src, cat, val: list.filter((i) => byId(i.id) && i.qty > 0) };
  }
  return cartCache.val;
}
let likesCache: { src: unknown; cat: unknown; val: string[] } = { src: undefined, cat: undefined, val: EMPTY_LIKES };
function likesSnapshot(): string[] {
  const src: unknown = authUser ? userLikes : readRaw('local', LIKES_KEY);
  const cat = getCatalogue();
  if (likesCache.src !== src || likesCache.cat !== cat) {
    const list = Array.isArray(src) ? (src as string[]) : parse<string[]>(src as string | null, []);
    likesCache = { src, cat, val: list.filter((id) => byId(id)) };
  }
  return likesCache.val;
}
export function useLikes() { return useSyncExternalStore(subscribe, likesSnapshot, () => EMPTY_LIKES); }
export function useCart() { return useSyncExternalStore(subscribe, cartSnapshot, () => EMPTY_CART); }

/* Signed-in user comes from Supabase Auth (see components/AuthProvider.tsx). undefined = not loaded yet. */
export function setAuthUser(u: User | null) {
  const prev = authUser;
  authUser = u;
  if ((u?.id ?? null) !== (prev?.id ?? null)) {            // a different person (or signed in / out)
    userCart = null; userLikes = null; dataLoaded = false; loadToken++; loadPromise = null;
    if (prev && !u) { writeRaw('local', CART_KEY, null); writeRaw('local', LIKES_KEY, null); }   // signed out: leave nothing behind
    if (u) loadPromise = loadUserData(u);
  }
  emit();
}
/** `ready` is false until auth is resolved AND (for a signed-in user) their cart/likes have loaded. */
export function useUser() {
  const v = useSyncExternalStore(subscribe, () => authUser, () => undefined);
  const loaded = useSyncExternalStore(subscribe, () => dataLoaded, () => false);
  return { ready: v !== undefined && (v === null || loaded), user: v ?? null };
}

/** Loads the account's cart + likes, merges any guest items into it, then wipes the local guest copy. */
async function loadUserData(u: User): Promise<void> {
  const mine = loadToken;
  const gCart = guestCart().filter((i) => byId(i.id) && i.qty > 0);
  const gLikes = guestLikes().filter((id) => byId(id));
  const cart = new Map<string, CartLine>(), likes = new Set<string>();      // key = product + size
  const key = (id: string, size?: string) => id + '|' + (size ?? '');
  try {
    const sb = createClient();
    const [c, l] = await Promise.all([
      sb.from('carts').select('product_id,quantity,size').eq('user_id', u.id).order('created_at'),
      sb.from('wishlist_items').select('product_id').eq('user_id', u.id).order('created_at'),
    ]);
    if (c.error) throw c.error;
    if (l.error) throw l.error;
    for (const r of c.data ?? []) cart.set(key(r.product_id, r.size), { id: r.product_id, qty: r.quantity, size: r.size ?? '' });
    for (const r of l.data ?? []) likes.add(r.product_id);

    const cartRows = gCart.map((g) => {
      const size = g.size ?? '', q = Math.min(10, (cart.get(key(g.id, size))?.qty ?? 0) + g.qty);
      cart.set(key(g.id, size), { id: g.id, qty: q, size });
      return { user_id: u.id, product_id: g.id, size, quantity: q };
    });
    const likeRows = gLikes.filter((id) => !likes.has(id)).map((id) => { likes.add(id); return { user_id: u.id, product_id: id }; });
    if (cartRows.length) { const { error } = await sb.from('carts').upsert(cartRows, { onConflict: 'user_id,product_id,size' }); if (error) throw error; }
    if (likeRows.length) { const { error } = await sb.from('wishlist_items').upsert(likeRows, { onConflict: 'user_id,product_id', ignoreDuplicates: true }); if (error) throw error; }
    writeRaw('local', CART_KEY, null); writeRaw('local', LIKES_KEY, null);   // merged: the guest copy is no longer needed
  } catch (e) {
    console.warn('[hayum] could not sync cart/likes:', e);
    /* keep what the shopper had so they are not left with an empty cart; it is wiped on logout */
    if (!cart.size) gCart.forEach((g) => cart.set(key(g.id, g.size), { id: g.id, qty: g.qty, size: g.size ?? '' }));
    if (!likes.size) gLikes.forEach((id) => likes.add(id));
  }
  if (mine !== loadToken) return;                                // the user changed while we were loading
  userCart = [...cart.values()];
  userLikes = [...likes];
  dataLoaded = true;
  emit();
}

/* Writes for signed-in users go one at a time (so quick clicks cannot land out of order). Failures never break the UI. */
let chain: Promise<unknown> = Promise.resolve();
function persist(op: () => PromiseLike<{ error: { message: string } | null }>) {
  chain = chain.then(op).then(
    (r) => { if (r?.error) console.warn('[hayum] sync failed:', r.error.message); },
    (e) => console.warn('[hayum] sync failed:', e),
  );
}
/** Runs fn once a signed-in user's data has loaded (immediately if it already has, or for guests). */
const afterLoad = (fn: () => void) => { if (dataLoaded || !authUser) fn(); else void loadPromise?.then(fn); };

export function useSessionFlag(key: string) {
  const raw = useSyncExternalStore(subscribe, () => readRaw('session', key) ?? '', () => null as unknown as string);
  return raw === null ? null : raw === 'true';
}
export const setSessionFlag = (key: string, v: boolean) => set(key, v, 'session');

/* ---------- analytics (fires only from real user actions below, never from renders; track() itself needs consent) ---------- */
const productProps = (id: string): Record<string, string | number | null> => {
  const p = byId(id);
  return { name: p?.name ?? null, price: p?.price ?? null, category: p?.group ?? null };
};
const trackLike = (id: string, on: boolean) => track(on ? 'wishlist_add' : 'wishlist_remove', { productId: id, props: productProps(id) });
/** A cart line went from `before` to `after` units: report the difference as add_to_cart / remove_from_cart. */
function trackQty(id: string, size: string, before: number, after: number) {
  if (after === before) return;                      // e.g. already at the max of 10: nothing really changed
  const props = { ...productProps(id), size: size || null, quantity: Math.abs(after - before), cart_qty: after, line_removed: after === 0 };
  track(after > before ? 'add_to_cart' : 'remove_from_cart', { productId: id, props });
}

/* ---------- likes ---------- */
export function toggleLike(id: string) {
  const u = authUser;
  if (!u) {
    let l = readLikes(); const on = !l.includes(id);
    l = on ? [...l, id] : l.filter((x) => x !== id);
    set(LIKES_KEY, l); trackLike(id, on); return on;
  }
  const on = !(userLikes ?? []).includes(id);
  afterLoad(() => {
    const cur = userLikes ?? [];
    if (on === cur.includes(id)) return;
    userLikes = on ? [...cur, id] : cur.filter((x) => x !== id); emit(); trackLike(id, on);
    persist(() => on
      ? createClient().from('wishlist_items').upsert({ user_id: u.id, product_id: id }, { onConflict: 'user_id,product_id', ignoreDuplicates: true })
      : createClient().from('wishlist_items').delete().eq('user_id', u.id).eq('product_id', id));
  });
  return on;
}

/* ---------- cart ---------- */
export const cartCount = (c: CartLine[]) => c.reduce((n, i) => n + i.qty, 0);
/* A cart line is one product in one size (size '' = products without sizes, and carts saved before sizes existed). */
const lineSize = (l: CartLine) => l.size ?? '';
const isLine = (id: string, size: string) => (l: CartLine) => l.id === id && lineSize(l) === size;
/** Adds to the cart, never beyond the stock on hand. Returns false (and says why) when nothing could be added. */
export function addToCart(id: string, n = 1, size = ''): boolean {
  const u = authUser;
  const max = Math.min(10, maxQty(byId(id), size));
  const have = readCart().find(isLine(id, size))?.qty ?? 0;
  if (have >= max) { toast(max === 0 ? 'Sorry, this item is out of stock.' : `Only ${max} available — you already have ${have} in your cart.`); return false; }
  if (!u) {
    const c = readCart(), it = c.find(isLine(id, size)), before = it?.qty ?? 0;
    if (it) it.qty = Math.min(max, it.qty + n); else c.push({ id, qty: Math.min(max, n), size });
    set(CART_KEY, c); trackQty(id, size, before, c.find(isLine(id, size))!.qty); return true;
  }
  afterLoad(() => {
    const c = (userCart ?? []).map((l) => ({ ...l })), it = c.find(isLine(id, size)), before = it?.qty ?? 0;
    if (it) it.qty = Math.min(max, it.qty + n); else c.push({ id, qty: Math.min(max, n), size });
    const qty = c.find(isLine(id, size))!.qty;
    userCart = c; emit(); trackQty(id, size, before, qty);
    persist(() => createClient().from('carts').upsert({ user_id: u.id, product_id: id, size, quantity: qty }, { onConflict: 'user_id,product_id,size' }));
  });
  return true;
}
export function setQty(id: string, size: string, q: number) {
  const u = authUser, mine = isLine(id, size);
  const max = Math.min(10, maxQty(byId(id), size));
  /* going up is limited to the stock on hand; going down (or removing) is always allowed, even for a stale over-limit line */
  if (q > (readCart().find(mine)?.qty ?? 0) && q > max) { toast(max === 0 ? 'Sorry, this item is out of stock.' : `Only ${max} available.`); return; }
  q = Math.max(0, Math.min(10, q));
  if (!u) {
    let c = readCart();
    const before = c.find(mine)?.qty ?? 0;
    c = q ? c.map((i) => (mine(i) ? { ...i, qty: q } : i)) : c.filter((i) => !mine(i));
    set(CART_KEY, c); trackQty(id, size, before, c.find(mine)?.qty ?? 0); return;
  }
  afterLoad(() => {
    const cur = userCart ?? [];
    const line = cur.find(mine);
    if (!line) return;
    userCart = q ? cur.map((i) => (mine(i) ? { ...i, qty: q } : i)) : cur.filter((i) => !mine(i)); emit();
    trackQty(id, size, line.qty, q);
    persist(() => q
      ? createClient().from('carts').upsert({ user_id: u.id, product_id: id, size, quantity: q }, { onConflict: 'user_id,product_id,size' })
      : createClient().from('carts').delete().eq('user_id', u.id).eq('product_id', id).eq('size', size));
  });
}
export function clearCart() {
  const u = authUser;
  if (!u) { set(CART_KEY, []); return; }
  afterLoad(() => { userCart = []; emit(); persist(() => createClient().from('carts').delete().eq('user_id', u.id)); });
}
export function totals(c: CartLine[]) {
  let mrp = 0, total = 0;
  c.forEach((i) => { const p = byId(i.id)!; mrp += p.mrp * i.qty; total += p.price * i.qty; });
  return { mrp, total, save: mrp - total };
}

/* ---------- accounts (Supabase Auth; sign-in functions are in lib/auth.ts) ---------- */
export const logout = () => createClient().auth.signOut();

/* ---------- payment links (orders themselves live in Supabase: see lib/orders.ts) ---------- */
export function upiURL(o: Order) {
  const q = new URLSearchParams({ pa: UPI_ID, pn: UPI_NAME, am: o.total.toFixed(2), cu: 'INR', tn: 'HAYUM ' + o.id });
  return 'upi://pay?' + q.toString().replace(/\+/g, '%20');
}
/* pre-order enquiry for "arriving soon" products: opens WhatsApp with a ready-made message */
export function preOrderURL(name: string) {
  const L = ['*HAYUM Pre-order*', '', 'Hi! I would like to pre-order the *' + name + '*.', 'Please let me know the price, available sizes and when it will be delivered.'];
  return 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(L.join('\n'));
}
export function whatsappURL(o: Order, u: User) {
  const a = o.address, L: string[] = [];
  L.push('*New HAYUM Order* — ' + o.id, '', 'Payment: ' + fmt(o.total) + ' paid via UPI to ' + UPI_ID + ' (screenshot attached below)', '');
  L.push('*Customer*', 'Name: ' + a.name, 'Phone: ' + (o.phone ?? ''), 'Account email: ' + u.email, '');
  L.push('*Delivery Address*', 'House No.: ' + a.house, ...(a.city ? ['City: ' + a.city] : []), 'Address: ' + a.address, 'Nearby Landmark: ' + a.landmark, 'Area Code: ' + a.pin);
  if (a.notes) L.push('Additional Details: ' + a.notes);
  L.push('', '*Products*');
  o.items.forEach((i, n) => { L.push(n + 1 + '. ' + i.name + (i.size ? ' [' + i.size + ']' : '') + ' × ' + i.qty + ' — ' + fmt(i.price * i.qty)); });
  L.push('', 'Subtotal: ' + fmt(o.subtotal), 'Delivery Charge: ' + fmt(o.delivery), '*Total to Pay: ' + fmt(o.total) + '*');
  return 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(L.join('\n'));
}

/* ---------- toast (tiny event bus) ---------- */
export type ToastMsg = { msg: string; link?: { href: string; text: string } };
const toastListeners = new Set<(t: ToastMsg) => void>();
export const toast = (msg: string, link?: ToastMsg['link']) => toastListeners.forEach((l) => l({ msg, link }));
export function onToast(fn: (t: ToastMsg) => void) { toastListeners.add(fn); return () => { toastListeners.delete(fn); }; }
