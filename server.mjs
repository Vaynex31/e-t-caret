import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { calculateTotals, CartError } from './shared/commerce.mjs';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SHARED_DIR = path.join(ROOT_DIR, 'shared');
const MAX_BODY_SIZE = 20000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function setSecurityHeaders(res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' https://images.unsplash.com data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req, limit = MAX_BODY_SIZE) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) {
      throw new HttpError(413, 'BODY_TOO_LARGE', 'İstek boyutu çok büyük.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function getBaseUrl() {
  const configured = process.env.PUBLIC_BASE_URL;
  if (configured) {
    const url = new URL(configured);
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new HttpError(500, 'INVALID_BASE_URL', 'PUBLIC_BASE_URL geçerli bir HTTP adresi olmalıdır.');
    }
    return configured.replace(/\/$/, '');
  }
  return `http://127.0.0.1:${Number(process.env.PORT) || 3000}`;
}

async function stripeRequest(endpoint, options = {}) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new HttpError(503, 'PAYMENTS_NOT_CONFIGURED', 'Ödeme altyapısı henüz aktif değil.');
  }

  const response = await fetch(`https://api.stripe.com/v1${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...options.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error(`Stripe request failed: ${data.error?.code || response.status}`);
    throw new HttpError(502, 'PAYMENT_PROVIDER_ERROR', 'Ödeme oturumu oluşturulamadı. Lütfen tekrar deneyin.');
  }
  return data;
}

export function buildCheckoutParams(items, baseUrl, email = '') {
  const totals = calculateTotals(items);
  const normalizedEmail = email.trim();
  if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new CartError('INVALID_EMAIL', 'Geçerli bir e-posta adresi girin.');
  }

  const params = new URLSearchParams();
  params.append('mode', 'payment');
  params.append('locale', 'tr');
  params.append('submit_type', 'pay');
  params.append('success_url', `${baseUrl}/odeme-basarili.html?session_id={CHECKOUT_SESSION_ID}`);
  params.append('cancel_url', `${baseUrl}/odeme-iptal.html`);
  params.append('payment_method_types[0]', 'card');
  params.append('billing_address_collection', 'required');
  params.append('shipping_address_collection[allowed_countries][0]', 'TR');
  params.append('phone_number_collection[enabled]', 'true');
  params.append('allow_promotion_codes', 'true');
  params.append('payment_intent_data[description]', 'NOVRA siparişi');
  params.append('metadata[source]', 'novra-storefront');
  params.append('metadata[items]', totals.items.map((item) => `${item.product.id}x${item.quantity}`).join(','));
  if (normalizedEmail) {
    params.append('customer_email', normalizedEmail);
  }

  totals.items.forEach(({ product, quantity }, index) => {
    params.append(`line_items[${index}][quantity]`, String(quantity));
    params.append(`line_items[${index}][price_data][currency]`, 'try');
    params.append(`line_items[${index}][price_data][unit_amount]`, String(product.price));
    params.append(`line_items[${index}][price_data][product_data][name]`, product.name);
    params.append(`line_items[${index}][price_data][product_data][description]`, product.description);
    params.append(`line_items[${index}][price_data][product_data][images][0]`, product.image);
  });

  if (totals.shipping > 0) {
    const index = totals.items.length;
    params.append(`line_items[${index}][quantity]`, '1');
    params.append(`line_items[${index}][price_data][currency]`, 'try');
    params.append(`line_items[${index}][price_data][unit_amount]`, String(totals.shipping));
    params.append(`line_items[${index}][price_data][product_data][name]`, 'Kargo');
  }

  return { params, totals };
}

export function verifyStripeSignature(rawBody, header, secret, tolerance = 300, now = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) {
    return false;
  }
  const parts = Object.fromEntries(header.split(',').map((part) => {
    const separator = part.indexOf('=');
    return [part.slice(0, separator), part.slice(separator + 1)];
  }));
  const timestamp = Number(parts.t);
  if (!Number.isInteger(timestamp) || Math.abs(now - timestamp) > tolerance) {
    return false;
  }

  const expected = crypto.createHmac('sha256', secret)
    .update(Buffer.concat([Buffer.from(`${timestamp}.`), rawBody]))
    .digest();
  const signatures = header.split(',')
    .filter((part) => part.startsWith('v1='))
    .map((part) => part.slice(3))
    .filter((signature) => /^[a-f0-9]{64}$/i.test(signature));

  return signatures.some((signature) => {
    const candidate = Buffer.from(signature, 'hex');
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
  });
}

async function handleCheckout(req, res) {
  if (!req.headers['content-type']?.includes('application/json')) {
    throw new HttpError(415, 'INVALID_CONTENT_TYPE', 'Content-Type application/json olmalıdır.');
  }
  const rawBody = await readBody(req);
  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'İstek gövdesi geçerli JSON olmalıdır.');
  }
  if (!payload || typeof payload !== 'object' || typeof payload.email !== 'string') {
    throw new HttpError(400, 'INVALID_REQUEST', 'Sipariş bilgileri geçersiz.');
  }
  if (payload.email.length > 254) {
    throw new CartError('INVALID_EMAIL', 'E-posta adresi çok uzun.');
  }

  const { params } = buildCheckoutParams(payload.items, getBaseUrl(), payload.email);
  const session = await stripeRequest('/checkout/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params
  });
  if (!session.url) {
    throw new HttpError(502, 'PAYMENT_PROVIDER_ERROR', 'Ödeme sayfası adresi alınamadı.');
  }
  sendJson(res, 200, { url: session.url });
}

async function handleCheckoutSession(req, res, url) {
  const sessionId = url.searchParams.get('session_id') || '';
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    throw new HttpError(400, 'INVALID_SESSION', 'Ödeme oturumu geçersiz.');
  }
  const session = await stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}`);
  sendJson(res, 200, {
    id: session.id,
    status: session.status,
    paymentStatus: session.payment_status,
    amountTotal: session.amount_total,
    currency: session.currency,
    customerName: session.customer_details?.name || '',
    customerEmail: session.customer_details?.email || ''
  });
}

async function handleWebhook(req, res) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new HttpError(503, 'WEBHOOK_NOT_CONFIGURED', 'Webhook altyapısı henüz aktif değil.');
  }
  const rawBody = await readBody(req, 65536);
  if (!verifyStripeSignature(rawBody, req.headers['stripe-signature'], secret)) {
    throw new HttpError(400, 'INVALID_SIGNATURE', 'Webhook imzası geçersiz.');
  }
  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Webhook gövdesi geçerli JSON olmalıdır.');
  }
  console.info(`Stripe webhook received: ${event.id || 'unknown'} (${event.type || 'unknown'})`);
  sendJson(res, 200, { received: true });
}

async function handleApi(req, res, url) {
  const { pathname } = url;
  if (pathname === '/api/checkout' && req.method === 'POST') {
    return handleCheckout(req, res);
  }
  if (pathname === '/api/checkout-session' && req.method === 'GET') {
    return handleCheckoutSession(req, res, url);
  }
  if (pathname === '/api/stripe-webhook' && req.method === 'POST') {
    return handleWebhook(req, res);
  }
  if (['/api/checkout', '/api/checkout-session', '/api/stripe-webhook'].includes(pathname)) {
    res.setHeader('Allow', pathname === '/api/checkout-session' ? 'GET' : 'POST');
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Bu istek yöntemi desteklenmiyor.');
  }
  throw new HttpError(404, 'NOT_FOUND', 'API uç noktası bulunamadı.');
}

async function serveStatic(req, res, url) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Bu istek yöntemi desteklenmiyor.');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    throw new HttpError(400, 'INVALID_PATH', 'Dosya yolu geçersiz.');
  }
  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const isShared = relativePath.startsWith('shared/');
  const allowedRoot = isShared ? SHARED_DIR : PUBLIC_DIR;
  const filePath = isShared ? path.resolve(ROOT_DIR, relativePath) : path.resolve(PUBLIC_DIR, relativePath);
  if (filePath !== allowedRoot && !filePath.startsWith(`${allowedRoot}${path.sep}`)) {
    throw new HttpError(403, 'FORBIDDEN', 'Dosyaya erişim reddedildi.');
  }

  let fileStat;
  try {
    fileStat = await stat(filePath);
  } catch {
    throw new HttpError(404, 'NOT_FOUND', 'Sayfa bulunamadı.');
  }
  if (!fileStat.isFile()) {
    throw new HttpError(404, 'NOT_FOUND', 'Sayfa bulunamadı.');
  }

  res.writeHead(200, {
    'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Content-Length': fileStat.size,
    'Cache-Control': path.extname(filePath) === '.html' ? 'no-cache' : 'public, max-age=3600'
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(filePath).pipe(res);
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname === '/health' && req.method === 'GET') {
        sendJson(res, 200, { status: 'ok' });
      } else if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        await serveStatic(req, res, url);
      }
    } catch (error) {
      const status = error instanceof HttpError ? error.status : error instanceof CartError ? 400 : 500;
      const code = error.code || 'INTERNAL_ERROR';
      const message = status < 500 ? error.message : 'Beklenmeyen bir hata oluştu.';
      if (status >= 500) {
        console.error(`Request failed: ${code}`);
      }
      if (!res.headersSent) {
        sendJson(res, status, { code, message });
      } else {
        res.end();
      }
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  createAppServer().listen(port, host, () => {
    console.log(`NOVRA running at http://${host}:${port}`);
  });
}
