import { CartContext } from '../../CartContext';
import type { Cart } from '../../cart';
import { Redirect, Tabs } from 'expo-router';
import { OrderAlertsProvider } from '../../OrderAlerts';
import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { ActivityIndicator, View } from 'react-native';

export default function CustomerTabs() {
  const state = useState<Cart>({});
  const count = Object.values(state[0]).reduce((sum, line) => sum + line.quantity, 0);
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { void SecureStore.getItemAsync('blaze.customer.token').then(token => { setSignedIn(!!token); setReady(true); }); }, []);
  if (!ready) return <View style={{ flex: 1, backgroundColor: '#15100e', justifyContent: 'center' }}><ActivityIndicator color="#ffad68" /></View>;
  if (!signedIn) return <Redirect href="/login" />;
  return <CartContext.Provider value={state}><OrderAlertsProvider><Tabs screenOptions={{ headerShown: false, tabBarStyle: { backgroundColor: '#211913', borderTopColor: '#584034' }, tabBarIconStyle: { display: 'none' }, tabBarLabelStyle: { fontSize: 14, fontWeight: '700', marginVertical: 'auto' }, tabBarActiveTintColor: '#ffce87', tabBarInactiveTintColor: '#d4c0ae' }}>
    <Tabs.Screen name="index" options={{ title: 'Menu', tabBarLabel: 'Menu' }} />
    <Tabs.Screen name="cart" options={{ title: 'Cart', tabBarLabel: count ? 'Cart (' + count + ')' : 'Cart' }} />
    <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarLabel: 'Orders' }} />
    <Tabs.Screen name="account" options={{ title: 'Account', tabBarLabel: 'Account' }} />
  </Tabs></OrderAlertsProvider></CartContext.Provider>;
}
