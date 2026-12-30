import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';

const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
const supported = Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient' && !!projectId;
const preference = 'blaze.customer.alerts';
const off = supported
  ? 'Get updates when the cafe confirms, prepares or delivers your order.'
  : 'Push alerts require a linked Android or iOS build. Check Orders for live updates.';
type Subscription = { address: string; api: string; customer: string };

async function call(api: string, token: string, path: string, body?: object) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const result = await fetch(api + '/customer/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!result.ok) throw new Error('Unable to update alerts.');
    return await result.json();
  } finally {
    clearTimeout(timer);
  }
}

async function saved(): Promise<Subscription | null> {
  const value = await SecureStore.getItemAsync(preference);
  return value ? JSON.parse(value) : null;
}

function usePreferences() {
  const [message, setMessage] = useState(off);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listeners] = useState(() => new Set<() => void>());
  const subscribe = useCallback((listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, [listeners]);
  const work = useRef({ pending: Promise.resolve(), leaving: false });

  const update = useCallback((action: 'restore' | 'enable' | 'disable') => {
    if (!supported) return Promise.resolve(true);
    const run = async () => {
      if (work.current.leaving && action !== 'disable') return true;
      setBusy(true);
      try {
        const previous = await saved();
        if (!previous && action !== 'enable') return true;
        const token = await SecureStore.getItemAsync('blaze.customer.token');
        const api = await SecureStore.getItemAsync('blaze.api.url') || 'http://localhost:5000/api';
        if (!token) return false;
        if (action === 'disable') {
          if (previous && previous.api === api) {
            await call(api, token, 'notifications', { address: previous.address, enabled: false });
          }
          await SecureStore.deleteItemAsync(preference);
          setEnabled(false);
          setMessage(off);
          return true;
        }
        const customer = (await call(api, token, 'me')).user.id;
        if (action === 'restore' && (previous?.api !== api || previous.customer !== customer)) {
          await SecureStore.deleteItemAsync(preference);
          return true;
        }
        const notifications = await import('expo-notifications');
        if (Platform.OS === 'android') {
          await notifications.setNotificationChannelAsync('orders', {
            name: 'Order updates', importance: notifications.AndroidImportance.HIGH,
          });
        }
        let permission = await notifications.getPermissionsAsync();
        if (!permission.granted && permission.canAskAgain && action === 'enable') {
          permission = await notifications.requestPermissionsAsync();
        }
        if (!permission.granted) {
          setEnabled(!!previous);
          setMessage('Notifications are blocked. Allow them in phone settings to receive order alerts.');
          return false;
        }
        const { data: address } = await Promise.race([
          notifications.getExpoPushTokenAsync({ projectId }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 10000)),
        ]);
        if (work.current.leaving || token !== await SecureStore.getItemAsync('blaze.customer.token')) return false;
        await SecureStore.setItemAsync(preference, JSON.stringify({ customer, api, address }));
        await call(api, token, 'notifications', { address, enabled: true });
        setEnabled(true);
        setMessage('Alerts on for order progress, rider acceptance, delivery and cancellation.');
        return true;
      } catch {
        setMessage('Could not update alerts. Check your connection and try again.');
        return false;
      } finally {
        setBusy(false);
      }
    };
    const result = work.current.pending.then(run);
    work.current.pending = result.then(() => {});
    return result;
  }, [work]);

  useEffect(() => {
    if (!supported) return;
    let disposed = false;
    const subscriptions: { remove(): void }[] = [];
    const refresh = () => listeners.forEach(listener => listener());
    void update('restore');
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void update('restore');
    });
    void import('expo-notifications').then(n => {
      if (disposed) return;
      n.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
        }),
      });
      const open = (event: import('expo-notifications').NotificationResponse | null) => {
        if (event?.notification.request.content.data?.screen !== 'orders' || work.current.leaving) return;
        refresh();
        n.clearLastNotificationResponse();
        router.navigate('/(tabs)/orders');
      };
      subscriptions.push(n.addNotificationResponseReceivedListener(open));
      subscriptions.push(n.addNotificationReceivedListener(event => {
        if (event.request.content.data?.screen === 'orders') refresh();
      }));
      if (Platform.OS === 'android') subscriptions.push(n.addNotificationsDroppedListener(refresh));
      open(n.getLastNotificationResponse());
    }).catch(() => { if (!disposed) setMessage('Alerts are unavailable in this build.'); });
    return () => {
      disposed = true;
      subscriptions.forEach(item => item.remove());
      listener.remove();
    };
  }, [listeners, update, work]);

  return {
    enabled, supported, busy, message, subscribe,
    toggle: () => update(enabled ? 'disable' : 'enable'),
    disable: async () => {
      work.current.leaving = true;
      const success = await Promise.race([
        update('disable'),
        new Promise<boolean>(resolve => setTimeout(() => resolve(false), 6000)),
      ]);
      if (!success) await SecureStore.deleteItemAsync(preference).catch(() => {});
      return success;
    },
  };
}

const Context = createContext<ReturnType<typeof usePreferences> | null>(null);
export const useOrderAlerts = () => useContext(Context);

export function OrderAlertsProvider({ children }: React.PropsWithChildren) {
  const preferences = usePreferences();
  return <Context.Provider value={preferences}>{children}</Context.Provider>;
}
