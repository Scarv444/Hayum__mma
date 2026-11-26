/* Order-confirmation email. SERVER-ONLY: imported by the API route, never by browser code (it reads the Resend key).
   buildConfirmationEmail() is a pure function (no network, no secrets), so it is easy to test. */

export type ConfirmationData = {
  to: string; order_number: string; customer_name: string;
  items: { name: string; qty: number; size: string; unit_price: number }[];
  subtotal: number; delivery_fee: number; total: number;
  address: { name?: string; house?: string; city?: string; address?: string; pin?: string; landmark?: string };
};

/** Everything that came from a customer or the database is escaped before it goes into HTML. */
export const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const rupees = (n: number) => '₹ ' + Number(n || 0).toLocaleString('en-IN');

/** Only http(s) links are ever put in the email. */
const safeLink = (u: string) => (/^https?:\/\/[^\s"'<>]+$/.test(u) ? u : '');

export function buildConfirmationEmail(d: ConfirmationData, orderLink: string): { subject: string; html: string; text: string } {
  const a = d.address ?? {};
  const first = (d.customer_name || '').trim().split(/\s+/)[0] || 'there';
  const link = safeLink(orderLink);
  const addrLines = [
    a.name, [a.house, a.address].filter(Boolean).join(', '), a.city, [a.pin && 'PIN ' + a.pin, a.landmark && 'Near ' + a.landmark].filter(Boolean).join(' · '),
  ].filter((x): x is string => !!x && x.trim() !== '');

  const subject = `Order Confirmed — HAYUM ${d.order_number}`;

  const rows = d.items.map((i) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid #e8e2d2;font-size:14px;color:#1a1608">${esc(i.name)}` +
    `<div style="font-size:12px;color:#7a705a;margin-top:2px">Qty ${esc(i.qty)}${i.size ? ' · ' + esc(i.size) : ''}</div></td>` +
    `<td style="padding:10px 0;border-bottom:1px solid #e8e2d2;font-size:14px;color:#1a1608;text-align:right;white-space:nowrap">${esc(rupees(i.unit_price * i.qty))}</td></tr>`).join('');

  const totalRow = (label: string, v: number, bold = false) =>
    `<tr><td style="padding:4px 0;font-size:14px;color:${bold ? '#1a1608' : '#7a705a'};${bold ? 'font-weight:700;' : ''}">${label}</td>` +
    `<td style="padding:4px 0;font-size:14px;text-align:right;color:#1a1608;${bold ? 'font-weight:700;' : ''}">${esc(rupees(v))}</td></tr>`;

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f4f0e4;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f0e4"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e8e2d2">
<tr><td style="background:#0a0803;padding:22px 28px;text-align:center;color:#d9a92b;font-size:20px;letter-spacing:6px;font-weight:700">HAYUM</td></tr>
<tr><td style="padding:30px 28px 8px">
  <div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#8a6a12;font-weight:700">Order Confirmed</div>
  <h1 style="margin:8px 0 12px;font-size:22px;color:#1a1608">Thank you, ${esc(first)}!</h1>
  <p style="margin:0;font-size:14px;line-height:1.6;color:#3d3624">We have received and checked your payment, so your order is confirmed. We will let you know as it moves along.</p>
  <p style="margin:16px 0 0;font-size:14px;color:#1a1608">Order number: <b>${esc(d.order_number)}</b></p>
</td></tr>
<tr><td style="padding:16px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
<tr><td style="padding:12px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  ${totalRow('Subtotal', d.subtotal)}${totalRow('Delivery', d.delivery_fee)}${totalRow('Total paid', d.total, true)}
</table></td></tr>
<tr><td style="padding:22px 28px 0">
  <div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#8a6a12;font-weight:700;margin-bottom:6px">Delivering to</div>
  <div style="font-size:14px;line-height:1.7;color:#1a1608">${addrLines.map(esc).join('<br>')}</div>
</td></tr>
${link ? `<tr><td style="padding:26px 28px 0" align="center"><a href="${esc(link)}" style="display:inline-block;background:#d9a92b;color:#0a0803;text-decoration:none;font-weight:700;font-size:13px;letter-spacing:2px;text-transform:uppercase;padding:14px 30px">View your order</a></td></tr>` : ''}
<tr><td style="padding:28px;font-size:12px;color:#7a705a;line-height:1.6;text-align:center">Questions? Just reply on WhatsApp and quote your order number.</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    'ORDER CONFIRMED — HAYUM', '',
    `Thank you, ${first}! We have received and checked your payment, so your order is confirmed.`, '',
    `Order number: ${d.order_number}`, '',
    ...d.items.map((i) => `- ${i.name}${i.size ? ' (' + i.size + ')' : ''} x ${i.qty}: ${rupees(i.unit_price * i.qty)}`), '',
    `Subtotal: ${rupees(d.subtotal)}`, `Delivery: ${rupees(d.delivery_fee)}`, `Total paid: ${rupees(d.total)}`, '',
    'Delivering to:', ...addrLines, '',
    ...(link ? [`View your order: ${link}`, ''] : []),
    'Questions? Reply on WhatsApp and quote your order number.',
  ].join('\n');

  return { subject, html, text };
}

export type SendResult = { ok: true; id: string } | { ok: false; error: string };

/** Sends through Resend's HTTP API (no extra package). The key is passed in by the server route and never logged or returned.
    The Idempotency-Key makes Resend itself ignore a repeat of the same email within its window: a second safety net behind our database lock. */
export async function sendViaResend(args: { apiKey: string; from: string; to: string; subject: string; html: string; text: string; idempotencyKey: string }): Promise<SendResult> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12_000);
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: ctl.signal,
      headers: { Authorization: `Bearer ${args.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': args.idempotencyKey },
      body: JSON.stringify({ from: args.from, to: [args.to], subject: args.subject, html: args.html, text: args.text }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (res.ok && typeof body.id === 'string') return { ok: true, id: body.id };
    return { ok: false, error: `Email provider error ${res.status}${body.message ? ': ' + String(body.message).slice(0, 200) : ''}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.name === 'AbortError' ? 'Email provider timed out.' : 'Could not reach the email provider.' };
  } finally { clearTimeout(timer); }
}

/* ---------- alerts to the shop owner (not the customer) ---------- */
export type AdminAlert = { kind: 'new_order' | 'payment_sent'; order_number: string; customer_name: string; phone: string; total: number; item_count: number };

export function buildAdminAlert(a: AdminAlert, adminLink: string): { subject: string; html: string; text: string } {
  const isPay = a.kind === 'payment_sent';
  const subject = (isPay ? 'Customer says paid' : 'New order') + ` — ${a.order_number} — ${rupees(a.total)}`;
  const lead = isPay
    ? 'The customer says they have paid. Check your bank / UPI app for the money, then open the order and mark it Paid or Payment failed.'
    : 'A new order was placed. It is waiting for payment.';
  const link = safeLink(adminLink);
  const text = [subject, '', lead, '', `Order: ${a.order_number}`, `Customer: ${a.customer_name} (${a.phone})`, `Items: ${a.item_count}`, `Total: ${rupees(a.total)}`, ...(link ? ['', `Open in admin: ${link}`] : [])].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1a1608">` +
    `<h2 style="margin:0 0 10px;font-size:18px">${esc(isPay ? 'Customer says paid' : 'New order')}: ${esc(a.order_number)}</h2>` +
    `<p>${esc(lead)}</p><p>Customer: <b>${esc(a.customer_name)}</b> (${esc(a.phone)})<br>Items: ${esc(a.item_count)}<br>Total: <b>${esc(rupees(a.total))}</b></p>` +
    (link ? `<p><a href="${esc(link)}">Open this order in admin</a></p>` : '') + `</div>`;
  return { subject, html, text };
}

/** Emails the shop owner (ADMIN_NOTIFY_EMAIL) when something needs attention. Never throws and never blocks an order:
    if email is not set up, or sending fails, it quietly does nothing (the order is already saved). */
export async function notifyAdmin(a: AdminAlert, adminLink: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM, to = process.env.ADMIN_NOTIFY_EMAIL;
  if (!apiKey || !from || !to) return;
  try {
    const mail = buildAdminAlert(a, adminLink);
    const r = await sendViaResend({ apiKey, from, to, ...mail, idempotencyKey: `admin-alert/${a.kind}/${a.order_number}` });
    if (!r.ok) console.error('[admin-alert] not sent:', r.error);
  } catch (e) { console.error('[admin-alert] failed:', e instanceof Error ? e.message : 'unknown error'); }
}
