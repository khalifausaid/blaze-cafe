const test = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const app = createRequire(path.join(__dirname, 'customer-app/package.json'));
const ts = app('typescript');
const React = app('react');
const { renderToStaticMarkup } = app('react-dom/server');
const delivery = require('./customer-app/delivery.ts');

// Render the real component with inert native primitives. This checks content, not native layout.
function render(data) {
  const native = ({ children }) => React.createElement('div', null, children);
  const modules = {
    react: React,
    'react/jsx-runtime': app('react/jsx-runtime'),
    './delivery': delivery,
    './MenuArt': { Reveal: native },
    'react-native': {
      View: native, Pressable: native, Text: native, StyleSheet: { create: x => x },
      Animated: { View: native, Value: class { interpolate() { return 0; } } },
    },
  };
  const source = fs.readFileSync(app.resolve('./DeliveryDetails.tsx'), 'utf8');
  const { outputText } = ts.transpileModule(source, {compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  }});
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: id => modules[id] });
  const order = {
    orderNumber: 'B123', items: [{ productName: 'Veg wrap', quantity: 2, itemTotal: '198' }],
    subtotal: 198, totalAmount: 228.50, deliveryFee: 25, taxAmount: 5.50,
    paymentMethod: 'CASH_ON_DELIVERY', paymentStatus: 'PENDING',
  };
  return renderToStaticMarkup(React.createElement(exports.Delivery, { data, order, motion: false }));
}

test('delivery view shows the current rider, destination and accurate bill', () => {
  const data = {
    orderStatus: 'OUT_FOR_DELIVERY', orderNumber: 'B123',
    address: { addressLine: 'Apartment 508', postalCode: '000000', landmark: 'Station' },
    rider: { name: 'Test courier', vehicleNumber: 'Test vehicle', phone: '12345' },
    latestLocation: { latitude: '10', longitude: '20', recordedAt: '2026-01-01T00:00:00Z' },
    statusHistory: [{status:'RIDER_ASSIGNED', note: 'RIDER_OFFER:first:sent'}],
  };
  const html = render(data);
  for (const value of ['Apartment 508', 'Station', 'Test courier', 'Test vehicle', 'Call rider',
    'Open last location', 'On the way', 'Veg wrap', '₹228.50']) assert.ok(html.includes(value), value);
  assert.doesNotMatch(html, /Rider assigned|RIDER_OFFER|NaN/);
  assert.doesNotMatch(render({...data, orderStatus: 'DELIVERED'}), /Call rider|Open last location/);
  assert.match(render({orderStatus: 'READY'}), /Waiting for a delivery partner/);
});

test('ignore invalid map data and internal dispatch records', () => {
  for (const latitude of [null, '', 91, 'invalid']) {
    assert.equal(delivery.coordinates({latitude, longitude: 0}), null);
  }
  assert.equal(delivery.coordinates({latitude: 0, longitude: 0}), '0,0');
  assert.deepEqual(delivery.milestones([{note:'RIDER_ALERT:open'}, {status:'READY'}]), [{status:'READY'}]);
});

test('primary and secondary text and actions clear 4.5:1 contrast', () => {
  function luminance(hex) {
    const channels = hex.slice(1).match(/../g).map(pair => parseInt(pair,16)/255)
      .map(c => c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4);
    return channels[0]*0.2126 + channels[1]*0.7152 + channels[2]*0.0722;
  }
  function check(light, dark) {
    assert.ok((luminance(light)+0.05)/(luminance(dark)+0.05) >= 4.5, light+' on '+dark);
  }
  for (const name of ['customer','rider']) {
    const source = fs.readFileSync(path.join(__dirname, name+'-app/App.tsx'),'utf8');
    const color = key => source.match(new RegExp(key + ": '(#[a-fA-F0-9]{6})'"))[1];
    for (const text of ['text','muted','gold','green']) {
      for (const bg of ['bg','panel','card']) check(color(text),color(bg));
    }
    check('#ffffff',color('chilli'));
  }
  check('#ffffff','#167459');
  check('#ffad8c','#382037');
});
