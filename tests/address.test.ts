/* Reading the customer's saved delivery address safely. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSavedAddress } from '../lib/address.ts';

const good = { name: 'A B', phone: '9876543210', house: '24', city: 'Guwahati', address: '5 Main Rd', landmark: 'Mall', pin: '781001' };

test('a valid saved address is returned, and extra fields such as notes are dropped', () => {
  assert.deepEqual(parseSavedAddress(good), good);
  assert.deepEqual(parseSavedAddress({ ...good, notes: 'gate code 1234' }), good);
});

test('an address saved before the City field existed still loads, with an empty city', () => {
  const { city: _omit, ...old } = good;
  assert.deepEqual(parseSavedAddress(old), { ...good, city: '' });
  assert.equal(parseSavedAddress({ ...good, city: 5 })?.city, '');
});

test('missing or malformed values give an empty form instead of a crash', () => {
  for (const bad of [null, undefined, 'x', 5, [good], {}, { ...good, pin: undefined }, { ...good, pin: 781001 }]) {
    assert.equal(parseSavedAddress(bad), null);
  }
});
