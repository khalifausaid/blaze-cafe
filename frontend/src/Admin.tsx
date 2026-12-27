import { useEffect, useState, type FormEvent } from 'react';
import { CafeCup } from './Supper';
import {
  Flame,
  LayoutDashboard,
  Utensils,
  LogOut,
  Search,
  Save,
  RefreshCw,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Layers,
  ShoppingBag,
  ChefHat,
  Truck,
  KeyRound,
  AlertTriangle,
} from 'lucide-react';

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const SERVER_URL = API_URL.replace(/\/api\/?$/, '');

type Category = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
  isActive: boolean;
  _count?: { products: number };
};

type Product = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: string | number;
  discountedPrice: string | number | null;
  imageUrl: string | null;
  isVeg: boolean;
  isBestseller: boolean;
  isAvailable: boolean;
  preparationTime: number;
  trackInventory: boolean;
  stockQuantity: number;
  category?: Category;
};

type AdminOrder = {
  id: string;
  orderNumber: string;
  orderType: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: string | number;
  deliveryFee: string | number;
  taxAmount: string | number;
  totalAmount: string | number;
  specialInstructions: string | null;
  createdAt: string;
  customer: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
  items: {
    id: string;
    productName: string;
    quantity: number;
    unitPrice: string | number;
    itemTotal: string | number;
  }[];
  payment: {
    method: string;
    status: string;
  } | null;
  address: {
    label: string;
    addressLine: string;
    landmark: string | null;
    city: string;
    state: string;
    postalCode: string;
  } | null;
  addressSnapshot?: Record<string, unknown> | null;
  statusHistory: {
    id: string;
    status: string;
    note: string | null;
    createdAt: string;
  }[];
    deliveryAssignment: {
    status: string;
    assignedAt: string;
    rider: {
      id: string;
      vehicleType: string | null;
      vehicleNumber: string | null;
      user: {
        id: string;
        fullName: string;
        phone: string | null;
        email: string;
      };
    };
  } | null;
};
type DeliveryRider = {
  id: string;
  vehicleType: string | null;
  vehicleNumber: string | null;
  isOnline: boolean;
  isActive: boolean;
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
};

const orderStatuses = [
  'PLACED',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'RIDER_ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'REJECTED',
];

function formatOrderStatus(status: string) {
  return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatOrderDate(date: string) {
  return new Date(date).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

const emptyProduct = {
  name: '',
  description: '',
  categoryId: '',
  price: '',
  discountedPrice: '',
  imageUrl: '',
  isVeg: true,
  isBestseller: false,
  isAvailable: true,
  preparationTime: 20,
  trackInventory: false,
  stockQuantity: 0,
};

export default function Admin() {
const [activePage, setActivePage] = useState<
  'dashboard' | 'menu' | 'categories' | 'orders' | 'kitchen' | 'delivery'
>('dashboard');
  const [token, setToken] = useState(
    () => localStorage.getItem('blaze_admin_token') || ''
  );
  const [email, setEmail] = useState('admin@blazecafe.com');
  const [password, setPassword] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedWeekOffset, setSelectedWeekOffset] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showProductForm, setShowProductForm] = useState(false);
  const [newProduct, setNewProduct] = useState(emptyProduct);
  const [newCategory, setNewCategory] = useState({
    name: '',
    description: '',
    displayOrder: 0,
  });
  const [uploading, setUploading] = useState(false);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL');
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [updatingOrder, setUpdatingOrder] = useState<string | null>(null);
  // DELIVERY MANAGEMENT
const [riders, setRiders] = useState<DeliveryRider[]>([]);
const [ridersLoading, setRidersLoading] = useState(false);
const [riderSaving, setRiderSaving] = useState(false);
const [assigningOrder, setAssigningOrder] = useState<string | null>(null);
const [locationInputs, setLocationInputs] = useState<
  Record<string, { latitude: string; longitude: string }>
>({});

const [updatingLocation, setUpdatingLocation] = useState<string | null>(null);

const [newRider, setNewRider] = useState({
  fullName: '',
  email: '',
  phone: '',
  vehicleType: '',
  vehicleNumber: '',
  password: '',
});

const [selectedRiders, setSelectedRiders] = useState<Record<string, string>>({});

  async function apiRequest(endpoint: string, options: RequestInit = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body instanceof FormData
          ? {}
          : { 'Content-Type': 'application/json' }),
        ...options.headers,
      },
    });

    const data = await response.json();

    if (response.status === 401 || response.status === 403) {
      logout();
      throw new Error('Your admin session expired. Please sign in again.');
    }

    if (!response.ok) {
      throw new Error(data.message || 'Request failed.');
    }

    return data;
  }

  function logout() {
    localStorage.removeItem('blaze_admin_token');
    setToken('');
    setProducts([]);
    setCategories([]);
  }

  async function loadProducts(currentToken = token) {
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_URL}/admin/products`, {
        headers: { Authorization: `Bearer ${currentToken}` },
      });

      const data = await response.json();

      if (response.status === 401 || response.status === 403) {
        logout();
        throw new Error('Your admin session expired. Please log in again.');
      }

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load products.');
      }

      setProducts(data.products || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }

  async function loadCategories() {
    try {
      const data = await apiRequest('/admin/categories');
      setCategories(data.categories || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load categories.');
    }
  }

  async function loadOrders(silent = false) {
  if (!silent) {
    setOrdersLoading(true);
    setError('');
  }

  try {
    const data = await apiRequest('/admin/orders');
    setOrders(data.orders || []);
  } catch (err) {
    if (!silent) setError(err instanceof Error ? err.message : 'Unable to load orders.');
  } finally {
    if (!silent) setOrdersLoading(false);
  }
}

async function updateOrderStatus(orderId: string, status: string) {
  setUpdatingOrder(orderId);
  setError('');
  setSuccess('');

  try {
    const data = await apiRequest(`/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        note: `Order status changed to ${formatOrderStatus(status)} by admin.`,
      }),
    });

    setSuccess(data.message || 'Order status updated successfully.');
    await loadOrders();
  } catch (err) {
    setError(
      err instanceof Error ? err.message : 'Unable to update order status.'
    );
  } finally {
    setUpdatingOrder(null);
  }
}
// LOAD DELIVERY RIDERS
  async function loadRiders(silent = false) {
  if (!silent) setRidersLoading(true);

  try {
    const data = await apiRequest('/admin/riders');
    setRiders(data.riders || []);
  } catch (err) {
    if (!silent) setError(err instanceof Error ? err.message : 'Unable to load riders.');
  } finally {
    if (!silent) setRidersLoading(false);
  }
}

// CREATE DELIVERY RIDER
async function createRider(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();

  setRiderSaving(true);
  setError('');
  setSuccess('');

  try {
    const data = await apiRequest('/admin/riders', {
      method: 'POST',
      body: JSON.stringify(newRider),
    });

    setSuccess(data.message || 'Rider created successfully.');

    setNewRider({
      fullName: '',
      email: '',
      phone: '',
      vehicleType: '',
      vehicleNumber: '',
      password: '',
    });

    await loadRiders();
  } catch (err) {
    setError(
      err instanceof Error ? err.message : 'Unable to create rider.'
    );
  } finally {
    setRiderSaving(false);
  }
}

async function resetRiderPassword(riderId: string) {
  const password = window.prompt('Set a temporary rider password (at least 8 characters):');
  if (password === null) return;
  try {
    const data = await apiRequest(`/admin/riders/${riderId}/password`, { method: 'PATCH', body: JSON.stringify({ password }) });
    setSuccess(data.message || 'Rider password updated.');
  } catch (err) {
    setError(err instanceof Error ? err.message : 'Unable to update rider password.');
  }
}

async function clearRiderAlert(orderId: string) {
  try {
    const data = await apiRequest(`/admin/orders/${orderId}/rider-alert`, { method: 'PATCH' });
    setSuccess(data.message || 'Rider alert cleared.');
    await loadOrders();
  } catch (err) {
    setError(err instanceof Error ? err.message : 'Unable to clear rider alert.');
  }
}

// ASSIGN RIDER TO DELIVERY ORDER
async function assignRider(orderId: string) {
  const riderId = selectedRiders[orderId];

  if (!riderId) {
    setError('Please select a delivery rider.');
    return;
  }

  setAssigningOrder(orderId);
  setError('');
  setSuccess('');

  try {
    const data = await apiRequest(
      `/admin/orders/${orderId}/assign-rider`,
      {
        method: 'POST',
        body: JSON.stringify({ riderId }),
      }
    );

    setSuccess(data.message || 'Rider assigned successfully.');

    await Promise.all([loadOrders(), loadRiders()]);
  } catch (err) {
    setError(
      err instanceof Error ? err.message : 'Unable to assign rider.'
    );
  } finally {
    setAssigningOrder(null);
  }
}

// UPDATE DELIVERY PROGRESS
async function updateDeliveryProgress(
  orderId: string,
  status: string
) {
  setError('');
  setSuccess('');

  try {
    const data = await apiRequest(
      `/admin/orders/${orderId}/delivery-status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );

    setSuccess(
      data.message || 'Delivery status updated successfully.'
    );

    await Promise.all([
      loadOrders(),
      loadRiders(),
    ]);
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : 'Unable to update delivery status.'
    );
    await Promise.all([loadOrders(true), loadRiders(true)]);
  }
}
// UPDATE SIMULATED RIDER LOCATION
async function updateRiderLocation(orderId: string) {
  const coordinates = locationInputs[orderId];

  if (!coordinates?.latitude || !coordinates?.longitude) {
    setError('Please enter both latitude and longitude.');
    return;
  }

  const latitude = Number(coordinates.latitude);
  const longitude = Number(coordinates.longitude);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    setError('Please enter valid latitude and longitude values.');
    return;
  }

  setUpdatingLocation(orderId);
  setError('');
  setSuccess('');

  try {
    const data = await apiRequest(
      `/admin/orders/${orderId}/location`,
      {
        method: 'POST',
        body: JSON.stringify({ latitude, longitude }),
      }
    );

    setSuccess(data.message || 'Rider location updated successfully.');
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : 'Unable to update rider location.'
    );
  } finally {
    setUpdatingLocation(null);
  }
}
  async function refreshDashboard() {
    await Promise.all([loadProducts(), loadCategories(), loadOrders(true)]);
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_URL}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Login failed.');
      }

      localStorage.setItem('blaze_admin_token', data.token);
      setToken(data.token);
      setPassword('');
      await Promise.all([
        loadProducts(data.token),
        loadCategoriesWithToken(data.token),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function loadCategoriesWithToken(currentToken: string) {
    const response = await fetch(`${API_URL}/admin/categories`, {
      headers: { Authorization: `Bearer ${currentToken}` },
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Unable to load categories.');
    }

    setCategories(data.categories || []);
  }

  useEffect(() => {
    if (token) {
      refreshDashboard();
    }
  }, [token]);
  useEffect(() => {
  if (!token || activePage !== 'delivery') {
    return;
  }

  void loadOrders();
  void loadRiders();
  const refreshTimer = window.setInterval(() => {
    void loadOrders(true);
    void loadRiders(true);
  }, 5000);
  return () => window.clearInterval(refreshTimer);
}, [token, activePage]);
  useEffect(() => {
  if (!token || activePage !== 'kitchen') {
    return;
  }

  // Load orders immediately when Kitchen Display opens
  void loadOrders();

  // Refresh kitchen orders every 10 seconds
  const interval = window.setInterval(() => {
    void loadOrders();
  }, 10000);

  return () => {
    window.clearInterval(interval);
  };
}, [token, activePage]);

  async function uploadImage(
    file: File,
    destination: 'product' | 'category'
  ) {
    const formData = new FormData();
    formData.append('image', file);

    setUploading(true);
    setError('');
    setSuccess('');

    try {
      const data = await apiRequest('/admin/upload', {
        method: 'POST',
        body: formData,
      });

      const fullImageUrl = `${SERVER_URL}${data.imageUrl}`;

      if (destination === 'product') {
        setNewProduct((current) => ({
          ...current,
          imageUrl: fullImageUrl,
        }));
      }

      setSuccess('Image uploaded successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');

    try {
      await apiRequest('/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          ...newProduct,
          price: Number(newProduct.price),
          discountedPrice:
            newProduct.discountedPrice === ''
              ? null
              : Number(newProduct.discountedPrice),
          preparationTime: Number(newProduct.preparationTime),
          stockQuantity: Number(newProduct.stockQuantity),
        }),
      });

      setNewProduct(emptyProduct);
      setShowProductForm(false);
      setSuccess('New food item added successfully.');
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create product.');
    } finally {
      setSaving(false);
    }
  }

  function updateLocalProduct(
    id: string,
    field: keyof Product,
    value: string | number | boolean | null
  ) {
    setProducts((current) =>
      current.map((product) =>
        product.id === id ? { ...product, [field]: value } : product
      )
    );
  }

  async function saveProduct(product: Product) {
    setError('');
    setSuccess('');

    try {
      await apiRequest(`/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: product.name,
          description: product.description,
          categoryId: product.categoryId,
          price: Number(product.price),
          discountedPrice:
            product.discountedPrice === null ||
            product.discountedPrice === ''
              ? null
              : Number(product.discountedPrice),
          imageUrl: product.imageUrl,
          isVeg: product.isVeg,
          isBestseller: product.isBestseller,
          isAvailable: product.isAvailable,
          preparationTime: product.preparationTime,
          trackInventory: product.trackInventory,
          stockQuantity: product.stockQuantity,
        }),
      });

      setSuccess(`${product.name} updated successfully.`);
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function deleteProduct(product: Product) {
    if (!window.confirm(`Delete "${product.name}" permanently?`)) return;

    try {
      await apiRequest(`/admin/products/${product.id}`, {
        method: 'DELETE',
      });

      setSuccess(`${product.name} deleted.`);
      await loadProducts();
      await loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  async function createCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      await apiRequest('/admin/categories', {
        method: 'POST',
        body: JSON.stringify(newCategory),
      });

      setNewCategory({ name: '', description: '', displayOrder: 0 });
      setSuccess('Category created successfully.');
      await loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Category creation failed.');
    }
  }

  async function editCategory(category: Category) {
    const name = window.prompt('Enter category name:', category.name);
    if (name === null || !name.trim()) return;

    try {
      await apiRequest(`/admin/categories/${category.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      });

      setSuccess('Category updated successfully.');
      await loadCategories();
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Category update failed.');
    }
  }

  async function toggleCategory(category: Category) {
    try {
      await apiRequest(`/admin/categories/${category.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !category.isActive }),
      });

      setSuccess('Category status updated.');
      await loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Category update failed.');
    }
  }

  async function deleteCategory(category: Category) {
    if (!window.confirm(`Delete category "${category.name}"?`)) return;

    try {
      await apiRequest(`/admin/categories/${category.id}`, {
        method: 'DELETE',
      });

      setSuccess('Category deleted successfully.');
      await loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Category deletion failed.');
    }
  }

  function openProductForEditing(product: Product) {
  setSearch(product.name);
  setShowProductForm(false);
  setActivePage('menu');
}

  const filteredProducts = products.filter((product) =>
    product.name.toLowerCase().includes(search.toLowerCase())
  );
  // Kitchen Display: organize orders by preparation stage
const kitchenNewOrders = orders.filter(
  (order) => order.status === 'PLACED' || order.status === 'CONFIRMED'
);

const kitchenPreparingOrders = orders.filter(
  (order) => order.status === 'PREPARING'
);

const kitchenReadyOrders = orders.filter(
  (order) => order.status === 'READY'
);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todaysOrders = orders.filter(
    (order) => new Date(order.createdAt) >= todayStart
  ).length;
  const openOrders = orders.filter(
    (order) => !['DELIVERED', 'CANCELLED', 'REJECTED'].includes(order.status)
  ).length;
  const availableProducts = products.filter((product) => product.isAvailable).length;
  const menuAvailability = products.length
    ? Math.round((availableProducts / products.length) * 100)
    : 0;
  const currentWeekStart = new Date();
  currentWeekStart.setHours(0, 0, 0, 0);
  currentWeekStart.setDate(currentWeekStart.getDate() - ((currentWeekStart.getDay() + 6) % 7));
  const selectedWeekStart = new Date(currentWeekStart);
  selectedWeekStart.setDate(selectedWeekStart.getDate() - selectedWeekOffset * 7);
  const weekOptions = Array.from({ length: 6 }, (_, offset) => {
    const start = new Date(currentWeekStart);
    start.setDate(start.getDate() - offset * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const range = `${start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
    return { offset, range };
  });
  const orderActivity = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(selectedWeekStart);
    date.setDate(date.getDate() + index);
    return {
      date,
      label: date.toLocaleDateString('en-IN', { weekday: 'short' }),
      count: orders.filter((order) => {
        const createdAt = new Date(order.createdAt);
        return createdAt >= date && createdAt < new Date(date.getTime() + 86_400_000);
      }).length,
    };
  });
  const orderActivityMax = Math.max(1, ...orderActivity.map((day) => day.count));
  const orderChartPoints = orderActivity.map((day, index) => ({
    ...day,
    x: 24 + (index * 592) / 6,
    y: 178 - (day.count / orderActivityMax) * 118,
  }));
  const orderChartLine = orderChartPoints
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ');
  const orderChartArea = `${orderChartLine} L 616 182 L 24 182 Z`;

  if (!token) {
    return (
      <div className="admin-login-page">
        <form className="admin-login-card" onSubmit={login}>
          <div className="admin-logo"><Flame size={32} /></div>
          <span className="admin-eyebrow">BLAZE CAFE MANAGEMENT</span>
          <h1>Admin Login</h1>
          <p>Sign in to manage your restaurant.</p>

          <label>Email address</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && <div className="admin-error">{error}</div>}

          <button className="admin-primary-button" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>

          <a href="/" className="back-to-store">← Back to customer website</a>
        </form>
      </div>
    );
  }

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <Flame size={29} />
          <div><strong>BLAZE</strong><small>ADMIN PANEL</small></div>
        </div>

        <div className="admin-nav">
  <span className="admin-nav-label">WORKSPACE</span>
  <button
    className={`admin-nav-item ${activePage === 'dashboard' ? 'active' : ''}`}
    onClick={() => setActivePage('dashboard')}
  >
    <LayoutDashboard size={18} /> Dashboard
  </button>

  <button
    className={`admin-nav-item ${activePage === 'menu' ? 'active' : ''}`}
    onClick={() => setActivePage('menu')}
  >
    <Utensils size={18} /> Menu Management
  </button>

  <button
    className={`admin-nav-item ${activePage === 'categories' ? 'active' : ''}`}
    onClick={() => setActivePage('categories')}
  >
    <Layers size={18} /> Categories
  </button>

  <span className="admin-nav-label admin-nav-label-operations">OPERATIONS</span>
  <button
  className={`admin-nav-item ${activePage === 'kitchen' ? 'active' : ''}`}
  onClick={() => {
    setActivePage('kitchen');
    void loadOrders();
  }}
>
  <ChefHat size={18} /> Kitchen Display
</button>
  <button
  className={`admin-nav-item ${activePage === 'orders' ? 'active' : ''}`}
  onClick={() => {
    setActivePage('orders');
    void loadOrders();
  }}
>
  <ShoppingBag size={18} /> Orders
  {orders.length > 0 && (
    <span className="admin-order-count">{orders.length}</span>
  )}
</button>
<button
  className={`admin-nav-item ${activePage === 'delivery' ? 'active' : ''}`}
  onClick={() => setActivePage('delivery')}
>
  <Truck size={18} /> Delivery Management
</button>
</div>

        <button className="admin-logout" onClick={logout}>
          <LogOut size={18} /> Sign Out
        </button>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar" key={activePage}>
          <div>
            <span className="admin-eyebrow">RESTAURANT CONTROL</span>
            <h1>
  {activePage === 'dashboard'
  ? 'Dashboard'
  : activePage === 'menu'
  ? 'Menu Management'
  : activePage === 'categories'
  ? 'Categories'
  : activePage === 'kitchen'
  ? 'Kitchen Display'
  : activePage === 'delivery'
  ? 'Delivery Management'
  : 'Order Management'}
</h1>
          </div>
          <button
  className="admin-refresh"
  onClick={() => {
    if (activePage === 'orders') {
      void loadOrders();
    } else {
      void refreshDashboard();
    }
  }}
>
            <RefreshCw size={16} /> Refresh
          </button>
        </header>

        {error && <div className="admin-error">{error}</div>}
        {success && <div className="admin-success">{success}</div>}

        {activePage === 'dashboard' && (
        <div className="admin-dashboard">
          <section className="admin-welcome-panel">
            <div className="admin-welcome-copy">
              <span className="admin-welcome-kicker"><span className="admin-live-dot" /> BLAZE CAFE · OPERATIONS</span>
              <h2>Today at Blaze</h2>
              <p>{openOrders} {openOrders === 1 ? 'order' : 'orders'} in progress · {availableProducts} of {products.length} menu items available</p>
            </div>
            <CafeCup />
          </section>
          <section className="admin-stats">
            <div className="admin-stat-card admin-stat-products">
              <span>Menu items</span>
              <strong>{products.length}</strong>
              <small>Across all categories</small>
            </div>
            <div className="admin-stat-card admin-stat-available">
              <span>Available now</span>
              <strong>{availableProducts}</strong>
              <small>Ready to order</small>
            </div>
            <div className="admin-stat-card admin-stat-today">
              <span>Orders today</span>
              <strong>{todaysOrders}</strong>
              <small>Placed since midnight</small>
            </div>
            <div className="admin-stat-card admin-stat-open">
              <span>In progress</span>
              <strong>{openOrders}</strong>
              <small>Not yet completed</small>
            </div>
          </section>
          <section className="admin-analytics-grid">
            <article className="admin-orders-chart-card">
              <div className="admin-analytics-heading">
                <div>
                  <span className="admin-eyebrow">ORDER ACTIVITY</span>
                  <h2>{selectedWeekOffset === 0 ? 'Orders this week' : `Orders · ${weekOptions[selectedWeekOffset].range}`}</h2>
                </div>
                <div className="admin-chart-controls">
                  <label className="admin-week-picker">
                    <span className="sr-only">Choose a week to view</span>
                    <select
                      value={selectedWeekOffset}
                      onChange={(event) => setSelectedWeekOffset(Number(event.target.value))}
                      aria-label="Choose a week to view"
                    >
                      {weekOptions.map((week) => (
                        <option key={week.offset} value={week.offset}>
                          {week.offset === 0 ? `This week · ${week.range}` : week.offset === 1 ? `Last week · ${week.range}` : `${week.offset} weeks ago · ${week.range}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="admin-chart-total">{orderActivity.reduce((total, day) => total + day.count, 0)} total</span>
                </div>
              </div>
              <svg className="admin-order-chart" viewBox="0 0 640 226" role="img" aria-label={`Daily order counts for ${weekOptions[selectedWeekOffset].range}`}>
                <defs>
                  <linearGradient id="admin-order-area" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7047ff" stopOpacity=".32" />
                    <stop offset="100%" stopColor="#3155ff" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[58, 99, 140, 182].map((y) => <line key={y} x1="24" x2="616" y1={y} y2={y} />)}
                <path className="admin-order-area" d={orderChartArea} />
                <path className="admin-order-line" d={orderChartLine} />
                {orderChartPoints.map((point) => (
                  <g key={point.label + point.date.toISOString()}>
                    <circle className="admin-order-point" cx={point.x} cy={point.y} r="4" />
                    <text className="admin-order-value" x={point.x} y={point.y - 12} textAnchor="middle">{point.count}</text>
                    <text className="admin-order-day" x={point.x} y="216" textAnchor="middle">{point.label}</text>
                  </g>
                ))}
              </svg>
            </article>
            <article className="admin-availability-card">
              <div className="admin-analytics-heading">
                <div>
                  <span className="admin-eyebrow">MENU HEALTH</span>
                  <h2>Availability</h2>
                </div>
                <Utensils size={18} />
              </div>
              <div className="admin-availability-gauge">
                <svg viewBox="0 0 220 142" role="img" aria-label={`${menuAvailability}% of menu items are available`}>
                  <path className="admin-gauge-track" d="M 18 120 A 92 92 0 0 1 202 120" />
                  <path className="admin-gauge-value" d="M 18 120 A 92 92 0 0 1 202 120" pathLength="100" strokeDasharray={`${menuAvailability} 100`} />
                </svg>
                <strong>{menuAvailability}<span>%</span></strong>
              </div>
              <p><strong>{availableProducts} of {products.length}</strong> menu items available</p>
              <button className="admin-availability-link" onClick={() => setActivePage('menu')}>Review menu <span>→</span></button>
            </article>
          </section>
          <section className="admin-quick-actions">
            <div className="admin-quick-heading">
              <span className="admin-eyebrow">JUMP BACK IN</span>
              <h2>Daily operations</h2>
            </div>
            <div className="admin-quick-grid">
              <button onClick={() => setActivePage('menu')}>
                <span className="admin-quick-icon"><Utensils size={19} /></span>
                <span><strong>Update your menu</strong><small>Manage dishes and availability</small></span>
                <span className="admin-quick-arrow">↗</span>
              </button>
              <button onClick={() => { setActivePage('kitchen'); void loadOrders(); }}>
                <span className="admin-quick-icon"><ChefHat size={19} /></span>
                <span><strong>Kitchen display</strong><small>Review orders in preparation</small></span>
                <span className="admin-quick-arrow">↗</span>
              </button>
              <button onClick={() => { setActivePage('orders'); void loadOrders(); }}>
                <span className="admin-quick-icon"><ShoppingBag size={19} /></span>
                <span><strong>Manage orders</strong><small>Check customer order status</small></span>
                <span className="admin-quick-arrow">↗</span>
              </button>
            </div>
          </section>
        </div>
        )}

        {activePage === 'menu' && (
        <section className="admin-products-section">
          <div className="admin-products-heading">
            <div>
              <h2>Menu Management</h2>
              <p>Add, edit, search and remove food items.</p>
            </div>
            <div className="admin-action-group">
              <div className="admin-search">
                <Search size={17} />
                <input
                  placeholder="Search products..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button
                className="admin-add-button"
                onClick={() => setShowProductForm(!showProductForm)}
              >
                <Plus size={17} /> Add Product
              </button>
            </div>
          </div>

          {showProductForm && (
            <form className="admin-form-card" onSubmit={createProduct}>
              <h3>Add New Food Item</h3>

              <div className="admin-product-fields">
                <label>
                  Product name *
                  <input
                    value={newProduct.name}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, name: e.target.value })
                    }
                    required
                  />
                </label>

                <label>
                  Category *
                  <select
                    value={newProduct.categoryId}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, categoryId: e.target.value })
                    }
                    required
                  >
                    <option value="">Select category</option>
                    {categories.filter((c) => c.isActive).map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Price (₹) *
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newProduct.price}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, price: e.target.value })
                    }
                    required
                  />
                </label>

                <label>
                  Discounted price (₹)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newProduct.discountedPrice}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        discountedPrice: e.target.value,
                      })
                    }
                    placeholder="Optional"
                  />
                </label>

                <label>
                  Preparation time (minutes)
                  <input
                    type="number"
                    min="1"
                    value={newProduct.preparationTime}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        preparationTime: Number(e.target.value),
                      })
                    }
                  />
                </label>

                <label>
                  Stock quantity
                  <input
                    type="number"
                    min="0"
                    value={newProduct.stockQuantity}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        stockQuantity: Number(e.target.value),
                      })
                    }
                  />
                </label>

                <label className="full-width">
                  Description *
                  <textarea
                    value={newProduct.description}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        description: e.target.value,
                      })
                    }
                    required
                  />
                </label>

                <label className="full-width">
                  Food image
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void uploadImage(file, 'product');
                      e.currentTarget.value = '';
                    }}
                  />
                  {uploading && <small>Uploading image...</small>}
                  {newProduct.imageUrl && (
                    <img
                      className="admin-image-preview"
                      src={newProduct.imageUrl}
                      alt="Product preview"
                    />
                  )}
                </label>
              </div>

              <div className="admin-product-options">
                <label>
                  <input
                    type="checkbox"
                    checked={newProduct.isVeg}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, isVeg: e.target.checked })
                    }
                  /> Vegetarian
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={newProduct.isBestseller}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        isBestseller: e.target.checked,
                      })
                    }
                  /> Bestseller
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={newProduct.isAvailable}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        isAvailable: e.target.checked,
                      })
                    }
                  /> Available
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={newProduct.trackInventory}
                    onChange={(e) =>
                      setNewProduct({
                        ...newProduct,
                        trackInventory: e.target.checked,
                      })
                    }
                  /> Track inventory
                </label>
              </div>

              <div className="admin-form-actions">
                <button type="button" onClick={() => setShowProductForm(false)}>
                  Cancel
                </button>
                <button className="admin-save-button" disabled={saving || uploading}>
                  <Save size={16} /> {saving ? 'Saving...' : 'Create Product'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="admin-message">Loading products...</p>
          ) : (
            <div className="admin-product-list">
              {filteredProducts.map((product) => (
                <article className="admin-product-card" key={product.id}>
                  <div className="admin-product-heading">
                    <div>
                      <h3>{product.name}</h3>
                      <span>{product.category?.name || 'Uncategorised'}</span>
                    </div>
                    <span className={`admin-status ${product.isAvailable ? 'available' : 'unavailable'}`}>
                      {product.isAvailable ? 'Available' : 'Out of Stock'}
                    </span>
                  </div>

                  <div className="admin-product-fields">
                    <label>
                      Product name
                      <input
                        value={product.name}
                        onChange={(e) =>
                          updateLocalProduct(product.id, 'name', e.target.value)
                        }
                      />
                    </label>

                    <label>
                      Category
                      <select
                        value={product.categoryId}
                        onChange={(e) =>
                          updateLocalProduct(product.id, 'categoryId', e.target.value)
                        }
                      >
                        {categories.filter((c) => c.isActive).map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Price (₹)
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={product.price}
                        onChange={(e) =>
                          updateLocalProduct(product.id, 'price', e.target.value)
                        }
                      />
                    </label>

                    <label>
                      Discounted price (₹)
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={product.discountedPrice ?? ''}
                        onChange={(e) =>
                          updateLocalProduct(
                            product.id,
                            'discountedPrice',
                            e.target.value === '' ? null : e.target.value
                          )
                        }
                        placeholder="No discount"
                      />
                    </label>

                    <label>
                      Preparation time (minutes)
                      <input
                        type="number"
                        min="1"
                        value={product.preparationTime}
                        onChange={(e) =>
                          updateLocalProduct(
                            product.id,
                            'preparationTime',
                            Number(e.target.value)
                          )
                        }
                      />
                    </label>

                    <label>
                      Stock quantity
                      <input
                        type="number"
                        min="0"
                        value={product.stockQuantity}
                        onChange={(e) =>
                          updateLocalProduct(
                            product.id,
                            'stockQuantity',
                            Number(e.target.value)
                          )
                        }
                      />
                    </label>

                    <label className="full-width">
                      Description
                      <textarea
                        value={product.description || ''}
                        onChange={(e) =>
                          updateLocalProduct(product.id, 'description', e.target.value)
                        }
                      />
                    </label>

                    <label className="full-width">
                      Image URL
                      <input
                        value={product.imageUrl || ''}
                        onChange={(e) =>
                          updateLocalProduct(product.id, 'imageUrl', e.target.value)
                        }
                        placeholder="Image URL"
                      />
                    </label>
                  </div>

                  <div className="admin-product-options">
                    <label>
                      <input
                        type="checkbox"
                        checked={product.isVeg}
                        onChange={(e) =>
                          updateLocalProduct(product.id, 'isVeg', e.target.checked)
                        }
                      /> Vegetarian
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={product.isBestseller}
                        onChange={(e) =>
                          updateLocalProduct(product.id, 'isBestseller', e.target.checked)
                        }
                      /> Bestseller
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={product.trackInventory}
                        onChange={(e) =>
                          updateLocalProduct(
                            product.id,
                            'trackInventory',
                            e.target.checked
                          )
                        }
                      /> Track inventory
                    </label>

                    <button
                      className="admin-availability-button"
                      onClick={() =>
                        updateLocalProduct(
                          product.id,
                          'isAvailable',
                          !product.isAvailable
                        )
                      }
                    >
                      {product.isAvailable ? (
                        <><EyeOff size={15} /> Mark unavailable</>
                      ) : (
                        <><Eye size={15} /> Mark available</>
                      )}
                    </button>
                  </div>

                  <div className="admin-form-actions">
                    <button
                      className="admin-delete-button"
                      onClick={() => deleteProduct(product)}
                    >
                      <Trash2 size={15} /> Delete
                    </button>
                    <button
                      className="admin-save-button"
                      onClick={() => saveProduct(product)}
                    >
                      <Save size={16} /> Save Changes
                    </button>
                  </div>
                </article>
              ))}

              {filteredProducts.length === 0 && (
                <p className="admin-message">No products found.</p>
              )}
            </div>
          )}
        </section>
)}
        {activePage === 'categories' && (
        <section className="admin-products-section admin-category-section">
          <div className="admin-products-heading">
            <div>
              <h2>Category Management</h2>
              <p>Create, rename, activate and remove menu categories.</p>
            </div>
          </div>

          <form className="admin-category-form" onSubmit={createCategory}>
            <input
              placeholder="New category name"
              value={newCategory.name}
              onChange={(e) =>
                setNewCategory({ ...newCategory, name: e.target.value })
              }
              required
            />
            <input
              placeholder="Description (optional)"
              value={newCategory.description}
              onChange={(e) =>
                setNewCategory({ ...newCategory, description: e.target.value })
              }
            />
            <input
              type="number"
              min="0"
              placeholder="Display order"
              value={newCategory.displayOrder}
              onChange={(e) =>
                setNewCategory({
                  ...newCategory,
                  displayOrder: Number(e.target.value),
                })
              }
            />
            <button className="admin-add-button">
              <Plus size={16} /> Add Category
            </button>
          </form>


<div className="admin-category-list">
  {categories.map((category) => {
    const categoryProducts = products.filter(
      (product) => product.categoryId === category.id
    );

    return (
      <div className="admin-category-row" key={category.id}>
        <div className="admin-category-details">
          <strong>{category.name}</strong>

          <small>
            {categoryProducts.length} products ·{' '}
            {category.isActive ? 'Active' : 'Inactive'}
          </small>

          <div className="admin-category-products">
            {categoryProducts.length > 0 ? (
              categoryProducts.map((product) => (
                <div
                  className="admin-category-product"
                  key={product.id}
                >
                  <div>
                    <strong>{product.name}</strong>
                    <small>
                      ₹{Number(product.price).toFixed(0)} ·{' '}
                      {product.isAvailable ? 'Available' : 'Unavailable'}
                    </small>
                  </div>

                  <button
                    type="button"
                    className="admin-save-button"
                    onClick={() => openProductForEditing(product)}
                  >
                    Edit Product
                  </button>
                </div>
              ))
            ) : (
              <small>No products in this category.</small>
            )}
          </div>
        </div>

        <div className="admin-category-actions">
          <button onClick={() => editCategory(category)}>
            Rename
          </button>

          <button onClick={() => toggleCategory(category)}>
            {category.isActive ? 'Deactivate' : 'Activate'}
          </button>

          <button
            className="admin-delete-button"
            onClick={() => deleteCategory(category)}
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>
      </div>
    );
  })}

  {categories.length === 0 && (
    <p className="admin-message">No categories found.</p>
  )}
</div>

        </section>
        )}

{activePage === 'orders' && (
  <section className="admin-products-section admin-orders-section">
    <div className="admin-products-heading">
      <div>
        <h2>Customer Orders</h2>
        <p>View incoming orders and manage their progress.</p>
      </div>
      <div className="admin-order-total">
        {orders.length} Total Orders
      </div>
    </div>

    <div className="admin-order-filters">
      <div className="admin-search">
        <Search size={17} />
        <input
          placeholder="Search order number or customer..."
          value={orderSearch}
          onChange={(e) => setOrderSearch(e.target.value)}
        />
      </div>

      <select
        value={orderStatusFilter}
        onChange={(e) => setOrderStatusFilter(e.target.value)}
      >
        <option value="ALL">All Orders</option>
        {orderStatuses.map((status) => (
          <option key={status} value={status}>
            {formatOrderStatus(status)}
          </option>
        ))}
      </select>
    </div>

    <div className="admin-order-summary">
      <div>
        <span>Total</span>
        <strong>{orders.length}</strong>
      </div>
      <div>
        <span>New / Placed</span>
        <strong>{orders.filter(o => o.status === 'PLACED').length}</strong>
      </div>
      <div>
        <span>Preparing</span>
        <strong>{orders.filter(o => o.status === 'PREPARING').length}</strong>
      </div>
      <div>
        <span>Completed</span>
        <strong>{orders.filter(o => o.status === 'DELIVERED').length}</strong>
      </div>
    </div>

    {ordersLoading ? (
      <p className="admin-message">Loading customer orders...</p>
    ) : (
      <div className="admin-order-list">
        {orders
          .filter((order) => {
            const matchesStatus =
              orderStatusFilter === 'ALL' ||
              order.status === orderStatusFilter;

            const searchText =
              `${order.orderNumber} ${order.customer.fullName} ${order.customer.phone || ''}`
                .toLowerCase();

            return matchesStatus &&
              searchText.includes(orderSearch.toLowerCase());
          })
          .map((order) => (
            <article className="admin-order-card" key={order.id}>
              <div className="admin-order-card-top">
                <div>
                  <span className="admin-order-number">
                    #{order.orderNumber}
                  </span>
                  <small>{formatOrderDate(order.createdAt)}</small>
                </div>

                <span className={`admin-order-status status-${order.status.toLowerCase()}`}>
                  {formatOrderStatus(order.status)}
                </span>
              </div>

              <div className="admin-order-main">
                <div>
                  <strong>{order.customer.fullName}</strong>
                  <small>{order.customer.phone || order.customer.email}</small>
                </div>

                <div className="admin-order-price">
                  <strong>₹{Number(order.totalAmount).toFixed(2)}</strong>
                  <small>{order.orderType}</small>
                </div>
              </div>

              <div className="admin-order-items-preview">
                {order.items.map((item) => (
                  <span key={item.id}>
                    {item.productName} × {item.quantity}
                  </span>
                ))}
              </div>

              <div className="admin-order-payment">
                <span>
                  Payment: {formatOrderStatus(order.paymentMethod)}
                </span>
                <strong>{formatOrderStatus(order.paymentStatus)}</strong>
              </div>

              <div className="admin-order-actions">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedOrder(
                      expandedOrder === order.id ? null : order.id
                    )
                  }
                >
                  {expandedOrder === order.id ? 'Hide Details' : 'View Details'}
                </button>

                <select
                  value={order.status}
                  disabled={updatingOrder === order.id}
                  onChange={(e) =>
                    void updateOrderStatus(order.id, e.target.value)
                  }
                >
                  <option value={order.status}>
                    Current: {formatOrderStatus(order.status)}
                  </option>
                  {orderStatuses
                    .filter((status) => status !== order.status)
                    .map((status) => (
                      <option key={status} value={status}>
                        {formatOrderStatus(status)}
                      </option>
                    ))}
                </select>
              </div>

              {expandedOrder === order.id && (
                <div className="admin-order-details">
                  <h3>Order Details</h3>

                  <p><strong>Email:</strong> {order.customer.email}</p>
                  <p><strong>Phone:</strong> {order.customer.phone || 'Not provided'}</p>
                  <p><strong>Order type:</strong> {order.orderType}</p>

                  <h4>Items</h4>
                  {order.items.map((item) => (
                    <div className="admin-order-detail-item" key={item.id}>
                      <span>{item.productName} × {item.quantity}</span>
                      <strong>₹{Number(item.itemTotal).toFixed(2)}</strong>
                    </div>
                  ))}

                  <div className="admin-order-bill">
                    <p>Subtotal: ₹{Number(order.subtotal).toFixed(2)}</p>
                    <p>Delivery fee: ₹{Number(order.deliveryFee).toFixed(2)}</p>
                    <p>Tax: ₹{Number(order.taxAmount).toFixed(2)}</p>
                    <strong>Total: ₹{Number(order.totalAmount).toFixed(2)}</strong>
                  </div>

                  {order.orderType === 'DELIVERY' && (
                    <>
                      <h4>Delivery Address</h4>
                      {order.address ? (
                        <p>
                          {order.address.label}: {order.address.addressLine},
                          {order.address.landmark
                            ? ` ${order.address.landmark},`
                            : ''}
                          {' '}{order.address.city}, {order.address.state}
                          {' '}{order.address.postalCode}
                        </p>
                      ) : order.addressSnapshot ? (
                        <p>
                          {String(order.addressSnapshot.addressLine || '')},
                          {' '}{String(order.addressSnapshot.city || '')},
                          {' '}{String(order.addressSnapshot.state || '')}
                          {' '}{String(order.addressSnapshot.postalCode || '')}
                        </p>
                      ) : (
                        <p>Address unavailable</p>
                      )}
                    </>
                  )}

                  {order.specialInstructions && (
                    <>
                      <h4>Special Instructions</h4>
                      <p>{order.specialInstructions}</p>
                    </>
                  )}

                  <h4>Status History</h4>
                  {order.statusHistory.map((history) => (
                    <div className="admin-order-history" key={history.id}>
                      <strong>{formatOrderStatus(history.status)}</strong>
                      <small>{formatOrderDate(history.createdAt)}</small>
                      {history.note && <p>{history.note}</p>}
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}

        {orders.length === 0 && (
          <p className="admin-message">No customer orders yet.</p>
        )}

        {orders.length > 0 &&
          orders.filter((order) => {
            const matchesStatus =
              orderStatusFilter === 'ALL' ||
              order.status === orderStatusFilter;
            const searchText =
              `${order.orderNumber} ${order.customer.fullName} ${order.customer.phone || ''}`
                .toLowerCase();
            return matchesStatus &&
              searchText.includes(orderSearch.toLowerCase());
          }).length === 0 && (
            <p className="admin-message">No matching orders found.</p>
          )}
      </div>
    )}
  </section>
)}

{activePage === 'delivery' && (
  <section className="admin-products-section delivery-section">

    {/* PAGE HEADER */}
    <div className="admin-products-heading">
      <div>
        <h2><Truck size={24} /> Delivery Management</h2>
        <p>Manage your riders and delivery assignments.</p>
      </div>

      <button
        type="button"
        className="admin-refresh"
        onClick={() => {
          void loadOrders();
          void loadRiders();
        }}
      >
        <RefreshCw size={16} /> Refresh
      </button>
    </div>

    {orders.filter(order => order.statusHistory.find(entry => entry.note === 'RIDER_ALERT:open' || entry.note === 'RIDER_ALERT:resolved')?.note === 'RIDER_ALERT:open').map(order => (
      <div className="rider-admin-alert" key={`rider-alert-${order.id}`}>
        <AlertTriangle size={18} />
        <span>No available online rider for order <strong>#{order.orderNumber}</strong>. The system will retry when an eligible rider becomes available.</span>
        <button type="button" onClick={() => void clearRiderAlert(order.id)}>Clear alert</button>
      </div>
    ))}

    {/* DELIVERY STATISTICS */}
    <div className="delivery-stats">
      <div className="delivery-stat-card">
        <span>Total Riders</span>
        <strong>{riders.length}</strong>
        <small>Registered riders</small>
      </div>

      <div className="delivery-stat-card">
        <span>Online Riders</span>
        <strong>
          {riders.filter(
            rider => rider.isOnline && rider.isActive
          ).length}
        </strong>
        <small>Available riders</small>
      </div>

      <div className="delivery-stat-card">
        <span>Ready Orders</span>
        <strong>
          {orders.filter(order =>
  order.orderType === 'DELIVERY' &&
  order.deliveryAssignment &&
  [
    'ASSIGNED',
    'ACCEPTED',
    'AT_RESTAURANT',
    'PICKED_UP',
    'OUT_FOR_DELIVERY',
  ].includes(order.deliveryAssignment.status)
).length}
        </strong>
        <small>Waiting for assignment</small>
      </div>

      <div className="delivery-stat-card">
        <span>Active Deliveries</span>
        <strong>
          {orders.filter(order =>
            ['RIDER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(
              order.status
            )
          ).length}
        </strong>
        <small>Orders in progress</small>
      </div>
    </div>

    {/* REGISTER NEW RIDER */}
    <div className="delivery-panel">
      <div className="delivery-panel-heading">
        <div>
          <h3><Plus size={19} /> Register New Rider</h3>
          <p>Add a new delivery partner to your team.</p>
        </div>
      </div>

      <form className="delivery-form" onSubmit={createRider}>
        <label>
          Rider Name *
          <input
            type="text"
            value={newRider.fullName}
            onChange={e =>
              setNewRider({
                ...newRider,
                fullName: e.target.value,
              })
            }
            placeholder="Enter rider name"
            required
          />
        </label>

        <label>
          Email Address *
          <input
            type="email"
            value={newRider.email}
            onChange={e =>
              setNewRider({
                ...newRider,
                email: e.target.value,
              })
            }
            placeholder="rider@example.com"
            required
          />
        </label>

        <label>
          Phone Number
          <input
            type="tel"
            value={newRider.phone}
            onChange={e =>
              setNewRider({
                ...newRider,
                phone: e.target.value,
              })
            }
            placeholder="Enter phone number"
          />
        </label>

        <label>
          Vehicle Type
          <input
            type="text"
            value={newRider.vehicleType}
            onChange={e =>
              setNewRider({
                ...newRider,
                vehicleType: e.target.value,
              })
            }
            placeholder="Bike / Scooter"
          />
        </label>

        <label>
          Vehicle Number
          <input
            type="text"
            value={newRider.vehicleNumber}
            onChange={e =>
              setNewRider({
                ...newRider,
                vehicleNumber: e.target.value,
              })
            }
            placeholder="KA 20 AB 1234"
          />
        </label>

        <label>
          Temporary Password *
          <input type="password" minLength={8} value={newRider.password} onChange={e => setNewRider({ ...newRider, password: e.target.value })} required autoComplete="new-password" />
        </label>

        <button
          type="submit"
          className="delivery-submit-button"
          disabled={riderSaving}
        >
          <Plus size={17} />
          {riderSaving ? 'Registering...' : 'Register Rider'}
        </button>
      </form>
    </div>

    {/* REGISTERED RIDERS */}
    <div className="delivery-panel">
      <div className="delivery-panel-heading">
        <div>
          <h3><Truck size={19} /> Registered Riders</h3>
          <p>View your delivery team and their availability.</p>
        </div>
        <span>{riders.length} Riders</span>
      </div>

      {ridersLoading ? (
        <div className="delivery-empty">
          Loading riders...
        </div>
      ) : (
        <div className="delivery-rider-grid">
          {riders.map(rider => (
            <article
              className="delivery-rider-card"
              key={rider.id}
            >
              <div className="delivery-rider-top">
                <div className="delivery-rider-avatar">
                  <Truck size={23} />
                </div>

                <div className="delivery-rider-info">
                  <h4>{rider.user.fullName}</h4>
                  <span>{rider.user.email}</span>
                </div>

                <span
                  className={`delivery-rider-status ${
                    rider.isActive && rider.isOnline
                      ? 'online'
                      : 'offline'
                  }`}
                >
                  {rider.isActive
                    ? rider.isOnline
                      ? 'Online'
                      : 'Offline'
                    : 'Inactive'}
                </span>
              </div>

              <div className="delivery-rider-details">
                <p>
                  <strong>Phone:</strong>{' '}
                  {rider.user.phone || 'Not provided'}
                </p>

                <p>
                  <strong>Vehicle:</strong>{' '}
                  {rider.vehicleType || 'Not specified'}
                </p>

                <p>
                  <strong>Vehicle Number:</strong>{' '}
                  {rider.vehicleNumber || 'Not specified'}
                </p>
              </div>

              <button type="button" className="rider-password-reset" onClick={() => void resetRiderPassword(rider.id)}>
                <KeyRound size={15} /> Set or reset rider password
              </button>
            </article>
          ))}

          {riders.length === 0 && (
            <div className="delivery-empty">
              <Truck size={30} />
              <p>No riders registered yet.</p>
              <small>Register your first rider above.</small>
            </div>
          )}
        </div>
      )}
    </div>

    {/* READY FOR DELIVERY */}
    <div className="delivery-panel">
      <div className="delivery-panel-heading">
        <div>
          <h3><ShoppingBag size={19} /> Ready for Delivery</h3>
          <p>Assign available riders to prepared delivery orders.</p>
        </div>
      </div>

      {ordersLoading ? (
        <div className="delivery-empty">
          Loading delivery orders...
        </div>
      ) : (
        <div className="delivery-order-list">
          {orders
            .filter(
              order =>
                order.status === 'READY' &&
                order.orderType === 'DELIVERY'
            )
            .map(order => (
              <article
                className="delivery-order-card"
                key={order.id}
              >
                <div className="delivery-order-top">
                  <div className="delivery-order-info">
                    <strong>#{order.orderNumber}</strong>
                    <span>{order.customer.fullName}</span>
                    <small>{formatOrderDate(order.createdAt)}</small>
                  </div>

                  <span className="admin-order-status status-ready">
                    READY
                  </span>
                </div>

                <div className="delivery-rider-details">
                  <p>
                    <strong>Customer Phone:</strong>{' '}
                    {order.customer.phone || 'Not provided'}
                  </p>

                  <p>
                    <strong>Delivery Address:</strong>{' '}
                    {order.address
                      ? `${order.address.addressLine}, ${order.address.city}`
                      : order.addressSnapshot
                        ? `${String(order.addressSnapshot.addressLine || '')}, ${String(order.addressSnapshot.city || '')}`
                        : 'Address unavailable'}
                  </p>

                  <p>
                    <strong>Order Total:</strong>{' '}
                    ₹{Number(order.totalAmount).toFixed(2)}
                  </p>
                </div>

                {order.deliveryAssignment?.status === 'ASSIGNED' ? (
                  <div className="delivery-assignment-pending">
                    Offer sent to {order.deliveryAssignment.rider.user.fullName}. They have 60 seconds to accept; the system will try another available rider if they decline or time out.
                  </div>
                ) : <div className="delivery-assign-row">
                  <select
                    value={selectedRiders[order.id] || ''}
                    onChange={e =>
                      setSelectedRiders(current => ({
                        ...current,
                        [order.id]: e.target.value,
                      }))
                    }
                  >
                    <option value="">Select an available rider</option>

                    {riders
                      .filter(
                        rider => rider.isActive && rider.isOnline
                      )
                      .map(rider => (
                        <option
                          key={rider.id}
                          value={rider.id}
                        >
                          {rider.user.fullName} -{' '}
                          {rider.vehicleType || 'Vehicle'}
                        </option>
                      ))}
                  </select>

                  <button
                    type="button"
                    className="delivery-submit-button"
                    disabled={assigningOrder === order.id}
                    onClick={() => void assignRider(order.id)}
                  >
                    <Truck size={16} />
                    {assigningOrder === order.id
                      ? 'Assigning...'
                      : 'Assign Rider'}
                  </button>
                </div>}
              </article>
            ))}

          {orders.filter(
            order =>
              order.status === 'READY' &&
              order.orderType === 'DELIVERY'
          ).length === 0 && (
            <div className="delivery-empty">
              <ChefHat size={30} />
              <p>No delivery orders waiting for assignment.</p>
              <small>
                Orders marked READY in Kitchen Display will appear here.
              </small>
            </div>
          )}
        </div>
      )}
    </div>

{/* ACTIVE DELIVERY ORDERS */}
<div className="admin-products-heading">
  <div>
    <h2>Active Deliveries</h2>
    <p>Manage each delivery step by step.</p>
  </div>
</div>

<div className="admin-order-list">
  {orders
    .filter(
  (order) =>
    order.orderType === 'DELIVERY' &&
    order.deliveryAssignment &&
    [
      'ASSIGNED',
      'ACCEPTED',
      'AT_RESTAURANT',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
    ].includes(order.deliveryAssignment.status)
)
    .map((order) => {
    const nextAction: Record<string, {
  status: string;
  label: string;
}> = {
  ASSIGNED: {
    status: 'ACCEPTED',
    label: 'Accept Delivery',
  },
  ACCEPTED: {
    status: 'AT_RESTAURANT',
    label: 'Arrived at Restaurant',
  },
  AT_RESTAURANT: {
    status: 'PICKED_UP',
    label: 'Confirm Food Pickup',
  },
  PICKED_UP: {
    status: 'OUT_FOR_DELIVERY',
    label: 'Start Delivery',
  },
  OUT_FOR_DELIVERY: {
    status: 'DELIVERED',
    label: 'Mark Delivered',
  },
};

      const action = nextAction[order.deliveryAssignment?.status || ''];

      return (
        <article className="admin-order-card" key={order.id}>
          <div className="admin-order-card-top">
            <div>
              <strong>#{order.orderNumber}</strong>
              <small>{order.customer.fullName}</small>
            </div>

            <span className="admin-order-status">
              {formatOrderStatus(order.deliveryAssignment?.status || order.status)}
             </span>
          </div>

          <div className="delivery-location-panel">
  <h4>Simulated Rider Location</h4>

  <div className="delivery-location-fields">
    <label>
      Latitude
      <input
        type="number"
        step="any"
        min="-90"
        max="90"
        placeholder="12.9716"
        value={locationInputs[order.id]?.latitude || ''}
        onChange={(e) =>
          setLocationInputs((current) => ({
            ...current,
            [order.id]: {
              latitude: e.target.value,
              longitude: current[order.id]?.longitude || '',
            },
          }))
        }
      />
    </label>

    <label>
      Longitude
      <input
        type="number"
        step="any"
        min="-180"
        max="180"
        placeholder="77.5946"
        value={locationInputs[order.id]?.longitude || ''}
        onChange={(e) =>
          setLocationInputs((current) => ({
            ...current,
            [order.id]: {
              latitude: current[order.id]?.latitude || '',
              longitude: e.target.value,
            },
          }))
        }
      />
    </label>
  </div>

  <button
    type="button"
    className="delivery-submit-button"
    disabled={updatingLocation === order.id}
    onClick={() => void updateRiderLocation(order.id)}
  >
    {updatingLocation === order.id
      ? 'Updating Location...'
      : 'Update Rider Location'}
  </button>
</div>

          <button
            className="admin-save-button"
            onClick={() =>
              void updateDeliveryProgress(order.id, action.status)
            }
          >
            {action.label}
          </button>
        </article>
      );
    })}

 {orders.filter(
  (order) =>
    order.orderType === 'DELIVERY' &&
    order.deliveryAssignment &&
    [
      'ASSIGNED',
      'ACCEPTED',
      'AT_RESTAURANT',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
    ].includes(order.deliveryAssignment.status)
).length === 0 && (
    <p className="admin-message">
      No active deliveries.
    </p>
  )}
</div>
  </section>
)}

  {activePage === 'kitchen' && (
  <section className="admin-products-section kitchen-section">
    <div className="admin-products-heading">
      <div>
        <h2>
          <ChefHat size={24} /> Kitchen Display System
        </h2>
        <p>Manage incoming food orders and preparation progress.</p>
      </div>

      <div className="kitchen-live-indicator">
        <span className="kitchen-live-dot"></span>
        Auto-refresh: 10 seconds
      </div>
    </div>

    <div className="kitchen-summary">
      <div>
        <span>New Orders</span>
        <strong>{kitchenNewOrders.length}</strong>
      </div>
      <div>
        <span>Preparing</span>
        <strong>{kitchenPreparingOrders.length}</strong>
      </div>
      <div>
        <span>Ready</span>
        <strong>{kitchenReadyOrders.length}</strong>
      </div>
    </div>

    {ordersLoading && (
      <p className="admin-message">Refreshing kitchen orders...</p>
    )}

    <div className="kitchen-board">
      {[
        {
          title: 'New Orders',
          description: 'Waiting to be prepared',
          orders: kitchenNewOrders,
          nextStatus: 'PREPARING',
          buttonLabel: 'Start Preparing',
          className: 'kitchen-new',
        },
        {
          title: 'Preparing',
          description: 'Currently being prepared',
          orders: kitchenPreparingOrders,
          nextStatus: 'READY',
          buttonLabel: 'Mark as Ready',
          className: 'kitchen-preparing',
        },
        {
          title: 'Ready',
          description: 'Food is ready for handover',
          orders: kitchenReadyOrders,
          nextStatus: '',
          buttonLabel: '',
          className: 'kitchen-ready',
        },
      ].map((column) => (
        <div className="kitchen-column" key={column.title}>
          <div className={`kitchen-column-heading ${column.className}`}>
            <div>
              <h3>{column.title}</h3>
              <small>{column.description}</small>
            </div>
            <span>{column.orders.length}</span>
          </div>

          <div className="kitchen-column-content">
            {column.orders.length === 0 ? (
              <div className="kitchen-empty">
                <ChefHat size={28} />
                <p>No orders here</p>
              </div>
            ) : (
              column.orders.map((order) => (
                <article className="kitchen-order-card" key={order.id}>
                  <div className="kitchen-order-top">
                    <strong>#{order.orderNumber}</strong>
                    <span>
                      {formatOrderDate(order.createdAt)}
                    </span>
                  </div>

                  <div className="kitchen-customer">
                    <strong>{order.customer.fullName}</strong>
                    <span>
                      {order.orderType === 'DELIVERY'
                        ? 'Delivery Order'
                        : 'Pickup Order'}
                    </span>
                  </div>

                  <div className="kitchen-items">
                    <h4>Food Items</h4>
                    {order.items.map((item) => (
                      <div className="kitchen-item" key={item.id}>
                        <span>{item.productName}</span>
                        <strong>× {item.quantity}</strong>
                      </div>
                    ))}
                  </div>

                  {order.specialInstructions && (
                    <div className="kitchen-instructions">
                      <strong>Special Instructions</strong>
                      <p>{order.specialInstructions}</p>
                    </div>
                  )}

                  <div className="kitchen-order-footer">
                    <span>
                      {formatOrderStatus(order.status)}
                    </span>

                    {column.nextStatus ? (
                      <button
                        type="button"
                        disabled={updatingOrder === order.id}
                        onClick={() =>
                          void updateOrderStatus(
                            order.id,
                            column.nextStatus
                          )
                        }
                      >
                        {updatingOrder === order.id
                          ? 'Updating...'
                          : column.buttonLabel}
                      </button>
                    ) : (
                      <span className="kitchen-ready-label">
                        <ChefHat size={15} /> Ready for handover
                      </span>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      ))}
    </div>
  </section>
)}

      </main>
    </div>
  );
}
