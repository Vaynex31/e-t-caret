import { PRODUCTS, CATEGORIES } from './shared/products.mjs';
import { calculateTotals, formatPrice, FREE_SHIPPING_THRESHOLD, MAX_QUANTITY } from './shared/commerce.mjs';

const STORAGE_KEY = 'novra-cart-v1';
const byId = (id) => document.getElementById(id);
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;

function loadCart() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(stored)) return [];
    return calculateTotals(stored).items.map(({ product, quantity }) => ({ id: product.id, quantity }));
  } catch {
    return [];
  }
}

let cart = loadCart();
let activeCategory = 'Tümü';
let searchQuery = '';
let sortOrder = 'featured';
let activeLayer = null;
let lastFocusedElement = null;

function saveCart() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
  } catch {
    showToast('Sepet bu tarayıcıda kalıcı olarak saklanamıyor.');
  }
}

function getTotals() {
  try {
    return calculateTotals(cart);
  } catch {
    return { items: [], subtotal: 0, shipping: 0, total: 0, itemCount: 0 };
  }
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  byId('toast-region').append(toast);
  window.setTimeout(() => {
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 250);
  }, 3200);
}

function productCard(product, index) {
  const rating = product.rating.toFixed(1).replace('.', ',');
  return `
    <article class="product-card">
      <div class="product-image-wrap">
        <button class="product-image-button" type="button" data-view="${product.id}" aria-label="${product.name} detaylarını görüntüle">
          <img src="${product.image}" alt="${product.imageAlt}" loading="${index < 4 ? 'eager' : 'lazy'}">
        </button>
        ${product.badge ? `<span class="product-badge">${product.badge}</span>` : ''}
        <button class="quick-view" type="button" data-view="${product.id}">Hızlı incele</button>
      </div>
      <div class="product-meta"><span>${product.category}</span><span class="product-rating"><span>★</span>${rating} (${product.reviews})</span></div>
      <h3 class="product-name"><button type="button" data-view="${product.id}">${product.name}</button></h3>
      <div class="product-bottom">
        <div class="product-pricing"><span class="product-price">${formatPrice(product.price)}</span>${product.oldPrice ? `<span class="old-price">${formatPrice(product.oldPrice)}</span>` : ''}</div>
        <button class="product-add" type="button" data-add="${product.id}" aria-label="${product.name} ürünü sepete ekle">${icon('bag')}<span>Ekle</span></button>
      </div>
    </article>`;
}

function renderCategories() {
  byId('category-filters').innerHTML = CATEGORIES.map((category) => `
    <button class="category-button" type="button" data-category="${category}" aria-pressed="${category === activeCategory}">${category}</button>`).join('');
}

function renderProducts() {
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase('tr-TR');
  const visibleProducts = PRODUCTS.filter((product) => {
    const matchesCategory = activeCategory === 'Tümü' || product.category === activeCategory;
    const searchableText = `${product.name} ${product.category} ${product.description}`.toLocaleLowerCase('tr-TR');
    return matchesCategory && (!normalizedQuery || searchableText.includes(normalizedQuery));
  });

  if (sortOrder === 'price-asc') visibleProducts.sort((a, b) => a.price - b.price);
  if (sortOrder === 'price-desc') visibleProducts.sort((a, b) => b.price - a.price);
  if (sortOrder === 'rating') visibleProducts.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews);

  byId('product-grid').innerHTML = visibleProducts.map(productCard).join('');
  byId('product-grid').hidden = visibleProducts.length === 0;
  byId('no-results').hidden = visibleProducts.length > 0;
  byId('result-count').textContent = `${visibleProducts.length} ürün gösteriliyor`;
}

function resetFilters() {
  activeCategory = 'Tümü';
  searchQuery = '';
  sortOrder = 'featured';
  byId('search-input').value = '';
  byId('sort-select').value = 'featured';
  renderCategories();
  renderProducts();
}

function renderCartItems(totals) {
  byId('cart-items').innerHTML = totals.items.map(({ product, quantity }) => `
    <article class="cart-item">
      <img class="cart-item-image" src="${product.image}" alt="${product.imageAlt}">
      <div class="cart-item-info">
        <span class="cart-item-category">${product.category}</span>
        <h3 class="cart-item-name">${product.name}</h3>
        <div class="cart-item-price">${formatPrice(product.price * quantity)}</div>
        <div class="quantity-control" aria-label="${product.name} adedi">
          <button type="button" data-cart-action="decrease" data-id="${product.id}" aria-label="Adedi azalt">−</button>
          <span>${quantity}</span>
          <button type="button" data-cart-action="increase" data-id="${product.id}" aria-label="Adedi artır">+</button>
        </div>
      </div>
      <button class="cart-item-remove" type="button" data-cart-action="remove" data-id="${product.id}" aria-label="${product.name} ürünü sepetten çıkar">${icon('trash')}</button>
    </article>`).join('');
}

function updateCartUI() {
  const totals = getTotals();
  const isEmpty = totals.items.length === 0;
  byId('cart-count').textContent = String(totals.itemCount);
  byId('cart-drawer-count').textContent = `(${totals.itemCount})`;
  byId('cart-toggle').setAttribute('aria-label', `Sepeti aç, ${totals.itemCount} ürün`);
  byId('cart-empty').hidden = !isEmpty;
  byId('cart-items').hidden = isEmpty;
  byId('cart-footer').hidden = isEmpty;
  byId('shipping-progress').hidden = isEmpty;

  if (isEmpty) {
    byId('cart-items').innerHTML = '';
    return;
  }

  renderCartItems(totals);
  byId('cart-subtotal').textContent = formatPrice(totals.subtotal);
  byId('cart-shipping').textContent = totals.shipping === 0 ? 'Ücretsiz' : formatPrice(totals.shipping);
  byId('cart-total').textContent = formatPrice(totals.total);

  const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - totals.subtotal);
  byId('shipping-message').textContent = remaining > 0
    ? `Ücretsiz kargo için ${formatPrice(remaining)} değerinde ürün daha ekleyin.`
    : 'Tebrikler! Bu siparişte kargo bizden.';
  byId('shipping-progress-bar').value = Math.min(totals.subtotal, FREE_SHIPPING_THRESHOLD);
}

function addToCart(productId, quantity = 1) {
  const product = PRODUCTS.find((item) => item.id === productId);
  if (!product) return false;
  const safeQuantity = Math.max(1, Math.min(MAX_QUANTITY, Number.parseInt(quantity, 10) || 1));
  const existing = cart.find((item) => item.id === productId);
  const nextQuantity = (existing?.quantity || 0) + safeQuantity;
  if (nextQuantity > MAX_QUANTITY) {
    showToast(`Bir üründen en fazla ${MAX_QUANTITY} adet ekleyebilirsiniz.`);
    return false;
  }
  if (existing) existing.quantity = nextQuantity;
  else cart.push({ id: productId, quantity: safeQuantity });
  saveCart();
  updateCartUI();
  showToast(`${product.name} sepete eklendi.`);
  return true;
}

function changeQuantity(productId, nextQuantity) {
  const product = PRODUCTS.find((item) => item.id === productId);
  if (!product) return;
  if (nextQuantity <= 0) {
    cart = cart.filter((item) => item.id !== productId);
    showToast(`${product.name} sepetten çıkarıldı.`);
  } else if (nextQuantity > MAX_QUANTITY) {
    showToast(`Bir üründen en fazla ${MAX_QUANTITY} adet sipariş edebilirsiniz.`);
    return;
  } else {
    const item = cart.find((entry) => entry.id === productId);
    if (item) item.quantity = nextQuantity;
  }
  saveCart();
  updateCartUI();
}

function focusableElements(layer) {
  return [...layer.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((element) => element.getClientRects().length > 0);
}

function openLayer(layer) {
  if (!activeLayer) lastFocusedElement = document.activeElement;
  if (activeLayer && activeLayer !== layer) {
    activeLayer.classList.remove('is-open');
    activeLayer.setAttribute('aria-hidden', 'true');
  }
  activeLayer = layer;
  byId('page-overlay').hidden = false;
  layer.classList.add('is-open');
  layer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
  window.requestAnimationFrame(() => focusableElements(layer)[0]?.focus());
}

function closeLayers(restoreFocus = true) {
  if (!activeLayer) return;
  activeLayer.classList.remove('is-open');
  activeLayer.setAttribute('aria-hidden', 'true');
  activeLayer = null;
  byId('page-overlay').hidden = true;
  document.body.classList.remove('no-scroll');
  const focusTarget = lastFocusedElement;
  lastFocusedElement = null;
  if (restoreFocus && focusTarget instanceof HTMLElement) focusTarget.focus();
}

function openCart() {
  updateCartUI();
  openLayer(byId('cart-drawer'));
}

function openProduct(productId) {
  const product = PRODUCTS.find((item) => item.id === productId);
  if (!product) return;
  const rating = product.rating.toFixed(1).replace('.', ',');
  byId('product-modal-content').innerHTML = `
    <article class="product-detail">
      <img class="product-detail-image" src="${product.image}" alt="${product.imageAlt}">
      <div class="product-detail-copy">
        <p class="eyebrow">${product.category}</p>
        <h2 id="product-modal-title">${product.name}</h2>
        <div class="detail-rating"><span>★</span> ${rating} · ${product.reviews} değerlendirme</div>
        <div class="detail-price">${formatPrice(product.price)}${product.oldPrice ? `<del>${formatPrice(product.oldPrice)}</del>` : ''}</div>
        <p class="detail-description">${product.description}</p>
        <ul class="detail-list">${product.details.map((detail) => `<li>${detail}</li>`).join('')}</ul>
        <div class="detail-actions">
          <input class="detail-quantity" id="detail-quantity" type="number" min="1" max="${MAX_QUANTITY}" value="1" aria-label="Ürün adedi">
          <button class="button button-secondary" type="button" data-modal-add="${product.id}">Sepete ekle</button>
        </div>
        <button class="button button-primary button-full detail-buy" type="button" data-modal-buy="${product.id}">Hemen satın al ${icon('arrow')}</button>
      </div>
    </article>`;
  openLayer(byId('product-modal'));
}

function renderCheckoutSummary() {
  const totals = getTotals();
  byId('checkout-summary').innerHTML = `
    <div class="checkout-summary-row"><span>Ürünler (${totals.itemCount} adet)</span><span>${formatPrice(totals.subtotal)}</span></div>
    <div class="checkout-summary-row"><span>Kargo</span><span>${totals.shipping === 0 ? 'Ücretsiz' : formatPrice(totals.shipping)}</span></div>
    <div class="checkout-summary-row"><span>Toplam</span><span>${formatPrice(totals.total)}</span></div>`;
}

function openCheckout() {
  if (cart.length === 0) {
    showToast('Ödemeye geçmek için sepetinize ürün ekleyin.');
    return;
  }
  renderCheckoutSummary();
  byId('checkout-error').hidden = true;
  openLayer(byId('checkout-modal'));
}

function setPaymentLoading(isLoading) {
  byId('payment-button').disabled = isLoading;
  byId('payment-button').setAttribute('aria-busy', String(isLoading));
  byId('payment-button-label').textContent = isLoading ? 'Güvenli ödeme hazırlanıyor…' : 'Güvenli ödemeye geç';
}

async function startCheckout(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const errorBox = byId('checkout-error');
  errorBox.hidden = true;
  setPaymentLoading(true);

  try {
    const response = await fetch('./api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: cart, email: byId('checkout-email').value.trim() })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || 'Ödeme başlatılamadı. Lütfen tekrar deneyin.');
      error.code = data.code || (['404', '405'].includes(String(response.status)) ? 'STATIC_HOSTING' : '');
      throw error;
    }
    const paymentUrl = new URL(data.url);
    if (paymentUrl.protocol !== 'https:' || paymentUrl.hostname !== 'checkout.stripe.com') {
      throw new Error('Ödeme sayfası adresi doğrulanamadı.');
    }
    window.location.assign(paymentUrl.href);
  } catch (error) {
    errorBox.textContent = error.code === 'PAYMENTS_NOT_CONFIGURED'
      ? 'Demo modu: Gerçek ödemeler için Stripe anahtarları henüz eklenmedi. Site sahibi yapılandırmayı tamamladığında güvenli ödeme sayfası burada açılacak.'
      : error.code === 'STATIC_HOSTING'
        ? 'Statik demo modu: GitHub Pages ödeme API’sini çalıştıramaz. Gerçek ödeme için sitenin Node.js backend ile yayınlanması gerekir.'
        : error.message || 'Bağlantı kurulamadı. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.';
    errorBox.hidden = false;
    setPaymentLoading(false);
  }
}

function closeSearch() {
  byId('search-panel').hidden = true;
  byId('search-toggle').setAttribute('aria-expanded', 'false');
}

byId('category-filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  activeCategory = button.dataset.category;
  renderCategories();
  renderProducts();
});

byId('product-grid').addEventListener('click', (event) => {
  const addButton = event.target.closest('[data-add]');
  if (addButton) {
    addToCart(addButton.dataset.add);
    return;
  }
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) openProduct(viewButton.dataset.view);
});

byId('sort-select').addEventListener('change', (event) => {
  sortOrder = event.target.value;
  renderProducts();
});

byId('reset-filters').addEventListener('click', resetFilters);
byId('search-toggle').addEventListener('click', () => {
  const willOpen = byId('search-panel').hidden;
  byId('search-panel').hidden = !willOpen;
  byId('search-toggle').setAttribute('aria-expanded', String(willOpen));
  if (willOpen) byId('search-input').focus();
});
byId('search-close').addEventListener('click', closeSearch);
byId('search-input').addEventListener('input', (event) => {
  searchQuery = event.target.value;
  renderProducts();
});
byId('search-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    closeSearch();
    byId('products').scrollIntoView({ behavior: 'smooth' });
  }
});

byId('menu-toggle').addEventListener('click', () => {
  const willOpen = byId('mobile-nav').hidden;
  byId('mobile-nav').hidden = !willOpen;
  byId('menu-toggle').setAttribute('aria-expanded', String(willOpen));
  byId('menu-toggle').setAttribute('aria-label', willOpen ? 'Menüyü kapat' : 'Menüyü aç');
});
byId('mobile-nav').addEventListener('click', (event) => {
  if (event.target.closest('a')) {
    byId('mobile-nav').hidden = true;
    byId('menu-toggle').setAttribute('aria-expanded', 'false');
    byId('menu-toggle').setAttribute('aria-label', 'Menüyü aç');
  }
});

byId('cart-toggle').addEventListener('click', openCart);
byId('page-overlay').addEventListener('click', () => closeLayers());
byId('checkout-button').addEventListener('click', openCheckout);
byId('checkout-form').addEventListener('submit', startCheckout);

document.querySelectorAll('[data-close]').forEach((button) => {
  button.addEventListener('click', () => {
    const shouldScroll = button.hasAttribute('data-scroll-products');
    closeLayers();
    if (shouldScroll) byId('products').scrollIntoView({ behavior: 'smooth' });
  });
});

byId('cart-items').addEventListener('click', (event) => {
  const button = event.target.closest('[data-cart-action]');
  if (!button) return;
  const item = cart.find((entry) => entry.id === button.dataset.id);
  if (!item) return;
  if (button.dataset.cartAction === 'increase') changeQuantity(item.id, item.quantity + 1);
  if (button.dataset.cartAction === 'decrease') changeQuantity(item.id, item.quantity - 1);
  if (button.dataset.cartAction === 'remove') changeQuantity(item.id, 0);
});

byId('product-modal-content').addEventListener('click', (event) => {
  const addButton = event.target.closest('[data-modal-add]');
  const buyButton = event.target.closest('[data-modal-buy]');
  if (!addButton && !buyButton) return;
  const productId = addButton ? addButton.dataset.modalAdd : buyButton.dataset.modalBuy;
  const quantity = byId('detail-quantity').value;
  if (!addToCart(productId, quantity)) return;
  if (buyButton) openCheckout();
  else openCart();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeLayers();
    closeSearch();
    byId('mobile-nav').hidden = true;
    byId('menu-toggle').setAttribute('aria-expanded', 'false');
    byId('menu-toggle').setAttribute('aria-label', 'Menüyü aç');
  }
  if (event.key === 'Tab' && activeLayer) {
    const focusable = focusableElements(activeLayer);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
});

window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) {
    cart = loadCart();
    updateCartUI();
  }
});

if (window.location.hostname.endsWith('.github.io')) {
  byId('announcement-message').textContent = 'GitHub Pages statik demo · Gerçek ödeme için Node.js backend gerekir';
}

byId('year').textContent = new Date().getFullYear();
renderCategories();
renderProducts();
updateCartUI();
