const REVIEWS = [
  { name: 'Paul', stars: 4, text: 'Great product. The padding is solid and the stitching has held up through weeks of heavy bag work. Easily the best gloves I have trained in.' },
  { name: 'Bikash', stars: 5, text: 'Great style. I get compliments every time I wear the tee to the gym, and the print still looks sharp after washing. Feels premium.' },
  { name: 'Baadal', stars: 4, text: 'Fantastic quality. The fit is spot on, it feels light in the ring, and the gold detailing looks even better in person than online.' },
  { name: 'Meharjiit', stars: 5, text: 'Good wrist protection and a good fit. The strap keeps everything snug and my wrists feel supported, even through long sessions.' },
];

/** Stars filled to a fraction (4.5 shows four and a half), drawn with a hard-stop gradient so halves look right. */
function Stars({ value, big = false }: { value: number; big?: boolean }) {
  return <div className={'stars' + (big ? ' big' : '')} style={{ ['--p' as string]: `${(value / 5) * 100}%` }} role="img" aria-label={`${value} out of 5 stars`}>★★★★★</div>;
}

/** "Customer Feedback" section of the landing page: the overall rating, then each review. */
export default function Feedback() {
  const avg = REVIEWS.reduce((n, r) => n + r.stars, 0) / REVIEWS.length;
  const overall = (Math.round(avg * 10) / 10).toString();
  return (
    <section className="feedback" id="feedback" aria-labelledby="fbT">
      <div className="arr-head"><p className="eyebrow">What they say</p><h2 className="gold-text" id="fbT">Customer Feedback</h2><div className="rule" /></div>
      <div className="fb-overall">
        <b>{overall}</b>
        <div><Stars value={avg} big /><span>Overall rating · based on {REVIEWS.length} reviews</span></div>
      </div>
      <div className="fb-grid">
        {REVIEWS.map((r) => (
          <figure className="fb" key={r.name}>
            <Stars value={r.stars} />
            <blockquote>{r.text}</blockquote>
            <figcaption>{r.name}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
