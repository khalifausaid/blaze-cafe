import { prisma } from './lib/prisma.js';

type Device = { address: string; expires: number };
type Event = 'offer' | 'reminder' | 'expired' | 'cancelled';
const titles = {
  offer: 'New delivery request',
  reminder: 'Delivery offer ending soon',
  expired: 'Delivery offer expired',
  cancelled: 'Delivery cancelled',
};

// Single API process. Re-register on app resume, without storing device addresses in order history.
const devices = new Map<string, Device>();
const sent = new Map<string, number>();

export function registerDevice(riderId: string, address: string, expires: number) {
  for (const [id, device] of devices) {
    if (device.address === address) devices.delete(id);
  }
  devices.set(riderId, { address, expires });
}

export function removeDevice(riderId: string, address: string) {
  if (devices.get(riderId)?.address === address) devices.delete(riderId);
}

async function send(riderId: string, event: Event, deadline: number) {
  const device = devices.get(riderId);
  if (!device || device.expires <= Date.now() || deadline <= Date.now()) return;
  const response = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(4000),
    body: JSON.stringify({
      to: device.address, title: titles[event], sound: 'default',
      priority: 'high', channelId: 'deliveries', expiration: Math.floor(deadline / 1000),
      body: event === 'offer' || event === 'reminder'
        ? 'Open BLAZE Rider now to check the remaining time.'
        : 'This delivery is no longer assigned to you.',
      data: { event, deadline },
    }),
  });
  if (!response.ok) throw new Error('Push service unavailable');
  const { data } = await response.json() as {
    data: { status: string; details?: { error?: string } };
  };
  if (data?.details?.error === 'DeviceNotRegistered') {
    removeDevice(riderId, device.address);
  } else if (data?.status !== 'ok') {
    throw new Error('Push request declined');
  }
}

export function closeOffer(riderId: string, event: 'expired' | 'cancelled') {
  void send(riderId, event, Date.now() + 60_000)
    .catch(() => console.warn('Rider cancellation notification failed.'));
}

export async function scanOffers() {
  const now = Date.now();
  for (const [id, device] of devices) if (device.expires <= now) devices.delete(id);
  for (const [key, deadline] of sent) if (deadline <= now) sent.delete(key);
  if (!devices.size) return;
  const offers = await prisma.deliveryAssignment.findMany({
    where: {
      riderId: { in: [...devices.keys()] }, status: 'ASSIGNED',
      assignedAt: { gt: new Date(now - 60_000) }, order: { status: 'READY' },
      rider: { isActive: true, isOnline: true, user: { isActive: true } },
    },
    select: { id: true, riderId: true, assignedAt: true },
  });
  await Promise.all(offers.map(async ({ id, riderId, assignedAt }) => {
    const deadline = assignedAt.getTime() + 60_000;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return;
    const event = remaining > 30_000 ? 'offer' : 'reminder';
    const key = `${id}:${riderId}:${deadline}:${event}`;
    if (sent.has(key)) return;
    sent.set(key, deadline);
    try {
      await send(riderId, event, deadline);
    } catch {
      sent.delete(key);
      console.warn('Rider offer notification failed.');
    }
  }));
}
