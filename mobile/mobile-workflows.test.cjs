// Run with Node 22.18+ using node --test mobile/mobile-workflows.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { adjust, limit, reconcile } = require('./customer-app/cart.ts');
const { secondsLeft } = require('./rider-app/offerTime.ts');

const dish = { id: 'one', price: 100, name: 'Wrap', isAvailable: true };
const cart = adjust({}, dish, 2);

test('tracked stock limits increases but permits removal after a stock drop', () => {
  const last = { ...dish, trackInventory: true, stockQuantity: 1 };
  const updated = reconcile(cart, [last]);
  assert.equal(updated.one.quantity, 2);
  assert.equal(limit(last), 1);
  assert.equal(adjust(updated, last, 1), updated);
  assert.equal(adjust(updated, last, -1).one.quantity, 1);
  assert.equal(limit({ ...last, stockQuantity: 0 }), 0);
  assert.equal(limit({ ...dish, stockQuantity: 0 }), 20);
});

test('missing items remain removable and reappear at their current price', () => {
  const missing = reconcile(cart, []);
  assert.equal(limit(missing.one.product), 0);
  assert.deepEqual(adjust(missing, missing.one.product, -2), {});
  const fresh = reconcile(missing, [{ ...dish, price: 120 }]);
  assert.equal(fresh.one.product.price, 120);
  assert.equal(fresh.one.quantity, 2);
  assert.equal(cart.one.product.price, 100);
});

test('offer expires exactly at the minute boundary even after backgrounding', () => {
  const start = '2026-01-01T00:00:00Z';
  const now = Date.parse(start);
  assert.equal(secondsLeft(start, now), 60);
  assert.equal(secondsLeft(start, now + 59999), 1);
  assert.equal(secondsLeft(start, now + 60000), 0);
  assert.equal(secondsLeft(start, now + 120000), 0);
  assert.equal(secondsLeft('invalid', now), 0);
});
