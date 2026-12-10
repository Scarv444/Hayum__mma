import type { Metadata } from 'next';
import AnalyticsChoice from '@/components/AnalyticsChoice';
import { CONTACT_DISPLAY, POLICY_UPDATED, WHATSAPP_LINK } from '@/lib/site';

export const metadata: Metadata = { title: 'Privacy Policy', description: 'What personal information HAYUM collects, why, and your choices.' };

export default function PrivacyPage() {
  return (
    <>
      <div className="pagehead"><p className="eyebrow">Legal</p><h1 className="gold-text">Privacy Policy</h1><p>Last updated {POLICY_UPDATED}</p></div>
      <main><div className="wrap legal">
        <p className="lead">This explains what personal information HAYUM collects when you use this website, how we use it, and the choices you have.</p>

        <h2>What we collect</h2>
        <ul>
          <li><b>Account details:</b> your name and email, and your phone number if you give it. If you sign in with Google, Google shares your name and email with us. We never see your Google password.</li>
          <li><b>Order details:</b> what you ordered, your delivery name, address, PIN code, landmark and phone number, and the status of your payment and delivery. If you order again, your last delivery address is saved on your account so we can fill it in for you.</li>
          <li><b>Your cart and likes</b>, so they stay with your account on every device.</li>
          <li><b>Reviews:</b> if you write a review, your rating, text and any photos or videos you add, and the name you type. You don’t need an account. A review is public on the product page as soon as you submit it, and may also appear on the home page. We may remove reviews.</li>
          <li><b>Payment:</b> you pay by UPI directly to our UPI ID. We do not collect or store your card, bank or UPI PIN details. If you send a payment screenshot on WhatsApp, we use it only to find your payment.</li>
          <li><b>Anonymous usage analytics, only if you allow it:</b> pages and products viewed, what you add to your cart, and how you arrived at the site, linked to a random ID and not to your name. We never collect passwords or payment details this way.</li>
        </ul>

        <h2>Why we use it</h2>
        <ul>
          <li>To create your account, take and deliver your orders and check your payment.</li>
          <li>To email you about your order, for example the &ldquo;Order Confirmed&rdquo; message.</li>
          <li>To answer your questions and keep the site secure.</li>
          <li>With your permission only: to understand which products and pages people use, so we can improve the shop.</li>
        </ul>

        <h2>Who handles it for us</h2>
        <p>We use trusted services to run the site: Supabase (secure database and sign-in), Resend (to send order emails), and Google if you choose Google sign-in. If you message us on WhatsApp, WhatsApp&rsquo;s own privacy terms apply to that chat. We do not sell your personal information.</p>

        <h2>Cookies and storage</h2>
        <p>We use essential cookies and browser storage to keep you signed in and remember your cart. Analytics storage is used only if you allow it.</p>

        <h2>Your analytics choice</h2>
        <p>You can change your mind at any time:</p>
        <AnalyticsChoice />

        <h2>How long we keep it</h2>
        <p>We keep order records for as long as needed to run the business, handle any problem with an order, and meet legal and accounting duties. Anonymous analytics are kept in a form that does not identify you.</p>

        <h2>Your rights</h2>
        <p>You can ask us to show you the personal information we hold about you, correct it, or delete your account. Some order records may have to be kept for legal or accounting reasons. To make a request, contact us as below and we will respond.</p>

        <h2>Contact</h2>
        <p>WhatsApp or call <a href={WHATSAPP_LINK} target="_blank" rel="noopener noreferrer">{CONTACT_DISPLAY}</a>.</p>
      </div></main>
    </>
  );
}
