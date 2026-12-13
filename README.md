# Pehlivan Market — Osmangazi / Bursa · Açık Dünya 🛒

Pehlivan Market görev oyununun **Three.js + TypeScript + Vite** ile yeniden yazılmış, **açık dünya** ve **çok oyunculu** sürümü.
Marketin içinde raf diz, kasayı aç, depoya mal say; dışarıda **Bursa Sebze-Meyve Hali**, **Toptancı deposu** ve **Banka / Kargo / Fatura** noktalarına git, mahalleye yardım et, puan topla, rütbe atla:
**Çırak → Tezgâhtar (150) → Reyon Sorumlusu (400) → Usta (800) → Pehlivan (1500)**.

## Özellikler
- **Açık dünya:** market içi (gondol raflar, manav, soğuk dolaplar, ekmek tezgâhı, dondurma dolabı, kasa, ofis, depo, yükleme rampası + kamyon), otomatik sürgülü kapı, Alemdar Mah. sokakları, komşu dükkanlar, Alemdar Parkı (fıskiye), sokak lambaları, ağaçlar, PEHLİVAN MARKET kamyoneti, arka planda Uludağ.
- **30 orijinal görev** (Manav, İçecek, Raf, Kasa, Ofis, Depo, Temizlik, Müşteri, Dış iş). Dış işler çok adımlı: ör. *Toptancıdan mal al → rampaya indir → rafa diz*. Aynı anda en fazla 3 görev; başkasının üstlendiği görev "Dolu" görünür.
- **8 mahalle yardımı** (5 dk'da bir yeniden çıkar) ve sürpriz patron bonusu.
- Üçüncü şahıs / birinci şahıs / yörünge kamera (V), sürükleyerek bakış, tekerlekle yakınlaştırma, duvar çarpışmalı kamera.
- Işık sütunlu görev işaretleri, yön oku, döner mini harita, Web Audio ses efektleri (M), emote'lar (1-5), mobil joystick + etkileşim + koş tuşu.
- **Supabase:** `players` tablosunda puan, rütbe, tamamlanan görevler, görev sayıları, aktif görev ilerlemesi ve **son konum (x, y, z, rot_y)** — oyuncu kaldığı yerden devam eder.
- **Gerçek zamanlı:** Realtime **Presence** (kim çevrimiçi), **Broadcast** (10 Hz konum/emote, 140 ms interpolasyon), **Postgres Changes** (canlı puan tablosu).
- Supabase yoksa **çevrimdışı mod**: localStorage'a kaydeder, aynı tarayıcıdaki sekmeler BroadcastChannel ile birbirini görür.

## Kontroller
| Tuş | İşlev |
|---|---|
| WASD / Oklar | Yürü (Shift: koş) |
| E / Boşluk / Tıkla | Görevi üstlen / çalış / durdur |
| Fare sürükle, tekerlek | Kamera döndür / yakınlaştır |
| V | Kamera modu · Tab: panel · M: ses · 1-5: emote |

## Kurulum
```bash
npm install
cp .env.example .env    # VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY yaz (isteğe bağlı)
npm run dev             # http://localhost:5173
npm run build           # dist/ (tsc --noEmit + vite build)
```
Bağlantı bilgileri yalnızca bu build ortam değişkenlerinden okunur; oyun içinde sunucu ayarı yoktur. Değişkenler yoksa (ör. yerel geliştirme) oyun sessizce **çevrimdışı modda** çalışır.

## Supabase kurulumu
1. supabase.com'da ücretsiz proje aç.
2. **SQL Editor** → `supabase/schema.sql` içeriğini çalıştır (tablo, indeksler, tetikleyici, RLS, realtime yayını).
3. **Authentication → Sign In / Providers → Anonymous sign-ins** seçeneğini **aç**. Her tarayıcı anonim kullanıcı alır; bir oyuncu satırını yalnızca sahibi güncelleyebilir. (Kapalıysa oyun yine çalışır, canlı görüş devam eder ama puanlar sadece yerel kaydedilir.)
4. **Project Settings → API**'den URL ve `anon` key'i al.

> Not: İsim, ilk girildiği cihaza bağlanır. Başka cihazdan aynı isimle girilirse "Bu isim başka bir cihazda kayıtlı" uyarısı çıkar.

## GitHub Pages
1. Repoyu GitHub'a gönder (`main` dalı).
2. **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions**: `VITE_SUPABASE_URL` ve `VITE_SUPABASE_ANON_KEY` ekle (secret veya variable).
4. Her push'ta `.github/workflows/deploy.yml` build alıp yayınlar: `https://xepehlivan.github.io/<repo>/`.

## Özel alan adı
`vite.config.ts` içindeki `base: './'` sayesinde aynı build kök alan adında da çalışır. Alan adını aldığında:
- Repo köküne tek satırlık `CNAME` dosyası ekle (ör. `pehlivanmarket.com`) — workflow onu `dist/`e kopyalar,
- DNS'te `CNAME → xepehlivan.github.io` (apex için GitHub'ın A kayıtları) tanımla, Settings → Pages'te alan adını gir ve HTTPS'i aç.

## Klasör yapısı
```
index.html            HUD ve giriş ekranı
src/main.ts           oyun döngüsü, kamera, girdi, görev mantığı, HUD, mini harita
src/world.ts          açık dünya (market, sokaklar, park, hal, toptancı, banka/kargo/fatura), çarpışma
src/avatar.ts         stilize karakterler, isim/rütbe etiketleri, emote, NPC'ler
src/net.ts            Supabase kalıcılık + Realtime (Presence/Broadcast/Postgres) ve çevrimdışı mod
src/data.ts           görevler, kategoriler, rütbeler, mahalle yardımları
src/audio.ts          Web Audio ses efektleri
src/styles.css        modern Türkçe arayüz
supabase/schema.sql   üretim SQL'i
.github/workflows/deploy.yml  GitHub Pages yayını
```


## Harita verisi

Mahalle (Kükürtlü / Osmangazi, Bursa; 1. Orhan Sokak çevresi ~1 km) OpenStreetMap verisinden üretildi: src/geo.json. Harita verisi © OpenStreetMap katkıcıları, ODbL lisansı altında.

## Kontroller

- Yürü: WASD/oklar · Koş: Shift · Kamera: sürükle (çift tık: fare kilidi), tekerlek: yakınlaştır
- Araç: yanına git, E (mobilde Bin) · W/S gaz-fren/geri · A/D direksiyon · Boşluk el freni · E/F in
- Kızgın müşteri: yanına git, E ile konuş, en nazik ve çözüm odaklı cevabı seç
