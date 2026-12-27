import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as TaskManager from 'expo-task-manager';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';

const task = 'blaze-delivery-location';
const key = 'blaze.delivery.location';
const storage = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
export const nativeLocation = Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient';
export const sampling = { accuracy: Location.Accuracy.Balanced, timeInterval: 15000, distanceInterval: 30 };
type Lease = { url: string; grant: string; expiresAt: number; started: number };

let operations = Promise.resolve();
function queue(operation: () => Promise<void>) {
  const result = operations.then(operation);
  operations = result.catch(() => {});
  return result;
}

async function stop() {
  if (!nativeLocation) return;
  try {
    await SecureStore.deleteItemAsync(key, storage);
  } finally {
    if (await Location.hasStartedLocationUpdatesAsync(task)) {
      await Location.stopLocationUpdatesAsync(task);
    }
  }
}

export function stopBackground() {
  return queue(stop);
}

export function beginBackground(url: string, grant: string, expiresAt: number) {
  return queue(async () => {
    await stop();
    const lease = { url, grant, expiresAt, started: Date.now() };
    await SecureStore.setItemAsync(key, JSON.stringify(lease), storage);
    try {
      await Location.startLocationUpdatesAsync(task, {
        ...sampling,
        showsBackgroundLocationIndicator: true,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: 'BLAZE Rider · Delivery in progress',
          notificationBody: 'Sharing your delivery location. Open BLAZE Rider to pause.',
          killServiceOnDestroy: true,
        },
      });
    } catch (error) {
      await stop();
      throw error;
    }
  });
}

export async function backgroundRunning() {
  if (!nativeLocation) return false;
  const raw = await SecureStore.getItemAsync(key, storage);
  return !!raw && JSON.parse(raw).expiresAt > Date.now() &&
    await Location.hasStartedLocationUpdatesAsync(task) &&
    (await Location.getBackgroundPermissionsAsync()).granted;
}

if (nativeLocation && !TaskManager.isTaskDefined(task)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(task, ({ data, error }) =>
    queue(async () => {
      const raw = await SecureStore.getItemAsync(key, storage);
      if (!raw || error) return stop();
      const lease: Lease = JSON.parse(raw);
      if (Date.now() >= lease.expiresAt) return stop();
      const fix = data?.locations?.[data.locations.length - 1];
      if (!fix || fix.timestamp < lease.started || Date.now() - fix.timestamp > 60000) return;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(lease.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + lease.grant },
          body: JSON.stringify({ latitude: fix.coords.latitude, longitude: fix.coords.longitude }),
          signal: controller.signal,
        });
        if ([401, 403, 404, 409].includes(response.status)) await stop();
      } catch {
        // Drop offline samples. Only a fresh fix may be sent on the next callback.
      } finally {
        clearTimeout(timeout);
      }
    })
  );
}
