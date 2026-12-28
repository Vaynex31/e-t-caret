import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PRODUCTS } from '../shared/products.mjs';
import { SHIPPING_FEE } from '../shared/commerce.mjs';
import { buildCheckoutParams, verifyStripeSignature, createAppServer } from '../server.mjs';

test('checkout uses catalog prices and returns the complete Stripe parameter set', () => {
  const product = PRODUCTS[0];
  const { params, totals } = buildCheckoutParams(
    [{ id: product.id, quantity: 1, price: 1 }],
    'http://127.0.0.1:3000',
    'musteri@example.com'
  );
  assert.equal(params.get('mode'), 'payment');
  assert.equal(params.get('customer_email'), 'musteri@example.com');
  assert.equal(params.get('line_items[0][price_data][unit_amount]'), String(product.price));
  assert.equal(params.get('line_items[0][quantity]'), '1');
  assert.equal(params.get('success_url'), 'http://127.0.0.1:3000/odeme-basarili.html?session_id={CHECKOUT_SESSION_ID}');
  assert.equal(params.get('cancel_url'), 'http://127.0.0.1:3000/odeme-iptal.html');
  assert.equal(params.get(`line_items[${totals.items.length}][price_data][unit_amount]`), String(SHIPPING_FEE));
  assert.equal(totals.total, product.price + SHIPPING_FEE);
});

test('checkout omits a shipping line when shipping is free', () => {
  const { params, totals } = buildCheckoutParams([{ id: PRODUCTS[0].id, quantity: 2 }], 'https://shop.example.com');
  assert.equal(totals.shipping, 0);
  assert.equal(params.get(`line_items[${totals.items.length}][quantity]`), null);
});

test('checkout rejects an invalid email before contacting Stripe', () => {
  assert.throws(
    () => buildCheckoutParams([{ id: PRODUCTS[0].id, quantity: 1 }], 'https://shop.example.com', 'invalid'),
    (error) => error.code === 'INVALID_EMAIL'
  );
});

test('Stripe webhook signatures are verified with timestamp tolerance', () => {
  const secret = 'whsec_test_only';
  const timestamp = 1700000000;
  const payload = Buffer.from('{"id":"evt_test","type":"checkout.session.completed"}');
  const signature = crypto.createHmac('sha256', secret)
    .update(Buffer.concat([Buffer.from(`${timestamp}.`), payload]))
    .digest('hex');
  const header = `t=${timestamp},v1=${signature}`;

  assert.equal(verifyStripeSignature(payload, header, secret, 300, timestamp + 10), true);
  assert.equal(verifyStripeSignature(Buffer.from('{"changed":true}'), header, secret, 300, timestamp + 10), false);
  assert.equal(verifyStripeSignature(payload, header, secret, 300, timestamp + 301), false);
  assert.equal(verifyStripeSignature(payload, 'invalid', secret, 300, timestamp), false);
});

test('server delivers the storefront and shared modules on loopback', async (t) => {
  const server = createAppServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(await page.text(), /NOVRA/);

  const moduleResponse = await fetch(`${baseUrl}/shared/products.mjs`);
  assert.equal(moduleResponse.status, 200);
  assert.match(moduleResponse.headers.get('content-type'), /text\/javascript/);

  const missing = await fetch(`${baseUrl}/api/missing`);
  assert.equal(missing.status, 404);

  const wrongMethod = await fetch(`${baseUrl}/`, { method: 'POST' });
  assert.equal(wrongMethod.status, 405);

  const invalidCheckout = await fetch(`${baseUrl}/api/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ id: 'unknown', quantity: 1 }], email: 'musteri@example.com' })
  });
  assert.equal(invalidCheckout.status, 400);
  assert.equal((await invalidCheckout.json()).code, 'INVALID_PRODUCT');
});
