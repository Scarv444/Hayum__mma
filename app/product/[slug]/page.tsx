import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import ProductActions from '@/components/ProductActions';
import Rich from '@/components/Rich';
import ReviewList from '@/components/ReviewList';
import ReviewForm from '@/components/ReviewForm';
import { fetchReviews } from '@/lib/reviews-server';
import { summarize } from '@/lib/reviews';
import { plainText } from '@/lib/rich';
import ProductGallery from '@/components/ProductGallery';
import ColorSwatches from '@/components/ColorSwatches';
import { fetchCatalogue } from '@/lib/catalogue-server';
import { siteUrl } from '@/lib/site-url';
import { DELIVERY, STOCK_LABEL, displayName, fmt, isOut, itemStatus, pct } from '@/lib/catalogue';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = (await fetchCatalogue()).items.find((i) => i.slug === slug);
  if (!p) return { title: 'Product not found' };
  const description = p.description ? plainText(p.description) : `${p.name} — HAYUM combat sports apparel.`;
  return {
    title: p.name, description,
    alternates: { canonical: `/product/${p.slug}` },
    openGraph: { type: 'website', title: p.name, description, images: p.images.slice(0, 1).map((i) => ({ url: i.url, alt: i.alt })) },
    twitter: { card: 'summary_large_image', title: p.name, description, images: p.images.slice(0, 1).map((i) => i.url) },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const c = await fetchCatalogue();
  const p = c.items.find((i) => i.slug === slug);
  if (!p) notFound();

  const variants = p.family ? c.items.filter((i) => i.family === p.family) : [p];
  const soldOut = isOut(p);
  const status = itemStatus(p);                       // In Stock / Low Stock / Out of Stock, worked out from the quantity
  /* structured data so search engines can show price and availability; "<" is escaped so product text can never close the script tag */
  const base = await siteUrl();
  const reviews = await fetchReviews(p.id);
  const rs = summarize(reviews);
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description ? plainText(p.description, 500) : undefined,
    image: p.images.map((i) => base + i.url), brand: { '@type': 'Brand', name: 'HAYUM' }, sku: p.id,
    ...(rs.count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: rs.average, reviewCount: rs.count } } : {}),
    offers: { '@type': 'Offer', url: `${base}/product/${p.slug}`, priceCurrency: 'INR', price: p.price,
      availability: soldOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition' },
  }).replace(/</g, '\\u003c');
  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <div className="pd">
        <nav className="pd-crumbs" aria-label="Breadcrumb">
          <Link href="/">Shop</Link><span>/</span><Link href={`/?cat=${p.group}#shop`}>{c.groups[p.group] ?? p.cat}</Link><span>/</span><b>{displayName(p)}</b>
        </nav>

        <div className="pd-media">
          <ProductGallery images={p.images} tag={p.tag} />
        </div>

        <div className="pd-info">
          <p className="eyebrow">{p.cat}</p>
          <h1 className="gold-text">{displayName(p)}</h1>
          <div className="price pd-price">{fmt(p.price)}<s>{fmt(p.mrp)}</s><span className="off">{pct(p)}% OFF</span></div>
          <p className="pd-tax">Delivery charge {fmt(DELIVERY)}</p>

          {variants.length > 1 && <div className="pd-colors"><div className="lbl"><span>Colour</span><b>{p.color}</b></div><ColorSwatches variants={variants} current={p.id} /></div>}

          {p.description && <Rich className="pd-desc" text={p.description} />}

          <dl className="pd-specs">
            <div><dt>{p.sizes.length > 1 ? 'Available sizes' : p.sizes.length ? 'Size' : p.specName}</dt><dd>{p.sizes.length > 1 ? p.sizes.filter((s) => s.stock !== 0).map((s) => s.label).join(' · ') : p.sizes[0]?.label ?? p.specValue}</dd></div>
            <div><dt>Category</dt><dd>{c.groups[p.group] ?? p.cat}</dd></div>
            <div><dt>Availability</dt><dd className={'stk-dd ' + status}>{STOCK_LABEL[status]}{status === 'low' && p.stock != null ? ` · only ${p.stock} left` : ''}</dd></div>
          </dl>

          <ProductActions id={p.id} name={p.name} soldOut={soldOut} sizes={p.sizes} sizeName="Size" />
        </div>
      </div>

      <section className="reviews" id="reviews" aria-labelledby="rvT">
        <div className="arr-head"><p className="eyebrow">What fighters say</p><h2 className="gold-text" id="rvT">Reviews</h2><div className="rule" /></div>
        <div className="rv-in">
          <ReviewList reviews={reviews} />
          <ReviewForm productId={p.id} slug={p.slug} />
        </div>
      </section>
    </main>
  );
}
