import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { STATIC, type Arrival, type Catalogue, type Item, type Size } from '@/lib/catalogue';

type Row = {
  id: string; slug: string; name: string; description: string | null; category_id: string | null; type_label: string;
  price: number | null; mrp: number | null; tag: string | null; status: string; spec_name: string; spec_value: string;
  stock: number | null; product_images: { url: string; alt: string | null; position: number }[] | null;
};

/** Loads categories + products from Supabase (once per request). Falls back to the built-in catalogue on any problem. */
export const fetchCatalogue = cache(async (): Promise<Catalogue> => {
  try {
    const supabase = await createClient();
    const [cats, prods] = await Promise.all([
      supabase.from('categories').select('id,name').order('sort_order'),
      supabase.from('products')
        .select('id,slug,name,description,category_id,type_label,price,mrp,tag,status,spec_name,spec_value,stock,product_images(url,alt,position)')
        .in('status', ['active', 'coming_soon']).order('sort_order'),
    ]);
    if (cats.error || prods.error || !prods.data?.length) return STATIC;

    /* sizes come from their own query so a problem there never takes the whole shop down */
    const sizes: Record<string, Size[]> = {};
    try {
      const s = await supabase.from('product_sizes').select('product_id,label,stock').order('sort_order');
      if (!s.error) for (const r of s.data ?? []) (sizes[r.product_id] ??= []).push({ label: r.label, stock: r.stock });
    } catch { /* no sizes */ }

    /* colour variants (variant_group + color columns) also come from their own query, so the shop keeps working before that SQL has been run */
    const variants: Record<string, { family: string; color: string }> = {};
    try {
      const v = await supabase.from('products').select('id,variant_group,color').not('variant_group', 'is', null);
      if (!v.error) for (const r of v.data ?? []) if (r.variant_group && r.color) variants[r.id] = { family: r.variant_group, color: r.color };
    } catch { /* no variants */ }

    const items: Item[] = [], arrivals: Arrival[] = [];
    for (const r of prods.data as unknown as Row[]) {
      const images = [...(r.product_images ?? [])].sort((a, b) => a.position - b.position).map((i) => ({ url: i.url, alt: i.alt || r.name }));
      if (!images.length) continue;
      if (r.status === 'coming_soon') {
        arrivals.push({ id: r.id, name: r.name, cat: r.type_label, img: images[0].url, alt: images[0].alt });
      } else if (r.price != null && r.mrp != null) {
        items.push({
          id: r.id, slug: r.slug, name: r.name, cat: r.type_label, group: r.category_id ?? '', img: images[0].url, images,
          mrp: r.mrp, price: r.price, tag: r.tag, description: r.description, specName: r.spec_name, specValue: r.spec_value, stock: r.stock,
          sizes: sizes[r.id] ?? [], family: variants[r.id]?.family ?? null, color: variants[r.id]?.color ?? null,
        });
      }
    }
    if (!items.length) return STATIC;
    const groups = Object.fromEntries((cats.data ?? []).map((c: { id: string; name: string }) => [c.id, c.name]));
    return { items, groups: Object.keys(groups).length ? groups : STATIC.groups, arrivals };
  } catch {
    return STATIC;
  }
});
