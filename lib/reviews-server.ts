import { createClient } from '@/lib/supabase/server';
import type { Review } from '@/lib/reviews';

/** The approved reviews of a product, newest first. Row Level Security only ever returns approved ones to the public.
    If the reviews tables do not exist yet (migration not run) or anything fails, the product page just shows no reviews. */
export async function fetchReviews(productId: string): Promise<Review[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('reviews')
      .select('id,rating,body,display_name,created_at,review_media(kind,path)')
      .eq('product_id', productId).eq('status', 'approved')
      .order('created_at', { ascending: false }).limit(50);
    if (error || !data) return [];
    return data as unknown as Review[];
  } catch { return []; }
}
