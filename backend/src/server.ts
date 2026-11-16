
import customerRouter from './customer.js';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import adminRouter from './admin.js';
import riderRouter, { processReadyDeliveries } from './rider.js';
import { prisma } from './lib/prisma.js';

const app = express();
const PORT = 5000;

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
app.listen(PORT, () => {
  void processReadyDeliveries().catch((error) => console.error('Initial rider assignment scan failed:', error));
  setInterval(() => {
    void processReadyDeliveries().catch((error) => console.error('Rider assignment scan failed:', error));
  }, 5_000);
  console.log(`🔥 BLAZE CAFE API running at http://localhost:${PORT}`);
});
