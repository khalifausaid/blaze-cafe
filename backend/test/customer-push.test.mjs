import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const row = { customerId: 'a', customer: { isActive: true }, deliveryAssignment: null };
globalThis.ordersDb = { order: { findUnique: async () => row } };
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === './lib/prisma.js') {
      return { shortCircuit: true, url: 'data:text/javascript,export const prisma = globalThis.ordersDb' };
    }
    return next(name, context);
  },
});
const { updateCustomerDevice: update, sendUpdate } = await import('../dist/customerPush.js');
hooks.deregister();
delete globalThis.ordersDb;

function provider(t, result = { status: 'ok' }) {
  const messages = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    messages.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ data: result }) };
  });
  return messages;
}

test('order progress reaches the owner once and skips pending offers and stale events', async t => {
  const messages = provider(t);
  update('a', 'phone1', Date.now() + 60000, true);
  update('b', 'phone2', Date.now() + 60000, true);
  row.status = 'READY';
  row.deliveryAssignment = { status: 'ASSIGNED' };
  await sendUpdate('one', 'RIDER_ASSIGNED');
  await sendUpdate('one', 'PREPARING');
  await sendUpdate('one', 'AT_RESTAURANT');
  assert.equal(messages.length, 0);
  row.deliveryAssignment.status = 'ACCEPTED';
  const stages = ['PLACED', 'CONFIRMED', 'PREPARING', 'READY', 'RIDER_ASSIGNED',
    'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REJECTED'];
  for (const status of stages) {
    row.status = status;
    await Promise.all([sendUpdate('one', status), sendUpdate('one', status)]);
  }
  assert.equal(messages.length, stages.length);
  for (const message of messages) {
    assert.equal(message.to, 'phone1');
    assert.deepEqual(message.data, { screen: 'orders' });
    assert.equal(message.channelId, 'orders');
  }
});

test('device transfer, opt-out, inactive account and session expiry suppress alerts', async t => {
  const messages = provider(t);
  row.status = 'CONFIRMED';
  update('a', 'shared', Date.now() + 60000, true);
  update('b', 'shared', Date.now() + 60000, true);
  await sendUpdate('two', row.status);
  update('a', 'phone', Date.now() + 60000, true);
  update('a', 'phone', 0, false);
  await sendUpdate('three', row.status);
  update('a', 'phone', Date.now() - 1, true);
  await sendUpdate('four', row.status);
  update('a', 'phone', Date.now() + 60000, true);
  row.customer.isActive = false;
  await sendUpdate('five', row.status);
  row.customer.isActive = true;
  assert.equal(messages.length, 0);
});

test('provider removes unregistered devices', async t => {
  const messages = provider(t, { status: 'error', details: { error: 'DeviceNotRegistered' } });
  update('a', 'removed', Date.now() + 60000, true);
  row.status = 'CANCELLED';
  await sendUpdate('six', row.status);
  await sendUpdate('seven', row.status);
  assert.equal(messages.length, 1);
});
