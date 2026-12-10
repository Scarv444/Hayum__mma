/* Product reviews: shared rules and helpers. Plain module (no React, no network), so it is easy to test.
   The database enforces the same limits again (supabase/phase-5-reviews.sql); these are for friendly messages. */

export const MAX_WORDS = 50;           // review text, counted in words
export const MAX_CHARS = 600;
export const MAX_NAME = 40;
export const SHOWCASE_MIN_RATING = 4;  // lowest rating that can appear in the home-page showcase
export const SHOWCASE_SIZE = 12;
export const MAX_PHOTOS = 4;
export const MAX_VIDEOS = 1;
export const MAX_VIDEO_MB = 25;
export const PHOTO_EDGE = 1600;        // photos are shrunk to this many pixels on the longest side before uploading

export type ReviewMedia = { kind: 'image' | 'video'; path: string };
export type Review = { id: string; rating: number; body: string; display_name: string; created_at: string; review_media: ReviewMedia[] };

/** Words are separated by spaces, exactly like the database counts them. */
export const wordCount = (s: string): number => { const t = s.trim(); return t ? t.split(/\s+/).length : 0; };

export function summarize(rs: { rating: number }[]): { count: number; average: number } {
  if (!rs.length) return { count: 0, average: 0 };
  const sum = rs.reduce((n, r) => n + r.rating, 0);
  return { count: rs.length, average: Math.round((sum / rs.length) * 10) / 10 };
}

/** The reviews for the showcase: good ratings only; higher stars first, then ones with a photo or video, then the newest. */
export function pickBest<T extends { rating: number; created_at: string; review_media?: unknown[] }>(rs: T[]): T[] {
  const media = (r: T) => (r.review_media?.length ? 1 : 0);
  return rs.filter((r) => r.rating >= SHOWCASE_MIN_RATING)
    .sort((a, b) => b.rating - a.rating || media(b) - media(a) || b.created_at.localeCompare(a.created_at))
    .slice(0, SHOWCASE_SIZE);
}

/** The public address of a file in the review-media bucket. */
export const mediaUrl = (supabaseUrl: string, path: string): string =>
  `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/review-media/${path.split('/').map(encodeURIComponent).join('/')}`;

export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** File extension to store a video under, from its type (the database checks the extension matches). */
export const videoExt = (mime: string): string => (mime === 'video/webm' ? 'webm' : mime === 'video/quicktime' ? 'mov' : 'mp4');

/** What is wrong with a draft review, in words, or '' when it is fine to send. */
export function checkDraft(rating: number, body: string): string {
  if (rating < 1 || rating > 5) return 'Please choose a star rating.';
  const w = wordCount(body);
  if (w === 0) return 'Please write a few words about the product.';
  if (w > MAX_WORDS) return `Please keep your review to ${MAX_WORDS} words or fewer (it is ${w} now).`;
  if (body.trim().length > MAX_CHARS) return 'Your review is too long.';
  return '';
}
