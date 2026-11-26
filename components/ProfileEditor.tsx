'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { updatePassword } from '@/lib/auth';
import { CONTACT_NUMBER } from '@/lib/site';
import { toast, type User } from '@/lib/store';

type Note = { ok: boolean; text: string } | null;
const PHONE = /^\+?\d{7,15}$/;

/** Profile tab extras: change name / phone, change password (email accounts), and ask for the account to be deleted. */
export default function ProfileEditor({ u }: { u: User }) {
  const [name, setName] = useState(u.name);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  /* the saved phone number (Row Level Security: only the customer's own profile can be read) */
  useEffect(() => {
    let live = true;
    createClient().from('profiles').select('phone').eq('id', u.id).maybeSingle().then(({ data }) => {
      if (live && data?.phone) setPhone(data.phone);
    });
    return () => { live = false; };
  }, [u.id]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const n = name.trim(), p = phone.replace(/[\s-]/g, '');
    if (n.length < 2 || n.length > 100) { setNote({ ok: false, text: 'Please enter your name (2 to 100 characters).' }); return; }
    if (p && !PHONE.test(p)) { setNote({ ok: false, text: 'Enter a valid phone number, or leave it empty.' }); return; }
    setBusy(true); setNote(null);
    const sb = createClient();
    const a = await sb.auth.updateUser({ data: { name: n } });                       // the name shown across the site
    const b = await sb.from('profiles').update({ name: n, phone: p || null }).eq('id', u.id);   // own row only: the database enforces it
    setBusy(false);
    if (a.error || b.error) { setNote({ ok: false, text: 'We could not save your changes. Please try again.' }); return; }
    setNote({ ok: true, text: 'Saved.' }); toast('Profile updated');
  }

  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwNote, setPwNote] = useState<Note>(null);
  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pwBusy) return;
    if (pw.length < 8) { setPwNote({ ok: false, text: 'Password must be at least 8 characters.' }); return; }
    if (pw !== pw2) { setPwNote({ ok: false, text: 'The two passwords do not match.' }); return; }
    setPwBusy(true); setPwNote(null);
    const r = await updatePassword(pw);
    setPwBusy(false);
    if ('err' in r) { setPwNote({ ok: false, text: r.err }); return; }
    setPw(''); setPw2(''); setPwNote({ ok: true, text: 'Password changed.' });
  }

  const deleteMsg = encodeURIComponent(`Hello HAYUM, please delete my account. My account email is ${u.email}.`);

  return (
    <>
      <form className="trackbox" style={{ marginTop: 24 }} onSubmit={saveProfile} noValidate>
        <h3 className="adm-sub" style={{ marginBottom: 16 }}>Edit your details</h3>
        <label className="field"><span>Full name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" /></label>
        <label className="field"><span>Phone number <i>(optional)</i></span><input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} type="tel" inputMode="tel" autoComplete="tel" /></label>
        <p className={'msg ' + (note?.ok ? 'ok' : 'err')} role="status">{note?.text}</p>
        <button className="btn gold" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>

      {u.provider === 'email' && (
        <form className="trackbox" style={{ marginTop: 24 }} onSubmit={savePassword} noValidate>
          <h3 className="adm-sub" style={{ marginBottom: 16 }}>Change password</h3>
          <label className="field"><span>New password</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" /></label>
          <label className="field"><span>Confirm new password</span><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
          <p className={'msg ' + (pwNote?.ok ? 'ok' : 'err')} role="status">{pwNote?.text}</p>
          <button className="btn gold" type="submit" disabled={pwBusy}>{pwBusy ? 'Saving…' : 'Change password'}</button>
        </form>
      )}

      <div className="trackbox" style={{ marginTop: 24 }}>
        <h3 className="adm-sub" style={{ marginBottom: 10 }}>Delete my account</h3>
        <p style={{ fontSize: 14, color: 'var(--mute)', lineHeight: 1.7, marginBottom: 16 }}>
          To have your account and personal details deleted, message us and we will do it. Order records may have to be kept for legal and accounting reasons.
          See our <a href="/privacy" style={{ color: 'var(--gold-l)', textDecoration: 'underline' }}>Privacy Policy</a>.
        </p>
        <a className="btn line" href={`https://wa.me/${CONTACT_NUMBER}?text=${deleteMsg}`} target="_blank" rel="noopener noreferrer">Request deletion on WhatsApp</a>
      </div>
    </>
  );
}
