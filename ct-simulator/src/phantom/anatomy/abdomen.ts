/**
 * Batın: karaciğer (fissürler, portal ve hepatik ven ağaçları), safra kesesi ve yolları, dalak,
 * mide, duodenum, pankreas, böbrekler (korteks, medulla piramitleri, sinüs, toplayıcı sistem),
 * böbreküstü bezleri ve splanknik damarlar. Organ yüzeyleri kontur dizilerinden (`loft`) kurulur;
 * diyaframa ve karın duvarına oturur, komşu organların izini taşır.
 */
import { valueNoise3 } from '../../sim/noise3';
import { chain, chainField, loft, polyField, type Chain } from '../loft';
import { axisEllipsoid, ellipsoid, ellipsoidSection, props, smoothPath, structure, tube, tubeTree, type TubePt } from '../primitives';
import { clamp, cone, elli, fieldGrid, fieldShape, hyp, line2, pchip, readField, smax, smin, smooth, type FieldGrid } from '../sdf';
import type { Paint, PaintProps, PhantomConfig, Structure } from '../types';
import { mulberry } from './common';
import { growInto, type Segment } from './lungTree';
import { TG, cage, cageCy, diaphragmZ, torsoSlice } from './torso';

const put = (o: Paint[], g: FieldGrid, d: Float32Array, off: number, p: PaintProps, extra?: Partial<Paint>) => {
  const shape = fieldShape(g, d, off);
  if (shape) o.push({ shape, p, ...extra });
};
/** Gövde ızgarasıyla hizalı alt ızgara */
interface Sub {
  g: FieldGrid;
  a: number;
  b: number;
}
function sub(x0: number, x1: number, y0: number, y1: number): Sub {
  const a = Math.round((x0 - TG.x0) / TG.h), b = Math.round((y0 - TG.y0) / TG.h);
  return { g: fieldGrid(TG.x0 + a * TG.h, x1, TG.y0 + b * TG.h, y1, TG.h), a, b };
}
/** Alt ızgarada gövde alanlarıyla birlikte değerlendirme: r = karın duvarına, w = diyaframa uzaklık */
function overTorso(q: Sub, z: number, arms: PhantomConfig['arms'], f: (x: number, y: number, r: number, w: number, i: number) => number): Float32Array {
  const t = torsoSlice(z, arms), { g } = q, d = new Float32Array(g.nx * g.ny);
  for (let b = 0, i = 0; b < g.ny; b++) {
    let k = (b + q.b) * TG.nx + q.a;
    const y = g.y0 + b * g.h;
    for (let a = 0; a < g.nx; a++, i++, k++) d[i] = f(g.x0 + a * g.h, y, t.r[k], t.below ? t.below[k] : -40, i);
  }
  return d;
}

/* ------------------------------------------------------------------------ */
/* Yollar (barsak yerleşimi bu yolları engel olarak kullanır)                   */
/* ------------------------------------------------------------------------ */

export const STOMACH: TubePt[] = [[50, 30, 523, 24], [54, 23, 539, 28.5], [57, 5, 558, 28], [57, -17, 578, 24.5], [47, -32, 598, 20.5], [29, -37, 612, 18.5], [8, -37, 619, 16.5], [-12, -33, 619, 14.5], [-26, -28, 616, 10]];
export const DUODENUM: TubePt[] = [[-26, -28, 616, 9], [-38, -20, 612, 11], [-46, -8, 621, 11.5], [-48, 4, 641, 12], [-45, 8, 661, 12], [-31, 4, 674, 11], [-8, -8, 677, 9.6], [14, -9, 673, 9.8], [28, -2, 660, 10.4], [32, -5, 646, 10.4], [38, -13, 639, 10]];
export const PANCREAS: TubePt[] = [[-27, 7, 654, 8], [-27, 3, 642, 13.5], [-22, -4, 627, 12.6], [-7, -14, 616, 9.6], [9, -18, 609, 9.2], [26, -11, 603, 9.6], [44, 3, 598, 9.6], [60, 13, 594, 9.4], [76, 23, 590, 7.4]];
const UNCINATE: TubePt[] = [[-22, 4, 646, 9], [-6, 1, 650, 6.4]];
export const SMA: TubePt[] = [[5, 13, 595, 4], [6, 5, 604, 3.9], [7, -3, 620, 3.7], [8.5, -10, 640, 3.5], [10, -19, 668, 3.2], [8, -26, 700, 2.8], [0, -28, 735, 2.3], [-18, -22, 765, 1.8]];
export const SMV: TubePt[] = [[-5, -4, 613, 6.6], [-5, -9, 628, 6], [-4, -14, 645, 5.6], [-2, -21, 668, 5.2], [-2, -28, 700, 4.6], [-8, -29, 735, 3.6], [-24, -22, 765, 2.6]];
export const PORTAL: TubePt[] = [[-5, -4, 613, 6.8], [-12, 0, 604, 6.8], [-23, 5, 597, 6.8], [-34, 7, 591, 6.2]];
/** Böbrek merkezleri (sol, sağ) */
export const KIDNEY: Record<1 | -1, [number, number, number]> = { 1: [62, 35, 612], [-1]: [-62, 39, 627] };
export const GALL = axisEllipsoid([-43, -37, 624], [-0.15, -0.42, 0.9], [29, 13.6, 12.8]);

/* ------------------------------------------------------------------------ */
/* Böbrek geometrisi                                                          */
/* ------------------------------------------------------------------------ */

/** Yerel eksenler: u aşağı (uzun eksen), v hilusa (içe-öne), w öne */
const FRAME = ([1, -1] as const).map((s) => {
  const n = Math.hypot(0.17, 0.2, 0.965), u = [(s * 0.17) / n, -0.2 / n, 0.965 / n];
  let v = [-s * 0.79, -0.61, 0];
  const k = v[0] * u[0] + v[1] * u[1];
  v = v.map((q, i) => q - k * u[i]);
  const vn = hyp(v[0], v[1], v[2]);
  v = v.map((q) => q / vn);
  let w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (w[1] > 0) w = w.map((q) => -q);
  return { s, c: KIDNEY[s], u, v, w };
});
type Frame = (typeof FRAME)[number];
const toWorld = (f: Frame, u: number, v: number, w: number, r: number): TubePt => [0, 1, 2].map((i) => f.c[i] + f.u[i] * u + f.v[i] * v + f.w[i] * w).concat(r) as TubePt;
const kidneyBody = (u: number, v: number, w: number): number => {
  // fasulye: kutuplar hilusa doğru kıvrılır
  const d = elli(u, v - 5.5 * (u / 54) * (u / 54) + 1.5, w, 0, 0, 0, 54, 27.5, 22.5);
  return smax(d, -elli(u, v, w, 1, 29, 0.5, 17, 12, 10), 6);
};
const kidneySinus = (u: number, v: number, w: number) => smin(elli(u, v, w, 1, 7, 0.5, 29, 15.5, 8.6), cone(u, v, w, 1, 12, 0.5, 2, 32, 0.5, 8, 9.5), 6);
/** Piramitler: papilla (sinüs kenarı) → taban; [ucun, tabanın (u, v, w)] */
const PYRAMIDS: number[][] = [];
for (let i = 0; i < 24; i++) {
    const row = i % 3, u0 = -40 + Math.floor(i / 3) * 11.4 + [0, 5.6, 1.4][row], th = [-0.98, 0.02, 0.94][row];
    const k = Math.sqrt(1 - (u0 / 54) ** 2), dv = -Math.cos(th), dw = Math.sin(th);
    const R = k / Math.sqrt((dv / 26) ** 2 + (dw / 22.5) ** 2), rs = 4 + 8 * Math.sqrt(Math.max(0, 1 - (u0 / 31) ** 2));
    const lean = (u0 / 54) * 9, b = Math.max(rs + 3, R - 11);
    PYRAMIDS.push([u0 - lean, 4 + dv * rs, dw * rs, u0 + lean * 0.4, 4 + dv * b, dw * b]);
}

function kidneyFields(f: Frame, z: number) {
  const cz = z - f.c[2];
  if (Math.abs(cz) > 60) return null;
  const cx = f.c[0] + (f.u[0] / f.u[2]) * cz, cy = f.c[1] + (f.u[1] / f.u[2]) * cz;
  const g = fieldGrid(cx - 40, cx + 40, cy - 36, cy + 34, 1.6), n = g.nx * g.ny;
  const kid = new Float32Array(n), sinus = new Float32Array(n), med = new Float32Array(n);
  for (let b = 0, i = 0; b < g.ny; b++) {
    const dy = g.y0 + b * g.h - f.c[1];
    for (let a = 0; a < g.nx; a++, i++) {
      const dx = g.x0 + a * g.h - f.c[0];
      const u = dx * f.u[0] + dy * f.u[1] + cz * f.u[2], v = dx * f.v[0] + dy * f.v[1] + cz * f.v[2], w = dx * f.w[0] + dy * f.w[1] + cz * f.w[2];
      // hafif fetal lobülasyon
      const k = kidneyBody(u, v, w) + 0.5 * Math.cos(u * 0.42) * Math.cos(w * 0.2);
      kid[i] = k;
      sinus[i] = k < 14 ? smax(kidneySinus(u, v, w), v - 30, 4) : 20;
      let m = 20;
      if (k < -4) for (const q of PYRAMIDS) if (Math.abs(u - q[0]) < 26) m = Math.min(m, cone(u, v, w, q[0], q[1], q[2], q[3], q[4], q[5], 1.8, 5.6));
      med[i] = smax(m, k + 6.6, 2);
    }
  }
  return { g, kid, sinus, med };
}
/** Böbreğe (perirenal yağ dahil) 3B uzaklık – barsak yerleşimi ve karaciğer izi için */
export function kidneyAt(x: number, y: number, z: number): number {
  let d = 60;
  for (const f of FRAME) {
    const dx = x - f.c[0], dy = y - f.c[1], dz = z - f.c[2];
    if (Math.abs(dx) > 60) continue;
    d = Math.min(d, kidneyBody(dx * f.u[0] + dy * f.u[1] + dz * f.u[2], dx * f.v[0] + dy * f.v[1] + dz * f.v[2], dx * f.w[0] + dy * f.w[1] + dz * f.w[2]));
  }
  return d;
}

/* ------------------------------------------------------------------------ */
/* Karaciğer                                                                 */
/* ------------------------------------------------------------------------ */

const OUT = [-150, 112, -150, -104, -60, -112];
/**
 * Visseral yüz konturu: sol lob ucu → özofagus/lig. venozum → kaudat → VCI oluğu → böbrek izi →
 * arka duvar. Karın duvarı ve diyafram tarafındaki sınırı gövde alanları çizer.
 */
export const LIVER = loft([
  [506, 14, -100, 10, -60, 8, -36, 6, -18, 4, -4, 2, 6, -2, 16, -8, 30, -14, 44, -26, 62, -44, 104, ...OUT],
  [525, 66, -100, 64, -50, 44, -32, 26, -16, 10, -2, 0, 8, -8, 16, -13, 30, -18, 44, -30, 62, -48, 104, ...OUT],
  [550, 88, -100, 85, -46, 58, -30, 32, -19, 9, -10, 3, 2, -4, 14, -11, 30, -20, 46, -34, 64, -52, 104, ...OUT],
  [575, 82, -100, 77, -46, 54, -29, 30, -22, 7, -14, 4, -1, -5, 11, -14, 29, -27, 46, -46, 62, -66, 104, ...OUT],
  [595, 56, -100, 51, -47, 34, -33, 16, -25, -6, -14, -12, -2, -17, 8, -34, 20, -46, 34, -62, 50, -84, 104, ...OUT],
  [612, 22, -100, 18, -50, 6, -40, -8, -32, -24, -22, -34, -10, -42, 0, -48, 12, -56, 26, -72, 42, -96, 104, ...OUT],
  [630, -16, -100, -20, -50, -28, -42, -36, -31, -47, -19, -53, -8, -58, 3, -63, 14, -70, 26, -82, 40, -104, 104, ...OUT],
  [650, -56, -100, -58, -46, -63, -34, -69, -22, -74, -10, -77, 0, -80, 10, -83, 19, -87, 29, -93, 42, -110, 104, ...OUT],
  [668, -84, -90, -84, -34, -87, -22, -89, -12, -91, -3, -93, 5, -94, 12, -95, 19, -97, 27, -100, 36, -112, 80, ...OUT],
], [10, 13], [10, 13]);

const LIV = sub(-126, 92, -86, 92);
const gall = ellipsoidSection(GALL);
/** Safra kesesine kesit düzleminde yaklaşık uzaklık */
const gallAt = (x: number, y: number, z: number): number => {
  const e = gall.at(z);
  if (!e) return 40;
  const u = ((x - e.cx) * e.c + (y - e.cy) * e.s) / e.rx, v = (-(x - e.cx) * e.s + (y - e.cy) * e.c) / e.ry, q = Math.sqrt(u * u + v * v);
  return (q - 1) * Math.min(e.rx, e.ry);
};
const HILUM = smoothPath([[-10, 0, 606, 7], [-22, 4, 598, 9], [-34, 6, 592, 8], [-46, 6, 589, 5]], 2);

function liverField(z: number, arms: PhantomConfig['arms']): Float32Array | null {
  const k = LIVER.at(z);
  if (!k) return null;
  const poly = polyField(LIV.g, k.p, k.off, 16), near = Math.abs(z - 627) < 62;
  return overTorso(LIV, z, arms, (x, y, r, w, i) => {
    let d = poly[i];
    if (d > 6) return d;
    d = smax(d, r + 2.2, 7);
    d = smax(d, w + 3.4, 4);
    if (d > 5) return d;
    if (near && x < -20 && y > 0) d = smax(d, -(kidneyAt(x, y, z) - 3.6), 7);
    if (x < -20 && y < 0) d = smax(d, -(gallAt(x, y, z) - 0.4), 2.5);
    // lig. teres / falsiform fissürü, lig. venozum fissürü, porta hepatis yağı
    if (z > 552 && z < 612) d = smax(d, -line2(x, y, 9, -72, 7, -30, 1 + 2.4 * smooth(552, 586, z) * (1 - smooth(600, 612, z)), 2.6), 1.6);
    if (z > 536 && z < 586) d = smax(d, -line2(x, y, 6, -23, -3, -3, 1.4, 1.1), 1.4);
    if (z > 578 && z < 612) for (let q = 0; q < HILUM.length - 1; q++) d = smax(d, -cone(x, y, z, HILUM[q][0], HILUM[q][1], HILUM[q][2], HILUM[q + 1][0], HILUM[q + 1][1], HILUM[q + 1][2], HILUM[q][3], HILUM[q + 1][3]), 2.5);
    return d;
  });
}
/** Karaciğer içi nokta kümesi (damar ağaçlarının hedefleri) */
function liverPoints(rnd: () => number, step: number, depth: number): number[][] {
  const g = fieldGrid(-126, 90, -76, 88, 4), out: number[][] = [];
  for (let z = 512; z < 676; z += step) {
    const zz = z + (rnd() - 0.5) * step * 0.5, k = LIVER.at(zz);
    if (!k) continue;
    const d = polyField(g, k.p, k.off, 16), c = cage(zz), cy = cageCy(zz);
    for (let y = -70; y < 84; y += step)
      for (let x = -120; x < 86; x += step) {
        const p = [x + rnd() * step, y + rnd() * step, zz + (rnd() - 0.5) * step];
        if (readField(g, d, p[0], p[1]) > -depth) continue;
        const r = c(Math.abs(p[0]), p[1]);
        if (r > -depth || p[2] < diaphragmZ(p[0], p[1], r, cy) + depth) continue;
        if (kidneyAt(p[0], p[1], p[2]) < depth + 3 || (p[0] < 0 && gallAt(p[0], p[1], p[2]) < depth)) continue;
        // VCI ve porta çevresi
        if (hyp(p[0] + 24, p[1] - 21) < 17 || hyp(p[0] + 30, p[1] - 6, p[2] - 594) < 13) continue;
        out.push(p);
      }
  }
  return out;
}

export function liver(cfg: PhantomConfig): Structure[] {
  const p = props('liver', { comp: 'liver', tex: { kind: 'noise', amp: 0.008, scale: 4.5, seed: 71 } });
  const out: Structure[] = [];
  const SEG = (x: number, y: number, z: number): string => {
    if (x > -20 && y > -8 && x < 8 && z > 530) return 'kaudat lob';
    if (x > 8) return 'karaciğer sol lob';
    if (x > -36 && y < 0) return 'karaciğer segment 4';
    return 'karaciğer sağ lob';
  };
  out.push(
    structure('karaciğer', LIVER.z0, LIVER.z1, (z, o) => {
      const d = liverField(z, cfg.arms);
      if (d) put(o, LIV.g, d, 0, p, { pickName: (x, y) => SEG(x, y, z) });
    }),
  );
  // damar ağaçları: portal ven porta hepatisten, hepatik venler VCI'den yayılır
  const rnd = mulberry(4242);
  const pv = props('blood', { comp: 'portal' }), hv = props('blood', { comp: 'hepaticVein' });
  const P: Segment[] = [], H: Segment[] = [];
  const o1 = { rLeaf: 0.78, rMax: 5.4, maxGen: 9, rMin: 0.6 };
  const pts = liverPoints(rnd, 15.5, 7);
  const right = pts.filter((q) => q[0] < -34), left = pts.filter((q) => q[0] >= -34);
  growInto(rnd, [-38, 7, 590], [-1, 0, -0.1], right, o1, P);
  growInto(rnd, [6, -26, 568], [0.3, -0.7, -0.2], left.filter((q) => q[0] > -30 && q[1] < 0), { ...o1, rMax: 4 }, P);
  const hp = liverPoints(rnd, 17.5, 8);
  const plane = (q: number[]) => q[0] + 30 + 0.42 * (q[1] - 16);
  growInto(rnd, [-34, 18, 514], [-0.85, -0.15, 0.45], hp.filter((q) => plane(q) < -34), { ...o1, rMax: 5 }, H);
  growInto(rnd, [-28, 10, 513], [-0.45, -0.75, 0.45], hp.filter((q) => plane(q) >= -34 && plane(q) < 16), { ...o1, rMax: 4.8 }, H);
  growInto(rnd, [-18, 10, 513], [0.6, -0.65, 0.4], hp.filter((q) => plane(q) >= 16), { ...o1, rMax: 4.2 }, H);
  out.push(tubeTree('hepatik ven', H, hv));
  out.push(tubeTree('portal ven dalı', P, pv));
  out.push(tube('sol portal ven', smoothPath([[-34, 7, 591, 5], [-22, -5, 582, 4.6], [-6, -16, 573, 4.4], [6, -26, 567, 4.6], [8, -36, 570, 3.6]]), pv));
  out.push(tube('ana portal ven', smoothPath(PORTAL), pv));
  out.push(tube('hepatik arter', smoothPath([[6, -2, 584, 2.4], [-6, -8, 592, 2.3], [-16, -8, 598, 2.1], [-24, -4, 595, 1.8], [-34, -1, 588, 1.4]]), props('blood', { comp: 'artery' })));
  // safra kesesi ve ana safra kanalı
  const bile = props('bile'), wall = props('bowelWall', { label: 'safra kesesi duvarı' });
  out.push(ellipsoid('safra kesesi duvarı', GALL, wall));
  out.push(ellipsoid('safra kesesi', { ...GALL, r: [GALL.r[0] - 1.3, GALL.r[1] - 1.3, GALL.r[2] - 1.3] }, bile));
  const cbd = smoothPath([[-39, -25, 602, 3.4], [-33, -14, 596, 2.2], [-27, -6, 597, 2.4], [-24, -4, 608, 2.8], [-26, 2, 624, 2.8], [-31, 7, 640, 2.6], [-39, 8, 652, 2]] as TubePt[]);
  out.push(tube('ana safra kanalı (koledok)', cbd, bile));
  return out;
}

/* ------------------------------------------------------------------------ */
/* Dalak                                                                     */
/* ------------------------------------------------------------------------ */

const SPLEEN = loft([
  [537, 112, 0, 97, 14, 87, 22, 79, 32, 73, 42, 65, 50, 57, 60, 53, 70, 62, 104, 112, 104, 142, 40],
  [560, 124, -18, 104, -10, 94, 6, 85, 20, 77, 34, 66, 44, 52, 54, 43, 70, 48, 104, 112, 104, 142, 40],
  [585, 124, -18, 106, -6, 98, 10, 91, 23, 86, 34, 77, 44, 66, 54, 57, 68, 60, 104, 112, 104, 142, 40],
  [608, 122, 2, 107, 11, 101, 20, 96, 29, 92, 37, 87, 45, 80, 52, 73, 62, 80, 94, 116, 94, 140, 44],
  [622, 122, 18, 108, 22, 103, 28, 100, 33, 97, 38, 93, 43, 89, 48, 85, 54, 92, 72, 114, 74, 132, 46],
], [9, 9], [16, 11]);
const SPL = sub(36, 126, -24, 92);
export function spleen(cfg: PhantomConfig): Structure[] {
  const p = props('spleen', { comp: 'spleen', tex: { kind: 'noise', amp: 0.006, scale: 6, seed: 73 } });
  return [
    structure('dalak', SPLEEN.z0, SPLEEN.z1, (z, o) => {
      const k = SPLEEN.at(z);
      if (!k) return;
      const poly = polyField(SPL.g, k.p, k.off, 14);
      put(o, SPL.g, overTorso(SPL, z, cfg.arms, (_x, _y, r, w, i) => (poly[i] > 6 ? poly[i] : smax(smax(poly[i], r + 2.4, 7), w + 3.6, 5))), 0, p);
    }),
    tube('splenik ven', smoothPath([[86, 30, 583, 3.4], [77, 29, 590, 4], [60, 20, 596, 4.4], [42, 10, 600, 4.6], [22, 0, 606, 4.8], [4, -5, 612, 5.4], [-5, -4, 613, 6.4]]), props('blood', { comp: 'portal' })),
    tube('splenik arter', smoothPath([[6, 1, 583, 2.8], [18, -7, 588, 2.6], [30, -1, 586, 2.5], [40, 7, 590, 2.5], [51, 12, 587, 2.4], [62, 18, 590, 2.3], [74, 24, 585, 2.2], [85, 27, 579, 1.8]]), props('blood', { comp: 'artery' })),
  ];
}

/* ------------------------------------------------------------------------ */
/* İçi boş organlar                                                           */
/* ------------------------------------------------------------------------ */

export interface ViscusOpt {
  wall: PaintProps;
  fluid: PaintProps;
  gas: PaintProps;
  /** duvar kalınlığı (mm) */
  t: number;
  /** duvara eklenen kıvrım kalınlığı */
  fold?: (s: number, x: number, y: number, z: number) => number;
  /** bu y değerinin önünde gaz (null: gaz yok) */
  level: number | null | ((s: number) => number);
  /** alanı kırpan ek yüzey */
  cut?: (x: number, y: number, z: number, d: number) => number;
  h?: number;
}
/** Yol zinciri boyunca duvar + içerik + gaz (hava-sıvı seviyesi) */
export function viscus(name: string, c: Chain, o: ViscusOpt): Structure {
  return structure(name, c.z0, c.z1, (z, out) => {
    const f = chainField(c, z, o.h ?? 1.6, 34);
    if (!f) return;
    const { g, d, s, d2 } = f, n = d.length, lum = new Float32Array(n), air = o.level === null ? null : new Float32Array(n);
    const lv = typeof o.level === 'function' ? o.level : null, l0 = typeof o.level === 'number' ? o.level : 0;
    for (let b = 0, i = 0; b < g.ny; b++) {
      const y = g.y0 + b * g.h;
      for (let a = 0; a < g.nx; a++, i++) {
        if (d[i] > 4) {
          lum[i] = 20;
          if (air) air[i] = 20;
          continue;
        }
        const x = g.x0 + a * g.h;
        if (o.cut) d[i] = o.cut(x, y, z, d[i]);
        // aynı barsağın başka bir ansına yaslanan yüzey: araya ince yağ
        const e = (0.7 - (d2[i] - d[i])) / 2;
        if (e > d[i]) d[i] = e;
        const t = o.t + (o.fold ? o.fold(s[i], x, y, z) : 0);
        lum[i] = d[i] + t;
        if (air) air[i] = Math.max(lum[i], y - (lv ? lv(s[i]) : l0));
      }
    }
    put(out, g, d, 0, o.wall);
    put(out, g, lum, 0, o.fluid);
    if (air) put(out, g, air, 0, o.gas);
  });
}

export function stomachAndDuodenum(cfg: PhantomConfig): Structure[] {
  const wall = props('stomachWall', { comp: 'stomachWall' });
  const gas = props('bowelGas', { label: 'mide gazı' });
  const food = props('bowelFluid', { tex: { kind: 'noise', amp: 0.02, scale: 9, seed: 76 }, label: 'mide içeriği' });
  // mide kıvrımları (rugae)
  const rugae = (_s: number, x: number, y: number, z: number) => {
    const n = Math.abs(valueNoise3(x / 12 + 9, y / 12 + 9, z / 26 + 9, 75) * 2 - 1), t = Math.max(0, 1 - n / 0.42);
    return (y < -24 ? 1.6 : 3) * t * t * (3 - 2 * t);
  };
  const st = chain(smoothPath(STOMACH, 4));
  let last: { z: number; t: ReturnType<typeof torsoSlice>; l: Float32Array | null } | null = null;
  const cut = (x: number, y: number, z: number, d: number) => {
    if (!last || last.z !== z) {
      const k = LIVER.at(z);
      last = { z, t: torsoSlice(z, cfg.arms), l: k && polyField(LIV.g, k.p, k.off, 16) };
    }
    if (last.l && x < 88) d = smax(d, -readField(LIV.g, last.l, x, y) + 1.4, 3);
    d = smax(d, readField(TG, last.t.r, x, y) + 3.4, 5);
    return last.t.below ? smax(d, readField(TG, last.t.below, x, y) + 4.4, 6) : d;
  };
  return [
    viscus('mide', st, { wall, fluid: food, gas, t: 2.6, fold: rugae, level: -27, cut }),
    viscus('duodenum', chain(smoothPath(DUODENUM, 4)), {
      wall: props('bowelWall', { comp: 'bowelWall' }), fluid: props('bowelFluid', { label: 'duodenum içeriği' }), gas: props('bowelGas', { label: 'barsak gazı' }),
      t: 2.2, fold: (s) => 2.6 * Math.max(0, Math.cos((s * Math.PI) / 3.4)) + (Math.sin(s / 13) > 0.2 ? 3 : 0), level: -27,
    }),
  ];
}

/* ------------------------------------------------------------------------ */
/* Pankreas ve splanknik damarlar                                             */
/* ------------------------------------------------------------------------ */

export function pancreas(): Structure[] {
  const p = props('pancreas', { comp: 'pancreas', tex: { kind: 'marble', amp: 0.1, scale: 3, seed: 77 } });
  const c = chain(smoothPath(PANCREAS, 4)), u = chain(smoothPath(UNCINATE, 3));
  const art = props('blood', { comp: 'artery' }), pv = props('blood', { comp: 'portal' }), fat = props('fat', { label: 'damar çevresi yağ' });
  const rim = (p: TubePt[], g: number): TubePt[] => p.map((q) => [q[0], q[1], q[2], q[3] + g]);
  return [
    structure('pankreas', c.z0, c.z1, (z, o) => {
      for (const q of [c, u]) {
        const f = chainField(q, z, 1.6);
        if (!f) continue;
        const { g, d } = f;
        for (let b = 0, i = 0; b < g.ny; b++)
          for (let a = 0; a < g.nx; a++, i++) {
            if (d[i] > 3) continue;
            const x = g.x0 + a * g.h, y = g.y0 + b * g.h;
            // loblu kontur: yağ yarıkları kenardan içeri girer
            const n = valueNoise3(x / 5.2 + 7, y / 5.2 + 7, z / 6 + 7, 78) * 2 - 1;
            d[i] += 1.2 + 2.6 * Math.max(0, n - 0.05) * (1 - smooth(-7, -3, -d[i] - 9)) + 1.1 * n;
          }
        put(o, g, d, 0, p);
      }
    }),
    tube('ana pankreatik kanal', smoothPath([[-30, 8, 646, 1.2], [-20, -3, 628, 1.2], [0, -16, 613, 1.2], [26, -10, 603, 1.1], [60, 9, 592, 0.9]]), props('water')),
    tube('damar çevresi yağ', rim(smoothPath(SMA.slice(1)), 2.6), fat),
    tube('SMV', smoothPath(SMV), pv),
    tube('çölyak trunkus', smoothPath([[6.4, 14, 580, 3.6], [6.6, 6, 582, 3.4], [6, 0, 583, 3.2]]), art),
    tube('sol gastrik arter', smoothPath([[6, 0, 582, 1.8], [12, -8, 570, 1.6], [20, -8, 556, 1.4], [30, 2, 550, 1.1]]), art),
    tube('SMA', smoothPath(SMA), art),
    tube('IMA', smoothPath([[6, 3, 668, 1.9], [13, -1, 688, 1.8], [24, 4, 728, 1.7], [22, 16, 768, 1.5], [10, 40, 800, 1.3]]), art),
    tube('IMV', smoothPath([[14, -4, 612, 2.2], [28, 6, 640, 2], [33, 12, 690, 1.9], [36, 14, 735, 1.7], [28, 20, 776, 1.4]]), pv),
  ];
}

/* ------------------------------------------------------------------------ */
/* Böbrekler ve böbreküstü bezleri                                            */
/* ------------------------------------------------------------------------ */

/** Gerota fasyası: böbreği ve yağını saran ince zar */
export function retroperitoneum(): Structure[] {
  const p = props('softTissue', { opacity: 0.34, label: 'Gerota fasyası' });
  const g0 = sub(24, 112, -8, 84), g1 = sub(-112, -24, -8, 84);
  return FRAME.map((f) => {
    const q = f.s > 0 ? g0 : g1;
    return structure('Gerota fasyası', f.c[2] - 74, f.c[2] + 84, (z, o) => {
      const d = overTorso(q, z, 'up', (x, y, r) => {
        const dz = (z - f.c[2] - 6) / 80, k = Math.sqrt(Math.max(0, 1 - dz * dz));
        const cx = f.c[0] + f.s * 1 + (f.u[0] / f.u[2]) * (z - f.c[2]), cy = f.c[1] + 1 + (f.u[1] / f.u[2]) * (z - f.c[2]);
        const e = elli((x - cx) * 0.96 + f.s * (y - cy) * 0.28, (y - cy) * 0.96 - f.s * (x - cx) * 0.28, 0, 0, 0, 0, 39 * k + 0.1, 32 * k + 0.1, 1);
        return Math.max(Math.abs(e) - 0.45, r + 1.5, f.s * x < 34 ? 34 - f.s * x : -9);
      });
      put(o, q.g, d, 0, p);
    });
  });
}

export function kidneys(): Structure[] {
  const out: Structure[] = [];
  const cortex = props('kidney', { comp: 'kidneyCortex' }), medulla = props('kidneyMedulla', { comp: 'kidneyMedulla' });
  const fat = props('fat', { label: 'renal sinüs yağı' }), urine = props('urine', { comp: 'collecting' });
  const art = props('blood', { comp: 'artery' }), vein = props('blood', { comp: 'renalVein' });
  for (const f of FRAME) {
    const s = f.s, W = (u: number, v: number, w: number, r: number) => toWorld(f, u, v, w, r);
    out.push(
      structure('böbrek', f.c[2] - 58, f.c[2] + 58, (z, o) => {
        const k = kidneyFields(f, z);
        if (!k) return;
        put(o, k.g, k.kid, 0, { ...cortex, label: 'böbrek korteksi' });
        put(o, k.g, k.med, 0, { ...medulla, label: 'böbrek medullası' });
        const lim = k.sinus.map((v, i) => Math.max(v, k.kid[i] - 0.5));
        put(o, k.g, lim, 0, fat);
      }),
    );
    // toplayıcı sistem: kaliksler → pelvis → üreter
    const cal: Segment[] = PYRAMIDS.filter((_, i) => i % 3 !== 1 && (i >> 1) % 2 === (s > 0 ? 0 : 1)).map((q) => ({ gen: 0, pts: [W(q[0] * 0.35, 10, 0, 1.9), W(q[0] * 0.75, 6, q[2] * 0.4, 1.7), W(q[0], q[1] + 0.5, q[2] * 0.9, 2.3)] }));
    out.push(tubeTree('kaliks', cal, urine));
    out.push(tube('renal pelvis', smoothPath([W(-7, 9, -1, 3.4), W(1, 12, -1.5, 5.2), W(8, 19, -2, 5), W(15, 27, -2, 3.4), W(26, 31, -2, 2.2)]), urine));
    const up = W(26, 31, -2, 2.1);
    out.push(tube('üreter', smoothPath([up, [s * 36, 20, 690, 1.9], [s * 37, 13, 735, 1.8], [s * 42, 4, 778, 1.8], [s * 56, 24, 815, 1.8], [s * 46, 24, 848, 1.8], [s * 24, 6, 870, 1.7]]), urine));
    // damarlar: ven önde, arter arkada
    const hv = W(0, 31, 4.5, 4.6), ha = W(-3, 32, -4, 2.5);
    out.push(tube('renal arter', smoothPath(s > 0 ? [[13, 21, 609, 3], [26, 26, 611, 2.8], ha, W(-9, 17, 5, 1.7)] : [[-4, 23, 609, 3], [-20, 33, 613, 2.8], [-34, 33, 619, 2.6], ha, W(-9, 17, 5, 1.7)]), art));
    out.push(tube('renal arter dalı', smoothPath([ha, W(8, 20, -5, 1.7), W(18, 11, -5, 1.2)]), art));
    out.push(tube('renal ven dalı', smoothPath([hv, W(-10, 18, 5, 3), W(-20, 9, 4, 2)]), vein));
    out.push(tube('renal ven dalı', smoothPath([hv, W(9, 17, 5, 3), W(19, 8, 4, 2)]), vein));
    if (s > 0) out.push(tube('sol renal ven', smoothPath([hv, [28, 15, 610, 4.6], [15, 5.6, 611, 3.6], [2, 5, 612, 3.6], [-14, 13, 613, 4.8]]), vein));
    else out.push(tube('sağ renal ven', smoothPath([hv, [-32, 23, 621, 4.8], [-22, 18, 619, 5]]), vein));
  }
  // böbreküstü bezleri: ince uzuvlar (ters V / Y)
  const ap = props('adrenal', { comp: 'adrenal' });
  const L = pchip([[554, 31, 25, 33, 31, 37, 36, 32, 38], [566, 30, 24, 33, 32, 42, 41, 30, 44], [580, 31, 23, 35, 32, 47, 41, 33, 45], [590, 33, 24, 38, 31, 46, 37, 37, 38]]);
  const R = pchip([[544, -29, 38, -31, 43, -33, 47, -35, 49], [556, -29, 36, -33, 44, -37, 53, -42, 50], [570, -30, 36, -35, 45, -40, 56, -47, 52], [580, -32, 38, -36, 45, -40, 51, -45, 50]]);
  const adr = (name: string, f: typeof L, z0: number, z1: number, x0: number, x1: number, y: (q: number[]) => number[][]) => {
    const g = fieldGrid(x0, x1, 14, 66, 1.4);
    return structure(name, z0, z1, (z, o) => {
      const q = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => f(z, i + 1)), segs = y(q), e = Math.sqrt(clamp(Math.min((z - z0) / 6, (z1 - z) / 6), 0, 1));
      const d = new Float32Array(g.nx * g.ny);
      for (let b = 0, i = 0; b < g.ny; b++)
        for (let a = 0; a < g.nx; a++, i++) {
          let v = 20;
          for (const k of segs) v = smin(v, line2(g.x0 + a * g.h, g.y0 + b * g.h, k[0], k[1], k[2], k[3], k[4] * e, k[5] * e), 1.2);
          d[i] = v;
        }
      put(o, g, d, 0, ap);
    });
  };
  out.push(adr('sol adrenal', L, 552, 592, 20, 58, (q) => [[q[0], q[1], q[2], q[3], 2.4, 2.5], [q[2], q[3], q[4], q[5], 2.2, 1.5], [q[2], q[3], q[6], q[7], 2.1, 1.4]]));
  out.push(adr('sağ adrenal', R, 542, 582, -60, -18, (q) => [[q[0], q[1], q[2], q[3], 2.2, 2.3], [q[2], q[3], q[4], q[5], 2.2, 1.4], [q[2], q[3], q[6], q[7], 1.8, 1.2]]));
  return out;
}

export function abdomen(cfg: PhantomConfig): Structure[] {
  return [...stomachAndDuodenum(cfg), ...pancreas(), ...liver(cfg), ...spleen(cfg)];
}
