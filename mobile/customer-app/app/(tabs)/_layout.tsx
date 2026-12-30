import { CartContext } from '../../CartContext';
import type { Cart } from '../../cart';
import { Redirect, Tabs } from 'expo-router';
import { OrderAlertsProvider } from '../../OrderAlerts';
import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';

export default function CustomerTabs() {
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 320;
  const state = useState<Cart>({});
  const count = Object.values(state[0]).reduce((sum, line) => sum + line.quantity, 0);
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    void SecureStore.getItemAsync('blaze.customer.token').then((token) => {
      setSignedIn(!!token);
      setReady(true);
    });
  }, []);
  if (!ready)
    return (
      <View style={{ flex: 1, backgroundColor: '#15111d', justifyContent: 'center' }}>
        <ActivityIndicator color="#ffad68" />
      </View>
    );
  if (!signedIn) return <Redirect href="/login" />;
  return (
    <CartContext.Provider value={state}>
      <OrderAlertsProvider>
        <Tabs
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarHideOnKeyboard: true,
            tabBarStyle: { backgroundColor: '#211b2c', borderTopColor: '#46394f', paddingTop: 4 },
            tabBarLabelPosition: 'below-icon',
            tabBarAllowFontScaling: false,
            tabBarLabelStyle: { fontSize: compact ? 11 : 12, fontWeight: '700' },
            tabBarActiveTintColor: '#ff9976',
            tabBarInactiveTintColor: '#c8bdcf',
            tabBarBadgeStyle: { backgroundColor: '#ff9976', color: '#251324', fontWeight: '800' },
            tabBarIcon: ({ color, focused }) => (
              <View
                style={{
                  width: 42,
                  height: 26,
                  borderRadius: 16,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: focused ? '#512736' : 'transparent',
                }}
              >
                <SymbolIcon name={route.name} color={color ?? '#c8bdcf'} />
              </View>
            ),
          })}
        >
          <Tabs.Screen name="index" options={{ title: 'Menu', tabBarLabel: 'Menu' }} />
          <Tabs.Screen
            name="cart"
            options={{
              title: 'Cart',
              tabBarLabel: 'Cart',
              tabBarBadge: count ? (count > 99 ? '99+' : count) : undefined,
            }}
          />
          <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarLabel: 'Orders' }} />
          <Tabs.Screen name="account" options={{ title: 'Account', tabBarLabel: 'Account' }} />
        </Tabs>
      </OrderAlertsProvider>
    </CartContext.Provider>
  );
}

function SymbolIcon({ name, color }: { name: string; color: import('react-native').ColorValue }) {
  const stroke = { borderColor: color, borderWidth: 2 };
  if (name === 'account')
    return (
      <>
        <View style={{ ...stroke, width: 9, height: 9, borderRadius: 5 }} />
        <View
          style={{
            ...stroke,
            width: 18,
            height: 8,
            marginTop: 1,
            borderTopLeftRadius: 9,
            borderTopRightRadius: 9,
          }}
        />
      </>
    );
  if (name === 'cart')
    return (
      <>
        <View
          style={{
            ...stroke,
            width: 10,
            height: 6,
            borderBottomWidth: 0,
            borderTopLeftRadius: 6,
            borderTopRightRadius: 6,
          }}
        />
        <View style={{ ...stroke, width: 18, height: 13, borderRadius: 4 }} />
      </>
    );
  if (name === 'orders')
    return (
      <View style={{ ...stroke, padding: 3, borderRadius: 3, gap: 3 }}>
        {[1, 2].map((i) => (
          <View key={i} style={{ width: 8, height: 2, backgroundColor: color }} />
        ))}
      </View>
    );
  return (
    <View style={{ flexDirection: 'row', width: 19, flexWrap: 'wrap', gap: 3 }}>
      {[1, 2, 3, 4].map((i) => (
        <View key={i} style={{ ...stroke, width: 8, height: 8, borderRadius: 3 }} />
      ))}
    </View>
  );
}
