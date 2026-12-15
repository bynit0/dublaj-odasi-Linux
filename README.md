# Dublaj Odası (Linux Fork)

Tarayıcı üzerinden ortak video izleme, ses kaydı ve dublaj yapmayı sağlayan **Dublaj Odası** uygulamasının Linux sistemlere uyarlanmış sürümüdür.

## Gereksinimler

* **Node.js** (v18 veya üzeri önerilir) ve **npm**
* **cloudflared** *(İsteğe bağlı — arkadaşlarınla dış ağ üzerinden link paylaşmak için gerekir)*

### Dağıtıma Göre Paket Kurulumu

**Arch Linux / CachyOS:**
sudo pacman -S nodejs npm cloudflared

**Ubuntu / Debian**
sudo apt update && sudo apt install -y nodejs npm
"cloudflared kurulumu için resmi Cloudflare deposu veya .deb paketi kullanılabilir"

**Fedora**
sudo dnf install nodejs npm

### Kurulum ve Çalıştırma
1.Depoyu Klonla veya zip dosyasını bir klaöre çıkar:
git clone 
cd dublaj-odasi
