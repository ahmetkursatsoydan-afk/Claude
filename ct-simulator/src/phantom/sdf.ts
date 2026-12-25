/**
 * İşaretli uzaklık alanı (SDF) yardımcıları: 3B hasta modeli ve BT fantomunun serbest biçimli
 * yapıları (kafa tabanı, kaslar, leğen kemiği…) aynı ilkelleri kullanır. İçeride negatif, mm.
 */
import type { FieldShape } from './types';

/** Yumuşak birleşim / kesişim */
export const smin = (a: number, b: number, k: number): number => {
  const h = k - Math.abs(a - b);
  return (a < b ? a : b) - (h > 0 ? (h * h) / (4 * k) : 0);
};
export const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);
/** Math.hypot sıcak döngüde çok yavaş */
export const hyp = (a: number, b: number, c = 0): number => Math.sqrt(a * a + b * b + c * c);
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Yumuşak tümsek: c'de 1, s genişliğinde Gauss */
export const bump = (v: number, c: number, s: number) => {
  const t = (v - c) / s;
  return Math.exp(-t * t);
};

/** Elipsoit (birinci derece uzaklık) */
export function elli(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): number {
  const dx = (x - cx) / rx, dy = (y - cy) / ry, dz = (z - cz) / rz;
  const k0 = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const ex = dx / rx, ey = dy / ry, ez = dz / rz;
  const k1 = Math.sqrt(ex * ex + ey * ey + ez * ez);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
/** İki ucu farklı yarıçaplı kapsül */
export function cone(x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number): number {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  let t = ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = x - ax - ux * t, dy = y - ay - uy * t, dz = z - az - uz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
}

/**
 * Tekdüze kübik (PCHIP) ara değer: `tab` satırları [z, v1, v2, …]. Anahtarlar arasında taşma
 * yapmaz, eğim süreklidir; uçların dışında uç değer sabit kalır.
 */
export function pchip(tab: number[][]): (z: number, col?: number) => number {
  const n = tab.length, m = tab[0].length - 1;
  const zs = tab.map((r) => r[0]);
  const sl: number[][] = [];
  for (let c = 1; c <= m; c++) {
    const d: number[] = [];
    for (let i = 0; i < n - 1; i++) d.push((tab[i + 1][c] - tab[i][c]) / (zs[i + 1] - zs[i]));
    const s = [d[0]];
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) s.push(0);
      else {
        const h0 = zs[i] - zs[i - 1], h1 = zs[i + 1] - zs[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
        s.push((w1 + w2) / (w1 / d[i - 1] + w2 / d[i]));
      }
    }
    s.push(d[n - 2]);
    sl.push(s);
  }
  return (z, col = 1) => {
    if (z <= zs[0]) return tab[0][col];
    if (z >= zs[n - 1]) return tab[n - 1][col];
    let i = 0;
    while (z > zs[i + 1]) i++;
    const h = zs[i + 1] - zs[i], t = (z - zs[i]) / h, s = sl[col - 1];
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * tab[i][col] + (t3 - 2 * t2 + t) * h * s[i] + (3 * t2 - 2 * t3) * tab[i + 1][col] + (t3 - t2) * h * s[i + 1];
  };
}

/** Süperelips |dx/rx|ⁿ + |dy/ry|ⁿ = 1 (birinci derece uzaklık) */
export function sup(dx: number, dy: number, rx: number, ry: number, n: number): number {
  const A = Math.abs(dx) / rx + 1e-6, B = Math.abs(dy) / ry + 1e-6;
  const An = Math.pow(A, n), Bn = Math.pow(B, n), S = An + Bn, g = Math.pow(S, 1 / n), k = g / S;
  const gx = (k * An) / (A * rx), gy = (k * Bn) / (B * ry);
  return (g - 1) / Math.sqrt(gx * gx + gy * gy);
}
/** Düzlemde elips (birinci derece uzaklık) */
export function elli2(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (x - cx) / rx, dy = (y - cy) / ry, k0 = Math.sqrt(dx * dx + dy * dy);
  const ex = dx / rx, ey = dy / ry, k1 = Math.sqrt(ex * ex + ey * ey);
  return k1 < 1e-9 ? -Math.min(rx, ry) : (k0 * (k0 - 1)) / k1;
}
/** Düzlemde iki ucu farklı kalınlıkta çizgi */
export function line2(x: number, y: number, ax: number, ay: number, bx: number, by: number, ra: number, rb: number): number {
  const ux = bx - ax, uy = by - ay;
  let t = ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy + 1e-9);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = x - ax - ux * t, dy = y - ay - uy * t;
  return Math.sqrt(dx * dx + dy * dy) - (ra + (rb - ra) * t);
}

/** Tüp yolu [x, y, z, r]: z kesitine yakın parçaların birleşimi */
export function pathNear(pts: readonly (readonly number[])[], z: number, reach: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], r = Math.max(a[3], b[3]) + reach;
    if (z < Math.min(a[2], b[2]) - r || z > Math.max(a[2], b[2]) + r) continue;
    out.push([a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3]]);
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Örneklenmiş kesitler                                                       */
/* ------------------------------------------------------------------------ */

/** Kaba düğüm ızgarası (hasta koordinatı, mm) */
export interface FieldGrid {
  x0: number;
  y0: number;
  h: number;
  nx: number;
  ny: number;
}

export function fieldGrid(x0: number, x1: number, y0: number, y1: number, h: number): FieldGrid {
  return { x0, y0, h, nx: Math.ceil((x1 - x0) / h) + 1, ny: Math.ceil((y1 - y0) / h) + 1 };
}

/** Düğümlerde değerlendirir. */
export function sampleField(g: FieldGrid, f: (x: number, y: number, i: number) => number, out?: Float32Array): Float32Array {
  const d = out ?? new Float32Array(g.nx * g.ny);
  let i = 0;
  for (let b = 0; b < g.ny; b++) {
    const y = g.y0 + b * g.h;
    for (let a = 0; a < g.nx; a++, i++) d[i] = f(g.x0 + a * g.h, y, i);
  }
  return d;
}

/** Çift doğrusal okuma; ızgara dışında kenar değeri. */
export function readField(g: FieldGrid, d: Float32Array, x: number, y: number): number {
  const u = clamp((x - g.x0) / g.h, 0, g.nx - 1.001), v = clamp((y - g.y0) / g.h, 0, g.ny - 1.001);
  const a = u | 0, b = v | 0, fu = u - a, fv = v - b, i = b * g.nx + a;
  const p = d[i] + (d[i + 1] - d[i]) * fu, q = d[i + g.nx] + (d[i + g.nx + 1] - d[i + g.nx]) * fu;
  return p + (q - p) * fv;
}

/**
 * Alanın `d + off < 0` bölgesini boyanabilir şekle çevirir; `off` > 0 yüzeyi içe kaydırır
 * (kortikal tabaka gibi iç içe katmanlar aynı alanı paylaşır). Bölge boşsa null.
 */
export function fieldShape(g: FieldGrid, d: Float32Array, off = 0): FieldShape | null {
  let a0 = g.nx, a1 = -1, b0 = g.ny, b1 = -1;
  const lim = 1.2 * g.h - off;
  for (let b = 0, i = 0; b < g.ny; b++)
    for (let a = 0; a < g.nx; a++, i++)
      if (d[i] < lim) {
        if (a < a0) a0 = a;
        if (a > a1) a1 = a;
        if (b < b0) b0 = b;
        b1 = b;
      }
  if (a1 < a0) return null;
  a0 = Math.max(0, a0 - 1);
  b0 = Math.max(0, b0 - 1);
  a1 = Math.min(g.nx - 1, a1 + 1);
  b1 = Math.min(g.ny - 1, b1 + 1);
  return { k: 3, x0: g.x0, y0: g.y0, h: g.h, nx: g.nx, ny: g.ny, d, off, a0, a1, b0, b1 };
}

/** Kesitte hazırlanan kas tohumu: `at(z)` düzlemde |x| ve y alır, uzaklığa benzer değer verir */
export interface SliceSeed {
  name: string;
  z0: number;
  z1: number;
  at: (z: number) => (ax: number, y: number) => number;
}

/**
 * Kesit elipsleri tablosundan tohum: satır [z, cx, cy, rx, ry, açı°]; açı +x'ten +y'ye (arkaya).
 * Uçlarda elips kapanır, böylece kas ince bir uçla biter.
 */
export function tabSeed(name: string, keys: number[][]): SliceSeed {
  const f = pchip(keys);
  return {
    name, z0: keys[0][0], z1: keys[keys.length - 1][0],
    at: (z) => {
      const cx = f(z, 1), cy = f(z, 2), rx = f(z, 3), ry = f(z, 4), a = (f(z, 5) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), R = Math.max(rx, ry) + 9;
      return (x, y) => {
        const dx = x - cx, dy = y - cy;
        if (dx > R || dx < -R || dy > R || dy < -R) return 20;
        return elli2(dx * c + dy * s, dy * c - dx * s, 0, 0, rx, ry);
      };
    },
  };
}

/** Izgaranın sağ yarısında (|x|) hesaplayıp öbür yarıya yansıtır; orta sütun x = 0 düğümüdür. */
export function mirrored(g: FieldGrid, f: (ax: number, y: number, i: number) => number, out = new Float32Array(g.nx * g.ny)): Float32Array {
  const mid = (g.nx - 1) / 2;
  for (let b = 0; b < g.ny; b++) {
    const y = g.y0 + b * g.h, o = b * g.nx + mid;
    for (let a = 0; a <= mid; a++) out[o + a] = out[o - a] = f(a * g.h, y, o + a);
  }
  return out;
}

/**
 * Simetrik kas paketi: her düğüm en yakın tohuma verilir; komşu kasların arasında `gap` mm'lik
 * yağ düzlemi kalır (altta boyanmış yağ görünür). Kaslar tohumlarından en çok `grow` mm taşar ve
 * `env` zarfının dışına çıkmaz.
 */
export function packMuscles(g: FieldGrid, z: number, env: (ax: number, y: number, i: number) => number, seeds: SliceSeed[], gap = 1.5, grow = 0): { shape: FieldShape | null; nameAt: (x: number, y: number) => string } {
  const list = seeds.filter((q) => z > q.z0 && z < q.z1), fn = list.map((q) => q.at(z));
  const n = g.nx * g.ny, who = new Uint8Array(n), df = new Float32Array(n).fill(12), gp = new Float32Array(n).fill(gap), mid = (g.nx - 1) / 2;
  const d = mirrored(g, (ax, y, i) => {
    const e = env(ax, y, i);
    if (e > 1.5 * g.h) return e;
    let p = 1e9, q = 1e9, k = 0;
    for (let s = 0; s < fn.length; s++) {
      const v = fn[s](ax, y);
      if (v < p) {
        q = p;
        p = v;
        k = s;
      } else if (v < q) q = v;
    }
    const j = i - 2 * ((i % g.nx) - mid);
    who[i] = who[j] = k;
    df[i] = df[j] = Math.min(12, q - p);
    return Math.max(e, p - grow);
  });
  const shape = fieldShape(g, d);
  return {
    shape: shape && { ...shape, who, s: df, g: gp },
    nameAt: (x, y) => {
      const a = clamp(Math.round((x - g.x0) / g.h), 0, g.nx - 1), b = clamp(Math.round((y - g.y0) / g.h), 0, g.ny - 1);
      return list[who[b * g.nx + a]]?.name ?? 'kas';
    },
  };
}
