export const labels: Record<string, string> = {
  PLACED: 'Order placed',
  CONFIRMED: 'Confirmed by the cafe',
  PREPARING: 'In the kitchen',
  READY: 'Ready for collection',
  RIDER_ASSIGNED: 'Rider assigned',
  ASSIGNED: 'Awaiting rider acceptance',
  ACCEPTED: 'Rider accepted',
  AT_RESTAURANT: 'Rider at the cafe',
  PICKED_UP: 'Picked up',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  REJECTED: 'Order declined',
  CANCELLED: 'Order cancelled',
  PENDING_PAYMENT: 'Awaiting payment',
};
export const label = (status: string) => labels[status] ?? status.replaceAll('_', ' ');
export const money = (value: string | number) => '₹' + Number(value).toFixed(2).replace(/\.00$/, '');

type Entry = { status: string; createdAt: string; note?: string | null };
export function milestones(history: Entry[]) {
  return history.filter((entry) => !/^RIDER_(OFFER|ALERT):/.test(entry.note ?? ''));
}

export function coordinates(fix?: { latitude: number | string; longitude: number | string } | null) {
  if (!fix || !String(fix.latitude ?? '').trim() || !String(fix.longitude ?? '').trim()) return null;
  const lat = Number(fix.latitude),
    lon = Number(fix.longitude);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? lat + ',' + lon : null;
}

type Amount = number | string;
export type Order = {
  id: string;
  orderNumber: string;
  status: string;
  orderType: string;
  createdAt: string;
  paymentStatus: string;
  paymentMethod: string;
  subtotal: Amount;
  totalAmount: Amount;
  taxAmount: Amount;
  deliveryFee: Amount;
  discount: Amount;
  specialInstructions?: string;
  items: { productName: string; quantity: number; itemTotal: Amount }[];
};
export type Tracking = {
  orderNumber: string;
  orderStatus: string;
  deliveryStatus?: string;
  statusHistory: Entry[];
  address?: {
    label?: string;
    addressLine: string;
    landmark?: string;
    city: string;
    state?: string;
    postalCode: string;
    instructions?: string;
  };
  rider?: { name: string; phone?: string; vehicleType?: string; vehicleNumber?: string };
  latestLocation?: { latitude: Amount; longitude: Amount; recordedAt: string };
  assignedAt?: string;
  pickedUpAt?: string;
  deliveredAt?: string;
};
