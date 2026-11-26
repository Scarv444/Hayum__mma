import type { MetadataRoute } from 'next';
import { fetchCatalogue } from '@/lib/catalogue-server';
import { siteUrl } from '@/lib/site-url';

export const dynamic = 'force-dynamic';

/** Home, every product page that is for sale, and the information pages. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await siteUrl();
  const c = await fetchCatalogue();
  const now = new Date();
  return [
    { url: `${base}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    ...c.items.map((p) => ({ url: `${base}/product/${p.slug}`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.8 })),
    ...['contact', 'shipping', 'returns', 'privacy', 'terms'].map((s) => ({ url: `${base}/${s}`, lastModified: now, changeFrequency: 'yearly' as const, priority: 0.3 })),
  ];
}
