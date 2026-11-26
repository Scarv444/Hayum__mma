'use client';
import { setConsent, useConsent } from '@/lib/track';

/** Lets a visitor see and change their analytics choice at any time (used on the Privacy Policy page). */
export default function AnalyticsChoice() {
  const c = useConsent();
  if (c === 'unknown') return null;
  return (
    <div className="legal-choice">
      <p>Your current choice: <b>{c === 'granted' ? 'Analytics allowed' : c === 'denied' ? 'Analytics declined' : 'Not chosen yet'}</b></p>
      <div className="adm-btns" style={{ justifyContent: 'flex-start' }}>
        <button className="btn gold" disabled={c === 'granted'} onClick={() => setConsent('granted')}>Allow analytics</button>
        <button className="btn line" disabled={c === 'denied'} onClick={() => setConsent('denied')}>Decline analytics</button>
      </div>
    </div>
  );
}
