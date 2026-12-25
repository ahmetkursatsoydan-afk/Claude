/**
 * Alt yüz ve üst boyun: çiğneme ve ense kasları, tükürük bezleri, çene kemiği, dişler, dil, damak
 * ve yutak. Yüzeyler kesit başına işaretli uzaklık alanlarıdır; kas tabloları 205. kesitte gövde
 * kaslarıyla (`muscleTables`) aynı yere gelir.
 */
import { valueNoise3 } from '../../sim/noise3';
import { ell, props, smoothPath, structure, tube, type TubePt } from '../primitives';
import { clamp, cone, elli, elli2, fieldGrid, fieldShape, hyp, mirrored, packMuscles, pchip, smax, smin, smooth, sup, tabSeed, type SliceSeed } from '../sdf';
import type { Paint, PaintProps, PhantomConfig, Structure } from '../types';
import { HG, maxSinus, nasal, type HeadSlice } from './skull';

/* ------------------------------------------------------------------------ */
/* Kaslar ve kulak altı bezi (deriyle birlikte, kemikten önce boyanır)         */
/* ------------------------------------------------------------------------ */

const cones = (name: string, z0: number, z1: number, segs: number[][]): SliceSeed => ({
  name, z0, z1,
  at: (z) => (x, y) => {
    let d = 20;
    for (const q of segs) d = Math.min(d, cone(x, y, z, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]));
    return d;
  },
});

const MUSCLES: SliceSeed[] = [
  /* çiğneme kasları */
  tabSeed('masseter (çiğneme kası)', [[137, 63.5, -20, 2, 11, -3], [146, 62.5, -21, 4.6, 15.5, -4], [158, 60, -20, 6, 18.5, -5], [172, 57.5, -18, 6.8, 18, -6], [185, 55, -15, 6.4, 15, -7], [196, 52, -12, 3.6, 9, -8]]),
  cones('lateral pterigoid kas', 128, 160, [[27, -13, 149, 46, 7, 141, 8.5, 5], [25, -16, 139, 45, 8, 138, 5.5, 4]]),
  tabSeed('medial pterigoid kas', [[143, 16, -10, 1.8, 4, 0], [152, 19, -10, 4.4, 7, -14], [162, 28, -9.5, 6.4, 11, -20], [172, 35, -8, 6.8, 12.5, -16], [184, 39.5, -7, 6, 12, -12], [197, 43, -6, 2.4, 6, -8]]),
  tabSeed('damak kasları (veli palatini)', [[136, 20, -3, 2.4, 5, -20], [148, 17.5, -4, 3, 6, -12], [161, 14.5, -6, 2, 4, 0]]),
  /* boyun yanı ve ense */
  tabSeed('sternokleidomastoid', [[144, 65, 46, 2, 7, 0], [158, 60, 45, 5, 12.5, 3], [172, 55.5, 41, 6.4, 14, 7], [188, 52.5, 31, 6.8, 14.5, 17], [203, 49.5, 20, 6.6, 14, 24], [210, 48.2, 17, 6.6, 14, 26]]),
  tabSeed('trapezius', [[144, 7, 95, 6, 1.4, 0], [160, 10, 87.5, 9, 2, -5], [175, 12, 84.5, 12, 2.5, -7], [190, 14, 82.5, 15, 2.9, -9], [210, 17, 80.8, 18, 3.4, -12]]),
  tabSeed('splenius kapitis', [[148, 50, 62, 8, 2.4, -56], [160, 46, 67, 17, 4.2, -52], [172, 40, 69, 20, 5.4, -46], [188, 33, 69.5, 20, 5.8, -38], [203, 27.5, 69.5, 18.5, 5.8, -30], [210, 27.5, 70, 18.5, 5.8, -30]]),
  tabSeed('semispinalis kapitis', [[146, 18, 87, 9, 3, -26], [158, 17, 81, 12.5, 7, -20], [172, 15.5, 73.5, 14, 10.4, -14], [188, 14.5, 66.5, 13.4, 10.6, -10], [203, 13.5, 63, 12, 10, -8], [210, 13.5, 63.2, 12, 10.2, -8]]),
  tabSeed('longissimus kapitis', [[150, 52, 53, 2.6, 5, -20], [166, 47, 53, 4.4, 8, -26], [184, 40, 54, 4.6, 8.4, -30], [203, 34, 56, 3, 6, -30], [214, 33, 57, 2, 4, -30]]),
  tabSeed('levator skapula', [[168, 37, 37, 3, 4.4, 0], [182, 38.5, 40.5, 6.4, 8.6, -12], [203, 38, 44, 7.2, 10.4, -20], [210, 38.5, 44.6, 7.2, 10.5, -21]]),
  tabSeed('longus kapitis', [[148, 6, 13, 4.5, 3, 6], [160, 9, 13.5, 7, 4.4, 10], [178, 12, 16.5, 8, 4.8, 16], [196, 15, 20, 7.4, 4.4, 20], [214, 18, 24, 4, 3, 22]]),
  tabSeed('longus kolli', [[170, 4.5, 19, 4, 2.4, 8], [203, 9, 21.5, 7.5, 3.6, 12], [210, 9, 21.8, 7.4, 3.6, 12]]),
  tabSeed('skalen kaslar', [[192, 25, 26, 2.6, 3.4, 0], [208, 27, 28, 5, 6, 0]]),
  tabSeed('derin ense kasları (multifidus)', [[183, 9, 52, 5, 4, 0], [203, 13, 50, 10.4, 6.6, 0], [210, 13, 50.3, 10.6, 6.8, 0]]),
  cones('oblikus kapitis inferior', 165, 192, [[35, 36, 171, 6, 57, 183, 4.6, 6]]),
  cones('oblikus kapitis superior', 146, 176, [[37, 38, 168, 30, 66, 153, 4, 5.6]]),
  cones('rektus kapitis posterior', 148, 192, [[4, 60, 185, 18, 73, 158, 4, 6.6], [3, 55, 170, 7, 69, 158, 3.2, 4.4]]),
];

const pMuscle = props('muscle', { comp: 'muscle', label: 'boyun kasları', tex: { kind: 'marble', amp: 0.045, scale: 3.2, seed: 91 } });
const pParotid = props('breast', { comp: 'gland', compScale: 0.7, label: 'parotis (kulak altı tükürük bezi)', tex: { kind: 'marble', amp: 0.07, scale: 2.2, seed: 95 } });
const pThin = props('muscle', { comp: 'muscle', label: 'yüz kasları' });
const pLip = props('muscle', { comp: 'muscle', label: 'dudak kası (orbikularis oris)', tex: { kind: 'marble', amp: 0.05, scale: 2.4, seed: 90 } });

/** `baş derisi` yapısının içinden çağrılır; deri ve deri altı yağı önceden boyanmıştır. */
export function jawSoft(z: number, s: HeadSlice, o: Paint[]): void {
  if (z < 118 || z > 212) return;
  const put = (f: (ax: number, y: number, i: number) => number, p: PaintProps) => {
    const shape = fieldShape(HG, mirrored(HG, f));
    if (shape) o.push({ shape, p });
  };
  // kulak altı bezi: ramusun arkasını doldurur, çiğneme kasının üstüne ve SKM'nin önüne taşar
  if (z > 136 && z < 203)
    put((x, y, i) => {
      if (x < 34 || y < -26 || y > 42) return 20;
      let d = smin(elli(x, y, z, 59, 11, 164, 9.5, 18, 27), elli(x, y, z, 64, -6, 157, 4.6, 15, 13), 6);
      d = smin(smin(d, elli(x, y, z, 47, 12, 165, 9, 8, 19), 6), elli(x, y, z, 55, 15, 187, 8, 11, 15), 6);
      return smax(d + 1.4 * (valueNoise3(x / 5 + 40, y / 5 + 40, z / 5 + 40, 94) - 0.5), s.skin[i] + 4.2, 2.5);
    }, pParotid);
  const pack = packMuscles(HG, z, (_x, y, i) => s.skin[i] + 5 + 2.6 * smooth(35, 80, y), MUSCLES, 1.3, 1.5);
  if (pack.shape) o.push({ shape: pack.shape, p: pMuscle, pickName: pack.nameAt });
  // mimik kasları ve platisma: deriye koşut ince tabaka
  put((x, y, i) => Math.max(Math.abs(s.skin[i] + 6.4) - 0.85, y + 42 - 60 * smooth(182, 196, z), Math.abs(z - 168) - 46, x < 6 ? 6 - x : -1), pThin);
  // dudaklar
  if (z > 160 && z < 197) {
    const e = 1.6 * Math.max(0, Math.abs(z - 177) - 13);
    put((x, y, i) => smax(smax(s.skin[i] + 2.6, y + 74 - 0.012 * x * x + e, 3), x - 27, 5), pLip);
  }
}

/* ------------------------------------------------------------------------ */
/* Diş kavisleri                                                              */
/* ------------------------------------------------------------------------ */

type P2 = [number, number];
/** Üst ve alt diş dizisinin merkez çizgisi, alt çene gövdesinin alt kenarı (orta hattan arkaya) */
const UP: P2[] = [[0, -76], [8, -75], [15.5, -71], [21, -64.5], [24.5, -57], [27, -49], [29, -40], [30.5, -30], [31.5, -22]];
const LOW: P2[] = [[0, -73], [6.5, -72], [13, -68.5], [18.5, -62.5], [22.5, -55], [25.5, -47], [28, -38], [31, -29], [36, -20]];
const BASE: P2[] = [[0, -74], [9, -73], [18, -68], [26, -59.5], [33, -49], [38.5, -38], [43, -26], [46.5, -14], [49, -3]];
const mixP = (a: P2[], b: P2[], t: number): P2[] => a.map((p, i) => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]);

let archU = 0;
/** Kavise işaretli uzaklık (içeride negatif); en yakın noktanın sırası `archU`'ya yazılır */
function arch(P: P2[], n = P.length): (ax: number, y: number) => number {
  return (x, y) => {
    let best = 1e9, sg = 1;
    for (let i = 0; i < n - 1; i++) {
      const [ax, ay] = P[i], dx = P[i + 1][0] - ax, dy = P[i + 1][1] - ay;
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      const ex = x - ax - dx * t, ey = y - ay - dy * t, d = ex * ex + ey * ey;
      if (d < best) {
        best = d;
        sg = dx * ey - dy * ex > 0 ? -1 : 1;
        archU = i + t;
      }
    }
    return sg * Math.sqrt(best);
  };
}

/* ------------------------------------------------------------------------ */
/* Yutak                                                                     */
/* ------------------------------------------------------------------------ */

/** Hava yolu: [z, merkez y, yarı en, yarı derinlik] */
const AIRWAY = pchip([[139, -8, 6, 3], [143, -5, 12.4, 6.4], [150, -2.6, 13.4, 7.4], [158, 0, 11.6, 6.8], [165, 2.4, 10.5, 5.8], [171, 2.6, 11.5, 6.2], [179, 1.2, 13, 7.8], [190, 1.6, 13.8, 7.4], [202, 1, 13.8, 7.2], [212, 0, 12.4, 7.2], [222, -0.6, 9, 7.2]]);
/** Yumuşak damak ve küçük dil: [z, merkez y, yarı en, yarı kalınlık] */
const VELUM = pchip([[158, -21, 15, 1.6], [161, -18, 16, 3.2], [165, -13.5, 15.5, 4.2], [169, -9.6, 13, 4.6], [174, -6.6, 8.5, 4.2], [180, -4, 4.4, 3.6], [186, -2.6, 2.4, 2.6], [189, -2.2, 0.6, 0.8]]);

const FG = fieldGrid(-66, 66, -88, 30, 1);
type Fn = (ax: number, y: number) => number;
const layer = (o: Paint[], f: Fn, p: PaintProps, off = 0) => {
  const shape = fieldShape(FG, mirrored(FG, f), off);
  if (shape) o.push({ shape, p });
};

/* ------------------------------------------------------------------------ */
/* Çene kemiği                                                                */
/* ------------------------------------------------------------------------ */

/** Gövdenin alt kenarı (kavis sırasına göre) ve ramusun ön/arka kenarları [z, ön, arka] */
const LOWER = pchip([[0, 214.5], [1, 214], [2, 213], [3, 211.5], [4, 209.5], [5, 207], [6, 204], [7, 199], [8, 191]]);
const RAMUS = pchip([[137, -14.5, 13], [146, -17.5, 11.5], [154, -16.5, 9.5], [163, -16, 8], [172, -18, 6.4], [182, -23, 3.6], [191, -31, -1.5], [199, -40, -10]]);

function mandible(z: number): Fn {
  // arka noktalar alt kenar kavisine daha yukarıda kavuşur (dış oblik sırt)
  const mix: P2[] = LOW.map((p, i) => {
    const k = i / 8, t = smooth(188 - 16 * k * k, 206 - 12 * k, z);
    return [p[0] + (BASE[i][0] - p[0]) * t, p[1] + (BASE[i][1] - p[1]) * t];
  });
  const poly = arch(mix), row = arch(LOW, 8), w = 5.2 + 0.8 * smooth(186, 197, z) - 0.8 * smooth(202, 212, z), chin = 1.6 * smooth(192, 204, z);
  const yF = RAMUS(z, 1), yB = RAMUS(z, 2), k = 0.09 + 0.17 * smooth(166, 196, z), x0 = 50 - 1.6 * smooth(150, 196, z), th = 3.1 + 1 * smooth(168, 192, z), cs = 1 / Math.sqrt(1 + k * k);
  const notch = z < 154 ? 9.6 * Math.sqrt(clamp((154 - z) / 14, 0, 1)) : 0;
  const ca = Math.cos(-0.3), sa = Math.sin(-0.3);
  return (x, y) => {
    let d = 20;
    if (z > 176) {
      const q = Math.abs(poly(x, y)), u = archU, rise = smooth(6, 8, u);
      d = smax(q - w * (1 - 0.3 * rise) - chin * Math.max(0, 1 - u), 187 - 11 * rise - z, 3);
      d = smax(d, (z - LOWER(u)) * 0.9, 4);
      // azı köklerini saran diş yuvası kemiği
      if (z > 185 && z < 204) d = smin(d, smax(Math.abs(row(x, y)) - 4.9 + 0.9 * Math.max(0, z - 196), 187 - z, 2.5), 5);
    }
    if (z < 200 && x > 36) {
      let r = smax(Math.abs(x - x0 - k * (y + 4)) * cs - th, Math.max(yF - y, y - yB), 3.5);
      if (notch > 0) r = smax(r, notch - Math.abs(y + 2), 1.5);
      if (z < 146) {
        const u = (x - 51.5) * ca + (y - 11) * sa, v = (y - 11) * ca - (x - 51.5) * sa;
        r = smin(r, elli(u, v, z, 0, 0, 137, 9.4, 4.3, 5.4), 2);
      }
      d = smin(d, r, 6);
    }
    return d;
  };
}

/* ------------------------------------------------------------------------ */
/* Dişler                                                                    */
/* ------------------------------------------------------------------------ */

type Tooth = [md: number, bl: number, crown: number, root: number, kind: 'i' | 'c' | 'p' | 'm'];
const UPPER_T: Tooth[] = [[8.4, 6.4, 9.6, 13, 'i'], [6.4, 5.8, 8.8, 13, 'i'], [7.5, 7.6, 9.6, 15, 'c'], [6.9, 9, 8, 12, 'p'], [6.7, 9, 7.8, 12, 'p'], [10.3, 11.2, 7.4, 11, 'm'], [9.6, 11, 7, 10.4, 'm']];
const LOWER_T: Tooth[] = [[5.2, 5.8, 8.8, 12.5, 'i'], [5.8, 6, 9, 14, 'i'], [6.8, 7.4, 9.8, 15.5, 'c'], [6.9, 7.4, 8.4, 14, 'p'], [7, 8, 8, 14.5, 'p'], [11, 10.3, 7.6, 13.5, 'm'], [10.4, 10, 7.2, 12.5, 'm']];

interface Placed {
  t: Tooth;
  x: number;
  y: number;
  /** kavise teğet (arkaya doğru) */
  tx: number;
  ty: number;
  occ: number;
}
function place(P: P2[], list: Tooth[], up: boolean): Placed[] {
  let s0 = 0;
  return list.map((t) => {
    let s = s0 + t[0] / 2, i = 0;
    s0 += t[0];
    for (; i < P.length - 2; i++) {
      const l = hyp(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
      if (s <= l) break;
      s -= l;
    }
    const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = hyp(dx, dy), front = t[4] === 'i' || t[4] === 'c';
    return { t, x: P[i][0] + (dx * s) / l, y: P[i][1] + (dy * s) / l, tx: dx / l, ty: dy / l, occ: up ? (front ? 178.6 : 177.3) : front ? 176.8 : 177.6 };
  });
}
const TEETH: [Placed[], boolean][] = [[place(UP, UPPER_T, true), true], [place(LOW, LOWER_T, false), false]];

function teeth(cfg: PhantomConfig): Structure {
  const enamel = props('enamel', { label: 'diş' }), dentin = props('dentin', { label: 'diş' }), pulp = props('softTissue', { label: 'diş özü' });
  const lig = props('softTissue', { label: 'diş' }), amalgam = props('amalgam', { label: 'metal diş dolgusu' });
  return structure('dişler', 150, 203, (z, o) => {
    for (const [row, up] of TEETH)
      for (const q of row) {
        const [md, bl, crown, root, kind] = q.t, h = up ? q.occ - z : z - q.occ;
        if (h <= 0 || h > crown + root) continue;
        const molar = kind === 'm', n = molar ? 3 : kind === 'p' ? 2.6 : 2.25;
        const add = (a: number, b: number, u: number, v: number, p: PaintProps, m = 2) => {
          // a teğet, b dik yönde kayma; içeri = (−ty, tx)
          const x = q.x + a * q.tx - b * q.ty, y = q.y + a * q.ty + b * q.tx, r = Math.atan2(q.ty, q.tx);
          for (const s of [-1, 1]) o.push({ shape: ell(s * x, y, u, v, s * r, m), p });
        };
        if (h < crown) {
          const t = h / crown;
          let u = md / 2, v = bl / 2;
          if (kind === 'i') {
            u *= 1 - 0.22 * t * t;
            v *= 0.32 + 0.68 * Math.pow(t, 0.8);
          } else if (kind === 'c') {
            u *= (0.4 + 0.6 * Math.min(1, 2.4 * t)) * (1 - 0.18 * t * t);
            v *= 0.32 + 0.68 * Math.pow(t, 0.7);
          } else {
            u *= 0.97 - 0.12 * t * t;
            v *= 0.84 + 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.1));
          }
          add(0, 0, u, v, enamel, n);
          const e = 1.25 * (1 - 0.7 * t);
          if (h > (molar || kind === 'p' ? 1.9 : 2.4) && v - e > 0.3) add(0, 0, u - e, v - e, dentin, n);
          if (t > 0.45) add(0, 0, u * 0.3, v * 0.3, pulp);
          if (cfg.implant === 'dental' && molar && t > 0.02 && t < 0.92) add(0, 0, md * 0.29, bl * 0.27, amalgam);
          continue;
        }
        const r = (h - crown) / root, k = 1 - 0.64 * Math.pow(r, 1.7);
        const one = (a: number, b: number, u: number, v: number) => {
          add(a, b, u * k + 0.4, v * k + 0.4, lig);
          add(a, b, u * k, v * k, dentin);
          if (r < 0.9) add(a, b, 0.5, 0.55, pulp);
        };
        if (!molar || r < 0.17) one(0, 0, md * (molar ? 0.42 : 0.38), bl * 0.44);
        else if (up) {
          one(-0.25 * md, -0.21 * bl, 0.19 * md, 0.19 * bl);
          one(0.25 * md, -0.21 * bl, 0.18 * md, 0.18 * bl);
          one(0, 0.27 * bl, 0.24 * md, 0.19 * bl);
        } else {
          one(-0.26 * md, 0, 0.19 * md, 0.4 * bl);
          one(0.26 * md, 0, 0.19 * md, 0.36 * bl);
        }
      }
  });
}

/* ------------------------------------------------------------------------ */
/* Ağız, yutak, çene (kafatasından sonra boyanır)                              */
/* ------------------------------------------------------------------------ */

/** Damak kubbesinin alt yüzü (mukoza) ve dil sırtı arasındaki ince hava aralığı */
const palateZ = (inner: number, y: number) => 163.3 + 9.5 * Math.pow(1 - clamp((inner - 5) / 18, 0, 1), 1.8) + 2.6 * smooth(-32, -14, y);
const airGap = (x: number, y: number) => 4.2 * clamp(valueNoise3(x / 8 + 40, y / 10 + 40, 3, 88) - 0.44, 0, 0.6) * smooth(-14, -24, y);

export function jaw(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const pMucosa = props('softTissue', { comp: 'gland', compScale: 0.5, label: 'ağız içi doku (diş eti, damak)' });
  const pTongue = props('muscle', { comp: 'muscle', label: 'dil', tex: { kind: 'marble', amp: 0.1, scale: 2.6, seed: 96 } });
  const pGenio = props('muscle', { comp: 'muscle', label: 'dil (genioglossus)', tex: { kind: 'marble', amp: 0.05, scale: 3, seed: 97 } });
  const pSep = props('fat', { label: 'dil', opacity: 0.75 });
  const pGland = props('pancreas', { comp: 'gland', label: 'submandibuler bez (çene altı tükürük bezi)', tex: { kind: 'marble', amp: 0.05, scale: 2.4, seed: 98 } });
  const pSubl = props('pancreas', { comp: 'gland', label: 'dil altı tükürük bezi', tex: { kind: 'marble', amp: 0.09, scale: 2.2, seed: 99 } });
  const pMylo = props('muscle', { comp: 'muscle', label: 'milohiyoid kas (ağız tabanı)' });
  const pBucc = props('muscle', { comp: 'muscle', label: 'yanak kası (bukkinatör)' });
  const pWall = props('softTissue', { comp: 'gland', compScale: 0.5, label: 'farinks duvarı' });
  const pTonsil = props('lymph', { comp: 'gland', compScale: 0.8, label: 'bademcik (tonsil)' });
  const pVelum = props('muscle', { comp: 'muscle', label: 'yumuşak damak' });
  const air = (label: string) => props('air', { label });
  const pBone = props('corticalBone', { label: 'mandibula' }), pMarrow = props('trabecularBone', { label: 'mandibula', tex: { kind: 'trab', amp: 0.6, scale: 1.4, seed: 124 } });
  const pMax = props('corticalBone', { label: 'maksilla (diş yuvaları)' }), pMaxIn = props('trabecularDense', { label: 'maksilla (diş yuvaları)', tex: { kind: 'trab', amp: 0.4, scale: 1.3, seed: 141 } });

  const upper = arch(UP), upperEnd = arch(UP, 8);
  out.push(
    structure('ağız', 158, 217, (z, o) => {
      const mix = z < 177.4 ? UP : mixP(LOW, BASE, smooth(188, 206, z)), low = z < 177.4 ? upper : arch(mix), ridge = z < 177.4 ? upperEnd : arch(mix, 8);
      // kemik damağın altında kalan ağız içi (mukoza); arkada yumuşak damağa yuvarlanır
      const inside: Fn = (x, y) => smax(low(x, y), elli2(x, y, 0, -46, 30, 34), 5);
      if (z > 160 && z < 200) {
        const g = 7.8 - 0.3 * Math.max(0, z - 188) - 2.2 * Math.max(0, 161.6 - z);
        layer(o, (x, y) => (y > -16 ? 20 : Math.abs(ridge(x, y)) - g), pMucosa);
        if (z < 197) layer(o, (x, y) => (y > -22 ? 20 : Math.max(Math.abs(low(x, y) - 10.6) - 1.15, y + 27, -62 - y)), pBucc);
      }
      if (z > 161 && z < 178) layer(o, (x, y) => (y > 0 ? 20 : inside(x, y)), pMucosa);
      // dil: gövde + kök; damağa ve dişlere yaslanır
      if (z > 161)
        layer(o, (x, y) => {
          if (x > 32 || y > 10) return 20;
          let d = smin(elli(x, y, z, 0, -39, 180, 25, 33, 21), elli(x, y, z, 0, -13, 193, 20.5, 16, 20), 9);
          d = smin(d, cone(x, y, z, 4, -63, 204, 5, -34, 199, 4.4, 8), 5);
          const e = low(x, y);
          d = smax(d, e + 6.6 + 0.12 * Math.max(0, z - 187), 4);
          return z > 178 ? d : smax(d, (palateZ(-e, y) + airGap(x, y) - z) * 0.9, 1.5);
        }, pTongue);
      if (z > 168 && z < 207) {
        const e = Math.sqrt(clamp(1 - ((z - 190) / 21) ** 2, 0, 1));
        layer(o, (x, y) => (x > 16 || y > 4 ? 20 : Math.max(elli2(x, y, 5, -36, 4.2 * e + 0.6, 27 * e), low(x, y) + 7.4)), pGenio);
        o.push({ shape: { k: 1, x0: 0, y0: -36 - 24 * e, x1: 0.3, y1: -36 + 20 * e, r: 0.55 }, p: pSep });
      }
      // dil altı bezi: dil kasları ile milohiyoid arasında
      if (z > 187 && z < 206) layer(o, (x, y) => elli((x - 18) * 0.9 + (y + 44) * 0.44, (y + 44) * 0.9 - (x - 18) * 0.44, z, 0, 0, 196.5, 3.6, 14, 7.4), pSubl);
      // milohiyoid: çenenin iç yüzünden orta hatta inen askı; kesitte çeneye koşut iki şerit
      if (z > 195)
        layer(o, (x, y) => {
          if (y > -8 || y < -72 || x > 44) return 20;
          const e = Math.max(0, -low(x, y) - 5), L = x + e + 0.5, t = x / L;
          const sl = (17 * 1.3 * Math.pow(t, 0.3)) / Math.max(8, L);
          return smax(smax(Math.abs(z - 214 + 17 * Math.pow(t, 1.3)) / hyp(1, sl) - 1.4, low(x, y) + 4.4, 1), smax(y + 20 - 0.2 * x, -67 - y, 1), 2);
        }, pMylo);
      // dil ile damak arasında kalan ince, düzensiz hava
      if (z > 161 && z < 176)
        layer(o, (x, y) => {
          if (x > 26 || y > -10 || y < -74) return 20;
          const e = -low(x, y), p = palateZ(e, y), g = airGap(x, y), sl = hyp(1, 0.95 * Math.pow(1 - clamp((e - 5) / 18, 0, 1), 0.8));
          return Math.max((Math.max(p - z, z - p - g) + 0.25) / sl, 6.4 - e, y + 14);
        }, air('ağız boşluğu'));
    }),
  );
  // çene altı tükürük bezi: milohiyoid kasın arka kenarını dolanır
  out.push(
    structure('submandibuler bez', 190, 222, (z, o) => {
      layer(o, (x, y) => (x < 14 || y < -36 || y > 12 ? 20 : smin(elli(x, y, z, 35.5, -11, 207, 8.2, 14, 12), elli(x, y, z, 27, -3.5, 202, 6.4, 7.6, 8), 5) + 1.5 * (valueNoise3(x / 5 + 40, y / 5 + 40, z / 5 + 40, 93) - 0.5)), pGland);
    }),
  );
  out.push(
    structure('farinks', 128, 222, (z, o) => {
      const cy = AIRWAY(z, 1), w = AIRWAY(z, 2), t = AIRWAY(z, 3);
      // dil kökü ve yan duvarlar hava yolunu hafifçe iter: sınır düz bir elips değildir
      const dent = smooth(172, 184, z);
      const main: Fn = (x, y) => sup(x, y - cy - 0.7 * dent * Math.cos(x / 4.6) * smooth(3, -4, y - cy), w, t, 2.5) + 1.7 * (valueNoise3(x / 6 + 40, y / 6 + 40, z / 7 + 40, 92) - 0.5);
      if (z > 138) layer(o, (x, y) => (y > 24 || y < -24 ? 20 : main(x, y) - 3.2 - 1.3 * smooth(-2, 6, y - cy) * smooth(6, 0, x)), pWall);
      layer(o, (x, y) => {
        let d = z > 139 ? main(x, y) : 20;
        // burun boşluğunun arka ağızları ve Rosenmüller çukuru
        if (z < 158) d = smin(d, smax(smax(x - 10.6, Math.abs(y + 17) - 9.5, 4), Math.abs(z - 142.5) - 12.5, 6), 4);
        if (z > 140 && z < 156) d = smin(d, cone(x, y, z, 9, 2.6, 148, 18, 5.2, 148, 2, 1.3) + 0.04 * (z - 148) ** 2, 1.5);
        return d;
      }, air(z < 164 ? 'geniz (nazofarinks)' : 'farinks'));
      // geniz kıkırdağı kabartısı, bademcikler
      if (z > 139 && z < 158) layer(o, (x, y) => elli(x, y, z, 13.6, -3.6, 148.5, 3.4, 4.6, 8.4), props('softTissue', { label: 'geniz duvarı' }));
      if (z > 165 && z < 190) layer(o, (x, y) => elli(x, y, z, 15.6, 1.4, 178, 4.8, 7.4, 11), pTonsil);
      if (z > 158 && z < 189) {
        const vy = VELUM(z, 1), vw = VELUM(z, 2), vt = VELUM(z, 3);
        layer(o, (x, y) => elli2(x, y - 0.012 * x * x, 0, vy, vw, vt), pVelum);
      }
    }),
  );
  // üst çene diş yuvaları
  out.push(
    structure('maksilla (diş yuvaları)', 151, 172, (z, o) => {
      const w = 4.2 + 2 * smooth(152, 163, z) - 1.5 * Math.max(0, z - 167.4);
      if (w < 0.6) return;
      const f: Fn = (x, y) => {
        const d = Math.abs(upperEnd(x, y)) - w - 0.8 * smooth(3.5, 5, archU);
        // kemik damağın yanlardan diş yuvalarına inen kenarı
        const pal = z > 160 ? smax(elli(x, y, z - 0.008 * x * x, 0, -46, 159.6, 28, 31, 1.6), y + 22, 3) : 20;
        return Math.max(smin(d, pal, 2), 1.4 - maxSinus(x, y, z), 1.3 - nasal(x, y, z));
      };
      layer(o, f, pMax);
      layer(o, f, pMaxIn, 1.25);
    }),
  );
  out.push(
    structure('mandibula', 130, 216, (z, o) => {
      const f = mandible(z), t = 1.35 + 0.9 * smooth(184, 198, z);
      const d = mirrored(FG, f), a = fieldShape(FG, d), b = fieldShape(FG, d, t);
      if (a) o.push({ shape: a, p: pBone });
      if (b) o.push({ shape: b, p: pMarrow });
    }),
  );
  // mandibular kanal: çene çıkıntısından küçük azıların altına
  const canal: TubePt[] = [[47.5, -4, 172, 1.9], [46.5, -11, 184, 1.9], [42.5, -25, 197, 1.9], [36, -39, 203, 1.9], [30, -52, 204, 1.9], [30.5, -57.5, 203, 1.8]];
  for (const s of [-1, 1]) out.push(tube('mandibular kanal', smoothPath(canal.map((q): TubePt => [s * q[0], q[1], q[2], q[3]]), 4), props('trabecularDense', { label: 'mandibular kanal' }), { lumen: [props('softTissue', { label: 'mandibular kanal' }), 0.55] }));
  out.push(teeth(cfg));
  return out;
}
