import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = randomUUID();
const row = { riderId: 'rider', assignedAt: new Date(), status: 'ACCEPTED', orderId: 'order' };
let writes = 0;
globalThis.locationDb = {
  deliveryRider: { findFirst: async () => ({ id: 'rider' }) },
  deliveryAssignment: { findFirst: async () => row, findUnique: async () => row },
  riderLocation: { create: async () => { writes++; return {}; } },
};
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === './lib/prisma.js') {
      return { shortCircuit: true, url: 'data:text/javascript,export const prisma = globalThis.locationDb' };
    }
    return next(name, context);
  },
});
const { default: router } = await import('../dist/rider.js');
hooks.deregister();
delete globalThis.locationDb;

async function call(action, token, id = 'delivery') {
  const route = router.stack.find(layer => layer.route?.path === '/assignments/:id/' + action).route;
  const req = { params: { id }, headers: { authorization: 'Bearer ' + token }, body: { latitude: 10, longitude: 20 } };
  const res = {
    code: 200,
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
  };
  let authorized = false;
  route.stack[0].handle(req, res, () => { authorized = true; });
  if (authorized) await route.stack[1].handle(req, res);
  return res;
}

test('background sharing is bound to one accepted assignment and session', async () => {
  const session = jwt.sign({ role: 'RIDER', userId: 'user' }, process.env.JWT_SECRET, { expiresIn: 600 });
  row.status = 'ASSIGNED';
  assert.equal((await call('background', session)).code, 409);
  row.status = 'ACCEPTED';
  const result = await call('background', session);
  assert.equal(result.code, 200);
  const { grant, expiresAt } = result.data;
  assert.ok(expiresAt <= Date.now() + 600000);
  assert.equal((await call('location', session)).code, 200);
  assert.equal((await call('location', grant)).code, 200);
  assert.equal((await call('location', grant, 'other')).code, 403);
  assert.equal((await call('background', grant)).code, 403);
  for (const status of ['CANCELLED', 'DELIVERED']) {
    row.status = status;
    assert.equal((await call('location', grant)).code, 409);
  }
  row.status = 'ACCEPTED';
  row.assignedAt = new Date(row.assignedAt.getTime() + 1);
  assert.equal((await call('location', grant)).code, 404);
  assert.equal(writes, 2);
});
