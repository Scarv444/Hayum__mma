/* Stock rules shared by the storefront, cart, checkout and admin. Run with:  npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOut, itemStatus, maxQty, stockStatus } from '../lib/catalogue.ts';

const P = (stock: number | null, sizes: { label: string; stock: number | null }[] = []) => ({ stock, sizes });

test('stockStatus follows the exact rules: 0 out, 1-5 low, 6+ in', () => {
  assert.equal(stockStatus(0), 'out');
  assert.equal(stockStatus(1), 'low');
  assert.equal(stockStatus(5), 'low');
  assert.equal(stockStatus(6), 'in');
  assert.equal(stockStatus(12), 'in');
  assert.equal(stockStatus(4), 'low');
});

test('stock that is not set (null) counts as in stock; a negative never counts as available', () => {
  assert.equal(stockStatus(null), 'in');
  assert.equal(stockStatus(undefined), 'in');
  assert.equal(stockStatus(-1), 'out');
});

test('a product is out when its stock is 0 or every size is 0', () => {
  assert.equal(isOut(P(0)), true);
  assert.equal(isOut(P(null, [{ label: 'M', stock: 0 }, { label: 'L', stock: 0 }])), true);
  assert.equal(isOut(P(null, [{ label: 'M', stock: 0 }, { label: 'L', stock: 3 }])), false);
  assert.equal(itemStatus(P(0)), 'out');
});

test('item status uses product stock first, otherwise the total of tracked sizes', () => {
  assert.equal(itemStatus(P(3)), 'low');
  assert.equal(itemStatus(P(20)), 'in');
  assert.equal(itemStatus(P(null, [{ label: 'S', stock: 2 }, { label: 'M', stock: 2 }])), 'low');
  assert.equal(itemStatus(P(null, [{ label: 'S', stock: 2 }, { label: 'M', stock: null }])), 'in');
});

test('maxQty never exceeds stock, the size stock, or the 10-per-item cap', () => {
  assert.equal(maxQty(P(0), ''), 0);
  assert.equal(maxQty(P(3), ''), 3);
  assert.equal(maxQty(P(20), ''), 10);
  assert.equal(maxQty(P(null), ''), 10);
  assert.equal(maxQty(P(20, [{ label: 'M', stock: 2 }]), 'M'), 2);
  assert.equal(maxQty(P(1, [{ label: 'M', stock: 9 }]), 'M'), 1);
  assert.equal(maxQty(undefined, ''), 10);
});
