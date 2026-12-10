'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { toast } from '@/lib/store';
import {
  MAX_CHARS, MAX_NAME, MAX_PHOTOS, MAX_VIDEO_MB, MAX_VIDEOS, MAX_WORDS, PHOTO_EDGE, PHOTO_TYPES, VIDEO_TYPES, checkDraft, videoExt, wordCount,
  type ReviewMedia,
} from '@/lib/reviews';

type Picked = { id: string; kind: 'image' | 'video'; blob: Blob; mime: string; url: string; name: string };
const BUCKET = 'review-media';

/** Shrinks a phone photo to at most PHOTO_EDGE pixels and re-saves it as a JPEG, so uploads stay small and fast. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, PHOTO_EDGE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); if (!ctx) throw new Error('no canvas');
  ctx.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('encode failed'))), 'image/jpeg', 0.82));
}

/** "Write a review": open to everyone, no login. Pass productId on a product page, or products to let the writer choose one.
    A review is live as soon as it is sent. */
export default function ReviewForm({ productId, products }: { productId?: string; products?: { id: string; name: string }[] }) {
  const router = useRouter();
  const [chosen, setChosen] = useState('');
  const [name, setName] = useState('');
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [picked, setPicked] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const target = productId ?? chosen;
  const photos = picked.filter((p) => p.kind === 'image').length;
  const videos = picked.length - photos;
  const words = wordCount(body);

  async function addFiles(list: FileList | null) {
    if (!list) return;
    setErr('');
    let nP = photos, nV = videos;
    const add: Picked[] = [];
    for (const f of Array.from(list)) {
      try {
        if (PHOTO_TYPES.includes(f.type)) {
          if (nP >= MAX_PHOTOS) { setErr(`You can add up to ${MAX_PHOTOS} photos.`); continue; }
          const blob = await shrinkPhoto(f); nP++;
          add.push({ id: crypto.randomUUID(), kind: 'image', blob, mime: 'image/jpeg', url: URL.createObjectURL(blob), name: f.name });
        } else if (VIDEO_TYPES.includes(f.type)) {
          if (nV >= MAX_VIDEOS) { setErr('You can add one video.'); continue; }
          if (f.size > MAX_VIDEO_MB * 1048576) { setErr(`That video is too large. Please keep it under ${MAX_VIDEO_MB} MB.`); continue; }
          nV++; add.push({ id: crypto.randomUUID(), kind: 'video', blob: f, mime: f.type, url: URL.createObjectURL(f), name: f.name });
        } else setErr('Please add JPG, PNG or WebP photos, or an MP4, WebM or MOV video.');
      } catch { setErr('We could not read that file. Please try a different photo or video.'); }
    }
    add.forEach((a) => urls.current.push(a.url));
    setPicked((p) => [...p, ...add]);
    if (fileRef.current) fileRef.current.value = '';
  }
  const removePicked = (id: string) => setPicked((p) => p.filter((x) => x.id !== id));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const problem = !target ? 'Please choose a product.' : !name.trim() ? 'Please enter your name.' : checkDraft(rating, body);
    if (problem) { setErr(problem); return; }
    setBusy(true); setErr('');
    const sb = createClient();
    const uploaded: ReviewMedia[] = [];
    try {
      for (const f of picked) {
        const path = `guest/${crypto.randomUUID()}.${f.kind === 'image' ? 'jpg' : videoExt(f.mime)}`;
        const up = await sb.storage.from(BUCKET).upload(path, f.blob, { contentType: f.mime, cacheControl: '31536000', upsert: false });
        if (up.error) throw new Error('We could not upload your files. Please check your connection and try again.');
        uploaded.push({ kind: f.kind, path });
      }
      const r = await sb.rpc('submit_guest_review', { p_product_id: target, p_name: name.trim(), p_rating: rating, p_body: body.trim(), p_media: uploaded });
      if (r.error) throw new Error(r.error.message.startsWith('HYM:') ? r.error.message.replace(/^HYM:[A-Z_]+:/, '') : 'We could not send your review. Please try again later.');
      setDone(true); toast('Thanks! Your review is now live.');
      window.dispatchEvent(new Event('review-posted'));   // the home-page showcase reloads
      router.refresh();                                      // the product page's list reloads
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'We could not send your review. Please try again later.');
      setBusy(false);
    }
  }

  if (done) return <p className="rv-note ok">Thank you! Your review is now live.</p>;

  return (
    <form className="rv-form" onSubmit={submit} noValidate>
      <h3>Write a review</h3>
      {!productId && (
        <label className="field"><span>Product</span>
          <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">Choose a product</option>
            {products?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      <label className="field"><span>Your name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} autoComplete="name" />
      </label>
      <div className="rv-pick" role="radiogroup" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)}>★</button>
        ))}
      </div>
      <label className="field"><span>Your review</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={MAX_CHARS} placeholder="How are the quality, fit and feel? Keep it short." />
      </label>
      <p className={'rv-count' + (words > MAX_WORDS ? ' over' : '')} aria-live="polite">{words} / {MAX_WORDS} words</p>

      <div className="rv-files">
        <input ref={fileRef} type="file" accept={[...PHOTO_TYPES, ...VIDEO_TYPES].join(',')} multiple hidden onChange={(e) => void addFiles(e.target.files)} />
        <button type="button" className="btn line" onClick={() => fileRef.current?.click()} disabled={busy}>Add photos or a video</button>
        <small>Up to {MAX_PHOTOS} photos and {MAX_VIDEOS} video (under {MAX_VIDEO_MB} MB).</small>
        {picked.length > 0 && (
          <ul className="rv-thumbs">
            {picked.map((p) => (
              <li key={p.id}>
                {p.kind === 'image'
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={p.url} alt="" />
                  : <video src={p.url} muted playsInline preload="metadata" />}
                <button type="button" aria-label={`Remove ${p.name}`} onClick={() => removePicked(p.id)} disabled={busy}>×</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="msg err" role="alert">{err}</p>
      <button className="btn gold" type="submit" disabled={busy || words > MAX_WORDS}>{busy ? 'Sending…' : 'Submit review'}</button>
      <p className="rv-fine">Your name, review, photos and videos will be public as soon as you submit.</p>
    </form>
  );
}
