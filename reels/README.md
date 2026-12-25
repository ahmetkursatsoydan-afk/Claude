# Seri özet Reels üretici

Gün gün paylaşılan bir serinin videolarından tek bir 9:16 özet Reels çıkarır.
Python standart kütüphanesi ve FFmpeg dışında hiçbir şey gerektirmez.

```
[ Kanca 2 sn ]   GÜN 1 üstte, son gün altta, ortada "9 GÜNDE GRAFİTİ"
[ Her gün 1,5 sn ] üstte ilerleme çubuğu + "GÜN X"
[ Kapanış 2 sn ] son karenin bulanık hali üstünde "GÜN 10 / YARIN"
```

9 günlük bir seride toplam süre 17,5 saniyedir. Çıktı Instagram'ın beklediği
biçimdedir: 1080×1920, 30 fps, H.264 High, AAC 48 kHz, `+faststart`.

## Kullanım

```bash
python3 seri_ozet.py gun1.mp4 gun2.mp4 ... gun9.mp4 -o cikti/ozet.mp4 --onizleme
```

Videoları gün sırasıyla verin. `--onizleme`, her bölümden bir kare içeren bir PNG
de üretir; videoyu açmadan düzeni kontrol etmek için kullanılır.

## Sık kullanılan seçenekler

| Seçenek | Ne yapar |
|---|---|
| `--konu "KALİGRAFİ"` | Başlıktaki konuyu değiştirir (varsayılan GRAFİTİ) |
| `--baslik "..."` | Kanca başlığını tamamen değiştirir |
| `--kapanis "GÜN 10\|YARIN"` | Kapanış satırları; `""` verilirse kapanış kartı eklenmez |
| `--kullanici "@hesap"` | Kapanış kartına hesap adını ekler |
| `--sure 2` | Her günün süresi (varsayılan 1,5 sn) |
| `--kesit "3=4.5,7=10"` | 3. günü 4,5. saniyeden, 7. günü 10. saniyeden başlatır |
| `--kanca-kesit "1=0"` | Kancadaki ilk/son gün kesitini elle seçer (varsayılan: klibin sonu) |
| `--konum 0.6` | Elle seçilmeyen günlerde kesitin klipteki yeri (0 baş, 1 son) |
| `--etiketsiz` | "GÜN X" yazısını ve çubuğu ekleme (videolarda zaten yazı varsa) |
| `--yerlesim` | `otomatik` (varsayılan): dikey kayıtlar ekranı doldurur, yatay ve 3:4 kayıtlar kırpılmadan bulanık kenarla gösterilir. `kapla` veya `bulanik` ile sabitlenebilir |
| `--muzik parca.mp3 --muzik-baslangic 12` | Sesi müzikle değiştirir, sonda yavaşça kısar |
| `--ses sessiz` | Sessiz çıktı (müzik Instagram'da eklenecekse) |
| `--ilk-gun 6` | Numaralandırmayı 6. günden başlatır |

## Desteklenen girdiler

- Her çözünürlük ve kare hızı (dikey, yatay, 60 fps…), telefonun döndürme bilgisi dahil
- iPhone HDR (HLG / Dolby Vision) kayıtlar: SDR'ye dönüştürülür, renkler soluk çıkmaz
- Sesi olmayan videolar (o bölüm sessiz kalır)
- Fotoğraflar (`.jpg`, `.png`)
- Kesitten kısa klipler: son kare kalan süre boyunca tutulur

## Ses

Varsayılan olarak her günün kendi sesi kullanılır ve toplam ses −14 LUFS'e
dengelenir. Erişim için genelde daha iyisi, videoyu `--ses sessiz` ile çıkarıp
müziği Instagram'ın kendi kütüphanesinden eklemektir.
