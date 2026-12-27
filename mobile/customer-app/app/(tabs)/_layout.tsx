import { Redirect, Tabs } from 'expo-router';
import { OrderAlertsProvider } from '../../OrderAlerts';
import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { ActivityIndicator, View } from 'react-native';

export default function CustomerTabs() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { void SecureStore.getItemAsync('blaze.customer.token').then(token => { setSignedIn(!!token); setReady(true); }); }, []);
  if (!ready) return <View style={{ flex: 1, backgroundColor: '#090909', justifyContent: 'center' }}><ActivityIndicator color="#7187ff" /></View>;
  if (!signedIn) return <Redirect href="/login" />;
  return <OrderAlertsProvider><Tabs screenOptions={{ headerShown: false, tabBarStyle: { backgroundColor: '#111114', borderTopColor: '#303036', height: 64, paddingTop: 7, paddingBottom: 8 }, tabBarActiveTintColor: '#f6f6f6', tabBarInactiveTintColor: '#a4a4aa' }}>
    <Tabs.Screen name="index" options={{ title: 'Menu', tabBarLabel: 'Menu' }} />
    <Tabs.Screen name="cart" options={{ title: 'Cart', tabBarLabel: 'Cart' }} />
    <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarLabel: 'Orders' }} />
    <Tabs.Screen name="account" options={{ title: 'Account', tabBarLabel: 'Account' }} />
  </Tabs></OrderAlertsProvider>;
}
