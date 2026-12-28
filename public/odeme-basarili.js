import { formatPrice } from './shared/commerce.mjs';

const byId = (id) => document.getElementById(id);

function showVerificationError(message) {
  byId('order-eyebrow').textContent = 'DOĞRULAMA HATASI';
  byId('order-title').textContent = 'Siparişi doğrulayamadık.';
  byId('order-description').textContent = 'Ödeme sonucu henüz doğrulanamadı. Size ücret yansıyıp yansımadığını banka veya ödeme sağlayıcısı hareketlerinizden kontrol edin.';
  byId('order-status-symbol').textContent = '!';
  byId('order-error').textContent = message;
  byId('order-error').hidden = false;
}

async function verifyOrder() {
  const sessionId = new URLSearchParams(window.location.search).get('session_id') || '';
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    byId('order-loading').hidden = true;
    showVerificationError('Sipariş oturumu bulunamadı. Sipariş onay e-postanızı kontrol edin veya bizimle iletişime geçin.');
    return;
  }

  try {
    const response = await fetch(`./api/checkout-session?session_id=${encodeURIComponent(sessionId)}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Sipariş bilgileri doğrulanamadı.');

    const isPaid = data.paymentStatus === 'paid';
    byId('order-eyebrow').textContent = isPaid ? 'TEŞEKKÜR EDERİZ' : 'ÖDEME ONAY BEKLİYOR';
    byId('order-title').textContent = isPaid ? 'Siparişiniz alındı.' : 'Ödemeniz onay bekliyor.';
    byId('order-description').textContent = isPaid
      ? 'Ödemeniz başarıyla tamamlandı. Sipariş detayları aşağıda; hazırlık süreciyle ilgili bilgiler e-posta adresinize gönderilecek.'
      : 'Stripe ödemeyi henüz tamamlanmış olarak işaretlemedi. Sepetiniz korundu; ödeme sağlayıcısından gelecek kesin sonucu bekleyin.';
    byId('order-status-icon').classList.toggle('success-icon', isPaid);
    byId('order-status-icon').classList.toggle('cancel-icon', !isPaid);
    byId('order-status-symbol').textContent = isPaid ? '✓' : '…';
    byId('order-number').textContent = `#${data.id.slice(-10).toUpperCase()}`;
    byId('order-status').textContent = isPaid ? 'Ödendi' : data.paymentStatus === 'unpaid' ? 'Ödeme bekleniyor' : 'İşleniyor';
    byId('order-total').textContent = Number.isInteger(data.amountTotal) ? formatPrice(data.amountTotal) : '—';
    byId('order-email').textContent = data.customerEmail || '—';
    byId('order-details').hidden = false;

    if (isPaid) {
      try {
        localStorage.removeItem('novra-cart-v1');
      } catch {
      }
    }
  } catch (error) {
    showVerificationError(error.message || 'Sipariş bilgileri şu anda doğrulanamıyor. Lütfen daha sonra tekrar deneyin.');
  } finally {
    byId('order-loading').hidden = true;
  }
}

verifyOrder();
