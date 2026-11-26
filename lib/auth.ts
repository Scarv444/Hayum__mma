'use client';
import { createClient } from '@/lib/supabase/client';

export type AuthResult = { ok: true; message?: string } | { err: string };

const friendly = (m: string) =>
  /invalid login credentials/i.test(m) ? 'Wrong email or password.'
  : /email not confirmed/i.test(m) ? 'Please confirm your email first. Check your inbox for the link we sent.'
  : /already registered|already been registered/i.test(m) ? 'An account with this email already exists. Please log in.'
  : /rate limit|too many/i.test(m) ? 'Too many attempts. Please wait a minute and try again.'
  : m;

const origin = () => window.location.origin;
/** Only same-site paths are allowed as post-login destinations. */
export const safePath = (raw: string | null | undefined, fallback = '/account') =>
  raw && /^\/(?!\/)[\w\-/]*(\?[\w=&%-]*)?(#[\w-]*)?$/.test(raw) && !raw.startsWith('/login') ? raw : fallback;

export async function signInWithGoogle(next: string): Promise<AuthResult> {
  const { error } = await createClient().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${origin()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  return error ? { err: friendly(error.message) } : { ok: true };
}

export async function signUpWithEmail(name: string, email: string, password: string, next: string): Promise<AuthResult> {
  name = name.trim(); email = email.trim().toLowerCase();
  if (name.length < 2) return { err: 'Please enter your name.' };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { err: 'Please enter a valid email address.' };
  if (password.length < 8) return { err: 'Password must be at least 8 characters.' };
  const { data, error } = await createClient().auth.signUp({
    email, password,
    options: { data: { name }, emailRedirectTo: `${origin()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error) return { err: friendly(error.message) };
  /* Supabase returns an empty identities list (and no error) when the email is already registered. */
  if (data.user && data.user.identities?.length === 0) return { err: 'An account with this email already exists. Please log in.' };
  return data.session ? { ok: true } : { ok: true, message: 'Almost there — we sent a confirmation link to your email. Open it to finish creating your account.' };
}

export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  email = email.trim().toLowerCase();
  if (!email || !password) return { err: 'Enter your email and password.' };
  const { error } = await createClient().auth.signInWithPassword({ email, password });
  return error ? { err: friendly(error.message) } : { ok: true };
}

export async function sendPasswordReset(email: string): Promise<AuthResult> {
  email = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { err: 'Enter the email you signed up with.' };
  const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${origin()}/auth/callback?next=/reset-password` });
  return error ? { err: friendly(error.message) } : { ok: true, message: 'If an account exists for that email, a reset link is on its way.' };
}

export async function updatePassword(password: string): Promise<AuthResult> {
  if (password.length < 8) return { err: 'Password must be at least 8 characters.' };
  const { error } = await createClient().auth.updateUser({ password });
  return error ? { err: friendly(error.message) } : { ok: true };
}
