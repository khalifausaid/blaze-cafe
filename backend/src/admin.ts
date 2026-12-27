
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { Router, Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { prisma } from './lib/prisma.js';
import { closeOffer } from './riderPush.js';
import { orderChanged } from './orderEvents.js';
import { notifyCustomer } from './customerPush.js';

const router = Router();

const uploadDirectory = path.resolve('uploads');

if (!fs.existsSync(uploadDirectory)) {
  fs.mkdirSync(uploadDirectory, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    callback(null, uploadDirectory);
  },
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(null, `food-${Date.now()}${extension}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return callback(new Error('Only JPG, PNG and WEBP images are allowed.'));
    }

    callback(null, true);
  },
});

function getStringParam(
  value: string | string[] | undefined
): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  return value.trim();
}

const JWT_SECRET: string = process.env.JWT_SECRET ?? '';
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is missing from backend .env');
}

type AdminRequest = Request & {
  isAdmin?: boolean;
};

function requireAdmin(
  req: AdminRequest,
  res: Response,
  next: NextFunction
) {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Admin authentication required',
    });
  }

  const token = authorization.slice(7);

  try {
    const decoded = jwt.verify(
  token,
  JWT_SECRET as string
) as jwt.JwtPayload;

if (decoded.role !== 'ADMIN') {
  return res.status(403).json({
    success: false,
    message: 'Admin access denied',
  });
}

    if (
  !decoded ||
  typeof decoded !== 'object' ||
  decoded.role !== 'ADMIN'
) {
  return res.status(403).json({
    success: false,
    message: 'Admin access denied',
  });
}

    req.isAdmin = true;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired login. Please sign in again.',
    });
  }
}

// Admin login
router.post('/login', (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (
    email !== process.env.ADMIN_EMAIL ||
    password !== process.env.ADMIN_PASSWORD
  ) {
    return res.status(401).json({
      success: false,
      message: 'Incorrect email or password',
    });
  }

  const token = jwt.sign(
    { role: 'ADMIN' },
    JWT_SECRET,
    { expiresIn: 28800 }
  );

  res.json({
    success: true,
    token,
    message: 'Admin login successful',
  });
});

// Get all products, including unavailable products
router.get('/products', requireAdmin, async (_req, res) => {
  try {
    const products = await prisma.product.findMany({
      include: {
        category: true,
      },
      orderBy: {
        name: 'asc',
      },
    });

    res.json({
      success: true,
      products,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Unable to load admin products',
    });
  }
});

// Update an existing product
router.patch(
  '/products/:id',
  requireAdmin,
  async (req: Request, res: Response) => {
    try {
      const {
        name,
        description,
        price,
        discountedPrice,
        imageUrl,
        isVeg,
        isBestseller,
        isAvailable,
        categoryId,
       preparationTime,
       trackInventory,
       stockQuantity,
      } = req.body;

      const data: Record<string, unknown> = {};

      if (name !== undefined) {
        if (typeof name !== 'string' || !name.trim()) {
          return res.status(400).json({ message: 'Invalid product name' });
        }
        data.name = name.trim();
      }

      if (description !== undefined) {
        data.description = description;
      }

      if (price !== undefined) {
        const value = Number(price);
        if (!Number.isFinite(value) || value < 0) {
          return res.status(400).json({ message: 'Invalid price' });
        }
        data.price = value;
      }

      if (discountedPrice !== undefined) {
        if (discountedPrice === null || discountedPrice === '') {
          data.discountedPrice = null;
        } else {
          const value = Number(discountedPrice);
          if (!Number.isFinite(value) || value < 0) {
            return res.status(400).json({ message: 'Invalid discounted price' });
          }
          data.discountedPrice = value;
        }
      }

      if (imageUrl !== undefined) {
        data.imageUrl = imageUrl;
      }

      if (isVeg !== undefined) data.isVeg = Boolean(isVeg);
      if (isBestseller !== undefined) data.isBestseller = Boolean(isBestseller);
      if (isAvailable !== undefined) data.isAvailable = Boolean(isAvailable);

     const productId = req.params.id;

if (
  typeof productId !== 'string' ||
  !productId.trim()
) {
  return res.status(400).json({
    success: false,
    message: 'Invalid product ID',
  });
}

if (categoryId !== undefined) data.categoryId = categoryId;
if (preparationTime !== undefined) {
  data.preparationTime = Math.max(1, Number(preparationTime) || 20);
}
if (trackInventory !== undefined) {
  data.trackInventory = Boolean(trackInventory);
}
if (stockQuantity !== undefined) {
  data.stockQuantity = Math.max(0, Number(stockQuantity) || 0);
}

const product = await prisma.product.update({
  where: { id: productId },
  data: data as any,
  include: { category: true },
});
      res.json({
        success: true,
        message: 'Product updated successfully',
        product,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({
        success: false,
        message: 'Unable to update product',
      });
    }
  }
);

// Generate a unique URL-friendly slug for products and categories.
function makeSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function uniqueProductSlug(name: string) {
  const base = makeSlug(name) || 'product';
  let slug = base;
  let count = 2;

  while (await prisma.product.findUnique({ where: { slug } })) {
    slug = `${base}-${count++}`;
  }

  return slug;
}

async function uniqueCategorySlug(name: string) {
  const base = makeSlug(name) || 'category';
  let slug = base;
  let count = 2;

  while (await prisma.category.findUnique({ where: { slug } })) {
    slug = `${base}-${count++}`;
  }

  return slug;
}

// CREATE PRODUCT
router.post('/products', requireAdmin, async (req, res) => {
  try {
    const {
      name,
      description,
      categoryId,
      price,
      discountedPrice,
      imageUrl,
      isVeg,
      isBestseller,
      preparationTime,
      isAvailable,
      trackInventory,
      stockQuantity,
    } = req.body;

    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof categoryId !== 'string' ||
      !categoryId.trim() ||
      typeof description !== 'string' ||
      !description.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Name, description and category are required.',
      });
    }

    const productPrice = Number(price);

    if (!Number.isFinite(productPrice) || productPrice < 0) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid product price.',
      });
    }

    const category = await prisma.category.findUnique({
      where: { id: categoryId },
    });

    if (!category || !category.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Please select an active category.',
      });
    }

    let salePrice: number | null = null;

    if (discountedPrice !== undefined && discountedPrice !== null && discountedPrice !== '') {
      salePrice = Number(discountedPrice);

      if (
        !Number.isFinite(salePrice) ||
        salePrice < 0 ||
        salePrice > productPrice
      ) {
        return res.status(400).json({
          success: false,
          message: 'Discounted price must be valid and no greater than the regular price.',
        });
      }
    }

    const product = await prisma.product.create({
      data: {
        name: name.trim(),
        slug: await uniqueProductSlug(name),
        description: description.trim(),
        categoryId,
        price: productPrice,
        discountedPrice: salePrice,
        imageUrl: imageUrl?.trim() || null,
        isVeg: Boolean(isVeg),
        isBestseller: Boolean(isBestseller),
        preparationTime: Math.max(1, Number(preparationTime) || 20),
        isAvailable: isAvailable !== false,
        trackInventory: Boolean(trackInventory),
        stockQuantity: Math.max(0, Number(stockQuantity) || 0),
      },
      include: { category: true },
    });

    res.status(201).json({
      success: true,
      message: 'Product created successfully.',
      product,
    });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to create product.',
    });
  }
});

// DELETE PRODUCT
router.delete('/products/:id', requireAdmin, async (req, res) => {
  try {
    const productId = getStringParam(req.params.id);

    if (!productId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID.',
      });
    }

    await prisma.product.delete({
      where: { id: productId },
    });

    res.json({
      success: true,
      message: 'Product deleted successfully.',
    });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(404).json({
      success: false,
      message: 'Product not found or could not be deleted.',
    });
  }
});

// LIST CATEGORIES
router.get('/categories', requireAdmin, async (_req, res) => {
  try {
    const categories = await prisma.category.findMany({
      orderBy: { displayOrder: 'asc' },
      include: {
        _count: { select: { products: true } },
      },
    });

    res.json({ success: true, categories });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Unable to load categories.',
    });
  }
});

// CREATE CATEGORY
router.post('/categories', requireAdmin, async (req, res) => {
  try {
    const { name, description, imageUrl, displayOrder } = req.body;

    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Category name is required.',
      });
    }

    const category = await prisma.category.create({
      data: {
        name: name.trim(),
        slug: await uniqueCategorySlug(name),
        description: description?.trim() || null,
        imageUrl: imageUrl?.trim() || null,
        displayOrder: Math.max(0, Number(displayOrder) || 0),
      },
    });

    res.status(201).json({
      success: true,
      message: 'Category created successfully.',
      category,
    });
  } catch (error) {
    console.error('Create category error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to create category. Check whether its name already exists.',
    });
  }
});

// UPDATE CATEGORY
router.patch('/categories/:id', requireAdmin, async (req, res) => {
  try {
    const categoryId = getStringParam(req.params.id);

if (!categoryId) {
  return res.status(400).json({
    success: false,
    message: 'Invalid category ID.',
  });
}
    const { name, description, imageUrl, displayOrder, isActive } = req.body;

    const data: {
      name?: string;
      slug?: string;
      description?: string | null;
      imageUrl?: string | null;
      displayOrder?: number;
      isActive?: boolean;
    } = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ message: 'Invalid category name.' });
      }

      data.name = name.trim();
      data.slug = await uniqueCategorySlug(name);
    }

    if (description !== undefined) data.description = description || null;
    if (imageUrl !== undefined) data.imageUrl = imageUrl || null;

    if (displayOrder !== undefined) {
      data.displayOrder = Math.max(0, Number(displayOrder) || 0);
    }

    if (isActive !== undefined) data.isActive = Boolean(isActive);

    const category = await prisma.category.update({
      where: { id: categoryId },
      data,
    });

    res.json({
      success: true,
      message: 'Category updated successfully.',
      category,
    });
  } catch (error) {
    console.error('Update category error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to update category.',
    });
  }
});

// DELETE CATEGORY — only when it has no products
router.delete('/categories/:id', requireAdmin, async (req, res) => {
  try {
    const categoryId = getStringParam(req.params.id);

    if (!categoryId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid category ID.',
      });
    }

    const productCount = await prisma.product.count({
      where: { categoryId },
    });

    if (productCount > 0) {
      return res.status(400).json({
        success: false,
        message: 'Move or delete this category’s products before deleting the category.',
      });
    }

    await prisma.category.delete({
      where: { id: categoryId },
    });

    res.json({
      success: true,
      message: 'Category deleted successfully.',
    });
  } catch (error) {
    console.error('Delete category error:', error);
    res.status(404).json({
      success: false,
      message: 'Category not found or could not be deleted.',
    });
  }
});

router.post(
  '/upload',
  requireAdmin,
  upload.single('image'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Please select an image.',
      });
    }

    res.status(201).json({
      success: true,
      imageUrl: `/uploads/${req.file.filename}`,
      message: 'Image uploaded successfully.',
    });
  }
);


// ------------------------------------------
// ADMIN: GET ALL CUSTOMER ORDERS
// ------------------------------------------

router.get('/orders', requireAdmin, async (req, res) => {
  try {
    const status = req.query.status;

    const validStatuses = [
      'PENDING_PAYMENT',
      'PLACED',
      'CONFIRMED',
      'PREPARING',
      'READY',
      'RIDER_ASSIGNED',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'CANCELLED',
      'REJECTED',
    ] as const;

    if (
      status &&
      (typeof status !== 'string' ||
        !validStatuses.includes(status as (typeof validStatuses)[number]))
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order status filter.',
      });
    }

    const orders = await prisma.order.findMany({
      where: status ? { status: status as (typeof validStatuses)[number] } : {},
      include: {
        customer: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
          },
        },
        items: true,
        payment: true,
        address: true,
        statusHistory: {
  orderBy: { createdAt: 'desc' },
},
deliveryAssignment: {
  include: {
    rider: {
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
          },
        },
      },
    },
  },
},
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return res.json({
      success: true,
      orders,
    });
  } catch (error) {
    console.error('Admin get orders error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to load customer orders.',
    });
  }
});


// ------------------------------------------
// ADMIN: UPDATE ORDER STATUS
// ------------------------------------------

router.patch('/orders/:id/status', requireAdmin, async (req, res) => {
  try {
    const orderId = getStringParam(req.params.id);
    const { status, note } = req.body;

    const validStatuses = [
      'PENDING_PAYMENT',
      'PLACED',
      'CONFIRMED',
      'PREPARING',
      'READY',
      'RIDER_ASSIGNED',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'CANCELLED',
      'REJECTED',
    ] as const;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    if (
      typeof status !== 'string' ||
      !validStatuses.includes(status as (typeof validStatuses)[number])
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order status.',
      });
    }

const updatedOrder = await prisma.$transaction(async (tx) => {
  const existingOrder = await tx.order.findUnique({
    where: { id: orderId },
  });

  if (!existingOrder) {
    return null;
  }

  const order = await tx.order.update({
    where: { id: orderId },
    data: {
      status: status as (typeof validStatuses)[number],
    },
  });

  await tx.orderStatusHistory.create({
    data: {
      orderId,
      status: status as (typeof validStatuses)[number],
      note:
        typeof note === 'string' && note.trim()
          ? note.trim()
          : 'Order status updated by admin.',
    },
  });

  if (status === 'CANCELLED' || status === 'REJECTED') {
    const assignment = await tx.deliveryAssignment.findUnique({ where: { orderId } });
    if (assignment && !['DELIVERED', 'CANCELLED'].includes(assignment.status)) {
      const changed = await tx.deliveryAssignment.updateMany({
        where: { id: assignment.id, riderId: assignment.riderId, status: assignment.status },
        data: { status: 'CANCELLED' },
      });
      if (changed.count) return { order, cancelledRider: assignment.riderId };
    }
  }

  if (status === 'DELIVERED') {
    const assignment = await tx.deliveryAssignment.findUnique({
      where: { orderId },
    });

    if (assignment && assignment.status !== 'DELIVERED') {
      await tx.deliveryAssignment.update({
        where: { id: assignment.id },
        data: {
          status: 'DELIVERED',
          deliveredAt: new Date(),
        },
      });
    }
  }

  return { order, cancelledRider: null };
});

    if (!updatedOrder) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    if (updatedOrder.cancelledRider) closeOffer(updatedOrder.cancelledRider, 'cancelled');
    notifyCustomer(orderId, updatedOrder.order.status);
    orderChanged(orderId);
    return res.json({
      success: true,
      message: 'Order status updated successfully.',
      order: updatedOrder.order,
    });
  } catch (error) {
    console.error('Admin update order status error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update order status.',
    });
  }
});

// ==========================================
// DELIVERY: GET ALL RIDERS
// ==========================================

router.get('/riders', requireAdmin, async (_req, res) => {
  try {
    const riders = await prisma.deliveryRider.findMany({
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return res.json({
      success: true,
      riders,
    });
  } catch (error) {
    console.error('Get riders error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to load delivery riders.',
    });
  }
});


// ==========================================
// DELIVERY: CREATE RIDER
// ==========================================

router.post('/riders', requireAdmin, async (req, res) => {
  try {
    const { fullName, email, phone, vehicleType, vehicleNumber, password } = req.body;

    if (
      typeof fullName !== 'string' ||
      !fullName.trim() ||
      typeof email !== 'string' ||
      !email.trim() ||
      typeof password !== 'string' || password.length < 8
    ) {
      return res.status(400).json({
        success: false,
        message: 'Rider name, email, and a password of at least 8 characters are required.',
      });
    }



    const existingUser = await prisma.user.findUnique({
      where: {
        email: email.trim().toLowerCase(),
      },
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'This email is already registered.',
      });
    }

    const rider = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone:
            typeof phone === 'string' && phone.trim()
              ? phone.trim()
              : null,
          passwordHash: await bcrypt.hash(password, 12),
          role: 'RIDER',
        },
      });

      return tx.deliveryRider.create({
        data: {
          userId: user.id,
          vehicleType:
            typeof vehicleType === 'string' ? vehicleType.trim() : null,
          vehicleNumber:
            typeof vehicleNumber === 'string'
              ? vehicleNumber.trim()
              : null,
          isOnline: true,
          isActive: true,
        },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
            },
          },
        },
      });
    });

    return res.status(201).json({
      success: true,
      message: 'Delivery rider created successfully.',
      rider,
    });
  } catch (error) {
    console.error('Create rider error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to create delivery rider.',
    });
  }
});

router.patch('/riders/:id/password', requireAdmin, async (req, res) => {
  const riderId = getStringParam(req.params.id);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!riderId || password.length < 8) return res.status(400).json({ success: false, message: 'Use a password with at least 8 characters.' });
  try {
    const rider = await prisma.deliveryRider.findUnique({ where: { id: riderId }, select: { userId: true } });
    if (!rider) return res.status(404).json({ success: false, message: 'Rider not found.' });
    await prisma.user.update({ where: { id: rider.userId }, data: { passwordHash: await bcrypt.hash(password, 12) } });
    return res.json({ success: true, message: 'Rider password updated.' });
  } catch (error) {
    console.error('Update rider password error:', error);
    return res.status(500).json({ success: false, message: 'Unable to update rider password.' });
  }
});

router.patch('/orders/:id/rider-alert', requireAdmin, async (req, res) => {
  const orderId = getStringParam(req.params.id);
  if (!orderId) return res.status(400).json({ success: false, message: 'Invalid order ID.' });
  try {
    const order = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true, status: true } });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    await prisma.orderStatusHistory.create({ data: { orderId, status: order.status, note: 'RIDER_ALERT:resolved' } });
    return res.json({ success: true, message: 'Rider alert cleared.' });
  } catch (error) {
    console.error('Clear rider alert error:', error);
    return res.status(500).json({ success: false, message: 'Unable to clear rider alert.' });
  }
});

// ==========================================
// DELIVERY: ASSIGN RIDER TO ORDER
// ==========================================

router.post('/orders/:id/assign-rider', requireAdmin, async (req, res) => {
  try {
    const orderId = getStringParam(req.params.id);
    const { riderId } = req.body;

    if (!orderId || typeof riderId !== 'string' || !riderId.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Valid order ID and rider ID are required.',
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { deliveryAssignment: true },
      });

      if (!order) throw new Error('ORDER_NOT_FOUND');

      if (order.orderType !== 'DELIVERY') {
        throw new Error('PICKUP_ORDER');
      }

      if (order.status !== 'READY') {
        throw new Error('ORDER_NOT_READY');
      }

      if (order.deliveryAssignment && order.deliveryAssignment.status !== 'CANCELLED') {
        throw new Error('RIDER_ALREADY_ASSIGNED');
      }

      const rider = await tx.deliveryRider.findUnique({
        where: { id: riderId.trim() },
      });

      if (!rider || !rider.isActive || !rider.isOnline) {
        throw new Error('RIDER_UNAVAILABLE');
      }

      const activeAssignment = await tx.deliveryAssignment.findFirst({
        where: {
          riderId: rider.id,
          status: {
            in: [
              'ASSIGNED',
              'ACCEPTED',
              'AT_RESTAURANT',
              'PICKED_UP',
              'OUT_FOR_DELIVERY',
            ],
          },
        },
      });

      if (activeAssignment) {
        throw new Error('RIDER_BUSY');
      }

      const assignment = order.deliveryAssignment
        ? await tx.deliveryAssignment.update({
            where: { id: order.deliveryAssignment.id },
            data: { riderId: rider.id, status: 'ASSIGNED', assignedAt: new Date(), pickedUpAt: null, deliveredAt: null },
          })
        : await tx.deliveryAssignment.create({
            data: { orderId, riderId: rider.id, status: 'ASSIGNED' },
          });

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          status: 'READY',
          note: `RIDER_OFFER:${rider.id}:sent`,
        },
      });

      return assignment;
    });

    orderChanged(orderId);
    return res.json({
      success: true,
      message: 'Rider assigned successfully.',
      assignment: result,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';

    const errors: Record<string, { status: number; message: string }> = {
      ORDER_NOT_FOUND: {
        status: 404,
        message: 'Order not found.',
      },
      PICKUP_ORDER: {
        status: 400,
        message: 'Riders cannot be assigned to pickup orders.',
      },
      ORDER_NOT_READY: {
        status: 400,
        message: 'Order must be READY before rider assignment.',
      },
      RIDER_ALREADY_ASSIGNED: {
        status: 409,
        message: 'This order already has a rider assigned.',
      },
      RIDER_UNAVAILABLE: {
        status: 400,
        message: 'Rider is unavailable or offline.',
      },
      RIDER_BUSY: {
        status: 409,
        message: 'This rider already has an active delivery.',
      },
    };

    const knownError = errors[message];

    if (knownError) {
      return res.status(knownError.status).json({
        success: false,
        message: knownError.message,
      });
    }

    console.error('Assign rider error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to assign rider.',
    });
  }
});

router.patch('/orders/:id/delivery-status', requireAdmin, async (req, res) => {
  try {
    const orderId = getStringParam(req.params.id);
    const { status } = req.body;

    const allowedStatuses = [
      'ACCEPTED',
      'AT_RESTAURANT',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ];

    if (!orderId || !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID or delivery status.',
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const assignment = await tx.deliveryAssignment.findUnique({
        where: { orderId },
        include: { rider: { include: { user: true } } },
      });

      if (!assignment) {
        throw new Error('ASSIGNMENT_NOT_FOUND');
      }

      // The rider portal may have already applied this same status while the
      // admin panel still shows its previous snapshot. Treat duplicate clicks
      // as successful and let the panel refresh to the current assignment.
      if (assignment.status === status) {
        return assignment;
      }

      const transitions: Record<string, string[]> = {
        ASSIGNED: ['ACCEPTED'],
        ACCEPTED: ['AT_RESTAURANT'],
        AT_RESTAURANT: ['PICKED_UP'],
        PICKED_UP: ['OUT_FOR_DELIVERY'],
        OUT_FOR_DELIVERY: ['DELIVERED'],
      };

      if (!transitions[assignment.status]?.includes(status)) {
        throw new Error('INVALID_TRANSITION');
      }

      const updatedAssignment = await tx.deliveryAssignment.update({
        where: { id: assignment.id },
        data: {
          status,
          ...(status === 'PICKED_UP' ? { pickedUpAt: new Date() } : {}),
          ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
        },
      });

      const orderStatusMap: Record<string, string> = {
        PICKED_UP: 'PICKED_UP',
        OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
        DELIVERED: 'DELIVERED',
      };

      const newOrderStatus = orderStatusMap[status];

      if (newOrderStatus) {
        await tx.order.update({
          where: { id: orderId },
          data: { status: newOrderStatus as any },
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId,
            status: newOrderStatus as any,
            note: `Delivery status updated to ${status}.`,
          },
        });
      }

      return updatedAssignment;
    });

    orderChanged(orderId);
    notifyCustomer(orderId, result.status === 'ACCEPTED' ? 'RIDER_ASSIGNED' : result.status);
    return res.json({
      success: true,
      message: 'Delivery status updated successfully.',
      assignment: result,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '';

    if (message === 'ASSIGNMENT_NOT_FOUND') {
      return res.status(404).json({
        success: false,
        message: 'No rider assignment found for this order.',
      });
    }

    if (message === 'INVALID_TRANSITION') {
      return res.status(400).json({
        success: false,
        message: 'This delivery status transition is not allowed.',
      });
    }

    console.error('Update delivery status error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update delivery status.',
    });
  }
});

// ==========================================
// DELIVERY: UPDATE SIMULATED RIDER LOCATION
// ==========================================
router.post('/orders/:id/location', requireAdmin, async (req, res) => {
  try {
    const orderId = getStringParam(req.params.id);
    const { latitude, longitude } = req.body;

    if (
      !orderId ||
      typeof latitude !== 'number' ||
      typeof longitude !== 'number' ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid order ID, latitude and longitude.',
      });
    }

    const assignment = await prisma.deliveryAssignment.findUnique({
      where: { orderId },
    });

    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: 'No rider assignment found for this order.',
      });
    }

    if (
      assignment.status === 'DELIVERED' ||
      assignment.status === 'CANCELLED'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Location cannot be updated for a completed delivery.',
      });
    }

    const location = await prisma.riderLocation.create({
      data: {
        riderId: assignment.riderId,
        assignmentId: assignment.id,
        latitude,
        longitude,
      },
    });

    orderChanged(orderId, 'location');
    return res.status(201).json({
      success: true,
      message: 'Rider location updated successfully.',
      location,
    });
  } catch (error) {
    console.error('Update rider location error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to update rider location.',
    });
  }
});

export default router;
