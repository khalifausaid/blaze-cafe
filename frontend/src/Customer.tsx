import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import {
  UserRound,
  MapPin,
  LogOut,
  Plus,
  Trash2,
  ArrowLeft,
  Flame,
  Home,
  BriefcaseBusiness,
  ShoppingBag,
  RefreshCw,
  ChevronDown,
} from 'lucide-react';

const DeliveryMap = lazy(() => import('./DeliveryMap'));
const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

type User = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
};

type Address = {
  id: string;
  label: string;
  addressLine: string;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  instructions: string | null;
  isDefault: boolean;
};
type CustomerOrder = {
  id: string;
  orderNumber: string;
  orderType: string;
  status: string;
  subtotal: string | number;
  deliveryFee: string | number;
  taxAmount: string | number;
  totalAmount: string | number;
  paymentMethod: string;
  paymentStatus: string;
  specialInstructions: string | null;
  createdAt: string;
  items: {
    id: string;
    productName: string;
    quantity: number;
    unitPrice: string | number;
    itemTotal: string | number;
  }[];
  payment: {
    status: string;
    method: string;
  } | null;
  statusHistory: {
    id: string;
    status: string;
    note: string | null;
    createdAt: string;
  }[];
};

type CustomerTracking = {
  orderNumber: string;
  orderStatus: string;
  address: Record<string, unknown> | null;
  statusHistory: {
    id: string;
    status: string;
    note: string | null;
    createdAt: string;
  }[];
  rider: {
    name: string;
    phone: string | null;
    vehicleType: string | null;
    vehicleNumber: string | null;
  } | null;
  deliveryStatus: string | null;
  latestLocation: {
    latitude: number;
    longitude: number;
    recordedAt: string;
  } | null;
  assignedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
};

const emptyAddress = {
  label: 'Home',
  addressLine: '',
  landmark: '',
  city: '',
  state: 'Karnataka',
  postalCode: '',
  instructions: '',
  isDefault: false,
};

export default function Customer() {
  const [token, setToken] = useState(
    () => localStorage.getItem('blaze_customer_token') || ''
  );
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [tracking, setTracking] = useState<CustomerTracking | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState('');
  const [live, setLive] = useState(false);
  const selectedOrder = useRef<string | null>(null);
  const trackingVersion = useRef(0);
  const ordersVersion = useRef(0);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
  });
  const [addressForm, setAddressForm] = useState(emptyAddress);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function request(endpoint: string, options: RequestInit = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });

    const data = await response.json();

    if (response.status === 401) {
      logout();
      throw new Error('Your session expired. Please sign in again.');
    }

    if (!response.ok) {
      throw new Error(data.message || 'Request failed.');
    }

    return data;
  }

  function closeTracking() {
    selectedOrder.current = null;
    trackingVersion.current++;
    setTrackingOrderId(null);
    setTracking(null);
    setTrackingError('');
    setTrackingLoading(false);
  }

  function logout() {
    closeTracking();
    ordersVersion.current++;
    setOrders([]);
    setOrdersLoading(false);
    localStorage.removeItem('blaze_customer_token');
    setToken('');
    setUser(null);
    setAddresses([]);
    setSuccess('');
    setError('');
  }

  async function loadAccount(currentToken = token) {
    setLoading(true);
    setError('');

    try {
      const [profileResponse, addressResponse] = await Promise.all([
        fetch(`${API_URL}/customer/me`, {
          headers: { Authorization: `Bearer ${currentToken}` },
        }),
        fetch(`${API_URL}/customer/addresses`, {
          headers: { Authorization: `Bearer ${currentToken}` },
        }),
      ]);

      if (profileResponse.status === 401 || addressResponse.status === 401) {
        logout();
        throw new Error('Your session expired. Please sign in again.');
      }

      const profileData = await profileResponse.json();
      const addressData = await addressResponse.json();

      if (!profileResponse.ok || !addressResponse.ok) {
        throw new Error('Unable to load your account.');
      }

      setUser(profileData.user);
      setAddresses(addressData.addresses || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load account.');
    } finally {
      setLoading(false);
    }
  }

  async function loadOrders(currentToken = token, silent = false) {
    const version = ++ordersVersion.current;
    if (!currentToken) return;

    if (!silent) setOrdersLoading(true);

    try {

      const response = await fetch(`${API_URL}/customer/orders`, {
        headers: {
          Authorization: `Bearer ${currentToken}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load orders.');
      }

      if (version === ordersVersion.current) setOrders(data.orders || []);
    } catch (err) {
      if (version !== ordersVersion.current) return;
      setError(
        err instanceof Error ? err.message : 'Unable to load your orders.'
      );
    } finally {
      if (version === ordersVersion.current) setOrdersLoading(false);
    }
  }
  async function loadTracking(orderId: string, currentToken = token) {
  if (!currentToken || !orderId) return;

  const version = ++trackingVersion.current;
  if (selectedOrder.current !== orderId) {
    selectedOrder.current = orderId;
    setTracking(null);
    setTrackingOrderId(orderId);
    setTrackingLoading(true);
    setTrackingError('');
  }

  try {
    const response = await fetch(
      `${API_URL}/customer/orders/${orderId}/tracking`,
      {
        headers: {
          Authorization: `Bearer ${currentToken}`,
        },
      }
    );

    const data = await response.json();
    if (version !== trackingVersion.current) return;
    if (response.status === 401) {
      logout();
      setError('Your session expired. Please sign in again.');
      return;
    }

    if (!response.ok) {
      throw new Error(data.message || 'Unable to load delivery tracking.');
    }

    setTrackingError('');
    setTracking(data.tracking);
  } catch (err) {
    if (version !== trackingVersion.current) return;
    setTrackingError(
      err instanceof Error
        ? err.message
        : 'Unable to load delivery tracking.'
    );
  } finally {
    if (version === trackingVersion.current) setTrackingLoading(false);
  }
}

  useEffect(() => {
  if (token) {
    loadAccount(token);
    loadOrders(token);
  }
}, []);


  useEffect(() => {
    if (!token) return;
    const api = new URL(API_URL, window.location.href);
    const socket = io(api.origin, {
      path: api.pathname.replace(/\/$/, '') + '/socket.io',
      auth: { token },
    });
    function refresh() {
      void loadOrders(token, true);
      if (selectedOrder.current) void loadTracking(selectedOrder.current, token);
    }
    socket.on('connect', () => {
      setLive(true);
      refresh();
    });
    socket.on('disconnect', () => setLive(false));
    socket.on('order:changed', ({ orderId, kind }) => {
      if (kind === 'status') void loadOrders(token, true);
      if (orderId === selectedOrder.current) void loadTracking(orderId, token);
    });
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(() => {
      if (!socket.connected && !document.hidden) refresh();
    }, 5000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      socket.removeAllListeners();
      socket.disconnect();
      setLive(false);
    };
  }, [token]);


  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const endpoint =
        mode === 'register' ? '/customer/register' : '/customer/login';

      const body =
        mode === 'register'
          ? form
          : { email: form.email, password: form.password };

      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Authentication failed.');
      }

      localStorage.setItem('blaze_customer_token', data.token);
      setToken(data.token);
      setUser(data.user);

      await loadAccount(data.token);
      await loadOrders(data.token);

      setSuccess(
        mode === 'register'
          ? 'Welcome to BLAZE CAFE! Your account is ready.'
          : 'Welcome back!'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');

    try {
      const data = await request('/customer/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: user?.fullName,
          phone: user?.phone,
        }),
      });

      setUser(data.user);
      setSuccess('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  }

  async function addAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');

    try {
      await request('/customer/addresses', {
        method: 'POST',
        body: JSON.stringify(addressForm),
      });

      setAddressForm(emptyAddress);
      setShowAddressForm(false);
      await loadAccount();
      setSuccess('Delivery address saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save address.');
    }
  }

  async function deleteAddress(address: Address) {
    if (!window.confirm('Delete this delivery address?')) return;

    try {
      await request(`/customer/addresses/${address.id}`, {
        method: 'DELETE',
      });

      await loadAccount();
      setSuccess('Address deleted successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete address.');
    }
  }

  if (!token) {
    return (
      <div className="customer-auth-page">
        <form className="customer-auth-card" onSubmit={authenticate}>
          <a href="/" className="customer-brand">
            <Flame size={30} />
            <strong>BLAZE CAFE</strong>
          </a>

          <span className="customer-eyebrow">YOUR BLAZE EXPERIENCE</span>
          <h1>{mode === 'login' ? 'Welcome Back!' : 'Create Account'}</h1>
          <p>
            {mode === 'login'
              ? 'Sign in to continue ordering your favourites.'
              : 'Join BLAZE CAFE and enjoy delicious food.'}
          </p>

          {mode === 'register' && (
            <>
              <label>Full name</label>
              <input
                value={form.fullName}
                onChange={(e) =>
                  setForm({ ...form, fullName: e.target.value })
                }
                placeholder="Your full name"
                required
              />

              <label>Phone number</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) =>
                  setForm({ ...form, phone: e.target.value })
                }
                placeholder="Your phone number"
              />
            </>
          )}

          <label>Email address</label>
          <input
            type="email"
            value={form.email}
            onChange={(e) =>
              setForm({ ...form, email: e.target.value })
            }
            placeholder="you@example.com"
            required
          />

          <label>Password</label>
          <input
            type="password"
            minLength={8}
            value={form.password}
            onChange={(e) =>
              setForm({ ...form, password: e.target.value })
            }
            placeholder="Minimum 8 characters"
            required
          />

          {error && <div className="customer-error">{error}</div>}

          <button className="customer-primary-button" disabled={loading}>
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create My Account'}
          </button>

          <div className="customer-switch">
            {mode === 'login'
              ? "Don't have an account?"
              : 'Already have an account?'}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError('');
              }}
            >
              {mode === 'login' ? 'Register' : 'Sign In'}
            </button>
          </div>

          <a href="/" className="customer-back-link">
            <ArrowLeft size={15} /> Back to menu
          </a>
        </form>
      </div>
    );
  }

  if (loading && !user) {
    return <div className="customer-loading">Loading your account...</div>;
  }

  return (
    <div className="customer-account-page">
      <header className="customer-account-header">
        <a href="/" className="customer-brand">
          <Flame size={29} />
          <strong>BLAZE CAFE</strong>
        </a>

        <div>
          <a href="/">Back to Menu</a>
          <button onClick={logout}>
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </header>

      <main className="customer-account-main">
        <div className="customer-welcome">
          <span className="customer-eyebrow">MY ACCOUNT</span>
          <h1>Hello, {user?.fullName || 'Customer'}!</h1>
          <p>Manage your profile and delivery addresses.</p>
        </div>

        {error && <div className="customer-error">{error}</div>}
        {success && <div className="customer-success">{success}</div>}

        <section className="customer-account-card">
          <div className="customer-card-heading">
            <UserRound size={22} />
            <div>
              <h2>Personal Information</h2>
              <p>Your account details</p>
            </div>
          </div>

          <form onSubmit={saveProfile} className="customer-profile-form">
            <label>
              Full name
              <input
                value={user?.fullName || ''}
                onChange={(e) =>
                  setUser((current) =>
                    current ? { ...current, fullName: e.target.value } : current
                  )
                }
                required
              />
            </label>

            <label>
              Email address
              <input value={user?.email || ''} disabled />
            </label>

            <label>
              Phone number
              <input
                type="tel"
                value={user?.phone || ''}
                onChange={(e) =>
                  setUser((current) =>
                    current ? { ...current, phone: e.target.value } : current
                  )
                }
                placeholder="Add your phone number"
              />
            </label>

            <button className="customer-primary-button">
              Save Profile
            </button>
          </form>
        </section>

        <section className="customer-account-card">
          <div className="customer-address-heading">
            <div className="customer-card-heading">
              <MapPin size={22} />
              <div>
                <h2>Delivery Addresses</h2>
                <p>Save addresses for faster checkout.</p>
              </div>
            </div>

            <button
              className="customer-add-address"
              onClick={() => setShowAddressForm(!showAddressForm)}
            >
              <Plus size={17} /> Add Address
            </button>
          </div>

          {showAddressForm && (
            <form className="customer-address-form" onSubmit={addAddress}>
              <h3>Add a new address</h3>

              <label>
                Address type
                <select
                  value={addressForm.label}
                  onChange={(e) =>
                    setAddressForm({ ...addressForm, label: e.target.value })
                  }
                >
                  <option>Home</option>
                  <option>Work</option>
                  <option>Other</option>
                </select>
              </label>

              <label>
                Complete address *
                <textarea
                  value={addressForm.addressLine}
                  onChange={(e) =>
                    setAddressForm({
                      ...addressForm,
                      addressLine: e.target.value,
                    })
                  }
                  required
                />
              </label>

              <label>
                Landmark
                <input
                  value={addressForm.landmark}
                  onChange={(e) =>
                    setAddressForm({ ...addressForm, landmark: e.target.value })
                  }
                />
              </label>

              <div className="customer-address-grid">
                <label>
                  City *
                  <input
                    value={addressForm.city}
                    onChange={(e) =>
                      setAddressForm({ ...addressForm, city: e.target.value })
                    }
                    required
                  />
                </label>

                <label>
                  State *
                  <input
                    value={addressForm.state}
                    onChange={(e) =>
                      setAddressForm({ ...addressForm, state: e.target.value })
                    }
                    required
                  />
                </label>

                <label>
                  PIN code *
                  <input
                    value={addressForm.postalCode}
                    onChange={(e) =>
                      setAddressForm({
                        ...addressForm,
                        postalCode: e.target.value,
                      })
                    }
                    required
                  />
                </label>
              </div>

              <label>
                Delivery instructions
                <textarea
                  value={addressForm.instructions}
                  onChange={(e) =>
                    setAddressForm({
                      ...addressForm,
                      instructions: e.target.value,
                    })
                  }
                  placeholder="Example: Call before arriving"
                />
              </label>

              <label className="customer-checkbox">
                <input
                  type="checkbox"
                  checked={addressForm.isDefault}
                  onChange={(e) =>
                    setAddressForm({
                      ...addressForm,
                      isDefault: e.target.checked,
                    })
                  }
                />
                Make this my default address
              </label>

              <div className="customer-form-actions">
                <button
                  type="button"
                  onClick={() => setShowAddressForm(false)}
                >
                  Cancel
                </button>
                <button className="customer-primary-button">
                  Save Address
                </button>
              </div>
            </form>
          )}

          <div className="customer-address-list">
            {addresses.map((address) => (
              <article className="customer-address-card" key={address.id}>
                <div className="customer-address-icon">
                  {address.label === 'Work' ? (
                    <BriefcaseBusiness size={20} />
                  ) : (
                    <Home size={20} />
                  )}
                </div>

                <div className="customer-address-details">
                  <div className="customer-address-title">
                    <strong>{address.label}</strong>
                    {address.isDefault && (
                      <span className="customer-default-tag">DEFAULT</span>
                    )}
                  </div>

                  <p>{address.addressLine}</p>
                  {address.landmark && <p>Near {address.landmark}</p>}
                  <p>
                    {address.city}, {address.state} - {address.postalCode}
                  </p>
                  {address.instructions && (
                    <small>{address.instructions}</small>
                  )}
                </div>

                <button
                  className="customer-delete-address"
                  onClick={() => deleteAddress(address)}
                  aria-label="Delete address"
                >
                  <Trash2 size={17} />
                </button>
              </article>
            ))}

            {addresses.length === 0 && (
              <div className="customer-no-address">
                <MapPin size={32} />
                <h3>No saved addresses</h3>
                <p>Add your delivery address to make ordering easier.</p>
              </div>
            )}
          </div>
        </section>
                {/* MY ORDERS SECTION */}
        <section className="customer-account-card customer-orders-section">
          <div className="customer-address-heading">
            <div className="customer-card-heading">
              <ShoppingBag size={22} />
              <div>
                <h2>My Orders</h2>
                <p>View your orders and track their progress.</p>
              </div>
            </div>

            <button
              className="customer-add-address"
              onClick={() => loadOrders()}
              disabled={ordersLoading}
            >
              <RefreshCw size={16} />
              {ordersLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          {ordersLoading && orders.length === 0 && (
            <p>Loading your orders...</p>
          )}

          {!ordersLoading && orders.length === 0 && (
            <div className="customer-no-address">
              <ShoppingBag size={34} />
              <h3>No orders yet</h3>
              <p>Your placed orders will appear here.</p>
              <a href="/" className="customer-primary-button">
                Explore Menu
              </a>
            </div>
          )}

          <div className="customer-orders-list">
            {orders.map((order) => {
              const isExpanded = expandedOrder === order.id;

              return (
                <article className="customer-order-card" key={order.id}>
                  <div className="customer-order-top">
                    <div>
                      <span className="customer-order-label">
                        ORDER NUMBER
                      </span>
                      <h3>{order.orderNumber}</h3>
                      <small>
                        {new Date(order.createdAt).toLocaleString('en-IN')}
                      </small>
                    </div>

                    <span
                      className={`customer-order-status status-${order.status.toLowerCase()}`}
                    >
                      {order.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="customer-order-summary">
                    <div>
                      <span>Items</span>
                      <strong>
                        {order.items.reduce(
                          (sum, item) => sum + item.quantity,
                          0
                        )}
                      </strong>
                    </div>

                    <div>
                      <span>Order Type</span>
                      <strong>{order.orderType}</strong>
                    </div>

                    <div>
                      <span>Total</span>
                      <strong>
                        ₹{Number(order.totalAmount).toFixed(2)}
                      </strong>
                    </div>
                  </div>
                  {order.orderType === 'DELIVERY' && (
  <button
    type="button"
    className="customer-track-button"
    onClick={() => {
      if (trackingOrderId === order.id) {
        closeTracking();
      } else {
        loadTracking(order.id);
      }
    }}
    disabled={trackingLoading && trackingOrderId === order.id}
  >
    <MapPin size={17} />
    {trackingLoading && trackingOrderId === order.id
      ? 'Loading Tracking...'
      : trackingOrderId === order.id
        ? 'Close Tracking'
        : 'Track Delivery'}
  </button>
)}

{trackingOrderId === order.id && (
  <div className="customer-tracking-panel">
    <div className="customer-tracking-heading">
      <div>
        <h3>Live Delivery Tracking</h3>
        <p>Order #{order.orderNumber}</p>
      </div>
      <span className="tracking-live-badge">
        <span className="tracking-live-dot"></span>
        {live ? 'Live updates' : 'Auto-refresh'}
      </span>
    </div>

    {trackingLoading && !tracking && (
      <p className="tracking-message">Loading delivery details...</p>
    )}

    {trackingError && (
      <p className="tracking-error">{trackingError}</p>
    )}

    {tracking && (
      <>
        <div className="tracking-status-card">
          <span>Current Order Status</span>
          <strong>{tracking.orderStatus.replace(/_/g, ' ')}</strong>
          {tracking.deliveryStatus && (
            <p>
              Delivery: {tracking.deliveryStatus.replace(/_/g, ' ')}
            </p>
          )}
        </div>

        <div className="tracking-rider-card">
          <h4>
            <UserRound size={18} />
            Delivery Partner
          </h4>

          {tracking.rider ? (
            <>
              <p><strong>{tracking.rider.name}</strong></p>
              <p>Phone: {tracking.rider.phone || 'Not available'}</p>
              <p>Vehicle: {tracking.rider.vehicleType || 'Not available'}</p>
              <p>Vehicle Number: {tracking.rider.vehicleNumber || 'Not available'}</p>
            </>
          ) : (
            <p>Your delivery partner has not been assigned yet.</p>
          )}
        </div>

        <div className="tracking-location-card">
          <h4>
            <MapPin size={18} />
            Latest Rider Location
          </h4>

          {tracking.latestLocation ? (
            <>
              <p>Latitude: {tracking.latestLocation.latitude}</p>
              <p>Longitude: {tracking.latestLocation.longitude}</p>
              <p>
                Updated: {new Date(
                  tracking.latestLocation.recordedAt
                ).toLocaleString()}
              </p>
            </>
          ) : (
            <p>Rider location has not been updated yet.</p>
          )}
        </div>

        <div className="tracking-map-card">
  <h4>
    <MapPin size={18} />
    Rider Location on Map
  </h4>

  <Suspense fallback={<p>Loading map…</p>}>
  <DeliveryMap
    latitude={tracking.latestLocation?.latitude ?? null}
    longitude={tracking.latestLocation?.longitude ?? null}
  />
  </Suspense>

  <p className="tracking-map-note">
    The map shows the latest location shared for this delivery.
  </p>
</div>

        <div className="tracking-history">
          <h4>Order Status History</h4>

          {tracking.statusHistory.length > 0 ? (
            tracking.statusHistory.map((item) => (
              <div className="tracking-history-item" key={item.id}>
                <span className="tracking-history-dot"></span>
                <div>
                  <strong>{item.status.replace(/_/g, ' ')}</strong>
                  {item.note && <p>{item.note}</p>}
                  <small>
                    {new Date(item.createdAt).toLocaleString()}
                  </small>
                </div>
              </div>
            ))
          ) : (
            <p>No status updates available yet.</p>
          )}
        </div>
      </>
    )}
  </div>
)}


                  <button
                    className="customer-order-details-button"
                    onClick={() =>
                      setExpandedOrder(isExpanded ? null : order.id)
                    }
                  >
                    {isExpanded ? 'Hide Order Details' : 'View Order Details'}
                    <ChevronDown
                      size={17}
                      className={isExpanded ? 'customer-chevron-open' : ''}
                    />
                  </button>

                  {isExpanded && (
                    <div className="customer-order-details">
                      <h4>Items Ordered</h4>

                      {order.items.map((item) => (
                        <div className="customer-order-item" key={item.id}>
                          <span>
                            {item.productName} × {item.quantity}
                          </span>
                          <strong>
                            ₹{Number(item.itemTotal).toFixed(2)}
                          </strong>
                        </div>
                      ))}

                      <div className="customer-order-bill">
                        <div>
                          <span>Subtotal</span>
                          <span>
                            ₹{Number(order.subtotal).toFixed(2)}
                          </span>
                        </div>

                        <div>
                          <span>Delivery Fee</span>
                          <span>
                            ₹{Number(order.deliveryFee).toFixed(2)}
                          </span>
                        </div>

                        <div>
                          <span>Tax</span>
                          <span>
                            ₹{Number(order.taxAmount).toFixed(2)}
                          </span>
                        </div>

                        <div className="customer-order-total">
                          <strong>Total</strong>
                          <strong>
                            ₹{Number(order.totalAmount).toFixed(2)}
                          </strong>
                        </div>
                      </div>

                      <h4>Payment Information</h4>
                      <p>
                        Method: {order.paymentMethod.replace(/_/g, ' ')}
                      </p>
                      <p>
                        Payment Status:{' '}
                        {order.paymentStatus.replace(/_/g, ' ')}
                      </p>

                      {order.specialInstructions && (
                        <>
                          <h4>Special Instructions</h4>
                          <p>{order.specialInstructions}</p>
                        </>
                      )}

                      <h4>Order Status History</h4>

                      <div className="customer-order-timeline">
                        {order.statusHistory?.map((history) => (
                          <div
                            className="customer-timeline-item"
                            key={history.id}
                          >
                            <span className="customer-timeline-dot" />
                            <div>
                              <strong>
                                {history.status.replace(/_/g, ' ')}
                              </strong>
                              <small>
                                {new Date(history.createdAt).toLocaleString(
                                  'en-IN'
                                )}
                              </small>
                              {history.note && <p>{history.note}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
