/** Kolay modun büyük alanı: 3B oda üstü bilgiler, ön görüntü, ayar önizlemesi, görüntüleyici, ders. */
import { useEffect, useRef, useState } from 'react';
import { sceneAnchors } from '../../app/sceneBus';
import { currentPlan, previewSlice } from '../../app/controller';
import type { SliceResult } from '../../sim/protocol';
import { useApp } from '../../state/store';
import { regionById } from '../content';
import { useEasy, type EasyStep } from '../store';
import { EasyViewer } from './EasyViewer';
import { LessonStage } from './Lesson';
import { ScoutPlanner, useSize } from './ScoutPlanner';
import { paintSlice } from '../../viewer/upscale';

export function easyRoomVisible(step: EasyStep, topoDone: boolean): boolean {
  return step === 'sec' || step === 'yatir' || step === 'cek' || (step === 'on' && !topoDone);
}

export function EasyStage() {
  const step = useEasy((s) => s.step);
  const tab = useEasy((s) => s.tab);
  const R = regionById(useEasy((s) => s.region));
  const topo = useApp((s) => s.topo.status);
  if (step === 'bak' && R) return <div className="ez-dark">{tab === 'ders' ? <LessonStage /> : <EasyViewer />}</div>;
  if (step === 'ayar' && R) return <Preview />;
  if (step === 'on' && topo === 'done' && R)
    return (
      <div className="ez-dark">
        <ScoutPlanner R={R} />
      </div>
    );
  return (
    <>
      {step === 'on' && topo === 'acquiring' && R && (
        <div className="ez-pip">
          <ScoutPlanner R={R} />
        </div>
      )}
      <RoomOverlay />
    </>
  );
}

const PART: Record<string, { t: string; d: string }> = {
  gantri: { t: 'Gantri', d: 'Tüp ve dedektör bu halkanın içinde döner.' },
  masa: { t: 'Hareketli masa', d: 'Hastayı halkanın içinden yavaşça geçirir.' },
  tup: { t: 'X-ışını tüpü', d: 'Işını yelpaze gibi gönderir.' },
  dedektor: { t: 'Dedektör', d: 'Vücuttan geçebilen ışını ölçer.' },
};

function RoomOverlay() {
  const step = useEasy((s) => s.step);
  const parts = useEasy((s) => s.parts);
  const beam = useApp((s) => s.hw.beam);
  const scanning = useApp((s) => s.scan.status === 'scanning');
  const ids = step === 'cek' ? ['tup', 'dedektor'] : parts ? ['gantri', 'masa'] : [];
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  const key = ids.join();
  useEffect(() => {
    if (!key) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      for (const a of sceneAnchors()) {
        const el = refs.current[a.id];
        if (!el) continue;
        el.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px)`;
        // etiket sahnenin dışına taşacaksa noktanın öbür yanına geçer
        const tag = el.lastElementChild as HTMLElement, host = el.parentElement!;
        el.classList.toggle('lf', a.x + 20 + tag.offsetWidth > host.clientWidth && a.x > tag.offsetWidth);
        el.classList.toggle('dn', a.y - 14 - tag.offsetHeight < 0);
        el.style.opacity = a.vis ? '1' : '0';
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [key]);
  return (
    <div className="ez-room">
      {ids.map((id) => (
        <div key={id} className="part" ref={(el) => void (refs.current[id] = el)}>
          <i />
          <span>
            <b>{PART[id].t}</b>
            {step !== 'cek' && <em>{PART[id].d}</em>}
          </span>
        </div>
      ))}
      {beam !== 'off' && <div className="xray">X-ışını açık (canlandırma)</div>}
      {scanning && <Live />}
    </div>
  );
}

/** Çekim sırasında toplanan gölge sayısı */
function Live() {
  const scan = useApp((s) => s.scan);
  const p = useApp((s) => s.params);
  const plan = currentPlan();
  const turns = (plan.scanTime * scan.progress) / p.rotTime;
  return (
    <div className="live">
      <b>{Math.round(turns * 1000).toLocaleString('tr-TR')}</b> gölge toplandı
      <span>{turns.toFixed(1).replace('.', ',')} tur</span>
    </div>
  );
}

function Preview() {
  const params = useApp((s) => s.params);
  const R = regionById(useEasy((s) => s.region))!;
  const [r, setR] = useState<SliceResult | null>(null);
  const [busy, setBusy] = useState(true);
  const [wrap, size] = useSize<HTMLDivElement>();
  const cv = useRef<HTMLCanvasElement>(null);
  const buf = useRef(document.createElement('canvas'));
  const D = Math.floor(Math.min(size.w, size.h));
  const key = [params.mAs, params.thickness, params.kernel, params.kVp].join();
  useEffect(() => {
    let live = true;
    setBusy(true);
    previewSlice(params, R.startZ)
      .then((x) => {
        if (!live) return;
        setR(x);
        setBusy(false);
        useEasy.getState().set({ previewNoise: x.stats.noiseSigma });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(() => {
    if (!r || !cv.current || !D) return;
    const w = R.windows[0];
    paintSlice(r.hu, r.m, w.ww, w.wl, buf.current);
    const P = Math.round(D * Math.min(2.5, window.devicePixelRatio || 1));
    cv.current.width = cv.current.height = P;
    const g = cv.current.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(buf.current, 0, 0, P, P);
  }, [r, D]);
  return (
    <div className="ez-dark ez-preview">
      <div className="fit" ref={wrap}>
        <canvas ref={cv} style={{ width: D, height: D, opacity: r ? 1 : 0 }} role="img" aria-label="Seçilen ayarlarla hesaplanan örnek kesit" />
        <span className="tag">{busy ? 'Yeni ayarla hesaplanıyor…' : 'Önizleme: bu ayarlarla bir kesit'}</span>
      </div>
    </div>
  );
}
