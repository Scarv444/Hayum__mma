const ATHLETES = [
  { name: 'Bikash', src: '/Products/video/bikash.mp4', poster: '/Products/video/bikash.jpg' },
  { name: 'Baadal', src: '/Products/video/baadal.mp4', poster: '/Products/video/baadal.jpg' },
];

/** "Athletes" section of the landing page: one portrait video per athlete (loads only when played). */
export default function Athletes() {
  return (
    <section className="athletes" id="athletes" aria-labelledby="athT">
      <div className="arr-head"><p className="eyebrow">Worn by fighters</p><h2 className="gold-text" id="athT">Athletes</h2><div className="rule" /></div>
      <div className="vid-grid">
        {ATHLETES.map((a) => (
          <figure className="vid" key={a.name}>
            <video controls playsInline preload="none" poster={a.poster} aria-label={`${a.name} wearing HAYUM`}>
              <source src={a.src} type="video/mp4" />
            </video>
            <figcaption>{a.name}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
