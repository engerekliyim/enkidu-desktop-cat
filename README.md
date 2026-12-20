# Enkidu

Ekranın altında, görev çubuğunun (Windows) ya da Dock'un (macOS) hemen üstünde gezen, oturan, uzanan ve uyuyan bir pixel art kedi. Electron ile yazıldı. Hem Windows'ta hem Mac'te çalışır.

## Çalıştırma (geliştirme)

```
npm install
npm start
```

Kedi tıklamaları engellemez, altındaki pencereler normal kullanılır.

**Tepsi simgesine tıklayınca** (sol ya da sağ tık; Windows'ta sağ alttaki sistem tepsisi, Mac'te üstteki menü çubuğu) kedinin portresi ve altı düğmeden oluşan bir panel açılır. Panelin dışına tıklayınca kapanır.

| Sol | Sağ |
|---|---|
| Duraklat / Devam et | Top at / Topu kaldır |
| Boyut (her tıkta değişir) | Hatırlatıcı |
| Eylemler | Çıkış |

**Eylemler** düğmesi panelin içinde ikinci bir sayfa açar: Otur, Yürü, Esne, Uzan, Uyu / Uyan ve **◀ Geri**. Esc tuşu da ana sayfaya döndürür. Kedi duraklatılmışsa bir eylem seçince devam eder.

**Hatırlatıcı** sayfasında bir başlık ve saat girip **Kur**'a basılır. Saat bugün geçtiyse ertesi güne kurulur. Saati gelince başlık, kedinin üstünde bir balonda çıkar ve **Tamam**'a basılana kadar kalır; kedi bu sırada yürümez. Hatırlatıcılar yalnızca uygulama açıkken çalışır. Uygulama kapalıyken saati geçen hatırlatıcı bir sonraki açılışta gösterilir.

**Top at** deyince yerde bir top belirir. Top fareyle tutulup sürüklenir; nerede bırakılırsa bırakılsın kedinin yürüdüğü çizgiye düşer. Kedi yürüyerek gidip topun önünde durur ve top yerinden oynatılana, kaldırılana ya da Yürü, Uzan, Uyu eylemlerinden biri seçilene kadar orada bekler.

**Fare kedinin üzerine gelince** etrafında küçük kalpler çıkar. Kedi pozunu bozmaz.

Uygulama bilgisayar açılınca kendiliğinden başlamaz; elle açılır.

Ayarlar kullanıcı klasöründeki `settings.json` dosyasına kaydedilir.

## Paketleme

### GitHub Actions ile (önerilen, Mac gerekmez)

`.github/workflows/build.yml` iş akışı, proje GitHub'a gönderildiğinde Mac ve Windows sürümlerini GitHub'ın kendi makinelerinde derler.

1. Projeyi bir GitHub deposuna gönder (`main` dalı).
2. Depoda **Actions** sekmesine gir. **Derle** iş akışı kendiliğinden başlar. Elle başlatmak için **Derle → Run workflow**.
3. İş bitince (yaklaşık 5–10 dakika) çalışmanın sayfasının altındaki **Artifacts** bölümünden indir:
   - `Enkidu-mac`: `Enkidu-0.1.1-mac.dmg` (Apple Silicon ve Intel Mac'lerde çalışır)
   - `Enkidu-windows`: kurulum dosyası ve taşınabilir `.exe`
4. Kalıcı bir indirme sayfası için `package.json` içindeki sürümü yükselt ve `v0.1.1` gibi aynı numaralı bir etiket gönder. Mac ve Windows derlemelerinin ikisi de bitince dosyalar **Releases** sayfasına eklenir. Mac işi "not acquired" hatasıyla iptal olursa çalışmanın sayfasında **Re-run jobs → Re-run failed jobs** de.

### Kendi bilgisayarında

```
npm run dist:win   # Windows: dist/ altında kurulum dosyası ve taşınabilir .exe
npm run dist:mac   # macOS: dist/ altında .dmg (yalnızca bir Mac üzerinde)
```

Windows'ta proje klasörünün yolu çok uzunsa (260 karakter sınırı) kurulum dosyası derlenemez. Projeyi `C:\enkidu` gibi kısa bir klasöre koymak yeterli.

### Mac'te kurulum

`.dmg` dosyasını aç, **Enkidu**'yu **Uygulamalar** klasörüne sürükle. Uygulama Apple Developer hesabıyla imzalanmadığı (yalnızca ad-hoc imzalı) için ilk açılışta macOS uyarı verir:

- **"Geliştirici doğrulanamadı":** Finder'da uygulamaya sağ tıkla → **Aç** → **Aç**. Yalnızca ilk seferde gerekir. Yeni macOS sürümlerinde bu seçenek yoksa **Sistem Ayarları → Gizlilik ve Güvenlik**'te en altta çıkan **Yine de Aç** düğmesini kullan.
- **"Uygulama hasarlı":** Terminal'de `xattr -cr /Applications/Enkidu.app` çalıştır, sonra tekrar aç.

## Dosyalar

| Yol | Ne işe yarar |
|---|---|
| `src/main.js` | Şeffaf, hep üstte, tıklama geçiren pencere; tepsi paneli; ayarlar |
| `src/behavior.js` | Davranış motoru: hangi animasyon, ne kadar süre, nereye yürüyecek |
| `src/renderer.js` | Kareleri yükler ve kediyi çizer (sola giderken aynalar) |
| `src/hearts.js` | Fare kedinin üzerindeyken çıkan kalpler (görsel: `assets/ui/heart.png`) |
| `src/bubble.*` | Hatırlatıcı balonu |
| `src/ball.*` | Sürüklenebilen top (görsel: `assets/ui/ball.png`; düşme ve taşıma `main.js` içinde) |
| `assets/cat/*.png` | Hizalanmış animasyon kareleri (194×175) |
| `assets/cat/character.json` | Kare sayıları, kare süreleri, yürüme hızı, çapa noktası, zemin çizgisi, baş noktası, fare alanı |
| `src/panel.*` | Tepsi paneli (boyutu `main.js` içindeki `PANEL_ZOOM` ile ayarlanır) |
| `assets/ui/`, `assets/fonts/Pixellari.ttf` | Panel görselleri ve yazı tipi |

## Davranış akışı

```
otur (idle) ──► yürü ──► otur
     │ ├──► esne ──► otur
     │ └──► uzan (sit_to_loaf) ──► uzanmış (loaf) ──► geri otur (sit_to_loaf tersten)
     │                                  └──► uykuya dal (loaf_to_sleep) ──► uyu (sleep)
     └──────────── otur ◄── yerleş (wake_settle) ◄── uyan (wake_up) ◄─────────┘
```

Süreleri ve olasılıkları `src/behavior.js` dosyasının başındaki `DURATIONS` ve `FROM_IDLE` tabloları belirler. Kare hızları ve yürüme hızı `assets/cat/character.json` dosyasındadır.

## Test modu

`ENKIDU_SNAPSHOT=<klasör>` ortam değişkeniyle çalıştırılırsa uygulama kalpleri, paneli, hatırlatıcıyı ve topu dener, sonuçları yazdırır, ekran görüntülerini o klasöre kaydeder ve kapanır. Gerçek ayarlara dokunmaz.
