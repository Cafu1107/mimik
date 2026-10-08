# Mimik: Hackathon sunum ve demo rehberi

Bu belge sunumu yapacak kişi içindir. Hedef: 5 dakikada jüriyi sorunun gerçekliğine inandırmak, canlı demoyla "vay" dedirtmek ve teknik derinliği kanıtlamak.

## Tek cümlelik özet

> **Mimik, ellerini kullanamayan birinin sıradan bir web kamerasıyla, yalnızca gözleri, başı ve mimikleriyle bilgisayarı tamamen kullanmasını sağlar. Üstelik kişinin yapabildiği hareketleri ölçüp kendini ona uyarlar.**

## Sunum akışı (5 dakika)

| Süre | Bölüm | Ne söylenir / gösterilir |
|---|---|---|
| 0:00-0:30 | Kanca | Ellerini cebine koy ve bunu sunumun sonuna kadar çıkarmayacağını söyle. "Bu sunumu ellerimi kullanmadan yapacağım." |
| 0:30-1:15 | Sorun | ALS, SMA, omurilik felci, serebral palsi, inme. Zihin yerinde ama fare ve klavye kullanılamıyor. DSÖ: dünyada yaklaşık 1,3 milyar kişi ciddi bir engellilik yaşıyor. Göz izleme cihazları özel donanım istiyor ve çoğu kişi için erişilemez. |
| 1:15-3:30 | Canlı demo | Aşağıdaki senaryo. |
| 3:30-4:15 | Nasıl çalışır | Mimari şeması (README'deki diyagram). Teknik farklar: göz bebeği + baş pozunu birlikte öğrenen göz takibi, kişiye uyarlanan mimik taraması, mimik kilidi ve baskın mimik seçimi, 125 Hz Rust imleç motoru. |
| 4:15-5:00 | Etki ve sonraki adımlar | Ücretsiz ve açık kaynak, internet gerekmez, Türkçe. Sonraki adımlar: kelime tahminli ekran klavyesi, bakım veren uzaktan paneli, dernek ve kliniklerle pilot kullanım. |

## Canlı demo senaryosu

**Hazırlık (sunumdan önce):** Kurulum ekranında göz kalibrasyonunu yap (sahnedeki oturma pozisyonunda ve ışıkta) ve mimik taramasını yap. Kalibrasyonun gösterdiği sapma yüksek çıkarsa demoyu **Baş** modunda yap: daha hassastır ve geçiş tek tıktır. Ardından **Mimikler** ekranından şu eşlemeyi kontrol et:

| Mimik | Eylem | Neden |
|---|---|---|
| Ağız açma | Sol tık | En güvenilir, en sık kullanılan |
| Kaş kaldırma | Sağ ok (sonraki slayt) | Slaytları elsiz ilerletmek için |
| Gülümseme | Kaydırma modu | Web sayfasında gezinme |
| Gözleri kapatma (1,2 sn) | Duraklat / devam | Konuşurken yanlış tık olmasın |

**Sahnede:**

1. **Kontrolü başlat** (ya da acil kısayol). Mimik köşeye küçülür, imleç halkası belirir.
2. **Slaytlar:** Kaşlarını kaldırarak bir sonraki slayda geç. Jüriye halkanın nasıl dolduğunu göster.
3. **Tıklama:** Başınla tarayıcıya git, ağzını açarak bir bağlantıya tıkla. "Mimik oluşurken imleç kilitlenir, tık hedefte kalır" de.
4. **Kaydırma:** Gülümse, başını hafifçe aşağı eğ, sayfa kayar. Tekrar gülümseyerek çık.
5. **Konuşma:** Kompakt paneldeki **Konuş** düğmesine başınla gidip tıkla, "Teşekkür ederim" kutusuna tıkla. Bilgisayar konuşur. Bu an duygusal olarak en güçlü an, acele etme.
6. **Bakım veren devralması:** Fareyi elinle oynat. Mimik anında kontrolü bırakır, durum çubuğunda "Fare elle kullanılıyor" yazar.
7. **Gizlilik:** Wi-Fi'yi kapat ve her şeyin çalışmaya devam ettiğini göster.
8. **Jüriye dene dedirt:** Bir jüri üyesine **Antrenman** ekranını aç. Kendi yüzüyle hedeflere tıklasın. Tarama yapmadan da varsayılan ayarlarla çalışır.

> İpucu: Projektöre yüzünü yansıtmak istemezsen **Ayarlar > Kamera görüntüsünü göster** seçeneğini kapat. Sahnede yalnızca yüz ağı görünür ve bu da etkileyici görünür.

## "Neden farklı?" sorusuna cevap

- **Kişiye uyum:** Mimik herkesin aynı mimikleri yapabildiğini varsaymaz. Tarama her hareketin dinlenme ve tepe değerini ölçer, ayrışma gücüne göre "çok iyi / iyi / zayıf / algılanmadı" der, eşikleri kişiye göre koyar ve eylemleri güvenilirlik sırasına göre dağıtır.
- **Sınırlı hareket:** Baş aralığı dört yöne ayrı ölçülür. Bir yana dönemeyen kişi için ekran, yapabildiği aralığa göre yeniden ortalanır.
- **Yanlış tık koruması:** Histerezis, tutma süresi, mimik kilidi, baskın mimik seçimi. Göz kırpma kısa sürdüğü için duraklatma en az 0,8 saniye tutma ister.
- **Konuşma:** Yalnızca fare değil, sesli iletişim panosu da var.
- **Gizlilik ve maliyet:** İnternet yok, abonelik yok, ek donanım yok.

Benzer açık kaynak projeler de var (örneğin Google'ın Project Gameface'i). Bildiğimiz kadarıyla bu tür araçlarda eşikler kullanıcı tarafından elle ayarlanıyor. Mimik'in katkısı, ölçerek kendini kişiye uyarlaması, Türkçe iletişim panosu ve bakım veren güvenlik önlemleri. Bu karşılaştırmayı sunumdan önce güncel haliyle kendin de kontrol et.

## Olası jüri soruları

**Göz takibini nasıl geliştirdiniz?** Açık kaynak göz izleyicileri inceledik: WebGazer'dan (Brown Üniversitesi) göz bölgesi görüntülerini ve kullanıcının tıklamalarından sürekli öğrenmeyi, EyeTrax'tan başa hizalı göz noktalarını aldık. Kullanıcı Göz eğitimi ekranında imlece bakıp tıkladıkça model kendisine özel hale geliyor, Mimik'i kullandıkça da gelişmeye devam ediyor.

**Göz takibi ne kadar doğru?** Web kamerasında göz bebeği tüm ekran boyunca yalnızca birkaç piksel kayar, bu yüzden tek başına kabadır. Mimik bunu HCI literatüründeki MAGIC pointing yaklaşımıyla çözer: göz imleci hedefin yakınına atar, küçük baş hareketi tam yerine oturtur. Göz sabitken imleç kıpırdamaz. Kalibrasyonun gösterdiği sapma, modelin öğrenirken görmediği noktalar üzerinden ölçülür.

**Işık kötüyse ne olur?** Yüz algılanamazsa imleç olduğu yerde kalır ve hiçbir tık tetiklenmez. Ekranda "Yüzünü kameraya göster" uyarısı çıkar. Yani kötü ışık yanlış tıklamaya değil, beklemeye yol açar.

**Konuşurken ağız açınca tıklamaz mı?** Konuşma sırasında gözleri kapatarak (1,2 sn) duraklatılabilir. Ayrıca ağız açma eşiği kişinin tarama sırasındaki bilinçli tepe değerine göre ayarlanır, normal konuşmadaki ağız açıklığı genelde bunun altında kalır. İstenirse tutma süresi uzatılır.

**Hiç mimik yapamayan biri?** Tarama bunu algılar ve bekleyerek tıklamayı (imleci bir noktada tutunca tıklama) önerir.

**Neden masaüstü uygulaması, neden web değil?** Tarayıcı sayfası sistem imlecini hareket ettiremez ve başka uygulamalara tıklayamaz. Mimik'in Rust tarafı Windows'un `SendInput` API'si ile gerçek fare ve klavye olayları üretir.

**Performans?** Yüz modeli GPU ile WebView2 içinde kamera hızında (yaklaşık 30 fps) çalışır. Rust motoru imleci 125 Hz'de yumuşatır.

**Veri nereye gidiyor?** Hiçbir yere. Uygulamanın içerik güvenlik politikası yalnızca kendi dosyalarına izin verir, ağ isteği yapılmaz.

**Nasıl test ettiniz?** 54 birim testi (göz takibi, baş pozu, kalibrasyon, filtre, algılayıcı, tarama, ayarların bozuk veriye dayanıklılığı, çeviriler), 4 Rust testi ve sahte kamerayla uçtan uca testler. Gerçek Windows tıklamalarının `isTrusted` olarak ulaştığı doğrulandı.

## Demo günü kontrol listesi

- [ ] Kurulum dosyası demo bilgisayarına önceden kuruldu, bir kez açılıp kamera izni verildi
- [ ] Yüz önden ve iyi aydınlatılmış (pencere arkada değil)
- [ ] Kurulum ve tarama sahnedeki oturma pozisyonunda yapıldı
- [ ] Acil kısayolun hangisi olduğu kenar çubuğundan kontrol edildi (Ctrl+Alt+M başka uygulamadaysa yedek kısayol görünür)
- [ ] Windows bildirimleri kapatıldı (Odaklanma modu)
- [ ] Slaytlar açık ve tam ekran, kaş kaldırma = Sağ ok
- [ ] Wi-Fi'yi kapatma demosu için ağ simgesinin yeri biliniyor
- [ ] B planı: demonun ekran kaydı hazır (bir şey ters giderse kayda geç, sorunu saklama)
- [ ] Antrenman ekranında rekor süren biliniyor: "Benim rekorum X saniye, siz deneyin" demek iyi bir kapanış
