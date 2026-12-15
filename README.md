# Dublaj Odası

Arkadaşlarınla bir video sahnesini birlikte seslendirmek için site. Kendi bilgisayarında çalışır, arkadaşların gönderdiğin linkten girer. Hesap gerekmez.

## Özellikler
- 2-12 kişilik odalar, davet linki
- Konuşmaları ses dalgasından otomatik bulma, replik paylaşma
- Tarayıcıdan mikrofonla kayıt
- Dublajlı izleme ve videoyu `.webm` olarak indirme
- İsteğe bağlı otomatik altyazı (Whisper, kendi bilgisayarında)

## Kurulum
Yeşil **Code** düğmesi → **Download ZIP** ile indir ve bir klasöre çıkar.

**Windows**
1. `KURULUM.bat`'a çift tıkla (bir kere yeterli).
2. Masaüstündeki **Dublaj Başlat**'a çift tıkla.

**Linux** (henüz denenmedi)
```bash
bash kurulum.sh   # bir kere
bash baslat.sh    # her seferinde
```

## Kullanım
1. Site sende `http://localhost:8787` adresinde açılır.
2. 1-2 dakika sonra pencerede arkadaşların için bir link çıkar (Cloudflare Tunnel).
3. Odayı kur, videoyu yükle, **Davet linkini kopyala** ile arkadaşlarına at.

Pencere açık kaldıkça site çalışır, link her açılışta değişir. Videolar ve kayıtlar siteyi açan kişinin bilgisayarında, `data/` klasöründe durur.
