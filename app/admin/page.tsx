'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { fmt } from '@/lib/store';
import { FULFILMENT_LABEL, ORDER_LIST_LIMIT, PAYMENT_LABEL, fetchAdminOrders, stamp, type AdminOrder } from '@/lib/admin';

type Filter = 'verifying' | 'awaiting' | 'failed' | 'confirmed' | 'progress' | 'delivered' | 'cancelled' | 'all';
const FILTERS: { key: Filter; label: string; test: (o: AdminOrder) => boolean }[] = [
  { key: 'verifying', label: 'Verifying payment', test: (o) => o.fulfilment_status !== 'cancelled' && o.payment_status === 'proof_sent' },
  { key: 'awaiting', label: 'Awaiting payment', test: (o) => o.fulfilment_status !== 'cancelled' && o.payment_status === 'awaiting_payment' },
  { key: 'failed', label: 'Payment failed', test: (o) => o.fulfilment_status !== 'cancelled' && o.payment_status === 'failed' },
  { key: 'confirmed', label: 'Confirmed (to pack)', test: (o) => o.payment_status === 'paid' && ['pending', 'confirmed'].includes(o.fulfilment_status) },
  { key: 'progress', label: 'Packed / shipping', test: (o) => o.payment_status === 'paid' && ['packed', 'shipped', 'out_for_delivery'].includes(o.fulfilment_status) },
  { key: 'delivered', label: 'Delivered', test: (o) => o.fulfilment_status === 'delivered' },
  { key: 'cancelled', label: 'Cancelled', test: (o) => o.fulfilment_status === 'cancelled' },
  { key: 'all', label: 'All', test: () => true },
];

export default function AdminOrders() {
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState<Filter>('verifying');
  const [q, setQ] = useState('');
  const [attempt, setAttempt] = useState(0);
  const PAGE = 50;
  const [limit, setLimit] = useState(PAGE);                       // how many rows are on screen; "Show more" adds another page
  useEffect(() => setLimit(PAGE), [filter, q]);

  useEffect(() => {
    let live = true;
    setOrders(null); setErr('');
    fetchAdminOrders().then((r) => { if (!live) return; if ('err' in r) setErr(r.err); else setOrders(r.value); });
    return () => { live = false; };
  }, [attempt]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, (orders ?? []).filter(f.test).length])) as Record<Filter, number>, [orders]);
  const shown = useMemo(() => {
    const test = FILTERS.find((f) => f.key === filter)!.test;
    const s = q.trim().toLowerCase();
    return (orders ?? []).filter(test).filter((o) => !s ||
      o.order_number.toLowerCase().includes(s) || o.customer_name.toLowerCase().includes(s) ||
      (o.customer_phone ?? '').includes(s) || (o.customer_email ?? '').toLowerCase().includes(s));
  }, [orders, filter, q]);

  return (
    <>
      <div className="pagehead adm-head"><p className="eyebrow">Admin</p><h1 className="gold-text">Orders</h1><p>Check the payment in your bank / UPI app, then confirm it here.</p></div>
      <main><div className="wrap adm">
        <aside className="adm-side">
          <input className="adm-search" type="search" placeholder="Search order, name, phone…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
          <div className="adm-tabs" role="tablist" aria-orientation="vertical">
            {FILTERS.map((f) => (
              <button key={f.key} role="tab" aria-selected={filter === f.key} className={filter === f.key ? 'on' : ''} onClick={() => setFilter(f.key)}>
                {f.label}{orders && <i>{counts[f.key]}</i>}
              </button>
            ))}
          </div>
          <button className="adm-refresh" onClick={() => setAttempt((n) => n + 1)}>Refresh</button>
        </aside>

        <div className="adm-main">
        {err && <div className="empty"><h2>Couldn’t load orders</h2><p>{err}</p><button className="btn gold" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div>}
        {!err && !orders && <div className="empty"><p>Loading orders…</p></div>}
        {!err && orders && !shown.length && <div className="empty"><h2>Nothing here</h2><p>No orders match this view.</p></div>}
        {!err && orders && shown.length > 0 && (
          <div className="adm-table" role="table">
            <div className="adm-row head" role="row"><span>Order</span><span>Customer</span><span>Placed</span><span>Total</span><span>Payment</span><span>Fulfilment</span></div>
            {shown.slice(0, limit).map((o) => (
              <Link key={o.id} className="adm-row" role="row" href={`/admin/${o.order_number}`}>
                <span data-l="Order"><b>{o.order_number}</b></span>
                <span data-l="Customer">{o.customer_name}<small>{o.customer_phone}</small></span>
                <span data-l="Placed">{stamp(o.created_at)}</span>
                <span data-l="Total">{fmt(o.total)}</span>
                <span data-l="Payment"><em className={'pill p-' + o.payment_status}>{PAYMENT_LABEL[o.payment_status]}</em></span>
                <span data-l="Fulfilment"><em className={'pill f-' + o.fulfilment_status}>{FULFILMENT_LABEL[o.fulfilment_status]}</em></span>
              </Link>
            ))}
          </div>
        )}
        {!err && orders && shown.length > limit && <p style={{ textAlign: 'center', marginTop: 20 }}><button className="btn line" onClick={() => setLimit((n) => n + PAGE)}>Show more ({shown.length - limit} more)</button></p>}
        {!err && orders && orders.length >= ORDER_LIST_LIMIT && <p className="adm-mute" style={{ marginTop: 16, fontSize: 13 }}>Showing the latest {ORDER_LIST_LIMIT} orders only; older orders are not listed here.</p>}
        </div>
      </div></main>
    </>
  );
}
