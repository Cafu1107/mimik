<p align="center">
  <img src="docs/banner.png" alt="Mimik: bilgisayarını yüzünle kullan" width="100%">
</p>

<p align="center">
  <b>Ellerini kullanamayan insanlar için gözle, baş hareketiyle ve yüz mimikleriyle tam bilgisayar kontrolü.</b><br>
  Sıradan bir web kamerası yeterli. Yapay zekâ cihazda çalışır, görüntü hiçbir yere gitmez.
</p>

<p align="center">
  <a href="https://github.com/cankaragoz11/mimik/releases/latest"><img alt="Windows için indir" src="https://img.shields.io/badge/Windows%20i%C3%A7in%20indir-Mimik%20kurulum-c6f135?style=for-the-badge&logo=windows&logoColor=14170a&labelColor=14170a"></a>
</p>

<p align="center">
  <a href="https://github.com/cankaragoz11/mimik/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/cankaragoz11/mimik/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Lisans: MIT" src="https://img.shields.io/badge/lisans-MIT-14170a">
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white">
  <img alt="MediaPipe" src="https://img.shields.io/badge/AI-MediaPipe%20(cihazda)-0097A7">
  <img alt="Çevrimdışı" src="https://img.shields.io/badge/internet-gerekmez-c6f135?labelColor=14170a">
</p>

<p align="center"><a href="README.en.md">English</a></p>

---

## Sorun

ALS, SMA, omurilik yaralanması, serebral palsi ya da inme sonrası pek çok insan zihinsel olarak tamamen yerindeyken fareyi ve klavyeyi kullanamıyor. Dünya Sağlık Örgütü'ne göre dünyada yaklaşık 1,3 milyar insan ciddi bir engellilik yaşıyor. Göz izleme cihazları gibi çözümler özel donanım istiyor ve çoğu insan için erişilemez.

## Çözüm

**Mimik**, bir dizüstü bilgisayarın kamerasını erişilebilir bir faresi olmayan herkes için tam bir kontrol aracına çeviriyor:

- **Gözünle ya da başınla imleci yönet.** Göz modunda imleç baktığın yere gider. Baş modunda burnunun yönünü izler; bu en hassas yöntemdir, istersen joystick gibi de çalışır.
- **Mimiklerinle tıkla.** Ağız açma, kaş kaldırma, gülümseme, göz kırpma gibi 10 farklı mimik 25 farklı eyleme atanabilir (sol/sağ/çift tık, sürükle, kaydır, Enter, slayt geçişi, sesle yazma...).
- **Konuş.** Konuşamayan kullanıcılar için hazır cümleler ve acil "Yardım edin!" düğmesi bilgisayara sesli olarak söyletilir.

### Mimik'i farklı kılan

| | |
|---|---|
| **Kişiye uyarlanan mimik taraması** | Her insan aynı mimikleri yapamaz. Bir dakikadan kısa süren tarama, hangi hareketleri güvenilir yapabildiğini ölçer, kişisel eşikleri hesaplar ve en sık kullanılan eylemi (sol tık) en güvenilir harekete otomatik atar. Hiçbir mimik yapılamıyorsa bekleyerek tıklamayı önerir. |
| **Göz takibi, eğitilebilir** | Model, başa hizalı 42 göz noktasını ve iki gözün küçük gri görüntülerini (yaklaşık 260 özellik) Ridge regresyonla öğrenir. **Göz eğitimi** ekranında imlece bakıp tıkladıkça ya da imleci gözünle takip ettikçe gelişir. Mimik ile yaptığın her tıklama da modele yeni örnek olur. Gözler imleci hedefin yakınına atar, küçük baş hareketleri tam yerine oturtur (MAGIC pointing). Göz sabitken imleç kıpırdamaz. |
| **Kısıtlı harekete uyum** | Baş hareket aralığı dört yöne ayrı ayrı ölçülür. Bir yana dönemeyen biri için ekran, yapabildiği aralığa göre ortalanır. Aralık çok darsa joystick modu önerilir. |
| **Yanlış tıklamaya karşı korumalar** | Mimik oluşurken imleç kilitlenir (yüz kasları başı oynatsa da tık hedefte kalır). Eşikte histerezis ve tutma süresi vardır. Aynı anda oluşan mimiklerde yalnızca en baskın olan tetiklenir. Doğal göz kırpma asla duraklatmayı tetikleyemez. |
| **Bakım veren dostu** | Fiziksel fare oynatıldığı an Mimik kontrolü bırakır. Tek tuşla acil açma/kapama (Ctrl+Alt+M; doluysa otomatik olarak Ctrl+Alt+Shift+M ya da Ctrl+Alt+F12). |
| **Gizlilik** | Tüm yapay zekâ çevrimdışı çalışır, kamera görüntüsü kaydedilmez ve hiçbir sunucuya gitmez. Ekran paylaşırken görüntü gizlenip yalnızca yüz ağı gösterilebilir. |

## Ekran görüntüleri

<table>
  <tr>
    <td><img src="docs/screenshots/home.png" alt="Kontrol ekranı: yüz ağı, baş konumu ve canlı mimik çubukları"></td>
    <td><img src="docs/screenshots/scan.png" alt="Mimik taraması: istenen hareketin yüz bölgesi parlıyor"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/gestures.png" alt="Mimikler ekranı: her mimiğe eylem ve tutma süresi atanıyor"></td>
    <td><img src="docs/screenshots/speak.png" alt="Konuşma panosu: hazır cümleler ve acil yardım düğmesi"></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/compact.png" alt="Kontrol sırasında köşede duran küçük panel" width="360"></p>

## Hızlı başlangıç

1. [Son sürümden](https://github.com/cankaragoz11/mimik/releases/latest) `Mimik_x64-setup.exe` dosyasını indirip kur (yönetici izni gerekmez).
2. Mimik'i aç ve **Kamerayı aç ve başla**'ya tıkla.
3. **Kurulum** ekranında göz kalibrasyonunu yap (ya da **Baş** modunu seçip baş aralığını ölç), ardından mimik taramasını yap. Sonra **Kontrolü başlat**.

> Windows "bilinmeyen yayıncı" uyarısı gösterirse **Ek bilgi > Yine de çalıştır** de. Uygulama imzalanmamış, açık kaynak bir projedir.

## Nasıl çalışır

```mermaid
flowchart LR
  A[Web kamerası] --> B[MediaPipe Face Landmarker<br/>478 nokta + 52 mimik değeri]
  B --> C[Bakış ya da baş pozu<br/>göz bebeği + baş, kişiye kalibre]
  B --> D[Mimik seviyeleri<br/>kişisel dinlenme ve tepe değerine göre]
  C --> E[One Euro filtresi + kalibrasyon]
  D --> F[Histerezis + tutma süresi + baskın mimik seçimi]
  E --> G[Rust giriş motoru<br/>125 Hz yumuşak imleç]
  F --> G
  G --> H[Windows SendInput<br/>tık, kaydırma, klavye]
```

- **Görü:** MediaPipe Face Landmarker, WebView2 içinde WebAssembly ve GPU ile çalışır. Model ve çalışma zamanı uygulamanın içinde gelir, internet gerekmez.
- **Göz takibi:** Her iki gözde göz bebeğinin göz köşelerine göre konumu, baş pozu ve bakış değerleri tek bir özellik vektörü olur. 9 noktalı kalibrasyon bunu ekran konumuna eşleyen bir ridge regresyon modeli öğrenir.
- **Baş pozu:** Burun ucunun yanak kenarlarının orta noktasına göre konumu, yüzün kendi eksenlerinde ölçülür. Böylece başı yana yatırmak ya da kameraya yaklaşmak imleci oynatmaz.
- **Yumuşatma:** Kamera saniyede yaklaşık 30 kare verir. One Euro filtresi titremeyi yok eder, Rust tarafındaki 125 Hz motor imleci kareler arasında akıcı biçimde kaydırır.
- **Giriş:** Rust (Tauri 2) gerçek Windows imlecini ve tıklamalarını `SendInput` ile üretir. Kontrol kapalıyken tıklama ve tuş komutları reddedilir.

## Özellik listesi

- **Göz ile imleç**: 9 noktalı kalibrasyon + **Göz eğitimi** (tıkla ya da imleci gözünle takip et), kullandıkça öğrenme, kalıcı eğitim verisi, gözle atla + başla ince ayar, sabitleme filtresi, canlı bakış testi
- Baş ile imleç: **işaret et** (mutlak) ve **joystick** modları, hız ve yumuşatma ayarları
- 10 mimik × 25 eylem, her eşleme için ayrı tutma süresi, genel hassasiyet ayarı
- Kişiye uyarlanan **mimik taraması** ve otomatik eşleme önerisi, kameranın sağ/sol algısını otomatik düzeltme
- Dört yöne ayrı **baş aralığı kalibrasyonu**, sınırlı tarafa uyum
- **Bekleyerek tıklama** (dwell), mimik yapamayanlar için
- Ekranın her yerinde **imleç halkası**: tık dolarken dolar, tetiklenince parlar, duraklatma, kaydırma ve sürükleme durumunu gösterir
- **Kompakt mod**: kontrol başlayınca Mimik köşeye küçülür, her zaman üstte kalır
- **Konuşma panosu**: hazır ve kişisel cümleler, Türkçe/İngilizce ses, büyük yazı modu, alarm sesli acil yardım
- **Antrenman**: giderek küçülen hedeflerle ortalama süre ve isabet ölçümü
- Türkçe ve İngilizce arayüz, açık/koyu tema, az gören okurlar için tasarlanmış **Atkinson Hyperlegible** yazı tipi

## SSS

<details>
<summary>Kamera açılmıyor</summary>

Windows Ayarları > Gizlilik ve güvenlik > Kamera bölümünde "Masaüstü uygulamalarının kameraya erişmesine izin ver" açık olmalı. Kamerayı başka bir uygulama (Zoom, Teams) kullanıyorsa önce onu kapat.
</details>

<details>
<summary>Göz takibi sapıyor ya da titriyor</summary>

Web kamerasıyla göz takibi kabadır: göz bebeği tüm ekran boyunca kamerada yalnızca birkaç piksel kayar. Bu yüzden Mimik gözü imleci hedefin yakınına atmak için, küçük baş hareketlerini tam yerine oturtmak için kullanır (Ayarlar > İmleç > Baş ile ince ayar). Yüzünü önden ve iyi aydınlat, kalibrasyonu kullanacağın pozisyonda yap ve **Bakışı test et** ekranında sonucu kontrol et. En büyük fark **Göz eğitimi**'nden gelir: birkaç dakika imlece bakıp ekranın her yerine tıklamak modeli belirgin biçimde iyileştirir. Hâlâ zorlanıyorsan **Baş** modu en hassas yöntemdir.
</details>

<details>
<summary>İmleç titriyor ya da geç kalıyor</summary>

Ayarlar > İmleç bölümünden **Yumuşatma**'yı artır (daha sabit) ya da azalt (daha çevik). Yüzün iyi aydınlatılmış olması da titremeyi azaltır.
</details>

<details>
<summary>Bazı pencerelerde tıklama çalışmıyor</summary>

Windows, yönetici olarak çalışan programlara (Görev Yöneticisi gibi) normal uygulamaların tıklama göndermesine izin vermez. Bu bir Windows güvenlik kuralıdır.
</details>

<details>
<summary>Konuşma panosu Türkçe okumuyor</summary>

Windows Ayarları > Saat ve dil > Konuşma bölümünden Türkçe ses paketini ekle. Ses olmasa da cümleler büyük yazıyla gösterilebilir.
</details>

## Yazılımcılar için

<details>
<summary>Derleme, test ve proje yapısı</summary>

Gereksinimler: Node.js 22+, Rust (stable), Windows 10/11 ve Visual Studio C++ derleme araçları.

```bash
npm install
npm run tauri dev      # geliştirme modu
npm test               # TypeScript birim testleri (Vitest)
npm run typecheck
cd src-tauri && cargo test && cargo clippy -- -D warnings
npm run tauri build    # kurulum dosyası: src-tauri/target/release/bundle/nsis/
```

| Klasör | İçerik |
|---|---|
| `src/engine/` | Çerçeveden bağımsız çekirdek: baş pozu, kalibrasyon, One Euro filtresi, mimik algılayıcı, yetenek taraması, bekleme ile tıklama, kontrol döngüsü |
| `src/ui/` | React arayüzü (ekranlar, kamera sahnesi, sihirbazlar) |
| `src/overlay/` | Tüm ekranı kaplayan, tıklamaları geçiren imleç halkası penceresi |
| `src-tauri/src/input.rs` | 125 Hz imleç motoru, fiziksel fare algılama, `SendInput` |
| `src-tauri/src/keys.rs` | Kısayol ayrıştırıcı (testli) |
| `scripts/e2e/` | Sahte kamerayla tarayıcı içinde uçtan uca test |

Katkı: [CONTRIBUTING.md](CONTRIBUTING.md) · Güvenlik: [SECURITY.md](SECURITY.md) · Ayrıntılar: [docs/MIMARI.md](docs/MIMARI.md) · Sunum ve demo senaryosu: [docs/SUNUM.md](docs/SUNUM.md)
</details>

## Teşekkürler

Göz takibi modeli iki açık kaynak projeden öğrenilen fikirlere dayanır (kod alınmadı): göz bölgesi görüntüleri ve tıklamalarla sürekli öğrenme fikri [WebGazer](https://github.com/brownhci/WebGazer) (Papoutsaki ve diğ., IJCAI 2016), başa hizalı göz noktaları ve standartlaştırılmış Ridge [EyeTrax](https://github.com/ck-zhang/EyeTrax). Gözle atla + başla ince ayar, Zhai ve diğ. (CHI 1999) MAGIC pointing yaklaşımıdır.

## Lisans

[MIT](LICENSE) © 2026 cankaragoz11. Yüz modeli ve çalışma zamanı Google MediaPipe'tır (Apache 2.0). Ayrıntılar: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
