import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from './lib/prisma.js';
import { closeOffer, registerDevice, removeDevice } from './riderPush.js';
import { orderChanged } from './orderEvents.js';
import { notifyCustomer } from './customerPush.js';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET ?? '';
if (!JWT_SECRET) throw new Error('JWT_SECRET is missing from backend .env');

type RiderRequest = Request & { riderId?: string; expires?: number };
const activeStatuses = ['ASSIGNED', 'ACCEPTED', 'AT_RESTAURANT', 'PICKED_UP', 'OUT_FOR_DELIVERY'] as const;
const OFFER_NOTE = 'RIDER_OFFER:';
const ALERT_NOTE = 'RIDER_ALERT:';

function requireRider(req: RiderRequest, res: Response, next: NextFunction) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return res.status(401).json({ success: false, message: 'Rider sign-in required.' });
  try {
    const decoded = jwt.verify(authorization.slice(7), JWT_SECRET) as jwt.JwtPayload;
    if (decoded.role !== 'RIDER' || typeof decoded.userId !== 'string') return res.status(403).json({ success: false, message: 'Rider access required.' });
    req.riderId = decoded.userId;
    req.expires = Number(decoded.exp) * 1000;
    next();
  } catch {
    return res.status(401).json({ success: false, message: 'Your session is invalid or expired. Please sign in again.' });
  }
}

router.post('/login', async (req, res) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const user = email ? await prisma.user.findUnique({ where: { email }, include: { riderProfile: true } }) : null;
    if (!user || user.role !== 'RIDER' || !user.isActive || !user.riderProfile?.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ success: false, message: 'Incorrect email or password.' });
    }
    const token = jwt.sign({ userId: user.id, role: 'RIDER' }, JWT_SECRET, { expiresIn: '7d' });
    return res.json({ success: true, token, rider: { id: user.riderProfile.id, fullName: user.fullName, email: user.email, isOnline: user.riderProfile.isOnline } });
  } catch (error) {
    console.error('Rider login error:', error);
    return res.status(500).json({ success: false, message: 'Unable to sign in.' });
  }
});

router.patch('/availability', requireRider, async (req: RiderRequest, res) => {
  if (typeof req.body.isOnline !== 'boolean') return res.status(400).json({ success: false, message: 'Availability must be online or offline.' });
  try {
    const rider = await prisma.deliveryRider.update({ where: { userId: req.riderId }, data: { isOnline: req.body.isOnline }, select: { isOnline: true } });
    if (rider.isOnline) await processReadyDeliveries();
    return res.json({ success: true, isOnline: rider.isOnline });
  } catch (error) {
    console.error('Rider availability update error:', error);
    return res.status(500).json({ success: false, message: 'Unable to update availability.' });
  }
});

router.post('/notifications', requireRider, async (req: RiderRequest, res) => {
  const { address, enabled } = req.body ?? {};
  if (typeof enabled !== 'boolean' || typeof address !== 'string' ||
      !/^Expo(nent)?PushToken\[[\w-]{8,200}\]$/.test(address) || !req.expires) {
    return res.status(400).json({ success: false, message: 'Invalid notification settings.' });
  }
  try {
    const rider = await prisma.deliveryRider.findUnique({
      where: { userId: req.riderId },
      select: { id: true, isActive: true, user: { select: { isActive: true } } },
    });
    if (!rider || (enabled && (!rider.isActive || !rider.user.isActive))) {
      return res.status(403).json({ success: false, message: 'Active rider required.' });
    }
    if (enabled) registerDevice(rider.id, address, req.expires);
    else removeDevice(rider.id, address);
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to update notifications.' });
  }
});

router.get('/history', requireRider, async (req: RiderRequest, res) => {
  const { period = 'all', page = '1' } = req.query;
  if (typeof period !== 'string' || !['all', 'today', 'week', 'month'].includes(period)
      || typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) {
    return res.status(400).json({ success: false, message: 'Invalid history period or page.' });
  }
  try {
    const rider = await prisma.deliveryRider.findUnique({
      where: { userId: req.riderId },
      select: { id: true, isActive: true, user: { select: { isActive: true } } },
    });
    if (!rider?.isActive || !rider.user.isActive) {
      return res.status(403).json({ success: false, message: 'Active rider account required.' });
    }

    // India has a fixed UTC+05:30 offset. Compute calendar boundaries independently of server time zone.
    const now = new Date();
    const offset = 330 * 60_000;
    const local = new Date(now.getTime() + offset);
    const midnight = (day: number) =>
      new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), day) - offset);
    const starts = {
      today: midnight(local.getUTCDate()),
      week: midnight(local.getUTCDate() - (local.getUTCDay() + 6) % 7),
      month: midnight(1),
    };
    const completed = { riderId: rider.id, status: 'DELIVERED' as const };
    const since = (gte: Date) => ({ ...completed, deliveredAt: { gte, lte: now } });
    const count = (start: Date) => prisma.deliveryAssignment.count({ where: since(start) });
    const size = 10;
    const [today, week, month, rows] = await prisma.$transaction([
      count(starts.today), count(starts.week), count(starts.month),
      prisma.deliveryAssignment.findMany({
        where: period === 'all' ? completed : since(starts[period as keyof typeof starts]),
        orderBy: [{ deliveredAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
        skip: (Number(page) - 1) * size,
        take: size + 1,
        select: {
          id: true, deliveredAt: true, pickedUpAt: true,
          order: { select: { orderNumber: true } },
        },
      }),
    ], { isolationLevel: 'RepeatableRead' });
    const deliveries = rows.slice(0, size).map(({ id, order, pickedUpAt, deliveredAt }) => ({
      id, orderNumber: order.orderNumber, deliveredAt,
      durationMinutes: pickedUpAt && deliveredAt && deliveredAt >= pickedUpAt
        ? Math.round((deliveredAt.getTime() - pickedUpAt.getTime()) / 60_000) : null,
    }));
    return res.json({ success: true, counts: { today, week, month }, deliveries, hasMore: rows.length > size });
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to load delivery history.' });
  }
});

router.get('/assignments', requireRider, async (req: RiderRequest, res) => {
  try {
    const rider = await prisma.deliveryRider.findUnique({ where: { userId: req.riderId } });
    if (!rider) return res.status(404).json({ success: false, message: 'Rider profile not found.' });
    const assignments = await prisma.deliveryAssignment.findMany({
      where: { riderId: rider.id, status: { in: [...activeStatuses] } },
      include: { order: { include: { customer: { select: { fullName: true, phone: true } }, items: true, address: true } } },
      orderBy: { assignedAt: 'desc' },
    });
    return res.json({ success: true, assignments, isOnline: rider.isOnline });
  } catch (error) {
    console.error('Rider assignments error:', error);
    return res.status(500).json({ success: false, message: 'Unable to load assignments.' });
  }
});

const sharingStatuses = ['ACCEPTED', 'AT_RESTAURANT', 'PICKED_UP', 'OUT_FOR_DELIVERY'];

// A locked device needs only permission to upload fixes for this assignment.
router.post('/assignments/:id/background', requireRider, async (req: RiderRequest, res) => {
  const id = getStringParamForLocation(req);
  try {
    const assignment = await prisma.deliveryAssignment.findFirst({
      where: { id, rider: { userId: req.riderId, isActive: true, user: { isActive: true } } },
      select: { assignedAt: true, status: true },
    });
    if (!assignment || !sharingStatuses.includes(assignment.status)) {
      return res.status(409).json({ message: 'Active delivery required.' });
    }
    const exp = Math.floor(Math.min(req.expires ?? 0, Date.now() + 6 * 3600000) / 1000);
    if (exp <= Date.now() / 1000) return res.status(401).json({ message: 'Sign in again.' });
    const grant = jwt.sign({
      role: 'DELIVERY_LOCATION', userId: req.riderId, assignmentId: id,
      assignedAt: assignment.assignedAt.getTime(), exp,
    }, JWT_SECRET);
    return res.json({ grant, expiresAt: exp * 1000 });
  } catch {
    return res.status(500).json({ message: 'Unable to enable background sharing.' });
  }
});

function getStringParamForLocation(req: Request) {
  return typeof req.params.id === 'string' ? req.params.id : req.params.id[0];
}

type LocationRequest = RiderRequest & { assignedAt?: number };

function allowLocation(req: LocationRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      const claims = jwt.verify(header.slice(7), JWT_SECRET) as jwt.JwtPayload;
      if (claims.role === 'DELIVERY_LOCATION' && claims.assignmentId === getStringParamForLocation(req)
          && typeof claims.userId === 'string' && typeof claims.assignedAt === 'number') {
        req.riderId = claims.userId;
        req.assignedAt = claims.assignedAt;
        return next();
      }
    } catch {
      return res.status(401).json({ message: 'Location permission expired.' });
    }
  }
  return requireRider(req, res, next);
}

router.post('/assignments/:id/location', allowLocation, async (req: LocationRequest, res) => {
  const assignmentId = typeof req.params.id === 'string' ? req.params.id : req.params.id[0];
  const { latitude, longitude } = req.body;
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return res.status(400).json({ success: false, message: 'Provide valid latitude and longitude values.' });
  }
  try {
    const rider = await prisma.deliveryRider.findFirst({
      where: { userId: req.riderId, isActive: true, user: { isActive: true } },
    });
    const assignment = await prisma.deliveryAssignment.findUnique({ where: { id: assignmentId } });
    if (!rider || !assignment || assignment.riderId !== rider.id ||
        (req.assignedAt !== undefined && assignment.assignedAt.getTime() !== req.assignedAt)) {
      return res.status(404).json({ success: false, message: 'Active assignment not found.' });
    }
    if (!sharingStatuses.includes(assignment.status)) {
      return res.status(409).json({ success: false, message: 'Location sharing is available only after accepting the delivery.' });
    }
    const location = await prisma.riderLocation.create({
      data: { riderId: rider.id, assignmentId: assignment.id, latitude, longitude },
      select: { latitude: true, longitude: true, recordedAt: true },
    });
    orderChanged(assignment.orderId, 'location');
    return res.json({ success: true, location });
  } catch (error) {
    console.error('Rider location update error:', error);
    return res.status(500).json({ success: false, message: 'Unable to update rider location.' });
  }
});

router.post('/assignments/:id/respond', requireRider, async (req: RiderRequest, res) => {
  const response = req.body.response;
  const assignmentId = typeof req.params.id === 'string' ? req.params.id : req.params.id[0];
  if (!['ACCEPT', 'REJECT'].includes(response)) return res.status(400).json({ success: false, message: 'Choose accept or reject.' });
  try {
    const rider = await prisma.deliveryRider.findUnique({ where: { userId: req.riderId } });
    if (!rider) return res.status(404).json({ success: false, message: 'Rider profile not found.' });
    const result = await prisma.$transaction(async (tx) => {
      const assignment = await tx.deliveryAssignment.findUnique({ where: { id: assignmentId }, include: { order: true } });
      if (!assignment || assignment.riderId !== rider.id) throw new Error('ASSIGNMENT_NOT_FOUND');
      if (response === 'ACCEPT' && !rider.isOnline) throw new Error('RIDER_OFFLINE');
      if (assignment.status !== 'ASSIGNED') throw new Error('OFFER_EXPIRED');
      if (Date.now() - assignment.assignedAt.getTime() >= 60_000) throw new Error('OFFER_EXPIRED');
      if (response === 'ACCEPT') {
        await tx.deliveryAssignment.update({ where: { id: assignment.id }, data: { status: 'ACCEPTED' } });
        await tx.order.update({ where: { id: assignment.orderId }, data: { status: 'RIDER_ASSIGNED' } });
        await tx.orderStatusHistory.create({ data: { orderId: assignment.orderId, status: 'RIDER_ASSIGNED', note: `Rider ${rider.id} accepted the delivery offer.` } });
        return { status: 'ACCEPTED', orderId: assignment.orderId };
      }
      await tx.orderStatusHistory.create({ data: { orderId: assignment.orderId, status: 'READY', note: `${OFFER_NOTE}${rider.id}:rejected` } });
      await tx.deliveryAssignment.update({ where: { id: assignment.id }, data: { status: 'CANCELLED' } });
      return { status: 'REJECTED', orderId: assignment.orderId };
    }, { isolationLevel: 'Serializable' });
    orderChanged(result.orderId);
    if (result.status === 'ACCEPTED') notifyCustomer(result.orderId, 'RIDER_ASSIGNED');
    if (result.status === 'REJECTED') await processReadyDeliveries();
    return res.json({ success: true, status: result.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'ASSIGNMENT_NOT_FOUND') return res.status(404).json({ success: false, message: 'Assignment not found.' });
    if (message === 'RIDER_OFFLINE') return res.status(409).json({ success: false, message: 'Go online before accepting a delivery offer.' });
    if (message === 'OFFER_EXPIRED') {
      await processReadyDeliveries();
      return res.status(409).json({ success: false, message: 'This offer has expired.' });
    }
    console.error('Rider response error:', error);
    return res.status(500).json({ success: false, message: 'Unable to respond to offer.' });
  }
});

router.patch('/assignments/:id/status', requireRider, async (req: RiderRequest, res) => {
  const assignmentId = typeof req.params.id === 'string' ? req.params.id : req.params.id[0];
  const transitions: Record<string, string[]> = { ACCEPTED: ['AT_RESTAURANT'], AT_RESTAURANT: ['PICKED_UP'], PICKED_UP: ['OUT_FOR_DELIVERY'], OUT_FOR_DELIVERY: ['DELIVERED'] };
  const status = req.body.status;
  if (typeof status !== 'string') return res.status(400).json({ success: false, message: 'Invalid delivery status.' });
  try {
    const rider = await prisma.deliveryRider.findUnique({ where: { userId: req.riderId } });
    const result = await prisma.$transaction(async (tx) => {
      const assignment = await tx.deliveryAssignment.findUnique({ where: { id: assignmentId } });
      if (!rider || !assignment || assignment.riderId !== rider.id) throw new Error('ASSIGNMENT_NOT_FOUND');
      if (!transitions[assignment.status]?.includes(status)) throw new Error('INVALID_TRANSITION');
      const updated = await tx.deliveryAssignment.update({ where: { id: assignment.id }, data: { status: status as any, ...(status === 'PICKED_UP' ? { pickedUpAt: new Date() } : {}), ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}) } });
      const orderStatus: Record<string, string> = { PICKED_UP: 'PICKED_UP', OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY', DELIVERED: 'DELIVERED' };
      if (orderStatus[status]) {
        await tx.order.update({ where: { id: assignment.orderId }, data: { status: orderStatus[status] as any } });
        await tx.orderStatusHistory.create({ data: { orderId: assignment.orderId, status: orderStatus[status] as any, note: `Rider updated delivery status to ${status}.` } });
      }
      return updated;
    });
    orderChanged(result.orderId);
    notifyCustomer(result.orderId, result.status);
    return res.json({ success: true, assignment: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'ASSIGNMENT_NOT_FOUND') return res.status(404).json({ success: false, message: 'Assignment not found.' });
    if (message === 'INVALID_TRANSITION') return res.status(400).json({ success: false, message: 'That delivery status transition is not allowed.' });
    console.error('Rider delivery update error:', error);
    return res.status(500).json({ success: false, message: 'Unable to update delivery.' });
  }
});

export async function processReadyDeliveries() {
  const readyOrders = await prisma.order.findMany({ where: { orderType: 'DELIVERY', status: 'READY' }, include: { deliveryAssignment: true, statusHistory: { orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'asc' } });
  for (const order of readyOrders) {
    try {
      const expiredRider = await prisma.$transaction(async (tx) => {
        const latest = await tx.order.findUnique({ where: { id: order.id }, select: { status: true } });
        if (latest?.status !== 'READY') return;
        let offerExpired = false;
        const current = await tx.deliveryAssignment.findUnique({ where: { orderId: order.id } });
        if (current && current.status !== 'CANCELLED') {
          if (current.status !== 'ASSIGNED' || Date.now() - current.assignedAt.getTime() < 60_000) return;
          offerExpired = true;
          await tx.orderStatusHistory.create({ data: { orderId: order.id, status: 'READY', note: `${OFFER_NOTE}${current.riderId}:timeout` } });
          await tx.deliveryAssignment.update({ where: { id: current.id }, data: { status: 'CANCELLED' } });
        }
        const history = await tx.orderStatusHistory.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } });
        const tried = new Set(history.filter((entry) => entry.note?.startsWith(OFFER_NOTE)).map((entry) => entry.note!.slice(OFFER_NOTE.length).split(':')[0]));
        const busy = await tx.deliveryAssignment.findMany({ where: { status: { in: [...activeStatuses] } }, select: { riderId: true } });
        const rider = await tx.deliveryRider.findFirst({ where: { isActive: true, isOnline: true, id: { notIn: [...tried] }, ...(busy.length ? { NOT: { id: { in: busy.map((item) => item.riderId) } } } : {}) }, orderBy: { createdAt: 'asc' } });
        if (!rider) {
          const lastAlert = history.filter((entry) => entry.note === `${ALERT_NOTE}open` || entry.note === `${ALERT_NOTE}resolved`).at(-1);
          if (lastAlert?.note !== `${ALERT_NOTE}open` && (!lastAlert || offerExpired)) await tx.orderStatusHistory.create({ data: { orderId: order.id, status: 'READY', note: `${ALERT_NOTE}open` } });
          return offerExpired ? current?.riderId : undefined;
        }
        if (current) await tx.deliveryAssignment.update({ where: { id: current.id }, data: { riderId: rider.id, status: 'ASSIGNED', assignedAt: new Date(), pickedUpAt: null, deliveredAt: null } });
        else await tx.deliveryAssignment.create({ data: { orderId: order.id, riderId: rider.id, status: 'ASSIGNED' } });
        await tx.orderStatusHistory.create({ data: { orderId: order.id, status: 'RIDER_ASSIGNED', note: `${OFFER_NOTE}${rider.id}:sent` } });
        const lastAlert = history.filter((entry) => entry.note === `${ALERT_NOTE}open` || entry.note === `${ALERT_NOTE}resolved`).at(-1);
        if (lastAlert?.note === `${ALERT_NOTE}open`) await tx.orderStatusHistory.create({ data: { orderId: order.id, status: 'RIDER_ASSIGNED', note: `${ALERT_NOTE}resolved` } });
        return offerExpired ? current?.riderId : null;
      }, { isolationLevel: 'Serializable' });
      if (expiredRider !== undefined) orderChanged(order.id);
      if (expiredRider) closeOffer(expiredRider, 'expired');
    } catch (error) {
      if (!(error && typeof error === 'object' && 'code' in error && error.code === 'P2034')) console.error('Automatic rider assignment error:', error);
    }
  }
}

export default router;
