import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';

type Config = { id: string; secret: string };

// Deliberately no live mode. Only the public test identifier goes to Checkout.
function config(): Config | undefined {
  const id = process.env.RAZORPAY_TEST_KEY_ID;
  const secret = process.env.RAZORPAY_TEST_KEY_SECRET;
  if (!id || !/^rzp_test_[a-zA-Z0-9]+$/.test(id) || !secret?.trim()) return;
  return { id, secret };
}

export function testAvailable() {
  return !!config();
}

type Preview = { customerId: string; amount: number; expires: number; key: string };
const previews = new Map<string, Preview>();

async function gateway(credentials: Config, path: string, body?: object) {
  const auth = Buffer.from(credentials.id + ':' + credentials.secret).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Gateway unavailable');
  return await response.json();
}

export async function startTest(customerId: string, total: number, res: Response) {
  const credentials = config();
  if (!credentials) return res.status(503).json({ message: 'Razorpay test mode is not configured.' });
  const amount = Math.round(total * 100);
  if (!Number.isSafeInteger(amount) || amount < 100) {
    return res.status(400).json({ message: 'Test total must be at least ₹1.' });
  }
  const now = Date.now();
  let pending = 0;
  for (const [id, preview] of previews) {
    if (preview.expires <= now) previews.delete(id);
    else if (preview.customerId === customerId) pending++;
  }
  if (pending >= 10 || previews.size >= 5000) {
    return res.status(429).json({ message: 'Too many pending tests. Please try again later.' });
  }
  try {
    const order = await gateway(credentials, 'orders', {
      amount, currency: 'INR', receipt: randomUUID(), partial_payment: false,
    });
    if (typeof order.id !== 'string' || !/^order_[a-zA-Z0-9]+$/.test(order.id) ||
        order.amount !== amount || order.currency !== 'INR' || order.status !== 'created') {
      throw new Error('Unexpected gateway order');
    }
    previews.set(order.id, { customerId, amount, expires: now + 15 * 60000, key: credentials.id });
    return res.json({
      key: credentials.id, order_id: order.id, amount, currency: 'INR',
      name: 'BLAZE CAFE', description: 'Test checkout · No food order',
    });
  } catch {
    return res.status(502).json({ message: 'Could not start Razorpay test checkout. Please retry.' });
  }
}

export async function verifyTest(customerId: string, body: Request['body'], res: Response) {
  const credentials = config();
  const { razorpay_payment_id: payment, razorpay_order_id: id, razorpay_signature: signature } = body ?? {};
  const preview = previews.get(id);
  if (!credentials || !preview || preview.customerId !== customerId ||
      preview.key !== credentials.id || preview.expires <= Date.now()) {
    return res.status(409).json({ message: 'Test checkout not found or expired. Start another test.' });
  }
  if (typeof payment !== 'string' || !/^pay_[a-zA-Z0-9]+$/.test(payment) ||
      typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) {
    return res.status(400).json({ message: 'Incomplete test payment response.' });
  }
  const expected = createHmac('sha256', credentials.secret).update(id + '|' + payment).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
    return res.status(400).json({ message: 'Test payment could not be verified.' });
  }
  try {
    const result = await gateway(credentials, 'payments/' + payment);
    if (result.id !== payment || result.order_id !== id || result.amount !== preview.amount ||
        result.currency !== 'INR' || result.status !== 'captured' || result.captured !== true ||
        result.amount_refunded !== 0) {
      return res.status(409).json({ message: 'Test payment not confirmed as captured. No order was placed.' });
    }
    return res.json({ verified: true, amount: preview.amount, currency: 'INR', reference: payment });
  } catch {
    return res.status(502).json({ message: 'Could not confirm the test payment. No order was placed.' });
  }
}
