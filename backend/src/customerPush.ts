import { prisma } from './lib/prisma.js';

const messages = new Map([
  ['PLACED', 'We received your order.'],
  ['CONFIRMED', 'The cafe confirmed your order.'],
  ['PREPARING', 'The kitchen is preparing your order.'],
  ['READY', 'Your order is ready.'],
  ['RIDER_ASSIGNED', 'A rider accepted your delivery.'],
  ['PICKED_UP', 'Your rider picked up your order.'],
  ['OUT_FOR_DELIVERY', 'Your order is on the way.'],
  ['DELIVERED', 'Your delivery is complete.'],
  ['CANCELLED', 'Your order was cancelled.'],
  ['REJECTED', 'The cafe could not accept your order.'],
]);

type Device = { address: string; expires: number };
const devices = new Map<string, Device>();
const sent = new Map<string, number>();

export function updateCustomerDevice(customer: string, address: string, expires: number, enabled: boolean) {
  if (!enabled) {
    if (devices.get(customer)?.address === address) devices.delete(customer);
    return;
  }
  for (const [id, device] of devices) {
    if (device.address === address || device.expires <= Date.now()) devices.delete(id);
  }
  devices.set(customer, { address, expires });
}

export function notifyCustomer(id: string, status: string) {
  void sendUpdate(id, status).catch(() => console.warn('Customer notification unavailable.'));
}

export async function sendUpdate(id: string, status: string) {
  const body = messages.get(status);
  if (!body || !devices.size) return;
  const order = await prisma.order.findUnique({
    where: { id },
    select: {
      status: true, customerId: true, customer: { select: { isActive: true } },
      deliveryAssignment: { select: { status: true } },
    },
  });
  if (!order?.customer.isActive) return;
  if (status === 'RIDER_ASSIGNED') {
    if (order.deliveryAssignment?.status !== 'ACCEPTED' ||
        !['READY', 'RIDER_ASSIGNED'].includes(order.status)) return;
  } else if (order.status !== status) return;
  const device = devices.get(order.customerId);
  if (!device) return;
  const now = Date.now();
  if (device.expires <= now) {
    devices.delete(order.customerId);
    return;
  }
  for (const [key, expiry] of sent) if (expiry <= now) sent.delete(key);
  const key = id + ':' + status;
  if (sent.has(key)) return;
  sent.set(key, now + 86400000);
  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({
        to: device.address, title: 'BLAZE CAFE', body, sound: 'default', channelId: 'orders',
        expiration: Math.floor(Math.min(now + 300000, device.expires) / 1000),
        data: { screen: 'orders' },
      }),
    });
    if (!response.ok) throw new Error('Notification service unavailable');
    const { data } = await response.json() as {
      data?: { status: string; details?: { error?: string } };
    };
    if (data?.details?.error === 'DeviceNotRegistered') {
      updateCustomerDevice(order.customerId, device.address, 0, false);
    } else if (data?.status !== 'ok') throw new Error('Notification declined');
  } catch (error) {
    sent.delete(key);
    throw error;
  }
}
