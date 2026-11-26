-- HAYUM — correct the size labels (only needed if you ALREADY ran phase-2b-product-sizes.sql with the old defaults)
--   gloves : One Size 18+
--   t-shirts: S - Small, M - Medium, L - Large
-- Replaces the size rows of every product in those two categories. Safe to re-run. Touches only public.product_sizes.
-- Any cart line already saved with an old size label (e.g. '12 oz', 'XL') is cleared so nobody checks out a size that no longer exists.

begin;

delete from public.carts c using public.products p
 where c.product_id = p.id and c.size <> '' and p.category_id in ('gloves', 'tees')
   and not (   (p.category_id = 'gloves' and c.size = 'One Size 18+')
            or (p.category_id = 'tees'   and c.size in ('S - Small', 'M - Medium', 'L - Large')));

delete from public.product_sizes s using public.products p
 where s.product_id = p.id and p.category_id in ('gloves', 'tees');

insert into public.product_sizes (product_id, label, sort_order)
select p.id, v.label, v.ord
from public.products p
join (values
  ('tees', 'S - Small', 1), ('tees', 'M - Medium', 2), ('tees', 'L - Large', 3),
  ('gloves', 'One Size 18+', 1)
) as v(category_id, label, ord) on v.category_id = p.category_id;

commit;
