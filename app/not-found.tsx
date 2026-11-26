import Link from 'next/link';

/* Shown for any address that does not exist (and for /admin to people who are not admins, so it does not reveal the panel). */
export default function NotFound() {
  return (
    <>
      <div className="pagehead"><p className="eyebrow">Oops</p><h1 className="gold-text">Page not found</h1><p>That page does not exist or has moved.</p></div>
      <main><div className="wrap">
        <div className="lost">
          <div className="code gold-text" aria-hidden="true">404</div>
          <Link className="btn gold" href="/">Back to the shop</Link>
          <Link className="btn line" href="/contact">Contact us</Link>
        </div>
      </div></main>
    </>
  );
}
