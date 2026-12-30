export type Product = { id: string; name: string; description?: string | null; price: string | number; discountedPrice?: string | number | null; imageUrl?: string | null; isAvailable: boolean; trackInventory?: boolean; stockQuantity?: number; category?: { name: string; slug: string }; };
export type Cart = Record<string, { product: Product; quantity: number }>;

export function limit(product: Product) {
  if (!product.isAvailable) return 0;
  return product.trackInventory ? Math.min(20, Math.max(0, product.stockQuantity ?? 0)) : 20;
}

export function adjust(cart: Cart, product: Product, delta: number): Cart {
  const quantity = (cart[product.id]?.quantity ?? 0) + delta;
  if (delta > 0 && quantity > limit(product)) return cart;
  const next = { ...cart };
  if (quantity <= 0) delete next[product.id];
  else next[product.id] = { product, quantity };
  return next;
}

export function reconcile(cart: Cart, products: Product[]): Cart {
  const byId = new Map(products.map(product => [product.id, product]));
  const next = { ...cart };
  for (const [id, line] of Object.entries(cart)) {
    const product = byId.get(id) ?? { ...line.product, isAvailable: false };
    next[id] = { ...line, product };
  }
  return next;
}
