'use client';
/* Orders live in Supabase. This file is the browser's only door to them:
     createOrder()    -> POST /api/orders (server route; prices are re-read from the database there)
     fetchOrders()    -> the signed-in customer's own orders (Row Level Security limits rows to their own)
     fetchOrder()     -> one of those, by order number
     markProofSent()  -> "I've sent my payment screenshot" (records proof_sent only; never "paid")
     retryPayment()   -> after "Payment failed": puts the customer's own order back to awaiting payment
     fetchSavedAddress() -> the customer's saved default delivery address (profiles.default_address; own row only) */
import { createClient } from '@/lib/supabase/client';
import type { Address, CartLine, FulfilmentStatus, Order, PaymentStatus } from '@/lib/store';
import { parseSavedAddress, type SavedAddress } from '@/lib/address';

const COLUMNS =
  'order_number,created_at,subtotal,delivery_fee,total,mrp_total,customer_phone,shipping_address,payment_status,fulfilment_status,' +
  'order_items(product_id,product_name,unit_price,unit_mrp,quantity,size,created_at)';
/* the same plus the shipment-tracking columns; if the database does not have them yet (migration not run) we fall back to COLUMNS */
const COLUMNS_TRACKING = COLUMNS.replace('fulfilment_status,', 'fulfilment_status,tracking_carrier,tracking_number,');

type Row = {
  order_number: string; created_at: string; subtotal: number; delivery_fee: number; total: number; mrp_total: number;
  customer_phone: string | null; shipping_address: Address; payment_status: PaymentStatus; fulfilment_status: FulfilmentStatus;
  tracking_carrier?: string | null; tracking_number?: string | null;
  order_items: { product_id: string | null; product_name: string; unit_price: number; unit_mrp: number; quantity: number; size: string; created_at: string }[] | null;
};

const toOrder = (r: Row): Order => ({
  id: r.order_number, date: r.created_at,
  items: [...(r.order_items ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((i) => ({ id: i.product_id, name: i.product_name, qty: i.quantity, price: i.unit_price, size: i.size ?? '' })),
  subtotal: r.subtotal, delivery: r.delivery_fee, total: r.total, mrp: r.mrp_total,
  address: r.shipping_address, phone: r.customer_phone, payment: r.payment_status, fulfilment: r.fulfilment_status,
  trackingCarrier: r.tracking_carrier ?? null, trackingNumber: r.tracking_number ?? null,
});

export type Result<T> = { ok: true; value: T } | { err: string };

export async function fetchOrders(): Promise<Result<Order[]>> {
  try {
    const sb = createClient();
    let { data, error } = await sb.from('orders').select(COLUMNS_TRACKING).order('created_at', { ascending: false });
    if (error) ({ data, error } = await sb.from('orders').select(COLUMNS).order('created_at', { ascending: false }));
    if (error) return { err: 'We could not load your orders right now.' };
    return { ok: true, value: (data as unknown as Row[]).map(toOrder) };
  } catch { return { err: 'We could not load your orders right now.' }; }
}

/** `null` value = no such order for this customer. */
export async function fetchOrder(orderNumber: string): Promise<Result<Order | null>> {
  try {
    const sb = createClient();
    let { data, error } = await sb.from('orders').select(COLUMNS_TRACKING).eq('order_number', orderNumber).maybeSingle();
    if (error) ({ data, error } = await sb.from('orders').select(COLUMNS).eq('order_number', orderNumber).maybeSingle());
    if (error) return { err: 'We could not load this order right now.' };
    return { ok: true, value: data ? toOrder(data as unknown as Row) : null };
  } catch { return { err: 'We could not load this order right now.' }; }
}

/** Sends product ids, quantities and sizes only. Names, prices, totals and the delivery fee are decided on the server. */
export async function createOrder(cart: CartLine[], address: Address, phone: string): Promise<Result<{ orderNumber: string }>> {
  try {
    const res = await fetch('/api/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: cart.map((i) => ({ id: i.id, qty: i.qty, size: i.size ?? '' })), address, phone }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && typeof body.order_number === 'string') return { ok: true, value: { orderNumber: body.order_number } };
    return { err: typeof body.error === 'string' ? body.error : 'We could not place your order. Please try again.' };
  } catch { return { err: 'Network problem. Please check your connection and try again.' }; }
}

/** Goes through the server so the shop owner can be alerted; the server uses the same database function and never marks anything paid. */
export async function markProofSent(orderNumber: string): Promise<Result<true>> {
  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/proof-sent`, { method: 'POST' });
    const body = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
    return res.ok && body.ok ? { ok: true, value: true } : { err: body.error || 'Could not note this on your order.' };
  } catch { return { err: 'Network problem.' }; }
}

/** The signed-in customer's saved default address, or null if none (or if it cannot be read: the form is then just empty).
    Row Level Security only ever returns the customer's own profile. The address is WRITTEN only by the server, after an order succeeds. */
export async function fetchSavedAddress(userId: string): Promise<SavedAddress | null> {
  try {
    const { data, error } = await createClient().from('profiles').select('default_address').eq('id', userId).maybeSingle();
    if (error || !data) return null;
    return parseSavedAddress((data as { default_address: unknown }).default_address);
  } catch { return null; }
}

/** A customer cancels their own order while it is still unpaid (the database refuses anything else). */
export async function cancelMyOrder(orderNumber: string): Promise<Result<true>> {
  try {
    const { error } = await createClient().rpc('cancel_my_order', { p_order_number: orderNumber });
    return error ? { err: error.message.replace(/^HYM:[A-Z_]+:/, '') } : { ok: true, value: true };
  } catch { return { err: 'Network problem. Please check your connection and try again.' }; }
}

/** After a failed payment the customer can reopen their own order for payment (the database enforces who/when/how often). */
export async function retryPayment(orderNumber: string): Promise<Result<true>> {
  try {
    const { error } = await createClient().rpc('retry_payment', { p_order_number: orderNumber });
    return error ? { err: error.message.replace(/^HYM:[A-Z_]+:/, '') } : { ok: true, value: true };
  } catch { return { err: 'Network problem. Please check your connection and try again.' }; }
}

/** Honest, plain-language status. Only states the database really holds; nothing is guessed from elapsed time. */
export function orderStatus(o: Pick<Order, 'payment' | 'fulfilment'>): { label: string; done: boolean } {
  if (o.fulfilment === 'cancelled') return { label: 'Cancelled', done: false };
  if (o.payment === 'refunded') return { label: 'Refunded', done: false };
  if (o.payment === 'failed') return { label: 'Payment failed', done: false };
  if (o.payment === 'awaiting_payment') return { label: 'Awaiting payment', done: false };
  if (o.payment === 'proof_sent') return { label: 'Verifying payment', done: false };
  /* payment is paid: "Order Confirmed" until it is packed (the internal status is still just "paid") */
  const label: Record<FulfilmentStatus, string> = {
    pending: 'Order Confirmed', confirmed: 'Order Confirmed', packed: 'Packed', shipped: 'Shipped',
    out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
  };
  return { label: label[o.fulfilment], done: o.fulfilment === 'delivered' };
}
