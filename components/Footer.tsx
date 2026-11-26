import Image from 'next/image';
import Link from 'next/link';
import { CONTACT_DISPLAY, CONTACT_TEL, INSTAGRAM } from '@/lib/site';

export default function Footer() {
  return (
    <footer className="site">
      <div className="fgrid">
        <div><Image src="/brand_assets/Hayum Logo_2.png" alt="HAYUM" width={715} height={178} sizes="180px" /><p>Combat sports apparel built for the mat, the cage and the street. Black, gold, no compromise.</p></div>
        <div><h4>Shop</h4><ul><li><Link href="/#shop">Boxing Gloves</Link></li><li><Link href="/#shop">Graphic Tees</Link></li><li><Link href="/#new-arrivals">New Arrival</Link></li></ul></div>
        <div><h4>Account</h4><ul><li><Link href="/account">My Account</Link></li><li><Link href="/account#orders">Order History</Link></li><li><Link href="/wishlist">Your Likes</Link></li><li><Link href="/cart">Your Cart</Link></li></ul></div>
        <div><h4>Company</h4><ul><li><Link href="/#about">About</Link></li><li><Link href="/#athletes">Athletes</Link></li><li><Link href="/contact">Contact</Link></li><li><a href={CONTACT_TEL}>{CONTACT_DISPLAY}</a></li></ul></div>
        <div><h4>Help &amp; Policies</h4><ul><li><Link href="/shipping">Shipping</Link></li><li><Link href="/returns">Returns &amp; Refunds</Link></li><li><Link href="/privacy">Privacy Policy</Link></li><li><Link href="/terms">Terms of Service</Link></li></ul></div>
      </div>
      <div className="copy"><span>© 2026 HAYUM. All rights reserved.</span>
        <div className="social"><span>Follow us</span>
          <a className="ig" href={INSTAGRAM} target="_blank" rel="noopener noreferrer" aria-label="HAYUM on Instagram (opens in a new tab)" title="@hayum.mma on Instagram">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="18" height="18" rx="5.2" /><circle cx="12" cy="12" r="4.1" /><circle cx="17.3" cy="6.7" r="1.1" fill="currentColor" stroke="none" /></svg>
          </a></div></div>
    </footer>
  );
}
