import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Menu as MenuIcon,
  X,
  Settings,
  House,
  Gift,
  ArrowRight,
  Sparkles,
} from 'lucide-react';

import { Supper } from './Supper';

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
  trackInventory: boolean;
  stockQuantity: number;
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
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('blaze_theme') === 'light' ? 'light' : 'dark'
  );
  const [reduceMotion, setReduceMotion] = useState(() => {
    const savedPreference = localStorage.getItem('blaze_reduce_motion');
    return savedPreference === null
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : savedPreference === 'true';
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cart, setCart] = useState<Record<string, CartItem>>({});
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const menuRequestInFlight = useRef(false);

  const loadMenu = useCallback(async (showInitialLoading = false) => {
    if (menuRequestInFlight.current) return;
    menuRequestInFlight.current = true;

    if (showInitialLoading) {
      setLoading(true);
      setError('');
    }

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
      const menuProducts: Product[] = (productData.products || []).map(
        (product: Product) => ({
          ...product,
          isAvailable:
            product.isAvailable &&
            (!product.trackInventory || Number(product.stockQuantity) > 0),
        })
      );

      setProducts(menuProducts);
      setCategories(
        Array.isArray(categoryData) ? categoryData : categoryData.categories || []
      );
      setError('');

      const availabilityById = new Map(
        menuProducts.map((product) => [product.id, product.isAvailable])
      );
      setCart((current) => {
        let changed = false;
        const updated = { ...current };

        for (const [productId, item] of Object.entries(current)) {
          const isAvailable = availabilityById.get(productId) ?? false;
          if (item.product.isAvailable === isAvailable) continue;

          updated[productId] = {
            ...item,
            product: { ...item.product, isAvailable },
          };
          changed = true;
        }

        return changed ? updated : current;
      });
    } catch (err) {
      if (showInitialLoading) {
        setError(
          err instanceof Error ? err.message : 'Something went wrong.'
        );
      }
    } finally {
      menuRequestInFlight.current = false;
      if (showInitialLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMenu(true);

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void loadMenu();
    };
    const refreshInterval = window.setInterval(refreshWhenVisible, 20_000);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      window.clearInterval(refreshInterval);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [loadMenu]);

  useEffect(() => {
    localStorage.setItem('blaze_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('blaze_reduce_motion', String(reduceMotion));
    document.documentElement.dataset.motion = reduceMotion ? 'reduce' : 'full';
  }, [reduceMotion]);

  useEffect(() => {
    if (!navigationOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavigationOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [navigationOpen]);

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

  const offerProducts = useMemo(
    () => products.filter((product) =>
      product.discountedPrice != null &&
      Number(product.discountedPrice) < Number(product.price)
    ).slice(0, 3),
    [products]
  );
  const featuredDish = products.find((product) => product.isAvailable && product.isBestseller)
    ?? products.find((product) => product.isAvailable);

  const cartItems = Object.values(cart);
  const hasUnavailableCartItems = cartItems.some(
    (item) => !item.product.isAvailable
  );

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
      if (!existing || (change > 0 && !existing.product.isAvailable)) {
        return current;
      }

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

  return (
    <div className={`app ${theme === 'light' ? 'theme-light' : ''}`} id="home">
      <header className="topbar">
        <button
          className="menu-toggle"
          type="button"
          aria-label="Open cafe navigation"
          aria-expanded={navigationOpen}
          aria-controls="cafe-navigation"
          onClick={() => setNavigationOpen(true)}
        >
          <MenuIcon size={21} />
        </button>
        <a className="brand" href="#">
          <span className="brand-icon"><Flame size={27} /></span>
          <span>
            <strong>BLAZE</strong>
            <small>CAFE</small>
          </span>
        </a>

        <div className="header-right">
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

      {navigationOpen && (
        <div className="site-navigation-layer">
          <button
            className="site-navigation-scrim"
            aria-label="Close cafe navigation"
            onClick={() => setNavigationOpen(false)}
          />
          <aside
            className="site-navigation-drawer"
            id="cafe-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Cafe navigation"
          >
            <div className="site-drawer-heading">
              <a className="brand" href="#home" onClick={() => setNavigationOpen(false)}>
                <span className="brand-icon"><Flame size={22} /></span>
                <span><strong>BLAZE</strong><small>CAFE</small></span>
              </a>
              <button type="button" autoFocus aria-label="Close navigation" onClick={() => setNavigationOpen(false)}><X size={20} /></button>
            </div>
            <span className="site-drawer-label">EXPLORE THE CAFE</span>
            <nav className="site-drawer-nav" aria-label="Cafe sections">
              <a href="#home" onClick={() => setNavigationOpen(false)}><House size={18} /> Home</a>
              <a href="#menu" onClick={() => setNavigationOpen(false)}><Utensils size={18} /> Menu</a>
              <a href="#offers" onClick={() => setNavigationOpen(false)}><Gift size={18} /> Offers & specials</a>
              <a href="/account"><UserRound size={18} /> Account</a>
              <button type="button" onClick={() => setSettingsOpen((open) => !open)} aria-expanded={settingsOpen}>
                <Settings size={18} /> Settings <span className="site-nav-chevron">{settingsOpen ? '−' : '+'}</span>
              </button>
            </nav>
            {settingsOpen && (
              <section className="site-settings-panel" aria-label="Your settings">
                <div>
                  <strong>Appearance</strong>
                  <small>Choose the look you prefer.</small>
                  <div className="site-theme-options" role="group" aria-label="Color theme">
                    <button type="button" className={theme === 'light' ? 'selected' : ''} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><Sun size={15} /> Light</button>
                    <button type="button" className={theme === 'dark' ? 'selected' : ''} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><Moon size={15} /> Dark</button>
                  </div>
                </div>
                <label className="site-motion-setting">
                  <span><strong>Reduce motion</strong><small>Limit movement and animation.</small></span>
                  <input type="checkbox" checked={reduceMotion} onChange={(event) => setReduceMotion(event.target.checked)} />
                </label>
              </section>
            )}
            <div className="site-drawer-note"><Sparkles size={16} /><span>Good food, made for your mood.</span></div>
          </aside>
        </div>
      )}

      <main>
        <section className="hero">
          <div className="hero-content">
            <span className="hero-label">
              <Flame size={15} /> BLAZE CAFE · THE HOUSE MENU
            </span>

            <h1>
              Big bites.
              <br />
              <span>Bold flavour.</span>
            </h1>

            <p>
              Your neighbourhood cafe for crispy edges, fresh toppings and
              long catch-ups over a table full of favourites.
            </p>

            <div className="hero-actions">
              <a href="#menu" className="hero-link">
                Explore the menu <span>↗</span>
              </a>
              <a href="#offers" className="hero-order-link">
                See offers <ArrowRight size={16} />
              </a>
            </div>

            <div className="hero-proof" aria-label="Freshly prepared menu favourites">
              <span className="hero-proof-icon"><Utensils size={16} /></span>
              <span><strong>Made fresh at BLAZE</strong><small>Comfort food with a little extra fire</small></span>
            </div>
          </div>

          <div className="hero-visual">
            <Supper />
            {featuredDish && (
              <article className="hero-floating-dish">
                <div className="hero-floating-dish-image">
                  {featuredDish.imageUrl
                    ? <img src={featuredDish.imageUrl} alt="" />
                    : <Utensils size={21} aria-hidden="true" />}
                </div>
                <div className="hero-floating-dish-copy">
                  <small>{featuredDish.isBestseller ? 'BLAZE FAVOURITE' : 'FROM OUR MENU'}</small>
                  <strong>{featuredDish.name}</strong>
                  <span>{money(featuredDish.discountedPrice ?? featuredDish.price)}</span>
                </div>
                <button
                  type="button"
                  disabled={!featuredDish.isAvailable}
                  aria-label={'Add ' + featuredDish.name + ' to cart'}
                  onClick={() => addToCart(featuredDish)}
                >
                  <Plus size={17} />
                </button>
              </article>
            )}
            <div className="hero-sticker" aria-hidden="true"><span>HOT &amp;<br />FRESH</span><Flame size={18} /></div>
          </div>
        </section>

        <section className="cafe-story-strip" aria-label="About BLAZE CAFE">
          <span>THE COMFORT OF A CAFE</span><i>✳</i><span>THE BOLDNESS OF BLAZE</span><i>✳</i><span>FRESHLY PREPARED FAVOURITES</span>
        </section>

        {categories.length > 0 && (
          <section className="category-showcase" aria-labelledby="category-showcase-title">
            <div className="category-showcase-heading">
              <div>
                <span className="eyebrow">PICK YOUR MOOD</span>
                <h2 id="category-showcase-title">What are you craving?</h2>
              </div>
              <a href="#menu">Browse the full menu <ArrowRight size={16} /></a>
            </div>
            <div className="category-showcase-grid">
              {categories.slice(0, 4).map((category, index) => {
                const dishes = products.filter(product => product.category?.slug === category.slug);
                const itemCount = dishes.length;
                const cover = dishes.find(product => product.imageUrl)?.imageUrl;
                return (
                  <button
                    className={'category-showcase-card category-showcase-card-' + (index + 1)}
                    key={category.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(category.slug);
                      document.getElementById('menu')?.scrollIntoView({
                        behavior: reduceMotion ? 'auto' : 'smooth',
                      });
                    }}
                    aria-label={'Browse ' + category.name + ', ' + itemCount + ' ' + (itemCount === 1 ? 'item' : 'items')}
                  >
                    <span className="category-showcase-index">{String(index + 1).padStart(2, '0')}</span>
                    {cover && <img className="category-cover" src={cover} loading="lazy" alt="" />}
                    <strong>{category.name}</strong>
                    <span className="category-showcase-count">{itemCount} {itemCount === 1 ? 'dish' : 'dishes'}</span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="offers-section" id="offers">
          <div className="offers-heading">
            <div>
              <span className="eyebrow">A LITTLE SOMETHING EXTRA</span>
              <h2>Today's specials.</h2>
              <p>Real menu offers, straight from the kitchen.</p>
            </div>
            <a href="#menu" className="offers-menu-link">See the full menu <ArrowRight size={17} /></a>
          </div>
          {loading ? (
            <div className="offers-loading">Checking the kitchen for today's specials…</div>
          ) : offerProducts.length > 0 ? (
            <div className="offer-grid">
              {offerProducts.map((product) => {
                const price = Number(product.discountedPrice);
                const saving = Number(product.price) - price;
                return (
                  <article className="offer-card" key={product.id}>
                    <div className="offer-image">
                      {product.imageUrl ? <img src={product.imageUrl} alt="" /> : <Utensils size={30} />}
                      <span>₹{saving.toFixed(0)} OFF</span>
                    </div>
                    <div className="offer-card-copy">
                      <small>{product.category?.name || 'BLAZE SPECIAL'}</small>
                      <h3>{product.name}</h3>
                      <p>{product.description || 'A freshly prepared cafe favourite.'}</p>
                      <div><strong>{money(price)}</strong><del>{money(product.price)}</del>
                        <button type="button" disabled={!product.isAvailable} onClick={() => addToCart(product)}>
                          {product.isAvailable ? <><Plus size={15} /> Add</> : 'Unavailable'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="offers-empty">
              <span className="offers-empty-icon"><Gift size={22} /></span>
              <div><strong>No marked specials today.</strong><p>There are plenty of cafe favourites waiting in the menu.</p></div>
              <a href="#menu">Browse favourites <ArrowRight size={16} /></a>
            </div>
          )}
        </section>

        <section className="menu-section" id="menu">
          <div className="section-heading">
            <div>
              <span className="eyebrow">FROM THE KITCHEN</span>
              <h2>The menu</h2>
              <p>Freshly prepared, ready when the craving hits.</p>
            </div>
            <span className="menu-count-badge"><Flame size={17} /> {products.length} on the menu</span>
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

            <button className="refresh-button" onClick={() => void loadMenu()}>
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
              <button onClick={() => void loadMenu(true)}>Try again</button>
            </div>
          )}

          {!loading && !error && filteredProducts.length === 0 && (
            <div className="empty-state">
              No food items found. Try another search.
            </div>
          )}

          {!loading && !error && filteredProducts.length > 0 && (
            <div className="product-grid" aria-label="Food menu">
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
                        {!item.product.isAvailable && (
                          <small className="cart-item-unavailable">
                            Out of stock. Remove it before checkout.
                          </small>
                        )}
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
                          type="button"
                          disabled={!item.product.isAvailable}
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

                <p className={`cart-note${hasUnavailableCartItems ? ' cart-note-warning' : ''}`}>
                  {hasUnavailableCartItems
                    ? 'Remove sold-out items before continuing to checkout.'
                    : 'Delivery charges and taxes will be calculated at checkout.'}
                </p>

               <button
                 className="checkout-button"
                 disabled={hasUnavailableCartItems}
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
  {hasUnavailableCartItems ? 'Remove sold-out items to continue' : 'Continue to Checkout'}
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
