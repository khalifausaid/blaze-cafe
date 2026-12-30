import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
const supported = Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient' && !!projectId;
const preference = 'blaze.rider.deliveryAlerts';
const fallback = 'Keep the app open to see incoming requests.';
const unavailable = 'Background alerts need a linked Android or iOS build. ' + fallback;

export function useDeliveryAlerts(
  account: string | undefined,
  request: (path: string, init: RequestInit) => Promise<unknown>,
  reload: () => Promise<void>,
) {
  const [message, setMessage] = useState(supported ? fallback : unavailable);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const address = useRef('');
  const invalidate = useCallback(() => { generation.current++; }, []);

  const register = useCallback(async (prompt: boolean) => {
    if (!supported || !account) return;
    const id = ++generation.current;
    setBusy(true);
    try {
      const notifications = await import('expo-notifications');
      if (Platform.OS === 'android') {
        await notifications.setNotificationChannelAsync('deliveries', {
          name: 'Delivery offers', importance: notifications.AndroidImportance.HIGH,
        });
      }
      let permission = await notifications.getPermissionsAsync();
      if (!permission.granted && prompt && permission.canAskAgain) {
        permission = await notifications.requestPermissionsAsync();
      }
      if (id !== generation.current) return;
      if (!permission.granted) {
        setMessage('Allow notifications in your phone settings. ' + fallback);
        return;
      }
      const { data } = await notifications.getExpoPushTokenAsync({ projectId });
      if (id !== generation.current) return;
      address.current = data;
      await request('/rider/notifications', {
        method: 'POST', body: JSON.stringify({ address: data, enabled: true }),
      });
      if (id !== generation.current) return;
      await SecureStore.setItemAsync(preference, account);
      setEnabled(true);
      setMessage('Alerts on for new offers, reminders, cancellations and expired offers.');
    } catch {
      if (id === generation.current) setMessage('Could not connect alerts. ' + fallback);
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }, [account, request]);

  const disable = useCallback(async () => {
    generation.current++;
    setBusy(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      if (address.current) {
        await request('/rider/notifications', {
          method: 'POST', body: JSON.stringify({ address: address.current, enabled: false }),
          signal: controller.signal,
        });
      }
      await SecureStore.deleteItemAsync(preference);
      address.current = '';
      setEnabled(false);
      setMessage(supported ? fallback : unavailable);
    } catch {
      setMessage('Could not turn off alerts. Retry or disable them in phone settings.');
      return false;
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
    return true;
  }, [request]);

  useEffect(() => {
    if (!account || !supported) return;
    let disposed = false;
    const listeners: { remove(): void }[] = [];
    const restore = async () => {
      const saved = await SecureStore.getItemAsync(preference).catch(() => null);
      if (!disposed && saved === account) await register(false);
    };
    void restore();
    listeners.push(AppState.addEventListener('change', state => {
      if (state === 'active') {
        void restore();
      }
    }));
    void import('expo-notifications').then(notifications => {
      if (disposed) return;
      notifications.setNotificationHandler({
        handleNotification: async notification => {
          const fresh = Number(notification.request.content.data?.deadline) > Date.now();
          return { shouldShowBanner: fresh, shouldShowList: fresh, shouldPlaySound: fresh, shouldSetBadge: false };
        },
      });
      const refresh = () => {
        if (!disposed && AppState.currentState === 'active') void reload();
      };
      listeners.push(notifications.addNotificationReceivedListener(refresh));
      if (Platform.OS === 'android') listeners.push(notifications.addNotificationsDroppedListener(refresh));
      listeners.push(notifications.addNotificationResponseReceivedListener(refresh));
    }).catch(() => { if (!disposed) setMessage(unavailable); });
    return () => {
      disposed = true;
      invalidate();
      listeners.forEach(listener => listener.remove());
    };
  }, [account, register, reload, invalidate]);

  return { supported, enabled, busy, message, disable, enable: () => register(true) };
}
