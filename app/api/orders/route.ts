import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { notifyAdmin } from '@/lib/email';

/* POST /api/orders: place an order for the signed-in customer.
   The browser sends ONLY product ids, quantities and sizes (plus the delivery details). Names, prices, availability,
   the delivery fee and totals are all decided inside the database function public.create_order(), which writes the
   order and its items in a single transaction. This route runs with the customer's own session (no service-role key),
   so Row Level Security and auth.uid() apply exactly as they would for the customer. */

export const dynamic = 'force-dynamic';

const MAX_BODY = 20_000;                       // bytes; a 20-line cart is well under 3 KB
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const STATUS: Record<string, number> = { AUTH: 401, RATE: 429, STOCK: 409, PRODUCT: 409 };   // everything else from the database = 400
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: NextRequest) {
  /* cookie-authenticated POST: only accept requests that come from this site */
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return fail('Forbidden.', 403);

  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail('Request too large.', 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail('Invalid request.', 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Invalid request.', 400);
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.items) || !b.items.length) return fail('Your cart is empty.', 400);
  if (b.items.length > 20) return fail('Too many items in one order.', 400);
  if (!b.address || typeof b.address !== 'object' || Array.isArray(b.address)) return fail('Please enter your delivery details.', 400);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();      // verified with Supabase Auth, not just read from the cookie
  if (!user) return fail('Please log in to place an order.', 401);

  /* Only these fields are forwarded. Anything else the browser sent (price, total, name, ...) is dropped here and ignored by the database. */
  const items = (b.items as unknown[]).map((i) => {
    const o = (i && typeof i === 'object' ? i : {}) as Record<string, unknown>;
    return { id: o.id, qty: o.qty, size: typeof o.size === 'string' ? o.size : '' };
  });
  const a = b.address as Record<string, unknown>;
  const address = { name: text(a.name, 200), house: text(a.house, 200), city: text(a.city, 200), address: text(a.address, 600), pin: text(a.pin, 20), landmark: text(a.landmark, 200), notes: text(a.notes, 1000) };

  const { data, error } = await supabase.rpc('create_order', { p_items: items, p_address: address, p_phone: text(b.phone, 40) });

  if (error) {
    const m = /^HYM:([A-Z_]+):([\s\S]*)$/.exec(error.message);
    if (m) return fail(m[2], STATUS[m[1]] ?? 400);
    console.error('[orders] create_order failed:', error.code, error.message);   // e.g. migration not run yet; details stay on the server
    return fail('We could not place your order. Please try again in a moment.', 500);
  }
  const r = data as { order_number: string; subtotal: number; delivery_fee: number; total: number; created_at: string } | null;
  if (!r?.order_number) return fail('We could not place your order. Please try again in a moment.', 500);

  /* Remember this address as the customer's default. We only get here once the order is saved, so a failed order never
     changes it, and a problem saving it (e.g. the migration is not run yet) can never undo or fail the order. */
  try {
    const kept = await supabase.rpc('save_default_address', { p_address: address, p_phone: text(b.phone, 40) });
    if (kept.error) console.error('[orders] save_default_address failed:', kept.error.code, kept.error.message);
  } catch (e) { console.error('[orders] save_default_address threw:', e instanceof Error ? e.message : e); }

  /* tell the shop owner (if ADMIN_NOTIFY_EMAIL is set up); never delays or fails the order */
  await notifyAdmin({ kind: 'new_order', order_number: r.order_number, customer_name: address.name, phone: text(b.phone, 40), total: r.total, item_count: items.reduce((n, i) => n + (Number(i.qty) || 0), 0) },
    `${(process.env.SITE_URL || request.nextUrl.origin).replace(/\/+$/, '')}/admin/${r.order_number}`);

  return NextResponse.json(r, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
