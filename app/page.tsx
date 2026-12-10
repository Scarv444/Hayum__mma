'use client';
import Image from 'next/image';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import About from '@/components/About';
import Athletes from '@/components/Athletes';
import ProductCard from '@/components/ProductCard';
import ReviewForm from '@/components/ReviewForm';
import ReviewShowcase from '@/components/ReviewShowcase';
import { useSearch } from '@/components/SearchContext';
import { getCatalogue, PREORDER_IDS } from '@/lib/catalogue';
import { preOrderURL } from '@/lib/store';

type Sort = 'def' | 'lo' | 'hi';

function Shop() {
  const { items: ITEMS, groups: GROUPS, arrivals } = getCatalogue();
  const params = useSearchParams();
  const catParam = params.get('cat') ?? '';
  const cat = GROUPS[catParam] ? catParam : '';
  const { q } = useSearch();
  const [sort, setSort] = useState<Sort>('def');
  const [menuOpen, setMenuOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = () => setMenuOpen(false);
    document.addEventListener('click', h); return () => document.removeEventListener('click', h);
  }, []);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const seen = new Set<string>();   // colour variants of one design show as a single card (the first matching colour)
    const l = ITEMS.filter((p) => (!cat || p.group === cat) && (p.name + ' ' + p.cat).toLowerCase().includes(needle))
      .filter((p) => { if (!p.family) return true; if (seen.has(p.family)) return false; seen.add(p.family); return true; });
    if (sort === 'lo') l.sort((a, b) => a.price - b.price);
    if (sort === 'hi') l.sort((a, b) => b.price - a.price);
    return l;
  }, [q, cat, sort, ITEMS]);

  const pick = (s: Sort) => setSort(sort === s ? 'def' : s);

  return (
    <>
      <section className="hero" aria-label="Combat apparel">
        <Image className="emblem" src="/brand_assets/Hayum Logo.png" alt="" width={1024} height={1024} sizes="(max-width: 900px) 110vw, 880px" loading="eager" />
        <div>
          <h1 className="wordmark"><Image src="/brand_assets/Hayum Logo_2.png" alt="HAYUM — Combat Sports Apparel" width={715} height={178} sizes="(max-width: 760px) 84vw, 640px" priority /></h1>
          <div className="rule" />
          <p className="sub">Built for fighters, built by fighter, trusted and tested by fighters.</p>
        </div>
      </section>

      <div className="toolwrap" id="shop" ref={wrap}>
        <div className="toolbar">
          <div className="results" style={{ paddingRight: 24 }}>
            <b>{list.length}</b> Products<span style={{ marginLeft: 6, color: 'var(--gold-l)' }}>{cat ? ' · ' + GROUPS[cat] : ''}</span>
          </div>
          <div className="sp" />
          <button className="tb" aria-haspopup="true" aria-expanded={menuOpen} onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}>
            <span>{sort === 'def' ? 'Sort By' : sort === 'lo' ? 'Low to High' : 'High to Low'}</span>
            <svg width="12" height="7" viewBox="0 0 14 8" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M1 1l6 6 6-6" /></svg>
          </button>
        </div>
        <div className="menu" hidden={!menuOpen}>
          <button className={sort === 'lo' ? 'on' : ''} onClick={() => pick('lo')}>Low to High</button>
          <button className={sort === 'hi' ? 'on' : ''} onClick={() => pick('hi')}>High to Low</button>
        </div>
      </div>

      <main>
        <div className="grid">
          {list.length ? list.map((p) => <ProductCard key={p.id} p={p} />)
            : <div className="empty"><h2>No products found</h2><p>Try a different search.</p></div>}
        </div>
      </main>

      <section className="arrivals" id="new-arrivals" aria-labelledby="arrT">
        <div className="arr-head"><p className="eyebrow">Just Landed</p><h2 className="gold-text" id="arrT">New Arrivals</h2><div className="rule" /></div>
        <div className="arr-grid">
          {arrivals.map((a) => (
            <article className="card arr" key={a.id}>
              <div className="tile"><Image src={a.img} alt={a.alt} width={1600} height={893} sizes="(max-width: 760px) 100vw, 50vw" /><span className="tag">ARRIVING SOON</span></div>
              <div className="info"><div className="cat">{a.cat}</div><h3 className="name">{a.name}</h3><span className="soon">Arriving Soon</span>
                {PREORDER_IDS.has(a.id) && <a className="btn gold preorder" href={preOrderURL(a.name)} target="_blank" rel="noopener noreferrer">Pre-order Now</a>}
              </div>
            </article>
          ))}
        </div>
      </section>

      <Athletes />
      <ReviewShowcase />
      <section className="reviews" id="write-review" aria-label="Write a review">
        <div className="rv-in"><ReviewForm products={ITEMS} /></div>
      </section>
      <About />
    </>
  );
}

export default function Page() {
  return <Suspense><Shop /></Suspense>;
}
