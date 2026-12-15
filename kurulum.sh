#!/usr/bin/env bash
# Dublaj Odası Linux kurulumu. Bir kere çalıştır:  bash kurulum.sh
cd "$(dirname "$0")" || exit 1
say(){ printf '\n== %s\n' "$1"; }
pkg_install(){
  if command -v apt-get >/dev/null; then sudo apt-get update && sudo apt-get install -y "$@"
  elif command -v dnf >/dev/null; then sudo dnf install -y "$@"
  elif command -v pacman >/dev/null; then sudo pacman -S --noconfirm --needed "$@"
  elif command -v zypper >/dev/null; then sudo zypper install -y "$@"
  else echo "Paket yöneticisi bulunamadı, şunları elle kur: $*"; return 1; fi
}

say "Node.js"
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then pkg_install nodejs npm || exit 1; fi
node -v

say "Site paketleri"
npm install --production --no-audit --no-fund || exit 1

say "Cloudflare tüneli (arkadaşların için internet linki)"
if command -v cloudflared >/dev/null || [ -x ./cloudflared ]; then echo "Var."
else
  case "$(uname -m)" in x86_64) a=amd64;; aarch64|arm64) a=arm64;; armv7l|armv6l) a=arm;; *) a=386;; esac
  u="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$a"
  if command -v curl >/dev/null; then curl -fL -o cloudflared "$u"; else wget -O cloudflared "$u"; fi && chmod +x cloudflared && echo "İndirildi."
fi

say "Otomatik altyazı (isteğe bağlı, yaklaşık 1 GB indirme)"
read -r -p "Kurulsun mu? (E/H) " ans
case "$ans" in
  [eEyY]*)
    command -v python3 >/dev/null || pkg_install python3
    if ! python3 -m venv .venv 2>/dev/null; then pkg_install python3-venv || pkg_install python3-virtualenv; python3 -m venv .venv; fi
    .venv/bin/pip install --upgrade pip >/dev/null && .venv/bin/pip install faster-whisper && echo "Altyazı modeli ilk kullanımda iner (~480 MB)." ;;
  *) echo "Atlandı. Site yine çalışır, sadece \"Otomatik altyazı\" düğmesi çalışmaz." ;;
esac

printf '\nKurulum bitti. Başlatmak için bu klasörde:  bash baslat.sh\n'
