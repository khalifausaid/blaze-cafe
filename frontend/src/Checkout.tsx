import { useEffect, useMemo, useState } from 'react';
import TestPayment from './TestPayment';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

type Address = {
  id: string;
  label: string;
  addressLine: string;
  landmark?: string | null;
  city: string;
  state: string;
  postalCode: string;
  instructions?: string | null;
  isDefault: boolean;
};

type CartItem = {
  id?: string;
  productId?: string;
  name?: string;
  quantity: number;
  price?: number;
};

type OrderResult = {
  id: string;
  orderNumber: string;
  totalAmount: string | number;
  paymentStatus: string;
  status: string;
};

export default function Checkout() {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderType, setOrderType] = useState<'DELIVERY' | 'PICKUP'>('DELIVERY');
  const [addressId, setAddressId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'DEMO_UPI' | 'DEMO_CARD' | 'CASH_ON_DELIVERY'
  >('DEMO_UPI');
  const [instructions, setInstructions] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [completedOrder, setCompletedOrder] = useState<OrderResult | null>(null);

  const token = localStorage.getItem('blaze_customer_token');

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + Number(item.price || 0) * item.quantity,
        0
      ),
    [cart]
  );

  const estimatedDeliveryFee = orderType === 'DELIVERY' ? 30 : 0;

  useEffect(() => {
    const storedCart = localStorage.getItem('blaze_checkout_cart');

    if (storedCart) {
      try {
        const parsed = JSON.parse(storedCart);
        if (Array.isArray(parsed)) setCart(parsed);
      } catch {
        setError('Your saved cart could not be read. Please return to the menu.');
      }
    }

    if (!token) {
      setError('Please log in to your customer account before checkout.');
      return;
    }

    loadAddresses();
  }, []);

  async function loadAddresses() {
    try {
      const response = await fetch(`${API_URL}/customer/addresses`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load addresses.');
      }

      const list: Address[] = data.addresses || [];
      setAddresses(list);

      const defaultAddress = list.find((address) => address.isDefault);
      setAddressId(defaultAddress?.id || list[0]?.id || '');
    } catch (err: any) {
      setError(err.message || 'Unable to load your saved addresses.');
    }
  }

  async function placeOrder() {
    setError('');

    if (!token) {
      setError('Please log in before placing your order.');
      return;
    }

    if (cart.length === 0) {
      setError('Your cart is empty. Please add items before checkout.');
      return;
    }

    if (orderType === 'DELIVERY' && !addressId) {
      setError('Please add and select a delivery address in your account.');
      return;
    }

    const items = cart.map((item) => ({
      productId: item.productId || item.id,
      quantity: item.quantity,
    }));

    if (items.some((item) => !item.productId)) {
      setError('A cart item is missing its product ID. Please return to the menu and add it again.');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/customer/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items,
          orderType,
          addressId: orderType === 'DELIVERY' ? addressId : undefined,
          paymentMethod,
          specialInstructions: instructions,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to place your order.');
      }

      setCompletedOrder(data.order);
      localStorage.removeItem('blaze_checkout_cart');
    } catch (err: any) {
      setError(err.message || 'Something went wrong while placing your order.');
    } finally {
      setLoading(false);
    }
  }

  if (completedOrder) {
    return (
      <main className="checkout-page">
        <section className="checkout-success">
          <div className="checkout-success-icon">✓</div>
          <p className="checkout-eyebrow">BLAZE CAFE</p>
          <h1>Order placed successfully!</h1>
          <p>Thank you for ordering with us. Your order has been received.</p>

          <div className="checkout-order-number">
            <span>YOUR ORDER NUMBER</span>
            <strong>{completedOrder.orderNumber}</strong>
          </div>

          <p>
            Payment status: <strong>{completedOrder.paymentStatus}</strong>
          </p>

          <button
            className="checkout-primary-button"
            onClick={() => (window.location.href = '/account')}
          >
            Go to My Account
          </button>

          <button
            className="checkout-text-button"
            onClick={() => (window.location.href = '/')}
          >
            Continue shopping
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="checkout-page">
      <div className="checkout-container">
        <div className="checkout-heading">
          <p className="checkout-eyebrow">BLAZE CAFE</p>
          <h1>Complete your order</h1>
          <p>Fresh food, prepared with care.</p>
        </div>

        {error && <div className="checkout-error">{error}</div>}

        {!token && (
          <a className="checkout-primary-button" href="/account">
            Login to continue
          </a>
        )}

        <div className="checkout-layout">
          <section className="checkout-main">
            <div className="checkout-card">
              <h2>1. Order type</h2>

              <div className="checkout-choice-grid">
                <button
                  type="button"
                  className={`checkout-choice ${orderType === 'DELIVERY' ? 'selected' : ''}`}
                  onClick={() => setOrderType('DELIVERY')}
                >
                  <strong>Delivery</strong>
                  <span>Deliver to my address</span>
                </button>

                <button
                  type="button"
                  className={`checkout-choice ${orderType === 'PICKUP' ? 'selected' : ''}`}
                  onClick={() => setOrderType('PICKUP')}
                >
                  <strong>Pickup</strong>
                  <span>Collect from the cafe</span>
                </button>
              </div>
            </div>

            {orderType === 'DELIVERY' && (
              <div className="checkout-card">
                <div className="checkout-section-heading">
                  <h2>2. Delivery address</h2>
                  <a href="/account">Manage addresses</a>
                </div>

                {addresses.length === 0 ? (
                  <div className="checkout-empty">
                    <p>You haven't saved any delivery addresses yet.</p>
                    <a href="/account">Add an address in your account</a>
                  </div>
                ) : (
                  <div className="checkout-address-list">
                    {addresses.map((address) => (
                      <label
                        key={address.id}
                        className={`checkout-address ${addressId === address.id ? 'selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="deliveryAddress"
                          value={address.id}
                          checked={addressId === address.id}
                          onChange={() => setAddressId(address.id)}
                        />
                        <span>
                          <strong>{address.label}</strong>
                          <small>
                            {address.addressLine}
                            {address.landmark ? `, ${address.landmark}` : ''}
                            , {address.city}, {address.state} - {address.postalCode}
                          </small>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="checkout-card">
              <h2>{orderType === 'DELIVERY' ? '3.' : '2.'} Payment method</h2>

              <div className="checkout-payment-list">
                <label className="checkout-payment-option">
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === 'DEMO_UPI'}
                    onChange={() => setPaymentMethod('DEMO_UPI')}
                  />
                  <span>
                    <strong>Demo UPI</strong>
                    <small>Simulated payment for project demonstration</small>
                  </span>
                </label>

                <label className="checkout-payment-option">
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === 'DEMO_CARD'}
                    onChange={() => setPaymentMethod('DEMO_CARD')}
                  />
                  <span>
                    <strong>Demo Card</strong>
                    <small>Simulated card payment — no card details required</small>
                  </span>
                </label>

                <label className="checkout-payment-option">
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === 'CASH_ON_DELIVERY'}
                    onChange={() => setPaymentMethod('CASH_ON_DELIVERY')}
                  />
                  <span>
                    <strong>Cash on Delivery</strong>
                    <small>Pay when your order arrives</small>
                  </span>
                </label>
              </div>

              <p className="checkout-demo-note">
                Demo methods simulate payment. Cash is collected on delivery.
              </p>
            </div>

            {token && cart.length > 0 && (
              <TestPayment
                api={API_URL}
                token={token}
                busy={loading}
                onBusy={setLoading}
                cart={{
                  orderType,
                  addressId: orderType === 'DELIVERY' ? addressId : undefined,
                  items: cart.map(item => ({ productId: item.productId || item.id, quantity: item.quantity })),
                }}
              />
            )}

            <div className="checkout-card">
              <h2>{orderType === 'DELIVERY' ? '4.' : '3.'} Special instructions</h2>
              <textarea
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder="Any special requests? (Optional)"
                rows={3}
                maxLength={300}
              />
            </div>
          </section>

          <aside className="checkout-summary">
            <h2>Order summary</h2>
            <p className="checkout-summary-count">
              {cart.reduce((sum, item) => sum + item.quantity, 0)} item(s)
            </p>

            {cart.map((item, index) => (
              <div className="checkout-summary-item" key={item.productId || item.id || index}>
                <span>
                  {item.name || 'Menu item'} × {item.quantity}
                </span>
                <strong>
                  ₹{(Number(item.price || 0) * item.quantity).toFixed(2)}
                </strong>
              </div>
            ))}

            <div className="checkout-summary-line">
              <span>Subtotal (estimate)</span>
              <span>₹{subtotal.toFixed(2)}</span>
            </div>

            <div className="checkout-summary-line">
              <span>Delivery fee (estimate)</span>
              <span>₹{estimatedDeliveryFee.toFixed(2)}</span>
            </div>

            <div className="checkout-summary-total">
              <span>Estimated total</span>
              <strong>
                ₹{(subtotal + estimatedDeliveryFee).toFixed(2)}
              </strong>
            </div>

            <p className="checkout-summary-note">
              Final prices and delivery charges are calculated by the server.
            </p>

            <button
  className="checkout-primary-button"
  onClick={placeOrder}
  disabled={loading}
>
  {loading ? 'Please wait…' : 'Place my order'}
</button>

            <button
              className="checkout-text-button"
              onClick={() => (window.location.href = '/')}
            >
              Back to menu
            </button>
          </aside>
        </div>
      </div>
    </main>
  );
}
