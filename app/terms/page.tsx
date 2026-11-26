import type { Metadata } from 'next';
import Link from 'next/link';
import { CONTACT_DISPLAY, DELIVERY_TIME, POLICY_UPDATED, WHATSAPP_LINK } from '@/lib/site';

export const metadata: Metadata = { title: 'Terms of Service', description: 'The terms for using the HAYUM website and buying from us.' };

export default function TermsPage() {
  return (
    <>
      <div className="pagehead"><p className="eyebrow">Legal</p><h1 className="gold-text">Terms of Service</h1><p>Last updated {POLICY_UPDATED}</p></div>
      <main><div className="wrap legal">
        <p className="lead">By using this website or placing an order, you agree to these terms. If you do not agree, please do not use the site.</p>

        <h2>Using the site</h2>
        <p>Give accurate information when you create an account or place an order, and keep your password private. You are responsible for activity on your account. Please do not misuse the site, try to break its security, or place orders you do not intend to pay for.</p>

        <h2>Products and prices</h2>
        <p>Prices are in Indian rupees and shown with each product. A delivery charge is added at checkout. We try to keep product details, colours and photos accurate, but small differences in colour or print can occur. Items shown as &ldquo;Arriving soon&rdquo; are not yet for sale. Stock is limited, and we may limit quantities or decline an order we cannot fulfil.</p>

        <h2>Placing an order and payment</h2>
        <p>Placing an order on the site is a request to buy. You then pay by UPI to the UPI ID shown on the payment page. <b>Your order is confirmed only after we have checked that your payment has reached us.</b> Until then it shows as awaiting or verifying payment. If we cannot match your payment, the order shows Payment failed and you can retry or contact us.</p>

        <h2>Delivery</h2>
        <p>We deliver within India, usually in {DELIVERY_TIME} after your order is confirmed. See our <Link href="/shipping">Shipping Policy</Link>.</p>

        <h2>Cancellations, returns and refunds</h2>
        <p>You may cancel an unpaid order yourself. All sales are final once payment is confirmed: we do not offer returns or refunds. See our <Link href="/returns">Returns &amp; Refunds</Link> page. Nothing in these terms removes rights you have under applicable consumer protection law.</p>

        <h2>Our content</h2>
        <p>The HAYUM name, logo, photos, designs and text on this site belong to us or our licensors. Please do not copy or reuse them without our permission.</p>

        <h2>Limits of our responsibility</h2>
        <p>We provide the site and products with reasonable care. To the extent the law allows, we are not liable for indirect losses, or for delays or failures caused by events outside our control, such as courier delays, network problems or payment-app outages.</p>

        <h2>Privacy</h2>
        <p>How we handle your information is explained in our <Link href="/privacy">Privacy Policy</Link>.</p>

        <h2>Changes and governing law</h2>
        <p>We may update these terms from time to time; the date above shows the latest version. These terms are governed by the laws of India.</p>

        <h2>Contact</h2>
        <p>WhatsApp or call <a href={WHATSAPP_LINK} target="_blank" rel="noopener noreferrer">{CONTACT_DISPLAY}</a>.</p>
      </div></main>
    </>
  );
}
