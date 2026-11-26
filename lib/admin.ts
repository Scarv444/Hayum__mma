'use client';
/* Admin data layer. Everything here runs with the signed-in admin's own session (no service-role key).
   READS are limited to admins by Row Level Security; WRITES go only through the secure database functions
   (admin_set_payment, admin_set_fulfilment, admin_cancel_order, admin_reopen_payment). If a non-admin somehow
   reached these calls, the database would refuse them. */
import { createClient } from '@/lib/supabase/client';
import type { Address, FulfilmentStatus, PaymentStatus } from '@/lib/store';

export type Result<T> = { ok: true; value: T } | { err: string };
const clean = (m: string) => m.replace(/^HYM:[A-Z_]+:/, '');

export type AdminItem = { product_name: string; quantity: number; unit_price: number; size: string };
export type AdminOrder = {
  id: string; order_number: string; created_at: string; paid_at: string | null;
  customer_name: string; customer_email: string | null; customer_phone: string | null;
  shipping_address: Address; subtotal: number; delivery_fee: number; total: number;
  payment_status: PaymentStatus; fulfilment_status: FulfilmentStatus; payment_proof_sent_at: string | null;
  tracking_carrier?: string | null; tracking_number?: string | null;
  order_items: AdminItem[];
};
export type AdminDetails = {
  payment_reference: string | null; amount_received: number | null; payment_verified_by: string | null;
  payment_verified_at: string | null; admin_note: string | null;
} | null;
export type AdminEvent = {
  id: number; created_at: string; event_type: string; actor_id: string | null; actor_role: 'customer' | 'admin' | 'system';
  payment_from: string | null; payment_to: string | null; fulfilment_from: string | null; fulfilment_to: string | null; note: string | null;
};

const COLS =
  'id,order_number,created_at,paid_at,customer_name,customer_email,customer_phone,shipping_address,subtotal,delivery_fee,total,' +
  'payment_status,fulfilment_status,payment_proof_sent_at,order_items(product_name,quantity,unit_price,size)';

/* COLS plus tracking; if the database does not have the tracking columns yet (migration not run) we use COLS alone */
const COLS_TRACKING = COLS.replace('payment_proof_sent_at,', 'payment_proof_sent_at,tracking_carrier,tracking_number,');
export const ORDER_LIST_LIMIT = 500;

export async function fetchAdminOrders(): Promise<Result<AdminOrder[]>> {
  try {
    const sb = createClient();
    let { data, error } = await sb.from('orders').select(COLS_TRACKING).order('created_at', { ascending: false }).limit(ORDER_LIST_LIMIT);
    if (error) ({ data, error } = await sb.from('orders').select(COLS).order('created_at', { ascending: false }).limit(ORDER_LIST_LIMIT));
    if (error) return { err: 'Could not load orders. Are you signed in as an admin?' };
    return { ok: true, value: data as unknown as AdminOrder[] };
  } catch { return { err: 'Network problem.' }; }
}

export type EmailState = {
  status: 'pending' | 'sending' | 'sent' | 'failed'; attempts: number; last_error: string | null; sent_at: string | null; to_email: string | null;
} | null;

export async function fetchAdminOrder(orderNumber: string): Promise<Result<{
  order: AdminOrder | null; details: AdminDetails; events: AdminEvent[]; names: Record<string, string>; email: EmailState;
}>> {
  try {
    const sb = createClient();
    let o = await sb.from('orders').select(COLS_TRACKING).eq('order_number', orderNumber).maybeSingle();
    if (o.error) o = await sb.from('orders').select(COLS).eq('order_number', orderNumber).maybeSingle();
    if (o.error) return { err: 'Could not load this order.' };
    const order = o.data as unknown as AdminOrder | null;
    if (!order) return { ok: true, value: { order: null, details: null, events: [], names: {}, email: null } };
    const [d, e, m] = await Promise.all([
      sb.from('order_admin_details').select('payment_reference,amount_received,payment_verified_by,payment_verified_at,admin_note').eq('order_id', order.id).maybeSingle(),
      sb.from('order_events').select('id,created_at,event_type,actor_id,actor_role,payment_from,payment_to,fulfilment_from,fulfilment_to,note')
        .eq('order_id', order.id).order('created_at', { ascending: true }).order('id', { ascending: true }),
      /* email status: a problem here (e.g. the email migration is not run yet) just means "nothing to show", never a broken page */
      sb.from('order_emails').select('status,attempts,last_error,sent_at,to_email').eq('order_id', order.id).eq('kind', 'order_confirmed').maybeSingle(),
    ]);
    if (d.error || e.error) return { err: 'Could not load this order’s history.' };
    const events = e.data as unknown as AdminEvent[];
    const details = (d.data ?? null) as AdminDetails;
    /* who is behind each action: names from profiles (admins may read them) */
    const ids = [...new Set([...events.map((x) => x.actor_id), details?.payment_verified_by].filter((x): x is string => !!x))];
    const names: Record<string, string> = {};
    if (ids.length) {
      const p = await sb.from('profiles').select('id,name').in('id', ids);
      for (const r of (p.data ?? []) as { id: string; name: string | null }[]) if (r.name) names[r.id] = r.name;
    }
    return { ok: true, value: { order, details, events, names, email: m.error ? null : ((m.data ?? null) as EmailState) } };
  } catch { return { err: 'Network problem.' }; }
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<Result<true>> {
  try {
    const { error } = await createClient().rpc(fn, args);
    return error ? { err: clean(error.message) } : { ok: true, value: true };
  } catch { return { err: 'Network problem. Please check your connection and try again.' }; }
}

export const markPaid = (n: string, reference: string, amount: number, note: string, expected: PaymentStatus) =>
  rpc('admin_set_payment', { p_order_number: n, p_decision: 'paid', p_reference: reference, p_amount_received: amount, p_note: note || null, p_expected_payment: expected });
export const markFailed = (n: string, reason: string, expected: PaymentStatus) =>
  rpc('admin_set_payment', { p_order_number: n, p_decision: 'failed', p_note: reason, p_expected_payment: expected });
export const setFulfilment = (n: string, status: string, note: string, expected: FulfilmentStatus) =>
  rpc('admin_set_fulfilment', { p_order_number: n, p_status: status, p_note: note || null, p_expected_fulfilment: expected });
export const cancelOrder = (n: string, reason: string, expected: PaymentStatus) =>
  rpc('admin_cancel_order', { p_order_number: n, p_reason: reason, p_expected_payment: expected });
export const setTracking = (n: string, carrier: string, tracking: string) =>
  rpc('admin_set_tracking', { p_order_number: n, p_carrier: carrier, p_tracking: tracking });
export const reopenPayment = (n: string, note: string) =>
  rpc('admin_reopen_payment', { p_order_number: n, p_note: note || null });

/** Staff-facing wording (the customer-facing wording lives in lib/orders.ts). */
export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  awaiting_payment: 'Awaiting payment', proof_sent: 'Verifying payment', paid: 'Paid', failed: 'Payment failed', refunded: 'Refunded',
};
export const FULFILMENT_LABEL: Record<FulfilmentStatus, string> = {
  pending: 'Not started', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
};

export const stamp = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/* ---------- stock ---------- */
export type SizeStock = { label: string; stock: number | null };
export type StockRow = { id: string; name: string; type_label: string; stock: number | null; sizes: SizeStock[] };

export async function fetchStock(): Promise<Result<StockRow[]>> {
  try {
    const sb = createClient();
    const [p, s] = await Promise.all([
      sb.from('products').select('id,name,type_label,stock').eq('status', 'active').order('sort_order'),
      sb.from('product_sizes').select('product_id,label,stock').order('sort_order'),
    ]);
    if (p.error) return { err: 'Could not load products.' };
    /* sizes load separately: if that fails the page still works for product-level stock */
    const sizes: Record<string, SizeStock[]> = {};
    if (!s.error) for (const r of (s.data ?? []) as { product_id: string; label: string; stock: number | null }[]) (sizes[r.product_id] ??= []).push({ label: r.label, stock: r.stock });
    return { ok: true, value: (p.data as Omit<StockRow, 'sizes'>[]).map((r) => ({ ...r, sizes: sizes[r.id] ?? [] })) };
  } catch { return { err: 'Network problem.' }; }
}

/** Friendly pre-check of a typed quantity (the database re-checks everything). Returns the number, or an error message. */
function parseQty(raw: string): { qty: number } | { err: string } {
  const t = raw.trim();
  if (!t) return { err: 'Enter a stock quantity.' };
  if (!/^\d+$/.test(t)) return { err: 'Stock must be a whole number: no minus sign, decimals or letters.' };
  const qty = Number(t);
  if (qty > 100000) return { err: 'Stock cannot be more than 100000.' };
  return { qty };
}

/** Sets the EXACT quantity (not +/-). The database refuses non-admins, negatives, decimals and blanks; this check only gives a friendlier message first. */
export async function setStock(productId: string, raw: string): Promise<Result<number>> {
  const q = parseQty(raw);
  if ('err' in q) return q;
  const r = await rpc('admin_set_stock', { p_product_id: productId, p_quantity: q.qty });
  return 'err' in r ? r : { ok: true, value: q.qty };
}

/** Same, for one size of a product (S, M, L ...). */
export async function setSizeStock(productId: string, label: string, raw: string): Promise<Result<number>> {
  const q = parseQty(raw);
  if ('err' in q) return q;
  const r = await rpc('admin_set_size_stock', { p_product_id: productId, p_label: label, p_quantity: q.qty });
  return 'err' in r ? r : { ok: true, value: q.qty };
}

/* ---------- confirmation email ---------- */
export type EmailOutcome = { status: 'sent' | 'sending' | 'failed' | 'not_configured' | 'error'; error?: string };

/** Asks the server to send the "Order Confirmed" email for a Paid order. The server (not the browser) holds the email key,
    and the database makes sure it is only ever sent once. Never throws: the caller just shows the outcome. */
export async function sendConfirmationEmail(orderNumber: string): Promise<EmailOutcome> {
  try {
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/confirmation-email`, { method: 'POST' });
    const body = (await res.json().catch(() => ({}))) as { status?: string; error?: string };
    if (body.status === 'sent' || body.status === 'sending' || body.status === 'failed' || body.status === 'not_configured') return { status: body.status, error: body.error };
    return { status: 'error', error: body.error || 'Could not send the email.' };
  } catch { return { status: 'error', error: 'Network problem.' }; }
}

/** Plain-English toast for an email outcome. The order itself is already confirmed in every case. */
export function emailOutcomeText(o: EmailOutcome): string {
  switch (o.status) {
    case 'sent': return 'Confirmation email sent to the customer.';
    case 'sending': return 'The confirmation email is already being sent.';
    case 'not_configured': return 'Order confirmed. Email is not set up yet, so nothing was sent. You can send it later from this page.';
    default: return 'Order confirmed, but the email did not send' + (o.error ? ': ' + o.error : '.') + ' You can retry from this page.';
  }
}

/* ---------- reviews (moderation) ---------- */
export type AdminReview = {
  id: string; rating: number; body: string; display_name: string; status: 'pending' | 'approved' | 'rejected'; created_at: string; product_id: string;
  products: { name: string } | null; review_media: { kind: 'image' | 'video'; path: string }[];
};

/** Every review, newest first (Row Level Security lets only admins see the pending and rejected ones). */
export async function fetchAdminReviews(): Promise<Result<AdminReview[]>> {
  try {
    const { data, error } = await createClient().from('reviews')
      .select('id,rating,body,display_name,status,created_at,product_id,products(name),review_media(kind,path)')
      .order('created_at', { ascending: false }).limit(300);
    if (error) return { err: 'Could not load reviews. Has the reviews migration been run?' };
    return { ok: true, value: data as unknown as AdminReview[] };
  } catch { return { err: 'Network problem.' }; }
}

export const moderateReview = (id: string, decision: 'approved' | 'rejected' | 'pending') =>
  rpc('admin_moderate_review', { p_review_id: id, p_decision: decision });
