import { SafeAreaView } from 'react-native-safe-area-context';
import { secondsLeft } from './offerTime';
import { RiderBanner } from './RiderBanner';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, AppStateStatus, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { LocationControls } from './LocationControls';
import { stopBackground } from './deliveryLocation';
import DeliveryHistory from './DeliveryHistory';
import { useDeliveryAlerts } from './useDeliveryAlerts';

type Assignment = { id: string; status: string; assignedAt: string; order: { id: string; orderNumber: string; totalAmount: string | number; customer: { fullName: string; phone?: string | null }; items: { productName: string; quantity: number }[]; address?: { addressLine: string; city: string; postalCode: string } | null } };
const C = { bg: '#15100e', panel: '#261d18', card: '#392a21', chilli: '#b53618', gold: '#ffce7c', text: '#fff4e1', muted: '#d4c0ae', line: '#584034', green: '#72D6A1', orange: '#FFB25C', red: '#FF9E91' };
const API_DEFAULT = 'http://localhost:5000/api';

export default function App() {
  const [apiUrl, setApiUrl] = useState(API_DEFAULT);
  const [apiDraft, setApiDraft] = useState(API_DEFAULT);
  const [token, setToken] = useState('');
  const [rider, setRider] = useState<any>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [online, setOnline] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [appState, setAppState] = useState<AppStateStatus>((AppState.currentState || 'active') as AppStateStatus);

  const request = useCallback(async (path: string, init: RequestInit = {}, auth = true) => {
    const res = await fetch(`${apiUrl.replace(/\/$/, '')}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
    return data;
  }, [apiUrl, token]);
  const [offersStale, setOffersStale] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const cancelLoad = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
  }, []);
  const load = useCallback(async () => {
    if (!token) return;
    cancelLoad();
    const controller = new AbortController();
    pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const data = await request('/rider/assignments', { signal: controller.signal });
      if (pending.current !== controller) return;
      setNow(Date.now());
      setAssignments(data.assignments || []);
      setOnline(!!data.isOnline);
      setOffersStale(false);
    } catch {
      if (pending.current === controller) setOffersStale(true);
    } finally {
      clearTimeout(timeout);
      if (pending.current === controller) pending.current = null;
    }
  }, [cancelLoad, request, token]);
  useEffect(() => { void (async () => { const [savedToken, savedUrl, savedRider] = await Promise.all([SecureStore.getItemAsync('blaze.rider.token'), SecureStore.getItemAsync('blaze.api.url'), SecureStore.getItemAsync('blaze.rider.profile')]); if (savedUrl) { setApiUrl(savedUrl); setApiDraft(savedUrl); } if (savedRider) setRider(JSON.parse(savedRider)); if (savedToken) setToken(savedToken); })(); }, []);
  useEffect(() => {
    if (!token || appState !== 'active') return;
    const initial = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), 10000);
    return () => {
      cancelLoad();
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [token, appState, cancelLoad, load]);
  const ticking = assignments.some(a => a.status === 'ASSIGNED' && secondsLeft(a.assignedAt, now) > 0);
  useEffect(() => {
    if (!ticking || appState !== 'active') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking, appState]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      setAppState(state);
      if (state === 'active') setNow(Date.now());
    });
    return () => sub.remove();
  }, []);
  const activeAssignment = assignments.find(a => ['ACCEPTED', 'AT_RESTAURANT', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(a.status));
  useEffect(() => {
    // A fresh app instance requires explicit opt-in again.
    void stopBackground().catch(() => setError('Check location sharing in phone settings.'));
  }, []);

  async function signIn() { setLoading(true); setError(''); try { const data = await request('/rider/login', { method: 'POST', body: JSON.stringify({ email, password }) }, false); await SecureStore.setItemAsync('blaze.rider.token', data.token); await SecureStore.setItemAsync('blaze.rider.profile', JSON.stringify(data.rider)); setRider(data.rider); setOnline(!!data.rider.isOnline); setToken(data.token); } catch (e) { setError(e instanceof Error ? e.message : 'Sign-in failed.'); } finally { setLoading(false); } }
  async function toggleOnline() { setError(''); setLoading(true); try { const next = !online; await request('/rider/availability', { method: 'PATCH', body: JSON.stringify({ isOnline: next }) }); setOnline(next); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Availability could not update.'); } finally { setLoading(false); } }
  const respond = useCallback(async (item: Assignment, response: 'ACCEPT' | 'REJECT') => {
    const pressedAt = Date.now();
    if (!secondsLeft(item.assignedAt, pressedAt)) {
      setNow(pressedAt);
      await load();
      return;
    }
    setLoading(true);
    setError('');
    try {
      await request(`/rider/assignments/${item.id}/respond`, { method: 'POST', body: JSON.stringify({ response }) });
      await load();
    } catch (e) {
      await load();
      setError(e instanceof Error ? e.message : 'Response could not be sent.');
    } finally {
      setLoading(false);
    }
  }, [load, request]);
  async function advance(item: Assignment, status: string) {
    setLoading(true);
    setError('');
    try {
      await request(`/rider/assignments/${item.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (status === 'DELIVERED') {
        setAssignments(current => current.filter(row => row.id !== item.id));
        setHistoryVersion(value => value + 1);
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delivery status could not update.');
    } finally {
      setLoading(false);
    }
  }
  const alerts = useDeliveryAlerts(token && rider?.id ? rider.id + '@' + apiUrl : undefined, request, load);
  async function saveApi() {
    const value = apiDraft.trim().replace(/\/$/, '');
    if (!/^https?:\/\//.test(value)) return setError('API address must start with http:// or https://');
    if (token && value !== apiUrl) return setError('Sign out before changing the API address.');
    await SecureStore.setItemAsync('blaze.api.url', value);
    setApiUrl(value);
    setError('API address saved.');
  }
  async function signOut() {
    setAssignments([]);
    await stopBackground().catch(() => Alert.alert('Check location settings', 'Disable location access in phone settings.'));
    if (alerts.supported && !(await alerts.disable())) {
      Alert.alert('Alerts may still arrive', 'Turn off notifications in phone settings if needed.');
    }
    cancelLoad();
    setOffersStale(false);
    setToken('');
    setRider(null);
    setAssignments([]);
    setOnline(false);
    await SecureStore.deleteItemAsync('blaze.rider.token');
    await SecureStore.deleteItemAsync('blaze.rider.profile');
  }



  if (!token) return <SafeAreaView style={s.safe}><StatusBar barStyle="light-content" /><ScrollView contentContainerStyle={s.auth}><Text style={s.brand}>BLAZE<Text style={{ color: C.gold }}>.</Text></Text><Text style={s.eyebrow}>RIDER PARTNER APP</Text><Text style={s.h1}>Ready when you are.</Text><Text style={s.muted}>Sign in with the rider account created by the cafe admin.</Text><TextInput placeholder="Email" placeholderTextColor={C.muted} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} style={s.input} /><TextInput placeholder="Password" placeholderTextColor={C.muted} secureTextEntry value={password} onChangeText={setPassword} style={s.input} /><Text style={s.eyebrow}>BACKEND ADDRESS</Text><Text style={s.muted}>On a phone, replace localhost with your computer’s Wi-Fi network address.</Text><TextInput value={apiDraft} onChangeText={setApiDraft} autoCapitalize="none" style={s.input} placeholder="http://192.168.x.x:5000/api" placeholderTextColor={C.muted} /><Action label="Save API address" onPress={() => void saveApi()} alt />{error ? <Text style={s.error}>{error}</Text> : null}<Action label={loading ? 'Signing in…' : 'Sign in'} onPress={() => void signIn()} disabled={loading} /></ScrollView></SafeAreaView>;

  return <SafeAreaView style={s.safe}><StatusBar barStyle="light-content" /><View style={s.top}><View><Text style={s.brand}>BLAZE<Text style={{ color: C.gold }}>.</Text></Text><Text style={s.muted}>RIDER PARTNER · {rider?.fullName || ''}</Text></View><View style={[s.onlineDot, online && { backgroundColor: C.green }]} /></View><ScrollView contentContainerStyle={s.content}>
    {offersStale && <Text accessibilityLiveRegion="polite" style={s.error}>
      Delivery updates delayed. Retrying automatically. Tap Refresh to try now.
    </Text>}
    {error ? <Text style={s.error}>{error}</Text> : null}
    <View style={s.hero}>
      <RiderBanner online={online} />
      <View style={s.row}><Action label={online ? 'Go offline' : 'Go online'} onPress={() => void toggleOnline()} alt={!online} disabled={loading} /><Action label={'Refresh'} onPress={() => void load()} alt={true} disabled={loading} /></View></View>
    {token && activeAssignment && (
      <LocationControls
        key={activeAssignment.id + activeAssignment.assignedAt}
        id={activeAssignment.id}
        apiUrl={apiUrl}
        appState={appState}
        request={request}
      />
    )}
    <View style={s.sectionHead}><Text style={s.sectionTitle}>Active offers</Text><Text style={s.count}>{assignments.length}</Text></View>
    {!assignments.length ? <View style={s.card}><Text style={s.cardTitle}>No delivery offers right now</Text><Text style={s.muted}>{online ? 'We’ll check again in a few seconds while this app stays open.' : 'Go online to become available for offers.'}</Text></View> : assignments.map(item => {
      const offer = item.status === 'ASSIGNED';
      const remaining = secondsLeft(item.assignedAt, now);
      return <View key={item.id} style={[s.card,{borderLeftColor: offer ? C.gold : C.green, borderLeftWidth: 4}]}><View style={s.row}><View style={{ flex: 1 }}><Text style={s.eyebrow}>{offer ? 'NEW DELIVERY OFFER' : 'ORDER IN PROGRESS'}</Text><Text style={s.cardTitle}>Order #{item.order.orderNumber}</Text></View><Text style={[s.status, offer && { color: C.orange }]}>{item.status.replaceAll('_', ' ')}</Text></View>{offer && <Text style={s.timer}>{remaining ? 'Respond within ' + remaining + 's' : 'Offer expired'} <Text style={s.muted}>· countdown uses the server assignment time</Text></Text>}<View style={s.divider} /><Text style={s.label}>CUSTOMER</Text><Text style={s.body}>{item.order.customer.fullName}{item.order.customer.phone ? ` · ${item.order.customer.phone}` : ''}</Text><Text style={s.label}>DELIVERY ADDRESS</Text><Text style={s.body}>{item.order.address ? `${item.order.address.addressLine}, ${item.order.address.city} ${item.order.address.postalCode}` : 'Address unavailable'}</Text><Text style={s.label}>ORDER ITEMS</Text>{item.order.items.map((line, i) => <Text key={`${line.productName}-${i}`} style={s.body}>•  {line.quantity} × {line.productName}</Text>)}{offer ? <View style={s.row}><Action label={'Accept delivery'} onPress={() => void respond(item, 'ACCEPT')} alt={false} disabled={loading || !online || !remaining} /><Action label={'Decline'} onPress={() => void respond(item, 'REJECT')} alt={true} disabled={loading || !remaining} /></View> : <View>{item.status === 'ACCEPTED' && <Action label={'I’ve arrived at the cafe'} onPress={() => void advance(item, 'AT_RESTAURANT')} alt={false} disabled={loading} />}{item.status === 'AT_RESTAURANT' && <Action label={'Picked up the order'} onPress={() => void advance(item, 'PICKED_UP')} alt={false} disabled={loading} />}{item.status === 'PICKED_UP' && <Action label={'Start delivery'} onPress={() => void advance(item, 'OUT_FOR_DELIVERY')} alt={false} disabled={loading} />}{item.status === 'OUT_FOR_DELIVERY' && <Action label="Mark delivered" onPress={() => Alert.alert('Confirm delivery', 'Mark this order as delivered?', [{ text: 'Cancel', style: 'cancel' }, { text: 'Confirm', onPress: () => void advance(item, 'DELIVERED') }])} disabled={loading} />}</View>}</View>;
    })}
    <View style={s.card}>
      <Text style={s.cardTitle}>Delivery history</Text>
      <DeliveryHistory key={historyVersion} request={request} />
    </View>
    <View style={s.card}><Text style={s.cardTitle}>App connection</Text><Text style={s.muted}>Current API: {apiUrl}</Text><TextInput value={apiDraft} onChangeText={setApiDraft} autoCapitalize="none" style={s.input} placeholder="http://192.168.x.x:5000/api" placeholderTextColor={C.muted} /><Action label="Save API address" onPress={() => void saveApi()} alt /></View>
    <View style={s.card}>
      <Text style={s.cardTitle}>Delivery alerts</Text>
      <Text style={s.muted}>{alerts.message}</Text>
      {alerts.supported && <Action label={alerts.busy ? 'Updating…' : alerts.enabled ? 'Turn off alerts' : 'Enable alerts'} onPress={() => alerts.enabled ? void alerts.disable() : void alerts.enable()} alt disabled={alerts.busy} />}
    </View>
    <Action label="Sign out" onPress={() => void signOut()} alt />
  </ScrollView></SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  auth: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 14 },
  top: { paddingHorizontal: 20, paddingVertical: 14, borderBottomColor: C.line, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { color: C.text, fontSize: 25, fontWeight: '900', letterSpacing: 2 },
  onlineDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#666', borderWidth: 3, borderColor: '#27272A' },
  content: { padding: 18, paddingBottom: 32, gap: 14 },
  hero: { padding: 18, backgroundColor: '#4b2016', borderColor: '#955232', borderWidth: 1, borderRadius: 20, gap: 9 },
  eyebrow: { color: '#ffbf7c', fontWeight: '800', letterSpacing: 1.4, fontSize: 10 },
  h1: { color: C.text, fontWeight: '900', fontSize: 27, letterSpacing: -.5 },
  muted: { color: C.muted, fontSize: 14, lineHeight: 21 },
  row: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  button: { flexGrow: 1, flexShrink: 1, minHeight: 46, backgroundColor: C.chilli, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1 },
  buttonText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  sectionHead: { flexDirection: 'row', gap: 9, alignItems: 'center', marginTop: 5 },
  sectionTitle: { color: C.text, fontWeight: '800', fontSize: 19 },
  count: { color: C.text, backgroundColor: C.panel, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
  card: { backgroundColor: C.panel, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: C.line, gap: 9 },
  cardTitle: { color: C.text, fontSize: 17, fontWeight: '800' },
  status: { color: C.green, fontSize: 10, fontWeight: '800', letterSpacing: .7 },
  timer: { color: C.orange, fontWeight: '900', fontSize: 17 },
  divider: { height: 1, backgroundColor: C.line, marginVertical: 3 },
  label: { color: C.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 3 },
  body: { color: C.text, fontSize: 13, lineHeight: 18 },
  location: { padding: 14, backgroundColor: '#15281F', borderRadius: 16, borderWidth: 1, borderColor: '#294738', gap: 5 },
  locationTitle: { color: C.green, fontWeight: '900', fontSize: 10, letterSpacing: 1.2 },
  input: { minHeight: 48, borderRadius: 13, backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, paddingHorizontal: 14, color: C.text, fontSize: 14 },
  error: { color: '#FFC0B7', backgroundColor: '#3A201F', padding: 12, borderRadius: 12, overflow: 'hidden' },
});

function Action({ label, onPress, alt, disabled }: {
  label: string;
  onPress: () => void;
  alt?: boolean;
  disabled?: boolean;
}) {
  return <Pressable onPress={onPress} disabled={disabled} style={[s.button, alt && s.secondary, disabled && { opacity: .78 }]}><Text style={s.buttonText}>{label}</Text></Pressable>;
}
