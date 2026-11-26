'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import ProductCard from '@/components/ProductCard';
import { byId, useLikes, useUser, type Item } from '@/lib/store';

export default function WishlistPage() {
  const likes = useLikes();
  const { ready } = useUser();
  /* keep a just-unliked card on screen briefly so the heart animation can finish */
  const [shown, setShown] = useState<string[]>(likes);
  useEffect(() => {
    const id = setTimeout(() => setShown(likes), 250);
    return () => clearTimeout(id);
  }, [likes]);
  const items = shown.map(byId).filter(Boolean) as Item[];

  return (
    <>
      <div className="pagehead">
        <p className="eyebrow">Wishlist</p><h1 className="gold-text">Your Likes</h1>
        <p>{!ready ? ' ' : items.length ? `${items.length} saved product${items.length > 1 ? 's' : ''}` : 'Products you like will appear here'}</p>
      </div>
      <main>
        <div className="grid" style={{ minHeight: '40vh' }}>
          {!ready ? null : items.length ? items.map((p) => <ProductCard key={p.id} p={p} btn="Add to Cart" />)
            : <div className="empty"><h2>No likes yet</h2><p>Tap the heart on any product to save it here.</p><Link className="btn gold" href="/#shop">Browse products</Link></div>}
        </div>
      </main>
    </>
  );
}
