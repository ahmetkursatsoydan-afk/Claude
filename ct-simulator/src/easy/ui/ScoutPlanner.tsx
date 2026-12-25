/** Ön görüntü sahnesi: canlı oluşum ve iki sarı çizgiyle çekim aralığı seçimi. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { topoStore } from '../../app/data';
import { useApp } from '../../state/store';
import { num, type Region } from '../content';
import { checkRange } from '../flow';
import { scoutCanvas } from './scoutImage';

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}
export { useSize };

export function ScoutPlanner({ R }: { R: Region }) {
  const [wrap, size] = useSize<HTMLDivElement>();
  const cv = useRef<HTMLCanvasElement>(null);
  const topo = useApp((s) => s.topo);
  const params = useApp((s) => s.params);
  const setParams = useApp((s) => s.setParams);
  const tableT = useApp((s) => Math.round(s.hw.tableT / 5) * 5);
  const live = topo.status === 'acquiring';
  const td = topoStore.current;
  const img = useRef<HTMLCanvasElement | null>(null);

  const geo = useMemo(() => {
    if (!td || !size.w) return null;
    const len = td.rows * td.dz, wid = td.cols * td.dx;
    // yanlardaki boş havayı kırp: gövde ortada, ~46 cm yeter
    const showW = Math.min(wid, 460);
    const s = Math.min(size.w / showW, size.h / len);
    return { s, len, wid, w: showW * s, h: len * s, x: (size.w - showW * s) / 2, y: (size.h - len * s) / 2, z0: td.z0, off: ((wid - showW) / 2) * s };
  }, [td, size.w, size.h, topo.version]);

  useEffect(() => {
    if (!td) return;
    img.current = scoutCanvas(td, live ? tableT : null, img.current ?? undefined);
    const c = cv.current;
    if (!c || !geo) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    c.width = Math.round(geo.w * dpr);
    c.height = Math.round(geo.h * dpr);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img.current, -geo.off * dpr, 0, geo.wid * geo.s * dpr, geo.len * geo.s * dpr);
  }, [td, geo, live, live ? tableT : 0, topo.version, topo.status]);

  const a = Math.min(params.scanStart, params.scanEnd), b = Math.max(params.scanStart, params.scanEnd);
  const zMin = topo.z0 + 4, zMax = topo.z1 - 4;
  const move = (which: 0 | 1, z: number) => {
    const v = Math.round(z);
    if (which === 0) setParams({ scanStart: Math.max(zMin, Math.min(b - 30, v)), scanEnd: b });
    else setParams({ scanStart: a, scanEnd: Math.min(zMax, Math.max(a + 30, v)) });
  };
  const chk = checkRange(R, a, b);
  const y = (z: number) => (geo ? (z - geo.z0) * geo.s : 0);
  const line = (which: 0 | 1) => {
    const z = which ? b : a;
    return (
      <div
        className={'ez-line' + (which ? ' end' : '')}
        style={{ top: y(z) }}
        role="slider"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={which ? 'Çekimin alt sınırı' : 'Çekimin üst sınırı'}
        aria-valuemin={zMin}
        aria-valuemax={zMax}
        aria-valuenow={Math.round(z)}
        aria-valuetext={`Başın tepesinden ${num(z / 10, 1)} santimetre aşağıda`}
        onPointerDown={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId) || !geo || !cv.current) return;
          const r = cv.current.getBoundingClientRect();
          move(which, geo.z0 + (e.clientY - r.top) / geo.s);
        }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowUp' ? -4 : e.key === 'ArrowDown' ? 4 : 0;
          if (!d) return;
          e.preventDefault();
          move(which, z + d);
        }}
      >
        <i />
      </div>
    );
  };

  return (
    <div className="ez-scout" ref={wrap}>
      {geo && (
        <div className="img" style={{ left: geo.x, top: geo.y, width: geo.w, height: geo.h }}>
          <canvas ref={cv} style={{ width: geo.w, height: geo.h }} />
          {live && <div className="beamline" style={{ top: Math.max(0, Math.min(geo.h, y(tableT))) }} />}
          {topo.status === 'done' && (
            <>
              <div className="shade" style={{ top: 0, height: y(a) }} />
              <div className="shade" style={{ top: y(b), bottom: 0 }} />
              <div className={'span' + (chk.ok ? ' ok' : '')} style={{ top: y(a), height: y(b) - y(a) }}>
                <span>{num((b - a) / 10)} cm</span>
              </div>
              {line(0)}
              {line(1)}
            </>
          )}
        </div>
      )}
    </div>
  );
}
