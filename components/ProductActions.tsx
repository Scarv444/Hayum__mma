'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { addToCart, byId, onlySize, toast, toggleLike, useLikes, type Size } from '@/lib/store';
import { track, useConsent } from '@/lib/track';

export default function ProductActions({ id, name, soldOut, sizes, sizeName }: { id: string; name: string; soldOut: boolean; sizes: Size[]; sizeName: string }) {
  const liked = useLikes().includes(id);
  const [added, setAdded] = useState(false);
  const single = onlySize({ sizes });                 // '' = no sizes, a label = just one, null = shopper must choose
  const [picked, setPicked] = useState('');
  const [err, setErr] = useState('');
  const size = single ?? picked;

  /* product_view: once per visit to this product page (the ref also covers re-renders and the dev double-effect;
     it waits for consent, so accepting the notice on this page still records the view). */
  const consent = useConsent();
  const viewed = useRef<string | null>(null);
  useEffect(() => {
    if (consent !== 'granted' || viewed.current === id) return;
    viewed.current = id;
    const p = byId(id);
    track('product_view', { productId: id, props: { name, price: p?.price ?? null, category: p?.group ?? null, sold_out: soldOut } });
  }, [consent, id, name, soldOut]);

  return (
    <div className="pd-actions">
      {single === null && (
        <div className="pd-sizes" role="radiogroup" aria-label={'Select ' + sizeName.toLowerCase()}>
          <div className="lbl"><span>Select {sizeName.toLowerCase()}</span><b>{picked}</b></div>
          <div className="opts">
            {sizes.map((s) => (
              <button key={s.label} type="button" role="radio" className="opt" aria-checked={picked === s.label} disabled={s.stock === 0}
                onClick={() => { setPicked(s.label); setErr(''); }}>{s.label}</button>
            ))}
          </div>
          <p className="err" role="alert">{err}</p>
        </div>
      )}
      <button className="btn gold" disabled={soldOut} onClick={() => {
        if (!size && single === null) { setErr('Please select a ' + sizeName.toLowerCase() + ' first.'); return; }
        if (!addToCart(id, 1, size)) return;                 // it already said why (out of stock / only N available)
        setAdded(true); setTimeout(() => setAdded(false), 1400);
        toast(name + (size ? ' (' + size + ')' : '') + ' added to cart', { href: '/cart', text: 'View cart' });
      }}>{soldOut ? 'Out of Stock' : added ? 'Added ✓' : 'Add to Cart'}</button>
      <button className={'btn line pd-like' + (liked ? ' on' : '')} aria-pressed={liked} onClick={() => {
        const on = toggleLike(id);
        toast(on ? 'Added to your likes' : 'Removed from your likes', on ? { href: '/wishlist', text: 'View likes' } : undefined);
      }}>{liked ? '♥ Liked' : '♡ Add to Likes'}</button>
      <Link className="pd-cartlink" href="/cart">Go to cart →</Link>
    </div>
  );
}
