'use client';
import { useEffect, useMemo, useState } from 'react';
import { toast } from '@/lib/store';
import { fetchAdminReviews, moderateReview, stamp, type AdminReview } from '@/lib/admin';
import { mediaUrl, wordCount } from '@/lib/reviews';

type Tab = 'pending' | 'approved' | 'rejected';
const TABS: { key: Tab; label: string }[] = [{ key: 'pending', label: 'Waiting for approval' }, { key: 'approved', label: 'Approved' }, { key: 'rejected', label: 'Rejected' }];

export default function AdminReviews() {
  const [rows, setRows] = useState<AdminReview[] | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<Tab>('pending');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';

  useEffect(() => {
    let live = true;
    setRows(null); setErr('');
    fetchAdminReviews().then((r) => { if (!live) return; if ('err' in r) setErr(r.err); else setRows(r.value); });
    return () => { live = false; };
  }, [attempt]);

  const counts = useMemo(() => ({ pending: 0, approved: 0, rejected: 0, ...Object.fromEntries(TABS.map((t) => [t.key, (rows ?? []).filter((r) => r.status === t.key).length])) }) as Record<Tab, number>, [rows]);
  const shown = (rows ?? []).filter((r) => r.status === tab);

  async function decide(r: AdminReview, decision: 'approved' | 'rejected') {
    if (busy) return;
    if (decision === 'rejected' && !window.confirm('Reject this review? It will not be shown on the site.')) return;
    setBusy(r.id);
    const res = await moderateReview(r.id, decision);
    setBusy(null);
    if ('err' in res) { toast(res.err); return; }
    setRows((all) => (all ?? []).map((x) => (x.id === r.id ? { ...x, status: decision } : x)));
    toast(decision === 'approved' ? 'Review approved — it is now live.' : 'Review rejected.');
  }

  return (
    <>
      <div className="pagehead adm-head"><p className="eyebrow">Admin</p><h1 className="gold-text">Reviews</h1>
        <p>Reviews only appear on the site after you approve them. Check the text and any photos or videos first.</p></div>
      <main><div className="wrap adm single">
        <div className="adm-tabs" role="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 24 }}>
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
              {t.label}{rows && <i>{counts[t.key]}</i>}
            </button>
          ))}
        </div>

        {err && <div className="empty"><h2>Couldn’t load reviews</h2><p>{err}</p><button className="btn gold" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div>}
        {!err && !rows && <div className="empty"><p>Loading reviews…</p></div>}
        {!err && rows && !shown.length && <div className="empty"><h2>Nothing here</h2><p>No reviews in this list.</p></div>}

        {!err && shown.map((r) => (
          <article className="adm-box" key={r.id} style={{ marginBottom: 18 }}>
            <p style={{ marginBottom: 4 }}><b>{r.products?.name ?? r.product_id}</b> · {'★'.repeat(r.rating)}<span style={{ color: 'var(--mute)' }}>{'★'.repeat(5 - r.rating)}</span></p>
            <p className="adm-mute" style={{ fontSize: 13, marginBottom: 12 }}>{r.display_name} · {stamp(r.created_at)} · {wordCount(r.body)} words</p>
            <p style={{ marginBottom: 14 }}>{r.body}</p>
            {r.review_media.length > 0 && (
              <div className="rv-media" style={{ marginBottom: 16 }}>
                {r.review_media.map((m) => m.kind === 'image'
                  ? <a key={m.path} href={mediaUrl(base, m.path)} target="_blank" rel="noopener noreferrer"><img src={mediaUrl(base, m.path)} alt="Review photo" loading="lazy" /></a>
                  : <video key={m.path} controls playsInline preload="metadata" src={mediaUrl(base, m.path) + '#t=0.1'} />)}
              </div>
            )}
            <div className="adm-btns" style={{ justifyContent: 'flex-start' }}>
              {r.status !== 'approved' && <button className="btn gold adm-act" disabled={busy === r.id} onClick={() => decide(r, 'approved')}>Approve</button>}
              {r.status !== 'rejected' && <button className="btn line adm-act" disabled={busy === r.id} onClick={() => decide(r, 'rejected')}>Reject</button>}
            </div>
          </article>
        ))}
      </div></main>
    </>
  );
}
