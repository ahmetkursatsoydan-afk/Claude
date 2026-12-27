/**
 * Kolay görüntüleyici: kesitler arasında gezin, dokun ve adını öğren, iki çekimi sürgüyle karşılaştır.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { seriesStore, topoStore, type SeriesData } from '../../app/data';
import { useApp } from '../../state/store';
import { formalName, friendly, num, regionById, type Region } from '../content';
import { identify, labelsFor, locate, type Hit } from '../identify';
import { nearestIndex } from '../flow';
import { learn, useEasy } from '../store';
import { Icon } from './bits';
import { useSize } from './ScoutPlanner';
import { scoutCanvas } from './scoutImage';
import { paintSlice } from '../../viewer/upscale';

/** Panelden görüntüleyiciye komutlar (ipucu / göster) */
export const viewerBus: { show: ((taskId: string) => void) | null; clear: (() => void) | null } = { show: null, clear: null };

const nearestReady = (sd: SeriesData, k: number): number => {
  for (let d = 0; d < sd.slices.length; d++) {
    if (sd.slices[k - d]) return k - d;
    if (sd.slices[k + d]) return k + d;
  }
  return -1;
};

interface Pin extends Hit {
  k: number;
  good?: string;
  wrong?: boolean;
}

export function EasyViewer() {
  const e = useEasy();
  const R = regionById(e.region)!;
  const A = e.seriesId ? seriesStore.get(e.seriesId) ?? null : null;
  const B = e.what ? seriesStore.get(e.what.seriesId) ?? null : null;
  const metaA = useApp((s) => s.series.find((x) => x.id === e.seriesId));
  const metaB = useApp((s) => s.series.find((x) => x.id === e.what?.seriesId));
  const [wrap, size] = useSize<HTMLDivElement>();
  const cv = useRef<HTMLCanvasElement>(null);
  const bufA = useRef<HTMLCanvasElement>(document.createElement('canvas'));
  const bufB = useRef<HTMLCanvasElement>(document.createElement('canvas'));
  const [pin, setPin] = useState<Pin | null>(null);
  const [hover, setHover] = useState('');
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const [wipe, setWipe] = useState(0.5);
  const D = Math.floor(Math.min(size.w, size.h));
  const n = A?.zs.length ?? 0;
  const k = Math.max(0, Math.min(n - 1, e.k));
  const win = R.windows.find((w) => w.id === e.win) ?? R.windows[0];
  const kA = A ? nearestReady(A, k) : -1;
  const kB = B ? nearestReady(B, k) : -1;
  const task = e.tab === 'bul' ? R.tasks[e.task] : undefined;
  const rest = R.whatIfs.find((w) => w.id === e.what?.id)?.split ?? 0.5;

  const go = useCallback((kk: number) => {
    const s = useEasy.getState();
    const c = Math.max(0, Math.min(n - 1, kk));
    if (c !== s.k) {
      s.set({ k: c });
      setPin(null);
    }
  }, [n]);

  // çizim
  useEffect(() => {
    const c = cv.current;
    if (!c || !D || !A) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const P = Math.round(D * dpr);
    if (c.width !== P) c.width = c.height = P;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, P, P);
    g.imageSmoothingQuality = 'high';
    const w = P * zoom.s, x0 = P / 2 - (0.5 + zoom.x) * w, y0 = P / 2 - (0.5 + zoom.y) * w;
    const draw = (sd: SeriesData, kk: number, buf: HTMLCanvasElement) => {
      if (kk < 0) return;
      paintSlice(sd.slices[kk]!, sd.m, win.ww, win.wl, buf);
      // farklı görüntü alanı seçilmişse aynı ölçekte göster
      const f = sd.params.dfov / A.params.dfov;
      g.drawImage(buf, x0 + (w * (1 - f)) / 2, y0 + (w * (1 - f)) / 2, w * f, w * f);
    };
    draw(A, kA, bufA.current);
    if (B) {
      const X = wipe * P;
      g.save();
      g.beginPath();
      g.rect(X, 0, P - X, P);
      g.clip();
      g.fillStyle = '#000';
      g.fillRect(X, 0, P - X, P);
      draw(B, kB, bufB.current);
      g.restore();
    }
    if (pin && pin.k === k && pin.outline.length) {
      const o = pin.outline;
      g.lineCap = 'round';
      for (const [lw, col] of [[4.5, 'rgba(0,0,0,.65)'], [2.2, pin.wrong ? '#ffffff' : '#ffc933']] as const) {
        g.lineWidth = lw * dpr;
        g.strokeStyle = col;
        g.beginPath();
        for (let i = 0; i < o.length; i += 4) {
          g.moveTo(x0 + o[i] * w, y0 + o[i + 1] * w);
          g.lineTo(x0 + o[i + 2] * w, y0 + o[i + 3] * w);
        }
        g.stroke();
      }
    }
  }, [D, A, B, kA, kB, k, win, zoom, wipe, pin, metaA?.version, metaB?.version]);

  // yeni karşılaştırma hazır olunca sürgü bir kez kendiliğinden gezer: fark hemen görülür
  const swept = useRef<string | null>(null);
  const stopSweep = useRef<() => void>(() => undefined);
  const readyB = !!B?.slices[k];
  useEffect(() => {
    const id = e.what?.seriesId;
    if (!B || !readyB || !id || swept.current === id) return;
    swept.current = id;
    setWipe(rest);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const path = [[500, rest], [1500, 0.07], [3100, 0.93], [4000, rest]];
    const t0 = performance.now();
    let raf = 0, on = true;
    const end = () => {
      on = false;
      cancelAnimationFrame(raf);
    };
    const tick = () => {
      const t = performance.now() - t0;
      let i = 0;
      while (i < path.length - 1 && t > path[i + 1][0]) i++;
      if (i >= path.length - 1) {
        on = false;
        return setWipe(rest);
      }
      const [ta, a] = path[i], [tb, b] = path[i + 1];
      const f = Math.max(0, Math.min(1, (t - ta) / (tb - ta)));
      setWipe(a + (b - a) * f * f * (3 - 2 * f));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    stopSweep.current = end;
    return () => {
      if (on) setWipe(rest);
      end();
    };
  }, [B, readyB, e.what?.seriesId, rest]);

  // komşu etiketleri önceden hazırla (dokununca beklenmesin)
  useEffect(() => {
    if (!A) return;
    const t = setTimeout(() => void labelsFor(A, k).catch(() => undefined), 220);
    return () => clearTimeout(t);
  }, [A, k]);

  useEffect(() => {
    setPin(null);
  }, [e.tab, e.task, e.what?.id]);

  const succeed = (h: Hit, kk: number, id: string, learned: string) => {
    const s = useEasy.getState();
    if (!s.found.includes(id)) s.set({ found: [...s.found, id] });
    learn(learned);
    setPin({ ...h, k: kk, good: learned });
  };

  useEffect(() => {
    if (!A) return;
    viewerBus.clear = () => setPin(null);
    viewerBus.show = async (taskId) => {
      const t = R.tasks.find((x) => x.id === taskId);
      if (!t) return;
      const kk = nearestIndex(A.zs, t.z);
      useEasy.getState().set({ k: kk });
      // görev penceresi: ilk pencere her bölgede bu yapıları gösterir
      const h = await locate(A, kk, t.match);
      if (h) succeed(h, kk, t.id, t.learned);
    };
    return () => {
      viewerBus.show = null;
      viewerBus.clear = null;
    };
  }, [A, R]);

  /** ekran noktası → görüntü (0–1) */
  const toImg = (cx: number, cy: number) => {
    const r = cv.current!.getBoundingClientRect();
    return { u: ((cx - r.left) / r.width - 0.5) / zoom.s + 0.5 + zoom.x, v: ((cy - r.top) / r.height - 0.5) / zoom.s + 0.5 + zoom.y };
  };

  const tap = async (cx: number, cy: number) => {
    if (!A) return;
    const { u, v } = toImg(cx, cy);
    if (u < 0 || v < 0 || u > 1 || v > 1) return;
    const r = cv.current!.getBoundingClientRect();
    const src = B && (cx - r.left) / r.width > wipe ? B : A;
    // parmak payı: ~11 piksel, en az 3 mm
    const tol = Math.max(3, (11 / (r.width * zoom.s)) * A.params.dfov);
    const h = await identify(src, k, u, v, task?.match, tol);
    if (task && h.raw && task.match.test(h.raw)) succeed(h, k, task.id, task.learned);
    else setPin({ ...h, k, wrong: !!task && !e.found.includes(task.id) });
  };

  // işaretçi hareketleri
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; t: number; k: number; moved: boolean; zx: number; zy: number; pinch: number; zs: number } | null>(null);
  const clampZoom = (z: { s: number; x: number; y: number }) => {
    const s = Math.max(1, Math.min(6, z.s));
    const lim = 0.5 - 0.5 / s;
    return { s, x: Math.max(-lim, Math.min(lim, z.x)), y: Math.max(-lim, Math.min(lim, z.y)) };
  };
  const onDown = (ev: React.PointerEvent) => {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    ptrs.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const p = [...ptrs.current.values()];
    drag.current = { x: ev.clientX, y: ev.clientY, t: performance.now(), k, moved: p.length > 1, zx: zoom.x, zy: zoom.y, zs: zoom.s, pinch: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  };
  const onMove = (ev: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !ptrs.current.has(ev.pointerId)) {
      if (ev.pointerType === 'mouse' && A) {
        const { u, v } = toImg(ev.clientX, ev.clientY);
        void labelsFor(A, k)
          .then((L) => {
            const i = Math.floor(u * L.n), j = Math.floor(v * L.n);
            const id = i >= 0 && j >= 0 && i < L.n && j < L.n ? L.ids[j * L.n + i] : 0;
            setHover(id ? L.names[id - 1] : '');
          })
          .catch(() => undefined);
      }
      return;
    }
    ptrs.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const p = [...ptrs.current.values()];
    if (p.length > 1 && d.pinch) {
      d.moved = true;
      setZoom(clampZoom({ s: (d.zs * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / d.pinch, x: zoom.x, y: zoom.y }));
      return;
    }
    const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 7) return;
    d.moved = true;
    if (zoom.s > 1.02) setZoom(clampZoom({ s: zoom.s, x: d.zx - dx / D / zoom.s, y: d.zy - dy / D / zoom.s }));
    else go(d.k + Math.round(dy / Math.max(7, (D * 0.8) / Math.max(12, n))));
  };
  const onUp = (ev: React.PointerEvent) => {
    const d = drag.current;
    ptrs.current.delete(ev.pointerId);
    if (d && !d.moved && performance.now() - d.t < 700) void tap(ev.clientX, ev.clientY);
    if (!ptrs.current.size) drag.current = null;
  };
  // tekerlek: kesit değiştir, Ctrl ile yakınlaştır (pasif olmayan dinleyici gerekir)
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const h = (ev: WheelEvent) => {
      ev.preventDefault();
      if (ev.ctrlKey) setZoom((z) => clampZoom({ ...z, s: z.s * Math.exp(-ev.deltaY * 0.01) }));
      else go(useEasy.getState().k + Math.sign(ev.deltaY));
    };
    c.addEventListener('wheel', h, { passive: false });
    return () => c.removeEventListener('wheel', h);
  }, [go]);

  if (!A) return null;
  const toScreen = (u: number, v: number): [number, number] => [(0.5 + (u - 0.5 - zoom.x) * zoom.s) * D, (0.5 + (v - 0.5 - zoom.y) * zoom.s) * D];
  const pending = !A.slices[k] || (B && !B.slices[k]);
  return (
    <div className="ez-viewer">
      <div className="pic" ref={wrap}>
        <div className={'sq' + (B ? ' two' : '')} style={{ width: D, height: D }}>
          <canvas
            ref={cv}
            tabIndex={0}
            role="img"
            aria-label={`${R.title} kesiti ${k + 1} / ${n}. Yukarı ve aşağı oklarla kesit değişir.`}
            style={{ width: D, height: D }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={() => setHover('')}
            onKeyDown={(ev) => {
              const d = ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : 0;
              if (d) {
                ev.preventDefault();
                go(k + d);
              }
            }}
          />
          <span className="ori l">Hastanın sağı</span>
          <span className="ori r">Hastanın solu</span>
          <span className="ori t">Ön</span>
          {B && (
            <>
              <div className="half" style={{ left: 0, width: `${wipe * 100}%` }}>
                <span className="cmp a">Senin çekimin</span>
              </div>
              <div className="half" style={{ right: 0, width: `${(1 - wipe) * 100}%` }}>
                <span className="cmp b">{R.whatIfs.find((x) => x.id === e.what?.id)?.label}</span>
              </div>
              <Wipe
                v={wipe}
                set={(v) => {
                  stopSweep.current();
                  setWipe(v);
                }}
              />
            </>
          )}
          {hover && !pin && <span className="hov" style={{ top: zoom.s > 1.02 ? 64 : undefined }}>{friendly(hover, 0).name}</span>}
          {pending && <span className="wait">{kA < 0 ? 'İlk kesitler hesaplanıyor…' : 'Bu kesit hesaplanıyor…'}</span>}
          {pin && pin.k === k && (
            <PinCard D={D} pin={pin} toScreen={toScreen}>
              <b>
                {pin.good && <Icon n="check" size={18} />}
                {pin.name}
              </b>
              {formalName(pin.raw, pin.name) && <small>Tıptaki adı: {formalName(pin.raw, pin.name)}</small>}
              <span>{pin.good ?? pin.info}</span>
              {pin.wrong && task && <em>Aradığımız bu değil, bir daha dene.</em>}
            </PinCard>
          )}
          {zoom.s > 1.02 && (
            <button className="fit" onClick={() => setZoom({ s: 1, x: 0, y: 0 })}>
              Sığdır
            </button>
          )}
        </div>
        <LevelMap A={A} k={k} go={go} />
      </div>
      <div className="nav">
        <button className="step" aria-label="Bir kesit yukarı" onClick={() => go(k - 1)}>
          <Icon n="up" />
        </button>
        <label className="slide">
          <span>Baş tarafı</span>
          <input type="range" min={0} max={Math.max(1, n - 1)} value={k} aria-label="Kesit seç" onChange={(ev) => go(Number(ev.target.value))} />
          <span>Ayak tarafı</span>
        </label>
        <button className="step" aria-label="Bir kesit aşağı" onClick={() => go(k + 1)}>
          <Icon n="down" />
        </button>
      </div>
      <Windows R={R} hu={pin?.k === k ? pin : null} />
    </div>
  );
}

/** Ad etiketi. Yapının çevre çizgisini en az örten yere konur, görüntünün dışına taşmaz. */
function PinCard({ D, pin, toScreen, children }: { D: number; pin: Pin; toScreen: (u: number, v: number) => [number, number]; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<[number, number] | null>(null);
  const [px, py] = toScreen(pin.u, pin.v);
  useLayoutEffect(() => {
    const w = ref.current!.offsetWidth, h = ref.current!.offsetHeight;
    const o = pin.outline;
    let x0 = px, x1 = px, y0 = py, y1 = py;
    for (let i = 0; i < o.length; i += 2) {
      const [x, y] = toScreen(o[i], o[i + 1]);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const g = 14, m = 6;
    const lim = (v: number, hi: number) => Math.max(m, Math.min(Math.max(m, hi - m), v));
    let best = Infinity, sel: [number, number] = [m, m];
    for (const [cx, cy] of [
      [x1 + g, py - h / 2],
      [x0 - g - w, py - h / 2],
      [px - w / 2, y1 + g],
      [px - w / 2, y0 - g - h],
      [px + g, py + g],
      [px - g - w, py + g],
      [px + g, py - g - h],
      [px - g - w, py - g - h],
    ]) {
      const x = lim(cx, D - w), y = lim(cy, D - h);
      const over = Math.max(0, Math.min(x + w, x1) - Math.max(x, x0)) * Math.max(0, Math.min(y + h, y1) - Math.max(y, y0));
      const onPoint = px > x - 4 && px < x + w + 4 && py > y - 4 && py < y + h + 4;
      const cost = over + (onPoint ? 1e6 : 0) + 25 * Math.hypot(x + w / 2 - px, y + h / 2 - py);
      if (cost < best) {
        best = cost;
        sel = [x, y];
      }
    }
    setAt(sel);
  }, [D, pin, px, py]);
  return (
    <div ref={ref} className={'pin' + (pin.good ? ' good' : '')} style={{ left: at?.[0] ?? 0, top: at?.[1] ?? 0, visibility: at ? 'visible' : 'hidden' }} role="status">
      {children}
    </div>
  );
}

function Windows({ R, hu }: { R: Region; hu: Pin | null }) {
  const win = useEasy((s) => s.win);
  const set = useEasy((s) => s.set);
  const w = R.windows.find((x) => x.id === win) ?? R.windows[0];
  return (
    <div className="wins">
      <div className="chips" role="group" aria-label="Neyi öne çıkaralım?">
        {R.windows.map((x) => (
          <button key={x.id} aria-pressed={x.id === w.id} className={x.id === w.id ? 'on' : ''} onClick={() => set({ win: x.id })}>
            {x.label}
          </button>
        ))}
      </div>
      <p>{hu ? `${hu.name}: yoğunluğu ${num(hu.hu)} HU, yani ${hu.words}. Su 0, hava −1000.` : w.say}</p>
    </div>
  );
}

function Wipe({ v, set }: { v: number; set: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className="wipe"
      style={{ left: `${v * 100}%` }}
      role="slider"
      tabIndex={0}
      aria-label="Karşılaştırma sürgüsü"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        set(v);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const r = ref.current!.parentElement!.getBoundingClientRect();
        set(Math.max(0.03, Math.min(0.97, (e.clientX - r.left) / r.width)));
      }}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowLeft' ? -0.04 : e.key === 'ArrowRight' ? 0.04 : 0;
        if (d) {
          e.preventDefault();
          set(Math.max(0.03, Math.min(0.97, v + d)));
        }
      }}
    >
      <i>
        <Icon n="left" size={16} />
        <Icon n="right" size={16} />
      </i>
    </div>
  );
}

/** Kısa çekimlerde (baş, kalça) harita ince bir şerit olmasın diye yan boşluk kırpılır. */
const R_W = (len: number): number => Math.max(230, Math.min(400, len * 0.95));

/** "Neredeyiz?" – ön görüntü üzerinde şu anki kesitin yeri; sürüklenebilir. */
function LevelMap({ A, k, go }: { A: SeriesData; k: number; go: (k: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const td = topoStore.current;
  const z0 = td ? Math.max(td.z0, A.zs[0] - 34) : 0, z1 = td ? Math.min(td.z0 + td.rows * td.dz, A.zs[A.zs.length - 1] + 34) : 1;
  const W = R_W(z1 - z0);
  useEffect(() => {
    if (!td || !cv.current) return;
    const img = scoutCanvas(td, null);
    const c = cv.current;
    c.width = 2 * 170;
    c.height = Math.round((c.width * (z1 - z0)) / W);
    const s = c.width / W;
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, -((td.cols * td.dx - W) / 2) * s, -(z0 - td.z0) * s, td.cols * td.dx * s, td.rows * td.dz * s);
  }, [td, A, z0, z1, W]);
  if (!td) return null;
  const pick = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    go(nearestIndex(A.zs, z0 + ((e.clientY - r.top) / r.height) * (z1 - z0)));
  };
  return (
    <div className="map">
      <span>Neredeyiz?</span>
      <div
        className="in"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && pick(e)}
      >
        <canvas ref={cv} />
        <i style={{ top: `${((A.zs[k] - z0) / (z1 - z0)) * 100}%` }} />
      </div>
      <span className="n">
        Kesit {k + 1} / {A.zs.length}
      </span>
    </div>
  );
}
