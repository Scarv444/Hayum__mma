/* The customer and shop-owner emails: content, and that nothing typed by a customer can inject HTML. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAdminAlert, buildConfirmationEmail, esc } from '../lib/email.ts';

const data = {
  to: 'a@b.co', order_number: 'HYM-ABC123DEF4', customer_name: 'Asha Rao',
  items: [
    { name: 'H1 Royal Boxing Gloves — White', qty: 2, size: 'One Size 18+', unit_price: 1999 },
    { name: 'Ryan Garcia Graphic Tee', qty: 1, size: 'M - Medium', unit_price: 799 },
  ],
  subtotal: 4797, delivery_fee: 100, total: 4897,
  address: { name: 'Asha Rao', house: '24', city: 'Guwahati', address: '5 Main Rd', pin: '781001', landmark: 'Opp. Mall' },
};

test('confirmation email has the order number, items, quantities, totals, address and link', () => {
  const r = buildConfirmationEmail(data, 'https://hayum.example/account#orders');
  assert.equal(r.subject, 'Order Confirmed — HAYUM HYM-ABC123DEF4');
  for (const s of ['HYM-ABC123DEF4', 'H1 Royal Boxing Gloves', 'Qty 2', 'Ryan Garcia Graphic Tee', 'Qty 1', '3,998', '4,897', 'Guwahati', 'PIN 781001', 'Thank you, Asha!']) {
    assert.ok(r.html.includes(s), 'html should include ' + s);
  }
  assert.ok(r.html.includes('href="https://hayum.example/account#orders"'));
  assert.ok(r.text.includes('HYM-ABC123DEF4') && r.text.includes('4,897') && r.text.includes('https://hayum.example/account#orders'));
});

test('hostile customer text is escaped, never injected as HTML', () => {
  const evil = buildConfirmationEmail({
    ...data, customer_name: '<script>alert(1)</script> Bob',
    items: [{ name: '<img src=x onerror=alert(1)>', qty: 1, size: '"><b>', unit_price: 1 }],
    address: { ...data.address, landmark: '<b onmouseover=x>' },
  }, 'https://hayum.example/x');
  assert.ok(!evil.html.includes('<script'));
  assert.ok(!evil.html.includes('<img src=x'));
  assert.ok(evil.html.includes('&lt;b onmouseover'));
  assert.equal(esc(`a&b"c'd<e>`), 'a&amp;b&quot;c&#39;d&lt;e&gt;');
});

test('only http(s) links without quotes become the button', () => {
  assert.ok(!buildConfirmationEmail(data, 'javascript:alert(1)').html.includes('View your order'));
  assert.ok(!buildConfirmationEmail(data, 'https://x.example/"onclick="evil').html.includes('onclick='));
});

test('an old order without a city still builds', () => {
  const r = buildConfirmationEmail({ ...data, address: { ...data.address, city: undefined } }, 'https://h.example/a');
  assert.ok(r.html.includes('5 Main Rd') && !r.html.includes('Guwahati'));
});

test('shop-owner alerts say what happened and escape the customer name', () => {
  const a = buildAdminAlert({ kind: 'payment_sent', order_number: 'HYM-ABC123DEF4', customer_name: '<b>X</b>', phone: '9999999999', total: 1999, item_count: 2 }, 'https://hayum.example/admin/HYM-ABC123DEF4');
  assert.ok(a.subject.startsWith('Customer says paid — HYM-ABC123DEF4'));
  assert.ok(a.html.includes('&lt;b&gt;X') && !a.html.includes('<b>X</b>'));
  assert.ok(buildAdminAlert({ kind: 'new_order', order_number: 'HYM-1234', customer_name: 'A', phone: '1', total: 1, item_count: 1 }, '').subject.startsWith('New order'));
});
