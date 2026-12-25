#!/usr/bin/env python3
"""Gün gün paylaşılan bir serinin videolarından 9:16 Reels özet videosu üretir.

Akış:
  1. Kanca: ilk gün (üstte) ile son gün (altta) yan yana, ortada başlık.
  2. Montaj: her günden kısa bir kesit, üstte "GÜN X" ve ilerleme çubuğu.
  3. Kapanış: son karenin bulanık hali üstünde "GÜN 10 / YARIN" kartı.

Yalnızca Python standart kütüphanesi ve FFmpeg (ffmpeg + ffprobe) kullanır.

Örnek:
    python3 seri_ozet.py gun1.mp4 gun2.mp4 ... gun9.mp4 -o ozet.mp4 --onizleme
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

W, H = 1080, 1920
FPS = 30
SES_HZ = 48000
VURGU = "0xFFD400"

FONT_ADAYLARI = (
    "/usr/share/fonts/opentype/inter/InterDisplay-Black.otf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
)
HDR_EGRILERI = {"arib-std-b67", "smpte2084"}
GORSEL_BICIMLERI = {"image2", "png_pipe", "jpeg_pipe", "webp_pipe", "bmp_pipe", "tiff_pipe"}

# Reels arayüzü üstte ~200 px, altta ~450 px kaplar; yazılar bu aralığın içinde kalır.
CUBUK_Y = 232


@dataclass
class Kaynak:
    yol: Path
    gun: int
    sure: float | None  # None: tek kare görsel (jpg/png)
    ses_var: bool
    hdr_egrisi: str | None
    en_boy: float  # ekranda görünen genişlik / yükseklik (döndürme dahil)


# --------------------------------------------------------------------------- yardımcılar


def calistir(komut: list[str]) -> None:
    sonuc = subprocess.run(komut, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if sonuc.returncode != 0:
        sys.exit(f"FFmpeg hatası:\n{' '.join(komut)}\n\n{sonuc.stderr[-3000:]}")


def kacis(deger: str) -> str:
    """Filtre seçeneği değerini FFmpeg filtergraph için iki seviyede kaçışlar."""
    for karakter in "\\':":
        deger = deger.replace(karakter, "\\" + karakter)
    for karakter in "\\'[],;":
        deger = deger.replace(karakter, "\\" + karakter)
    return deger


def incele(yol: Path, gun: int) -> Kaynak:
    sonuc = subprocess.run(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(yol)],
        capture_output=True,
        text=True,
    )
    if sonuc.returncode != 0:
        sys.exit(f"Dosya okunamadı: {yol}\n{sonuc.stderr}")
    bilgi = json.loads(sonuc.stdout)
    akislar = bilgi.get("streams", [])
    video = next((a for a in akislar if a.get("codec_type") == "video"), None)
    if video is None:
        sys.exit(f"Görüntü bulunamadı: {yol}")
    bicim = bilgi.get("format", {})
    gorsel = bool(set(bicim.get("format_name", "").split(",")) & GORSEL_BICIMLERI)
    sure = None
    if not gorsel:
        # Ses görüntüden uzun olabilir; önce görüntü akışının süresine bak.
        sure = float(video.get("duration") or bicim.get("duration") or 0)
        if sure <= 0:
            sys.exit(f"Süre okunamadı: {yol}")
    egri = video.get("color_transfer")
    genislik, yukseklik = int(video.get("width") or 9), int(video.get("height") or 16)
    donus = next((int(float(v["rotation"])) for v in video.get("side_data_list", []) if "rotation" in v), 0)
    donus = donus or int(video.get("tags", {}).get("rotate", 0))
    if abs(donus) % 180 == 90:
        genislik, yukseklik = yukseklik, genislik
    return Kaynak(
        yol=yol,
        gun=gun,
        sure=sure,
        ses_var=any(a.get("codec_type") == "audio" for a in akislar),
        hdr_egrisi=egri if egri in HDR_EGRILERI else None,
        en_boy=genislik / yukseklik,
    )


def kesit_haritasi(metin: str | None) -> dict[int, float]:
    """"3=4.5,7=10" -> {3: 4.5, 7: 10.0}"""
    harita: dict[int, float] = {}
    for parca in filter(None, (metin or "").split(",")):
        try:
            gun, saniye = parca.split("=")
            harita[int(gun)] = float(saniye)
        except ValueError:
            raise ValueError(f"geçersiz kesit {parca!r} (biçim: GÜN=SANİYE, ör. 3=4.5)") from None
    return harita


def baslangic_sec(k: Kaynak, sure: float, merkez_orani: float, elle: float | None) -> float:
    if k.sure is None:
        return 0.0
    bas = elle if elle is not None else k.sure * merkez_orani - sure / 2
    return min(max(bas, 0.0), max(k.sure - sure, 0.0))


def boyut_sigdir(metin: str, taban: int, genislik: int = 980) -> int:
    """Kalın büyük harf yazının satıra sığması için yaklaşık punto."""
    return max(36, min(taban, int(genislik / (0.6 * max(len(metin), 1)))))


def tam_ekran_yerlesim(k: Kaynak, istenen: str) -> str:
    """otomatik: dikey kayıtları kırparak doldurur; yatay ya da 3:4 kareyi kırpmadan,
    kenarları bulanık gösterir (kırpınca genişliğin %20'sinden fazlası gidecekse)."""
    if istenen != "otomatik":
        return istenen
    kayip = 1 - min(k.en_boy, W / H) / max(k.en_boy, W / H)
    return "bulanik" if kayip > 0.2 else "kapla"


class Metinler:
    """drawtext için yazıları dosyaya yazar; kaçış sorunlarını tamamen ortadan kaldırır."""

    def __init__(self, klasor: Path, font: str):
        self.klasor = klasor
        self.font = font
        self.sayac = 0

    def ciz(
        self,
        metin: str,
        boyut: int,
        x: str,
        y: str,
        renk: str = "white",
        kenar: int = 8,
        gecikme: float = 0.0,
    ) -> str:
        self.sayac += 1
        dosya = self.klasor / f"metin_{self.sayac:02d}.txt"
        dosya.write_text(metin, encoding="utf-8")
        alfa = f"min(1,max(0,(t-{gecikme})/0.15))"
        return ":".join(
            [
                f"drawtext=fontfile={kacis(self.font)}",
                f"textfile={kacis(str(dosya))}",
                "expansion=none",
                f"fontsize={boyut}",
                f"fontcolor={renk}",
                f"borderw={kenar}",
                "bordercolor=black",
                f"x={x}",
                f"y={y}",
                f"alpha='{alfa}'",
            ]
        )


# --------------------------------------------------------------------------- filtre parçaları


def girdi(k: Kaynak, bas: float, sure: float) -> list[str]:
    if k.sure is None:
        return ["-loop", "1", "-framerate", str(FPS), "-t", f"{sure + 0.5:.3f}", "-i", str(k.yol)]
    return ["-ss", f"{bas:.3f}", "-t", f"{sure + 0.5:.3f}", "-i", str(k.yol)]


def duzenle(giris: str, cikis: str, k: Kaynak, gw: int, gy: int, yerlesim: str, onek: str) -> list[str]:
    """Kaynağı gw x gy boyutuna, 30 fps ve BT.709 SDR'ye getirir."""
    on: list[str] = []
    if k.hdr_egrisi:
        on.append(
            f"zscale=tin={k.hdr_egrisi}:min=bt2020nc:pin=bt2020:rin=tv:t=linear:npl=100,"
            "format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,"
            "zscale=t=bt709:m=bt709:r=tv,format=yuv420p"
        )
    renk = "flags=lanczos:force_divisible_by=2:out_color_matrix=bt709:out_range=tv"
    kapla = f"scale={gw}:{gy}:force_original_aspect_ratio=increase:{renk},crop={gw}:{gy}"
    son = f"setsar=1,fps={FPS},format=yuv420p"
    if yerlesim == "kapla":
        return [f"[{giris}]" + ",".join(on + [kapla, son]) + f"[{cikis}]"]
    sigdir = f"scale={gw}:{gy}:force_original_aspect_ratio=decrease:{renk}"
    return [
        f"[{giris}]" + ",".join(on + ["split=2"]) + f"[{onek}a][{onek}b]",
        f"[{onek}a]{kapla},gblur=sigma=40,eq=brightness=-0.12[{onek}arka]",
        f"[{onek}b]{sigdir}[{onek}on]",
        f"[{onek}arka][{onek}on]overlay=(W-w)/2:(H-h)/2,{son}[{cikis}]",
    ]


def uzat(sure: float) -> str:
    """Kısa klipleri son kareyle doldurur ve tam süreye keser."""
    return f"tpad=stop_mode=clone:stop_duration={sure:.3f},trim=duration={sure:.3f},setpts=PTS-STARTPTS"


def ses_zinciri(giris: str, sure: float) -> str:
    return (
        f"[{giris}]aformat=sample_fmts=fltp:sample_rates={SES_HZ}:channel_layouts=stereo,"
        f"apad,atrim=duration={sure:.3f},asetpts=PTS-STARTPTS,"
        f"afade=t=in:d=0.02,afade=t=out:st={sure - 0.03:.3f}:d=0.03[a]"
    )


def parca_yaz(girdiler: list[str], filtre: list[str], ses_girdisi: str | None, sure: float, hedef: Path) -> None:
    """Ara parçayı neredeyse kayıpsız yazar; ses yoksa sessizlik ekler."""
    komut = ["ffmpeg", "-y", "-v", "error", *girdiler]
    if ses_girdisi is None:
        sessiz_sira = girdiler.count("-i")
        komut += ["-f", "lavfi", "-t", f"{sure:.3f}", "-i", f"anullsrc=r={SES_HZ}:cl=stereo"]
        ses_girdisi = f"{sessiz_sira}:a"
    filtre = filtre + [ses_zinciri(ses_girdisi, sure)]
    komut += [
        "-filter_complex", ";".join(filtre),
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-pix_fmt", "yuv420p",
        "-c:a", "pcm_s16le", "-ar", str(SES_HZ), "-ac", "2",
        str(hedef),
    ]
    calistir(komut)


# --------------------------------------------------------------------------- bölümler


def kanca(ilk: Kaynak, son: Kaynak, ayar, m: Metinler, hedef: Path) -> None:
    sure = ayar.kanca_sure
    elle = ayar.kanca_kesit
    # Varsayılan: iki günün de bitmiş hali, yani klibin sonu.
    bas1 = baslangic_sec(ilk, sure, 1.0, elle.get(ilk.gun))
    bas2 = baslangic_sec(son, sure, 1.0, elle.get(son.gun))
    if ilk.sure is not None and ilk.gun not in elle:
        bas1 = max(bas1 - 0.3, 0.0)
    if son.sure is not None and son.gun not in elle:
        bas2 = max(bas2 - 0.3, 0.0)

    yari = H // 2
    yerlesim = "kapla" if ayar.yerlesim == "otomatik" else ayar.yerlesim
    filtre = [
        *duzenle("0:v", "u0", ilk, W, yari, yerlesim, "u"),
        *duzenle("1:v", "l0", son, W, yari, yerlesim, "l"),
        f"[u0]{uzat(sure)}[u]",
        f"[l0]{uzat(sure)}[l]",
    ]
    bant_y, bant_h = yari - 75, 150
    baslik_boyut = boyut_sigdir(ayar.baslik, 104)
    katman = [
        "vstack=inputs=2",
        f"drawbox=x=0:y={bant_y}:w={W}:h={bant_h}:color=black@0.85:t=fill",
        m.ciz(ayar.baslik, baslik_boyut, "(w-text_w)/2", f"{bant_y}+({bant_h}-text_h)/2", kenar=0),
        m.ciz(f"GÜN {ilk.gun}", 110, "60", "250"),
        m.ciz(f"GÜN {son.gun}", 110, "60", f"{yari + 105}", renk=VURGU, gecikme=0.2),
    ]
    filtre.append("[u][l]" + ",".join(katman) + "[v]")
    ses = "1:a" if (ayar.ses == "orijinal" and son.ses_var) else None
    parca_yaz(girdi(ilk, bas1, sure) + girdi(son, bas2, sure), filtre, ses, sure, hedef)


def gun_kesiti(k: Kaynak, sira: int, toplam: int, ayar, m: Metinler, hedef: Path) -> None:
    sure = ayar.sure
    bas = baslangic_sec(k, sure, ayar.konum, ayar.kesit.get(k.gun))
    filtre = [*duzenle("0:v", "v0", k, W, H, tam_ekran_yerlesim(k, ayar.yerlesim), "g")]
    katman = [uzat(sure)]
    if not ayar.etiketsiz:
        dolu = round(900 * sira / toplam)
        katman += [
            f"drawbox=x=90:y={CUBUK_Y}:w=900:h=12:color=white@0.35:t=fill",
            f"drawbox=x=90:y={CUBUK_Y}:w={dolu}:h=12:color={VURGU}:t=fill",
            m.ciz(f"GÜN {k.gun}", 130, "(w-text_w)/2", f"{CUBUK_Y + 40}"),
        ]
    filtre.append("[v0]" + ",".join(katman) + "[v]")
    ses = "0:a" if (ayar.ses == "orijinal" and k.ses_var) else None
    parca_yaz(girdi(k, bas, sure), filtre, ses, sure, hedef)


def kapanis(son: Kaynak, ayar, m: Metinler, hedef: Path) -> None:
    sure = ayar.kapanis_sure
    bas = 0.0 if son.sure is None else max(son.sure - 0.5, 0.0)
    satirlar = [s.strip() for s in ayar.kapanis.split("|") if s.strip()]
    filtre = [*duzenle("0:v", "v0", son, W, H, "kapla", "k")]
    katman = [
        "trim=end_frame=1",
        uzat(sure),
        "gblur=sigma=30",
        "eq=brightness=-0.28:saturation=0.9",
    ]
    y = 620
    for i, satir in enumerate(satirlar):
        boyut = boyut_sigdir(satir, 200 if i == 0 else 150)
        renk = VURGU if i == 0 else "white"
        katman.append(m.ciz(satir, boyut, "(w-text_w)/2", str(y), renk=renk, kenar=10, gecikme=0.15 * i))
        y += boyut + 40
    y += 40
    for i, alt in enumerate(filter(None, [ayar.alt_yazi, ayar.kullanici])):
        katman.append(
            m.ciz(alt, boyut_sigdir(alt, 58), "(w-text_w)/2", str(y), kenar=5, gecikme=0.3 + 0.15 * i)
        )
        y += 90
    filtre.append("[v0]" + ",".join(katman) + "[v]")
    parca_yaz(girdi(son, bas, 1.0), filtre, None, sure, hedef)


def birlestir(parcalar: list[Path], toplam: float, ayar, klasor: Path, hedef: Path) -> None:
    liste = klasor / "liste.txt"
    liste.write_text("".join(f"file '{p.name}'\n" for p in parcalar), encoding="utf-8")
    komut = ["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(liste)]
    if ayar.muzik:
        komut += ["-stream_loop", "-1", "-ss", f"{ayar.muzik_baslangic:.3f}", "-i", str(ayar.muzik)]
        ses = (
            f"[1:a]aformat=sample_fmts=fltp:sample_rates={SES_HZ}:channel_layouts=stereo,"
            f"atrim=duration={toplam:.3f},asetpts=PTS-STARTPTS,"
            f"afade=t=in:d=0.05,afade=t=out:st={toplam - 1.2:.3f}:d=1.2[a]"
        )
    elif ayar.ses == "orijinal":
        ses = (
            f"[0:a]loudnorm=I=-14:TP=-1.5:LRA=11,aresample={SES_HZ},"
            f"afade=t=out:st={toplam - 0.5:.3f}:d=0.5[a]"
        )
    else:
        ses = "[0:a]anull[a]"
    komut += [
        "-filter_complex", ses,
        "-map", "0:v", "-map", "[a]",
        "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-maxrate", "12M", "-bufsize", "24M",
        "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", str(FPS), "-g", str(FPS * 2),
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        "-c:a", "aac", "-b:a", "192k", "-ar", str(SES_HZ), "-ac", "2",
        "-t", f"{toplam:.3f}", "-movflags", "+faststart",
        str(hedef),
    ]
    calistir(komut)


def onizleme(video: Path, anlar: list[float], klasor: Path, hedef: Path) -> None:
    """Her bölümden bir kareyi tek bir görselde toplar."""
    for i, an in enumerate(anlar):
        calistir([
            "ffmpeg", "-y", "-v", "error", "-ss", f"{an:.3f}", "-i", str(video),
            "-frames:v", "1", "-vf", "scale=270:480", str(klasor / f"kare_{i:02d}.png"),
        ])
    sutun = min(6, len(anlar))
    satir = math.ceil(len(anlar) / sutun)
    calistir([
        "ffmpeg", "-y", "-v", "error", "-framerate", "1", "-i", str(klasor / "kare_%02d.png"),
        "-vf", f"tile={sutun}x{satir}:padding=10:margin=10:color=0x222222",
        "-frames:v", "1", str(hedef),
    ])


# --------------------------------------------------------------------------- ana akış


def font_bul(istenen: str | None) -> str:
    if istenen:
        if not Path(istenen).is_file():
            sys.exit(f"Font bulunamadı: {istenen}")
        return istenen
    for aday in FONT_ADAYLARI:
        if Path(aday).is_file():
            return aday
    sonuc = subprocess.run(["fc-match", "-f", "%{file}", "sans:bold"], capture_output=True, text=True)
    if sonuc.returncode == 0 and sonuc.stdout:
        return sonuc.stdout
    sys.exit("Kalın bir font bulunamadı; --font ile bir .ttf/.otf yolu verin.")


def arguman_oku(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Gün gün seri videolarından 9:16 Reels özet videosu üretir.",
    )
    p.add_argument("videolar", nargs="+", type=Path, help="Gün sırasına göre videolar (jpg/png de olur)")
    p.add_argument("-o", "--cikti", type=Path, default=Path("seri_ozet.mp4"))
    p.add_argument("--ilk-gun", type=int, default=1, help="İlk videonun gün numarası (varsayılan 1)")
    p.add_argument("--konu", default="GRAFİTİ", help="Başlıktaki konu (varsayılan GRAFİTİ)")
    p.add_argument("--baslik", help='Kanca başlığı (varsayılan "<N> GÜNDE <KONU>")')
    p.add_argument("--kapanis", help='Kapanış satırları, "|" ile ayrılır (varsayılan "GÜN <N+1>|YARIN"); boş: kapanış yok')
    p.add_argument("--alt-yazi", default="Seriyi kaçırmamak için takip et", help="Kapanıştaki küçük yazı")
    p.add_argument("--kullanici", default="", help="Kapanışta gösterilecek hesap adı, ör. @hesap")
    p.add_argument("--sure", type=float, default=1.5, help="Her günün süresi, saniye (varsayılan 1.5)")
    p.add_argument("--kanca-sure", type=float, default=2.0)
    p.add_argument("--kapanis-sure", type=float, default=2.0)
    p.add_argument("--konum", type=float, default=0.6, help="Kesitin klip içindeki yeri, 0-1 (varsayılan 0.6)")
    p.add_argument("--kesit", help='Elle başlangıç saniyesi: "3=4.5,7=10" (gün=saniye)')
    p.add_argument("--kanca-kesit", help="Kancadaki ilk/son gün için elle başlangıç, aynı biçim")
    p.add_argument("--yerlesim", choices=["otomatik", "kapla", "bulanik"], default="otomatik",
                   help="kapla: kırparak doldurur; bulanik: tamamını gösterir, kenarlar bulanık; "
                        "otomatik: dikey kayıtlar kapla, yataylar bulanik")
    p.add_argument("--etiketsiz", action="store_true", help="GÜN yazısı ve çubuk ekleme (videoda zaten varsa)")
    p.add_argument("--ses", choices=["orijinal", "sessiz"], default="orijinal")
    p.add_argument("--muzik", type=Path, help="Sesi bu müzikle değiştir")
    p.add_argument("--muzik-baslangic", type=float, default=0.0, help="Müziğin başlayacağı saniye")
    p.add_argument("--font", help="Font dosyası (.ttf/.otf)")
    p.add_argument("--onizleme", action="store_true", help="Her bölümden kare içeren bir PNG de üret")
    ayar = p.parse_args(argv)

    n = len(ayar.videolar)
    son_gun = ayar.ilk_gun + n - 1
    if ayar.baslik is None:
        ayar.baslik = f"{n} GÜNDE {ayar.konu}"
    if ayar.kapanis is None:
        ayar.kapanis = f"GÜN {son_gun + 1}|YARIN"
    gunler = range(ayar.ilk_gun, son_gun + 1)
    for ad in ("kesit", "kanca_kesit"):
        try:
            harita = kesit_haritasi(getattr(ayar, ad))
        except ValueError as hata:
            p.error(f"--{ad.replace('_', '-')}: {hata}")
        disarida = sorted(set(harita) - set(gunler))
        if disarida:
            p.error(f"--{ad.replace('_', '-')}: {disarida} günleri {ayar.ilk_gun}-{son_gun} aralığında değil")
        setattr(ayar, ad, harita)
    if not 0 <= ayar.konum <= 1:
        p.error("--konum 0 ile 1 arasında olmalı")
    for ad in ("sure", "kanca_sure", "kapanis_sure"):
        if getattr(ayar, ad) < 0.5:
            p.error(f"--{ad.replace('_', '-')} en az 0.5 saniye olmalı")
    for yol in [*ayar.videolar, *([ayar.muzik] if ayar.muzik else [])]:
        if not yol.is_file():
            p.error(f"Dosya yok: {yol}")
    return ayar


def main(argv: list[str] | None = None) -> None:
    ayar = arguman_oku(argv)
    for arac in ("ffmpeg", "ffprobe"):
        if shutil.which(arac) is None:
            sys.exit(f"{arac} bulunamadı; önce FFmpeg kurun.")

    kaynaklar = [incele(yol, ayar.ilk_gun + i) for i, yol in enumerate(ayar.videolar)]
    font = font_bul(ayar.font)
    klasor = Path(tempfile.mkdtemp(prefix="seri_ozet_"))
    try:
        m = Metinler(klasor, font)
        parcalar: list[Path] = []
        sureler: list[float] = []

        if len(kaynaklar) >= 2:
            print("Kanca hazırlanıyor…")
            parcalar.append(klasor / "p00_kanca.mov")
            kanca(kaynaklar[0], kaynaklar[-1], ayar, m, parcalar[-1])
            sureler.append(ayar.kanca_sure)

        for sira, k in enumerate(kaynaklar, start=1):
            print(f"GÜN {k.gun} hazırlanıyor… ({k.yol.name})")
            parcalar.append(klasor / f"p{sira:02d}_gun.mov")
            gun_kesiti(k, sira, len(kaynaklar), ayar, m, parcalar[-1])
            sureler.append(ayar.sure)

        if ayar.kapanis.strip():
            print("Kapanış kartı hazırlanıyor…")
            parcalar.append(klasor / "p99_kapanis.mov")
            kapanis(kaynaklar[-1], ayar, m, parcalar[-1])
            sureler.append(ayar.kapanis_sure)

        toplam = sum(sureler)
        print("Birleştiriliyor ve Reels için kodlanıyor…")
        ayar.cikti.parent.mkdir(parents=True, exist_ok=True)
        birlestir(parcalar, toplam, ayar, klasor, ayar.cikti)

        print(f"\nHazır: {ayar.cikti}  ({toplam:.1f} sn, {ayar.cikti.stat().st_size / 1e6:.1f} MB)")
        if ayar.onizleme:
            anlar, gecen = [], 0.0
            for i, s in enumerate(sureler):
                son_bolum = i == len(sureler) - 1 and ayar.kapanis.strip()
                anlar.append(gecen + (s - 0.2 if son_bolum else s / 2))
                gecen += s
            png = ayar.cikti.with_name(ayar.cikti.stem + "_onizleme.png")
            onizleme(ayar.cikti, anlar, klasor, png)
            print(f"Önizleme: {png}")
    finally:
        shutil.rmtree(klasor, ignore_errors=True)


if __name__ == "__main__":
    main()
