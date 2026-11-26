-- HAYUM — second product-page photo for the three graphic tees (swipe/arrow gallery shows it after the first photo)
-- Only touches public.product_images rows at position 1 of these three products. Safe to re-run.
-- The image files are already in the site: /Products/web/<name>.jpg

begin;

delete from public.product_images
 where product_id in ('ilia-topuria', 'justin-gaethje', 'ryan-garcia') and position = 1;

insert into public.product_images (product_id, url, alt, position) values
  ('ilia-topuria',   '/Products/web/ilia-topuria-tee-2.jpg',   'Ilia Topuria Graphic Tee — second view',   1),
  ('justin-gaethje', '/Products/web/justin-gaethje-tee-2.jpg', 'Justin Gaethje Graphic Tee — second view', 1),
  ('ryan-garcia',    '/Products/web/ryan-garcia-tee-2.jpg',    'Ryan Garcia Graphic Tee — second view',    1);

commit;
