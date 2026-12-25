/**
 * Kontur ve yol tabanlı yüzeyler: organ, birkaç kesitteki kapalı konturundan (aynı sayıda
 * nokta) ya da bir merkez yolundan tanımlanır; z kesitinde kaba ızgaraya işaretli uzaklık
 * olarak yazılır. Alanlar `fieldShape` ile boyanır, birbirinden çıkarılıp birleştirilebilir.
 */
import type { TubePt } from './primitives';
import { fieldGrid, pchip, type FieldGrid } from './sdf';

/** Kapalı eğriyi (Catmull-Rom) sıklaştırır: [x0, y0, x1, y1, …] */
export function closedCurve(p: number[], sub = 3): Float64Array {
  const n = p.length / 2, out = new Float64Array(n * sub * 2);
  for (let i = 0, k = 0; i < n; i++) {
    const a = ((i - 1 + n) % n) * 2, b = i * 2, c = ((i + 1) % n) * 2, d = ((i + 2) % n) * 2;
    for (let j = 0; j < sub; j++, k += 2) {
      const t = j / sub, t2 = t * t, t3 = t2 * t;
      const w0 = -0.5 * t3 + t2 - 0.5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1, w2 = -1.5 * t3 + 2 * t2 + 0.5 * t, w3 = 0.5 * t3 - 0.5 * t2;
      out[k] = p[a] * w0 + p[b] * w1 + p[c] * w2 + p[d] * w3;
      out[k + 1] = p[a + 1] * w0 + p[b + 1] * w1 + p[c + 1] * w2 + p[d + 1] * w3;
    }
  }
  return out;
}

export interface Loft {
  z0: number;
  z1: number;
  /** z kesitindeki kontur; `off` uçlarda yüzeyi içeri çeker (yuvarlak kapanış) */
  at(z: number): { p: Float64Array; off: number } | null;
}

/**
 * keys: [z, x0, y0, x1, y1, …] satırları. cap: ilk/son anahtarın ötesinde yuvarlak kapanış
 * yüksekliği; capR: o uçtaki yarı kalınlık.
 */
export function loft(keys: number[][], cap: [number, number] = [8, 8], capR: [number, number] = [14, 14], sub = 3): Loft {
  const f = pchip(keys), m = keys[0].length - 1, zA = keys[0][0], zB = keys[keys.length - 1][0];
  const tmp = new Array<number>(m);
  return {
    z0: zA - cap[0],
    z1: zB + cap[1],
    at(z) {
      if (z <= zA - cap[0] || z >= zB + cap[1]) return null;
      for (let i = 0; i < m; i++) tmp[i] = f(z, i + 1);
      let off = 0;
      const t = z < zA ? (zA - z) / cap[0] : z > zB ? (z - zB) / cap[1] : 0;
      if (t > 0) off = (z < zA ? capR[0] : capR[1]) * (1 - Math.sqrt(Math.max(0, 1 - t * t)));
      return { p: closedCurve(tmp, sub), off };
    },
  };
}

/** Çokgene işaretli uzaklık (içeride negatif), ±reach ile sınırlı. */
export function polyField(g: FieldGrid, P: ArrayLike<number>, off = 0, reach = 14): Float32Array {
  const { nx, ny, h, x0, y0 } = g, n = P.length / 2, d = new Float32Array(nx * ny).fill(reach * reach);
  const cross: number[][] = Array.from({ length: ny }, () => []);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = P[2 * i], ay = P[2 * i + 1], bx = P[2 * j], by = P[2 * j + 1];
    const ux = bx - ax, uy = by - ay, L = ux * ux + uy * uy + 1e-9;
    const a0 = Math.max(0, Math.ceil((Math.min(ax, bx) - reach - x0) / h)), a1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx) + reach - x0) / h));
    const b0 = Math.max(0, Math.ceil((Math.min(ay, by) - reach - y0) / h)), b1 = Math.min(ny - 1, Math.floor((Math.max(ay, by) + reach - y0) / h));
    for (let b = b0; b <= b1; b++) {
      const py = y0 + b * h - ay;
      for (let a = a0, k = b * nx + a0; a <= a1; a++, k++) {
        const px = x0 + a * h - ax;
        let t = (px * ux + py * uy) / L;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - ux * t, ey = py - uy * t, q = ex * ex + ey * ey;
        if (q < d[k]) d[k] = q;
      }
    }
    if (ay !== by) {
      const lo = Math.min(ay, by), hi = Math.max(ay, by);
      for (let b = Math.max(0, Math.ceil((lo - y0) / h)); b < ny; b++) {
        const y = y0 + b * h;
        // `ceil` yuvarlaması kenarın dışındaki satırı getirebilir: tek/çift sayımı bozulmasın
        if (y < lo) continue;
        if (y >= hi) break;
        cross[b].push(ax + ((y - ay) / uy) * ux);
      }
    }
  }
  for (let b = 0, k = 0; b < ny; b++) {
    const c = cross[b].sort((p, q) => p - q);
    let q = 0;
    for (let a = 0; a < nx; a++, k++) {
      const x = x0 + a * h;
      while (q < c.length && c[q] <= x) q++;
      const s = Math.sqrt(d[k]);
      d[k] = (q & 1 ? -s : s) + off;
    }
  }
  return d;
}

/** Yol boyunca uzunluk parametresiyle hazırlanmış tüp */
export interface Chain {
  /** x, y, z, r, s (yol uzunluğu) – ardışık */
  q: Float32Array;
  n: number;
  z0: number;
  z1: number;
  /** z kovaları (4 mm) → parça sırası */
  bin: number[][];
}
const BIN = 4;
export function chain(pts: TubePt[]): Chain {
  const n = pts.length, q = new Float32Array(n * 5);
  let s = 0, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
    q.set([p[0], p[1], p[2], p[3], s], i * 5);
    z0 = Math.min(z0, p[2] - p[3]);
    z1 = Math.max(z1, p[2] + p[3]);
  }
  const bin: number[][] = Array.from({ length: Math.ceil((z1 - z0) / BIN) + 1 }, () => []);
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1], r = Math.max(a[3], b[3]) + 3;
    const k0 = Math.max(0, Math.floor((Math.min(a[2], b[2]) - r - z0) / BIN)), k1 = Math.min(bin.length - 1, Math.floor((Math.max(a[2], b[2]) + r - z0) / BIN));
    for (let k = k0; k <= k1; k++) bin[k].push(i);
  }
  return { q, n, z0, z1, bin };
}

export interface ChainField {
  g: FieldGrid;
  /** en yakın parçaya uzaklık */
  d: Float32Array;
  /** o noktadaki yol uzunluğu (mm) */
  s: Float32Array;
  /** yol üzerinde uzak (≥ sep mm) başka bir ansa uzaklık */
  d2: Float32Array;
}
/** Zincirin z kesitindeki alanı; yalnızca kesite değen parçaların çevresi hesaplanır. */
export function chainField(c: Chain, z: number, h = 2, sep = 30, reach = 5): ChainField | null {
  if (z < c.z0 || z > c.z1) return null;
  const list = c.bin[Math.max(0, Math.min(c.bin.length - 1, Math.floor((z - c.z0) / BIN)))], q = c.q;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const i of list) {
    const o = i * 5, r = Math.max(q[o + 3], q[o + 8]) + reach;
    x0 = Math.min(x0, q[o] - r, q[o + 5] - r);
    x1 = Math.max(x1, q[o] + r, q[o + 5] + r);
    y0 = Math.min(y0, q[o + 1] - r, q[o + 6] - r);
    y1 = Math.max(y1, q[o + 1] + r, q[o + 6] + r);
  }
  if (x1 < x0) return null;
  const g = fieldGrid(Math.floor(x0 / h) * h, x1, Math.floor(y0 / h) * h, y1, h), N = g.nx * g.ny;
  const d = new Float32Array(N).fill(30), d2 = new Float32Array(N).fill(30), sF = new Float32Array(N).fill(-1e6);
  for (const i of list) {
    const o = i * 5, ax = q[o], ay = q[o + 1], az = q[o + 2], ra = q[o + 3], sa = q[o + 4];
    const ux = q[o + 5] - ax, uy = q[o + 6] - ay, uz = q[o + 7] - az, dr = q[o + 8] - ra, ds = q[o + 9] - sa;
    const L = ux * ux + uy * uy + uz * uz + 1e-9, r = Math.max(ra, ra + dr) + reach, pz = z - az;
    const a0 = Math.max(0, Math.ceil((Math.min(ax, ax + ux) - r - g.x0) / h)), a1 = Math.min(g.nx - 1, Math.floor((Math.max(ax, ax + ux) + r - g.x0) / h));
    const b0 = Math.max(0, Math.ceil((Math.min(ay, ay + uy) - r - g.y0) / h)), b1 = Math.min(g.ny - 1, Math.floor((Math.max(ay, ay + uy) + r - g.y0) / h));
    for (let b = b0; b <= b1; b++) {
      const py = g.y0 + b * h - ay;
      for (let a = a0, k = b * g.nx + a0; a <= a1; a++, k++) {
        const px = g.x0 + a * h - ax;
        let t = (px * ux + py * uy + pz * uz) / L;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - ux * t, ey = py - uy * t, ez = pz - uz * t;
        const v = Math.sqrt(ex * ex + ey * ey + ez * ez) - ra - dr * t, s = sa + ds * t;
        const far = Math.abs(s - sF[k]) > sep;
        if (v < d[k]) {
          if (far) d2[k] = d[k];
          d[k] = v;
          sF[k] = s;
        } else if (far && v < d2[k]) d2[k] = v;
      }
    }
  }
  return { g, d, s: sF, d2 };
}
