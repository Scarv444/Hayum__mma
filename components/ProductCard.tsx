'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import CardSlider from './CardSlider';
import ColorSwatches from './ColorSwatches';
import { useState } from 'react';
import { addToCart, fmt, onlySize, pct, toast, toggleLike, useLikes, type Item } from '@/lib/store';
import { STOCK_LABEL, displayName, isOut, itemStatus, variantsOf, type StockStatus } from '@/lib/catalogue';

export default function ProductCard({ p, btn = 'Quick Add' }: { p: Item; btn?: string }) {
  const router = useRouter();
  const variants = variantsOf(p);                     // colour options; the card shows the first, the dots/Select colour lead to the rest
  const out = variants.every(isOut);                   // every colour is out of stock
  /* status shown under the price: out only when every colour is out; low only when every colour still on sale is low */
  const live = variants.filter((v) => !isOut(v));
  const status: StockStatus = out ? 'out' : live.every((v) => itemStatus(v) === 'low') ? 'low' : 'in';
  const size = onlySize(p);                          // null = more than one size, so Quick Add becomes "Select size"
  const liked = useLikes().includes(p.id);
  const [added, setAdded] = useState(false);
  return (
    <article className="card" id={p.id}>
      <div className="tile">
        <CardSlider images={p.images} href={`/product/${p.slug}`} label={p.name} />
        {p.tag && <span className="tag">{p.tag}</span>}
        <button className={'heart' + (liked ? ' on' : '')} aria-pressed={liked} aria-label={`${liked ? 'Remove from' : 'Add to'} wishlist: ${p.name}`}
          onClick={() => {
            const on = toggleLike(p.id);
            toast(on ? 'Added to your likes' : 'Removed from your likes', on ? { href: '/wishlist', text: 'View likes' } : undefined);
          }}>
          <svg viewBox="0 0 24 22" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 20S2 13.6 2 7.3C2 4.4 4.3 2.3 7 2.3c2 0 3.8 1.1 5 3 1.2-1.9 3-3 5-3 2.7 0 5 2.1 5 5C22 13.6 12 20 12 20z" /></svg>
        </button>
        <button className="quick" disabled={out} onClick={() => {
          if (size === null || variants.length > 1) { router.push(`/product/${p.slug}`); return; }       // several sizes or colours: choose on the product page
          if (!addToCart(p.id, 1, size)) return;                 // it already said why (out of stock / only N available)
          setAdded(true); setTimeout(() => setAdded(false), 1400);
          toast(p.name + ' added to cart', { href: '/cart', text: 'View cart' });
        }}>{out ? 'Out of Stock' : added ? 'Added ✓' : variants.length > 1 ? 'Select colour' : size === null ? 'Select size' : btn}</button>
      </div>
      <div className="info">
        <div className="cat">{p.cat}</div>
        <Link href={`/product/${p.slug}`} className="name">{displayName(p)}</Link>
        <ColorSwatches variants={variants} current={p.id} compact />
        <div className="price">{fmt(p.price)}<s>{fmt(p.mrp)}</s><span className="off">{pct(p)}% OFF</span></div>
        <p className={'stk ' + status}>{STOCK_LABEL[status]}</p>
      </div>
    </article>
  );
}
