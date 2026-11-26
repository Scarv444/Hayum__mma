'use client';
import { useEffect, type ReactNode } from 'react';
import type { User as SbUser } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { setAuthUser, type User } from '@/lib/store';
import { getConsent, track } from '@/lib/track';

const toUser = (u: SbUser | undefined | null): User | null => {
  if (!u?.email) return null;
  const m = u.user_metadata ?? {};
  const name = String(m.name || m.full_name || u.email.split('@')[0]).trim() || 'Member';
  return { id: u.id, email: u.email, name, created: u.created_at, provider: u.app_metadata?.provider ?? 'email',
    admin: u.app_metadata?.role === 'admin' };   /* only used to show the Admin link; the database re-checks admin on every action */
};

/* login / signup analytics. Auth events also fire on page load and tab refocus, so a "fresh sign-in" is defined by the
   account's own last_sign_in_at: it must be recent, and we remember the last one reported so it is never counted twice.
   A brand-new account (created ~ when it first signed in) is a `signup`, anything else a `login`.
   Only the sign-in method is sent — no email, name or user id. Nothing is stored or sent without analytics consent. */
const SEEN_KEY = 'hayum.auth-seen', FRESH_MS = 10 * 60 * 1000, NEW_ACCOUNT_MS = 60 * 1000;
function trackSignIn(user: SbUser | undefined | null) {
  try {
    if (!user?.last_sign_in_at || getConsent() !== 'granted') return;
    const at = Date.parse(user.last_sign_in_at);
    if (!(Date.now() - at < FRESH_MS)) return;                       // an old session being restored, not a sign-in
    if (window.localStorage.getItem(SEEN_KEY) === user.last_sign_in_at) return;
    window.localStorage.setItem(SEEN_KEY, user.last_sign_in_at);
    const isNew = Math.abs(at - Date.parse(user.created_at)) < NEW_ACCOUNT_MS;
    const method = String(user.app_metadata?.provider ?? 'email').slice(0, 30);
    setTimeout(() => track(isNew ? 'signup' : 'login', { props: { method } }), 0);   // never call Supabase inside the auth callback
  } catch { /* analytics must never affect sign-in */ }
}

/** Mirrors the Supabase session into the app's user state (INITIAL_SESSION fires once on load). */
export default function AuthProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const { data } = createClient().auth.onAuthStateChange((event, session) => {
      setAuthUser(toUser(session?.user));
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') trackSignIn(session?.user);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return <>{children}</>;
}
