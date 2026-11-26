'use client';
/* Toast, back-to-top button and the "log in" reminder modal. */
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { onToast, setSessionFlag, useSessionFlag, useUser, type ToastMsg } from '@/lib/store';
import { useConsent } from '@/lib/track';

function Toast() {
  const [t, setT] = useState<ToastMsg | null>(null);
  const [show, setShow] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => onToast((m) => {
    setT(m); requestAnimationFrame(() => setShow(true));
    clearTimeout(timer.current); timer.current = setTimeout(() => setShow(false), 3200);
  }), []);
  return (
    <div className={'toast' + (show ? ' show' : '')} role="status">
      {t && <><span>{t.msg}</span>{t.link && <Link href={t.link.href}>{t.link.text}</Link>}</>}
    </div>
  );
}

function ToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const f = () => setShow(scrollY > 700);
    addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f);
  }, []);
  return (
    <button className={'toTop' + (show ? ' show' : '')} aria-label="Back to top" onClick={() => scrollTo({ top: 0, behavior: 'smooth' })}>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M3 12l6-6 6 6" /></svg>
    </button>
  );
}

function Reminder() {
  const path = usePathname();
  const { ready, user } = useUser();
  const reminded = useSessionFlag('hayum.reminded');
  const consent = useConsent();                     // 'unset' = the analytics notice is still on screen
  const [open, setOpen] = useState(false);
  const [vis, setVis] = useState(false);
  const go = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!ready || user || reminded !== false || path === '/login' || consent === 'unset' || consent === 'unknown') return;
    const id = setTimeout(() => { setSessionFlag('hayum.reminded', true); setOpen(true); requestAnimationFrame(() => setVis(true)); }, 1400);
    return () => clearTimeout(id);
  }, [ready, user, reminded, path, consent]);
  useEffect(() => { if (open) go.current?.focus(); }, [open]);

  const close = () => { setVis(false); setTimeout(() => setOpen(false), 350); };
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setVis(false); setTimeout(() => setOpen(false), 350); } };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, [open]);
  // Navigating to the login page (e.g. via the modal's own button) dismisses the reminder.
  useEffect(() => { if (path === '/login') { setOpen(false); setVis(false); } }, [path]);
  if (!open || path === '/login') return null;
  return (
    <div className={'overlay' + (vis ? ' show' : '')} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="rmT">
        <button className="close" aria-label="Close" onClick={close}>×</button>
        <Image className="emb" src="/brand_assets/Hayum Logo.png" alt="" width={84} height={84} sizes="84px" />
        <h2 id="rmT" className="gold-text">Welcome to HAYUM</h2>
        <p>Log in or create an account to save your likes, check out faster and track every order.</p>
        <div className="row"><Link ref={go} className="btn gold" href={`/login?next=${encodeURIComponent(path)}`}>Log in / Sign up</Link></div>
        <button className="later" onClick={close}>Maybe later</button>
      </div>
    </div>
  );
}

export default function Extras() { return <><Toast /><ToTop /><Reminder /></>; }
