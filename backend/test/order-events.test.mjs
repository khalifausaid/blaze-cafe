// Run after building backend and installing frontend dependencies.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { attachOrderEvents, orderChanged } from '../dist/orderEvents.js';

const { io } = createRequire(new URL('../../frontend/package.json', import.meta.url))('socket.io-client');

test('private order events, role validation and reconnect', { timeout: 12000 }, async t => {
  const key = randomUUID();
  const server = createServer();
  const events = attachOrderEvents(server, key, async id => ({ a: 'first', b: 'second' })[id]);
  const clients = [];
  t.after(async () => {
    clients.forEach(client => client.disconnect());
    await events.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  function connect(userId, role = 'CUSTOMER', expiresIn = 60) {
    const token = jwt.sign({ role, userId }, key, { expiresIn });
    const client = io('http://127.0.0.1:' + server.address().port, {
      auth: { token }, path: '/api/socket.io', forceNew: true, reconnectionDelay: 50,
    });
    clients.push(client);
    return client;
  }
  await once(connect('first', 'RIDER'), 'connect_error');
  await once(connect('first', 'CUSTOMER', -1), 'connect_error');
  const a = connect('first');
  const b = connect('second');
  const seen = [];
  a.on('order:changed', event => seen.push(['a', event]));
  b.on('order:changed', event => seen.push(['b', event]));
  await Promise.all([once(a, 'connect'), once(b, 'connect')]);
  const first = once(a, 'order:changed');
  orderChanged('unknown');
  orderChanged('a', 'location');
  await first;
  const second = once(b, 'order:changed');
  orderChanged('b');
  await second;
  const reconnect = once(a, 'connect');
  a.io.engine.close();
  await reconnect;
  const again = once(a, 'order:changed');
  orderChanged('a');
  await again;
  assert.deepEqual(seen, [
    ['a', { orderId: 'a', kind: 'location' }],
    ['b', { orderId: 'b', kind: 'status' }],
    ['a', { orderId: 'a', kind: 'status' }],
  ]);
});
