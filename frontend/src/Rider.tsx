import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LogOut, RefreshCw, Truck } from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
type Assignment = {
  id: string;
  status: string;
  assignedAt: string;
  order: {
    orderNumber: string;
    totalAmount: string | number;
    customer: { fullName: string; phone: string | null };
    items: { productName: string; quantity: number }[];
    address: { addressLine: string; city: string; postalCode: string } | null;
  };
};

export default function Rider() {
  const [token, setToken] = useState(
    () => localStorage.getItem('blaze_rider_token') || ''
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [isOnline, setIsOnline] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const api = useCallback(async (path: string, options: RequestInit = {}) => {
    const response = await fetch(`${API_URL}/rider${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Request failed.');
    return data;
  }, [token]);

  const loadAssignments = useCallback(async () => {
    if (!token) return;
    try {
      const data = await api('/assignments');
      setAssignments(data.assignments || []);
      setIsOnline(Boolean(data.isOnline));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load deliveries.');
    }
  }, [api, token]);

  useEffect(() => {
    void loadAssignments();
    if (!token) return;
    const timer = window.setInterval(() => void loadAssignments(), 5000);
    return () => window.clearInterval(timer);
  }, [loadAssignments, token]);

  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/rider/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to sign in.');
      localStorage.setItem('blaze_rider_token', data.token);
      setToken(data.token);
      setIsOnline(Boolean(data.rider.isOnline));
      setPassword('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  async function respond(assignmentId: string, response: 'ACCEPT' | 'REJECT') {
    setBusy(true);
    setError('');
    try {
      await api(`/assignments/${assignmentId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ response }),
      });
      await loadAssignments();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to respond to offer.');
      await loadAssignments();
    } finally {
      setBusy(false);
    }
  }

  async function progress(assignmentId: string, status: string) {
    setBusy(true);
    setError('');
    try {
      await api(`/assignments/${assignmentId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAssignments();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update delivery.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAvailability() {
    setBusy(true);
    setError('');
    try {
      const data = await api('/availability', { method: 'PATCH', body: JSON.stringify({ isOnline: !isOnline }) });
      setIsOnline(Boolean(data.isOnline));
      await loadAssignments();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update availability.');
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem('blaze_rider_token');
    setToken('');
    setAssignments([]);
  }

  if (!token) {
    return (
      <main className="rider-shell">
        <form className="rider-login" onSubmit={login}>
          <Truck size={34} />
          <h1>Rider sign in</h1>
          <p>Sign in to view delivery offers.</p>
          {error && <div className="rider-error">{error}</div>}
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          <button disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="rider-shell">
      <header className="rider-heading">
        <div>
          <Truck size={30} />
          <h1>My deliveries</h1>
        </div>
        <button
          className={isOnline ? 'rider-online' : ''}
          disabled={busy}
          onClick={() => void toggleAvailability()}
        >
          {isOnline ? 'Online · Go offline' : 'Offline · Go online'}
        </button>
        <button onClick={() => void loadAssignments()}>
          <RefreshCw size={16} /> Refresh
        </button>
        <button onClick={logout}>
          <LogOut size={16} /> Sign out
        </button>
      </header>
      {error && <div className="rider-error">{error}</div>}
      {assignments.length === 0 && (
        <p className="rider-empty">
          No delivery offers right now. This page checks for new offers
          automatically.
        </p>
      )}
      {assignments.map((item) => (
        <article className="rider-card" key={item.id}>
          <div className="rider-card-head">
            <h2>Order #{item.order.orderNumber}</h2>
            <span>{item.status.replaceAll('_', ' ')}</span>
          </div>
          <p>
            <strong>Customer:</strong> {item.order.customer.fullName}{' '}
            {item.order.customer.phone && `· ${item.order.customer.phone}`}
          </p>
          <p>
            <strong>Address:</strong>{' '}
            {item.order.address
              ? `${item.order.address.addressLine}, ${item.order.address.city} ${item.order.address.postalCode}`
              : 'Address unavailable'}
          </p>
          <ul>
            {item.order.items.map((line, index) => (
              <li key={`${line.productName}-${index}`}>
                {line.quantity} × {line.productName}
              </li>
            ))}
          </ul>
          {item.status === 'ASSIGNED' ? (
            <div className="rider-actions">
              <strong>Respond within 60 seconds</strong>
              <button
                disabled={busy || !isOnline}
                onClick={() => void respond(item.id, 'ACCEPT')}
              >
                Accept delivery
              </button>
              <button
                disabled={busy}
                className="secondary"
                onClick={() => void respond(item.id, 'REJECT')}
              >
                Decline
              </button>
            </div>
          ) : (
            <div className="rider-actions">
              {item.status === 'ACCEPTED' && (
                <button
                  disabled={busy}
                  onClick={() => void progress(item.id, 'AT_RESTAURANT')}
                >
                  Arrived at cafe
                </button>
              )}
              {item.status === 'AT_RESTAURANT' && (
                <button
                  disabled={busy}
                  onClick={() => void progress(item.id, 'PICKED_UP')}
                >
                  Picked up
                </button>
              )}
              {item.status === 'PICKED_UP' && (
                <button
                  disabled={busy}
                  onClick={() => void progress(item.id, 'OUT_FOR_DELIVERY')}
                >
                  On the way
                </button>
              )}
              {item.status === 'OUT_FOR_DELIVERY' && (
                <button
                  disabled={busy}
                  onClick={() => void progress(item.id, 'DELIVERED')}
                >
                  Delivered
                </button>
              )}
            </div>
          )}
        </article>
      ))}
    </main>
  );
}
