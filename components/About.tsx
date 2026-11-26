import Image from 'next/image';

/** "About HAYUM" section of the landing page: the founder's photo, with his story written just below it. */
export default function About() {
  return (
    <section className="about" id="about" aria-labelledby="aboutT">
      <div className="about-in">
        <figure className="about-photo">
          <Image src="/Products/web/badal-about.jpg" alt="Badal Laishram, founder of HAYUM, in a fighting stance at the gym, wearing an RMX rashguard and HAYUM shorts"
            width={1200} height={1591} sizes="(max-width: 700px) 90vw, 440px" />
        </figure>

        <div className="arr-head about-head">
          <h2 className="gold-text" id="aboutT">About HAYUM</h2>
          <div className="rule" />
        </div>

        <p className="about-id"><em>Badal Laishram — 21. From Manipur.</em><br /><em>Training at RMX MMA, Bengaluru. MMA Fighter.</em></p>

        <div className="about-text">
          <p>HAYUM started from a simple feeling I had every day in training.</p>
          <p>I saw fighters training in torn shorts, old gloves, and boring gear that didn&rsquo;t match the fire inside them. I felt it myself too.</p>
          <p>I always believed one thing — <em>when you wear something better, something beautiful, something made for you, you train different. You walk different. You fight different.</em></p>
          <p>Good gear doesn&rsquo;t just protect your body. It boosts your confidence. It makes you feel like a fighter before you even throw your first punch.</p>
          <p>That is why I created HAYUM.</p>
          <p>I want to change the whole industry of MMA equipments and apparels in India. I want fighters to stop adjusting with low-quality gear. I want us to have gear that looks world-class, feels world-class, and performs world-class — because we deserve it.</p>
          <p>Every product in HAYUM is made by a fighter, for fighters and fight fans. Everything is tested by me in real training, real sparring, and real fights.</p>
          <p><em>Right now in HAYUM you will find:</em><br />MMA Shorts, Rashguards, Boxing Gloves, Oversized Fighter Tees — and many more things coming soon, built for every fighter.</p>
          <p>This is just the start.</p>
          <blockquote><em>Built for Fighters. Made by a Fighter. Trusted &amp; Tested by Fighters.</em></blockquote>
          <p>Welcome to HAYUM.</p>
          <p className="about-sign"><em>— Badal Laishram</em></p>
        </div>
      </div>
    </section>
  );
}
