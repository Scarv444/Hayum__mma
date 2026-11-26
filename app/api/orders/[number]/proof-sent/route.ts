import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { notifyAdmin } from '@/lib/email';

/* POST /api/orders/<order number>/proof-sent
   The customer tapped "I have paid, send screenshot". This records "payment sent" (never "paid") through the same database
   function as before, then tells the shop owner there is a payment to check. Runs with the customer's own session. */

export const dynamic = 'force-dynamic';

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const ORDER_NO = /^HYM-[A-Z0-9]{4,20}$/;

export async function POST(request: NextRequest, { params }: { params: Promise<{ number: string }> }) {
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return json({ error: 'Forbidden.' }, 403);

  const { number } = await params;
  if (!ORDER_NO.test(number)) return json({ error: 'Invalid order number.' }, 400);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: 'Please log in.' }, 401);

  /* the customer's own order (Row Level Security): what state is it in right now? */
  const { data: before } = await supabase.from('orders')
    .select('order_number,total,customer_name,customer_phone,payment_status,order_items(quantity)').eq('order_number', number).maybeSingle();

  const { error } = await supabase.rpc('mark_payment_proof_sent', { p_order_number: number });
  if (error) {
    const m = /^HYM:[A-Z_]+:([\s\S]*)$/.exec(error.message);
    return json({ error: m ? m[1] : 'Could not note this on your order.' }, m ? 400 : 500);
  }

  /* only the first tap sends an alert (tapping again, or opening the page again, does not) */
  if (before && before.payment_status === 'awaiting_payment') {
    const items = (before.order_items ?? []) as { quantity: number }[];
    await notifyAdmin({
      kind: 'payment_sent', order_number: before.order_number, customer_name: before.customer_name, phone: before.customer_phone ?? '',
      total: before.total, item_count: items.reduce((n, i) => n + i.quantity, 0),
    }, `${(process.env.SITE_URL || request.nextUrl.origin).replace(/\/+$/, '')}/admin/${before.order_number}`);
  }
  return json({ ok: true });
}
