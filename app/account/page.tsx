'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { byId, cartCount, fmt, logout, toast, useCart, useLikes, useUser, type Order, type User } from '@/lib/store';
import { cancelMyOrder, fetchOrders, orderStatus, retryPayment } from '@/lib/orders';
import ProfileEditor from '@/components/ProfileEditor';

type Tab = 'orders' | 'profile';
const TABS: Tab[] = ['orders', 'profile'];
const dfmt = (d: string | number) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const hashTab = (): Tab => { const h = location.hash.slice(1) as Tab; return TABS.includes(h) ? h : 'orders'; };

/** Shown only for an order whose payment failed (and that is not cancelled/processed). */
function RetryPay({ orderNumber, onCancelled }: { orderNumber: string; onCancelled: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function go() {
    if (busy) return;
    setBusy(true);
    const r = await retryPayment(orderNumber);
    if ('err' in r) { toast(r.err); setBusy(false); return; }
    router.push('/checkout?pay=' + orderNumber);
  }
  return (
    <div className="order-foot">
      <span style={{ marginRight: 18, fontSize: 13, color: 'var(--mute)' }}>We could not confirm your payment.</span>
      <button type="button" className="btn gold" style={{ height: 40, padding: '0 22px' }} onClick={go} disabled={busy}>{busy ? 'One moment…' : 'Retry payment'}</button>
      <CancelOrder orderNumber={orderNumber} onDone={onCancelled} />
    </div>
  );
}

/** Cancel an UNPAID order. Asks "are you sure?" first, because it cannot be undone. */
function CancelOrder({ orderNumber, onDone }: { orderNumber: string; onDone: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  async function go() {
    if (busy) return;
    setBusy(true);
    const r = await cancelMyOrder(orderNumber);
    if ('err' in r) { toast(r.err); setBusy(false); setSure(false); return; }
    toast('Order ' + orderNumber + ' cancelled.');
    onDone();
  }
  if (!sure) return <button type="button" className="alink" style={{ fontSize: 12, marginLeft: 18 }} onClick={() => setSure(true)}>Cancel order</button>;
  return (
    <span style={{ marginLeft: 18, fontSize: 13 }}>
      Cancel this order? <button type="button" className="alink" disabled={busy} onClick={go}>{busy ? 'Cancelling…' : 'Yes, cancel'}</button>
      {' · '}<button type="button" className="alink" disabled={busy} onClick={() => setSure(false)}>Keep it</button>
    </span>
  );
}

function Orders({ orders, error, onRetry }: { orders: Order[] | null; error: string; onRetry: () => void }) {
  if (error) return <div className="empty" style={{ padding: '50px 0' }}><h2>Couldn’t load your orders</h2><p>{error}</p><button className="btn gold" onClick={onRetry}>Try again</button></div>;
  if (!orders) return <div className="empty" style={{ padding: '50px 0' }}><p>Loading your orders…</p></div>;
  if (!orders.length) return <div className="empty" style={{ padding: '50px 0' }}><h2>No orders yet</h2><p>When you place an order it will show up here.</p><Link className="btn gold" href="/#shop">Start shopping</Link></div>;
  return <>{orders.map((o) => {
    const st = orderStatus(o);
    return (
      <article className="order" key={o.id}>
        <div className="order-head">
          <div><span>Order</span><b>{o.id}</b></div><div><span>Placed</span><b>{dfmt(o.date)}</b></div>
          <div><span>Total</span><b>{fmt(o.total)}</b></div>
          <div><span className={'status ' + (st.done ? 'done' : '')}>{st.label}</span></div>
        </div>
        <div className="order-items">{o.items.map((i) => { const p = i.id ? byId(i.id) : undefined; return (
          <div className="oi" key={(i.id ?? i.name) + '|' + i.size}><div className="th">{p && <Image src={p.img} alt="" width={64} height={85} sizes="64px" />}</div><div><b>{i.name}</b><small>Qty {i.qty}{i.size ? ' · ' + i.size : ''}</small></div><span>{fmt(i.price * i.qty)}</span></div>
        ); })}</div>
        {o.trackingNumber && o.fulfilment !== 'cancelled' && (
          <div className="order-foot" style={{ textAlign: 'left' }}><span style={{ fontSize: 13, color: 'var(--mute)' }}>Tracking: </span><b style={{ fontSize: 14 }}>{o.trackingCarrier ? o.trackingCarrier + ' · ' : ''}{o.trackingNumber}</b></div>
        )}
        {o.payment === 'failed' && o.fulfilment === 'pending' && <RetryPay orderNumber={o.id} onCancelled={onRetry} />}
        {(o.payment === 'awaiting_payment' || o.payment === 'proof_sent') && o.fulfilment !== 'cancelled' && (
          <div className="order-foot"><Link href={`/checkout?pay=${o.id}`}>{o.payment === 'awaiting_payment' ? 'Complete payment →' : 'Payment details →'}</Link>
            {o.payment === 'awaiting_payment' && <CancelOrder orderNumber={o.id} onDone={onRetry} />}</div>
        )}
      </article>
    );
  })}</>;
}

function Profile({ u, count, onLogout }: { u: User; count: string; onLogout: () => void }) {
  return (
    <>
    <div className="trackbox">
      <div className="pgrid">
        <div><span>Name</span><b>{u.name}</b></div><div><span>Email</span><b>{u.email}</b></div>
        <div><span>Member since</span><b>{dfmt(u.created)}</b></div><div><span>Orders</span><b>{count}</b></div>
      </div>
      <button className="btn line" style={{ marginTop: 32 }} onClick={onLogout}>Log out</button>
    </div>
    <ProfileEditor u={u} />
    </>
  );
}

function Account() {
  const router = useRouter();
  const params = useSearchParams();
  const { ready, user } = useUser();
  const [orders, setOrders] = useState<Order[] | null>(null);   // null = still loading
  const [ordersErr, setOrdersErr] = useState('');
  const [attempt, setAttempt] = useState(0);
  const likes = useLikes();
  const cart = useCart();
  const placed = params.get('placed');
  const [tab, setTab] = useState<Tab>('orders');

  useEffect(() => {
    setTab(hashTab());
    const h = () => setTab(hashTab());
    addEventListener('hashchange', h); return () => removeEventListener('hashchange', h);
  }, []);
  useEffect(() => { if (ready && !user) router.replace('/login?next=/account'); }, [ready, user, router]);
  useEffect(() => { if (placed) toast('Order ' + placed + ' placed — thank you!'); }, [placed]);

  /* the customer's real orders, from Supabase (Row Level Security returns only their own) */
  const uid = user?.id;
  useEffect(() => {
    if (!ready || !uid) return;
    let live = true;
    setOrders(null); setOrdersErr('');
    fetchOrders().then((r) => { if (!live) return; if ('err' in r) setOrdersErr(r.err); else setOrders(r.value); });
    return () => { live = false; };
  }, [ready, uid, attempt]);

  if (!ready || !user) return <><div className="pagehead" /><main><div className="wrap" /></main></>;
  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', '#' + t); };
  const doLogout = () => { logout(); router.push('/'); };

  return (
    <>
      <div className="pagehead"><p className="eyebrow">Account</p><h1 className="gold-text">My Account</h1><p>Welcome back, {user.name.split(' ')[0]}</p></div>
      <main><div className="wrap">
        <div className="acct">
          <aside className="profile">
            <div className="avatar big">{user.name.trim()[0].toUpperCase()}</div>
            <h2>{user.name}</h2><div className="em">{user.email}</div>
            {user.provider === 'google' && <div className="gbadge">
              <svg width="14" height="14" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" /><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3.1-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
              Signed in with Google
            </div>}
            <button className="btn line block" onClick={doLogout}>Log out</button>
            <div className="meta"><div><b>{orders ? orders.length : '–'}</b><span>Orders</span></div><div><b>{likes.length}</b><span>Likes</span></div><div><b>{cartCount(cart)}</b><span>In cart</span></div></div>
          </aside>
          <section>
            <div className="tabs" role="tablist">
              <button role="tab" className={tab === 'orders' ? 'on' : ''} onClick={() => go('orders')}>Order History</button>
              <button role="tab" className={tab === 'profile' ? 'on' : ''} onClick={() => go('profile')}>Profile</button>
            </div>
            <div id="panel">
              {tab === 'orders' && <Orders orders={orders} error={ordersErr} onRetry={() => setAttempt((n) => n + 1)} />}
              {tab === 'profile' && <Profile u={user} count={orders ? String(orders.length) : '–'} onLogout={doLogout} />}
            </div>
          </section>
        </div>
      </div></main>
    </>
  );
}

export default function AccountPage() {
  return <Suspense><Account /></Suspense>;
}
