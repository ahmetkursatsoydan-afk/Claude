/**
 * "Nasıl oluştu?" dersi: aynı bölgenin gerçek ham verisinden, kaç açıdan bakıldığına göre
 * kesitin adım adım ortaya çıkışı (geri izdüşüm). Sahne ve panel parçası birlikte.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { formationData } from '../../app/formation';
import type { FormationResult } from '../../sim/formation';
import { useApp } from '../../state/store';
import { paintSlice } from '../../viewer/upscale';
import { regionById } from '../content';
import { startLesson } from '../flow';
import { useEasy } from '../store';
import { Icon, QuizCard } from './bits';
import { useSize } from './ScoutPlanner';

function useLesson(): FormationResult | null {
  const f = useApp((s) => s.formation);
  const region = useEasy((s) => s.region);
  useEffect(startLesson, [region]);
  return f.status === 'done' && formationData.main?.even ? formationData.main : null;
}

/** Kaç açı kullanıldıysa o kadar yönü çevrede gösterir. */
const steps = (F: FormationResult) => F.even!.filtered.k;

export function LessonStage() {
  const F = useLesson();
  const i = useEasy((s) => s.lessonK);
  const filt = useEasy((s) => s.lessonFilter);
  const R = regionById(useEasy((s) => s.region))!;
  const [wrap, size] = useSize<HTMLDivElement>();
  const cv = useRef<HTMLCanvasElement>(null);
  const D = Math.floor(Math.min(size.w, size.h));
  const ks = F ? steps(F) : [];
  const idx = Math.min(i, Math.max(0, ks.length - 1));
  useEffect(() => {
    if (!F || !cv.current || !D) return;
    const m = F.m, img = (filt ? F.even!.filtered : F.even!.unfiltered).imgs[idx];
    // pencere: filtreli görüntüde HU, filtresizde kendi aralığı
    let lo = -1000, hi = 0;
    if (filt) {
      const w = R.windows[0];
      const few = Math.max(1, 40 / ks[idx]);
      lo = w.wl - (w.ww / 2) * few;
      hi = w.wl + (w.ww / 2) * few;
    } else {
      const s = Float32Array.from(img).sort();
      lo = s[Math.floor(s.length * 0.2)];
      hi = s[Math.floor(s.length * 0.995)];
    }
    const o = paintSlice(img, m, hi - lo, (hi + lo) / 2, document.createElement('canvas'));
    const dpr = Math.min(2.5, window.devicePixelRatio || 1), P = Math.round(D * dpr);
    const c = cv.current;
    c.width = c.height = P;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, P, P);
    g.imageSmoothingQuality = 'high';
    // vücudu büyüt: baş 260 mm, gövde 430 mm görünür
    const view = REGION_FOV[R.formation] ?? 430, f = (F.m * F.pix) / view;
    const rim = P * 0.075, W = P - 2 * rim;
    g.save();
    g.beginPath();
    g.arc(P / 2, P / 2, W / 2, 0, Math.PI * 2);
    g.clip();
    g.drawImage(o, P / 2 - (W * f) / 2, P / 2 - (W * f) / 2, W * f, W * f);
    g.restore();
    // bakış yönleri
    const kk = ks[idx];
    g.strokeStyle = '#ffc933';
    g.lineWidth = Math.max(1, dpr * (kk > 128 ? 0.8 : 2));
    for (let a = 0; a < kk; a++) {
      const t = (a / kk) * Math.PI - Math.PI / 2;
      const x = Math.cos(t), y = Math.sin(t);
      g.globalAlpha = kk > 128 ? 0.5 : 1;
      g.beginPath();
      g.moveTo(P / 2 + x * (P / 2 - dpr), P / 2 + y * (P / 2 - dpr));
      g.lineTo(P / 2 + x * (P / 2 - rim * 0.55), P / 2 + y * (P / 2 - rim * 0.55));
      g.stroke();
    }
    g.globalAlpha = 1;
  }, [F, idx, filt, D, R]);
  return (
    <div className="ez-lesson" ref={wrap}>
      {F ? <canvas ref={cv} style={{ width: D, height: D }} role="img" aria-label={`${ks[idx]} açıdan bakılarak hesaplanan kesit`} /> : <p>Aynı bölgenin ham verisi hazırlanıyor…</p>}
    </div>
  );
}
const REGION_FOV: Record<string, number> = { brain: 240, thorax: 380, abdomen: 380, pelvis: 400 };

const SAY: [number, string][] = [
  [1, 'Tek açı. Işın bir yönden geçti, dedektörde bir gölge kaldı. Organların hangi derinlikte olduğunu bilmiyoruz, o yüzden gölgeyi bütün derinliğe eşit yayıyoruz.'],
  [2, 'İki açı. Gölgelerin kesiştiği yer biraz daha parlak. Orada bir şey var, ama ne?'],
  [4, 'Dört açı. Vücudun yeri belli olmaya başladı.'],
  [16, 'Dış hat seçiliyor. Çevresindeki yıldız gibi çizgiler, bakmadığımız açıların boşluğu.'],
  [64, 'Organlar beliriyor. Çizgiler inceldi.'],
  [200, 'Boşluklar kapanıyor, çizgiler neredeyse kayboldu.'],
  [1e9, 'Bütün açılar tamam. Görüntüdeki her nokta yüzlerce gölgenin toplamı.'],
];

export function LessonPanel({ more }: { more: () => void }) {
  const F = useLesson();
  const i = useEasy((s) => s.lessonK);
  const filt = useEasy((s) => s.lessonFilter);
  const set = useEasy((s) => s.set);
  const st = useApp((s) => s.formation.status);
  const ks = useMemo(() => (F ? steps(F) : []), [F]);
  const last = Math.max(0, ks.length - 1), idx = Math.min(i, last);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing || !F) return;
    if (idx >= last) return setPlaying(false);
    // ilk basamakların açıklaması uzun: okumaya zaman kalsın
    const t = setTimeout(() => set({ lessonK: idx + 1 }), idx < 2 ? 2800 : 1700);
    return () => clearTimeout(t);
  }, [playing, F, idx, last]);
  if (st === 'error') return <p>Ders verisi hesaplanamadı. Sayfayı yenileyip bir daha dene.</p>;
  return (
    <div className="ez-lessonp">
      <p>Tomografi fotoğraf çekmez. Çevreden toplanan gölgeleri geriye doğru yayıp üst üste bindirir. Oynat’a bas ya da sürgüyü çek, kesitin doğuşunu izle.</p>
      <div className="angles">
        <button
          className="play"
          disabled={!F}
          aria-label={playing ? 'Durdur' : 'Oynat'}
          onClick={() => {
            if (!playing && idx >= last) set({ lessonK: 0 });
            setPlaying(!playing);
          }}
        >
          <Icon n={playing ? 'pause' : 'play'} size={24} />
        </button>
        <label>
          <span>
            Kaç açıdan baktık? <b>{F ? ks[idx] : '…'}</b>
          </span>
          <input
            type="range"
            min={0}
            max={last}
            value={idx}
            disabled={!F}
            onChange={(e) => {
              setPlaying(false);
              set({ lessonK: Number(e.target.value) });
            }}
          />
        </label>
      </div>
      <p className="say" aria-live="polite">
        {F ? SAY.find(([n]) => ks[idx] <= n && (idx < last || n === 1e9))?.[1] : 'Hazırlanıyor…'}
      </p>
      <button className={'ez-toggle' + (filt ? ' on' : '')} role="switch" aria-checked={filt} disabled={!F} onClick={() => set({ lessonFilter: !filt })}>
        <i />
        <span>
          <b>Sisi temizle (filtre)</b>
          {filt ? 'Her gölge yayılmadan önce kenarları keskinleştirildi. Sis kalktı.' : 'Gölgeler üst üste binince ortada bir sis birikir. Filtre bunu önceden çıkarır.'}
        </span>
      </button>
      <QuizCard id="ders" />
      <button className="ez-link" onClick={more}>
        Bilgisayarın hatasını nasıl düzelttiğini de gör (iteratif hesaplama, artefaktlar)
      </button>
    </div>
  );
}
