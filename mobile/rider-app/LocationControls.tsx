import React, { useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { backgroundRunning, beginBackground, nativeLocation, sampling, stopBackground } from './deliveryLocation';

type Props = {
  id: string;
  apiUrl: string;
  appState: AppStateStatus;
  request: (path: string, options: RequestInit) => Promise<any>;
};

export function LocationControls({ id, apiUrl, appState, request }: Props) {
  const [mode, setMode] = useState<'open' | 'background' | 'paused'>('open');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [watching, setWatching] = useState(false);
  const mounted = useRef(false);
  const path = '/rider/assignments/' + id;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void stopBackground().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (appState !== 'active' || mode !== 'open' || busy) return;
    let cancelled = false;
    let subscription: Location.LocationSubscription | undefined;
    async function start() {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (!permission.granted) {
        setNotice('Allow location in phone settings to share your position.');
        setMode('paused');
        return;
      }
      subscription = await Location.watchPositionAsync(sampling, async fix => {
        if (cancelled) return;
        try {
          const { latitude, longitude } = fix.coords;
          await request(path + '/location', { method: 'POST', body: JSON.stringify({ latitude, longitude }) });
        } catch {
          if (!cancelled) setNotice('Location update failed. Waiting for the next reading.');
        }
      });
      if (cancelled) subscription.remove();
      else setWatching(true);
    }
    void start().catch(() => {
      if (!cancelled) {
        setNotice('Check GPS and location permissions.');
        setMode('paused');
      }
    });
    return () => {
      cancelled = true;
      subscription?.remove();
      setWatching(false);
    };
  }, [appState, busy, mode, path, request]);

  useEffect(() => {
    if (mode !== 'background' || appState !== 'active' || busy) return;
    let cancelled = false;
    async function verify() {
      if (await backgroundRunning().catch(() => false) || cancelled) return;
      await stopBackground().catch(() => {});
      if (!cancelled) {
        setMode('open');
        setNotice('Background sharing ended. Enable it again if needed.');
      }
    }
    void verify();
    const timer = setInterval(() => void verify(), 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [mode, appState, busy]);

  async function change(next: typeof mode) {
    setBusy(true);
    setNotice('');
    try {
      if (next === 'background') {
        const permission = await Location.requestBackgroundPermissionsAsync();
        if (!mounted.current) return;
        if (!permission.granted) {
          setNotice('Select Always or Allow all the time in phone settings to share while minimized.');
          return;
        }
        const { grant, expiresAt } = await request(path + '/background', { method: 'POST' });
        if (!mounted.current) return;
        if (!grant || !expiresAt || AppState.currentState !== 'active') throw new Error();
        await beginBackground(apiUrl.replace(/\/$/, '') + path + '/location', grant, expiresAt);
      } else {
        await stopBackground();
      }
      if (mounted.current) setMode(next);
    } catch {
      setNotice('Could not change sharing. Check the connection and phone location settings.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <View style={s.panel}>
      <Text style={s.heading}>Delivery location</Text>
      <Text style={s.text}>{mode === 'paused' ? 'Sharing paused' : mode === 'background'
        ? 'Background sharing enabled for this delivery'
        : watching ? 'Sharing while the app is open' : 'Checking location access…'}</Text>
      {nativeLocation && mode === 'open' && <Text style={s.text}>
        Allow background access to share your position with the cafe and customer when the screen locks or you switch apps.
        Background sharing ends at delivery or after six hours, whichever comes first.
      </Text>}
      {!nativeLocation && <Text style={s.text}>Background sharing requires a native rider build.</Text>}
      {!!notice && <Text style={s.warning}>{notice}</Text>}
      {nativeLocation && mode !== 'paused' && (
        <Pressable accessibilityRole="button" style={s.button} disabled={busy || (mode === 'open' && !watching)}
          onPress={() => void change(mode === 'open' ? 'background' : 'open')}>
          <Text style={s.label}>{mode === 'open' ? 'Enable background sharing' : 'Share only while open'}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" style={s.button} disabled={busy}
        onPress={() => void change(mode === 'paused' ? 'open' : 'paused')}>
        <Text style={s.label}>{busy ? 'Updating…' : mode === 'paused' ? 'Resume while open' : 'Pause location sharing'}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { backgroundColor: '#1b2933', padding: 18, borderRadius: 18, gap: 10 },
  heading: { color: '#72D6A1', fontSize: 18, fontWeight: '700' },
  text: { color: '#D2D2DC', lineHeight: 21 },
  warning: { color: '#FFBD75' },
  button: { maxWidth:'100%', paddingVertical:10, backgroundColor: '#2b414d', borderRadius: 12, minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  label: { color: '#FAFAFC', fontWeight: '700', textAlign: 'center' },
});
