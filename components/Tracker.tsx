'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { track, useConsent } from '@/lib/track';

/** Records a `page_view` on the first load and on every client-side route change, once consent is granted. Renders nothing. */
export default function Tracker() {
  const pathname = usePathname();
  const consent = useConsent();
  const last = useRef<string | null>(null);   // last path already reported (also stops the dev double-effect)

  useEffect(() => {
    if (consent !== 'granted') { last.current = null; return; }
    if (last.current === pathname) return;
    last.current = pathname;
    track('page_view', { path: pathname });
  }, [pathname, consent]);

  return null;
}
