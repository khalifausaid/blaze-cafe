// Run after npm run build with node --test test/rider-history.test.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Load the built route without initializing the database client.
process.env.JWT_SECRET = randomUUID();
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === './lib/prisma.js') {
      return { shortCircuit: true, url: 'data:text/javascript,export const prisma = globalThis.historyDb' };
    }
    return next(name, context);
  },
});
const db = globalThis.historyDb = {
  deliveryRider: {
    findUnique: ({ where }) => {
      assert.deepEqual(where, { userId: 'user' });
      return { id: 'rider', isActive: true, user: { isActive: true } };
    },
  },
  deliveryAssignment: {},
  $transaction: queries => Promise.all(queries),
};
const { default: router } = await import('../dist/rider.js');
hooks.deregister();
delete globalThis.historyDb;
const route = router.stack.find(layer => layer.route?.path === '/history').route;
const history = route.stack.at(-1).handle;

function run(query) {
  return history({ riderId: 'user', query }, {
    status(code) { this.code = code; return this; },
    json(body) { return { code: this.code ?? 200, ...body }; },
  });
}

test('rejects invalid filters and pages', async () => {
  for (const query of [{ period: 'year' }, { page: '0' }, { page: '-1' }, { page: '1.5' }]) {
    assert.equal((await run(query)).code, 400);
  }
});

test('scopes records, uses IST calendar boundaries and limits the page', async t => {
  const now = new Date('2026-12-01T18:30:00Z');
  t.mock.timers.enable({ apis: ['Date'], now });
  const starts = [];
  db.deliveryAssignment.count = ({ where }) => {
    assert.equal(where.riderId, 'rider');
    assert.equal(where.status, 'DELIVERED');
    assert.deepEqual(where.deliveredAt.lte, now);
    return starts.push(where.deliveredAt.gte.toISOString());
  };
  db.deliveryAssignment.findMany = ({ where, skip, take, select }) => {
    assert.deepEqual(where, {
      riderId: 'rider', status: 'DELIVERED',
      deliveredAt: { gte: new Date('2026-11-29T18:30:00Z'), lte: now },
    });
    assert.deepEqual(select.order, { select: { orderNumber: true } });
    assert.equal(skip, 10);
    assert.equal(take, 11);
    return Array.from({ length: take }, (_, id) => ({
      id, order: { orderNumber: 'B' + id }, deliveredAt: now,
      pickedUpAt: new Date(now.getTime() - 12 * 60000),
    }));
  };
  const result = await run({ period: 'week', page: '2' });
  assert.equal(result.code, 200);
  assert.deepEqual(starts, [
    '2026-12-01T18:30:00.000Z', '2026-11-29T18:30:00.000Z', '2026-11-30T18:30:00.000Z',
  ]);
  assert.deepEqual(result.counts, { today: 1, week: 2, month: 3 });
  assert.equal(result.deliveries.length, 10);
  assert.equal(result.hasMore, true);
  assert.equal(result.deliveries[0].durationMinutes, 12);
});

test('all time retains records with incomplete or inconsistent timestamps', async () => {
  db.deliveryAssignment.count = () => 0;
  db.deliveryAssignment.findMany = ({ where, skip }) => {
    assert.deepEqual(where, { riderId: 'rider', status: 'DELIVERED' });
    assert.equal(skip, 0);
    return [[null, new Date()], [new Date(), null], [new Date(1000), new Date(0)]]
      .map(([pickedUpAt, deliveredAt], id) => ({ id, pickedUpAt, deliveredAt, order: { orderNumber: 'B' + id } }));
  };
  const result = await run({});
  assert.equal(result.hasMore, false);
  assert.deepEqual(result.deliveries.map(row => row.durationMinutes), [null, null, null]);
});
