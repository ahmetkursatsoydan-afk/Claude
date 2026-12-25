/**
 * Etiket haritası: bir aksiyel düzlemde her pikselde en üstte görünen yapının adı.
 * Görüntüdeki yapıya dokununca "bu ne?" sorusunu yanıtlamak ve yapıyı çerçevelemek için kullanılır.
 * Rasterleştiriciyle aynı şekil/kırpma/maske kuralları uygulanır; doku ve kısmi hacim atlanır.
 */
import { organicShift, paintCoverage, type Grid, type PhantomModel } from './raster';
import type { Paint } from './types';

export interface LabelRequest {
  z: number;
  /** ızgara: n×n, piksel dx (mm), (0,0) merkezinin hasta koordinatı */
  n: number;
  dx: number;
  x0: number;
  y0: number;
}

export interface LabelMap extends LabelRequest {
  /** 0 = boş, k → names[k − 1] */
  ids: Uint16Array;
  names: string[];
}

/** Organik biçim bozulmasının en büyük genliği için kenar payı (mm) */
const PAD_MM = 12;

export function labelSlice(model: PhantomModel, r: LabelRequest): LabelMap {
  const pad = model.organic ? Math.ceil(PAD_MM / r.dx) : 0;
  const n = r.n + 2 * pad;
  const g: Grid = { n, dx: r.dx, x0: r.x0 - pad * r.dx, y0: r.y0 - pad * r.dx };
  const ids = new Uint16Array(n * n);
  const w = new Float32Array(n * n);
  const names: string[] = [];
  const index = new Map<string, number>();
  const idOf = (name: string) => {
    let k = index.get(name);
    if (!k) {
      names.push(name);
      k = names.length;
      index.set(name, k);
    }
    return k;
  };
  const inv = 1 / g.dx;
  const paints: Paint[] = [];
  for (const s of model.structures) {
    if (r.z < s.zMin || r.z > s.zMax) continue;
    paints.length = 0;
    s.emit(r.z, paints);
    for (const P of paints) {
      const pp = P.p;
      if ((pp.opacity ?? 1) < 0.4) continue;
      const cv = paintCoverage(P, g);
      if (!cv) continue;
      const { cov, i0, i1, j0, j1 } = cv;
      const id = idOf(pp.label ?? s.name);
      const maxW = pp.maskMaxW ?? Infinity, minW = pp.maskMinW ?? -Infinity;
      const wi = P.within, clip = P.clip, pick = P.pick, pickName = P.pickName;
      let k = 0;
      for (let j = j0; j <= j1; j++) {
        const y = g.y0 + j * g.dx;
        for (let i = i0; i <= i1; i++, k++) {
          if (cov[k] < 0.5) continue;
          const q = j * n + i;
          if (w[q] > maxW || w[q] < minW) continue;
          const x = g.x0 + i * g.dx;
          if (clip) {
            let out = false;
            for (const hp of clip) if (hp.nx * x + hp.ny * y - hp.d > 0) { out = true; break; }
            if (out) continue;
          }
          if (wi) {
            const px = x - wi.cx, py = y - wi.cy;
            const u = Math.abs((px * wi.c + py * wi.s) / wi.rx), v = Math.abs((-px * wi.s + py * wi.c) / wi.ry);
            if ((wi.n === 2 ? u * u + v * v : Math.pow(u, wi.n) + Math.pow(v, wi.n)) > 1) continue;
          }
          if (pick) {
            const c = pick(x, y);
            if (!c) continue;
            w[q] = c[0];
            ids[q] = pickName ? idOf(pickName(x, y) ?? pp.label ?? s.name) : id;
          } else {
            w[q] = pp.ch[0];
            ids[q] = pickName ? idOf(pickName(x, y) ?? pp.label ?? s.name) : id;
          }
        }
      }
      void inv;
    }
  }
  if (!pad) return { ...r, ids, names };
  // organik bozulmayı uygula (en yakın komşu)
  const out = new Uint16Array(r.n * r.n);
  const B = 8, m = Math.ceil(r.n / B) + 2;
  const sx = new Float32Array(m * m), sy = new Float32Array(m * m);
  for (let b = 0; b < m; b++)
    for (let a = 0; a < m; a++) {
      const [dx, dy] = organicShift(r.x0 + a * B * r.dx, r.y0 + b * B * r.dx, r.z);
      sx[b * m + a] = dx * inv;
      sy[b * m + a] = dy * inv;
    }
  for (let j = 0; j < r.n; j++) {
    const v = j / B, b = v | 0, fv = v - b;
    for (let i = 0; i < r.n; i++) {
      const u = i / B, a = u | 0, fu = u - a, q = b * m + a;
      const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
      const x = Math.round(i + pad + sx[q] * w00 + sx[q + 1] * w10 + sx[q + m] * w01 + sx[q + m + 1] * w11);
      const y = Math.round(j + pad + sy[q] * w00 + sy[q + 1] * w10 + sy[q + m] * w01 + sy[q + m + 1] * w11);
      out[j * r.n + i] = ids[Math.max(0, Math.min(n - 1, y)) * n + Math.max(0, Math.min(n - 1, x))];
    }
  }
  return { ...r, ids: out, names };
}
