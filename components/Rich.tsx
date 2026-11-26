import { Fragment } from 'react';
import { parseRich, type Inline } from '@/lib/rich';

const Text = ({ parts }: { parts: Inline[] }) => <>{parts.map((p, i) => (p.em ? <em key={i}>{p.text}</em> : <Fragment key={i}>{p.text}</Fragment>))}</>;

/** Shows a product description with its headings, bullets, quote and emphasis. Built from React elements only, so nothing typed into the database can inject HTML. */
export default function Rich({ text, className }: { text: string; className?: string }) {
  return (
    <div className={'rich' + (className ? ' ' + className : '')}>
      {parseRich(text).map((b, i) => {
        if (b.type === 'heading') return <h3 key={i}><Text parts={b.text} /></h3>;
        if (b.type === 'quote') return <blockquote key={i}><Text parts={b.text} /></blockquote>;
        if (b.type === 'ul') return <ul key={i}>{b.items.map((it, k) => <li key={k}><Text parts={it} /></li>)}</ul>;
        return <p key={i}>{b.lines.map((l, k) => <Fragment key={k}>{k > 0 && <br />}<Text parts={l} /></Fragment>)}</p>;
      })}
    </div>
  );
}
