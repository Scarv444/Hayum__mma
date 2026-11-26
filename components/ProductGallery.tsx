'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

type Img = { url: string; alt: string };

/** Product photos in a swipeable strip with small left/right arrows and dots (touch swipe, trackpad, arrows or keyboard). */
export default function ProductGallery({ images, tag }: { images: Img[]; tag?: string | null }) {
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const n = images.length;

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setI(Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / el.clientWidth))));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [n]);

  const go = (to: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(n - 1, to)) * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <div className="pd-gallery" role="region" aria-roledescription="carousel" aria-label="Product photos">
      <div className="pd-track" ref={track} tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1); } }}>
        {images.map((im, k) => (
          <div className="pd-slide" key={im.url} role="group" aria-roledescription="slide" aria-label={`${k + 1} of ${n}`}>
            <Image src={im.url} alt={im.alt} width={1000} height={1250} sizes="(max-width: 900px) 100vw, 640px" priority={k === 0} draggable={false} />
          </div>
        ))}
      </div>
      {tag && <span className="tag">{tag}</span>}
      {n > 1 && (
        <>
          <button type="button" className="pd-arrow prev" aria-label="Previous photo" disabled={i === 0} onClick={() => go(i - 1)}>
            <svg width="9" height="16" viewBox="0 0 9 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7.5 1.5L1.5 8l6 6.5" /></svg>
          </button>
          <button type="button" className="pd-arrow next" aria-label="Next photo" disabled={i === n - 1} onClick={() => go(i + 1)}>
            <svg width="9" height="16" viewBox="0 0 9 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1.5 1.5l6 6.5-6 6.5" /></svg>
          </button>
          <div className="pd-dots">
            {images.map((im, k) => <button key={im.url} type="button" aria-label={`Show photo ${k + 1}`} aria-current={k === i} className={k === i ? 'on' : ''} onClick={() => go(k)} />)}
          </div>
        </>
      )}
    </div>
  );
}
