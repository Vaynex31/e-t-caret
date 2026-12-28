# NOVRA E-Ticaret

Bağımlılık gerektirmeyen, Türkçe ve mobil uyumlu bir e-ticaret vitrini. Ürün kataloğu, arama, kategori filtreleri, sıralama, ürün detayları, kalıcı sepet, kargo hesabı ve Stripe barındırılan ödeme akışı içerir.

## Özellikler

- Duyarlı ve erişilebilir mağaza arayüzü
- Ortak ürün kataloğundan beslenen ürün kartları ve detay pencereleri
- `localStorage` ile tarayıcıda kalıcı sepet
- Adet sınırları, ara toplam, kargo ve genel toplam hesapları
- 2.500 TL ve üzeri ücretsiz kargo
- Sunucu tarafında katalog fiyatlarını esas alan sipariş doğrulaması
- Kart verisini NOVRA sunucusunda toplamayan Stripe Checkout yönlendirmesi
- Ödeme başarı ve iptal sayfaları
- Stripe webhook imza doğrulaması
- Node.js yerleşik test çalışma aracıyla birim ve duman testleri

## Gereksinimler

- Node.js 20 veya üstü
- Gerçek ödeme almak için bir Stripe hesabı ve API anahtarları

Projede npm paketi veya harici JavaScript bağımlılığı yoktur.

## Yerel çalıştırma

```bash
cp .env.example .env
npm run dev
```

Ardından `http://127.0.0.1:3000` adresini açın. `.env` dosyası Git tarafından yok sayılır; gerçek anahtarları asla commit etmeyin.

Stripe anahtarı eklenmeden site demo modunda çalışır. Katalog ve sepet kullanılabilir; ödeme denemesinde gerçek bir ödeme oluşturulduğu iddia edilmez ve yapılandırma gerektiği açıkça gösterilir.

## Stripe yapılandırması

`.env` dosyasında şu değerleri ayarlayın:

```dotenv
PORT=3000
HOST=127.0.0.1
PUBLIC_BASE_URL=http://127.0.0.1:3000
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

- `STRIPE_SECRET_KEY`: Sunucu tarafında Checkout Session oluşturmak için kullanılır.
- `PUBLIC_BASE_URL`: Yayınlanan sitenin dış adresi olmalıdır. Stripe başarı ve iptal yönlendirmeleri bu adresten üretilir.
- `STRIPE_WEBHOOK_SECRET`: `/api/stripe-webhook` uç noktasını Stripe Dashboard'da webhook olarak ekledikten sonra verilen imzalama sırrıdır.

Webhook için şu olayları dinleyin:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`

Ödeme sayfası kart, fatura, telefon ve teslimat bilgilerini Stripe üzerinde toplar. Başarılı dönüşte tarayıcıdaki sepet temizlenir ve oturum Stripe üzerinden doğrulanır.

## Fly.io yayını

`Dockerfile` ve `fly.toml`, Node.js sunucusunu Fly.io’da çalıştırmak için hazırdır. Yapılandırmadaki uygulama adı `novra-eticaret-vaynex31`, bölgesi `fra` ve sitesi `https://novra-eticaret-vaynex31.fly.dev` adresidir. Uygulama adları genel olarak benzersizdir; ad alınmışsa `fly.toml` içindeki `app` ve `PUBLIC_BASE_URL` değerlerini birlikte değiştirin.

Yayın için Fly.io hesabınızda oturum açmış `flyctl` gerekir:

```bash
flyctl apps create novra-eticaret-vaynex31
flyctl deploy --remote-only
```

Fly.io, uygulamanın hazır olduğunu `/health` uç noktasından kontrol eder. Stripe gizli anahtarlarını Fly.io Dashboard’daki **Secrets** alanına ekleyin; anahtarları kodlara, PR açıklamalarına veya sohbet mesajlarına yazmayın. Stripe webhook adresi olarak `https://novra-eticaret-vaynex31.fly.dev/api/stripe-webhook` kullanın.

GitHub Pages iş akışı repodan kaldırılmıştır. Ancak mevcut Pages sitesini devre dışı bırakmak, repo dosyasını silmekten ayrı bir GitHub Pages ayarıdır.

## Üretime geçmeden önce

Bu sürüm bir mağaza ve ödeme başlangıç noktasıdır. Örnek ürünler, fiyatlar, puanları ve yorum sayıları demo içeriğidir; yayınlamadan önce gerçek bilgilerle değiştirin.

Sipariş kayıtları Stripe Dashboard'da görünür. Stok düşme, sipariş veritabanı, e-posta/SMS gönderimi ve kargo entegrasyonu gibi fulfillment işlemleri henüz otomatik değildir. Bunlar için doğrulanmış `/api/stripe-webhook` olaylarına kendi iş mantığınızı bağlayın. Üretimde HTTPS, güçlü gizli anahtar yönetimi, izleme ve yedekleme de yapılandırılmalıdır.

Node.js destekleyen bir barındırma servisinde `PUBLIC_BASE_URL`, `STRIPE_SECRET_KEY` ve `STRIPE_WEBHOOK_SECRET` ortam değişkenlerini servis sağlayıcının gizli değişken alanına ekleyin.

## Özelleştirme

- Ürünler, fiyatlar ve görseller: `shared/products.mjs`
- Kargo eşiği ve adet sınırı: `shared/commerce.mjs`
- Marka metinleri ve sayfalar: `public/`
- Renkler ve tipografi: `public/styles.css`
- Ödeme ve statik sunucu: `server.mjs`

Fiyatlar kuruş cinsinden tam sayı olarak tutulur. Örneğin `249900`, 2.499,00 TL demektir.

## Kontroller

```bash
npm run check
npm test
```

Üretim modu için `.env` zorunlu değildir; ortam değişkenlerini doğrudan sağlayıp şu komutu kullanabilirsiniz:

```bash
npm start
```

## Güvenlik notları

- Tarayıcıdan gelen fiyat alanları dikkate alınmaz; tutarlar ortak katalogdan yeniden hesaplanır.
- Kart bilgileri bu uygulamaya hiç gönderilmez.
- API gövde boyutları, ürün adetleri ve oturum kimlikleri doğrulanır.
- Webhook isteklerinde HMAC imzası ve zaman damgası toleransı kontrol edilir.
- Statik dosya sunumunda dizin dışına çıkış engellenir ve güvenlik başlıkları eklenir.
- `.env` ve log dosyaları Git kapsamı dışındadır.
