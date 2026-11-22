import { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  Search,
  Plus,
  Minus,
  Trash2,
  Flame,
  Utensils,
  RefreshCw,
  Sun,
  Moon,
  UserRound,
} from 'lucide-react';

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

type Category = {
  id: string;
  name: string;
  slug: string;
};

type Product = {
  id: string;
  name: string;
  description?: string | null;
  price: string | number;
  discountedPrice?: string | number | null;
  imageUrl?: string | null;
  isVeg: boolean;
  isBestseller: boolean;
  isAvailable: boolean;
  preparationTime?: number | null;
  category: Category;
};

type CartItem = {
  product: Product;
  quantity: number;
};

function money(value: string | number) {
  return `₹${Number(value).toFixed(0)}`;
}

function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cart, setCart] = useState<Record<string, CartItem>>({});
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [apiOnline, setApiOnline] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  async function loadMenu() {
    setLoading(true);
    setError('');

    try {
      const [productResponse, categoryResponse] = await Promise.all([
        fetch(`${API_URL}/products`),
        fetch(`${API_URL}/categories`),
      ]);

      if (!productResponse.ok || !categoryResponse.ok) {
        throw new Error('Unable to connect to the menu API.');
      }

      const productData = await productResponse.json();
      const categoryData = await categoryResponse.json();

      setProducts(productData.products || []);
      setCategories(
        Array.isArray(categoryData) ? categoryData : categoryData.categories || []
      );
      setApiOnline(true);
    } catch (err) {
      setApiOnline(false);
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMenu();
  }, []);

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const matchesSearch =
        product.name.toLowerCase().includes(search.toLowerCase()) ||
        (product.description || '').toLowerCase().includes(search.toLowerCase());

      const matchesCategory =
        selectedCategory === 'all' ||
        product.category?.slug === selectedCategory;

      return matchesSearch && matchesCategory;
    });
  }, [products, search, selectedCategory]);

  const cartItems = Object.values(cart);

  const cartCount = cartItems.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const subtotal = cartItems.reduce(
    (total, item) =>
      total +
      Number(item.product.discountedPrice ?? item.product.price) *
        item.quantity,
    0
  );

  function addToCart(product: Product) {
    if (!product.isAvailable) return;

    setCart((current) => {
      const existing = current[product.id];

      return {
        ...current,
        [product.id]: {
          product,
          quantity: existing ? existing.quantity + 1 : 1,
        },
      };
    });
  }

  function changeQuantity(productId: string, change: number) {
    setCart((current) => {
      const existing = current[productId];
      if (!existing) return current;

      const nextQuantity = existing.quantity + change;

      if (nextQuantity <= 0) {
        const updated = { ...current };
        delete updated[productId];
        return updated;
      }

      return {
        ...current,
        [productId]: {
          ...existing,
          quantity: nextQuantity,
        },
      };
    });
  }

  function removeFromCart(productId: string) {
    setCart((current) => {
      const updated = { ...current };
      delete updated[productId];
      return updated;
    });
  }
  function goToCheckout() {
  if (cartItems.length === 0) {
    alert('Your cart is empty. Please add items first.');
    return;
  }

  const checkoutItems = cartItems.map((item) => ({
    productId: item.product.id,
    name: item.product.name,
    price: Number(
      item.product.discountedPrice ?? item.product.price
    ),
    quantity: item.quantity,
  }));

  localStorage.setItem(
    'blaze_checkout_cart',
    JSON.stringify(checkoutItems)
  );

  window.location.href = '/checkout';
}

  return (
    <div className={`app ${theme === 'light' ? 'theme-light' : ''}`}>
      <header className="topbar">
        <a className="brand" href="#">
          <span className="brand-icon"><Flame size={27} /></span>
          <span>
            <strong>BLAZE</strong>
            <small>CAFE</small>
          </span>
        </a>

        <nav className="top-nav" aria-label="Main navigation">
          <a href="#menu">Menu</a>
          <a href="#about">Our vibe</a>
        </nav>

        <div className="header-right">
          <button
  className="theme-toggle"
  onClick={() =>
    setTheme((current) =>
      current === 'dark' ? 'light' : 'dark'
    )
  }
  aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
  title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
>
  {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
  <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
</button>
          <span className={`api-pill ${apiOnline ? 'online' : 'offline'}`}>
            <span className="status-dot" />
            {apiOnline ? 'Database Connected' : 'Database Offline'}
          </span>
<a href="/account" className="account-button">
  <UserRound size={18} />
  Account
</a>
          <button
            className="cart-button"
            onClick={() => setCartOpen(!cartOpen)}
          >
            <ShoppingBag size={19} />
            Cart
            <span className="cart-count">{cartCount}</span>
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-content">
            <span className="hero-label">
              <Flame size={15} /> A LITTLE FIRE. A LOT OF FLAVOUR.
            </span>

            <h1>
              BIG FLAVOUR.
              <br />
              <span>ZERO BORING.</span>
            </h1>

            <p>
              Meet your new favourite bite. Find something crave-worthy, add it
              to your cart, and make today taste better.
            </p>

            <a href="#menu" className="hero-link">
              Find your flavour <span>↗</span>
            </a>

            <div className="hero-proof" aria-label="Freshly prepared menu favourites">
              <span className="hero-proof-icon"><Utensils size={16} /></span>
              <span><strong>Made for the mood</strong><small>Freshly prepared favourites</small></span>
            </div>
          </div>

          <div className="hero-visual" aria-label="A table full of delicious cafe favourites">
            <div className="hero-photo" />
            <div className="hero-sticker"><span>GOOD<br />MOOD</span><Flame size={18} /></div>
            <div className="hero-caption"><span className="hero-caption-dot" /> Your next favourite is waiting</div>
          </div>
        </section>

        <div className="flavour-strip" aria-label="BLAZE CAFE highlights">
          <span>FRESHLY PREPARED</span><i>✳</i><span>BIG CRAVING ENERGY</span><i>✳</i><span>GOOD FOOD, YOUR WAY</span><i>✳</i><span>FRESHLY PREPARED</span>
        </div>

        <section className="menu-section" id="menu">
          <div className="section-heading">
            <div>
              <span className="eyebrow">THE GOOD STUFF</span>
              <h2>Find your next favourite.</h2>
              <p>Freshly prepared, ready when the craving hits.</p>
            </div>
            <span className="menu-count-badge"><Flame size={17} /> Pick your mood</span>
          </div>

          <div className="menu-toolbar">
            <div className="search-box">
              <Search size={19} />
              <input
                type="text"
                placeholder="Search food..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <button className="refresh-button" onClick={loadMenu}>
              <RefreshCw size={16} /> Refresh menu
            </button>
          </div>

          <div className="category-list">
            <button
              className={selectedCategory === 'all' ? 'active' : ''}
              onClick={() => setSelectedCategory('all')}
            >
              All Items
            </button>

            {categories.map((category) => (
              <button
                key={category.id}
                className={
                  selectedCategory === category.slug ? 'active' : ''
                }
                onClick={() => setSelectedCategory(category.slug)}
              >
                {category.name}
              </button>
            ))}
          </div>

          {loading && (
            <div className="empty-state">
              Loading delicious food...
            </div>
          )}

          {!loading && error && (
            <div className="empty-state error-state">
              <p>{error}</p>
              <button onClick={loadMenu}>Try again</button>
            </div>
          )}

          {!loading && !error && filteredProducts.length === 0 && (
            <div className="empty-state">
              No food items found. Try another search.
            </div>
          )}

          {!loading && !error && filteredProducts.length > 0 && (
            <div className="product-grid">
              {filteredProducts.map((product) => {
                const price = Number(
                  product.discountedPrice ?? product.price
                );
                const quantity = cart[product.id]?.quantity ?? 0;

                return (
                  <article className="product-card" key={product.id}>
                    <div className="product-image">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                        />
                      ) : (
                        <div className="image-placeholder">
                          <Utensils size={42} />
                        </div>
                      )}

                      {product.isBestseller && (
                        <span className="bestseller-tag">
                          <Flame size={13} /> Bestseller
                        </span>
                      )}

                      {!product.isAvailable && (
                        <div className="out-of-stock-overlay">
                          OUT OF STOCK
                        </div>
                      )}
                    </div>

                    <div className="product-info">
                      <div className="product-meta">
                        <span className={product.isVeg ? 'veg' : 'non-veg'}>
                          <span />
                          {product.isVeg ? 'VEG' : 'NON-VEG'}
                        </span>
                        <span>{product.category?.name}</span>
                      </div>

                      <h3>{product.name}</h3>
                      <p className="product-description">
                        {product.description || 'Deliciously prepared at BLAZE CAFE.'}
                      </p>

                      <div className="product-bottom">
                        <div>
                          <strong>{money(price)}</strong>
                          {product.discountedPrice != null && (
                            <del>{money(product.price)}</del>
                          )}
                        </div>

                        {!product.isAvailable ? (
                          <button className="add-button" disabled>
                            Unavailable
                          </button>
                        ) : quantity > 0 ? (
                          <div className="menu-quantity-control" aria-label={`${quantity} ${product.name} in cart`}>
                            <button
                              type="button"
                              aria-label={`Remove one ${product.name} from cart`}
                              onClick={() => changeQuantity(product.id, -1)}
                            >
                              <Minus size={16} />
                            </button>
                            <span aria-live="polite">{quantity}</span>
                            <button
                              type="button"
                              aria-label={`Add one more ${product.name}`}
                              onClick={() => changeQuantity(product.id, 1)}
                            >
                              <Plus size={16} />
                            </button>
                          </div>
                        ) : (
                          <button className="add-button" onClick={() => addToCart(product)}>
                            <Plus size={16} /> Add
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {cartOpen && (
        <div className="cart-overlay" onClick={() => setCartOpen(false)}>
          <aside className="cart-panel" onClick={(e) => e.stopPropagation()}>
            <div className="cart-heading">
              <div>
                <span className="eyebrow">YOUR ORDER</span>
                <h2>Shopping Cart</h2>
              </div>
              <button onClick={() => setCartOpen(false)}>✕</button>
            </div>

            {cartItems.length === 0 ? (
              <div className="empty-cart">
                <ShoppingBag size={42} />
                <h3>Your cart is empty</h3>
                <p>Add something delicious from our menu.</p>
              </div>
            ) : (
              <>
                <div className="cart-items">
                  {cartItems.map((item) => (
                    <div className="cart-item" key={item.product.id}>
                      <div className="cart-item-info">
                        <strong>{item.product.name}</strong>
                        <span>
                          {money(
                            Number(
                              item.product.discountedPrice ??
                                item.product.price
                            )
                          )}
                        </span>
                      </div>

                      <div className="quantity-controls">
                        <button
                          onClick={() =>
                            changeQuantity(item.product.id, -1)
                          }
                        >
                          <Minus size={14} />
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          onClick={() =>
                            changeQuantity(item.product.id, 1)
                          }
                        >
                          <Plus size={14} />
                        </button>
                      </div>

                      <button
                        className="remove-button"
                        onClick={() => removeFromCart(item.product.id)}
                        aria-label={`Remove ${item.product.name}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="cart-total">
                  <span>Subtotal</span>
                  <strong>{money(subtotal)}</strong>
                </div>

                <p className="cart-note">
                  Delivery charges and taxes will be calculated at checkout.
                </p>

               <button
                 className="checkout-button"
                 onClick={() => {
                   const checkoutItems = cartItems.map((item) => ({
                   productId: item.product.id,
                   name: item.product.name,
                   price: Number(
                   item.product.discountedPrice ?? item.product.price
                  ),
           quantity: item.quantity,
    }));

    localStorage.setItem(
      'blaze_checkout_cart',
      JSON.stringify(checkoutItems)
    );

    window.location.href = '/checkout';
  }}
>
  Continue to Checkout
</button>
              </>
            )}
          </aside>
        </div>
      )}

      <footer className="footer" id="about">
        <strong>BLAZE CAFE</strong>
        <p>Made with passion. Served with flavour.</p>
        <small>© {new Date().getFullYear()} BLAZE CAFE</small>
      </footer>
    </div>
  );
}

export default App;
