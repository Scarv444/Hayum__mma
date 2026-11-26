'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

type Img = { url: string; alt: string };

/** The photo area of a shop card: swipe (or use the small arrows) to see the product's other photos. Tapping a photo opens the product page. */
export default function CardSlider({ images, href, label }: { images: Img[]; href: string; label: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const n = images.length;

  useEffect(() => {
    const el = track.current;
    if (!el || n < 2) return;
    const onScroll = () => setI(Math.max(0, Math.min(n - 1, Math.round(el.scrollLeft / el.clientWidth))));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [n]);

  const go = (to: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(n - 1, to)) * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <>
      <div className="cs-track" ref={track}>
        {images.map((im, k) => (
          <Link key={im.url} href={href} className="cs-slide" aria-label={k === 0 ? `View ${label}` : undefined} tabIndex={-1} draggable={false}>
            <Image src={im.url} alt={k === 0 ? im.alt : ''} width={941} height={1672} sizes="(max-width: 700px) 50vw, (max-width: 1180px) 33vw, (max-width: 1280px) 25vw, 20vw" draggable={false} />
          </Link>
        ))}
      </div>
      {n > 1 && (
        <>
          <button type="button" className="cs-arrow prev" aria-label="Previous photo" disabled={i === 0} onClick={() => go(i - 1)}>
            <svg width="8" height="14" viewBox="0 0 9 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7.5 1.5L1.5 8l6 6.5" /></svg>
          </button>
          <button type="button" className="cs-arrow next" aria-label="Next photo" disabled={i === n - 1} onClick={() => go(i + 1)}>
            <svg width="8" height="14" viewBox="0 0 9 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1.5 1.5l6 6.5-6 6.5" /></svg>
          </button>
          <div className="cs-dots" aria-hidden="true">{images.map((im, k) => <i key={im.url} className={k === i ? 'on' : ''} />)}</div>
        </>
      )}
    </>
  );
}
