import type { Metadata } from 'next';
import Link from 'next/link';
import { DELIVERY, fmt } from '@/lib/catalogue';
import { CONTACT_DISPLAY, DELIVERY_TIME, POLICY_UPDATED, WHATSAPP_LINK } from '@/lib/site';

export const metadata: Metadata = { title: 'Shipping Policy', description: 'How and when HAYUM orders are shipped and delivered.' };

export default function ShippingPage() {
  return (
    <>
      <div className="pagehead"><p className="eyebrow">Help</p><h1 className="gold-text">Shipping Policy</h1><p>Last updated {POLICY_UPDATED}</p></div>
      <main><div className="wrap legal">
        <h2>Where we deliver</h2>
        <p>We deliver to addresses within India. Please enter your full delivery address, a nearby landmark, your 6-digit PIN code and a phone number we can reach, so the courier can find you.</p>

        <h2>Delivery time</h2>
        <p>Orders are delivered in about <b>{DELIVERY_TIME}</b>. The time starts once your payment has been checked and your order shows <b>Order Confirmed</b> (not from the moment you place the order). Remote locations and festival or sale periods can take longer.</p>

        <h2>Delivery charge</h2>
        <p>A delivery charge of {fmt(DELIVERY)} per order is shown in your cart and at checkout before you pay.</p>

        <h2>Order status</h2>
        <p>You can follow your order in <Link href="/account#orders">your account</Link>. It moves through: Awaiting payment, Verifying payment, Order Confirmed, Packed, Shipped, Out for delivery and Delivered. When we ship your order, any tracking details we have are shown there.</p>

        <h2>Payment must be confirmed first</h2>
        <p>We pay and dispatch only after we have checked that your UPI payment has reached us. Sending a screenshot on WhatsApp helps us find it, but the order is confirmed only when we see the money in our account.</p>

        <h2>Delays and problems</h2>
        <p>If your order is late, or the courier cannot reach you, message us on WhatsApp with your order number and we will help. Please make sure your phone number and address are correct: we cannot change the address once an order has shipped.</p>

        <h2>Contact</h2>
        <p>WhatsApp or call <a href={WHATSAPP_LINK} target="_blank" rel="noopener noreferrer">{CONTACT_DISPLAY}</a>.</p>
      </div></main>
    </>
  );
}
