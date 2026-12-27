
import customerRouter from './customer.js';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import adminRouter from './admin.js';
import riderRouter, { processReadyDeliveries } from './rider.js';
import { scanOffers } from './riderPush.js';
import { attachOrderEvents } from './orderEvents.js';
import { prisma } from './lib/prisma.js';

const app = express();
const portValue = process.env.PORT?.trim() || '5000';
const PORT = Number(portValue);
if (!/^\d+$/.test(portValue) || !Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

// 1. CORS configuration — must come before all API routes
app.use(
  cors({
    origin: 'http://localhost:5173',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// 2. Parse JSON requests
app.use(express.json());

// Liveness does not depend on the database being available.
app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok' });
});

app.get('/api/ready', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'not_ready' });
  }
});

// 3. Static uploads
app.use('/uploads', express.static(path.resolve('uploads')));

// 4. API routers
app.use('/api/customer', customerRouter);
app.use('/api/admin', adminRouter);
app.use('/api/rider', riderRouter);

// GET: Products
app.get('/api/products', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();

    const products = await prisma.product.findMany({
      where: {
        isActive: true,
        ...(search
          ? {
              name: {
                contains: search,
                mode: 'insensitive',
              },
            }
          : {}),
        ...(category
          ? {
              category: {
                slug: category,
              },
            }
          : {}),
      },
      include: {
        category: true,
        variants: {
          where: { isActive: true },
        },
        addons: {
          where: { isAvailable: true },
        },
      },
      orderBy: [
        { isBestseller: 'desc' },
        { name: 'asc' },
      ],
    });

    res.json({
      success: true,
      count: products.length,
      products,
    });
  } catch (error) {
    console.error('Products API error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to load products',
    });
  }
});

// GET: Categories
app.get('/api/categories', async (_req, res) => {
  try {
    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
    });

    res.json({
      success: true,
      count: categories.length,
      categories,
    });
  } catch (error) {
    console.error('Categories API Error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to load categories',
    });
  }
});

// Start server
let activeScan: Promise<void> | undefined;
function scanDeliveries() {
  if (!activeScan) {
    activeScan = processReadyDeliveries()
      .then(() => {
        void scanOffers().catch(() => console.warn('Rider notification scan failed.'));
      })
      .catch(() => console.error('Rider assignment scan failed.'))
      .finally(() => { activeScan = undefined; });
  }
  return activeScan;
}

let scanTimer: NodeJS.Timeout | undefined;
const server = app.listen(PORT, () => {
  void scanDeliveries();
  scanTimer = setInterval(() => void scanDeliveries(), 5_000);
  scanTimer.unref();
  console.log(`🔥 BLAZE CAFE API running at http://localhost:${PORT}`);
});

const events = attachOrderEvents(server, process.env.JWT_SECRET!, async id => {
  const order = await prisma.order.findUnique({ where: { id }, select: { customerId: true } });
  return order?.customerId;
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (scanTimer) clearInterval(scanTimer);
  const timeout = setTimeout(() => {
    server.closeAllConnections();
    process.exit(1);
  }, 10_000);
  timeout.unref();
  try {
    await events.close();
    await activeScan;
    await prisma.$disconnect();
  } catch {
    console.error('Server shutdown did not complete cleanly.');
    process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
  }
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
