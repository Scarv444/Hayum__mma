'use client';
import { useEffect, useState } from 'react';
import { setConsent, useConsent } from '@/lib/track';

/** Small, non-blocking analytics notice. Shown until the visitor chooses; the choice is remembered. */
export default function ConsentNotice() {
  const consent = useConsent();
  const [vis, setVis] = useState(false);
  const open = consent === 'unset';

  useEffect(() => {
    if (!open) { setVis(false); return; }
    const id = requestAnimationFrame(() => setVis(true));
    return () => cancelAnimationFrame(id);
  }, [open]);

  if (!open) return null;
  return (
    <div className={'consent' + (vis ? ' show' : '')} role="region" aria-label="Analytics preferences">
      <p>
        We use anonymous analytics (pages viewed, products you look at, items added to your cart) to improve HAYUM.
        We never collect passwords or payment details. You can decline and shop as normal. <a href="/privacy" style={{ color: 'var(--gold-l)', textDecoration: 'underline' }}>Privacy Policy</a>
      </p>
      <div className="row">
        <button type="button" className="yes" onClick={() => setConsent('granted')}>Accept</button>
        <button type="button" className="no" onClick={() => setConsent('denied')}>Decline</button>
      </div>
    </div>
  );
}
