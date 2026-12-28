import { useEffect, useState } from 'react';

type Proof = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type Options = { key: string; order_id: string; amount: number; currency: string; name: string; description: string };
type Checkout = new (opts: Options & {
  handler: (proof: Proof) => void;
  modal: { ondismiss: () => void };
}) => { open: () => void };

let loader: Promise<Checkout> | undefined;
function loadCheckout() {
  if (!loader) {
    loader = new Promise<Checkout>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      const fail = () => {
        script.remove();
        loader = undefined;
        reject(new Error('Checkout did not load. Check your connection and retry.'));
      };
      const timer = window.setTimeout(fail, 15000);
      script.onerror = () => { window.clearTimeout(timer); fail(); };
      script.onload = () => {
        window.clearTimeout(timer);
        const sdk = (window as Window & { Razorpay?: Checkout }).Razorpay;
        if (sdk) resolve(sdk);
        else fail();
      };
      document.head.appendChild(script);
    });
  }
  return loader;
}

export default function TestPayment({ api, token, cart, busy, onBusy }: {
  api: string;
  token: string;
  cart: object;
  busy: boolean;
  onBusy: (value: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [notice, setNotice] = useState('');
  const [running, setRunning] = useState(false);
  const url = api + '/customer/razorpay/test';
  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal })
      .then(async res => { if (res.ok && (await res.json()).enabled === true) setEnabled(true); })
      .catch(() => {});
    return () => controller.abort();
  }, [url, token]);

  async function post(path: string, body: object) {
    const response = await fetch(url + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(16000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Test checkout failed.');
    return result;
  }

  async function test() {
    setRunning(true);
    onBusy(true);
    setNotice('');
    try {
      const options: Options = await post('', cart);
      if (!/^rzp_test_[a-zA-Z0-9]+$/.test(options.key)) throw new Error('Only test mode is allowed.');
      const Razorpay = await loadCheckout();
      const proof = await new Promise<Proof>((resolve, reject) => {
        const checkout = new Razorpay({
          ...options,
          handler: resolve,
          modal: { ondismiss: () => reject(new Error('Test closed. Your cart is unchanged.')) },
        });
        checkout.open();
      });
      const receipt = await post('/verify', proof);
      if (!receipt.verified) throw new Error('Test payment unverified.');
      setNotice(`Test verified · ₹${(receipt.amount / 100).toFixed(2)} · ${receipt.reference}. No order placed.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Test unsuccessful. Please retry.');
    } finally {
      setRunning(false);
      onBusy(false);
    }
  }

  if (!enabled) return null;
  return <section className="checkout-card">
    <h2>Razorpay sandbox</h2>
    <p className="checkout-demo-note">Try UPI or card checkout with test details only. No money moves and no food order is sent.</p>
    <button type="button" className="checkout-text-button" onClick={test} disabled={busy}>
      {running ? 'Testing…' : 'Test Razorpay'}
    </button>
    {notice && <p role="status" style={{ color: '#ffdc94', overflowWrap: 'anywhere' }}>{notice}</p>}
  </section>;
}
