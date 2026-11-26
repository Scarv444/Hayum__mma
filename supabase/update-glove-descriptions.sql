-- HAYUM — the boxing-glove product description (same text for every glove; only the glove's NAME changes).
-- Safe to re-run. Touches only the "description" of the five glove products below. Prices, stock, images: untouched.
-- Run in Supabase -> SQL Editor.
--
-- Formatting used in the text (the site turns it into a heading, bullets and a quote):
--   "## ..." = heading     "- ..." = bullet     "> ..." = quote     *word* = emphasis
--
-- Glove types:  H1 Royal Boxing Gloves (white + black)   H2 Knight Boxing Gloves (white + black)   Spidey Boxing Gloves

begin;

do $do$
declare
  tpl text := $tpl$## {name} — Free Size

One size. No confusion. Just put on and train.

Our model is *5'8 ft, 64 kg* and wearing Free Size — fits perfectly.

Fits almost everyone. *Up to 80 kg — perfect fit.* *80 kg+ — might feel a little tight.* Not for 90-100 kg fighters.

Gloves description:
- *Half PU + Half Leather* — tough, premium feel, long lasting
- *Tight Dense Padding* — protects your knuckles, doesn't go flat fast
- *Strong Double Wrist Protection* — locks your wrist, no bending, no pain

> *Built for Fighters. Made by a Fighter. Trusted & Tested by Fighters.*$tpl$;
begin
  update public.products set description = replace(tpl, '{name}', 'H1 Royal Boxing Gloves')  where id in ('white-gloves', 'h1-royal-black');
  update public.products set description = replace(tpl, '{name}', 'H2 Knight Boxing Gloves') where id in ('h2-knight-white', 'h2-knight-black');
  update public.products set description = replace(tpl, '{name}', 'Spidey Boxing Gloves')     where id = 'spiderman-gloves';
end
$do$;

commit;

-- AFTER RUNNING (optional check): 5 rows, each description starting with its glove name
--   select id, left(description, 45) as starts_with from public.products where id in
--     ('white-gloves','h1-royal-black','h2-knight-white','h2-knight-black','spiderman-gloves') order by id;
