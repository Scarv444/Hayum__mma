'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { getItems, cartCount, useCart, useLikes, useUser } from '@/lib/store';
import { useSearch } from './SearchContext';
import { track, useConsent } from '@/lib/track';

const cnt = (g: string) => getItems().filter((p) => p.group === g).length;

function HeaderInner() {
  const path = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useUser();
  const likes = useLikes();
  const cart = useCart();
  const { q, setQ } = useSearch();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [inArrivals, setInArrivals] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const onShop = path === '/';
  const cat = onShop ? params.get('cat') ?? '' : '';
  const nCart = cartCount(cart);
  const initialQ = params.get('q');

  /* open search with ?q= coming from another page */
  useEffect(() => {
    if (onShop && initialQ) { setQ(initialQ); setSearch(true); }
  }, [onShop, initialQ, setQ]);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setSearch(false); setQ(''); } };
    document.addEventListener('click', h); addEventListener('keydown', k);
    return () => { document.removeEventListener('click', h); removeEventListener('keydown', k); };
  }, [setQ]);

  /* highlight "New Arrival" while that section is on screen */
  useEffect(() => {
    const el = onShop ? document.getElementById('new-arrivals') : null;
    if (!el) { setInArrivals(false); return; }
    const io = new IntersectionObserver((es) => setInArrivals(es[0].isIntersecting), { rootMargin: '-35% 0px -35% 0px' });
    io.observe(el); return () => io.disconnect();
  }, [onShop]);

  /* search event: only after the shopper stops typing for a moment, only real queries (2+ chars), and never the same
     query twice in a row (also covers re-renders, route changes and the dev double-effect). Waits for consent. */
  const consent = useConsent();
  const lastSearch = useRef('');
  useEffect(() => {
    const term = q.trim().toLowerCase().slice(0, 80);
    if (term.length < 2) { lastSearch.current = ''; return; }
    if (consent !== 'granted' || term === lastSearch.current) return;
    const id = setTimeout(() => {
      lastSearch.current = term;
      track('search', { props: { query: term, length: term.length } });
    }, 900);
    return () => clearTimeout(id);
  }, [q, consent]);

  const closeSearch = () => { setSearch(false); setQ(''); };
  const toggleSearch = () => { if (search) closeSearch(); else { setSearch(true); setTimeout(() => input.current?.focus(), 200); } };
  const goShop = (e: React.MouseEvent, c: string) => {
    if (!onShop) return;
    e.preventDefault(); setMenu(false);
    router.replace(c ? `/?cat=${c}` : '/', { scroll: false });
    document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' });
  };
  const goNew = (e: React.MouseEvent) => {
    if (!onShop) return;
    e.preventDefault(); document.getElementById('new-arrivals')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <header className="site">
      <Link className="logo" href="/" aria-label="HAYUM home"><Image src="/brand_assets/Hayum H.png" alt="HAYUM" width={388} height={444} sizes="48px" priority /></Link>
      <nav className="main" aria-label="Primary">
        <Link href="/#shop" className={onShop && !inArrivals && !cat ? 'on' : ''} onClick={(e) => goShop(e, '')}>All</Link>
        <div className={'has-menu' + (menu ? ' open' : '')} ref={menuRef}>
          <a href="/#shop" aria-haspopup="true" className={onShop && !inArrivals && cat ? 'on' : ''} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setMenu(!menu); }}>
            Product<svg width="10" height="6" viewBox="0 0 14 8" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M1 1l6 6 6-6" /></svg>
          </a>
          <div className="mega">
            <Link href="/?cat=gloves#shop" className={cat === 'gloves' ? 'on' : ''} onClick={(e) => goShop(e, 'gloves')}>Gloves<small>{cnt('gloves')}</small></Link>
            <Link href="/?cat=tees#shop" className={cat === 'tees' ? 'on' : ''} onClick={(e) => goShop(e, 'tees')}>T-Shirts<small>{cnt('tees')}</small></Link>
          </div>
        </div>
        <Link href="/#new-arrivals" className={inArrivals ? 'on' : ''} onClick={goNew}>New Arrival</Link>
      </nav>
      <div className="icons">
        <button aria-label="Search" aria-expanded={search} onClick={toggleSearch}>
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="14" cy="14" r="9" /><path d="M21 21l8 8" strokeLinecap="round" /></svg>
        </button>
        <Link href="/wishlist" aria-label="Your likes">
          <svg width="26" height="24" viewBox="0 0 24 22" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M12 20S2 13.6 2 7.3C2 4.4 4.3 2.3 7 2.3c2 0 3.8 1.1 5 3 1.2-1.9 3-3 5-3 2.7 0 5 2.1 5 5C22 13.6 12 20 12 20z" /></svg>
          <span className="count" hidden={likes.length < 1}>{likes.length}</span>
        </Link>
        <Link href="/cart" aria-label="Your cart">
          <svg width="24" height="26" viewBox="0 0 24 26" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M4 9h16l1 14H3z" strokeLinejoin="round" /><path d="M8 9V6a4 4 0 018 0v3" /></svg>
          <span className="count" hidden={nCart < 1}>{nCart}</span>
        </Link>
        {user?.admin && (
          <Link href="/admin" aria-label="Admin: manage orders" title="Admin">
            <svg width="24" height="26" viewBox="0 0 24 26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 2l8 3v7c0 5-3.4 9.2-8 11-4.6-1.8-8-6-8-11V5z" /><path d="M8.5 12.5l2.4 2.4 4.6-4.8" strokeLinecap="round" /></svg>
          </Link>
        )}
        <Link href={user ? '/account' : '/login'} aria-label={user ? 'Your account' : 'Log in'}>
          {user ? <span className="avatar">{user.name.trim()[0].toUpperCase()}</span>
            : <svg width="24" height="24" viewBox="0 0 32 32" fill="currentColor"><circle cx="16" cy="10" r="6" /><path d="M4 29c0-7 5.4-11 12-11s12 4 12 11z" /></svg>}
        </Link>
      </div>
      <div className={'search' + (search ? ' open' : '')}>
        <form role="search" onSubmit={(e) => {
          e.preventDefault();
          if (onShop) document.getElementById('shop')?.scrollIntoView();
          else router.push('/?q=' + encodeURIComponent(q.trim()) + '#shop');
        }}>
          <input ref={input} type="search" placeholder="Search gloves, tees, fighters…" aria-label="Search products" autoComplete="off"
            value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className="x" onClick={closeSearch}>Close</button>
        </form>
      </div>
    </header>
  );
}

export default function Header() {
  return <Suspense fallback={<header className="site" />}><HeaderInner /></Suspense>;
}
