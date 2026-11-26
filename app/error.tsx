'use client';
import Link from 'next/link';
import { useEffect } from 'react';

/* Shown when a page crashes unexpectedly, instead of a blank screen. The details stay in the browser console / server log. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('[page error]', error.digest ?? '', error.message); }, [error]);
  return (
    <>
      <div className="pagehead"><p className="eyebrow">Something went wrong</p><h1 className="gold-text">We hit a snag</h1><p>Please try again. If it keeps happening, message us on WhatsApp.</p></div>
      <main><div className="wrap">
        <div className="lost">
          <button className="btn gold" onClick={reset}>Try again</button>
          <Link className="btn line" href="/">Back to the shop</Link>
        </div>
      </div></main>
    </>
  );
}
