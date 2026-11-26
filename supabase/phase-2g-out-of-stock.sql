-- HAYUM — mark products out of stock (stock = 0 shows "Out of stock" and disables Add to Cart).
--   H1 Royal Boxing Gloves — Black
--   H2 Knight Boxing Gloves — White and Black
-- Safe to re-run. Touches only the stock column of these three products.
-- To put one back on sale later:  update public.products set stock = null where id = 'h1-royal-black';   (null = not tracked)

update public.products set stock = 0 where id in ('h1-royal-black', 'h2-knight-white', 'h2-knight-black');
