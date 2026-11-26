import Link from 'next/link';
import { isOut, type Item } from '@/lib/catalogue';

const TONE: Record<string, string> = { white: '#f3f0e8', black: '#111111', red: '#c0262d', blue: '#2b5fd9', gold: '#d9a92b', grey: '#8b8b8b', gray: '#8b8b8b' };
const tone = (c: string) => TONE[c.trim().toLowerCase()] ?? '#d9a92b';

/** Colour options of one design. Each colour is its own product page, so these are plain links.
 *  compact = small dots under a shop card; otherwise labelled buttons on the product page. */
export default function ColorSwatches({ variants, current, compact = false }: { variants: Item[]; current?: string; compact?: boolean }) {
  if (variants.length < 2) return null;
  return (
    <div className={compact ? 'swatches compact' : 'swatches'} role="group" aria-label="Colour">
      {variants.map((v) => (
        <Link key={v.id} href={`/product/${v.slug}`} className={'sw' + (v.id === current ? ' on' : '') + (isOut(v) ? ' out' : '')} title={(v.color ?? '') + (isOut(v) ? ' — out of stock' : '')} aria-label={v.color ?? v.name}
          aria-current={v.id === current ? 'true' : undefined}>
          <i style={{ background: tone(v.color ?? '') }} />{!compact && <span>{v.color}{isOut(v) && <small> · Out of stock</small>}</span>}
        </Link>
      ))}
    </div>
  );
}
