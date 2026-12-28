import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from './lib/prisma.js';
import { orderChanged } from './orderEvents.js';
import { startTest, testAvailable, verifyTest } from './razorpayTest.js';
import { notifyCustomer, updateCustomerDevice } from './customerPush.js';

const router = Router();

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

type AuthenticatedRequest = Request & {
  customerId?: string;
  expires?: number;
};

function requireCustomer(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Please log in to continue.',
    });
  }

  try {
    const token = authorization.slice(7);
    const decoded = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;

    if (
      decoded.role !== 'CUSTOMER' ||
      typeof decoded.userId !== 'string'
    ) {
      return res.status(403).json({
        success: false,
        message: 'Customer access required.',
      });
    }

    (req as AuthenticatedRequest).customerId = decoded.userId;
    (req as AuthenticatedRequest).expires = Number(decoded.exp) * 1000;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Your session is invalid or expired. Please log in again.',
    });
  }
}

function getCustomerId(req: Request) {
  return (req as AuthenticatedRequest).customerId!;
}

// REGISTER
router.post('/register', async (req: Request, res: Response) => {
  try {
    const fullName =
      typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';

    const email =
      typeof req.body.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';

    const password =
      typeof req.body.password === 'string' ? req.body.password : '';

    const phone =
      typeof req.body.phone === 'string' ? req.body.phone.trim() : '';

    if (!fullName || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Name, email and password are required.',
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must contain at least 8 characters.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        fullName,
        email,
        phone: phone || null,
        passwordHash,
        role: 'CUSTOMER',
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
      },
    });

    const token = jwt.sign(
      { userId: user.id, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      token,
      user,
    });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json({
        success: false,
        message: 'An account with this email or phone already exists.',
      });
    }

    console.error('Customer registration error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to create your account.',
    });
  }
});

// LOGIN
router.post('/login', async (req: Request, res: Response) => {
  try {
    const email =
      typeof req.body.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';

    const password =
      typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (
      !user ||
      user.role !== 'CUSTOMER' ||
      !user.isActive ||
      !(await bcrypt.compare(password, user.passwordHash))
    ) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect email or password.',
      });
    }

    const token = jwt.sign(
      { userId: user.id, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Customer login error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to log in.',
    });
  }
});

router.post('/notifications', requireCustomer, async (req, res) => {
  const { address, enabled } = req.body ?? {};
  const expires = (req as AuthenticatedRequest).expires;
  if (typeof enabled !== 'boolean' || typeof address !== 'string' ||
      !/^Expo(nent)?PushToken\[[\w-]{8,200}\]$/.test(address) || !expires) {
    return res.status(400).json({ message: 'Invalid notification preference.' });
  }
  updateCustomerDevice(getCustomerId(req), address, expires, enabled);
  return res.json({ success: true });
});

// GET MY PROFILE
router.get('/me', requireCustomer, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: getCustomerId(req) },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        createdAt: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Customer account not found.',
      });
    }

    return res.json({ success: true, user });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Unable to load profile.',
    });
  }
});

// UPDATE MY PROFILE
router.patch('/me', requireCustomer, async (req, res) => {
  try {
    const data: {
      fullName?: string;
      phone?: string | null;
    } = {};

    if (req.body.fullName !== undefined) {
      if (
        typeof req.body.fullName !== 'string' ||
        !req.body.fullName.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: 'Please enter a valid name.',
        });
      }

      data.fullName = req.body.fullName.trim();
    }

    if (req.body.phone !== undefined) {
      data.phone =
        typeof req.body.phone === 'string' && req.body.phone.trim()
          ? req.body.phone.trim()
          : null;
    }

    const user = await prisma.user.update({
      where: { id: getCustomerId(req) },
      data,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
      },
    });

    return res.json({
      success: true,
      message: 'Profile updated successfully.',
      user,
    });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json({
        success: false,
        message: 'This phone number is already in use.',
      });
    }

    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Unable to update profile.',
    });
  }
});

// LIST MY ADDRESSES
router.get('/addresses', requireCustomer, async (req, res) => {
  try {
    const addresses = await prisma.address.findMany({
      where: { userId: getCustomerId(req) },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });

    return res.json({ success: true, addresses });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Unable to load addresses.',
    });
  }
});

// ADD ADDRESS
router.post('/addresses', requireCustomer, async (req, res) => {
  try {
    const {
      label,
      addressLine,
      landmark,
      city,
      state,
      postalCode,
      latitude,
      longitude,
      instructions,
      isDefault,
    } = req.body;

    if (
      !addressLine?.trim() ||
      !city?.trim() ||
      !state?.trim() ||
      !postalCode?.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'Address, city, state and postal code are required.',
      });
    }

    const userId = getCustomerId(req);

    const existingCount = await prisma.address.count({
      where: { userId },
    });

    const makeDefault = Boolean(isDefault) || existingCount === 0;

    if (makeDefault) {
      await prisma.address.updateMany({
        where: { userId },
        data: { isDefault: false },
      });
    }

    const address = await prisma.address.create({
      data: {
        userId,
        label: label?.trim() || 'Home',
        addressLine: addressLine.trim(),
        landmark: landmark?.trim() || null,
        city: city.trim(),
        state: state.trim(),
        postalCode: postalCode.trim(),
        latitude: latitude == null ? null : Number(latitude),
        longitude: longitude == null ? null : Number(longitude),
        instructions: instructions?.trim() || null,
        isDefault: makeDefault,
      },
    });

    return res.status(201).json({
      success: true,
      message: 'Address saved successfully.',
      address,
    });
  } catch (error) {
    console.error('Add address error:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to save address.',
    });
  }
});

// UPDATE MY ADDRESS
router.patch('/addresses/:id', requireCustomer, async (req, res) => {
  try {
    const userId = getCustomerId(req);
    const addressId = getStringParam(req.params.id);

if (!addressId) {
  return res.status(400).json({
    success: false,
    message: 'Invalid address ID.',
  });
}

    const existing = await prisma.address.findFirst({
      where: { id: addressId, userId },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Address not found.',
      });
    }

    const {
      label,
      addressLine,
      landmark,
      city,
      state,
      postalCode,
      latitude,
      longitude,
      instructions,
      isDefault,
    } = req.body;

    if (isDefault === true) {
      await prisma.address.updateMany({
        where: { userId },
        data: { isDefault: false },
      });
    }

    const address = await prisma.address.update({
      where: { id: addressId },
      data: {
        ...(label !== undefined && { label }),
        ...(addressLine !== undefined && { addressLine }),
        ...(landmark !== undefined && { landmark }),
        ...(city !== undefined && { city }),
        ...(state !== undefined && { state }),
        ...(postalCode !== undefined && { postalCode }),
        ...(latitude !== undefined && {
          latitude: latitude === null ? null : Number(latitude),
        }),
        ...(longitude !== undefined && {
          longitude: longitude === null ? null : Number(longitude),
        }),
        ...(instructions !== undefined && { instructions }),
        ...(isDefault !== undefined && { isDefault: Boolean(isDefault) }),
      },
    });

    return res.json({
      success: true,
      message: 'Address updated successfully.',
      address,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Unable to update address.',
    });
  }
});

// DELETE MY ADDRESS
router.delete('/addresses/:id', requireCustomer, async (req, res) => {
  try {
    const userId = getCustomerId(req);
    const addressId = getStringParam(req.params.id);

if (!addressId) {
  return res.status(400).json({
    success: false,
    message: 'Invalid address ID.',
  });
}

    const address = await prisma.address.findFirst({
      where: {
        id: addressId,
        userId,
      },
    });

    if (!address) {
      return res.status(404).json({
        success: false,
        message: 'Address not found.',
      });
    }

    await prisma.address.delete({
      where: { id: address.id },
    });

    if (address.isDefault) {
      const nextAddress = await prisma.address.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      });

      if (nextAddress) {
        await prisma.address.update({
          where: { id: nextAddress.id },
          data: { isDefault: true },
        });
      }
    }

    return res.json({
      success: true,
      message: 'Address deleted successfully.',
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Unable to delete address.',
    });
  }
});

// ------------------------------------------
// CUSTOMER ORDER CREATION
// ------------------------------------------

router.get('/razorpay/test', requireCustomer, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ enabled: testAvailable() });
});

router.post('/razorpay/test/verify', requireCustomer, (req, res) =>
  verifyTest(getCustomerId(req), req.body, res)
);

router.post('/razorpay/test', requireCustomer, (req, res) => checkout(req, res, true));
router.post('/orders', requireCustomer, (req, res) => checkout(req, res, false));

async function checkout(req: Request, res: Response, preview: boolean) {
  try {
    const customerId = getCustomerId(req);

    const {
      items,
      orderType = 'DELIVERY',
      addressId,
      paymentMethod,
      specialInstructions,
    } = req.body;

    if (!customerId) {
      return res.status(401).json({ message: 'Please log in again.' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Your cart is empty.' });
    }

    if (!['DELIVERY', 'PICKUP'].includes(orderType)) {
      return res.status(400).json({ message: 'Invalid order type.' });
    }

    if (!preview && !['DEMO_UPI', 'DEMO_CARD', 'CASH_ON_DELIVERY'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Invalid payment method.' });
    }

    if (orderType === 'DELIVERY' && !addressId) {
      return res.status(400).json({ message: 'Please select a delivery address.' });
    }

    // Validate cart quantities and product IDs.
    for (const item of items) {
      if (
        typeof item.productId !== 'string' ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 20
      ) {
        return res.status(400).json({ message: 'Invalid cart item or quantity.' });
      }
    }

    // Combine duplicate product IDs.
    const quantities = new Map<string, number>();

    for (const item of items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) || 0) + item.quantity
      );
    }

    for (const quantity of quantities.values()) {
      if (quantity > 20) {
        return res.status(400).json({ message: 'Maximum quantity per product is 20.' });
      }
    }

    const productIds = [...quantities.keys()];

    // Fetch current prices from the database.
    const products = await prisma.product.findMany({
      where: {
        id: { in: productIds },
        isActive: true,
        isAvailable: true,
      },
    });

    if (products.length !== productIds.length) {
      return res.status(400).json({
        message: 'One or more products are unavailable. Please refresh your cart.',
      });
    }

    // Verify delivery address belongs to this customer.
    let address: any = null;

    if (orderType === 'DELIVERY') {
      address = await prisma.address.findFirst({
        where: {
          id: addressId,
          userId: customerId,
        },
      });

      if (!address) {
        return res.status(400).json({ message: 'Invalid delivery address.' });
      }
    }

    const productMap = new Map(products.map((product) => [product.id, product]));

    let subtotal = 0;

    const orderItems = productIds.map((productId) => {
      const product = productMap.get(productId)!;
      const quantity = quantities.get(productId)!;

      if (product.trackInventory && product.stockQuantity < quantity) {
        throw new Error(`${product.name} does not have enough stock.`);
      }

      const unitPrice = Number(
        product.discountedPrice ?? product.price
      );

      const itemTotal = unitPrice * quantity;
      subtotal += itemTotal;

      return {
        productId: product.id,
        productName: product.name,
        unitPrice,
        quantity,
        itemTotal,
      };
    });

    subtotal = Number(subtotal.toFixed(2));

    const settings = await prisma.restaurantSetting.findFirst();

    const deliveryFee =
      orderType === 'DELIVERY'
        ? Number(settings?.deliveryFee ?? 30)
        : 0;

    const taxAmount = 0;
    const totalAmount = Number(
      (subtotal + deliveryFee + taxAmount).toFixed(2)
    );

    if (settings && subtotal < Number(settings.minimumOrder)) {
      return res.status(400).json({
        message: `Minimum order amount is ₹${Number(settings.minimumOrder).toFixed(2)}.`,
      });
    }

    // A gateway test never enters the cafe order or inventory transaction.
    if (preview) return startTest(customerId, totalAmount, res);

    // Demo payments are simulated. No real payment is processed.
    const isDemoPayment = paymentMethod !== 'CASH_ON_DELIVERY';

    const paymentStatus = isDemoPayment ? 'SUCCESS' : 'PENDING';

    const orderNumber =
      `BZ-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const addressSnapshot = address
      ? {
          label: address.label,
          addressLine: address.addressLine,
          landmark: address.landmark,
          city: address.city,
          state: address.state,
          postalCode: address.postalCode,
          instructions: address.instructions,
        }
      : undefined;

    const order = await prisma.$transaction(async (tx) => {
      // Reduce inventory safely when inventory tracking is enabled.
      for (const item of orderItems) {
        const product = productMap.get(item.productId)!;

        if (product.trackInventory) {
          const updated = await tx.product.updateMany({
            where: {
              id: product.id,
              isActive: true,
              isAvailable: true,
              stockQuantity: { gte: item.quantity },
            },
            data: {
              stockQuantity: { decrement: item.quantity },
            },
          });

          if (updated.count !== 1) {
            throw new Error(`${product.name} is no longer available in the requested quantity.`);
          }

          await tx.inventoryTransaction.create({
            data: {
              productId: product.id,
              changeType: 'SALE',
              quantity: -item.quantity,
              note: `Order ${orderNumber}`,
            },
          });
        }
      }

      return tx.order.create({
        data: {
          orderNumber,
          customerId,
          addressId: orderType === 'DELIVERY' ? addressId : null,
          orderType,
          addressSnapshot,
          subtotal,
          discount: 0,
          deliveryFee,
          taxAmount,
          totalAmount,
          paymentMethod,
          paymentStatus,
          status: 'PLACED',
          specialInstructions: specialInstructions || null,

          items: {
            create: orderItems,
          },

          payment: {
            create: {
              method: paymentMethod,
              status: paymentStatus,
              amount: totalAmount,
              currency: 'INR',
              demoOutcome: isDemoPayment
                ? 'SIMULATED_SUCCESS'
                : 'CASH_ON_DELIVERY',
            },
          },

          statusHistory: {
            create: {
              status: 'PLACED',
              note: 'Order placed by customer.',
            },
          },
        },
        include: {
          items: true,
          payment: true,
        },
      });
    });

    orderChanged(order.id);
    notifyCustomer(order.id, 'PLACED');
    return res.status(201).json({
      success: true,
      message: isDemoPayment
        ? 'Demo payment successful. Your order has been placed!'
        : 'Your order has been placed. Pay when your order arrives.',
      order,
    });
  } catch (error: any) {
    console.error('Create order error:', error);

    return res.status(400).json({
      message: error.message || 'Unable to place your order.',
    });
  }
}

// ------------------------------------------
// GET CUSTOMER ORDER HISTORY
// ------------------------------------------

router.get('/orders', requireCustomer, async (req, res) => {
  try {
    const customerId = getCustomerId(req);

    const orders = await prisma.order.findMany({
      where: { customerId },
      include: {
     items: true,
     payment: true,
     statusHistory: {
    orderBy: { createdAt: 'asc' },
  },
},
      orderBy: {
        createdAt: 'desc',
      },
    });

    return res.json({ success: true, orders });
  } catch (error) {
    console.error('Get orders error:', error);
    return res.status(500).json({ message: 'Unable to load your orders.' });
  }
});

// ------------------------------------------
// GET ONE CUSTOMER ORDER
// ------------------------------------------

router.get('/orders/:id', requireCustomer, async (req, res) => {
  try {
    const orderId = String(req.params.id);

    const order = await prisma.order.findFirst({
      where: {
  id: orderId,
  customerId: getCustomerId(req),
},
      include: {
        items: true,
        payment: true,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }

    return res.json({ success: true, order });
  } catch (error) {
    console.error('Get order error:', error);
    return res.status(500).json({ message: 'Unable to load this order.' });
  }
});

// ------------------------------------------
// CUSTOMER DELIVERY TRACKING
// ------------------------------------------

router.get('/orders/:id/tracking', requireCustomer, async (req, res) => {
  try {
    const customerId = getCustomerId(req);
    const orderId = getStringParam(req.params.id);

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const order = await prisma.order.findFirst({
      where: {
        id: orderId,
        customerId,
        orderType: 'DELIVERY',
      },
      include: {
        items: true,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
        },
        deliveryAssignment: {
          include: {
            rider: {
              include: {
                user: {
                  select: {
                    fullName: true,
                    phone: true,
                  },
                },
              },
            },
            locations: {
              orderBy: { recordedAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Delivery order not found.',
      });
    }

    const assignment = order.deliveryAssignment;
    const currentAssignment = assignment?.status === 'CANCELLED' ? null : assignment;

    return res.json({
      success: true,
      tracking: {
        orderNumber: order.orderNumber,
        orderStatus: order.status,
        address: order.addressSnapshot,
        statusHistory: order.statusHistory,
        rider: currentAssignment
          ? {
              name: currentAssignment.rider.user.fullName,
              phone: currentAssignment.rider.user.phone,
              vehicleType: currentAssignment.rider.vehicleType,
              vehicleNumber: currentAssignment.rider.vehicleNumber,
            }
          : null,
        deliveryStatus: currentAssignment?.status ?? null,
        latestLocation: currentAssignment?.locations.find(location =>
          location.riderId === currentAssignment.riderId &&
          location.recordedAt >= currentAssignment.assignedAt
        ) ?? null,
        assignedAt: currentAssignment?.assignedAt ?? null,
        pickedUpAt: currentAssignment?.pickedUpAt ?? null,
        deliveredAt: currentAssignment?.deliveredAt ?? null,
      },
    });
  } catch (error) {
    console.error('Customer delivery tracking error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to load delivery tracking.',
    });
  }
});

export default router;
