import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === './lib/prisma.js') {
      return { shortCircuit: true, url: 'data:text/javascript,export const prisma = globalThis.pushDb' };
    }
    return next(name, context);
  },
});
const db = globalThis.pushDb = { deliveryAssignment: {} };
const { scanOffers, registerDevice, removeDevice, closeOffer } = await import('../dist/riderPush.js');
hooks.deregister();
delete globalThis.pushDb;

test('one offer, one reminder, then expiry and reassignment on the same record', async t => {
  const start = 1_800_000_000_000;
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const messages = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    messages.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ data: { status: 'ok' } }) };
  });
  const row = { id: 'assignment', riderId: 'first', assignedAt: new Date(start) };
  db.deliveryAssignment.findMany = async ({ where }) => {
    assert.equal(where.status, 'ASSIGNED');
    assert.equal(where.order.status, 'READY');
    assert.equal(where.rider.isOnline, true);
    return [row];
  };
  registerDevice('first', 'device1', start + 120000);
  registerDevice('second', 'device2', start + 120000);
  await Promise.all([scanOffers(), scanOffers()]);
  t.mock.timers.tick(29999);
  await scanOffers();
  assert.equal(messages.length, 1);
  assert.equal(messages[0].expiration, (start + 60000) / 1000);
  t.mock.timers.tick(1);
  await scanOffers();
  await scanOffers();
  t.mock.timers.tick(30000);
  await scanOffers();
  closeOffer('first', 'expired');
  row.riderId = 'second';
  row.assignedAt = new Date();
  await scanOffers();
  closeOffer('second', 'cancelled');
  removeDevice('second', 'device2');
  closeOffer('second', 'cancelled');
  assert.deepEqual(messages.map(m => [m.to, m.data.event]), [
    ['device1', 'offer'], ['device1', 'reminder'], ['device1', 'expired'],
    ['device2', 'offer'], ['device2', 'cancelled'],
  ]);
  removeDevice('first', 'device1');
});

test('device moves to the current rider and stops receiving after session expiry', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const send = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, json: async () => ({ data: { status: 'ok' } }),
  }));
  registerDevice('a', 'shared', Date.now() + 1000);
  registerDevice('b', 'shared', Date.now() + 1000);
  closeOffer('a', 'cancelled');
  assert.equal(send.mock.callCount(), 0);
  closeOffer('b', 'cancelled');
  t.mock.timers.tick(1000);
  closeOffer('b', 'expired');
  assert.equal(send.mock.callCount(), 1);
  removeDevice('b', 'shared');
});
