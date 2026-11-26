/* The product-description formatter: structure, emphasis, and that nothing is treated as HTML. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRich, plainText } from '../lib/rich.ts';
import { gloveDescription } from '../lib/catalogue.ts';

test('the glove description becomes a heading, paragraphs, a bullet list and a quote', () => {
  const blocks = parseRich(gloveDescription('H1 Royal Boxing Gloves'));
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'p', 'p', 'p', 'p', 'ul', 'quote']);
  const heading = blocks[0];
  assert.ok(heading.type === 'heading' && heading.text[0].text === 'H1 Royal Boxing Gloves — Free Size');
  const list = blocks.find((b) => b.type === 'ul');
  assert.ok(list && list.type === 'ul' && list.items.length === 3);
});

test('only the glove name changes between glove types', () => {
  const a = gloveDescription('H1 Royal Boxing Gloves'), b = gloveDescription('H2 Knight Boxing Gloves');
  assert.equal(a.replace('H1 Royal Boxing Gloves', 'X'), b.replace('H2 Knight Boxing Gloves', 'X'));
});

test('*emphasis* is picked out and the asterisks are removed', () => {
  const [p] = parseRich("Our model is *5'8 ft, 64 kg* and wearing Free Size.");
  assert.ok(p.type === 'p');
  assert.deepEqual(p.lines[0].map((x) => [x.text, x.em]), [['Our model is ', false], ["5'8 ft, 64 kg", true], [' and wearing Free Size.', false]]);
});

test('HTML in a description is kept as plain text, never interpreted', () => {
  const [p] = parseRich('<script>alert(1)</script> and <b>bold</b>');
  assert.ok(p.type === 'p' && p.lines[0][0].text.includes('<script>'));
});

test('plainText strips the marks and cuts to length for search results and share previews', () => {
  const t = plainText(gloveDescription('H1 Royal Boxing Gloves'), 160);
  assert.ok(!t.includes('*') && !t.includes('## ') && !t.includes('> '));
  assert.ok(t.length <= 160 && t.endsWith('…'));
  assert.equal(plainText('Short *text*.'), 'Short text.');
});
