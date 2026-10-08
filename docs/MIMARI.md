# Mimik mimarisi

## Katmanlar

```
Kamera ─▶ Vision (MediaPipe, WebView2) ─▶ Controller (TS) ─▶ Rust giriş motoru ─▶ Windows
                                            │                   │
                                            ├─▶ React arayüzü    └─▶ Overlay (imleç halkası)
                                            └─▶ Overlay HUD olayları
```

- **`src/engine/`** çerçeveden bağımsızdır, React veya Tauri bilmez (yalnızca `controller.ts` köprüyü kullanır). Tüm algoritmalar burada ve birim testlidir.
- **`src-tauri/`** sistem imlecini, tıklamaları, klavyeyi, pencereleri ve acil kısayolu yönetir.

## Algoritmalar

### Baş pozu (`headPose.ts`)
Burun ucu (nokta 1) ile yanak kenarlarının (234, 454) orta noktası arasındaki fark, yanaktan yanağa eksen ve ona dik eksen üzerine izdüşürülür ve yüz genişliğine bölünür. Böylece:
- başı yana yatırmak (roll),
- kameraya yaklaşmak/uzaklaşmak,
- kafayı döndürmeden kaydırmak
imleci oynatmaz. Yalnızca baş dönüşü (yaw) ve eğimi (pitch) ölçülür.

### Göz takibi (`gaze.ts`, `eyePatch.ts`)
İki açık kaynak projeden öğrenilen yaklaşım (kod alınmadı):
- **EyeTrax:** 42 göz ve göz bebeği noktası, göz köşeleri ve alından kurulan başa hizalı 3B çerçevede, göz arası mesafeye bölünerek kullanılır. Baş hareketi bu koordinatları değiştirmez, yalnızca gözler değiştirir. Baş açıları, baş pozu, yüz ölçeği ve 8 `eyeLook*` değeri ayrıca eklenir.
- **WebGazer:** iki gözün 10×6 gri görüntüsü, sıra tabanlı histogram eşitlemeyle ışığa duyarsız hale getirilip özelliklere eklenir (120 özellik).

Toplam 260 özellik standartlaştırılır (alt sınır, ±4'te kırpma). Ekran x ve y için ağırlıklı Ridge regresyon Cholesky ile çözülür; sapma terimi küçültülmez. Regresyon gücü (λ: 1, 10, 100, 1000, 10000) hedefler üzerinden 6 katlı çapraz doğrulamayla seçilir; bildirilen sapma da görülmemiş hedeflerde ölçülür. 1200 örnekle tam eğitim yaklaşık 0,2 sn, canlı güncelleme yaklaşık 40 ms sürer.

**Veri:** 9 noktalı kalibrasyon veriyi sıfırdan başlatır. **Göz eğitimi** ekranında her tıklama, basıştan önceki 650-80 ms'lik kareleri tıklanan noktayla etiketler. Basılı tutup sürüklerken her kare, imlecin 120 ms önceki konumuyla etiketlenir (göz hareket eden hedefi bu kadar geriden izler). Kontrol sırasında her tıklama, imlecin donmasından hemen önceki kareleri yarım ağırlıkla ekler (kullandıkça öğren). Veri en fazla 1200 örnek olarak yerelde saklanır.

### Bakış takipçisi (`gazeTracker.ts`)
Ham tahminin son 450 ms'lik medyanı alınır. **Baş ile ince ayar** açıkken (MAGIC pointing, Zhai ve diğ. 1999) imleç = çapa + (baş ofseti - çapa anındaki baş ofseti) × kazanç; bakış imleçten ekran genişliğinin %15'inden fazla uzaklaşıp 160 ms orada kalırsa çapa oraya taşınır. Yalnızca göz modunda %3,5'lik ölü bölge içinde imleç durur, daha uzaktaysa yavaşça kayar, %15'ten uzakta atlar. Kısa bakışlar yok sayılır.

### Kalibrasyon
Beş adım: merkez, sağ, sol, yukarı, aşağı. Merkez medyan ile, her yönün aralığı merkeze göre mutlak sapmanın 90. yüzdelik değeriyle, yönün işareti ise büyük sapmaların medyan işaretiyle bulunur. Böylece:
- kamera ayna görüntüsü verse de yön kendiliğinden doğru çıkar,
- bir taraf diğerinin %35'inden azsa, eşleme ulaşılabilen aralığın ortasına kaydırılır (sınırlı hareket),
- aralık çok darsa (yüz genişliğinin %3,5'inden az) joystick modu önerilir.

### Yumuşatma
Kalibre edilmiş ofset (±1 = rahat aralığın kenarı) One Euro filtresinden geçer (Casiez ve diğ., CHI 2012): yavaş harekette çok, hızlı harekette az yumuşatır. Rust tarafı hedefe 35 ms zaman sabitli üstel bir yaklaşımla 125 Hz'de ilerler.

### Mimik seviyeleri
MediaPipe'ın 52 blendshape değerinden 10 mimik türetilir. Göz kırpma, iki gözün farkıdır, böylece doğal göz kırpma kendini götürür. Her mimik kişisel profile göre normalize edilir: `seviye = (değer - dinlenme) / (tepe - dinlenme)`.

### Algılayıcı (`detector.ts`)
- Eşik: `açılma = 0,75 - 0,4 × hassasiyet`, `kapanma = açılma × 0,55` (histerezis).
- Tutma süresi dolunca eylem bir kez tetiklenir, mimik bırakılana kadar tekrar etmez.
- Aynı anda birden fazla mimik eşik üstündeyse yalnızca seviyesi en yüksek olan şarj olur (baskın mimik seçimi).
- Bir mimik oluşmaya başlayınca (eşiğin %55'i) imleç kilitlenir ve bırakıldıktan 180 ms sonra serbest kalır.
- Duraklatılmışken yalnızca "Duraklat / devam" eylemi dinlenir.

### Yetenek taraması (`capability.ts`)
1. 4 sn dinlenme kaydı: her mimiğin 95. yüzdelik değeri = dinlenme.
2. Her mimik için 3,8 sn kayıt: en yüksek %20'lik dilimin ortalaması = tepe.
3. Ayrışma = tepe - dinlenme. ≥0,30 çok iyi, ≥0,15 iyi, ≥0,07 zayıf, altı algılanmadı.
4. Çapraz etkileşim: A yapılırken B kendi tepesinin %60'ına çıkıyorsa çakışma olarak raporlanır. %85 ve üstü çakışan çiftler aynı anda atanmaz.
5. Sağ/sol: "sol göz kırp" istendiğinde sağ kanal daha çok hareket ediyorsa kameranın sağ/solu ters algıladığı anlaşılır ve düzeltilir.
6. Otomatik atama: eylemler önem sırasıyla (sol tık, duraklat, sağ tık, kaydırma, sürükleme, konuşma panosu) en güvenilir boş mimiğe verilir. "Gözleri kapatma" istemsiz olabildiği için yalnızca en az 0,8 sn tutma isteyen eylemlere atanır ve duraklatma için tercih edilir.

## Güvenlik önlemleri

| Risk | Önlem |
|---|---|
| Yanlış tıklama | Histerezis, tutma süresi, baskın mimik seçimi, mimik kilidi |
| Yüz kaybolursa | 400 ms sonra tüm şarjlar iptal, imleç durur |
| Bakım veren müdahalesi | Fiziksel fare 3 pikselden fazla oynarsa 1,2 sn kontrol bırakılır |
| Kontrol kapalıyken komut | Rust motoru tıklama ve tuş komutlarını reddeder |
| Sürükleme sırasında durdurma | Basılı tutulan fare tuşu otomatik bırakılır (durdurma, duraklatma, uygulama kapanışı) |
| Kısayol çakışması | Ctrl+Alt+M doluysa Ctrl+Alt+Shift+M, o da doluysa Ctrl+Alt+F12 |
| Kamera donması | 3 sn kare gelmezse kamera yeniden başlatılır |
| GPU sorunu | GPU açılamazsa ya da ardışık 3 hata olursa CPU'ya geçilir |
| Bozuk ayar dosyası | Ayarlar alan alan doğrulanır, geçersiz alanlar varsayılana döner |
| Arka planda yavaşlama | WebView2 arka plan kısıtlamaları kapalı, pencere arkadayken de tam hızda çalışır |

## Test

- `npm test`: 54 Vitest testi (göz takibi modeli, baş pozu, kalibrasyon, filtre, işaretçi, algılayıcı, bekleme ile tıklama, tarama, ayarlar, çeviriler, eylemler).
- `cargo test`: kısayol ayrıştırıcı ve gömülü dosya denetimi.
- `mimik.exe --verify-assets dist`: release exe'sinin içine gömülü her dosyayı çözüp `dist/` ile bayt bayt karşılaştırır (pencere açmaz). Release iş akışı kurulum dosyasını ancak bu denetim geçerse yayınlar. Geliştirme bilgisayarındaki kararsız derlemelerden kalan bozuk bir ara çıktı bir kez JS/WASM dosyalarını bozmuştu; bu denetim yakaladı.
- `scripts/e2e/`: Chrome'un sahte kamerasıyla kamera, model, kalibrasyon hatası ve tarama akışının uçtan uca testi.
- Masaüstü uygulamasında WebView2 uzaktan hata ayıklama ile: kamera izninin otomatik verilmesi, imlecin gerçekten taşınması, gerçek (`isTrusted`) tık/sağ tık/tekerlek olayları, kontrol kapalıyken tıklamanın reddedilmesi, overlay çizimi, temiz kapanış.
