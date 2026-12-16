# Dublaj Odası (Linux Fork)

Tarayıcı üzerinden ortak video izleme, ses kaydı ve dublaj yapmayı sağlayan **Dublaj Odası** uygulamasının Linux sistemlere uyarlanmış sürümüdür.

## Gereksinimler

* **Node.js** (v18 veya üzeri önerilir) ve **npm**
* **cloudflared** *(İsteğe bağlı — arkadaşlarınla dış ağ üzerinden link paylaşmak için gerekir)*

### Dağıtıma Göre Paket Kurulumu

**Arch Linux / CachyOS:**
```bash
sudo pacman -S nodejs npm cloudflared
```

**Ubuntu / Debian:**
```bash
sudo apt update && sudo apt install -y nodejs npm
# cloudflared kurulumu için resmi Cloudflare deposu veya .deb paketi kullanılabilir
```

**Fedora:**
```bash
sudo dnf install nodejs npm
```

---

## Kurulum ve Çalıştırma

1. Depoyu klonla veya zip dosyasını bir klasöre çıkar:
   ```bash
   git clone https://github.com/bynit0/dublaj-odasi-Linux
   cd dublaj-odasi
   ```

2. Bağımlılıkları kur:
   ```bash
   npm install
   ```

3. Sunucuyu başlat:
   ```bash
   node server.js
   ```
   Sunucu ayağa kalktığında yerel arayüze tarayıcından erişebilirsin:
   `http://localhost:8787`

---

## Arkadaşlarınla Paylaşma (İnternet Linki)

Uygulamayı yalnızca kendi bilgisayarında kullanmayıp arkadaşlarını davet etmek istiyorsan, `node server.js` çalıştığı sırada **yeni bir terminal** aç ve şu komutu çalıştır:

```bash
cloudflared tunnel --url http://localhost:8787
```

* Terminalde `https://...trycloudflare.com` formatında bir bağlantı oluşacaktır.
* Bu linki doğrudan arkadaşlarına atabilir veya siteye bu link üzerinden girip odayı kurduktan sonra **"Davet linkini kopyala"** butonunu kullanabilirsin.
* Her açılışta link yenilenir; sunucu veya tünel terminali kapatıldığında bağlantı sonlanır.

---

## Önemli Notlar

* **Veri ve Kayıtlar:** Oluşturulan odalar ve ses kayıtları sunucuyu başlatan bilgisayardaki `data/` klasöründe yerel olarak saklanır.
* **Mikrofon İzni:** Ses kaydı yapabilmek için tarayıcı mikrofon izni istediğinde onay vermen gerekir.
* **Windows Farkı:** Orijinal projedeki `.bat`, `.ps1` ve Windows `cmd` çağrısı yapan `baslat.js` yerine Linux'ta doğrudan `node server.js` kullanılmaktadır.
