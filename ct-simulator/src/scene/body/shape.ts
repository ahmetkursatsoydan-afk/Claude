/**
 * Hastanın 3B biçimi, işaretli uzaklık alanı olarak. Gövde, baş, kol ve bacak ölçüleri BT
 * fantomunun dış hatlarından gelir; yüz, kulak ve el bu hatların üzerine işlenir.
 * Koordinat: hasta mm (x sol +, y arka +, z tepeden ayağa +).
 */
import type { PhantomConfig } from '../../phantom/types';
import { HABITUS_FAT, TORSO_Z0, TORSO_Z1, torsoAt, legAt } from '../../phantom/anatomy/common';
import { HEAD_KEYS, Loft, headSdf, vault } from '../../phantom/anatomy/headShape';
import { armPath } from '../../phantom/anatomy/common';
import { sweepSampler } from '../../phantom/primitives';
import { valueNoise3 } from '../../sim/noise3';
import { clamp, cone, elli, hyp, smax, smin, smooth } from '../../phantom/sdf';
import type { Sdf } from './nets';

/** Minderin üst yüzeyi */
export const BED_Y = 124;

type V4 = [number, number, number, number];

/** z boyunca ilerleyen, yarıçapı değişen boru (kol): düğümler yumuşak eğriyle birleştirilir. */
class Tube {
  private t: Float32Array;
  private z0: number;
  private n: number;
  constructor(pts: V4[]) {
    const p = pts[0][2] < pts[pts.length - 1][2] ? pts : [...pts].reverse();
    this.z0 = p[0][2];
    this.n = Math.round(p[p.length - 1][2] - this.z0) + 1;
    this.t = new Float32Array(this.n * 3);
    // monoton z üzerinde kübik Hermite
    const m = p.map((_, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      return [0, 1, 3].map((c) => (b[c] - a[c]) / (b[2] - a[2]));
    });
    let i = 0;
    for (let k = 0; k < this.n; k++) {
      const z = this.z0 + k;
      while (i < p.length - 2 && z > p[i + 1][2]) i++;
      const h = p[i + 1][2] - p[i][2], u = (z - p[i][2]) / h, u2 = u * u, u3 = u2 * u;
      [0, 1, 3].forEach((c, o) => {
        this.t[3 * k + o] = (2 * u3 - 3 * u2 + 1) * p[i][c] + (u3 - 2 * u2 + u) * h * m[i][o] + (3 * u2 - 2 * u3) * p[i + 1][c] + (u3 - u2) * h * m[i + 1][o];
      });
    }
  }
  d(x: number, y: number, z: number): number {
    const { t, n, z0 } = this;
    let w = clamp(z - z0, 0, n - 1.001), dx = 0, dy = 0, dz = 0, r = 0;
    for (let it = 0; it < 4; it++) {
      const i = w | 0, f = w - i, o = 3 * i;
      const tx = t[o + 3] - t[o], ty = t[o + 4] - t[o + 1];
      dx = x - t[o] - tx * f;
      dy = y - t[o + 1] - ty * f;
      dz = z - z0 - w;
      r = t[o + 2] + (t[o + 5] - t[o + 2]) * f;
      const s = (dx * tx + dy * ty + dz) / (tx * tx + ty * ty + 1), nw = clamp(w + s, 0, n - 1.001);
      if (Math.abs(nw - w) < 0.05) break;
      w = nw;
    }
    return hyp(dx, dy, dz) - r;
  }
}

/** Kol yolu: göğüs hizasında fantomla aynı; başın üstünde bilek ve el için düzeltilmiş. */
export function armPts(cfg: PhantomConfig): V4[] {
  const k = HABITUS_FAT[cfg.habitus];
  const r = (v: number) => v - 10 + 8 * k + 2;
  if (cfg.arms === 'down') return armPath(cfg).slice(0, 8).map((q): V4 => [q[0], q[1] + (q[3] - r(q[3])), q[2], r(q[3])]);
  const f = (k - 1) * 8;
  return [
    [158, 50, 312, 45 + f],
    [150, 57, 250, 45 + f],
    [137, 62, 175, 43.5 + f],
    [127, 67, 105, 41.5 + f],
    [121, 71, 45, 38 + f * 0.8],
    [115, 72, 0, 38.5 + f * 0.6],
    [104, 72, -60, 38.5 + f * 0.5],
    [90, 74, -120, 34.5 + f * 0.45],
    [75, 77, -180, 29 + f * 0.3],
    [62, 80, -228, 24.6],
    [54, 82, -262, 23.4],
  ];
}

/** Gevşek duran el (yerel: u parmak yönü, v başparmak yönü, w avuç yönü). */
function handLocal(u: number, v: number, w: number): number {
  let d = cone(u, v, w, -34, 0, 0, 12, 0, 0, 22, 22);
  d = smax(d, Math.abs(w) - 18.5, 8);
  // tarak kemikleri → avuç
  let p = cone(u, v, w, 8, 12, 0, 92, 27, -2, 14, 12.5);
  p = smin(p, cone(u, v, w, 8, 3, 0, 95, 8, -4, 14, 12.5), 12);
  p = smin(p, cone(u, v, w, 8, -6, 0, 90, -11, -3, 14, 12), 12);
  p = smin(p, cone(u, v, w, 8, -13, 1, 80, -28, 1, 14, 11), 12);
  p = smin(p, elli(u, v, w, 38, 27, 11, 31, 16, 13), 9);
  p = smin(p, elli(u, v, w, 40, -22, 10, 32, 14, 11), 9);
  d = smin(d, p, 16);
  // parmaklar: [kök v, w, yarıçap, boylar, bükülme]
  for (let f = 0; f < 4; f++) {
    const [u0, v0, w0, r, l1, l2, l3, sp, c1, c2, c3] = FINGERS[f];
    let x = u0, y = v0, z = w0, a = c1, fd = 1e9;
    for (const [l, ra, rb, c] of [[l1, r, r * 0.92, 0], [l2, r * 0.93, r * 0.86, c2], [l3, r * 0.87, r * 0.72, c3]] as V4[]) {
      a += c;
      const nx = x + Math.cos(a) * l, ny = y + sp * l, nz = z + Math.sin(a) * l;
      fd = smin(fd, cone(u, v, w, x, y, z, nx, ny, nz, ra, rb), 3);
      x = nx;
      y = ny;
      z = nz;
    }
    d = smin(d, fd, 7);
  }
  let th = cone(u, v, w, 20, 24, 8, 52, 45, 17, 14, 11.5);
  th = smin(th, cone(u, v, w, 52, 45, 17, 80, 55, 22, 11, 10), 4);
  th = smin(th, cone(u, v, w, 80, 55, 22, 104, 58, 28, 10, 7.5), 4);
  return smin(d, th, 9);
}
const FINGERS: number[][] = [
  [92, 27, -2, 9.4, 42, 25, 19, 0.07, 0.3, 0.52, 0.32],
  [95, 8, -4, 9.8, 46, 29, 20, 0.01, 0.36, 0.58, 0.34],
  [90, -11, -3, 9.3, 42, 27, 20, -0.05, 0.42, 0.62, 0.36],
  [80, -28, 1, 8.2, 33, 19, 18, -0.13, 0.46, 0.66, 0.36],
];

export interface BodyShape {
  k: number;
  /** saçsız baş */
  head: Sdf;
  /** boyun + gövde (omuzlar dahil, kolsuz) */
  trunk: Sdf;
  /** sağ/sol kol (ax=|x|), elsiz */
  arm: Sdf;
  /** el (yalnız kollar yukarıdayken) */
  hand: Sdf | null;
  legs: Sdf;
  hair: Sdf;
  /** saç çizgisine uzaklık (mm; + saçlı bölge) */
  hairEdge: Sdf;
  /** önlüğün altında kalan beden */
  dressed: Sdf;
}

export function bodyShape(cfg: PhantomConfig): BodyShape {
  const k = HABITUS_FAT[cfg.habitus];
  const up = cfg.arms === 'up';
  const hs = sweepSampler(HEAD_KEYS);
  const fs = 1 + (k - 1) * 0.04;
  // alt uçta hızla kapanmak yerine boynun içine doğru yavaşça daralır
  const headLoft = new Loft(-3, 256, (z) => {
    const r = [...hs.at(Math.min(z, 210))!];
    if (z > 210) {
      const q = 1 - 0.85 * ((z - 210) / 50) ** 2;
      r[2] *= q;
      r[3] *= q;
    }
    return { cy: r[1], rx: r[2] * fs, ry: r[3] * fs, n: 2 + 0.12 * smooth(90, 130, z) * smooth(218, 180, z) };
  });
  const torso = new Loft(TORSO_Z0, TORSO_Z1, (z) => {
    const s = torsoAt(z, k)!.skin;
    return { cy: s.cy, rx: s.rx, ry: s.ry, n: s.n };
  });
  const skull = vault(headLoft);
  const head = headSdf(skull);
  const pts = armPts(cfg);
  const fat = (k - 1) * 7;
  const trunk: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    let d = torso.d(ax, y, z);
    if (z < 420) {
      // trapez, köprücük kemiği, boyun kası, omuz başı
      d = smin(d, cone(ax, y, z, 30, 44, 205, 128, 40, 306, 24 + fat, 30 + fat), 26);
      d = smin(d, elli(ax, y, z, 140, 42, up ? 300 : 320, 46 + fat, 42 + fat, 44 + fat), 22);
      d = smin(d, cone(ax, y, z, 58, 24, 158, 12, -34, 296, 9, 7), 12);
      d = smin(d, cone(ax, y, z, 16, -46, 304, 128, -12, 292, 7, 8), 12);
      d = smin(d, elli(ax, y, z, 0, -24, 236, 9, 10, 13), 9);
      d = smax(d, -elli(ax, y, z, 0, -56, 293, 9, 16, 9), 9);
    }
    return d;
  };
  const tube = new Tube(pts);
  const arm: Sdf = up
    ? (x, y, z) => {
        const ax = Math.abs(x), d = tube.d(ax, y, z);
        if (d > 12 || z > 60) return d;
        // el bileğine doğru yassılaşma, dirsek çıkıntısı
        const flat = smooth(-110, -262, z);
        const e = flat > 0 ? smax(d, 63.2 - 44 * (1 - flat) - y, 9) : d;
        return z > -40 ? smin(e, elli(ax, y, z, 128, 96, 22, 12, 11, 17), 14) : e;
      }
    : (x, y, z) => tube.d(Math.abs(x), y, z);
  let hand: Sdf | null = null;
  if (up) {
    // el: önkolun devamı, avuç yukarı (öne) bakar
    const w = pts[pts.length - 1], q = pts[pts.length - 2];
    let ux = w[0] - q[0] - 4, uy = w[1] - q[1] - 3, uz = w[2] - q[2];
    const l = hyp(ux, uy, uz);
    ux /= l;
    uy /= l;
    uz /= l;
    // avuç normali ≈ −y (yukarı), başparmak yanı dışarı
    let nx = 0.16, ny = -1, nz = 0;
    const s = nx * ux + ny * uy + nz * uz;
    nx -= s * ux;
    ny -= s * uy;
    nz -= s * uz;
    const m = hyp(nx, ny, nz);
    nx /= m;
    ny /= m;
    nz /= m;
    let vx = uy * nz - uz * ny, vy = uz * nx - ux * nz, vz = ux * ny - uy * nx;
    if (vx < 0) {
      vx = -vx;
      vy = -vy;
      vz = -vz;
    }
    hand = (x, y, z) => {
      const dx = Math.abs(x) - w[0], dy = y - w[1], dz = z - w[2];
      const u = dx * ux + dy * uy + dz * uz;
      if (u > 240 || u < -90) return Math.max(20, Math.abs(u - 75) - 165);
      return handLocal(u, dx * vx + dy * vy + dz * vz, dx * nx + dy * ny + dz * nz);
    };
  }
  const legK = (z: number) => (z < 1100 ? 14 + ((1100 - z) / 205) * 4 : z < 1300 ? 8 + ((1300 - z) / 200) * 6 : 4) * k;
  const legs: Sdf = (x, y, z) => {
    const ax = Math.abs(x), zc = clamp(z, 896, 1745), g = legAt(zc)!;
    const rr = g.r - 18 + legK(zc) + 2 + smooth(1560, 1745, zc) * 16;
    const cy = Math.min(g.cy, BED_Y + 2 - rr);
    let d = hyp(ax - g.cx, y - cy) - rr;
    if (zc !== z) d = hyp(Math.max(0, d), z - zc);
    // ayak: parmaklar yukarı ve hafif dışa
    d = smin(d, elli(ax, y, z, 86, 88, 1762, 30, 34, 34), 14);
    d = smin(d, cone(ax, y, z, 87, 66, 1772, 110, -66, 1812, 36, 33), 18);
    return smin(d, cone(ax, y, z, 106, -44, 1808, 116, -92, 1826, 33, 25), 12);
  };
  // saç: kısa kesim; tepede kalın, şakakta ve ensede ince
  const hair: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    const line = hairline(ax, y);
    const m = smooth(-3, 24, line - z);
    const base = skull(ax, y, z);
    if (m <= 0 || base > 40) return Math.max(base + 3, 1.5);
    const crown = smooth(120, 20, z) * (0.45 + 0.55 * smooth(60, -60, y));
    const clump = valueNoise3(x / 9 + 40, y / 14 + 40, z / 9 + 40, 5) - 0.5, fine = valueNoise3(x / 3.4 + 40, y / 6 + 40, z / 3.4 + 40, 9) - 0.5;
    let d = base - (3.2 + 7.5 * crown + (clump * 4.4 + fine * 1.8) * (0.35 + crown)) * m + 2 * (1 - m);
    // kulak çevresi açık
    d = smax(d, -elli(ax, y, z, 82, 19, 130, 17, 19, 33), 4);
    return d;
  };
  const sleeve = up ? 176 : 440;
  const dressed: Sdf = (x, y, z) => {
    let d = trunk(x, y, z);
    if (up ? z > sleeve - 40 : z < sleeve + 60) d = smin(d, arm(x, y, z), 20);
    if (z <= 850) return d;
    // kalça–uyluk geçişi: gövde kesiti bacaklara yumuşakça dönüşür
    const l = legs(x, y, z), w = smooth(880, 968, z);
    return smin(d, l, 26) * (1 - w) + l * w;
  };
  const hairEdge: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    return Math.min(hairline(ax, y) - z, elli(ax, y, z, 82, 19, 130, 17, 19, 33));
  };
  return { k, head, trunk, arm, hand, legs, hair, hairEdge, dressed };
}

/** Saç çizgisi: verilen y'de saçın bittiği z (küçük z = tepe) */
function hairline(ax: number, y: number): number {
  const T: [number, number][] = [
    [-95, 34],
    [-72, 45],
    [-52, 52],
    [-34, 62],
    [-20, 96],
    [-10, 122],
    [2, 118],
    [14, 104],
    [34, 122],
    [48, 158],
    [70, 184],
    [130, 190],
  ];
  let z = T[T.length - 1][1];
  for (let i = 0; i < T.length - 1; i++)
    if (y <= T[i + 1][0]) {
      const h = T[i + 1][0] - T[i][0], t = clamp((y - T[i][0]) / h, 0, 1);
      const sl = (j: number) => (j <= 0 || j >= T.length - 1 ? 0 : (T[j + 1][1] - T[j - 1][1]) / (T[j + 1][0] - T[j - 1][0]));
      const t2 = t * t, t3 = t2 * t;
      z = (2 * t3 - 3 * t2 + 1) * T[i][1] + (t3 - 2 * t2 + t) * h * sl(i) + (3 * t2 - 2 * t3) * T[i + 1][1] + (t3 - t2) * h * sl(i + 1);
      break;
    }
  // alında şakaklara doğru açılma
  return z - 9 * Math.exp(-(((ax - 42) / 15) ** 2)) * smooth(-30, -60, y);
}
export { cone, elli, smooth, clamp, smin, smax };
