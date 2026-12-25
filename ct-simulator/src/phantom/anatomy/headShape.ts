/**
 * Başın dış biçimi: kafa hattı (süperelips kesitler) ve üzerine işlenen yüz, kulak ayrıntıları.
 * 3B hasta modeli ile BT fantomu aynı yüzeyi kullanır.
 */
import type { SweepKey } from '../primitives';
import { clamp, cone, elli, hyp, smax, smin, smooth } from '../sdf';

type Sdf = (x: number, y: number, z: number) => number;

/** Kafa kubbesi: tepe düzeyi, en geniş düzey ve ikisi arasındaki süperelipsoidin üssü */
const TOP = -3, WIDE = 90, DOME = 2.25;
const domeY = (z: number) => 17 + (WIDE - z) * 0.055;
const domeKey = (z: number): SweepKey => {
  const r = Math.pow(1 - Math.pow((WIDE - z) / (WIDE - TOP), DOME), 1 / DOME);
  return [z, 0, domeY(z), 80 * r, 102 * r];
};
/** Kafa dış hattı (saçlı deri) – orta habitus. [z, cx, cy, rx, ry] */
export const HEAD_KEYS: SweepKey[] = [
  [TOP, 0, domeY(TOP), 3, 3.8],
  ...[-1, 2, 7, 14, 24, 37, 52, 70].map(domeKey),
  [WIDE, 0, 17, 80, 102],
  [108, 0, 15, 79, 102],
  [122, 0, 12, 77, 101],
  [138, 0, 10, 74, 98],
  [152, 0, 8, 69, 93],
  [168, 0, 6, 64, 87],
  [185, 0, 2, 59, 79],
  [200, 0, -4, 56, 71],
  [215, 0, -10, 52, 61],
  [228, 0, -16, 44, 50],
  [236, 0, -22, 22, 26],
];

/** z'ye göre değişen süperelips kesitlerden oluşan gövde (1 mm tablolu, birinci derece uzaklık). */
export class Loft {
  private t: Float32Array;
  private n: number;
  constructor(private z0: number, z1: number, at: (z: number) => { cy: number; rx: number; ry: number; n: number } | null) {
    this.n = Math.round(z1 - z0) + 1;
    this.t = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) {
      const s = at(z0 + i)!;
      this.t.set([s.cy, s.rx, s.ry, s.n], i * 4);
    }
  }
  /** z düzeyindeki kesit */
  section(z: number): { cy: number; rx: number; ry: number; n: number } {
    const o = clamp(Math.round(z - this.z0), 0, this.n - 1) * 4;
    return { cy: this.t[o], rx: this.t[o + 1], ry: this.t[o + 2], n: this.t[o + 3] };
  }
  /** Tek değerlendirmede değer ve çözümsel türev */
  d(x: number, y: number, z: number): number {
    const u = clamp(z - this.z0, 0, this.n - 1);
    const i = Math.min(this.n - 2, u | 0), w = u - i, t = this.t, o = i * 4;
    const cy1 = t[o + 4] - t[o], rx1 = t[o + 5] - t[o + 1], ry1 = t[o + 6] - t[o + 2];
    const cy = t[o] + cy1 * w, rx = t[o + 1] + rx1 * w, ry = t[o + 2] + ry1 * w, n = t[o + 3] + (t[o + 7] - t[o + 3]) * w;
    const A = Math.abs(x) / rx + 1e-9, B = Math.abs(y - cy) / ry + 1e-9;
    let g: number, gx: number, gy: number;
    if (n < 2.01) {
      g = Math.sqrt(A * A + B * B);
      gx = A / (g * rx);
      gy = B / (g * ry);
    } else {
      const An = Math.pow(A, n), Bn = Math.pow(B, n), S = An + Bn;
      g = Math.pow(S, 1 / n);
      gx = (g * An) / (S * A * rx);
      gy = (g * Bn) / (S * B * ry);
    }
    const gz = gx * A * rx1 + gy * B * ry1 + (y > cy ? gy : -gy) * cy1;
    const d = (g - 1) / Math.sqrt(gx * gx + gy * gy + gz * gz);
    const oz = Math.abs(z - this.z0 - u);
    return oz > 0 ? hyp(Math.max(0, d), oz) : d;
  }
}

/**
 * Kafa yüzeyi. Tepede kesitler çok hızlı küçüldüğü için kesit formülünün uzaklığı yanıltıcıdır;
 * kubbede uzaklık süperelipsoidin kendisinden gelir, kemik ve deri tepede de eşit kalınlıkta olur.
 */
export const vault = (head: Loft): Sdf => {
  const { rx, ry, n } = head.section(WIDE), H = WIDE - TOP, m = n > 2.01 ? n : 2;
  return (x, y, z) => {
    if (z >= WIDE) return head.d(x, y, z);
    const A = Math.abs(x) / rx + 1e-9, B = Math.abs(y - domeY(z)) / ry + 1e-9, Z = (WIDE - z) / H;
    const r = m === 2 ? Math.sqrt(A * A + B * B) : Math.pow(Math.pow(A, m) + Math.pow(B, m), 1 / m);
    const g = Math.pow(Math.pow(r, DOME) + Math.pow(Z, DOME), 1 / DOME);
    const gr = Math.pow(r / g, DOME - 1), gx = (gr * Math.pow(A / r, m - 1)) / rx, gy = (gr * Math.pow(B / r, m - 1)) / ry, gz = Math.pow(Z / g, DOME - 1) / H;
    return (g - 1) / Math.sqrt(gx * gx + gy * gy + gz * gz);
  };
};

/** Kapalı ağzın çizgisi: z, orta hattan uzaklığa göre (mm) */
export const mouthLine = (ax: number): number => 174.4 + 0.9 * Math.exp(-ax * ax / 18) - 0.5 * Math.exp(-((ax - 9) ** 2) / 40) + ax * ax * 0.0016;

/** Baş ve yüz */
export function headSdf(head: Sdf): Sdf {
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = head(ax, y, z);
    if (d > 34 || d < -30) return d;
    if (z > 70) {
      // elmacık, çene, dudak çevresi
      d = smin(d, elli(ax, y, z, 47, -45, 131, 21, 25, 15), 20);
      d = smin(d, cone(ax, y, z, 49.5, -5, 172, 41, -30, 197, 13.6, 12.5), 18);
      d = smin(d, cone(ax, y, z, 41, -30, 197, 18, -63, 208, 12.5, 14), 14);
      d = smin(d, elli(ax, y, z, 0, -68, 207, 23, 21, 15), 13);
      d = smin(d, elli(ax, y, z, 0, -64, 173, 31, 27, 21), 13);
      // yanak çukuru ve çene altı
      d = smax(d, -elli(ax, y, z, 76, -58, 172, 20, 26, 26), 18);
      d = smax(d, -elli(ax, y, z, 0, -72, 251, 72, 56, 27), 16);
      // kaş kemeri, göz çukuru, burun kökü
      d = smin(d, cone(ax, y, z, 9, -80, 95, 40, -66, 91, 8.5, 8), 13);
      d = smax(d, -elli(ax, y, z, 33, -95, 111, 19, 21, 11.5), 10);
      d = smax(d, -elli(ax, y, z, 0, -101, 103, 11, 15, 9), 9);
      // kapalı göz: küre üzerinde göz kapağı ve kirpik oluğu
      let eye = elli(ax, y, z, 32.5, -63.5, 111, 15, 14.6, 12.6);
      const lash = 114.6 - 2.6 * ((ax - 32.5) / 14) ** 2;
      eye = smax(eye, -(hyp(z - lash, (y + 78) * 0.35) - 0.9), 1.6);
      d = smin(d, eye, 4.5);
      // burun
      d = smin(d, cone(ax, y, z, 0, -80, 104, 0, -94, 138, 6.4, 7.6), 8);
      d = smin(d, elli(ax, y, z, 0, -98, 146, 9.6, 10.6, 9.4), 6);
      d = smin(d, elli(ax, y, z, 11.4, -90.5, 149.5, 6.6, 10.4, 7.2), 4.5);
      d = smin(d, cone(ax, y, z, 0, -98, 152, 0, -87, 158, 3.6, 4), 4);
      d = smax(d, -elli(ax, y, z, 6.4, -95, 157, 3.7, 7.4, 4.2), 2);
      // dudaklar
      d = smax(d, -cone(ax, y, z, 0, -94, 160, 0, -94, 166, 2.2, 2.6), 4);
      d = smin(d, elli(ax, y, z, 6, -84.2, 170.6, 17, 8.8, 4.9), 4);
      d = smin(d, elli(ax, y, z, 0, -83.6, 178.8, 18, 9.4, 5.6), 4);
      // dudaklar kapalı: aralarında yalnızca yüzeyi izleyen sığ bir oluk, köşelerde küçük çukur
      if (y < -60 && ax < 34) {
        const m = z - mouthLine(ax);
        d += (1.7 * smooth(28, 17, ax) * Math.exp(-m * m / 11) + 1.2 * Math.exp(-((ax - 25) ** 2) / 22 - m * m / 16)) * smooth(9, 4, d);
      }
      d = smax(d, -elli(ax, y, z, 0, -99, 190.5, 20, 13, 5), 7);
    }
    // kulak: dışa açılan kepçe
    if (ax > 55 && z > 80 && z < 172) {
      const u = (y - 21) * 0.94 + (z - 124) * 0.2, w = (z - 124) * 0.97 - (y - 21) * 0.2;
      const o = ax - 79.5 - u * 0.42;
      let ear = elli(o, u, w, 0, 0, 0, 5.2, 17.5, 30);
      ear = smax(ear, -elli(o, u, w, 5.4, -1.5, 1, 5.6, 11.5, 19), 3);
      ear = smin(ear, elli(o, u, w, 0.6, -7, 7, 4, 4.4, 8), 3);
      ear = smin(ear, elli(o, u, w, -0.5, -7, 28, 4, 7, 7), 4);
      d = smin(d, ear, 4);
    }
    return d;
  };
}
