import { mediaUrl, summarize, type Review } from '@/lib/reviews';

export function Stars({ value, big = false }: { value: number; big?: boolean }) {
  return <div className={'stars' + (big ? ' big' : '')} style={{ ['--p' as string]: `${(value / 5) * 100}%` }} role="img" aria-label={`${value} out of 5 stars`}>★★★★★</div>;
}

const when = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** The approved reviews of a product: the average rating, then each review with its photos and videos. */
export default function ReviewList({ reviews }: { reviews: Review[] }) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const { count, average } = summarize(reviews);
  if (!count) return <p className="rv-empty">No reviews yet. Be the first once your order has arrived.</p>;
  return (
    <>
      <div className="rv-sum">
        <b>{average.toFixed(1)}</b>
        <div><Stars value={average} big /><span>Based on {count} review{count > 1 ? 's' : ''}</span></div>
      </div>
      <div className="rv-list">
        {reviews.map((r) => (
          <article className="rv" key={r.id}>
            <div className="rv-top"><Stars value={r.rating} /><span className="rv-who">{r.display_name}</span><span className="rv-date">{when(r.created_at)}</span></div>
            <p>{r.body}</p>
            {r.review_media?.length > 0 && (
              <div className="rv-media">
                {r.review_media.map((m) => m.kind === 'image'
                  ? <a key={m.path} href={mediaUrl(base, m.path)} target="_blank" rel="noopener noreferrer" aria-label="Open photo from this review">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={mediaUrl(base, m.path)} alt="Photo from a customer review" loading="lazy" width={160} height={160} />
                    </a>
                  : <video key={m.path} controls playsInline preload="metadata" src={mediaUrl(base, m.path) + '#t=0.1'} aria-label="Video from a customer review" />)}
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
