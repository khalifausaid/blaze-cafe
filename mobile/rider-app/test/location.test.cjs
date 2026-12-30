const assert = require('node:assert/strict');
const test = require('node:test');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');

test('background task drops stale fixes and stops on expiry, cancellation and pause', async () => {
  let stored, task, active = false, uploads = 0, status = 200;
  const modules = {
    'react-native': { Platform: { OS: 'android' } },
    'expo-constants': { default: { executionEnvironment: 'standalone' } },
    'expo-task-manager': {
      isTaskDefined: () => false,
      defineTask: (_, handler) => { task = handler; },
    },
    'expo-location': {
      Accuracy: { Balanced: 3 },
      hasStartedLocationUpdatesAsync: async () => active,
      startLocationUpdatesAsync: async () => { active = true; },
      stopLocationUpdatesAsync: async () => { active = false; },
    },
    'expo-secure-store': {
      setItemAsync: async (_, value) => { stored = value; },
      getItemAsync: async () => stored,
      deleteItemAsync: async () => { stored = undefined; },
    },
  };
  const source = fs.readFileSync(require.resolve('../deliveryLocation.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const api = {};
  vm.runInNewContext(outputText, {
    exports: api, require: name => modules[name], AbortController, setTimeout, clearTimeout,
    fetch: async () => { uploads++; if (!status) throw new Error('Offline'); return { status }; },
  });
  const begin = (ttl = 60000) => api.beginBackground('local', 'test', Date.now() + ttl);
  const fix = (age = 0) => task({ data: { locations: [{
    timestamp: Date.now() - age, coords: { latitude: 10, longitude: 20 },
  }] } });
  await begin();
  await fix(90000);
  assert.equal(uploads, 0);
  await fix();
  assert.equal(uploads, 1);
  await api.stopBackground();
  await fix();
  assert.equal(uploads, 1);
  await begin(-1);
  await fix();
  assert.equal(active, false);
  assert.equal(uploads, 1);
  await begin();
  status = 0;
  await fix();
  assert.equal(active, true);
  assert.equal(uploads, 2);
  status = 200;
  await fix(90000);
  assert.equal(uploads, 2);
  await fix();
  assert.equal(uploads, 3);
  assert.equal(active, true);
  for (status of [401, 403, 404, 409]) {
    await begin();
    await fix();
    assert.equal(active, false);
    assert.equal(stored, undefined);
  }
});
