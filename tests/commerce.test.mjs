import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS } from '../shared/products.mjs';
import { calculateTotals, normalizeCart, formatPrice, FREE_SHIPPING_THRESHOLD, SHIPPING_FEE, MAX_QUANTITY } from '../shared/commerce.mjs';

test('product catalog has unique ids and valid prices', () => {
  const ids = new Set(PRODUCTS.map((product) => product.id));
  assert.equal(ids.size, PRODUCTS.length);
  for (const product of PRODUCTS) {
    assert.ok(Number.isInteger(product.price) && product.price > 0);
    assert.ok(product.name.length > 0);
    assert.ok(product.image.startsWith('https://'));
  }
});

test('calculates subtotal, shipping and total on the server-shared catalog', () => {
  const product = PRODUCTS[0];
  const totals = calculateTotals([{ id: product.id, quantity: 1, price: 1 }]);
  assert.equal(totals.subtotal, product.price);
  assert.equal(totals.shipping, SHIPPING_FEE);
  assert.equal(totals.total, product.price + SHIPPING_FEE);
  assert.equal(totals.itemCount, 1);
});

test('applies free shipping at the threshold', () => {
  const product = PRODUCTS[0];
  const totals = calculateTotals([{ id: product.id, quantity: 2 }]);
  assert.ok(totals.subtotal >= FREE_SHIPPING_THRESHOLD);
  assert.equal(totals.shipping, 0);
  assert.equal(totals.total, totals.subtotal);
});

test('combines duplicate product rows and enforces quantity limits', () => {
  const product = PRODUCTS[0];
  const normalized = normalizeCart([{ id: product.id, quantity: 1 }, { id: product.id, quantity: 2 }]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].quantity, 3);
  assert.throws(
    () => normalizeCart([{ id: product.id, quantity: MAX_QUANTITY + 1 }]),
    (error) => error.code === 'QUANTITY_LIMIT'
  );
});

test('rejects empty carts, unknown products and invalid quantities', () => {
  assert.throws(() => calculateTotals([]), (error) => error.code === 'EMPTY_CART');
  assert.throws(() => calculateTotals([{ id: 'unknown', quantity: 1 }]), (error) => error.code === 'INVALID_PRODUCT');
  assert.throws(() => calculateTotals([{ id: PRODUCTS[0].id, quantity: 0 }]), (error) => error.code === 'INVALID_QUANTITY');
  assert.throws(() => calculateTotals([{ id: PRODUCTS[0].id, quantity: 1.5 }]), (error) => error.code === 'INVALID_QUANTITY');
});

test('formats kurus as Turkish lira', () => {
  const formatted = formatPrice(249900);
  assert.ok(formatted.includes('2.499'));
  assert.ok(formatted.includes(',00'));
});
