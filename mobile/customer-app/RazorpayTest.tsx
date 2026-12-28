import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';

const endpoint = '/customer/razorpay/test';
const native = Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient';

export function RazorpayTest({ request, cart, busy, onBusy }: {
  request: (path: string, options?: RequestInit) => Promise<any>;
  cart: object;
  busy: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const [available, setAvailable] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!native) return;
    let current = true;
    void request(endpoint).then(data => {
      if (current) setAvailable(data.enabled === true);
    }).catch(() => {});
    return () => { current = false; };
  }, [request]);

  async function run() {
    setNotice('');
    onBusy(true);
    try {
      const options = await request(endpoint, { method: 'POST', body: JSON.stringify(cart) });
      if (!/^rzp_test_[a-zA-Z0-9]+$/.test(options.key)) throw new Error('Only test mode is allowed.');
      const sdk = await import('react-native-razorpay');
      const proof = await sdk.default.open(options).catch(() => {
        throw new Error('Test cancelled or unsuccessful. Your cart is unchanged.');
      });
      const receipt = await request(endpoint + '/verify', {
        method: 'POST', body: JSON.stringify(proof),
      });
      if (!receipt.verified) throw new Error('Unverified payment.');
      setNotice(`Verified test · ₹${(receipt.amount / 100).toFixed(2)} · ${receipt.reference}. No order placed.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Test unavailable. Please retry.');
    } finally {
      onBusy(false);
    }
  }

  if (!available) return null;
  return <View style={s.panel}>
    <Text style={s.title}>Razorpay sandbox</Text>
    <Text style={s.note}>Use test UPI or card details only. No money moves and no food order is sent.</Text>
    <Pressable accessibilityRole="button" disabled={busy} onPress={run} style={s.button}>
      <Text style={s.label}>Test Razorpay</Text>
    </Pressable>
    {!!notice && <Text accessibilityLiveRegion="polite" style={s.note}>{notice}</Text>}
  </View>;
}
const s = StyleSheet.create({
  panel: { padding: 16, backgroundColor: '#261d18', gap: 10, borderRadius: 18 },
  title: { color: '#fff4e1', fontSize: 18, fontWeight: '800' },
  note: { color: '#f0d9c0', lineHeight: 21 },
  button: { backgroundColor: '#ffcf76', padding: 14, borderRadius: 16 },
  label: { color: '#351708', fontWeight: '800', textAlign: 'center' },
});
