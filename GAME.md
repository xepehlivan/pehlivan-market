# GAME.md — Market Oyunu

Bu dosya, oyun üzerinde çalışan yapay zekâ ajanı için çalışma talimatıdır. Her yeni sohbetin başında önce bunu oku.

## Hedef
- Three.js ile tarayıcıda çalışan market oyunu.
- Hedef cihaz: Özlem'in telefonu. Telefonda akıcı çalışmak, güzel görünmekten önemlidir.
- Oyunda 150'ye kadar yaya, minibüsler, market binası ve market içi var.

## Çalışma kuralları
1. Her değişiklikten önce son çalışan sürümü sakla (ör. `oyun_yedek_01.html`). Deneyleri ayrı kopyada yap.
2. Aynı anda tek konu üzerinde çalış. Sıra: önce oda ve raflar, sonra kasa, sonra buzdolabı ve ürünler.
3. Aynı hata iki kez tekrarlanırsa dur. Sorunu en küçük hâline indir, çalışan sürümü bozma, bana ne olduğunu anlat.
4. Her değişiklikten sonra kısa rapor ver: ne değişti, neyi denedin, ne denemedin, nasıl test edebilirim.
5. Çalıştıramadığın veya göremediğin şeyi "test edildi" diye yazma. "Test edilmedi" diye işaretle.
6. Ücretli bir şey (servis, indirme, abonelik) gerekiyorsa önce bana sor, fiyatı söyle.
7. Bir seferde her şeyi değiştirme. Çalışan kısımlara dokunma.

## 3D modeller (GLB, GLTFLoader)
- Dosyalar: `market_bina.glb`, `transporter_siyah.glb`, `transit_beyaz.glb`, `public/assets/chars.glb` (karakterler).
- Dosyalar oyunun HTML dosyasının yanındaki `models/` klasöründe durur.
- Her model bir kere yüklenir, gerekirse `clone` ile çoğaltılır.
- Ölçek, yön ve konum dosyanın başında tek bir yerden ayarlanabilir olsun.
- Model yüklenemezse eski kutu/silindir hâli yedek olarak çalışsın, oyun çökmesin.
- Tarayıcı yerel dosyayı doğrudan açınca modeli yüklemeyebilir. Bu durumda yerel sunucu ya da GitHub Pages ile açma adımlarını yaz.

## Karakterler (insanlar)
- Kenney "Mini Characters" (kenney.nl/assets/mini-characters, CC0 — ücretsiz, atıf zorunlu değil). 14 günlük karakter: erkek a–g, kadın a–f ve işçi (sarı baret + mavi tulum). Hepsinin elleri ve ayakkabıları var; saç, kıyafet ve görünüm farklı. Fantastik/asker/zombi karakterler kullanılmadı.
- Hepsi tek dosyada: `public/assets/chars.glb` (meshopt sıkıştırmalı, ~0,57 MB), tek ortak 512×512 doku ve materyal. Kaynak: `src/chars.ts`.
- Oyuncu işçi modelini kullanır, gövdeye kırmızı önlük eklenir. Diğer oyuncular, NPC'ler, müşteriler, mahalleli ve kayıp çocuk isimlerinden seçilen farklı modelleri kullanır (çocuk %66 ölçek). Bunlar iskelet klonudur (kişi başına 2 çizim), idle/walk/sprint animasyonları vardır.
- Sokak yayaları: model 6 kemik parçasına bölünür, varyant başına 6 `InstancedMesh` ile çizilir (14 varyant = en fazla 84 çağrı). Her yaya rastgele bir varyant alır. Oturma, düşme, zıplama, telefon ve el sallama pozları korunur.
- Model yüklenemezse eski prosedürel karakterler kalır; onlara da el ve ayakkabı eklendi.
- Ölçek (18.12): Kenney karakterleri tombul/büyük kafalı olduğu için CHAR_SCALE 2.66'dan 2.05'e indirildi. Yetişkin ~1.42 m, baretli işçi ~1.69 m; VW Transporter tavanı 1.95 m. İsim etiketi, emoji ve konuşma balonu yükseklikleri ile eldeki aksesuarlar CHAR_RATIO ile aynı oranda küçülür. Ölçeği değiştirmek için yalnızca src/chars.ts içindeki CHAR_SCALE değiştirilir.

## Sokak yüzeyleri (19.12, 1. adım)
- Asfalt ve kaldırım (kilit taşı) prosedürel PBR: renk + roughness + bump dokusu, dünya koordinatından UV (src/streetmat.ts). Market önü yol/kaldırımları aynı dokuları kullanır.
- Bordürler: ana caddeler ve kavşak yakınları kırmızı-beyaz boyalı, diğer yerler gri; şeritler dokuyla, geometri artmaz. Market önü kaldırım kenarı ve karşı kaldırım bordürü de kırmızı-beyaz.
- Rögar kapakları: 724 adet, tek InstancedMesh, kare düzlem + alfa kesme (kapak başına 2 üçgen).
- Kavşaklarda yaya geçitlerinin gerisinde dur çizgisi.

## Performans sınırları
- Aynı anda en fazla 30 yaya animasyonlu. Uzaktakiler basit hareketle ya da animasyonsuz.
- Kamera görüş alanı dışındakiler çizilmesin.
- Yaya sayısını 20-30'dan başlat. Kasma yoksa kademeli artır.
- Model yüz sayısı hedefi: karakter 3.000-10.000, araç 10.000-20.000, bina 20.000-30.000 üçgen.
- Doku en fazla 1024x1024.
- Aynı dokuyu paylaşan karakterlerde renk çeşitliliği için 3-4 hazır varyant kullan, her yayaya ayrı materyal verme.

## Market içi
- Çarpışma: insanlar birbirinin içinden geçmez (oyuncu ↔ yaya/NPC/müşteri/diğer oyuncular; yayalar birbirinden hafifçe ayrılır). Yayadayken raf, kasa, tezgâh, dolap, sepet, palet, ağaç, bank, çöp kutusu, baba, direk, lamba, durak ve park etmiş araçların içinden geçilmez.
- Duvar: açık krem boyalı duvar; kırmızı fayans yalnızca şarküterinin arkasında.
- Ön giriş: ortada kapı yok; kenarlarda iki kapı (solda bir, sağda bir — sağ kapı GLB cephesindeki kapı/basamak hizasında). Yönlendirme en yakın kapıyı gösterir.
- Marketin sağ tarafı dışarıdan sadece kaldırım: dışarıdayken iç mekân (duvar, tavan, zemin, raflar) gizlenir; GLB cephesinin sağına/soluna iç duvar veya raf taşmaz.
- Zemin: açık gri/mavi karo.
- Tavan: beyaz paneller ve floresan lambalar.
- Raflar: kırmızı alt gövde, sarı fiyat şeritli, 3-4 katlı. Ön yüze ürün dolu doku kaplanır.
- Kasa: kırmızı gövde, gri metal üst yüzey, yanında su bidonları.
- Buzdolabı: yeşil çerçeveli cam kapaklı içecek dolabı.
- Ayrıca sebze-meyve kasaları.
- Ürünleri tek tek modelleme. Renkli küçük kutular ve fotoğraf dokusu kullan.
- Raf, kasa gibi parçaları bir kere tanımla, `clone` ile çoğalt.

## Test
- Her adımdan sonra aynı rotayı yürü: dışarıdan başla, markete gir, rafların arasından geç, kasaya git, çık.
- Telefonda 60 saniyelik rotada ortalama kare süresini ve en kötü takılmayı not et.
- Bir değişiklikten önce ve sonra aynı kameradan karşılaştır.
- Oyunu temiz bir klasörden aç, eksik dosya veya yol hatası var mı bak.

## Teslim formatı
Her cevabın başında oyunu nasıl açacağımı ve kontrolleri yaz. Sonra şunları listele: doğruladıkların, doğrulayamadıkların, bilinen hata ve sıradaki tek değişiklik.

## Lisans
Karakter modelleri: Kenney Mini Characters, CC0 (kenney.nl).
Meshy ücretsiz plan modelleri CC BY 4.0 lisanslıdır. Oyunda görünür bir yerde şu satır bulunsun: "3D modeller Meshy.ai ile üretilmiştir."

## Sıradaki işler (güncel tut)
- [x] market_bina.glb oyuna yerleştirildi
- [x] transporter_siyah.glb
- [x] transit_beyaz.glb
- [x] Market içi: oda ve raflar
- [ ] Kasa, buzdolabı, sebze-meyve kasaları
- [ ] Yayalar (önce 20-30, sonra artır)
- [ ] Kedi ve kuş

## Sokak gerçekçiliği 2. adım: apartman cepheleri (19.12)
- `src/facade.ts`: 6 Bursa apartman cephesi (krem sıva, hardal, adaçayı/mint, somon, açık mozaik, krem + tuğla şerit) tek 3×2 atlasta (768×512), her biri için renk + roughness + bump + gece ışığı. Camlar parlak (~0.16), perde/tül/stor/panjur çeşitleri; sıva mat (~0.9), kat silmesi, denizlik altı kir izi. Tek materyal, varyant bina başına `aFacade` özniteliğiyle seçilir (ek çizim çağrısı yok). Cephe ve dükkân camları ortam haritasını alır.
- Dükkân cepheleri: üstte kepenk kutusu, bir varyantta yarı indirilmiş kepenk, cam yansıması, koyu baza; roughness haritasıyla vitrin camı parlak, kepenk mat. Tabela ve tenteler değişmedi.
- Mahalle: market ve 1. Işıklı Sk. yakınındaki dar sokaklarda karşıdan karşıya 12 bayrak/flama dizisi, tek birleştirilmiş mesh (1 çizim çağrısı).
- Yedek: `yedek-cephe-pbr-oncesi` (e45f46c).

## Sokak gerçekçiliği 3. adım: altın saat, keskin gölgeler, akşam/gece farları ve sokak lambaları (19.12)
- Gölge: güneş gölge kamerası ±46 m → ±40 m (oyuncuyu izler); hedef ışık uzayında gölge dokusu pikseli (texel) adımlarına yuvarlanır, yürürken gölge kenarları titremez. Gölge haritası çözünürlüğü değişmedi (mobil 1024, masaüstü 2048).
- Işık/atmosfer: altın saatte daha sıcak güneş (#ff8a3c), serin mavi gök dolgusu, gece biraz daha açık mavi dolgu ve yönlü ay ışığı; sis rengi ufuk rengiyle eşleşir.
- Araçlar: far camları ve kırmızı stop lambaları gece parlar; yumuşak, additive far konileri + yol üstünde far ışık havuzu (araç başına +1 düzlem, yalnız alacakaranlık/gece görünür). Gerçek PointLight yok.
- Sokak lambası haleleri ve zemin/dükkân ışık dokusu (`NIGHT.glow`) akşam biraz daha erken ve daha sıcak yanar. Bloom yalnız masaüstünde.
- Hata ayıklama: `window.__pm.setClock(0..1)` gün saatini sabitler (`null` ile gerçek döngüye döner).
- Yedek: `yedek-isik-far-oncesi` (6788e2c).

## Sokak gerçekçiliği 4. adım: mobil çizim çağrısı optimizasyonu (19.12)
- Profil (mobil 844×390, market önü): ~580 çizim çağrısının büyük kısmı tek tek çizilen küçük statik nesnelerdi: 146 ağaç parçası (gövde + taç), ~165 dokusuz kutu/direk/kasa, 16 bulutun ~64 parçası, trafik ışıkları. Kalabalık zaten InstancedMesh (varyant başına 6 çizim).
- `src/batch.ts` (`batchStatic`, sahne kurulduktan sonra bir kez çalışır): dünya ağaçları 120 m'lik hücrelerde InstancedMesh olur (taç rengi instanceColor ile aynı kalır); doğrudan sahneye eklenmiş dokusuz, opak, statik küçük nesneler malzeme özellikleri + gölge bayrağı aynı olanlarla 150 m'lik hücrelerde tek geometride birleşir (renk vertex color'a taşınır); her bulutun parçaları tek mesh olur.
- Dokunulmayanlar: kapı panelleri, `facadeHide`, `marketUpper`, gece malzemeleri (`NIGHT`), şeffaflar, çarpışma kutuları. Kamera ışını için `blockers` listesindeki birleşen nesneler sahnede görünmez olarak kalır (ışın testi görünmezliği dikkate almaz), çizilmez.
- Ölçüm (yerel, market önü): mobil çizim çağrısı 580 → 437, üçgen 649.155 → 649.370; masaüstü 574 → 438, üçgen 691.228 → 689.113. 0 hata.
- Yedek: `yedek-perf-chunk-oncesi` (fd690ba).

## Sokak gerçekçiliği 5. adım: sokak ve market içi ambiyansı (19.12)
- `src/audio.ts` içine `Ambience` eklendi; mevcut `AudioContext` ve ana kazancı kullanır, ses dosyası yoktur, mevcut efektler (korna, kapı, radyo…) aynı kaldı.
- Dışarısı: 3 sn'lik pembe gürültü döngüsü, alçak geçiren filtreden (380 Hz) geçen hafif şehir uğultusu; gece yaklaşık %45 kısılır. Gündüz dışarıda 3,5–9,5 sn arayla 2–4 kısa sinüs kuş cıvıltısı (rastgele sağ/sol), gece kuş yok.
- Market içi (`zone === 'in'`): dış uğultu ve kuşlar söner, daha boğuk (160 Hz) oda/klima tonu + 100 Hz dolap uğultusu açılır; geçişler `setTargetAtTime` ile yumuşak (~1–2 sn).
- Başlangıç: yalnız kullanıcı hareketinden sonra ("Markete gir" düğmesi ya da oyuna girdikten sonraki ilk dokunuş/tuş). Giriş ekranında hiç AudioContext oluşmaz.
- Ses düğmesi zaten vardı: masaüstünde sağ üstteki 🔊 (`#btnSound`, M tuşu), mobilde ☰ menüsündeki "🔊 Ses". Ambiyans aynı düğmeye ve `pm3_sound` tercihine bağlı; kayıtlı kapalı tercihle açılışta menü yazısı da 🔇 gösterir.
- Sekme arka plana geçince ses kısılır ve AudioContext askıya alınır (`suspended`), geri dönünce devam eder. Çıkışta (giriş ekranı) ambiyans susar.
- Kalıcı düğüm sayısı az (1 gürültü kaynağı, 2 filtre, 3 kazanç, 1 osilatör); kuşlar bitince serbest kalır. Çizime etkisi yok.
- Ölçüm (yerel, market önü, aynı anda): 4. adım kodu mobil 442, 5. adım kodu 443 çizim çağrısı; masaüstü ikisinde de 444. 0 hata, otomatik oynatma uyarısı yok.
- Yedek: `yedek-ses-ambiyans-oncesi` (53028c2).

## Arka apartman kapısı şifresi ve çatı mangalı (19.12, v2'den)
- `pehlivan-market-v2` projesindeki özellik taşındı: marketin sağ yan duvarında, "ARKA GİRİŞ" kapısının arkasında (z≈-8.6) "APARTMAN GİRİŞİ" kapısı ve yeşil LED'li diyafon var. Yaklaşınca "🔐 Apartman girişi (şifreli)" çıkar; E (mobilde E düğmesi) şifre tuş takımını (`#aptPin`) açar.
- Şifre v2 ile aynı: **493**. Yanlış şifrede ekran kırmızı titrer ve "❌ Hatalı şifre!" yazar. Doğru şifre çatı terasına çıkarır (yeni bölge `roof`).
- Çatı terası: kiremit zemin, korkuluklar, merdiven kulübesi ("MERDİVEN · İNİŞ"), kömürlü mangal, masa/tabureler, semaver, şemsiye, pergola ve gece yanan renkli ışıklar, saksılar. Teras yüksekliği GLB cephenin üstüne oturtulur.
- Mangal: E ile `off` → `lit` (🔥 Mangalı yak) → `cooking` (🍢 Köfte / sucuk pişir, 2,6 sn, duman) → `ready`; E ile yenince +40 XP, konfeti ve tekrar `lit`.
- Çıkış: merdiven kulübesi kapısında E → apartman kapısının önüne dönülür. Çatıdayken kayıtlı konum apartman kapısı önüdür.
- Performans: çatı terası (147 mesh) yalnız çatıdayken görünür. Apartman kapısının dokusuz, gece değişmeyen 12 parçası vertex color ile tek mesh oldu (gece camı, lamba ve tabela ayrı kaldı).
- Ölçüm (yerel, market önü, aynı anda): önceki sürüm mobil 437 / masaüstü 440 çizim çağrısı; bu sürüm mobil 440 / masaüstü 443. 0 hata.
- Yedek: `yedek-sifre-mangal-oncesi` (a960e05).

### Kapı bitişik (Ertuğrul: "Kapı direk binaya bitişik olsun")
Apartman kapısı duvardan yaklaşık 2,86 m açıktaydı: v2'deki gibi `bb.max.x + 0.04 = 17.03` konumuna konmuştu; bu değer tüm GLB'nin en dış noktası (ön taraftaki çıkıntı), zemin katın sağ duvarı değil. Zemin kat sağ duvar yüzü z=−8,6'da ölçümle x≈14,15 çıktı. Kapının arka yüzü artık bu yüze 3 cm gömülü (grup x=14,21), arada boşluk yok; tabela, saçak ve diyafon da kapıyla birlikte duvara geldi. Etkileşim noktası ve çatıdan iniş noktası değişmedi (oyuncu 15,6'da duruyor) ve eskisi gibi çalışıyor. Geri dönüş etiketi: `yedek-kapi-bitisik-oncesi` (→ 1f39017).

## Market içi kırmızı kasa, içecek dolabı ve manav kasaları (19.12)
- **Kasa:** mevcut kırmızı kasa tezgâhı korundu; üzerine koyu baza, sarı şerit, gri metal üstte siyah konveyör bandı ve silindirleri, barkod okuyucu camı, kasiyer ekranı ve tuş takımı eklendi. Kasanın sağ yanında, sigara dolabıyla arasındaki boşlukta 5 adet yarı saydam mavi 19 L su damacanası (2×2 + üstte 1) duruyor.
- **İçecek dolabı:** ofis ön duvarının önünde (x≈10,8, z≈2,5) yeşil çerçeveli, iki cam kapılı ve kulplu yüksek dolap. Işıklı arka panelde canvas dokulu şişe/kutu sıraları (su, ayran, soda, meyve suyu, kola) ve "🥤 SOĞUK İÇECEK" tabelası var. Görev "İçecek dolabını doldur" arkadaki eski dolapta (x −5, z −8,1) kalıyor, etkilenmez.
- **Manav kasaları:** ön vitrinin iç tarafında (x −8,8..−4,4, z≈8,95) içeri doğru eğik 5 ahşap kasa: domates, elma, portakal, muz, salatalık; her birinde sarı fiyat etiketi. Sol kapı (x −12,4), sağ kapı ve sepetler (x 3,7..5,4) açık; "Sebzeleri manava taşı" noktası (−8,6, 8,4) kasaların hemen önünde erişilebilir.
- Hepsi iç mekân grubunda (interiorGroup): dışarıdayken gizlenir, dışarıya taşmaz. Dokusuz statik parçalar prop başına tek vertex-color mesh'te birleşir; damacanalar ve meyveler InstancedMesh. Damacanalar, dolap ve kasalar için çarpışma kutusu eklendi; kasa/kuyruk görev noktaları (8, 4,3), (6,5, 6,8), (9,6, 4,3) boş kalır.
- Yedek: yedek-kasa-dolap-manav-oncesi (c2ba156).

## 4 katlı yürünür apartman, yarı ev / yarı mangal çatı katı ve duvara gömülü giriş (19.12)
- **Arka giriş kaldırıldı:** Sağ yan duvardaki `ARKA GİRİŞ` kapısı, tabelası ve `DOORS` kaydı tamamen silindi; market içi sağ duvar düz krem panelle kapatıldı.
- **Duvara gömülü apartman girişi:** `APARTMAN GİRİŞİ` kapısı, sundurması, şifreli diyafonu (493) ve tabelası GLB binanın gerçek zemin kat sağ duvar yüzüne (`x≈10,06, z=-7,2`) gömülü monte edildi; dışarıdaki sağ duvar çarpışması da gerçek duvar hizasına çekildi.
- **Fazlalık üst çatı tablası iptal edildi:** Binanın tepesindeki `y≈32,18` ekstra teras tablası tamamen kaldırıldı.
- **4 katlı yürünür apartman (`zone = 'apt'`):**
  - `493` şifresi doğrudan zemin kat apartman giriş holüne açılır (`SOKAĞA ÇIKIŞ` kapısıyla dışarı dönülür).
  - Ortadaki U-dönüşlü merdivenle **Zemin → 1. Kat → 2. Kat → 3. Kat → 4. Kat (Çatı Katı)** arasında kesintisiz yürünerek inilip çıkılır (`P.y` merdiven eğimine göre yumuşak yükselir/iner).
  - **1–3. katlar:** Her katta 2'şer adet girilebilir daire (`Daire 1–6`; parke, kilim, koltuk, sehpa, TV, yemek masası, mutfak tezgâhı ve Bursa manzaralı pencereler).
  - **4. kat (Çatı Katı, `y=14,4`):** Sağ yarı tek çatı dairesi (`Daire 7 · Çatı Katı`, kiremit çatılı), sol yarı açık hava mangal terası (`🔥 MANGAL`, masa, tabureler, semaver, şemsiye, pergola ışıkları; `E` yak → pişir → ye +40 XP).
- **Performans:** `aptGroup` yalnız apartmandayken (`zone === 'apt'`) görünür; dışarıda 0 ekstra çizim çağrısı. Kat başına dokusuz statik parçalar tek vertex-color mesh'te birleştirildi.
- Yedek: `yedek-apartman-4kat-oncesi` (dafd4e5).

## Marketin altında bodrum depo (19.12)
- Mevcut `Depo kapısı` arka duvardaki yükleme rampası kapısıdır (dışarı açılır); bodrum için ayrı bir giriş eklendi.
- **Giriş:** market deposunun sol arka köşesinde (x≈7,45, z≈-8,6) korkuluklu merdiven boşluğu + `⬇️ ALT KAT DEPO` / `DEPO MERDİVENİ` tabelaları. Önünde `[E]` / dokunmatik düğme ile `zone = 'depo'` olur; oyuncu bodrum merdiveninin üst sahanlığında (y=0) başlar.
- **Yürünebilir merdiven:** x 7,0..9,8 boyunca z −1,9 (üst, y=0) → z −7,9 (alt, y=−3,6); `P.y` eğime göre yumuşak değişir. Üst sahanlıkta `[E] ⬆️ Markete çık` market deposuna geri döndürür.
- **Bodrum (`depoGroup`):** beton karo zemin, briket duvarlar, asma floresanlar, 2 çelik raf sırası (koliler), koli yığınları, ahşap paletlerde 19 L damacanalar (InstancedMesh) ve içecek kolileri, el arabası, `⬆️ MARKETE ÇIKIŞ` tabelası. Duvar, raf ve paletler için çarpışma var.
- `depoGroup` yalnızca bodrumdayken görünür; merdiven girişi `interiorGroup` içinde, dışarıdayken gizli. Bodrumdayken kayıt güvenli market deposu noktasına (7,45, −6,6) yazılır. Depodaki koli yığını (7, −9) merdiven boşluğu için (11,2, −8,6) konumuna taşındı.
- Yedek: `yedek-market-depo-oncesi` (6d13ddf).

## Market içi gerçek fotoğraf uyumu (Foto 2, 3, 4 · 20.12)
- **Tavan & kolonlar:** Beyaz asma akustik ızgara tavan + gömme dikdörtgen LED paneller, koridorda 2 beyaz kare kolon (kırmızı süpürgelik, yan atıştırmalık askıları, ön kolonda yuvarlak gümüş duvar saati) ve üst duvarlarda vasistas pencereler.
- **Raflar & soğuk içecekler:** Beyaz gövdeli, kırmızı alt bazalı, sarı fiyat şeritli raflar; yeşil çift kapılı `Cappy` dolabı (üstünde 6'lı kola kolileri), yanında mavi `Pepsi` dolabı ve koridor yanında tel alışveriş sepetleri.
- **Şarküteri / kuruyemiş & manav:** Arka-sol köşede kırmızı fayans duvar + üst kare aspiratör, kavisli cam kuruyemiş dolabı, kırmızı `NESCAFÉ` rafı, kahverengi `Tadım` standı, sol koridorda 5 L mavi kapaklı su şişeleri (InstancedMesh) ve plastik manav kasaları; ön manav kasası çarpışması (-8,6, 8,4) görev noktasına 18 cm açıklık bırakacak şekilde geri çekildi.
- **Bodrum düzeltmesi:** `exitDepo()` çıkışında `depoGroup.visible = false` senkron olarak kapatılır.
- Yedek: `yedek-market-ici-foto-oncesi` (cebeb21).

## Market dış cephesi gerçek fotoğraf uyumu (Foto 5 · 20.12)
- **Üst tabela:** Tüm ön cephe boyunca gümüş/gri alüminyum kompozit bant, sağ-ortada büyük beyaz konturlu mercan-kırmızı `PEHLİVAN` yazısı, sağ kapı üstünde `Pehlivan MARKET` tabelası.
- **Kenar kapılar:** `Sol kapı` (`x=-12,8`) ve `Sağ kapı` (`x=8,8`) ön cephenin en sol ve en sağ kenarlarına hizalandı; her birinde koyu çerçeveli cam kapı ve 3 siyah granit basamak var.
- **Orta vitrinler & dış donatılar:** Ortada kapı yok; baklava desenli metal güvenlik ızgarası, orta-sağda kırmızı `ALGIDA / M mini` afişi, kaldırımda koruma kafesli ve beyaz oluklu yağmur çatılı 2 klima motoru, sol klima yanında eğik metal sergi rafı, en solda kırmızı `ALGIDA` tezgâhı + kırmızı şemsiye ve yeşil ağaç eklendi (tüm statik parçalar tek mesh'te birleşik, çarpışmalı).
- Yedek: `yedek-dis-cephe-foto-oncesi` (9e97c60).

## Supermarket Simulator Dönüşümü — Adım 1 (MO-25)
- **Zorunlu görevler kaldırıldı:** Otomatik telefon çağrıları (nextCallAt), görev paneli (#panel), görev hedef kutusu (#objBox) ve görev okları devre dışı bırakıldı. Tüm açık dünya (mahalle, araçlar, 4 katlı apartman/teras mangal, bodrum depo) serbestçe gezilebilir durumda korundu.
- **Üst HUD (#simHud):** Bakiye (₺1.250,00 başlangıç, localStorage pm_sim_v1), Mağaza Seviyesi (Sv. 1 + XP çubuğu), Gün & Saat (08:00–21:00), AÇIK / KAPALI düğmesi ve Günü Bitir düğmesi.
- **PehlivanOS Bilgisayar Terminali (src/sim.ts):** Market içinde kasa yanında (x=10.6, z=4.5) 3B masa + ekran. 8 temel ürün (Ekmek, Süt 1L, Makarna, Bisküvi & Çikolata, Soğuk İçecek, 5L Su, Manav, Kuruyemiş) için toptan koli siparişi (Market sekmesi) ve günlük özet (Yönetim sekmesi).
- **Koli Taşıma, Raf Dizme & Fiyat Belirleme:** Siparişler ön kaldırıma 3B koli olarak bırakılır; E ile taşınır (G ile bırakılır), yeşil halkalı rafa E ile dizilir. Koli taşımıyorken rafa E ile Fiyat Belirle (-5 / -1 / +1 / +5, maliyet/piyasa/kâr göstergesi) açılır.
- **Canlı Müşteri YZ & Kasa Mini Oyunu:** Ön girişteki AÇIK / KAPALI tabelası veya HUD ile mağaza açıldığında yapay zekâ müşteriler içeri girip stoklu raflardan alışveriş yapar, kırmızı kasada sıraya girer. Kasada barkod okutma (Tümünü Okut veya tek tek) + 50/50 Kredi Kartı (POS tuş takımı) veya Nakit (TL para üstü çekmecesi) ile ödeme tamamlanır, gün sonunda Gün Sonu Raporu ile ertesi sabaha (08:00) geçilir.

## Karakter Oluşturucu (MO-27)
- **Modüller:** src/charConfig.ts (türler, varyant grupları, localStorage pm_char_v1) ve src/charCreator.ts (canlı dönen 3B önizlemeli modal; kapanınca WebGLRenderer ve Avatar tamamen dispose edilir).
- **Seçenekler:** Cinsiyet (Erkek: 8 Kenney varyantı 0–6 + 13 İşçi; Kadın: 6 Kenney varyantı 7–12), Üst Kıyafet Rengi (10 renk), Alt/Pantolon Rengi (10 renk), Aksesuar (Yok, Şapka, Güneş Gözlüğü, Sırt Çantası, Market Önlüğü, Kral Tacı), Boy (Normal 1.0x / Çocuk (Selim) 0.82x) ve Rastgele düğmesi.
- **Giriş Noktaları & Eşzamanlama:** Giriş ekranında "Karakterini Oluştur" düğmesi + oyun içi üst HUD'da "🎨 Karakter" düğmesi. Oyuncu bazlı localStorage kaydı ve Supabase PresenceMeta.char üzerinden çok oyunculu canlı senkronizasyon.

## Telefon Testi Düzeltmeleri — 8 Madde (MO-26)
1. **Her zaman gündüz (Gece modu kapalı):** world.setTime() sabit aydınlık gündüz (day=1, night=0, dusk=0) olarak kilitlendi.
2. **Apartman duvar & merdiven çakışmaları giderildi:** Merdiven çekirdeği yan duvarları ile daire koridor duvarları ayrıştırıldı, üst üste binen kat tavan plakları temizlendi, 4. kat teras zemini merdiven boşluğu etrafından bölündü.
3. **Apartmanda depo/market içi görünmez:** syncZoneVis() ile in / out / apt / depo görünürlükleri kesinlikle birbirini dışlayacak şekilde kilitlendi.
4. **4. kat teras çıkış kapısı netleştirildi:** Merdiven sahanlığından terasa açılan 2.8m koyu çerçeveli kapı, açık cam kanat, parlak sarı eşik paspası ve yüksek kontrastlı "🔥 TERAS & MANGAL ÇIKIŞI →" tabelası eklendi.
5. **Apartman şifresi (493) sıkılaştırıldı:** enterApt() yalnız doğru 493 doğrulamasıyla açılır, yanlış 3 haneli kod anında reddedilir, dış mekânda katı bina çarpışma kutusu (outBuildingCol) ile duvardan sızma engellendi.
6. **Market kapatılınca müşteriler çıkar:** Mağaza KAPALI yapıldığında (veya 21:00'da) içerideki tüm müşteriler anında çıkışa yönlendirilir, eski sabit iç NPC'ler kaldırıldı.
7. **Cinsiyet–isim uyumu:** Tüm yerel NPC'ler, customers.ts ve sim.ts müşterileri kesin olarak erkek/kadın Türkçe isim ve uyumlu Kenney varyantıyla eşleştirildi.
8. **Sokak kalabalığı azaltıldı:** life.ts yaya hedefi 100 → 26'ya düşürüldü.

## Market Kazanç Lider Tablosu & Satış Kampanyaları (MO-28)
- **🏆 Lider Tablosu:** Her oyuncunun toplam market satış kazancı (totalEarned, ₺) oyuncu bazlı localStorage ve Supabase players.task_counts.marketEarned + PresenceMeta.marketEarned ile senkronize edilir. Üst HUD'daki "🏆 Lider" düğmesi tüm oyuncuları en yüksek ₺ kazanca göre sıralar (🥇/🥈/🥉 madalyaları, çevrimiçi göstergesi, #1 Lider başlığı).
- **📣 Satış Kampanyaları (PehlivanOS → Kampanya sekmesi):** 4 kampanya (Hafta Sonu Fırsatı %15, İçecek & Atıştırmalık Şöleni %20, Taze Manav & Ekmek Günleri %15, Büyük Pehlivan İndirimi %25). Aktif kampanya müşteri akınını (1.8×–2.5×), eşzamanlı müşteri kapasitesini (6–8) ve sepet büyüklüğünü artırır; kasada indirimli fiyat ve "🔥 -%X" etiketi gösterilir; market raflarının üstünde 3B kırmızı "🔥 KAMPANYA!" tabelaları görünür ve üst HUD'da geri sayım hapı yanar.

## Karakter Oluşturucu v2 & Net Kâr Sezonu (MO-29)
- **Daha fazla karakter seçeneği:** 3 sekmeli modal (Model & Ten / Saç & Gözlük / Kıyafet). 14 Kenney modeli korunur; Ten Rengi (Orijinal + 6 ton; yalnız baş ve eller, kıyafet etkilenmez), Saç/Başlık (9 seçenek) + Saç/Başlık Rengi (8), ayrı Gözlük yuvası (5), ayrı Kıyafet/Ekipman yuvası (7: Önlük, Kasa Yeleği, Sırt Çantası, Papyon, Kravat, Atkı), Üst/Alt renkler 18'er, Ayakkabı Rengi (8), Boy (Çocuk, Kısa, Normal, Uzun). 🎲 Rastgele tüm yeni seçenekleri de değiştirir. Eski pm_char_v1 kayıtları yeni yuvalara taşınır.
- **Yeni sezon (MARKET_SEASON = 2):** Market kaydı pm_sim_v2_<oyuncu>; eski pm_sim_v1* kayıtları açılışta silinir. Herkes ₺1.250 ve ₺0 Net Kâr ile başlar.
- **Net Kâr:** kasada her satılan ürün için (satış fiyatı − alış maliyeti) eklenir; kampanya başlatılınca kampanya ücreti düşülür. Stok siparişi kârı düşürmez. 🏆 Pehlivan Market Kâr Liderliği en yüksek Net Kâr'a göre sıralar; satırda Ciro · Gün · satış sayısı gösterilir. Yalnız marketSeason === 2 kayıtları listelenir.
- **?qa=1:** Otomatik testlerde Supabase players tablosuna yazılmaz.
- Yedek: `yedek-karakter-kar-sifirlama-oncesi` (51dbef0).
