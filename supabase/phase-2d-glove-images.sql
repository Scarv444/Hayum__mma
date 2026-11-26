-- HAYUM — extra product-page photos for the two boxing gloves (2nd and 3rd image, so shoppers can scroll through them)
-- Only touches public.product_images rows at position 1 and 2 of these two products. Safe to re-run.
-- The image files are already in the site: /Products/web/<name>.jpg

begin;

delete from public.product_images
 where product_id in ('white-gloves', 'spiderman-gloves') and position in (1, 2);

insert into public.product_images (product_id, url, alt, position) values
  ('spiderman-gloves', '/Products/web/spiderman-gloves-2.jpg', 'Spider-Man Boxing Gloves — second view', 1),
  ('spiderman-gloves', '/Products/web/spiderman-gloves-3.jpg', 'Spider-Man Boxing Gloves — third view',  2),
  ('white-gloves',     '/Products/web/white-gloves-2.jpg',     'White Boxing Gloves — second view',     1),
  ('white-gloves',     '/Products/web/white-gloves-3.jpg',     'White Boxing Gloves — third view',      2);

commit;
