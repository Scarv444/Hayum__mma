'use client';
import Image from 'next/image';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { safePath, sendPasswordReset, signInWithEmail, signInWithGoogle, signUpWithEmail, type AuthResult } from '@/lib/auth';
import { useUser } from '@/lib/store';
import { track } from '@/lib/track';

type Mode = 'login' | 'signup' | 'forgot';

const GoogleLogo = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" /><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3.1-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
);

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safePath(params.get('next'));
  const { ready, user } = useUser();
  const [mode, setMode] = useState<Mode>(params.get('mode') === 'signup' ? 'signup' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'err' | 'ok' | '' }>(
    params.get('error') === 'link' ? { text: 'That link has expired or was already used. Please try again.', kind: 'err' } : { text: '', kind: '' },
  );

  useEffect(() => { if (ready && user) router.replace(next); }, [ready, user, next, router]);

  const change = (m: Mode) => { setMode(m); setMsg({ text: '', kind: '' }); };
  const show = (r: AuthResult) => setMsg('err' in r ? { text: r.err, kind: 'err' } : { text: r.message ?? 'Success — taking you in…', kind: 'ok' });

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg({ text: '', kind: '' });
    const r = mode === 'signup' ? await signUpWithEmail(name, email, password, next)
      : mode === 'forgot' ? await sendPasswordReset(email)
      : await signInWithEmail(email, password);
    show(r); setBusy(false);
    /* email sign-up that still needs confirming has no session yet, so AuthProvider can't see it; report it here.
       (A sign-up that logs straight in is reported by AuthProvider instead.) Only the method is sent. */
    if (mode === 'signup' && 'ok' in r && r.message) track('signup', { props: { method: 'email', confirmation_pending: true } });
    /* on success with a session, AuthProvider updates the user and the effect above redirects */
  }
  async function google() {
    setBusy(true); const r = await signInWithGoogle(next);
    if ('err' in r) { show(r); setBusy(false); }
  }

  const titles = { login: 'Welcome back', signup: 'Join HAYUM', forgot: 'Reset password' } as const;
  const leads = {
    login: 'Log in to save your likes and track orders.',
    signup: 'Create your account to check out faster.',
    forgot: 'Enter your email and we’ll send you a reset link.',
  } as const;

  return (
    <main className="authwrap">
      <div className="auth">
        <Image className="emb" src="/brand_assets/Hayum Logo.png" alt="" width={72} height={72} sizes="72px" />
        <h1 className="gold-text" style={{ fontSize: 30 }}>{titles[mode]}</h1>
        <p className="lead">{leads[mode]}</p>

        {mode !== 'forgot' && (
          <>
            <div className="seg" role="tablist">
              <button role="tab" className={mode === 'login' ? 'on' : ''} onClick={() => change('login')}>Log in</button>
              <button role="tab" className={mode === 'signup' ? 'on' : ''} onClick={() => change('signup')}>Sign up</button>
            </div>
            <button type="button" className="gbtn" disabled={busy} onClick={google}><GoogleLogo /><span>Continue with Google</span></button>
            <div className="or"><span>or use email</span></div>
          </>
        )}

        <form noValidate onSubmit={submit}>
          {mode === 'signup' && (
            <label className="field"><span>Full name</span>
              <input autoComplete="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} /></label>
          )}
          <label className="field"><span>Email</span>
            <input type="email" autoComplete="email" placeholder="you@email.com" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {mode !== 'forgot' && (
            <label className="field"><span>Password</span>
              <input type={showPw ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="alink" style={{ marginTop: 8, fontSize: 12 }} aria-pressed={showPw} onClick={() => setShowPw((s) => !s)}>{showPw ? 'Hide password' : 'Show password'}</button></label>
          )}
          <p className={'msg ' + msg.kind} role="alert">{msg.text}</p>
          <button className="btn gold block" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Log in'}
          </button>
        </form>

        <p className="note">
          {mode === 'login' && <><a href="#" className="alink" onClick={(e) => { e.preventDefault(); change('forgot'); }}>Forgot your password?</a></>}
          {mode === 'forgot' && <a href="#" className="alink" onClick={(e) => { e.preventDefault(); change('login'); }}>Back to log in</a>}
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
