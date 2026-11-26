'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { DELIVERY, byId, cartCount, fmt, maxQty, pct, setQty, totals, useCart, useUser } from '@/lib/store';
import { track, useConsent } from '@/lib/track';

export default function CartPage() {
  const router = useRouter();
  const cart = useCart();
  const { ready, user } = useUser();
  const n = cartCount(cart);
  const t = totals(cart);
  /* lines the shop can no longer fill (sold out, or more than is in stock): they must be fixed before ordering */
  const problem = (id: string, size: string, qty: number) => {
    const max = maxQty(byId(id), size);
    return max === 0 ? 'Out of stock — please remove this item to continue.' : qty > max ? `Only ${max} available — please reduce the quantity.` : '';
  };
  const blocked = cart.some((i) => problem(i.id, i.size ?? '', i.qty));

  /* view_cart: once per visit, after the cart has loaded (so the numbers are real) and consent is granted */
  const consent = useConsent();
  const viewed = useRef(false);
  useEffect(() => {
    if (!ready || consent !== 'granted' || viewed.current) return;
    viewed.current = true;
    track('view_cart', { props: { item_count: n, distinct_items: cart.length, value: t.total } });
  }, [ready, consent, n, cart.length, t.total]);

  return (
    <>
      <div className="pagehead">
        <p className="eyebrow">Shopping Bag</p><h1 className="gold-text">Your Cart</h1>
        <p>{!ready ? ' ' : cart.length ? `${n} item${n > 1 ? 's' : ''}` : 'Nothing here yet'}</p>
      </div>
      <main>
        <div className="wrap">
          {!ready ? null : !cart.length ? (
            <div className="empty"><h2>Your cart is empty</h2><p>Add a pair of gloves or a graphic tee to get started.</p><Link className="btn gold" href="/#shop">Continue shopping</Link></div>
          ) : (
            <div className="cart">
              <div>
                {cart.map((i) => {
                  const p = byId(i.id)!;
                  const bad = problem(i.id, i.size ?? '', i.qty);
                  return (
                    <div className="line-item" key={p.id + '|' + (i.size ?? '')}>
                      <Link className="th" href={`/product/${p.slug}`}><Image src={p.img} alt={p.name} width={120} height={160} sizes="120px" /></Link>
                      <div>
                        <div className="cat">{p.cat}</div><h3>{p.name}</h3>
                        {i.size && <div className="cat">Size: {i.size}</div>}
                        <div className="price">{fmt(p.price)}<s>{fmt(p.mrp)}</s><span className="off">{pct(p)}% OFF</span></div>
                        <div className="qty">
                          <button aria-label="Decrease quantity" onClick={() => setQty(p.id, i.size ?? '', i.qty - 1)}>−</button>
                          <output aria-live="polite">{i.qty}</output>
                          <button aria-label="Increase quantity" disabled={i.qty >= maxQty(p, i.size ?? '')} onClick={() => setQty(p.id, i.size ?? '', i.qty + 1)}>+</button>
                        </div>
                        {bad && <p className="oos" role="alert">{bad}</p>}
                      </div>
                      <div className="line-side"><b>{fmt(p.price * i.qty)}</b><button className="rm" onClick={() => setQty(p.id, i.size ?? '', 0)}>Remove</button></div>
                    </div>
                  );
                })}
              </div>
              <aside className="summary">
                <h2>Order Summary</h2>
                <div className="sum-row"><span>Subtotal (MRP)</span><span>{fmt(t.mrp)}</span></div>
                <div className="sum-row save"><span>Discount</span><span>− {fmt(t.save)}</span></div>
                <div className="sum-row"><span>Delivery charge</span><span>{fmt(DELIVERY)}</span></div>
                <div className="sum-row total"><span>Total</span><span>{fmt(t.total + DELIVERY)}</span></div>
                <button className="btn gold block" disabled={blocked} onClick={() => router.push(user ? '/checkout' : '/login?next=/checkout')}>
                  {user ? 'Place Order' : 'Log in to Place Order'}
                </button>
                {blocked && <p className="oos" role="alert" style={{ marginBottom: 12 }}>Some items are out of stock or above the quantity we have. Fix the lines marked above to continue.</p>}
                <small>{user ? 'Next, you’ll enter your delivery details and send your order on WhatsApp.' : 'You need to be logged in to place an order.'}</small>
              </aside>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
