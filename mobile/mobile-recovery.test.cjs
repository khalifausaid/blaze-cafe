const assert = require('node:assert/strict');
const test = require('node:test');
const { latestRead } = require('./customer-app/latestRead.ts');

test('a late tracking response cannot overwrite another order', async () => {
  const channel = latestRead();
  const results = [];
  let resolveFirst, firstSignal;
  const first = channel.run(signal => {
    firstSignal = signal;
    return new Promise(resolve => { resolveFirst = resolve; });
  }, value => results.push(value), assert.fail);
  await channel.run(async () => 'second', value => results.push(value), assert.fail);
  assert.equal(firstSignal.aborted, true);
  resolveFirst('first');
  await first;
  assert.deepEqual(results, ['second']);
});

test('timeout marks data stale once and the next read recovers', async () => {
  const channel = latestRead(10);
  const results = [];
  await channel.run(signal => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
  }), assert.fail, () => results.push('delayed'));
  await channel.run(async () => 'live', value => results.push(value), assert.fail);
  assert.deepEqual(results, ['delayed', 'live']);
});

test('leaving the screen cancels silently, including late failures', async () => {
  const channel = latestRead();
  const pending = channel.run(async () => { throw new Error('offline'); }, assert.fail, assert.fail);
  channel.cancel();
  await pending;
});

test('both apps have distinct device preview, simulator and store profiles', () => {
  for (const name of ['customer', 'rider']) {
    const { build } = require('./' + name + '-app/eas.json');
    assert.equal(build.preview.distribution, 'internal');
    assert.equal(build.preview.android.buildType, 'apk');
    assert.equal(build.simulator.ios.simulator, true);
    assert.equal(build.production.distribution, 'store');
    assert.equal(build.production.android.buildType, 'app-bundle');
  }
});
