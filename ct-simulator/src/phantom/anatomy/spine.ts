/**
 * Omurga: her omur kendi yerel çerçevesinde kapsül ve elipsoitlerin yumuşak birleşimidir
 * (gövde, pediküller, laminalar, transvers/spinöz ve eklem çıkıntıları); gövde eğriliğe göre
 * öne-arkaya yatıktır. Diskler, spinal kanal ve kord, sakrum ve koksiks.
 */
import { ell, props, structure } from '../primitives';
import { clamp, cone, elli, elli2, fieldGrid, fieldShape, pchip, smax, smin, smooth, sup } from '../sdf';
import type { FieldShape, Paint, PaintProps, Structure } from '../types';
import { VERTEBRAE, interpTable, spineY, type Vertebra } from './common';

const pCort = props('corticalBone');
const pTrab = props('trabecularBone', { comp: 'marrow', tex: { kind: 'trab', amp: 0.75, scale: 1.25, seed: 51 } });
const pTrabD = props('trabecularDense', { tex: { kind: 'trab', amp: 0.5, scale: 1.3, seed: 52 } });
const pDisc = props('disc');
const pAnnulus = props('tendon', { label: 'disk (anulus)' });
const pCsf = props('csf', { label: 'beyin omurilik sıvısı (dural kese)' });
const pCord = props('whiteMatter', { label: 'omurilik' });
const pFat = props('fat', { label: 'epidural yağ' });
const pSoft = props('softTissue');

/** Omurga ızgarası */
const SG = fieldGrid(-66, 66, 2, 128, 1.5);
const MID = (SG.nx - 1) / 2;

function canalDims(v: Vertebra): { rx: number; ry: number } {
  if (v.type === 'C') return { rx: 11.5, ry: 7.2 };
  if (v.type === 'T') return { rx: 8.6, ry: 8 };
  return { rx: 11.4, ry: 8.2 };
}

export function nearestVert(z: number): Vertebra {
  let best = VERTEBRAE[0], bd = Infinity;
  for (const v of VERTEBRAE) {
    const d = Math.abs(z - v.zTop - v.h / 2);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}
export function canalCenterY(z: number, v?: Vertebra): number {
  const vv = v ?? nearestVert(z);
  return spineY(z) + vv.ry + canalDims(vv).ry + 1;
}

/** Omurun (yerel çerçevede) gövde ve arka eleman alanları; y gövde merkezinden, z üst yüzden */
interface Vert3 {
  body: (x: number, y: number, z: number) => number;
  arch: (x: number, y: number, z: number) => number;
}
/** Düşey doğrultuda `k` kat uzatılmış kapsül */
const tall = (x: number, y: number, z: number, k: number, a: number[], b: number[], ra: number, rb: number) => cone(x, y, z / k, a[0], a[1], a[2] / k, b[0], b[1], b[2] / k, ra, rb);

function vert3(v: Vertebra): Vert3 {
  const c = canalDims(v), h = v.h, P = v.ry, cy = P + c.ry + 1, back = cy + c.ry;
  const body = (x: number, y: number, z: number) => {
    const u = clamp(z / h, 0, 1);
    // orta kısımda bel; arka yüz kanala doğru hafif içbükey
    const w = 1 - 0.07 * Math.sin(Math.PI * u);
    let d = sup(x, y, v.rx * w, v.ry * w, y > 0 ? 2.5 : v.type === 'L' ? 2.25 : 2.1);
    d = smax(d, -elli2(x, y, 0, cy - 0.5, c.rx * 0.95, c.ry + 1.4), 2);
    if (v.type === 'C') d = smin(d, elli(x, y, z, v.rx - 1.5, 1, 0, 2.6, 5, 4.5), 2);
    return smax(d, Math.abs(z - h / 2) - h / 2, 1.6);
  };
  let arch: Vert3['arch'];
  if (v.type === 'T') {
    const n = +v.name.slice(1), tp = n >= 11 ? 20 : 30 - 0.35 * n, sl = n >= 11 ? 0.5 : 1;
    arch = (x, y, z) => {
      let d = tall(x, y, z, 1.75, [v.rx * 0.6, P * 0.7, 0.3 * h], [c.rx + 2.6, cy - 1, 0.32 * h], 3.4, 3.2);
      d = smin(d, tall(x, y, z, 2.3, [c.rx + 2.2, cy + 1.5, 0.5 * h], [0, back + 3.6, 0.95 * h], 2.7, 3.2), 2.5);
      d = smin(d, tall(x, y, z, 1.35, [c.rx + 3, back - 3, 0.38 * h], [tp, back + 2.5, 0.3 * h], 3.8, 4.6), 3);
      d = smin(d, tall(x, y, z, 1.5, [0, back + 4, 0.95 * h], [0, back + 11 + 7 * (1 - sl) + 6, h * (1 + 0.62 * sl) + v.disc], 3.2, 2.7), 2.5);
      // eklem çıkıntıları: yüzleri öne-arkaya bakar
      d = smin(d, elli(x, y, z, c.rx + 0.6, back - 3.6, -1.5, 4.8, 2.3, 8), 1.5);
      return smin(d, elli(x, y, z, c.rx - 0.2, back + 1.8, h + 2, 4.8, 2.5, 7.5), 1.5);
    };
  } else if (v.type === 'L') {
    const n = +v.name.slice(1), tp = n === 3 ? 44 : n === 5 ? 38 : 40, fx = 14.5 + 0.9 * n;
    arch = (x, y, z) => {
      let d = tall(x, y, z, 1.6, [v.rx * 0.66, P * 0.72, 0.32 * h], [c.rx + 4, cy - 1, 0.34 * h], 4.4 + 0.3 * n, 4.2 + 0.2 * n);
      d = smin(d, tall(x, y, z, 2.1, [c.rx + 2.4, cy + 2.5, 0.62 * h], [0, back + 3.2, 0.82 * h], 3, 3.4), 3);
      d = smin(d, tall(x, y, z, 1.5, [c.rx + 5, cy + 1, 0.36 * h], [tp, cy + 4 - (n > 3 ? 4 : 0), 0.4 * h], 3.4, 2.5), 3);
      // spinöz çıkıntı: dik, yassı levha; ucu kalın
      d = smin(d, smin(elli(x, y, z, 0, back + 15, 0.86 * h, 3, 15.5, 11.5), elli(x, y, z, 0, back + 26 - (n === 5 ? 7 : 0), 0.92 * h, 4.2, 4.4, 10), 3), 2.5);
      // eklem çıkıntıları: üst (altındaki omura ait) dışta, alt içte
      const u = x - fx, w = y - (cy + 6.5);
      d = smin(d, smax(elli(u * 0.82 + w * 0.57, w * 0.82 - u * 0.57, z, 0, 0, -4, 4.6, 7.4, 11), -elli2(x, y, fx - 5.4, cy + 8.4, 6.1, 6.6), 1), 2.5);
      const u2 = x - (fx - 5.3), w2 = y - (cy + 8.6);
      return smin(d, elli(u2 * 0.82 + w2 * 0.57, w2 * 0.82 - u2 * 0.57, z, 0, 0, h + 5, 4, 5.4, 11), 2.5);
    };
  } else {
    const c7 = v.name === 'C7', c2 = v.name === 'C2', len = c7 ? 27 : c2 ? 17 : 13;
    arch = (x, y, z) => {
      // yan kitle (eklem sütunu), transvers delik, lamina
      let d = elli(x, y, z - 0.35 * (y - P), v.rx + 8.5, P + 3.5, h * 0.55, 6.6, 6.8, h * 0.72 + 2);
      let t = smin(cone(x, y, z, v.rx + 1, -1, 0.45 * h, v.rx + 13, -1.5, 0.6 * h, 2.4, 2.4), cone(x, y, z, v.rx + 13, -1.5, 0.6 * h, v.rx + 11, P + 1, 0.55 * h, 2.4, 2.8), 1.5);
      t = smax(t, -(elli2(x, y, v.rx + 6.6, 1.6, 3.3, 3.1)), 0.8);
      d = smin(Math.max(d, -elli2(x, y, v.rx + 6.6, 1.6, 3.4, 3.2)), t, 1.5);
      d = smin(d, tall(x, y, z, 1.7, [v.rx + 7, P + 8, 0.6 * h], [0, back + 2.4, 0.75 * h], 2.4, 2.8), 2);
      d = smin(d, tall(x, y, z, 1.5, [0, back + 3, 0.8 * h], [0, back + len, 1.05 * h + (c7 ? 5 : 0)], 2.8, c7 ? 3.6 : 2.4), 2);
      if (!c7) d = smin(d, cone(x, y, z, 0, back + len - 2, 1.0 * h, c2 ? 6 : 4.4, back + len + 3, 1.1 * h, 2.2, 2.2), 1.5);
      return d;
    };
  }
  return { body, arch };
}
const V3 = VERTEBRAE.map((v) => ({ v, f: vert3(v), tilt: clamp((spineY(v.zTop + v.h) - spineY(v.zTop)) / v.h, -0.35, 0.35) }));

/** Atlas (C1) ve dens */
function atlas(x: number, y: number, z: number): number {
  const sy = y - spineY(166);
  let d = smin(cone(x, sy, z, 0, -10.5, 166, 14, -5, 166, 3.6, 3.4), cone(x, sy, z, 14, -5, 166, 19, 1, 166, 3.4, 5), 2);
  d = smin(d, elli(x, sy, z, 19.5, 2.5, 167, 8, 10, 9.5), 2.5);
  d = smin(d, cone(x, sy, z, 21, 11, 167, 4, 27.5, 168, 3.3, 3.1), 2);
  d = smin(d, cone(x, sy, z, 4, 27.5, 168, 0, 28.5, 168, 3.1, 3.4), 2);
  return smin(d, cone(x, sy, z, 25, 3, 167, 38, 4, 168, 4.2, 4.4), 2);
}
const dens = (x: number, y: number, z: number) => cone(x, y - spineY(166), z, 0, 0.5, 163, 0, 0.5, 178, 5.2, 5.6);

/* ------------------------------------------------------------------------ */
/* Sakrum                                                                    */
/* ------------------------------------------------------------------------ */

/** Sakrum ön yüzü, kalınlığı ve yarı genişliği (alalar dahil) */
const SAC = pchip([
  [764, 34, 40, 27],
  [772, 37, 40, 46],
  [782, 42, 39, 57],
  [800, 52, 37, 55],
  [820, 65, 33, 46],
  [840, 78, 28, 35],
  [856, 87, 22, 25],
  [870, 93, 16, 15],
  [888, 96, 11, 9],
  [906, 94, 8, 5],
]);
export function sacrumAt(z: number): { yAnt: number; th: number; hw: number } | null {
  if (z < 767 || z > 905) return null;
  return { yAnt: SAC(z, 1), th: SAC(z, 2), hw: SAC(z, 3) };
}

/* ------------------------------------------------------------------------ */
/* Kesitler                                                                   */
/* ------------------------------------------------------------------------ */

const cache: { z: number; body: FieldShape | null; in1: FieldShape | null; arch: FieldShape | null; in2: FieldShape | null }[] = [];
function slice(z: number) {
  const hit = cache.find((s) => Math.abs(s.z - z) < 1e-4);
  if (hit) return hit;
  const n = SG.nx * SG.ny, body = new Float32Array(n).fill(20), arch = new Float32Array(n).fill(20);
  const act = V3.filter((q) => z > q.v.zTop - 16 && z < q.v.zTop + q.v.h * 1.9 + q.v.disc + 6);
  const sy = spineY(z);
  if (act.length || z < 190)
    for (let b = 0; b < SG.ny; b++) {
      const y = SG.y0 + b * SG.h, dy = y - sy;
      for (let a = 0; a <= MID; a++) {
        const x = a * SG.h, i = b * SG.nx + MID + a;
        let d = 20, e = 20;
        for (const q of act) {
          const zr = z - q.v.zTop + q.tilt * dy;
          if (zr > -4 && zr < q.v.h + 4) d = Math.min(d, q.f.body(x, dy, zr));
          e = Math.min(e, q.f.arch(x, dy, zr));
        }
        if (z < 190) {
          if (z < 180) e = Math.min(e, atlas(x, y, z));
          d = Math.min(d, dens(x, y, z));
        }
        body[i] = body[i - 2 * a] = d;
        arch[i] = arch[i - 2 * a] = e;
      }
    }
  const s = { z, body: fieldShape(SG, body), in1: fieldShape(SG, body, 1.15), arch: fieldShape(SG, arch), in2: fieldShape(SG, arch, 1.35) };
  cache.push(s);
  if (cache.length > 14) cache.shift();
  return s;
}

/** Diskler: iki gövde arasında, eğime uyan katman */
function disc(z: number, o: Paint[]): void {
  for (const q of V3) {
    const v = q.v, zb = v.zTop + v.h;
    if (z < zb - 3 || z > zb + v.disc + 3) continue;
    const sy = spineY(z);
    // eğik disk, kesitte bir şerit olarak görünür
    const s = q.tilt, y0 = (zb - z) / (Math.abs(s) < 0.02 ? 0.02 : s), y1 = (zb + v.disc - z) / (Math.abs(s) < 0.02 ? 0.02 : s);
    const clip = [{ nx: 0, ny: 1, d: sy + Math.max(y0, y1) }, { nx: 0, ny: -1, d: -(sy + Math.min(y0, y1)) }];
    o.push({ shape: ell(0, sy, v.rx + 0.8, v.ry + 0.8, 0, 2.3), p: pAnnulus, clip });
    o.push({ shape: ell(0, sy + 1, v.rx * 0.62, v.ry * 0.58), p: pDisc, clip });
  }
}

export function spine(): Structure[] {
  const out: Structure[] = [];
  out.push(structure('disk', 190, 768, disc));
  out.push(
    structure('omurga', 150, 790, (z, o) => {
      const s = slice(z);
      const put = (shape: FieldShape | null, p: PaintProps, extra?: Partial<Paint>) => {
        if (shape) o.push({ shape, p, ...extra });
      };
      put(s.body, pCort);
      put(s.arch, pCort);
      // uç plaklar yoğun, orta kısım süngerimsi
      const v = nearestVert(z), u = (z - v.zTop) / v.h;
      put(s.in1, u < 0.07 || u > 0.93 ? pTrabD : pTrab);
      put(s.in2, pTrabD);
      if (u > 0.36 && u < 0.62 && v.type !== 'C') o.push({ shape: ell(0, spineY(z) + v.ry * 0.62, 2, 2.6), p: pSoft });
    }),
  );
  // Spinal kanal + kord
  out.push(
    structure('spinal kanal', 150, 852, (z, o) => {
      if (z < 767) {
        const v = nearestVert(z), cd = canalDims(v), ccy = canalCenterY(z, v), L = v.type === 'L';
        o.push({ shape: ell(0, ccy, cd.rx - 0.6, cd.ry - 0.4, 0, 2.2), p: pFat });
        o.push({ shape: ell(0, ccy - (L ? 1.2 : 0), cd.rx - (L ? 2.4 : 1.2), cd.ry - (L ? 1.6 : 0.9)), p: pCsf });
        if (z < 598) {
          const cr = interpTable([[150, 6], [250, 6.4], [290, 5.2], [500, 4.2], [555, 4.6], [585, 3.6], [598, 1.4]], z, 1);
          o.push({ shape: ell(0, ccy - 0.6, cr * (z < 290 ? 1.3 : 1.12), cr), p: pCord });
        }
        if (z > 570)
          // kauda ekuina kökleri: kesenin arkasında
          for (const s of [-1, 1]) for (const [x, y] of [[2.6, 2.6], [5.4, 1.2], [1, 4]]) o.push({ shape: ell(s * x, ccy + y, 0.9, 0.8), p: pSoft });
      } else {
        const a = sacrumAt(z);
        if (!a) return;
        const f = 1 - smooth(772, 850, z);
        o.push({ shape: ell(0, a.yAnt + a.th * 0.74, 4 + 9 * f, 2 + 4.4 * f), p: pFat });
        if (z < 830) o.push({ shape: ell(0, a.yAnt + a.th * 0.74, 1.5 + 6 * f, 1.2 + 3.4 * f), p: pCsf });
      }
    }),
  );
  return out;
}

/** Sakrum + koksiks (pelvis kemikleriyle birlikte boyanır) */
export function sacrum(): Structure[] {
  return [
    structure('sakrum', 765, 905, (z, o) => {
      const a = sacrumAt(z);
      if (!a) return;
      const cy = a.yAnt + a.th / 2;
      o.push({ shape: ell(0, cy, a.hw, a.th / 2, 0, 2.6), p: pCort });
      o.push({ shape: ell(0, cy, a.hw - 1.6, a.th / 2 - 1.6, 0, 2.6), p: pTrab });
      if (Math.abs(z - 795) < 1.5) o.push({ shape: ell(0, cy - 2, 18, 5), p: pDisc });
      if (z > 775 && z < 860) for (const s of [-1, 1]) o.push({ shape: ell(s * (14 + (860 - z) * 0.08), cy, 3.2, a.th * 0.35), p: pSoft });
    }),
  ];
}
