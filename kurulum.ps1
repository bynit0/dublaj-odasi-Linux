# Dublaj Odası kurulumu: bir kere çalıştırılır.
# Kurar: Node.js, site paketleri, Cloudflare tüneli, (isteğe bağlı) otomatik altyazı için Python + faster-whisper.
$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $here

function Write-Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function Test-Cmd($n) { [bool](Get-Command $n -ErrorAction SilentlyContinue) }
function Update-PathEnv {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Install-Winget($id, $name) {
  if (-not (Test-Cmd winget)) { Write-Host "winget yok. $name'ı elle kur." -ForegroundColor Red; return $false }
  Write-Host "$name kuruluyor (birkaç dakika sürebilir)..."
  winget install --id $id -e --accept-source-agreements --accept-package-agreements --silent | Out-Host
  Update-PathEnv
  return $true
}

Write-Step 'Node.js'
if (Test-Cmd node) { Write-Host "Var: $(node -v)" }
else { Install-Winget 'OpenJS.NodeJS.LTS' 'Node.js' | Out-Null }
$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if (-not $npm -and (Test-Path 'C:\Program Files\nodejs\npm.cmd')) { $npm = 'C:\Program Files\nodejs\npm.cmd' }
if (-not $npm) { Write-Host 'Node.js kurulamadı. https://nodejs.org adresinden LTS sürümünü kurup bu dosyayı tekrar çalıştır.' -ForegroundColor Red; Read-Host 'Çıkmak için Enter'; exit 1 }

Write-Step 'Site paketleri'
& $npm install --omit=dev --no-audit --no-fund | Out-Host

Write-Step 'Cloudflare tüneli (arkadaşların için internet linki)'
$cf = (Test-Cmd cloudflared) -or (Test-Path 'C:\Program Files (x86)\cloudflared\cloudflared.exe') -or (Test-Path 'C:\Program Files\cloudflared\cloudflared.exe')
if ($cf) { Write-Host 'Var.' } else { Install-Winget 'Cloudflare.cloudflared' 'cloudflared' | Out-Null }

Write-Step 'Otomatik altyazı (isteğe bağlı, yaklaşık 1 GB indirme)'
$ans = if ($env:DUBLAJ_TEST) { 'H' } else { Read-Host 'Otomatik altyazı kurulsun mu? (E/H)' }
if ($ans -match '^[eEyY]') {
  if (-not (Test-Cmd python) -or -not (python --version 2>$null)) { Install-Winget 'Python.Python.3.12' 'Python' | Out-Null }
  if (Test-Cmd python) {
    python -m pip install --upgrade pip | Out-Null
    python -m pip install faster-whisper | Out-Host
    Write-Host 'Altyazı modeli ilk kullanımda iner (~480 MB).'
  } else { Write-Host 'Python bulunamadı, altyazı atlandı. Site yine çalışır.' -ForegroundColor Yellow }
} else { Write-Host 'Atlandı. Site yine çalışır, sadece "Otomatik altyazı" düğmesi çalışmaz.' }

if (-not $env:DUBLAJ_TEST) {
Write-Step 'Masaüstü kısayolu'
$desk = [Environment]::GetFolderPath('Desktop')
$w = New-Object -ComObject WScript.Shell
$l = $w.CreateShortcut((Join-Path $desk 'Dublaj Başlat.lnk'))
$l.TargetPath = Join-Path $here 'Dublaj Baslat.bat'
$l.WorkingDirectory = $here
$l.IconLocation = 'C:\Windows\System32\imageres.dll,103'
$l.Save()

Write-Host "`nKurulum bitti. Masaüstündeki 'Dublaj Başlat' ile aç." -ForegroundColor Green
Read-Host 'Kapatmak için Enter'
}
