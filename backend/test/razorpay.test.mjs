import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { startTest, testAvailable, verifyTest } from '../dist/razorpayTest.js';

const secret = randomUUID();
const response = () => ({
  code: 200,
  status(code) { this.code = code; return this; },
  json(data) { this.data = data; return this; },
});
const proof = {
  razorpay_order_id: 'order_Test1', razorpay_payment_id: 'pay_Test1',
  razorpay_signature: createHmac('sha256', secret).update('order_Test1|pay_Test1').digest('hex'),
};
const captured = {
  order_id: 'order_Test1', id: 'pay_Test1', currency: 'INR', amount: 12345,
  status: 'captured', captured: true, amount_refunded: 0,
};
const ok = data => ({ ok: true, json: async () => data });

test('missing and non-test configuration cannot open checkout', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error(); });
  process.env.RAZORPAY_TEST_KEY_ID = 'disabled';
  process.env.RAZORPAY_TEST_KEY_SECRET = secret;
  assert.equal(testAvailable(), false);
  assert.equal((await startTest('a', 100, response())).code, 503);
  process.env.RAZORPAY_TEST_KEY_ID = 'rzp_test_fixture';
  delete process.env.RAZORPAY_TEST_KEY_SECRET;
  assert.equal(testAvailable(), false);
  assert.equal(fetch.mock.callCount(), 0);
});

test('test checkout uses database prices and never creates a cafe order', async t => {
  process.env.RAZORPAY_TEST_KEY_ID = 'rzp_test_fixture';
  process.env.RAZORPAY_TEST_KEY_SECRET = secret;
  process.env.JWT_SECRET = randomUUID();
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name === './lib/prisma.js') {
        return { shortCircuit: true, url: 'data:text/javascript,export const prisma = globalThis.checkoutDb' };
      }
      return next(name, context);
    },
  });
  let transactions = 0;
  globalThis.checkoutDb = {
    product: { findMany: async () => [{ id: 'p', price: 100, discountedPrice: 93.45, isAvailable: true }] },
    restaurantSetting: { findFirst: async () => ({ deliveryFee: 30, minimumOrder: 0 }) },
    address: { findFirst: async () => ({ id: 'address' }) },
    $transaction: () => { transactions++; throw new Error(); },
  };
  const { default: router } = await import('../dist/customer.js');
  hooks.deregister();
  delete globalThis.checkoutDb;
  const start = router.stack.find(l => l.route?.path === '/razorpay/test' && l.route.methods.post);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.razorpay.com/v1/orders');
    const payload = JSON.parse(options.body);
    assert.equal(payload.amount, 12345);
    return ok({ ...payload, status: 'created', id: 'order_Test1' });
  });
  const result = await start.route.stack.at(-1).handle({
    customerId: 'a',
    body: { addressId: 'address', totalAmount: 1, items: [{ productId: 'p', quantity: 1, price: 1 }] },
  }, response());
  assert.equal(result.code, 200);
  assert.equal(result.data.amount, 12345);
  assert.equal(transactions, 0);
  assert.equal(JSON.stringify(result.data).includes(secret), false);
});

test('only the owner can verify a signed, captured, matching INR test payment', async t => {
  process.env.RAZORPAY_TEST_KEY_ID = 'rzp_test_fixture';
  process.env.RAZORPAY_TEST_KEY_SECRET = secret;
  let payment = captured;
  const fetch = t.mock.method(globalThis, 'fetch', async url => url.endsWith('/orders')
    ? ok({ id: 'order_Test1', amount: 12345, currency: 'INR', status: 'created' }) : ok(payment));
  await startTest('a', 123.45, response());
  assert.equal((await verifyTest('b', proof, response())).code, 409);
  assert.equal((await verifyTest('a', { ...proof, razorpay_signature: '0'.repeat(64) }, response())).code, 400);
  assert.equal(fetch.mock.callCount(), 1);
  for (const change of [{ currency: 'USD' }, { amount: 1 }, { status: 'authorized' },
    { captured: false }, { amount_refunded: 10 }, { order_id: 'other' }, { id: 'other' }]) {
    payment = { ...captured, ...change };
    assert.equal((await verifyTest('a', proof, response())).code, 409);
  }
  payment = captured;
  assert.equal((await verifyTest('a', proof, response())).data.verified, true);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 16 * 60000 });
  assert.equal((await verifyTest('a', proof, response())).code, 409);
});
