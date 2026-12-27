# SIM-CT 256 — Fizik tabanlı BT (CT) tarayıcı simülatörü

> **EĞİTİM AMAÇLI SİMÜLASYON.** Bu uygulama gerçek bir BT cihazını kontrol etmez ve X-ışını üretmez.
> Tüm anatomik görüntüler **analitik/prosedürel olarak üretilmiş sentetik bir fantomdan** hesaplanır;
> gerçek hasta verisi kullanılmaz ve görüntüler tanı amaçlı değildir.

Web tabanlı, etkileşimli bir çok kesitli BT simülatörü. İki yüzü vardır, ikisi de aynı fizik motorunu kullanır:

- **Kolay mod** (açılış): hiç bilgisi olmayan biri altı adımda hastayı yatırır, çekimi yapar, görüntüde organları
  bulur ve yaparken öğrenir.
- **Uzman modu**: gerçek bir konsoldaki gibi protokol, topogram, plan, tarama, rekonstrüksiyon ve ölçüm araçları.

Görüntüler, gerçek bir BT'nin veri toplama ve rekonstrüksiyon zincirinin yaklaşık fiziksel modelleriyle
**kesit kesit hesaplanır** — her kullanıcı girdisi (kVp, mAs, pitch, kalınlık, kernel, algoritma, FOV, matris,
kontrast zamanlaması, kol pozisyonu, metal implant, masa yüksekliği…) sonucu gerçekten değiştirir.

## Hızlı başlangıç

```bash
cd ct-simulator
npm install
npm run dev          # http://localhost:5173
npm test             # fizik birim testleri (Vitest)
npm run build        # dist/ (statik site)
npm run build:single # dist-single/index.html (tek dosya, worker'lar gömülü)
```

Gereksinimler: Node 22.12+, WebGL2 destekli modern tarayıcı (Chrome/Edge/Firefox/Safari 17+).

## Kolay mod

Sade dilli, adım adım ilerleyen açılış ekranı. Teknik ad ilk geçtiği yerde parantez içinde verilir, her terim
sözlükte açıklanır.

1. **Bölge seç** – röntgenin üstüne dokunarak ya da listeden: beyin, akciğer, karın, damarlar (aort), protezli kalça.
2. **Hastayı yatır** – masa yükselir; hasta, lazerlerle halkanın tam ortasına kaydırılır.
3. **Ön görüntü** – düz röntgen çekilir, çekilecek aralık üzerindeki çizgilerle seçilir. Eksik kalan yer söylenir.
4. **Ayar** – yalnızca üç karar: ne kadar ışın, ne kadar kalın kesit, yumuşak mı keskin mi. Hastanın alacağı ışın
   doğal radyasyonla karşılaştırılarak gösterilir.
5. **Çekim** – cihazın içi açılır; tüpün dönüşü ve toplanan gölgeler yavaşlatılmış olarak izlenir.
6. **İnceleme** – üç sekme:
   - *Bul*: "Soluk borusuna dokun" gibi görevler. Görüntüde dokunulan **her yerin adı** ve ne olduğu yazar.
   - *Değiştir*: "Hasta nefesini tutmasaydı", "Işını 5 kat azaltsaydık" gibi 15 deneme. Aynı hasta tek farkla
     yeniden çekilir, iki görüntü aradaki sürgüyle karşılaştırılır.
   - *Nasıl oluştu?*: gölgelerden kesitin açı açı nasıl hesaplandığı.

"Hazırlığı sen yap" düğmesi ilk beş adımı kullanıcı yerine yapar. "Aynı çekimi uzman ekranında aç" bağlantısı aynı
hastayı ve aynı ham veriyi uzman moduna taşır.

## Uzman modu iş akışı

1. **Hasta** – protokol seçimi (beyin, toraks, düşük doz akciğer, abdomen-pelvis, TAP, BT anjiyo, kalça/metal),
   vücut yapısı (zayıf/orta/obez), kol pozisyonu, metal implant, solunum (nefes tutuyor / yüzeysel / derin).
   “Hastayı masaya yatır” animasyonu.
2. **Konum** – masa yüksekliği/pozisyonu (basılı tutulan tuşlar veya kaydırıcılar), otomatik izomerkez,
   lazer hizalama, dikey merkezleme hatası göstergesi, gantriye giriş için çarpışma kilidi.
3. **Topogram** – AP veya lateral, kV/mA, uzunluk; masa hareketi ve satır satır oluşan scout görüntüsü.
4. **Plan** – topogram üzerinde sürüklenebilir başlangıç/bitiş çizgileri ve rekon FOV kutusu, ATCM mA eğrisi;
   kVp 70–150, mAs 10–800, rotasyon 0.25–1 s, pitch 0.5–1.5, kolimasyon 64/128/256×0.5 mm, kesit 0.5–10 mm,
   aralık, kernel (yumuşak doku/akciğer/kemik), FBP veya hibrit iteratif (seviye 1–5), MAR, saçılma düzeltmesi, DFOV, matris
   (256–1024), kontrast fazı ve gecikmesi, yön; CTDIvol/DLP/etkin doz/SSDE ve uyarılar.
5. **Tarama** – rotor hızlanması, kontrast geri sayımı, nefes komutu, X-ışını uyarısı, masa ilerlemesi,
   canlı sinogram + dedektör profili + aşamalı geri izdüşüm, gerçek zamanlı kV/mA/z/DLP ve ilerleme.
6. **Rekon / İnceleme** – retrospektif rekonstrüksiyon (aynı ham veri, farklı kernel/kalınlık/algoritma),
   görüntüleyici: W/L sürükleme ve ön ayarlar (beyin, inme, subdural, yumuşak doku, mediasten, karaciğer,
   akciğer, kemik, anjiyo, metal), pan/zoom, tekerlekle kesit kaydırma, sine, mesafe ölçümü, elips ROI
   (ortalama/SD/min/maks/alan), HU sondası, 2×2 MPR (aksiyel/koronal/sagittal + topogram referans çizgisi),
   kalın dilim ortalama/MIP/MinIP, **1×2 karşılaştırma** (iki seri yan yana; kesit konumu, W/L, yakınlaştırma
   ve ROI/ölçümler senkron).
7. **Fizik & Veri** – spektrum ve sertleşme, μ/ρ(E), kVp'ye göre beklenen HU, veri zinciri
   (fantom → sinogram → filtreli sinogram → görüntü), kernel MTF/NPS, ATCM ve Dw profili, kontrast eğrileri.
8. **Görüntü Oluşumu** – bir kesitin X-ışınından görüntüye nasıl oluştuğunu 13 aşamada, ana simülatörle aynı
   fizik motorunun ürettiği gerçek ara verilerle gösteren gezgin: nesne (μ haritası), spektrum ve papyon, tek
   projeksiyon (Beer–Lambert), sinogram (noktaya tıkla → sinüzoid), foton sayımı ve gürültü, log/ışın sertleşmesi
   düzeltmesi, filtresiz geri izdüşüm, rampa × kernel filtresi, açı açı oluşan FBP, HU ve pencereleme,
   **tam istatistiksel iteratif rekonstrüksiyon** (tahmin → ileri izdüşüm → karşılaştır → ağırlıklı geri izdüşüm →
   düzenlileştir döngüsü; boş görüntüden veya FBP'den başlatma, artık sinogram, yakınsama/gürültü/RMSE eğrileri)
   ve **artefakt atlası** (gürültü, foton açlığı, ışın sertleşmesi, metal, hareket, saçılma, halka, az görünüm,
   kesilme, kısmi hacim: neden → sinogram izi → görüntü izi → düzeltme; A ideal / B artefakt / C düzeltme ve
   gerçeğe göre hata haritaları).
9. **Deneyler** – 12 rehberli fizik deneyi (mAs–gürültü, kesit kalınlığı, kernel, kVp–iyot, ışın sertleşmesi,
   metal/MAR, kol pozisyonu, pitch, solunum hareketi, saçılma, dikey merkezleme, SFOV kesilmesi). Her deney
   tek bir parametreyi değiştirir; hasta hazırlığı, topogram, A/B taramaları (veya aynı ham veriden retrospektif
   rekon) otomatik yürür ve görüntüleyicide neyin gözlemleneceğini anlatan notla senkron karşılaştırma açılır.

## Fiziksel model

| Aşama | Model |
|---|---|
| X-ışını üretimi | Tungsten anot: Kramers bremsstrahlung + W K-çizgileri, 5.5 mm Al + 0.1 mm Cu, papyon (bowtie) filtresi (gövde/baş). 120 kVp: ortalama ≈ 62 keV, HVL ≈ 7 mm Al. |
| Zayıflatma | NIST XCOM μ/ρ tabloları (su, yağ, kas, kortikal kemik, iyot (K-kenarı), Ti, Fe, Al, Cu). Dokular 4 baz kanalına (su, kemik, iyot, metal) ayrıştırılır. |
| Fantom | Tepeden uyluğa sentetik anatomi; aşağıdaki "Sentetik anatomi" bölümüne bakın. Ressam algoritmasıyla kenar kaplamalı (düzlem içi kısmi hacim) rasterleştirme. |
| Kısmi hacim (z) | Kesit hassasiyet profili = kutu(kalınlık) ⊛ üçgen(helikal enterpolasyon, pitch'e bağlı); profil boyunca alt örnekleme. |
| İzdüşüm | Fan→paralel yeniden gruplanmış geometri, Joseph projektörü (CPU) veya WebGL2 ışın yürütme (GPU); odak noktası (küçük/büyük, mA'ya bağlı) ve dedektör açıklığı bulanıklığı. |
| Polikromatik sinyal | Enerji-entegre eden dedektör: Tₑ = Σ E·N(E)·e^(−Σμ_c(E)L_c) / Σ E·N(E). Su/kemik ışınlarında 2B tablo, iyot/metalde doğrudan enerji toplamı. |
| Gürültü | Bileşik Poisson: NEQ = (Σ E N e^{−μL})² / Σ E² N e^{−μL}; foton akısı ∝ mAs_eff × kalınlık × tüp çıkışı(kVp) × papyon; + elektronik gürültü. 32 cm su, 120 kVp, 100 eff.mAs, 5 mm, yumuşak kernel → σ ≈ 13 HU (kalibre). |
| ATCM | z-modülasyonu: AP topogramdan su-eşdeğer çap Dw (AAPM 220) → mA(z) = mA_ref·e^{β(Dw−Dref)}; açısal modülasyon: mA(θ) ∝ √(zayıflatma). Jeneratör gücü sınırı (100 kW, 1000 mA). |
| Saçılma | Birincil akı × (−ln T) kaynak terimi, geniş Gauss çekirdekle (σ≈55 mm) dedektöre yayılır; genlik toplam kolimasyonla artar (32 cm su merkezinde SPR ≈ 0.10 @ 32 mm, ≈ 0.26 @ 128 mm). Model tabanlı düzeltme tahmini %90 oranında çıkarır: önyargı kalkar, saçılma gürültüsü kalır. Kapalıyken HU düşmesi, kupa ve yoğun yapılar arasında koyu bantlar. |
| Solunum hareketi | Diyafram, karaciğer/karın organları, akciğer tabanı ve kalp kraniyokaudal yönde sinüzoidal yer değiştirir (z'ye göre ağırlıklı). Bir kesitin verisi ≈0.62 rotasyon boyunca toplanır: fantom birkaç anahtar anda rasterleştirilir ve her görünümün izdüşümü zaman içinde harmanlanır → çift kontur, çizgiler; kesitler farklı fazlarda alındığından MPR'de basamaklanma. Nefes tutan hasta ~20 s sonra nefes almaya başlar. |
| Kesilme (SFOV) | Fantom 700 mm ızgarada rasterleştirilir, dedektör 500 mm SFOV'u kapsar: dışarıda kalan vücut kısımları (obez hasta, yanda kollar) ölçülmez → kenar parlaması ve HU kayması. |
| Ön işleme | −ln(I/I₀), su ışın sertleşmesi düzeltmesi (papyon kanalına göre sürekli kalibrasyon), foton açlığı için uyarlamalı 2B filtre. Kemik/iyot için düzeltilmemiş sertleşme kalır → kemikler arası koyu bantlar, kVp'ye bağlı HU. |
| İteratif (gezgin) | Tam istatistiksel PWLS: Φ(x) = ½Σwᵢ([Ax]ᵢ−yᵢ)² + β·Σψ_δ(x_j−x_k); A = mesafe güdümlü (distance-driven) izdüşüm + odak bulanıklığı, wᵢ = ışının etkin foton sayısı, ψ = Huber. Çözücü: OS-SQS + Nesterov ivmesi; 320² ızgara (1.56 mm). Hesap, gösterilenden iki kat ince ızgarada yapılır ve 2×2 ortalanır: kaba piksellerde keskin kenarların çevresinde oluşan taşma (kenar artefaktı) böyle giderilir. Hata (RMSE) yalnızca vücudun yumuşak dokusunda ölçülür. |
| Rekonstrüksiyon | FBP: Kak–Slaney rampa × kernel penceresi (lp/cm cinsinden): yumuşak doku (Hann, ~8 lp/cm), akciğer (+%35 artış), kemik (+%95 artış, kenar aşması). Hibrit IR: izdüşüm alanı istatistiksel filtre + Huber-TV görüntü alanı düzenlileştirme + FBP harmanlama (seviye 1–5). MAR: yoğun metalde (CoCr, çelik, amalgam) normalize edilmiş enterpolasyon (NMAR; Meyer ve ark. 2010) – öncül görüntü, ilk FBP ile doğrusal doldurmanın ortak görüşünden sınıflanır; titanyumda metalin katkısı sertleşme eğrisiyle ölçümden çıkarılır ve NMAR ile ters varyans ağırlığıyla karıştırılır. |
| Kontrast | Gama-varyat + denge kompartmanları (aort, sağ kalp/PA, portal ven, IVC, karaciğer, dalak, pankreas, böbrek korteks/medulla, ekskresyon, mesane tabakalaşması). Her kesit, masanın o z'ye ulaştığı zamanda örneklenir. |
| Doz | CTDIw/100 mAs (16/32 cm fantom, ~kVp^2.6) → CTDIvol = CTDIw·mAs_eff/100; DLP (aşırı tarama dahil); etkin doz Σ k(z)·CTDIvol·Δz; SSDE = f(Dw)·CTDIvol. |

### Sentetik anatomi

Hiçbir hasta görüntüsü ya da hazır atlas kullanılmaz; bütün yapılar kodla tanımlıdır. Organlar, kemikler ve deri
**işaretli uzaklık alanlarıdır** (mm cinsinden yüzeye uzaklık), bu sayede her z düzleminde pürüzsüz kesilir ve
birbirine yumuşak geçişle bağlanır.

- **Baş ve boyun:** kafatası ve kafa tabanı, sinüsler, orta/iç kulak, orbita ve göz kasları, gri/beyaz cevher ve
  sulkuslar, ventriküller, derin çekirdekler; alt çene, dişler, dil, bademcikler, tükürük bezleri, gırtlak kıkırdakları,
  tiroit, boyun kasları ve damarları.
- **Gövde:** kaburgalar, omurga, kürek ve köprücük kemikleri; aralarında gerçek yağ düzlemleri olan kas grupları;
  kalp boşlukları, koronerler, büyük damarlar, bronş ve damar ağaçları, akciğer lob sınırları; karın organları,
  serbest boşluğa sıkıştırılarak yerleştirilmiş barsak, dışkı ve gaz.
- **Omuz, kol, kalça, uyluk:** omuz ve koltuk altı kol pozisyonuna göre değişir (kollar yukarıda ya da yanda);
  kol ve uyluk kas bölmeleri, el kemikleri, kalça eklemi, isteğe bağlı kalça protezi.
- **Etiketler:** rasterleştiriciyle aynı şekil kuralları her pikselde en üstteki yapının adını verir; "dokunduğun
  yerin adı" ve görevler bu haritadan çalışır.

Gözlemlenebilen etkiler: gürültü–mAs/kalınlık/kVp/kernel/IR ilişkisi, uzaysal çözünürlük–kernel/odak noktası,
kısmi hacim, ışın sertleşmesi (kafa tabanı, pelvis), foton açlığı (kollar yanda, metal), metal artefaktı ve MAR,
yanlış dikey merkezleme, kVp'ye bağlı iyot/kemik kontrastı, kontrast fazı zamanlaması, sonlu görünüm örneklemesi,
saçılma (kolimasyona bağlı), solunum hareketi, SFOV kesilmesi.

**Sınırlamalar / yaklaşımlar:** Koni ışını ve gerçek helikal ağırlıklandırma yerine kesit başına paralel ışın
FBP kullanılır; saçılma ve solunum hareketi yaklaşık modellerdir, kalp atımı, pervane (windmill) artefaktı
ve tüp ısınması modellenmez; doz değerleri tipik literatür katsayılarına dayalı yaklaşık değerlerdir. Anatomi tek bir
sağlıklı erişkin erkeği temsil eder ve basitleştirilmiştir; tanı veya ölçüm eğitimi için referans alınmamalıdır.

## Mimari

```
src/
  physics/   spectrum.ts, materials.ts (NIST μ/ρ, dokular), kernels.ts (MTF/NPS), contrast.ts, dose.ts
  phantom/   types.ts, primitives.ts (ellipsoid/sweep/tüp kesitleri), sdf.ts (uzaklık alanı araçları), loft.ts (kontur
             ve yol yüzeyleri), raster.ts (kısmi hacimli rasterleştirme), label.ts (dokunulan yapının adı)
             anatomy/ headShape + skull + brain + jaw + head, neck, torso (deri/fasya/omuz), muscles + muscleTables,
             thorax + heartShape + lungTree, abdomen, bowel + bowelPath, pelvis + pelvisShape, spine, limbs, implants, table
  sim/       poly.ts (polikromatik + BHC), projector.ts (Joseph + geri izdüşüm), gpu.ts (WebGL2), fbp.ts, fft.ts,
             ir.ts, mar.ts, slice.ts (tek kesit uçtan uca), topogram.ts, scan.ts (plan/ATCM/doz), worker.ts, pool.ts
  scene/     Three.js: SceneController, room, gantry (rotor, tüp, dedektör, X-ışını yelpazesi), table, lasers,
             patient + body/ (fantomla aynı uzaklık alanından deri, saç, önlük ve battaniye)
  app/       machine.ts (masa/rotor/ışın durum makinesi), controller.ts (iş akışı), data.ts (seri/topogram depoları),
             experiments.ts (rehberli A/B deneyleri ve otomatik çalıştırıcı)
  easy/      Kolay mod: content.ts (bölgeler, görevler, denemeler, sözlük, sade adlar), flow.ts (adımlar), identify.ts
             (dokunulan yer), store.ts, ui/ (sahne, ön görüntü planlayıcı, görüntüleyici, ders), scout.jpg (açılış röntgeni)
  viewer/    SliceRenderer.ts (WebGL2 R16I pencereleme, Canvas2D yedek), upscale.ts (2× bikübik büyütme), mpr.ts,
             compare.ts (1×2 senkron karşılaştırma)
  ui/        Uzman modu: React konsol sekmeleri, topogram planlayıcı, görüntüleyici, fizik paneli
tests/       Vitest fizik ve rekonstrüksiyon testleri
scripts/     Kalibrasyon ve görsel doğrulama betikleri (vite-node ile)
```

- Kesit hesapları **web worker havuzunda** paralel yürür; WebGL2 (OffscreenCanvas) varsa izdüşüm/geri
  izdüşüm GPU'da yapılır (açılışta CPU referansına karşı öz-test ve hız karşılaştırması). Worker
  kullanılamazsa hesaplar ana iş parçacığında sırayla yapılır.
- Fantom ve 3B hasta modeli **aynı** anatomik dış hat fonksiyonlarından üretilir; masada yatan hasta ile
  simüle edilen görüntüler geometrik olarak tutarlıdır.
- Kolay mod ayrı bir simülasyon değildir: uzman konsoluyla aynı denetleyiciyi, planı ve ham veriyi kullanır,
  yalnızca sırayı ve dili değiştirir.
- Genişletme: yeni doku `physics/materials.ts`'e, yeni organ `phantom/anatomy/*`'ye, yeni kernel
  `physics/kernels.ts`'e, yeni protokol `sim/scan.ts`'deki `PROTOCOLS` dizisine eklenir.

## Doğrulama betikleri

```bash
npx vite-node scripts/calib.ts standard     # su fantomu: HU doğruluğu, gürültü, kVp etkileri
npx vite-node scripts/phantomSlices.ts      # fantom kesitlerini PNG olarak (out/)
npx vite-node scripts/topo.ts               # AP + lateral topogram
HEAD=1 WW=80 WL=40 npx vite-node scripts/simSlices.ts 60,85   # tam simülasyonlu kesitler
BREATH=25 ROT=1 npx vite-node scripts/simSlices.ts 520         # solunum hareketi
COLL=128 SCORR=0 npx vite-node scripts/simSlices.ts 880        # saçılma (düzeltme kapalı)
npx vite-node scripts/scatter.ts                               # saçılma kalibrasyonu (SPR, kupa)
npx vite-node scripts/labels.ts karin       # görev hedefleri ve sade adlar (beyin|akciger|karin|damar|kalca)
npx vite-node scripts/scout.ts              # açılış röntgeni (out/scout_0.png)
npx vite-node scripts/bowel.ts              # barsak yerleşimini yeniden üretir (anatomy/bowelPath.ts)
```
