'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Stars } from '@/components/ReviewList';
import { getCatalogue } from '@/lib/catalogue';
import { SHOWCASE_MIN_RATING, mediaUrl, pickBest, type Review } from '@/lib/reviews';

type Shown = Review & { product_id: string };
const EVERY_MS = 4000;

/** Sliding showcase of the best reviews. They are chosen automatically: see pickBest in lib/reviews.ts. */
export default function ReviewShowcase() {
  const [rows, setRows] = useState<Shown[] | null>(null);
  const [slides, setSlides] = useState(false);          // true only when the cards do not all fit on screen
  const track = useRef<HTMLDivElement>(null);
  const held = useRef(false);                            // the visitor is looking: do not move
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const { items } = getCatalogue();

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const { data } = await createClient().from('reviews')
          .select('id,product_id,rating,body,display_name,created_at,review_media(kind,path)')
          .eq('status', 'approved').gte('rating', SHOWCASE_MIN_RATING)
          .order('rating', { ascending: false }).order('created_at', { ascending: false }).limit(60);
        if (live) setRows(pickBest((data ?? []) as unknown as Shown[]));
      } catch { if (live) setRows([]); }
    };
    void load();
    window.addEventListener('review-posted', load);
    return () => { live = false; window.removeEventListener('review-posted', load); };
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => setSlides(el.scrollWidth > el.clientWidth + 4);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [rows]);

  /* one card forward (or back), wrapping around at either end */
  const move = (dir: 1 | -1) => {
    const el = track.current;
    const card = el?.firstElementChild as HTMLElement | null;
    if (!el || !card) return;
    const step = card.offsetWidth + parseFloat(getComputedStyle(el).columnGap || '0');
    const max = el.scrollWidth - el.clientWidth;
    const to = dir > 0 && el.scrollLeft >= max - 4 ? 0 : dir < 0 && el.scrollLeft <= 4 ? max : el.scrollLeft + dir * step;
    el.scrollTo({ left: to, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!slides || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      const playing = Array.from(track.current?.querySelectorAll('video') ?? []).some((v) => !v.paused);
      if (!held.current && !playing && !document.hidden) move(1);
    }, EVERY_MS);
    return () => clearInterval(t);
  }, [slides]);

  const hold = () => { held.current = true; };
  const release = () => { held.current = false; };

  return (
    <section className="showcase" id="reviews" aria-labelledby="scT">
      <div className="arr-head"><p className="eyebrow">What fighters say</p><h2 className="gold-text" id="scT">Best Reviews</h2><div className="rule" /></div>
      {rows && !rows.length && <p className="rv-empty">No reviews yet. Be the first to write one.</p>}
      {!!rows?.length && (
        <div onPointerEnter={hold} onPointerLeave={release} onPointerCancel={release} onFocus={hold} onBlur={release}>
          <div className="sc-track" ref={track}>
            {rows.map((r) => {
              const p = items.find((i) => i.id === r.product_id);
              const m = r.review_media?.find((x) => x.kind === 'image') ?? r.review_media?.[0];
              return (
                <article className="rv sc-card" key={r.id}>
                  {m && (m.kind === 'image'
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img className="sc-media" src={mediaUrl(base, m.path)} alt="Photo from a customer review" loading="lazy" />
                    : <video className="sc-media" controls playsInline preload="metadata" src={mediaUrl(base, m.path) + '#t=0.1'} aria-label="Video from a customer review" />)}
                  <Stars value={r.rating} />
                  <p>{r.body}</p>
                  <div className="sc-by">
                    <span className="rv-who">{r.display_name}</span>
                    {p && <Link href={`/product/${p.slug}`}>{p.name}</Link>}
                  </div>
                </article>
              );
            })}
          </div>
          {slides && (
            <div className="sc-nav">
              <button type="button" aria-label="Previous reviews" onClick={() => move(-1)}>‹</button>
              <button type="button" aria-label="Next reviews" onClick={() => move(1)}>›</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
