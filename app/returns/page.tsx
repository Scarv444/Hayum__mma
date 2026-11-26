import type { Metadata } from 'next';
import Link from 'next/link';
import { CONTACT_DISPLAY, POLICY_UPDATED, WHATSAPP_LINK } from '@/lib/site';

export const metadata: Metadata = { title: 'Returns & Refunds', description: 'HAYUM returns, refunds and cancellation policy.' };

export default function ReturnsPage() {
  return (
    <>
      <div className="pagehead"><p className="eyebrow">Help</p><h1 className="gold-text">Returns &amp; Refunds</h1><p>Last updated {POLICY_UPDATED}</p></div>
      <main><div className="wrap legal">
        <p className="lead"><b>All sales are final.</b> We do not offer returns or refunds. Please choose your product, size and colour carefully before you pay.</p>

        <h2>Cancelling an order</h2>
        <p>You can cancel an order yourself, from <Link href="/account#orders">your account</Link>, <b>while it is still unpaid</b>. Once your payment has been confirmed, the order is processed for dispatch and can no longer be cancelled.</p>

        <h2>Failed or unmatched payments</h2>
        <p>If your order shows <b>Payment failed</b>, you can try again from your account. If you were charged but your order still shows an unpaid status, message us on WhatsApp with your order number and your UPI payment reference so we can check it.</p>

        <h2>If something is wrong with your parcel</h2>
        <p>If your parcel arrives damaged or something looks wrong, contact us as soon as you receive it, on WhatsApp, with your order number and clear photos. We will look into it.</p>

        <h2>Your legal rights</h2>
        <p>This policy does not take away any rights you have under consumer protection law that applies to you.</p>

        <h2>Contact</h2>
        <p>WhatsApp or call <a href={WHATSAPP_LINK} target="_blank" rel="noopener noreferrer">{CONTACT_DISPLAY}</a>.</p>
      </div></main>
    </>
  );
}
