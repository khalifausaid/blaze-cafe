import { Delivery } from './DeliveryDetails';
import { money, label, type Order, type Tracking } from './delivery';
import { latestRead } from './latestRead';
import { RazorpayTest } from './RazorpayTest';
import { MenuArt, Reveal, useMotion } from './MenuArt';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  useWindowDimensions,
  AppState,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { router, useFocusEffect } from 'expo-router';
import { useOrderAlerts } from './OrderAlerts';

import { adjust, limit, reconcile, type Product } from './cart';
import { useCart } from './CartContext';
import { SafeAreaView } from 'react-native-safe-area-context';
type Category = { id: string; name: string; slug: string };
type Address = {
  id: string;
  addressLine: string;
  city: string;
  postalCode: string;
  label?: string;
  isDefault?: boolean;
};
type Tab = 'Menu' | 'Cart' | 'Orders' | 'Account';
const C = {
  bg: '#15111d',
  panel: '#241e30',
  card: '#392e47',
  chilli: '#c43936',
  gold: '#ffab82',
  text: '#fff5ee',
  muted: '#d1c6d8',
  line: '#483b54',
  green: '#83e9c0',
  orange: '#ffa587',
};

export default function App({ initialTab = 'Menu' }: { initialTab?: Tab }) {
  const motion = useMotion();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 360;
  const [connection, setConnection] = useState(false);
  const [deals, setDeals] = useState(false);
  const [expanded, setExpanded] = useState('');
  const [apiUrl, setApiUrl] = useState('http://localhost:5000/api');
  const [apiDraft, setApiDraft] = useState('http://localhost:5000/api');
  const [token, setToken] = useState('');
  const [tab] = useState<Tab>(initialTab);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ fullName: '', email: '', password: '', phone: '' });
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useCart();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH_ON_DELIVERY' | 'DEMO_UPI' | 'DEMO_CARD'>(
    'CASH_ON_DELIVERY',
  );
  const [orders, setOrders] = useState<Order[]>([]);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState({
    label: 'Home',
    addressLine: '',
    city: '',
    state: '',
    postalCode: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [orderType, setOrderType] = useState<'DELIVERY' | 'PICKUP'>('DELIVERY');

  const request = useCallback(
    async (path: string, init: RequestInit = {}, auth = true) => {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
          ...init.headers,
        },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `Request failed (${response.status})`);
      return data;
    },
    [apiUrl, token],
  );

  useEffect(() => {
    void (async () => {
      const savedToken = await SecureStore.getItemAsync('blaze.customer.token');
      const savedUrl = await SecureStore.getItemAsync('blaze.api.url');
      if (savedUrl) {
        setApiUrl(savedUrl);
        setApiDraft(savedUrl);
      }
      if (savedToken) setToken(savedToken);
    })();
  }, []);
  const revision = useRef(0);
  const [menuError, setMenuError] = useState('');
  const [verified, setVerified] = useState(false);
  const loadMenu = useCallback(async () => {
    const id = ++revision.current;
    try {
      const [p, c] = await Promise.all([
        request('/products', {}, false),
        request('/categories', {}, false),
      ]);
      if (revision.current !== id) return;
      if (!Array.isArray(p.products)) throw new Error('Menu unavailable');
      const fresh: Product[] = p.products;
      setProducts(fresh);
      setCategories(c.categories || []);
      setCategory((old) => (c.categories?.some((item: Category) => item.slug === old) ? old : 'all'));
      setCart((current) => reconcile(current, fresh));
      setVerified(true);
      setMenuError('');
    } catch {
      if (revision.current !== id) return;
      setVerified(false);
      setMenuError('Could not check availability. Tap refresh to retry.');
    }
  }, [request, setCart]);

  useFocusEffect(
    useCallback(() => {
      if (!token || (tab !== 'Menu' && tab !== 'Cart')) return;
      let active = AppState.currentState !== 'background';
      function refresh() {
        if (active) void loadMenu();
      }
      refresh();
      const timer = setInterval(refresh, 20000);
      const sub = AppState.addEventListener('change', (state) => {
        active = state === 'active';
        if (active) refresh();
        else {
          revision.current++;
          setVerified(false);
        }
      });
      return () => {
        revision.current++;
        setVerified(false);
        clearInterval(timer);
        sub.remove();
      };
    }, [loadMenu, tab, token]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!token || tab !== 'Cart') return;
      let current = true;
      void request('/customer/addresses')
        .then((data) => {
          if (!current) return;
          const list: Address[] = data.addresses || [];
          setAddresses(list);
          setAddressId((id) => (list.some((a) => a.id === id) ? id : ''));
        })
        .catch(() => {
          if (current) {
            setAddresses([]);
            setAddressId('');
            setError('Could not refresh delivery addresses.');
          }
        });
      return () => {
        current = false;
      };
    }, [request, tab, token]),
  );
  const loadAccount = useCallback(async () => {
    if (!token) return;
    try {
      const [me, saved] = await Promise.all([
        request('/customer/me'),
        tab === 'Account' ? request('/customer/addresses') : null,
      ]);
      if (saved) setAddresses(saved.addresses || []);
      const customer = me.customer || me.user || me;
      setProfile(customer);
      setProfileName(customer.fullName || '');
      setProfilePhone(customer.phone || '');
    } catch (e) {
      if (e instanceof Error && /session|sign in|log in|login|token|expired/i.test(e.message)) {
        setToken('');
        await SecureStore.deleteItemAsync('blaze.customer.token');
        router.replace('/login');
      } else setError(e instanceof Error ? e.message : 'Account data could not load.');
    }
  }, [request, tab, token]);
  useEffect(() => {
    if (tab !== 'Account' && tab !== 'Menu') return;
    const timer = setTimeout(() => void loadAccount(), 0);
    return () => clearTimeout(timer);
  }, [loadAccount, tab]);
  const shownProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          (!deals || (p.discountedPrice != null && Number(p.discountedPrice) < Number(p.price))) &&
          p.name.toLowerCase().includes(search.toLowerCase()) &&
          (category === 'all' || p.category?.slug === category),
      ),
    [products, search, category, deals],
  );
  const lines = Object.values(cart);
  const subtotal = lines.reduce(
    (sum, line) => sum + Number(line.product.discountedPrice ?? line.product.price) * line.quantity,
    0,
  );
  const blocked = !verified || lines.some((line) => line.quantity > limit(line.product));
  function add(product: Product, delta = 1) {
    setCart((current) => adjust(current, product, delta));
  }
  async function signIn() {
    setLoading(true);
    setError('');
    try {
      const data = await request(
        `/customer/${authMode === 'login' ? 'login' : 'register'}`,
        { method: 'POST', body: JSON.stringify(form) },
        false,
      );
      if (!data.token) throw new Error(data.message || 'Sign-in response did not include a session.');
      await SecureStore.setItemAsync('blaze.customer.token', data.token);
      setToken(data.token);
      router.replace('/(tabs)');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }
  async function checkout() {
    if (blocked || loading || !lines.length) return;
    if (orderType === 'DELIVERY' && !addressId)
      return setError('Select a saved delivery address first.');
    setLoading(true);
    setError('');
    try {
      const data = await request('/customer/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: lines.map((x) => ({ productId: x.product.id, quantity: x.quantity })),
          orderType,
          ...(orderType === 'DELIVERY' ? { addressId } : {}),
          paymentMethod,
          specialInstructions: '',
        }),
      });
      setCart({});
      router.push('/(tabs)/orders');
      Alert.alert('Order placed', `Order ${data.order?.orderNumber || ''} was sent to the cafe.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Order could not be placed.');
    } finally {
      setLoading(false);
    }
  }
  async function saveProfile() {
    setLoading(true);
    try {
      const data = await request('/customer/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: profileName, phone: profilePhone }),
      });
      setProfile(data.user);
      setError('Profile updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Profile could not be updated.');
    } finally {
      setLoading(false);
    }
  }
  async function saveAddress() {
    setLoading(true);
    try {
      const data = await request('/customer/addresses', {
        method: 'POST',
        body: JSON.stringify(addressForm),
      });
      setAddresses((current) => [data.address, ...current]);
      setAddressId(data.address.id);
      setShowAddressForm(false);
      setAddressForm({ label: 'Home', addressLine: '', city: '', state: '', postalCode: '' });
      setError('Address saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Address could not be saved.');
    } finally {
      setLoading(false);
    }
  }
  async function deleteAddress(address: Address) {
    Alert.alert('Remove saved address?', `${address.addressLine}, ${address.city}`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await request(`/customer/addresses/${address.id}`, { method: 'DELETE' });
            setAddresses((current) => current.filter((item) => item.id !== address.id));
            if (addressId === address.id) setAddressId('');
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Address could not be removed.');
          }
        },
      },
    ]);
  }
  const selected = useRef('');
  const [orderRead] = useState(() => latestRead());
  const [trackingRead] = useState(() => latestRead());
  const [ordersStale, setOrdersStale] = useState(false);
  const [trackingStale, setTrackingStale] = useState(false);
  const alerts = useOrderAlerts();
  const subscribe = alerts?.subscribe;
  const refreshOrders = useCallback(
    () =>
      orderRead.run(
        (signal) => request('/customer/orders', { signal }),
        (data) => {
          setOrders(data.orders || []);
          setOrdersStale(false);
        },
        () => setOrdersStale(true),
      ),
    [orderRead, request],
  );

  const refreshTracking = useCallback(
    (orderId: string) =>
      trackingRead.run(
        (signal) => request('/customer/orders/' + orderId + '/tracking', { signal }),
        (data) => {
          setTracking(data.tracking);
          setTrackingStale(false);
        },
        () => setTrackingStale(true),
      ),
    [trackingRead, request],
  );

  const refresh = useCallback(() => {
    void refreshOrders();
    if (selected.current) void refreshTracking(selected.current);
  }, [refreshOrders, refreshTracking]);

  function track(order: Order) {
    if (selected.current === order.id) {
      trackingRead.cancel();
      selected.current = '';
      setExpanded('');
      setTracking(null);
      setTrackingStale(false);
      return;
    }
    setExpanded(order.id);
    setTracking(null);
    setTrackingStale(false);
    selected.current = order.id;
    setError('');
    void refreshTracking(order.id);
  }

  useFocusEffect(
    useCallback(() => {
      if (!token || tab !== 'Orders') return;
      let api: URL;
      try {
        api = new URL(apiUrl);
      } catch {
        setError('Check the API address.');
        return;
      }
      const socket = io(api.origin, {
        path: api.pathname.replace(/\/$/, '') + '/socket.io',
        auth: { token },
        autoConnect: false,
      });
      let active = AppState.currentState !== 'background';
      const sync = () => {
        if (active) refresh();
      };
      const unsubscribe = subscribe?.(sync);
      sync();
      socket.on('connect', sync);
      socket.on('order:changed', ({ orderId, kind }) => {
        if (!active) return;
        if (kind === 'status') void refreshOrders();
        if (orderId === selected.current) void refreshTracking(orderId);
      });
      if (active) socket.connect();
      const subscription = AppState.addEventListener('change', (state) => {
        active = state === 'active';
        if (active) {
          socket.connect();
          refresh();
        } else {
          orderRead.cancel();
          trackingRead.cancel();
          socket.disconnect();
        }
      });
      let ticks = 0;
      const timer = setInterval(() => {
        if (active && (!socket.connected || ++ticks % 6 === 0)) refresh();
      }, 5000);
      return () => {
        unsubscribe?.();
        orderRead.cancel();
        trackingRead.cancel();
        clearInterval(timer);
        subscription.remove();
        socket.removeAllListeners();
        socket.disconnect();
      };
    }, [
      apiUrl,
      orderRead,
      refresh,
      refreshOrders,
      refreshTracking,
      subscribe,
      tab,
      token,
      trackingRead,
    ]),
  );
  async function saveApi() {
    const normalized = apiDraft.trim().replace(/\/$/, '');
    if (!/^https?:\/\//.test(normalized))
      return setError('API address must start with http:// or https://');
    if (token && normalized !== apiUrl) return setError('Sign out before changing the API address.');
    await SecureStore.setItemAsync('blaze.api.url', normalized);
    setApiUrl(normalized);
    setError('API address saved. Reconnecting…');
  }
  async function signOut() {
    if (alerts && !(await alerts.disable())) {
      Alert.alert(
        'Alerts may still arrive',
        'Disable notifications in phone settings until the session expires.',
      );
    }
    await SecureStore.deleteItemAsync('blaze.customer.token');
    setCart({});
    setToken('');
    setProfile(null);
    setOrders([]);
    setAddresses([]);
    setTracking(null);
    router.replace('/login');
  }

  function button(label: string, onPress: () => void, secondary = false, disabled = false) {
    return (
      <Pressable
        disabled={disabled}
        onPress={onPress}
        style={[s.button, secondary && s.secondary, disabled && { opacity: 0.78 }]}
      >
        <Text style={s.buttonText}>{label}</Text>
      </Pressable>
    );
  }
  function title(eyebrow: string, heading: string, sub?: string) {
    return (
      <Reveal enabled={motion}>
        <View style={s.heading}>
          <Text style={s.eyebrow}>{eyebrow}</Text>
          <Text style={s.h1}>{heading}</Text>
          {sub ? <Text style={s.sub}>{sub}</Text> : null}
        </View>
      </Reveal>
    );
  }
  function productCard(p: Product, index: number) {
    const q = cart[p.id]?.quantity || 0;
    const max = limit(p);
    const photoUri = p.imageUrl
      ? /^https?:\/\//.test(p.imageUrl)
        ? p.imageUrl
        : `${apiUrl.replace(/\/api\/?$/, '')}${p.imageUrl.startsWith('/') ? '' : '/'}${p.imageUrl}`
      : undefined;
    return (
      <Reveal key={p.id} enabled={motion} index={index}>
        <View style={[s.productCard, !compact && { flexDirection: 'row-reverse' }]}>
          {photoUri ? (
            <Image source={{ uri: photoUri }} style={[s.productImage, !compact && s.thumb]} />
          ) : (
            <View style={[s.imageFallback, !compact && s.thumb]}>
              <Text maxFontSizeMultiplier={1.4} style={s.monogram}>
                {p.name.slice(0, 1).toUpperCase()}
              </Text>
              <Text maxFontSizeMultiplier={1.2} style={s.eyebrow}>
                BLAZE
              </Text>
            </View>
          )}
          <View style={[s.productInfo, !compact && { flex: 1 }]}>
            <Text style={[s.badge, { color: ['#ffda71', '#ffab88', '#b9da99', '#efb8d0'][index % 4] }]}>
              {p.category?.name || 'BLAZE FAVOURITE'}
            </Text>
            <Text style={s.productName}>{p.name}</Text>
            {!!p.description && <Text style={s.muted}>{p.description}</Text>}
            <View style={s.row}>
              <Text style={s.price}>{money(p.discountedPrice ?? p.price)}</Text>
              {p.discountedPrice != null && Number(p.discountedPrice) < Number(p.price) ? (
                <Text style={s.oldPrice}>{money(p.price)}</Text>
              ) : null}
            </View>
            {q ? (
              <View style={s.qty}>
                <Pressable accessibilityLabel="Decrease quantity" hitSlop={7} onPress={() => add(p, -1)}>
                  <Text style={s.qtyText}>−</Text>
                </Pressable>
                <Text style={s.qtyText}>{q}</Text>
                <Pressable
                  accessibilityLabel="Increase quantity"
                  hitSlop={7}
                  disabled={q >= max}
                  onPress={() => add(p)}
                >
                  <Text style={s.qtyText}>+</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                disabled={q >= max}
                onPress={() => add(p)}
                style={({ pressed }) => [
                  s.addButton,
                  q >= max && { backgroundColor: C.card },
                  pressed && { backgroundColor: '#862a14' },
                ]}
              >
                <Text style={s.buttonText}>{max ? 'Add +' : 'Sold out'}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </Reveal>
    );
  }

  if (!token)
    return (
      <SafeAreaView style={s.safe}>
        <StatusBar barStyle="light-content" />
        <ScrollView contentContainerStyle={s.authWrap}>
          <Text style={s.brand}>
            BLAZE<Text style={{ color: C.gold }}>.</Text>
          </Text>
          <Text style={s.eyebrow}>CAFE · FRESH FROM THE KITCHEN</Text>
          <Text style={s.h1}>
            {authMode === 'login' ? 'Good food. Good to see you.' : 'Your next favourite starts here.'}
          </Text>
          <Text style={s.sub}>Sign in to order, save addresses and follow delivery progress.</Text>
          {authMode === 'register' && (
            <TextInput
              placeholder="Full name"
              placeholderTextColor={C.muted}
              style={s.input}
              value={form.fullName}
              onChangeText={(v) => setForm({ ...form, fullName: v })}
            />
          )}
          {authMode === 'register' && (
            <TextInput
              placeholder="Phone (optional)"
              placeholderTextColor={C.muted}
              style={s.input}
              keyboardType="phone-pad"
              value={form.phone}
              onChangeText={(v) => setForm({ ...form, phone: v })}
            />
          )}
          <TextInput
            placeholder="Email"
            placeholderTextColor={C.muted}
            style={s.input}
            autoCapitalize="none"
            keyboardType="email-address"
            value={form.email}
            onChangeText={(v) => setForm({ ...form, email: v })}
          />
          <TextInput
            placeholder="Password"
            placeholderTextColor={C.muted}
            style={s.input}
            secureTextEntry
            value={form.password}
            onChangeText={(v) => setForm({ ...form, password: v })}
          />
          <Pressable onPress={() => setConnection(!connection)}>
            <Text style={s.link}>{connection ? 'Hide connection settings' : 'Server settings'}</Text>
          </Pressable>
          {connection && (
            <>
              <Text style={s.eyebrow}>BACKEND ADDRESS</Text>
              <Text style={s.muted}>
                For a phone, enter your computer’s Wi-Fi IP address with :5000/api. Example:
                http://192.168.1.20:5000/api
              </Text>
              <TextInput
                style={s.input}
                autoCapitalize="none"
                value={apiDraft}
                onChangeText={setApiDraft}
              />
              <View style={s.row}>
                {button('Save API address', () => void saveApi(), true)}
                {button(
                  'Check menu',
                  () => {
                    void request('/products', {}, false)
                      .then(() => setError('Menu connection successful.'))
                      .catch(() => setError('Menu unavailable. Check the API address.'));
                  },
                  true,
                )}
              </View>
            </>
          )}
          {error ? <Text style={s.error}>{error}</Text> : null}
          {button(
            loading ? 'Please wait…' : authMode === 'login' ? 'Sign in' : 'Create account',
            () => void signIn(),
            false,
            loading,
          )}
          <Pressable
            onPress={() => {
              setAuthMode(authMode === 'login' ? 'register' : 'login');
              setError('');
            }}
          >
            <Text style={s.link}>
              {authMode === 'login'
                ? 'New to BLAZE? Create an account'
                : 'Already have an account? Sign in'}
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.safe}>
      <StatusBar barStyle="light-content" />
      <View style={s.topbar}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={s.brand}>
            BLAZE<Text style={{ color: C.gold }}>.</Text>
          </Text>
          <Text style={s.topCaption}>
            {tab === 'Menu' ? 'CAFE  /  ORDER ONLINE' : tab.toUpperCase()}
          </Text>
        </View>
        {(tab === 'Menu' || tab === 'Cart') && (
          <Pressable onPress={() => void loadMenu()} accessibilityLabel="Refresh menu" style={s.refresh}>
            <Text style={s.refreshText}>↻</Text>
          </Pressable>
        )}
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {error ? <Text style={s.error}>{error}</Text> : null}
        {menuError ? <Text style={s.error}>{menuError}</Text> : null}
        {tab === 'Menu' && (
          <>
            <TextInput
              accessibilityLabel="Search the menu"
              placeholder="Search dishes and drinks"
              placeholderTextColor={C.muted}
              style={s.input}
              value={search}
              onChangeText={setSearch}
            />
            {!search && !deals && category === 'all' && <MenuArt motion={motion} />}
            <Text style={s.h2}>What are you craving?</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.chips}
            >
              <Pressable
                onPress={() => {
                  setCategory('all');
                  setDeals(false);
                }}
                style={[s.chip, !deals && category === 'all' && s.activeChip]}
              >
                <Text style={s.chipText}>All dishes</Text>
              </Pressable>
              {products.some(
                (p) => p.discountedPrice != null && Number(p.discountedPrice) < Number(p.price),
              ) && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: deals }}
                  onPress={() => {
                    setCategory('all');
                    setDeals(!deals);
                  }}
                  style={[s.chip, deals && s.activeChip]}
                >
                  <Text style={{ color: C.green, fontWeight: '800' }}>Offers</Text>
                </Pressable>
              )}
              {categories.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    setDeals(false);
                    setCategory(c.slug);
                  }}
                  style={[s.chip, category === c.slug && s.activeChip]}
                >
                  <Text style={s.chipText}>{c.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={s.eyebrow}>
              {shownProducts.length} {shownProducts.length === 1 ? 'DISH' : 'DISHES'}
            </Text>
            {shownProducts.length ? (
              shownProducts.map(productCard)
            ) : (
              <View style={s.panel}>
                <Text style={s.productName}>No dishes found</Text>
                <Text style={s.muted}>Try another search or category.</Text>
              </View>
            )}
          </>
        )}
        {tab === 'Cart' && (
          <>
            {title('CHECKOUT', 'Your cart', 'Check your items before checkout.')}
            {lines.length === 0 ? (
              <View style={s.panel}>
                <Text style={s.productName}>Your cart is waiting</Text>
                <Text style={s.muted}>Add a dish from the menu to get started.</Text>
              </View>
            ) : (
              <>
                {lines.map((line) => (
                  <View key={line.product.id} style={s.panel}>
                    <View>
                      <Text style={s.productName}>{line.product.name}</Text>
                      <Text style={s.muted}>
                        {money(line.product.discountedPrice ?? line.product.price)} each
                      </Text>
                      {line.quantity > limit(line.product) && (
                        <Text style={s.error}>
                          {limit(line.product)
                            ? 'Only ' + limit(line.product) + ' left. Reduce quantity.'
                            : 'Sold out. Remove to continue.'}
                        </Text>
                      )}
                    </View>
                    <View style={s.qty}>
                      <Pressable
                        accessibilityLabel={'Decrease ' + line.product.name}
                        hitSlop={7}
                        onPress={() => add(line.product, -1)}
                      >
                        <Text style={s.qtyText}>−</Text>
                      </Pressable>
                      <Text style={s.qtyText}>{line.quantity}</Text>
                      <Pressable
                        accessibilityLabel={'Increase ' + line.product.name}
                        hitSlop={7}
                        disabled={line.quantity >= limit(line.product)}
                        onPress={() => add(line.product)}
                      >
                        <Text style={s.qtyText}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
                <View style={s.panel}>
                  <Text style={s.rowText}>
                    Subtotal <Text style={s.price}>{money(subtotal)}</Text>
                  </Text>
                  <Text style={s.muted}>
                    Taxes and final total are confirmed by the server at checkout.
                  </Text>
                </View>
                <View style={s.panel}>
                  <Text style={s.productName}>Fulfilment</Text>
                  <View style={s.row}>
                    {(['DELIVERY', 'PICKUP'] as const).map((x) => (
                      <Pressable
                        key={x}
                        onPress={() => setOrderType(x)}
                        style={[s.chip, orderType === x && s.activeChip]}
                      >
                        <Text style={s.chipText}>{x === 'DELIVERY' ? 'Delivery' : 'Pickup'}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {orderType === 'DELIVERY' &&
                    (addresses.length ? (
                      addresses.map((a) => (
                        <Pressable
                          key={a.id}
                          onPress={() => setAddressId(a.id)}
                          style={[s.address, addressId === a.id && s.selectedAddress]}
                        >
                          <Text style={s.productName}>{a.label || 'Saved address'}</Text>
                          <Text style={s.muted}>
                            {a.addressLine}, {a.city} {a.postalCode}
                          </Text>
                        </Pressable>
                      ))
                    ) : (
                      <Text style={s.muted}>Add a delivery address in Account before checkout.</Text>
                    ))}
                </View>
                <View style={s.panel}>
                  <Text style={s.productName}>Payment</Text>
                  <Text style={s.muted}>
                    Demo methods are marked. No real payment is collected in this app.
                  </Text>
                  {(['CASH_ON_DELIVERY', 'DEMO_UPI', 'DEMO_CARD'] as const).map((method) => (
                    <Pressable
                      key={method}
                      onPress={() => setPaymentMethod(method)}
                      style={[s.address, paymentMethod === method && s.selectedAddress]}
                    >
                      <Text style={s.chipText}>
                        {paymentMethod === method ? '●  ' : '○  '}
                        {method.replaceAll('_', ' ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <RazorpayTest
                  request={request}
                  busy={loading || blocked}
                  onBusy={setLoading}
                  cart={{
                    orderType,
                    addressId: orderType === 'DELIVERY' ? addressId : undefined,
                    items: lines.map((line) => ({
                      productId: line.product.id,
                      quantity: line.quantity,
                    })),
                  }}
                />
                {button(
                  loading ? 'Please wait…' : 'Place order',
                  () => void checkout(),
                  false,
                  loading || blocked,
                )}
              </>
            )}
          </>
        )}
        {tab === 'Orders' && (
          <>
            {title('ORDER HISTORY', 'Your orders', 'Track deliveries and check your bill.')}
            {(ordersStale || trackingStale) && (
              <Text accessibilityLiveRegion="polite" style={s.error}>
                Updates delayed. Details may be out of date. Retrying automatically.
              </Text>
            )}
            {orders.length ? (
              orders.map((o) => (
                <View key={o.id} style={s.panel}>
                  <Text style={s.badge}>
                    {o.orderType} / {label(o.status)}
                  </Text>
                  <Text style={s.productName}>Order #{o.orderNumber}</Text>
                  <Text style={s.muted}>
                    {new Date(o.createdAt).toLocaleString()} · {money(o.totalAmount)} · {o.paymentStatus}
                  </Text>
                  {o.orderType === 'DELIVERY' && (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: expanded === o.id }}
                        onPress={() => track(o)}
                        style={[s.button, expanded === o.id && s.secondary]}
                      >
                        <Text style={s.buttonText}>
                          {expanded === o.id ? 'Hide delivery details' : 'Track & view delivery'}
                        </Text>
                      </Pressable>
                      {expanded === o.id &&
                        (tracking && tracking.orderNumber === o.orderNumber ? (
                          <Delivery order={o} data={tracking} motion={motion} />
                        ) : (
                          <Text style={s.muted}>
                            {trackingStale ? 'Updates delayed. Retrying…' : 'Checking your delivery…'}
                          </Text>
                        ))}
                    </>
                  )}
                </View>
              ))
            ) : (
              <View style={s.panel}>
                <Text style={s.productName}>No orders yet</Text>
                <Text style={s.muted}>Your orders will show here after checkout.</Text>
              </View>
            )}
            <Pressable accessibilityRole="button" onPress={refresh} style={[s.button, s.secondary]}>
              <Text style={s.buttonText}>Refresh orders</Text>
            </Pressable>
          </>
        )}
        {tab === 'Account' && (
          <>
            {title(
              'YOUR BLAZE ACCOUNT',
              'All yours.',
              'Profile, saved delivery spots and app settings.',
            )}
            {profile && (
              <View style={s.panel}>
                <Text style={s.productName}>Your profile</Text>
                <TextInput
                  placeholder="Full name"
                  placeholderTextColor={C.muted}
                  style={s.input}
                  value={profileName}
                  onChangeText={setProfileName}
                />
                <TextInput
                  placeholder="Phone"
                  placeholderTextColor={C.muted}
                  style={s.input}
                  keyboardType="phone-pad"
                  value={profilePhone}
                  onChangeText={setProfilePhone}
                />
                <Text style={s.muted}>{profile.email || ''}</Text>
                {button('Save profile', () => void saveProfile(), true, loading)}
              </View>
            )}
            <View style={s.panel}>
              <View style={s.row}>
                <Text style={s.productName}>Saved delivery addresses</Text>
                {button(
                  showAddressForm ? 'Cancel' : 'Add address',
                  () => setShowAddressForm(!showAddressForm),
                  true,
                )}
              </View>
              {showAddressForm && (
                <>
                  {(['label', 'addressLine', 'city', 'state', 'postalCode'] as const).map((key) => (
                    <TextInput
                      key={key}
                      placeholder={
                        key === 'postalCode'
                          ? 'Postal code'
                          : key
                              .replace(/[A-Z]/g, (ch) => ` ${ch.toLowerCase()}`)
                              .replace(/^\w/, (ch) => ch.toUpperCase())
                      }
                      placeholderTextColor={C.muted}
                      style={s.input}
                      value={addressForm[key]}
                      onChangeText={(value) =>
                        setAddressForm((current) => ({ ...current, [key]: value }))
                      }
                      keyboardType={key === 'postalCode' ? 'number-pad' : 'default'}
                    />
                  ))}
                  {button(
                    loading ? 'Saving…' : 'Save address',
                    () => void saveAddress(),
                    false,
                    loading,
                  )}
                </>
              )}
              {addresses.length ? (
                addresses.map((a) => (
                  <View key={a.id} style={s.address}>
                    <Text style={s.productName}>
                      {a.label || 'Address'}
                      {a.isDefault ? ' · Default' : ''}
                    </Text>
                    <Text style={s.muted}>
                      {a.addressLine}, {a.city} {a.postalCode}
                    </Text>
                    <Pressable onPress={() => void deleteAddress(a)}>
                      <Text style={{ color: '#FFB6AD', fontWeight: '700', fontSize: 12 }}>
                        Remove address
                      </Text>
                    </Pressable>
                  </View>
                ))
              ) : (
                <Text style={s.muted}>Add an address to place delivery orders.</Text>
              )}
            </View>
            <View style={s.panel}>
              <Text style={s.productName}>App connection</Text>
              <Text style={s.muted}>
                For a phone on Wi-Fi, use your computer’s local network address instead of localhost, for
                example http://192.168.1.20:5000/api.
              </Text>
              <TextInput
                placeholder="http://192.168.x.x:5000/api"
                placeholderTextColor={C.muted}
                style={s.input}
                autoCapitalize="none"
                value={apiDraft}
                onChangeText={setApiDraft}
              />
              {button('Save API address', () => void saveApi(), true)}
            </View>
            {alerts && (
              <View style={s.panel}>
                <Text style={s.productName}>Order notifications</Text>
                <Text style={s.muted}>{alerts.message}</Text>
                {alerts.supported &&
                  button(
                    alerts.busy
                      ? 'Updating…'
                      : alerts.enabled
                        ? 'Turn off alerts'
                        : 'Enable order alerts',
                    () => void alerts.toggle(),
                    true,
                    alerts.busy,
                  )}
              </View>
            )}
            {button('Sign out', () => void signOut(), true)}
          </>
        )}
      </ScrollView>
      {tab === 'Menu' && lines.length > 0 && (
        <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          <Reveal enabled={motion}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.navigate('/(tabs)/cart')}
              style={s.cartBar}
            >
              <Text style={s.buttonText}>
                {lines.reduce((n, line) => n + line.quantity, 0)} in cart · {money(subtotal)}
              </Text>
              <Text style={s.buttonText}>View cart →</Text>
            </Pressable>
          </Reveal>
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  content: {
    width: '100%',
    maxWidth: 740,
    alignSelf: 'center',
    padding: 16,
    paddingBottom: 26,
    gap: 14,
  },
  authWrap: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  topbar: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderColor: C.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { color: C.text, fontWeight: '900', fontSize: 27, letterSpacing: 2 },
  topCaption: { color: C.muted, fontSize: 11, letterSpacing: 1.7, marginTop: 2 },
  refresh: {
    minWidth: 46,
    minHeight: 46,
    borderRadius: 15,
    backgroundColor: C.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshText: { color: C.text, fontSize: 26 },
  heading: { gap: 5, marginVertical: 6 },
  eyebrow: { color: '#ffbf7c', fontWeight: '800', letterSpacing: 1.6, fontSize: 10 },
  h1: { color: C.text, fontWeight: '900', fontSize: 30, letterSpacing: -0.7 },
  h2: { color: C.text, fontWeight: '800', fontSize: 20, marginTop: 5 },
  sub: { color: C.muted, fontSize: 14, lineHeight: 21 },
  muted: { color: C.muted, fontSize: 14, lineHeight: 21 },
  input: {
    minHeight: 48,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    color: C.text,
    fontSize: 14,
  },
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    maxWidth: 200,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: C.panel,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: C.line,
  },
  activeChip: { borderColor: C.gold, backgroundColor: '#623044' },
  chipText: { color: C.text, fontSize: 12, fontWeight: '700' },
  monogram: { color: C.gold, fontSize: 40, fontWeight: '900', fontStyle: 'italic' },
  productCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
  },
  productImage: { width: '100%', aspectRatio: 1.65, backgroundColor: C.card },
  imageFallback: {
    minHeight: 112,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#48304b',
  },
  productInfo: { padding: 15, gap: 6 },
  badge: { color: '#ffbf7c', fontWeight: '800', letterSpacing: 1, fontSize: 11 },
  productName: { maxWidth: '100%', color: C.text, fontWeight: '800', fontSize: 20 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  price: { maxWidth: '100%', color: C.gold, fontWeight: '900', fontSize: 17 },
  oldPrice: { maxWidth: '100%', color: C.muted, textDecorationLine: 'line-through', fontSize: 12 },
  addButton: {
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: C.chilli,
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  button: {
    maxWidth: '100%',
    backgroundColor: C.chilli,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line },
  buttonText: { maxWidth: '100%', textAlign: 'center', color: '#fff', fontWeight: '800', fontSize: 13 },
  qty: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexWrap: 'wrap',
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    backgroundColor: C.card,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  qtyText: {
    textAlign: 'center',
    minWidth: 30,
    paddingVertical: 7,
    color: C.text,
    fontSize: 16,
    fontWeight: '800',
  },
  panel: {
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 18,
    padding: 15,
    gap: 10,
  },
  rowText: {
    color: C.text,
    fontWeight: '700',
    fontSize: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  address: { padding: 12, borderRadius: 12, backgroundColor: C.card, gap: 4, marginTop: 7 },
  selectedAddress: { borderWidth: 1, borderColor: C.gold },
  error: {
    color: '#FFB6AD',
    backgroundColor: '#371D1D',
    padding: 12,
    borderRadius: 12,
    overflow: 'hidden',
  },
  link: { color: '#ffbf7c', fontSize: 13, fontWeight: '700', textAlign: 'center', padding: 10 },
  cartBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#167459',
    borderRadius: 18,
  },
  thumb: {
    width: '34%',
    aspectRatio: 1,
    height: undefined,
    borderRadius: 16,
    alignSelf: 'flex-start',
    marginTop: 14,
    marginRight: 14,
  },
});
