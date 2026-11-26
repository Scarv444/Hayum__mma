import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { buildConfirmationEmail, sendViaResend, type ConfirmationData } from '@/lib/email';

/* POST /api/admin/orders/<order number>/confirmation-email
   Sends the "Order Confirmed" email for a PAID order. Used right after an admin marks payment Paid, and by the admin's
   "Send / Resend email" button.

   How it stays safe:
   * Runs with the admin's own session. No service-role key anywhere. The database functions below re-check that the
     caller is an admin and that the order is Paid, whatever this route does.
   * admin_claim_confirmation_email() hands the email out to ONE request at a time; a double click gets "already sent /
     being sent" and sends nothing.
   * The payment is already saved before this runs. A failure here is recorded on the email's row (so it can be retried)
     and can never undo the confirmed order.
   * RESEND_API_KEY and EMAIL_FROM exist only in the server's environment. They are never sent to the browser or logged. */

export const dynamic = 'force-dynamic';

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const ORDER_NO = /^HYM-[A-Z0-9]{4,20}$/;

export async function POST(request: NextRequest, { params }: { params: Promise<{ number: string }> }) {
  /* cookie-authenticated POST: only accept requests that come from this site */
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return json({ error: 'Forbidden.' }, 403);

  const { number } = await params;
  if (!ORDER_NO.test(number)) return json({ error: 'Invalid order number.' }, 400);

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const role = (claims?.claims as { app_metadata?: { role?: string } } | undefined)?.app_metadata?.role;
  if (role !== 'admin') return json({ error: 'Not found.' }, 404);

  /* not set up yet: say so BEFORE touching the database, so no attempt is counted and the email can simply be sent later */
  const apiKey = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return json({ status: 'not_configured', error: 'Email is not set up on the server yet (RESEND_API_KEY / EMAIL_FROM).' });

  const claim = await supabase.rpc('admin_claim_confirmation_email', { p_order_number: number });
  if (claim.error) {
    const m = /^HYM:([A-Z_]+):([\s\S]*)$/.exec(claim.error.message);
    if (m) return json({ error: m[2] }, m[1] === 'FORBIDDEN' || m[1] === 'AUTH' ? 403 : m[1] === 'NOT_FOUND' ? 404 : 409);
    console.error('[confirmation-email] claim failed:', claim.error.code, claim.error.message);
    return json({ error: 'Could not start the email. Please try again.' }, 500);
  }
  const c = claim.data as ({ claimed: false; status: string; error?: string } | ({ claimed: true } & ConfirmationData)) | null;
  if (!c) return json({ error: 'Could not start the email. Please try again.' }, 500);
  if (!c.claimed) return json({ status: c.status, ...(c.error ? { error: c.error } : {}) });          // 'sent' / 'sending' / 'failed' (no address)

  const origin2 = (process.env.SITE_URL || request.nextUrl.origin).replace(/\/+$/, '');
  const mail = buildConfirmationEmail(c, `${origin2}/account#orders`);
  const sent = await sendViaResend({ apiKey, from, to: c.to, ...mail, idempotencyKey: `order-confirmed/${c.order_number}` });

  const fin = await supabase.rpc('admin_finish_confirmation_email', {
    p_order_number: number, p_ok: sent.ok, p_provider_id: sent.ok ? sent.id : null, p_error: sent.ok ? null : sent.error,
  });
  if (fin.error) console.error('[confirmation-email] could not record the result:', fin.error.code, fin.error.message);

  return sent.ok ? json({ status: 'sent' }) : json({ status: 'failed', error: sent.error });
}
