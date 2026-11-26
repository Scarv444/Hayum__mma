'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { fmt, toast } from '@/lib/store';
import {
  FULFILMENT_LABEL, PAYMENT_LABEL, cancelOrder, fetchAdminOrder, markFailed, markPaid, reopenPayment, setFulfilment, setTracking, stamp,
  emailOutcomeText, sendConfirmationEmail, type AdminDetails, type AdminEvent, type AdminOrder, type EmailState,
} from '@/lib/admin';

type Kind = 'paid' | 'failed' | 'fulfil' | 'cancel' | 'reopen';
type Action = { id: string; label: string; kind: Kind; status?: string; danger?: boolean };
const STEPS = ['pending', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
const ACTIONS: Action[] = [
  { id: 'paid', label: 'Mark Paid', kind: 'paid' },
  { id: 'failed', label: 'Payment Failed', kind: 'failed', danger: true },
  { id: 'packed', label: 'Packed', kind: 'fulfil', status: 'packed' },
  { id: 'shipped', label: 'Shipped', kind: 'fulfil', status: 'shipped' },
  { id: 'out_for_delivery', label: 'Out for Delivery', kind: 'fulfil', status: 'out_for_delivery' },
  { id: 'delivered', label: 'Delivered', kind: 'fulfil', status: 'delivered' },
  { id: 'reopen', label: 'Reopen Payment', kind: 'reopen' },
  { id: 'cancel', label: 'Cancel Order', kind: 'cancel', danger: true },
];

/** null = allowed; otherwise the plain-English reason it is unavailable (mirrors the database rules, which are the real check). */
function blocked(a: Action, o: AdminOrder): string | null {
  const p = o.payment_status, f = o.fulfilment_status;
  if (f === 'cancelled') return 'This order is cancelled.';
  switch (a.kind) {
    case 'paid': return ['awaiting_payment', 'proof_sent', 'failed'].includes(p) ? null : p === 'paid' ? 'Already paid.' : 'Not available.';
    case 'failed': return ['awaiting_payment', 'proof_sent'].includes(p) || (p === 'paid' && ['pending', 'confirmed'].includes(f)) ? null : 'Not available now.';
    case 'fulfil':
      if (p !== 'paid') return 'Confirm the payment first.';
      return STEPS.indexOf(a.status!) > STEPS.indexOf(f) ? null : 'Already at or past this step.';
    case 'reopen': return p === 'failed' && f === 'pending' ? null : 'Only for failed payments.';
    case 'cancel': return f === 'pending' && ['awaiting_payment', 'proof_sent', 'failed'].includes(p) ? null : 'Only unpaid orders can be cancelled.';
  }
}

function Confirm({ a, o, onClose, onDone, onEmailSettled }: { a: Action; o: AdminOrder; onClose: () => void; onDone: () => void; onEmailSettled: () => void }) {
  const [ref, setRef] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const needNote = a.kind === 'failed' || a.kind === 'cancel';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr('');
    if (a.kind === 'paid') {
      if (ref.trim().length < 4) return setErr('Enter the bank / UPI reference (at least 4 characters).');
      if (!/^\d+$/.test(amount.trim())) return setErr('Enter the amount you received, in whole rupees.');
    }
    if (needNote && note.trim().length < 3) return setErr('Please enter a reason.');
    setBusy(true);
    const n = o.order_number;
    const r =
      a.kind === 'paid' ? await markPaid(n, ref.trim(), Number(amount), note.trim(), o.payment_status)
      : a.kind === 'failed' ? await markFailed(n, note.trim(), o.payment_status)
      : a.kind === 'cancel' ? await cancelOrder(n, note.trim(), o.payment_status)
      : a.kind === 'reopen' ? await reopenPayment(n, note.trim())
      : await setFulfilment(n, a.status!, note.trim(), o.fulfilment_status);
    if ('err' in r) { setErr(r.err); setBusy(false); return; }
    toast(a.label + ' — saved');
    onDone();
    /* Payment is saved. Now (separately) email the customer. Whatever happens to the email, the order stays confirmed. */
    if (a.kind === 'paid') void sendConfirmationEmail(n).then((out) => { toast(emailOutcomeText(out)); onEmailSettled(); });
  }

  const lead: Record<Kind, string> = {
    paid: `Only confirm after you have seen ${fmt(o.total)} arrive in the bank / UPI account. A screenshot is not proof.`,
    failed: 'The customer will see “Payment failed” and can retry. Tell them why on WhatsApp if needed.',
    fulfil: `Move this order to “${FULFILMENT_LABEL[a.status as keyof typeof FULFILMENT_LABEL] ?? a.label}”. This cannot be undone.`,
    reopen: 'Puts the order back to “Awaiting payment” so the customer can pay again.',
    cancel: 'Cancels this unpaid order. This cannot be undone.',
  };

  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label={a.label} onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="adm-card" onSubmit={submit} noValidate>
        <h2>{a.label}</h2>
        <p className="adm-sub">Order {o.order_number} · {o.customer_name} · {fmt(o.total)}</p>
        <p className="adm-lead">{lead[a.kind]}</p>
        {a.kind === 'paid' && <>
          <label className="field"><span>Bank / UPI reference (UTR)</span><input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={100} autoFocus autoComplete="off" /></label>
          <label className="field"><span>Amount received (₹)</span><input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder={`Order total is ${o.total}`} autoComplete="off" /></label>
        </>}
        <label className="field"><span>{needNote ? 'Reason' : 'Note'} {!needNote && <i>(optional)</i>}</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} autoFocus={a.kind !== 'paid'} /></label>
        <p className="msg err" role="alert">{err}</p>
        <div className="adm-btns">
          <button type="button" className="btn line" onClick={onClose} disabled={busy}>Go back</button>
          <button type="submit" className="btn gold" disabled={busy}>{busy ? 'Saving…' : 'Confirm — ' + a.label}</button>
        </div>
      </form>
    </div>
  );
}

/** Courier + tracking number for a shipped order. Customers see it on their account page. */
function Tracking({ o, onSaved }: { o: AdminOrder; onSaved: () => void }) {
  const [carrier, setCarrier] = useState(o.tracking_carrier ?? '');
  const [num, setNum] = useState(o.tracking_number ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const can = o.payment_status === 'paid' && ['packed', 'shipped', 'out_for_delivery'].includes(o.fulfilment_status);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!carrier.trim() || !num.trim()) { setErr('Enter both the courier and the tracking number.'); return; }
    setBusy(true); setErr('');
    const r = await setTracking(o.order_number, carrier.trim(), num.trim());
    setBusy(false);
    if ('err' in r) { setErr(r.err); return; }
    toast('Tracking saved — the customer can see it in their account.');
    onSaved();
  }
  return (
    <section className="adm-box">
      <h3>Tracking</h3>
      {!can ? <p className="adm-mute">{o.tracking_number ? `${o.tracking_carrier ?? ''} ${o.tracking_number}` : 'Add tracking once the order is Packed or Shipped.'}</p> : (
        <form onSubmit={save} noValidate>
          <label className="field"><span>Courier</span><input value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={60} placeholder="e.g. India Post, DTDC" /></label>
          <label className="field"><span>Tracking number</span><input value={num} onChange={(e) => setNum(e.target.value)} maxLength={100} autoComplete="off" /></label>
          <p className="msg err" role="alert">{err}</p>
          <button className="btn gold adm-act" type="submit" disabled={busy}>{busy ? 'Saving…' : o.tracking_number ? 'Update tracking' : 'Save tracking'}</button>
        </form>
      )}
    </section>
  );
}

const EVENT_LABEL: Record<string, string> = {
  order_created: 'Order placed', proof_sent: 'Customer says payment sent', payment_paid: 'Payment confirmed (Paid)', payment_failed: 'Payment marked failed',
  payment_retry: 'Payment reopened for retry', fulfilment_changed: 'Fulfilment updated', order_cancelled: 'Order cancelled', manual_change: 'Changed directly in the database',
};

function History({ events, names }: { events: AdminEvent[]; names: Record<string, string> }) {
  return (
    <ol className="adm-events">
      {events.map((e) => {
        const who = e.actor_role === 'system' ? 'System' : (e.actor_id && names[e.actor_id]) || (e.actor_role === 'admin' ? 'Admin' : 'Customer');
        const change = [
          e.payment_from || e.payment_to ? `payment: ${e.payment_from ?? '—'} → ${e.payment_to ?? '—'}` : '',
          e.fulfilment_from || e.fulfilment_to ? `fulfilment: ${e.fulfilment_from ?? '—'} → ${e.fulfilment_to ?? '—'}` : '',
        ].filter(Boolean).join(' · ');
        return (
          <li key={e.id}>
            <b>{EVENT_LABEL[e.event_type] ?? e.event_type}</b>
            <span>{who}{e.actor_role === 'admin' ? ' (admin)' : ''} · {stamp(e.created_at)}</span>
            {change && <small>{change}</small>}
            {e.note && <q>{e.note}</q>}
          </li>
        );
      })}
    </ol>
  );
}

export default function AdminOrderPage() {
  const { number } = useParams<{ number: string }>();
  const [state, setState] = useState<{ order: AdminOrder | null; details: AdminDetails; events: AdminEvent[]; names: Record<string, string>; email: EmailState } | null>(null);
  const [emailBusy, setEmailBusy] = useState(false);
  const [err, setErr] = useState('');
  const [active, setActive] = useState<Action | null>(null);

  const load = useCallback(() => {
    fetchAdminOrder(decodeURIComponent(number)).then((r) => { if ('err' in r) setErr(r.err); else { setErr(''); setState(r.value); } });
  }, [number]);
  useEffect(() => { load(); }, [load]);

  const back = <p style={{ marginBottom: 24 }}><Link className="adm-back" href="/admin">← All orders</Link></p>;
  if (err) return <><div className="pagehead adm-head" /><main><div className="wrap adm single">{back}<div className="empty"><h2>Couldn’t load this order</h2><p>{err}</p><button className="btn gold" onClick={load}>Try again</button></div></div></main></>;
  if (!state) return <><div className="pagehead adm-head" /><main><div className="wrap adm single"><div className="empty"><p>Loading…</p></div></div></main></>;
  const { order: o, details: d, events, names, email } = state;
  if (!o) return <><div className="pagehead adm-head" /><main><div className="wrap adm single">{back}<div className="empty"><h2>Order not found</h2></div></div></main></>;
  const a = o.shipping_address;

  return (
    <>
      <div className="pagehead adm-head">
        <p className="eyebrow">Admin · Order</p><h1 className="gold-text">{o.order_number}</h1>
        <p>Placed {stamp(o.created_at)}</p>
      </div>
      <main><div className="wrap adm single">
        {back}
        <div className="adm-status">
          <div><span>Payment</span><em className={'pill p-' + o.payment_status}>{PAYMENT_LABEL[o.payment_status]}</em></div>
          <div><span>Fulfilment</span><em className={'pill f-' + o.fulfilment_status}>{FULFILMENT_LABEL[o.fulfilment_status]}</em></div>
          {o.paid_at && <div><span>Paid at</span><b>{stamp(o.paid_at)}</b></div>}
          {o.payment_proof_sent_at && <div><span>Customer said paid</span><b>{stamp(o.payment_proof_sent_at)}</b></div>}
        </div>

        <div className="adm-actions" aria-label="Order actions">
          {ACTIONS.map((x) => {
            const why = blocked(x, o);
            return <button key={x.id} className={'btn ' + (x.danger ? 'line' : 'gold') + ' adm-act'} disabled={!!why} title={why ?? ''} onClick={() => setActive(x)}>{x.label}</button>;
          })}
        </div>

        <div className="adm-grid">
          <section className="adm-box">
            <h3>Items</h3>
            {o.order_items.map((i, k) => (
              <div className="adm-line" key={k}><span><b>{i.product_name}</b><small>Qty {i.quantity}{i.size ? ' · ' + i.size : ''} · {fmt(i.unit_price)} each</small></span><span>{fmt(i.unit_price * i.quantity)}</span></div>
            ))}
            <div className="adm-line sum"><span>Subtotal</span><span>{fmt(o.subtotal)}</span></div>
            <div className="adm-line sum"><span>Delivery</span><span>{fmt(o.delivery_fee)}</span></div>
            <div className="adm-line sum tot"><span>Total</span><span>{fmt(o.total)}</span></div>
          </section>

          <section className="adm-box">
            <h3>Customer</h3>
            <p><b>{o.customer_name}</b></p>
            {o.customer_phone && <p>Phone: <a href={'tel:' + o.customer_phone}>{o.customer_phone}</a></p>}
            {o.customer_email && <p>Email: {o.customer_email}</p>}
            <h3 style={{ marginTop: 22 }}>Delivery address</h3>
            <p>{a.name}<br />{a.house}, {a.address}{a.city ? ', ' + a.city : ''}<br />PIN {a.pin} · Near {a.landmark}</p>
            {a.notes && <p><em>Note: {a.notes}</em></p>}
          </section>

          <section className="adm-box">
            <h3>Payment verification</h3>
            {d && (d.payment_reference || d.admin_note) ? <>
              {d.payment_reference && <p>Reference: <b>{d.payment_reference}</b></p>}
              {d.amount_received != null && <p>Amount received: <b>{fmt(d.amount_received)}</b></p>}
              {d.payment_verified_at && <p>Verified by {(d.payment_verified_by && names[d.payment_verified_by]) || 'admin'} · {stamp(d.payment_verified_at)}</p>}
              {d.admin_note && <p>Admin note: <em>{d.admin_note}</em></p>}
            </> : <p className="adm-mute">Not verified yet.</p>}
          </section>

          {o.payment_status === 'paid' && o.fulfilment_status !== 'cancelled' && <Tracking key={o.tracking_number ?? 'none'} o={o} onSaved={load} />}

          {(o.payment_status === 'paid' || email) && (
            <section className="adm-box">
              <h3>Confirmation email</h3>
              {email?.status === 'sent' ? <p>Sent to <b>{email.to_email}</b>{email.sent_at ? ' · ' + stamp(email.sent_at) : ''}.</p>
                : email?.status === 'sending' ? <p>Sending now… refresh in a moment.</p>
                : email?.status === 'failed' ? <p>Not delivered{email.last_error ? ': ' + email.last_error : '.'} <span className="adm-mute">(attempts: {email.attempts})</span></p>
                : <p className="adm-mute">Not sent yet.</p>}
              {o.payment_status === 'paid' && o.fulfilment_status !== 'cancelled' && email?.status !== 'sent' && email?.status !== 'sending' && (
                <button className="btn gold adm-act" disabled={emailBusy} style={{ marginTop: 10 }} onClick={() => {
                  setEmailBusy(true);
                  void sendConfirmationEmail(o.order_number).then((out) => { toast(emailOutcomeText(out)); setEmailBusy(false); load(); });
                }}>{emailBusy ? 'Sending…' : email?.status === 'failed' ? 'Retry sending email' : 'Send confirmation email'}</button>
              )}
            </section>
          )}

          <section className="adm-box">
            <h3>History</h3>
            <History events={events} names={names} />
          </section>
        </div>
      </div></main>
      {active && <Confirm a={active} o={o} onClose={() => setActive(null)} onDone={() => { setActive(null); load(); }} onEmailSettled={load} />}
    </>
  );
}
