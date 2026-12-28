import { PRODUCTS } from './products.mjs';

export const FREE_SHIPPING_THRESHOLD = 250000;
export const SHIPPING_FEE = 7990;
export const MAX_QUANTITY = 10;

export class CartError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CartError';
    this.code = code;
  }
}

export function normalizeCart(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new CartError('EMPTY_CART', 'Sepetiniz boş.');
  }
  if (items.length > 50) {
    throw new CartError('CART_TOO_LARGE', 'Sepet en fazla 50 farklı ürün içerebilir.');
  }

  const quantities = new Map();
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !PRODUCTS.some((product) => product.id === item.id)) {
      throw new CartError('INVALID_PRODUCT', 'Sepetinizdeki ürünlerden biri geçersiz.');
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new CartError('INVALID_QUANTITY', 'Ürün adetleri geçerli bir pozitif tam sayı olmalıdır.');
    }
    quantities.set(item.id, (quantities.get(item.id) || 0) + item.quantity);
  }

  return [...quantities.entries()].map(([id, quantity]) => {
    if (quantity > MAX_QUANTITY) {
      throw new CartError('QUANTITY_LIMIT', `Bir üründen en fazla ${MAX_QUANTITY} adet sipariş edebilirsiniz.`);
    }
    return { product: PRODUCTS.find((product) => product.id === id), quantity };
  });
}

export function calculateTotals(items) {
  const normalizedItems = normalizeCart(items);
  const subtotal = normalizedItems.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const shipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
  const itemCount = normalizedItems.reduce((sum, item) => sum + item.quantity, 0);
  return {
    items: normalizedItems,
    subtotal,
    shipping,
    total: subtotal + shipping,
    itemCount
  };
}

export function formatPrice(amount) {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 2
  }).format(amount / 100);
}
