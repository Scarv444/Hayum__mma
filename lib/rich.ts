/* Tiny, safe formatter for product descriptions. Plain module (no React), so it is easy to test.
   Supported (one per line):   "## Heading"   "- bullet"   "> quote"   a blank line starts a new paragraph.
   Inside text:   *emphasis*.   Anything else is shown as plain text: nothing is ever treated as HTML. */

export type Inline = { text: string; em: boolean };
export type Block =
  | { type: 'heading'; text: Inline[] }
  | { type: 'p'; lines: Inline[][] }
  | { type: 'ul'; items: Inline[][] }
  | { type: 'quote'; text: Inline[] };

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of s.matchAll(/\*([^*\n]+)\*/g)) {
    if (m.index! > last) out.push({ text: s.slice(last, m.index), em: false });
    out.push({ text: m[1], em: true });
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last), em: false });
  return out;
}

export function parseRich(text: string): Block[] {
  const blocks: Block[] = [];
  let para: Inline[][] = [], list: Inline[][] = [];
  const flushPara = () => { if (para.length) blocks.push({ type: 'p', lines: para }); para = []; };
  const flushList = () => { if (list.length) blocks.push({ type: 'ul', items: list }); list = []; };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line || /^-{3,}$/.test(line)) { flushPara(); flushList(); continue; }
    if (line.startsWith('## ')) { flushPara(); flushList(); blocks.push({ type: 'heading', text: parseInline(line.slice(3)) }); continue; }
    if (line.startsWith('> ')) { flushPara(); flushList(); blocks.push({ type: 'quote', text: parseInline(line.slice(2)) }); continue; }
    if (line.startsWith('- ')) { flushPara(); list.push(parseInline(line.slice(2))); continue; }
    flushList(); para.push(parseInline(line));
  }
  flushPara(); flushList();
  return blocks;
}

/** The description without any formatting marks, cut to a length that suits search results and share previews. */
export function plainText(text: string, max = 160): string {
  const flat = text.replace(/\r\n?/g, '\n').split('\n')
    .map((l) => l.trim().replace(/^(## |> |- )/, '').replace(/\*([^*\n]+)\*/g, '$1'))
    .filter((l) => l && !/^-{3,}$/.test(l)).join(' ').replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : flat.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
}
