'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import qrcode from 'qrcode-generator';
import {
  DELIVERY, UPI_ID, byId, clearCart, fmt, maxQty, toast, totals, upiURL, useCart, useUser, whatsappURL,
  type Address, type Order,
} from '@/lib/store';
import { createOrder, fetchOrder, fetchSavedAddress, markProofSent } from '@/lib/orders';
import type { SavedAddress } from '@/lib/address';
import { track, useConsent } from '@/lib/track';

const rules = {
  name: (v: string) => v.trim().length >= 2,
  phone: (v: string) => /^\+?\d{10,15}$/.test(v.replace(/[\s-]/g, '')),
  house: (v: string) => v.trim().length >= 1,
  city: (v: string) => v.trim().length >= 2,
  address: (v: string) => v.trim().length >= 5,
  pin: (v: string) => /^\d{6}$/.test(v.trim()),
  landmark: (v: string) => v.trim().length >= 2,
} as const;
type Key = keyof typeof rules;
const KEYS = Object.keys(rules) as Key[];
const ORDER_NO = /^HYM-[A-Z0-9]{4,20}$/;

function Qr({ value }: { value: string }) {
  let svg = '';
  try { const qr = qrcode(0, 'M'); qr.addData(value); qr.make(); svg = qr.createSvgTag({ cellSize: 5, margin: 0, scalable: true }); } catch { /* hidden below */ }
  return svg ? <div className="qr" aria-label="UPI QR code" dangerouslySetInnerHTML={{ __html: svg }} /> : null;
}

function Pay({ o }: { o: Order }) {
  const { user } = useUser();
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState(false);
  const upi = upiURL(o), a = o.address;

  const awaiting = o.payment === 'awaiting_payment';
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    /* On phones, jump straight into the UPI app, but ONLY for an order still awaiting payment and only once per order per
       visit. Re-opening this page for an order whose payment was already sent must never start a second payment. */
    if (!awaiting || !matchMedia('(pointer:coarse)').matches) return;
    const key = 'hayum.upi.' + o.id;
    try { if (sessionStorage.getItem(key)) return; } catch { /* storage blocked: fall through, still only on awaiting */ }
    const id = setTimeout(() => { try { sessionStorage.setItem(key, '1'); } catch { /* ignore */ } location.href = upi; }, 900);
    return () => clearTimeout(id);
  }, [upi, awaiting, o.id]);

  async function copy() {
    try { await navigator.clipboard.writeText(UPI_ID); } catch { /* ignore */ }
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="cart">
      <div className="formbox">
        <ol className="pay-steps"><li className="done">Delivery details</li><li className="on">Payment</li><li>Send screenshot</li></ol>
        <h2>Pay {fmt(o.total)} by UPI</h2>
        <div className="paygrid">
          <Qr value={upi} />
          <div>
            <p className="amt">{fmt(o.total)}</p>
            <p className="paylbl">Pay to UPI ID</p>
            <div className="upi"><code>{UPI_ID}</code><button type="button" onClick={copy}>{copied ? 'Copied ✓' : 'Copy'}</button></div>
            <a className="btn gold block" href={upi}>Pay {fmt(o.total)} with UPI app</a>
          </div>
        </div>
        <div className="after">
          <span className="after-tag">Final step — don’t skip</span>
          <h3>After you’ve paid</h3>
          <p>Screenshot your payment, tap below, <b>attach it on WhatsApp and press Send</b>.</p>
          <button type="button" className={'btn gold wa block' + (opened ? '' : ' bounce')} onClick={() => {
            if (!user) return;
            window.open(whatsappURL(o, user), '_blank', 'noopener');      // opened first, inside the click, so pop-up blockers allow it
            setOpened(true);
            /* records "proof sent" only: the order stays unpaid until we verify the payment */
            void markProofSent(o.id).then((r) => { if ('err' in r) toast('Could not note this on your order. Please still send us the screenshot.'); });
          }}>{opened ? 'WhatsApp opened ✓ — attach your screenshot & send' : 'I’ve paid — Send screenshot on WhatsApp'}</button>
        </div>
      </div>
      <aside className="summary">
        <h2>Delivering to</h2>
        <p style={{ color: '#cfc4a8', fontSize: 14, lineHeight: 1.7 }}>
          <b style={{ color: 'var(--bone)' }}>{a.name}</b><br />{a.house}, {a.address}{a.city ? ', ' + a.city : ''}<br />PIN {a.pin} · Near {a.landmark}
          {o.phone && <><br />Phone {o.phone}</>}
          {a.notes && <><br /><em style={{ color: 'var(--mute)' }}>{a.notes}</em></>}
        </p>
        <h2 style={{ marginTop: 26 }}>Your Order <span style={{ color: 'var(--mute)', fontSize: 12, letterSpacing: '.12em' }}>{o.id}</span></h2>
        {o.items.map((i) => { const p = i.id ? byId(i.id) : undefined; return (
          <div className="sumline" key={(i.id ?? i.name) + '|' + i.size}><div className="th">{p && <Image src={p.img} alt="" width={52} height={69} sizes="52px" />}</div><div><b>{i.name}</b><small>Qty {i.qty}{i.size ? ' · ' + i.size : ''}</small></div><span>{fmt(i.price * i.qty)}</span></div>
        ); })}
        <div className="sum-row" style={{ marginTop: 12, borderTop: '1px solid var(--line)', paddingTop: 16 }}><span>Subtotal</span><span>{fmt(o.subtotal)}</span></div>
        <div className="sum-row"><span>Delivery charge</span><span>{fmt(o.delivery)}</span></div>
        <div className="sum-row total"><span>Total</span><span>{fmt(o.total)}</span></div>
      </aside>
    </div>
  );
}

function Form({ defaultName, saved, onDone }: { defaultName: string; saved: SavedAddress | null; onDone: (o: Order | null) => void }) {
  const cart = useCart();
  const t = totals(cart);
  /* starting values come from the saved default address (if any); after that the form belongs to the customer and is never reset */
  const [v, setV] = useState<Record<Key | 'notes', string>>({
    name: saved?.name ?? defaultName, phone: saved?.phone ?? '', house: saved?.house ?? '', city: saved?.city ?? '', address: saved?.address ?? '',
    pin: saved?.pin ?? '', landmark: saved?.landmark ?? '', notes: '',
  });
  const [bad, setBad] = useState<Partial<Record<Key, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const refs = useRef<Partial<Record<Key, HTMLInputElement | null>>>({});
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((s) => ({ ...s, [k]: k === 'pin' ? e.target.value.replace(/\D/g, '') : e.target.value }));
  const check = (k: Key) => { const ok = rules[k](v[k]); setBad((b) => ({ ...b, [k]: !ok })); return ok; };
  const field = (k: Key, label: string, error: string, extra: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className={'field' + (bad[k] ? ' bad' : '')}><span>{label}</span>
      <input ref={(el) => { refs.current[k] = el; }} value={v[k]} onChange={set(k)} onBlur={() => check(k)} {...extra} /><em>{error}</em></label>
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;                                                   // no double orders from a double click
    const results = KEYS.map(check);
    if (results.includes(false)) { refs.current[KEYS[results.indexOf(false)]]?.focus(); return; }
    if (cart.some((i) => i.qty > maxQty(byId(i.id), i.size ?? ''))) {
      setErr('Some items in your cart are out of stock or above the quantity we have. Please go back to your cart and update them.');
      return;
    }
    setBusy(true); setErr('');
    const address: Address = { name: v.name.trim(), house: v.house.trim(), city: v.city.trim(), address: v.address.trim(), pin: v.pin.trim(), landmark: v.landmark.trim(), notes: v.notes.trim() };
    /* the server saves the order and works out every price; we only ever show what it saved */
    const made = await createOrder(cart, address, v.phone.trim());
    if ('err' in made) { setErr(made.err); setBusy(false); return; }
    const saved = await fetchOrder(made.value.orderNumber);
    if ('err' in saved || !saved.value) { clearCart(); onDone(null); return; }      // saved, just could not be re-read: send them to their orders
    onDone(saved.value);
    clearCart();
  }

  return (
    <div className="cart">
      <form className="formbox" noValidate onSubmit={submit}>
        <h2>Where should we deliver?</h2>
        {saved && <p style={{ margin: '-8px 0 20px', fontSize: 13, color: 'var(--mute)', lineHeight: 1.6 }}>We filled this in from your saved address. Change anything that’s different — your new details are saved for next time once your order is placed.</p>}
        {field('name', 'Full name', 'Please enter your name.', { autoComplete: 'name', placeholder: 'Your full name' })}
        {field('phone', 'Phone number', 'Enter a valid phone number (10 digits).', { type: 'tel', inputMode: 'tel', autoComplete: 'tel', maxLength: 20, placeholder: 'For delivery updates' })}
        <div className="frow">
          {field('house', 'House number', 'Please enter your house number.', { autoComplete: 'address-line2', placeholder: 'e.g. 24 / B-12' })}
          {field('pin', 'Area code (PIN)', 'Enter a valid 6-digit area code.', { inputMode: 'numeric', maxLength: 6, autoComplete: 'postal-code', placeholder: '6-digit PIN code' })}
        </div>
        {field('city', 'City', 'Please enter your city.', { autoComplete: 'address-level2', placeholder: 'e.g. Guwahati' })}
        {field('address', 'Address', 'Please enter your address.', { autoComplete: 'street-address', placeholder: 'Street and area' })}
        {field('landmark', 'Nearby landmark', 'A nearby landmark helps our delivery partner find you.', { placeholder: 'e.g. Opposite City Mall' })}
        <label className="field"><span>Additional details <i>(optional)</i></span>
          <textarea value={v.notes} onChange={set('notes')} placeholder="Anything else we should know — delivery timing, gate code, etc." /></label>
        <p className="msg err" role="alert" style={{ marginBottom: 14 }}>{err}</p>
        <button className="btn gold block" type="submit" disabled={busy}>{busy ? 'Placing your order…' : 'Continue to Payment'}</button>
        <p style={{ marginTop: 14, fontSize: 12.5, color: 'var(--mute)', lineHeight: 1.6 }}>Next, you’ll pay by UPI and then send the payment screenshot to us on WhatsApp.</p>
      </form>
      <aside className="summary">
        <h2>Your Order</h2>
        {cart.map((i) => { const p = byId(i.id)!; return (
          <div className="sumline" key={i.id + '|' + (i.size ?? '')}><div className="th"><Image src={p.img} alt="" width={52} height={69} sizes="52px" /></div><div><b>{p.name}</b><small>Qty {i.qty}{i.size ? ' · ' + i.size : ''}</small></div><span>{fmt(p.price * i.qty)}</span></div>
        ); })}
        <div className="sum-row" style={{ marginTop: 12, borderTop: '1px solid var(--line)', paddingTop: 16 }}><span>Subtotal</span><span>{fmt(t.total)}</span></div>
        <div className="sum-row"><span>Delivery charge</span><span>{fmt(DELIVERY)}</span></div>
        <div className="sum-row total"><span>Total</span><span>{fmt(t.total + DELIVERY)}</span></div>
      </aside>
    </div>
  );
}

function Checkout() {
  const router = useRouter();
  const params = useSearchParams();
  const payParam = ORDER_NO.test(params.get('pay') ?? '') ? params.get('pay')! : '';
  const { ready, user } = useUser();
  const cart = useCart();
  const [placed, setPlaced] = useState<Order | null>(null);       // the order just created in this visit
  const [loaded, setLoaded] = useState<Order | null>(null);       // an existing order opened via ?pay=
  const [loadErr, setLoadErr] = useState('');
  const asked = useRef('');
  const [saved, setSaved] = useState<SavedAddress | null | undefined>(undefined);     // undefined = still loading; null = none saved

  /* the customer's saved default address: loaded once per signed-in user, then used only as the form's starting values */
  const uid = user?.id;
  useEffect(() => {
    if (!ready || !uid) return;
    let live = true;
    fetchSavedAddress(uid).then((a) => { if (live) setSaved(a); });
    return () => { live = false; };
  }, [ready, uid]);

  const viewing = placed ?? (loaded && loaded.id === payParam ? loaded : null);

  /* Opening /checkout?pay=HYM-… (e.g. "Complete payment" on the account page): load that order from Supabase. */
  useEffect(() => {
    if (!ready || !user || !payParam || placed || asked.current === payParam) return;
    asked.current = payParam;
    let live = true;
    fetchOrder(payParam).then((r) => {
      if (!live) return;
      if ('err' in r) { setLoadErr(r.err); return; }
      const o = r.value;
      /* only an order that is still waiting for payment belongs on this page */
      if (!o || o.fulfilment === 'cancelled' || (o.payment !== 'awaiting_payment' && o.payment !== 'proof_sent')) { router.replace('/account#orders'); return; }
      setLoaded(o);
    });
    return () => { live = false; asked.current = ''; };
  }, [ready, user, payParam, placed, router]);

  /* begin_checkout: once per visit, when a signed-in shopper lands on the delivery step with items in the cart.
     Not sent for the payment step (an order already exists) or when the cart is empty (they get redirected). */
  const consent = useConsent();
  const began = useRef(false);
  useEffect(() => {
    if (!ready || !user || !cart.length || viewing || payParam || consent !== 'granted' || began.current) return;
    began.current = true;
    const t = totals(cart);
    track('begin_checkout', { props: {
      item_count: cart.reduce((n, i) => n + i.qty, 0), distinct_items: cart.length, value: t.total,
      product_ids: cart.map((i) => i.id).join(',').slice(0, 300),
    } });
  }, [ready, user, cart, viewing, payParam, consent]);

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace('/login?next=' + encodeURIComponent('/checkout' + (payParam ? '?pay=' + payParam : '')));
    else if (!cart.length && !viewing && !payParam) router.replace('/cart');
  }, [ready, user, cart.length, viewing, payParam, router]);

  if (!ready || !user || (!cart.length && !viewing && !payParam)) return <><div className="pagehead" /><main><div className="wrap" /></main></>;
  if (!viewing && payParam) {
    return (
      <><div className="pagehead" /><main><div className="wrap">
        {loadErr && <div className="empty"><h2>Couldn’t load this order</h2><p>{loadErr}</p><Link className="btn gold" href="/account#orders">View my orders</Link></div>}
      </div></main></>
    );
  }

  return (
    <>
      <div className="pagehead">
        <p className="eyebrow">Checkout</p>
        <h1 className="gold-text">{viewing ? 'Complete Payment' : 'Delivery Details'}</h1>
        <p>{viewing ? 'Order ' + viewing.id : 'Tell us where to send your order'}</p>
      </div>
      <main>
        <div className="wrap">
          {viewing ? <Pay o={viewing} /> : saved === undefined ? null : (
            <Form defaultName={user.name} saved={saved} onDone={(o) => {
              if (!o) { router.push('/account#orders'); return; }
              history.replaceState(null, '', '?pay=' + o.id);
              setPlaced(o);
            }} />
          )}
        </div>
      </main>
    </>
  );
}

export default function CheckoutPage() {
  return <Suspense><Checkout /></Suspense>;
}
