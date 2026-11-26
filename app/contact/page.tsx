import type { Metadata } from 'next';
import Link from 'next/link';
import { CONTACT_DISPLAY, CONTACT_TEL, INSTAGRAM, WHATSAPP_LINK } from '@/lib/site';

export const metadata: Metadata = { title: 'Contact Us', description: 'Contact HAYUM on WhatsApp, phone or Instagram.' };

export default function ContactPage() {
  return (
    <>
      <div className="pagehead"><p className="eyebrow">Help</p><h1 className="gold-text">Contact Us</h1><p>Questions about an order, sizes or a product? We are happy to help.</p></div>
      <main><div className="wrap legal">
        <h2>WhatsApp (fastest)</h2>
        <p>Message us on WhatsApp at <b>{CONTACT_DISPLAY}</b> and quote your order number if you have one. We reply as soon as we can.</p>
        <p><a className="btn gold" href={WHATSAPP_LINK} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a></p>

        <h2>Phone</h2>
        <p><a href={CONTACT_TEL}>{CONTACT_DISPLAY}</a></p>

        <h2>Instagram</h2>
        <p><a href={INSTAGRAM} target="_blank" rel="noopener noreferrer">@hayum.mma</a></p>

        <h2>Helpful links</h2>
        <p><Link href="/shipping">Shipping</Link> · <Link href="/returns">Returns &amp; Refunds</Link> · <Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms of Service</Link></p>
      </div></main>
    </>
  );
}
