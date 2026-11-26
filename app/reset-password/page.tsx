'use client';
import Image from 'next/image';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { updatePassword } from '@/lib/auth';
import { useUser } from '@/lib/store';

/* Reached from the password-reset email: /auth/callback signs the user in, then sends them here. */
export default function ResetPasswordPage() {
  const router = useRouter();
  const { ready, user } = useUser();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'err' | 'ok' | '' }>({ text: '', kind: '' });

  return (
    <main className="authwrap">
      <div className="auth">
        <Image className="emb" src="/brand_assets/Hayum Logo.png" alt="" width={72} height={72} sizes="72px" />
        <h1 className="gold-text" style={{ fontSize: 30 }}>New password</h1>
        {ready && !user ? (
          <p className="lead">This reset link has expired. <a className="alink" href="/login">Request a new one</a>.</p>
        ) : (
          <>
            <p className="lead">Choose a new password for your account.</p>
            <form noValidate onSubmit={async (e) => {
              e.preventDefault(); setBusy(true);
              const r = await updatePassword(password);
              if ('err' in r) setMsg({ text: r.err, kind: 'err' });
              else { setMsg({ text: 'Password updated — taking you to your account…', kind: 'ok' }); setTimeout(() => router.push('/account'), 800); }
              setBusy(false);
            }}>
              <label className="field"><span>New password</span>
                <input type="password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
              <p className={'msg ' + msg.kind} role="alert">{msg.text}</p>
              <button className="btn gold block" type="submit" disabled={busy || !ready}>{busy ? 'Please wait…' : 'Update password'}</button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
