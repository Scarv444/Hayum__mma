/* Product catalogue types, built-in fallback data and a tiny registry.
   Plain module (no 'use client') so server and client code can both import it.
   The layout loads products from Supabase and publishes them with setCatalogue();
   if Supabase is unreachable or the tables are empty, STATIC below is used instead. */

export type Item = {
  id: string; slug: string; name: string;
  cat: string;                       // small label on cards: "Boxing Gloves", "Graphic Tee"
  group: string;                     // category id: "gloves" | "tees"
  img: string;                       // first image (used by cards, cart, orders)
  images: { url: string; alt: string }[];
  mrp: number; price: number; tag: string | null;
  description: string | null;
  specName: string; specValue: string; // "Size" / "M", "Weight" / "12 oz"
  stock: number | null;              // null = not tracked
  sizes: Size[];                     // sizes/weights it is sold in; empty = nothing to choose
  family: string | null;             // colour variants of one design share this display name ("H1 Royal Boxing Gloves"); null = stands alone
  color: string | null;              // "White" / "Black"; only set together with family
};
export type Size = { label: string; stock: number | null };   // stock null = not tracked, 0 = sold out
export type Arrival = { id: string; name: string; cat: string; img: string; alt: string };
/** New Arrivals that show a "Pre-order Now" button (any arrival not listed here is only "Arriving Soon") */
export const PREORDER_IDS: ReadonlySet<string> = new Set(['new-rashguard', 'new-shorts', 'new-rashguard-2', 'new-shorts-2', 'new-rashguard-3', 'new-shorts-3']);
export type Catalogue = { items: Item[]; groups: Record<string, string>; arrivals: Arrival[] };

/** The boxing-glove description. Only the glove's name changes from one glove type to the next. (The live shop reads the same text from the database: supabase/update-glove-descriptions.sql.) */
export const gloveDescription = (name: string) => [
  `## ${name} — Free Size`,
  '',
  'One size. No confusion. Just put on and train.',
  '',
  "Our model is *5'8 ft, 64 kg* and wearing Free Size — fits perfectly.",
  '',
  'Fits almost everyone. *Up to 80 kg — perfect fit.* *80 kg+ — might feel a little tight.* Not for 90-100 kg fighters.',
  '',
  'Gloves description:',
  '- *Half PU + Half Leather* — tough, premium feel, long lasting',
  "- *Tight Dense Padding* — protects your knuckles, doesn't go flat fast",
  '- *Strong Double Wrist Protection* — locks your wrist, no bending, no pain',
  '',
  '> *Built for Fighters. Made by a Fighter. Trusted & Tested by Fighters.*',
].join('\n');

const make = (id: string, name: string, cat: string, group: 'gloves' | 'tees', file: string, mrp: number, price: number, tag: string | null,
  v: { slug?: string; family?: string; color?: string; out?: boolean } = {}): Item => ({
  id, slug: v.slug ?? id, name, cat, group, img: `/Products/web/${file}`, images: [{ url: `/Products/web/${file}`, alt: name }],
  mrp, price, tag, description: group === 'gloves' ? gloveDescription(v.family ?? name) : null, family: v.family ?? null, color: v.color ?? null,
  specName: group === 'gloves' ? 'Weight' : 'Size', specValue: group === 'gloves' ? '12 oz' : 'M', stock: v.out ? 0 : null,
  sizes: (group === 'gloves' ? ['One Size 18+'] : ['S - Small', 'M - Medium', 'L - Large']).map((label) => ({ label, stock: null })),
});

/* extra product-page photos (2nd, 3rd) used by the built-in fallback; the database holds the same list in product_images */
const MORE: Record<string, string[]> = {
  'white-gloves': ['white-gloves-2.jpg', 'white-gloves-3.jpg'],
  'spiderman-gloves': ['spiderman-gloves-2.jpg', 'spiderman-gloves-3.jpg'],
  'ilia-topuria': ['ilia-topuria-tee-2.jpg'],
  'justin-gaethje': ['justin-gaethje-tee-2.jpg'],
  'ryan-garcia': ['ryan-garcia-tee-2.jpg'],
  'rmx-jersey': ['rmx-jersey-2.jpg'],
};
const withMore = (it: Item): Item => ({
  ...it, images: [...it.images, ...(MORE[it.id] ?? []).map((f, n) => ({ url: `/Products/web/${f}`, alt: `${it.name} — view ${n + 2}` }))],
});

export const STATIC: Catalogue = {
  items: [
    make('white-gloves', 'H1 Royal Boxing Gloves — White', 'Boxing Gloves', 'gloves', 'white-gloves.jpg', 2499, 1999, 'BEST SELLER', { slug: 'h1-royal-white', family: 'H1 Royal Boxing Gloves', color: 'White' }),
    make('h1-royal-black', 'H1 Royal Boxing Gloves — Black', 'Boxing Gloves', 'gloves', 'h1-royal-black.jpg', 2499, 1999, null, { family: 'H1 Royal Boxing Gloves', color: 'Black', out: true }),
    make('spiderman-gloves', 'Spidey Boxing Gloves', 'Boxing Gloves', 'gloves', 'spiderman-gloves.jpg', 2499, 1999, 'BEST SELLER'),
    make('h2-knight-white', 'H2 Knight Boxing Gloves — White', 'Boxing Gloves', 'gloves', 'h2-knight-white.jpg', 2499, 1999, null, { family: 'H2 Knight Boxing Gloves', color: 'White', out: true }),
    make('h2-knight-black', 'H2 Knight Boxing Gloves — Black', 'Boxing Gloves', 'gloves', 'h2-knight-black.jpg', 2499, 1999, null, { family: 'H2 Knight Boxing Gloves', color: 'Black', out: true }),
    make('ryan-garcia', 'Ryan Garcia Graphic Tee', 'Graphic Tee', 'tees', 'ryan-garcia-tee.jpg', 999, 799, null),
    make('justin-gaethje', 'Justin Gaethje Graphic Tee', 'Graphic Tee', 'tees', 'justin-gaethje-tee.jpg', 999, 799, null),
    make('ilia-topuria', 'Ilia Topuria Graphic Tee', 'Graphic Tee', 'tees', 'ilia-topuria-tee.jpg', 999, 799, null),
    make('rmx-jersey', 'RMX Jersey', 'Jersey', 'tees', 'rmx-jersey.jpg', 1100, 899, null),
  ].map(withMore),
  groups: { gloves: 'Gloves', tees: 'T-Shirts' },
  arrivals: [
    { id: 'new-rashguard', name: 'MMA Rashguard', cat: 'Rashguard', img: '/Products/web/new-rashguard.jpg', alt: 'HAYUM MMA Rashguard — front and back' },
    { id: 'new-shorts', name: 'MMA Shorts', cat: 'Fight Shorts', img: '/Products/web/new-shorts.jpg', alt: 'HAYUM MMA Shorts — left and right side views' },
    { id: 'new-rashguard-2', name: 'MMA Rashguard — Blue Lightning', cat: 'Rashguard', img: '/Products/web/new-rashguard-2.jpg', alt: 'HAYUM MMA Rashguard, Blue Lightning — front and back' },
    { id: 'new-shorts-2', name: 'MMA Shorts — Blue Lightning', cat: 'Fight Shorts', img: '/Products/web/new-shorts-2.jpg', alt: 'HAYUM MMA Shorts, Blue Lightning — front and back' },
    { id: 'new-rashguard-3', name: 'MMA Rashguard — Cyborg', cat: 'Rashguard', img: '/Products/web/new-rashguard-3.jpg', alt: 'HAYUM MMA Rashguard, Cyborg — front and back' },
    { id: 'new-shorts-3', name: 'MMA Shorts — Cyborg', cat: 'Fight Shorts', img: '/Products/web/new-shorts-3.jpg', alt: 'HAYUM MMA Shorts, Cyborg — front and back' },
  ],
};

let current: Catalogue = STATIC;
export const setCatalogue = (c: Catalogue) => { current = c; };
export const getCatalogue = () => current;
export const getItems = () => current.items;
export const getGroups = () => current.groups;
/* falls back to the built-in list so old carts/orders never crash on a removed product */
export const byId = (id: string) => current.items.find((p) => p.id === id) ?? STATIC.items.find((p) => p.id === id);

/** True when nothing of this item can be bought: stock is 0, or every size is at 0. */
export const isOut = (p: Pick<Item, 'stock' | 'sizes'>) => p.stock === 0 || (p.sizes.length > 0 && p.sizes.every((s) => s.stock === 0));
/* ---------- stock status ----------
   The status is ALWAYS worked out from the quantity (never stored): 0 = Out of Stock, 1-5 = Low Stock, 6+ = In Stock.
   A product whose stock is not set (null = "not tracked") is treated as In Stock, as before. */
export type StockStatus = 'in' | 'low' | 'out';
export const LOW_STOCK_MAX = 5;
export const MAX_PER_ITEM = 10;                                   // same cap as the database (carts / create_order)
export const STOCK_LABEL: Record<StockStatus, string> = { in: 'In Stock', low: 'Low Stock', out: 'Out of Stock' };
export const stockStatus = (qty: number | null | undefined): StockStatus =>
  qty == null ? 'in' : qty <= 0 ? 'out' : qty <= LOW_STOCK_MAX ? 'low' : 'in';
/** Status of a product as a shopper sees it: sold out if nothing can be bought, otherwise from its quantity
    (or, when only its sizes are counted, from the total of those sizes). */
export const itemStatus = (p: Pick<Item, 'stock' | 'sizes'>): StockStatus => {
  if (isOut(p)) return 'out';
  if (p.stock != null) return stockStatus(p.stock);
  if (p.sizes.length && p.sizes.every((s) => s.stock != null)) return stockStatus(p.sizes.reduce((n, s) => n + (s.stock ?? 0), 0));
  return 'in';
};
/** The most of this product (in this size) a shopper may hold in their cart. The database re-checks this when the order is placed. */
export const maxQty = (p: Pick<Item, 'stock' | 'sizes'> | undefined, size = ''): number => {
  if (!p) return MAX_PER_ITEM;
  let m = MAX_PER_ITEM;
  if (p.stock != null) m = Math.min(m, Math.max(0, p.stock));
  const s = p.sizes.find((x) => x.label === size);
  if (s?.stock != null) m = Math.min(m, Math.max(0, s.stock));
  return m;
};
/** The colour options of an item (itself included), in shop order; just [item] when it has no colour variants. */
export const variantsOf = (p: Item): Item[] => (p.family ? current.items.filter((i) => i.family === p.family) : [p]);
/** The name to show on cards and product pages: the design name without the colour. */
export const displayName = (p: Pick<Item, 'name' | 'family'>) => p.family ?? p.name;

export const DELIVERY = 100;
/** A product with a single size/weight needs no picking: that one is used automatically. */
export const onlySize = (p: Pick<Item, 'sizes'>) => (p.sizes.length === 1 ? p.sizes[0].label : p.sizes.length === 0 ? '' : null);
export const fmt =(n: number) => '₹ ' + n.toLocaleString('en-IN');
export const pct = (p: Pick<Item, 'price' | 'mrp'>) => Math.round((1 - p.price / p.mrp) * 100);
