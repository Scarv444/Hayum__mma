import { headers } from 'next/headers';

/** The site's public address (no trailing slash), for sitemaps and share previews.
    Uses SITE_URL when it is set; otherwise works it out from the request, so it is right on localhost and in production. */
export async function siteUrl(): Promise<string> {
  const fixed = process.env.SITE_URL;
  if (fixed) return fixed.replace(/\/+$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}
