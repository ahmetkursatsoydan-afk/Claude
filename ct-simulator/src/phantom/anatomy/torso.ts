/**
 * Gövdenin serbest biçimli yüzeyleri (mm, 2 mm ızgara): kas fasyası, deri, göğüs kafesinin iç
 * yüzü, kaburgalar ve kostal kıkırdaklar, mediasten, akciğer alanı, diyafram. Her kesitte bir kez
 * hesaplanır; boyama modülleri aynı alanları paylaşır, böylece komşu yapılar birbirine tam oturur.
 */
import type { TubePt } from '../primitives';
import type { PhantomConfig } from '../types';
import { TABLE_TOP_Y } from '../types';
import { bump, clamp, cone, elli, elli2, fieldGrid, hyp, pathNear, pchip, readField, smax, smin, smooth, sup } from '../sdf';
import { HABITUS_FAT, THIGH_KEYS, TORSO_Z0, TORSO_Z1, VERTEBRAE, armPath, legAt, spineY, torsoAt, vert } from './common';
import { HG, headSlice } from './skull';
import { HEART_Z0, HEART_Z1, chambers, epicardium, heartFar, heartSlice, KG } from './heartShape';

/** Gövde ızgarası; orta sütun MID (x = 0) */
export const TG = fieldGrid(-246, 246, -136, 134, 2);
const NX = TG.nx, NY = TG.ny;
export const MID = (NX - 1) / 2;

/** x ≥ 0 yarısında hesaplar, öbür yarıya yansıtır. f'ye |x|, y ve düğüm sırası verilir. */
export function half(f: (ax: number, y: number, i: number) => number, out = new Float32Array(NX * NY)): Float32Array {
  for (let b = 0; b < NY; b++) {
    const y = TG.y0 + b * TG.h, m = b * NX + MID;
    for (let a = 0; a <= MID; a++) {
      const v = f(a * TG.h, y, m + a);
      out[m + a] = v;
      out[m - a] = v;
    }
  }
  return out;
}
export const at = (d: Float32Array, x: number, y: number) => readField(TG, d, x, y);

/* ------------------------------------------------------------------------ */
/* Fasya ve deri                                                              */
/* ------------------------------------------------------------------------ */

export type Arms = PhantomConfig['arms'];

/** Kolun gövde alanından ayrıldığı düzey: kökü bu alanın, gerisi `limbs` içindeki borunun parçasıdır */
export const ARM_SPLIT: Record<Arms, number> = { up: 248.01, down: 372 };
/** Kol kökünün kas yüzeyi, kol borusununkiyle aynı eksen ve kalınlıktadır; böylece ek yeri görünmez */
const armRoot = (arms: Arms, a: number, b: number) => armPath({ arms }).slice(a, b).map(([x, y, z, r]) => [x, y, z, r - 10]);
/** Omuz başı (elipsoit) ve kol kökü */
const SHOULDER: Record<Arms, { cap: number[]; arm: number[][] }> = {
  up: { cap: [136, 39, 305, 60, 39, 37], arm: [[166, 44, 309, 41.5], [153, 57, 268, 34], ...armRoot('up', 1, 3)] },
  down: { cap: [160, 47, 334, 58, 37, 50], arm: [[166.4, 56.6, 324, 32.5], ...armRoot('down', 1, 3)] },
};
/** Kollar yukarıdayken koltuk altının arka kıvrımı: teres major ve latissimus kola doğru yükselir */
const AXILLA = [[160, 50, 316, 150, 60, 350, 31, 20], [150, 60, 350, 145, 65, 388, 20, 11]];
function shoulderAt(z: number, arms: Arms): ((ax: number, y: number) => number) | null {
  if (arms === 'up' ? z < ARM_SPLIT.up || z > 402 : z < 244 || z > ARM_SPLIT.down) return null;
  const { cap: c, arm } = SHOULDER[arms], segs: number[][] = [];
  for (let i = 0; i < arm.length - 1; i++) segs.push([...arm[i].slice(0, 3), ...arm[i + 1].slice(0, 3), arm[i][3], arm[i + 1][3]]);
  // omuz başı kol borusuna karışarak kaybolur; kollar yukarıdayken omuzun altı koltuk altıdır
  const fade = arms === 'up' ? 26 * smooth(276, 250, z) : 26 * smooth(340, ARM_SPLIT.down, z), low = arms === 'up' ? 0.05 * Math.max(0, z - 320) ** 2 : 0, away = 34 * smooth(368, 402, z);
  return (x, y) => {
    let a = 1e9;
    for (const q of segs) a = Math.min(a, cone(x, y, z, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]));
    const d = smin(elli(x, y, z, c[0], c[1], c[2], c[3], c[4], c[5]) + fade, a, 14) + low;
    if (arms === 'up') {
      let f = 1e9;
      for (const q of AXILLA) f = Math.min(f, cone(x, y, z, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]));
      return smin(d, f + away, 12);
    }
    // kollar yandayken trapeziusun boyundan akromiyona inen çizgisi
    return smin(d, cone(x, y, z, 62, 56, 276, 150, 47, 302, 12, 14), 16);
  };
}

/** Yüzeyel fasya (kasların dış sınırı); vücut yapısından bağımsız. Boyundan kasığa. */
function fascia(z: number, arms: Arms): (ax: number, y: number) => number {
  const m = torsoAt(clamp(z, TORSO_Z0, TORSO_Z1), 1)!.muscle;
  const back = 0.75 * smooth(296, 350, z) * (1 - smooth(860, 910, z));
  const nF = m.n - 0.06, nB = m.n + back;
  const pec = 6.5 * bump(z, 388, 46), stern = 2.6 * smooth(330, 362, z) * (1 - smooth(478, 512, z));
  const groove = 4 * smooth(318, 350, z) * (1 - smooth(770, 820, z)), para = 2.6 * smooth(480, 600, z) * (1 - smooth(740, 800, z));
  const lat = 5 * bump(z, 384, 40);
  // boyunda deri altı yağ incedir: kaslar yüzeye yaklaşır
  const slim = 3 * (1 - smooth(262, 285, z));
  const sh = shoulderAt(z, arms), sk = arms === 'up' ? 18 : 18 - 14 * smooth(335, ARM_SPLIT.down, z);
  // uyluk kökleri gövdeyle kaynaşır
  const lg = z > 846 ? legAt(Math.max(THIGH_KEYS[0][0], z))! : null, lr = lg ? lg.r - 18 - 30 * (1 - smooth(846, 916, z)) : 0, lk = 16 - 12 * smooth(925, 968, z);
  return (ax, y) => {
    const dy = y - m.cy;
    let d = z > 958 ? hyp(ax, dy) + 4 * (z - 958) - Math.max(0, m.rx) : sup(ax, dy, m.rx, m.ry, dy > 0 ? nB : nF) - slim;
    if (d > -34 && z < 900) {
      if (dy < 0) d -= pec * bump(ax, 80, 36) * smooth(-10, -45, dy) - stern * bump(ax, 0, 15) * smooth(-40, -70, dy);
      else d += groove * bump(ax, 0, 10) * smooth(40, 80, dy) - para * bump(ax, 34, 20) * smooth(40, 80, dy);
      if (ax > 96) d -= lat * smooth(96, 132, ax) * bump(dy, 26, 36);
    }
    if (sh) d = smin(d, sh(ax, y), sk);
    if (lg) d = smin(d, hyp(ax - lg.cx, y - lg.cy) - lr, lk);
    return d;
  };
}

/** Deri altı yağ kalınlığı (orta yapı): ön, yan, arka değerlerinin yüzey yönüne göre karışımı */
const FAT = pchip([
  [205, 2.5, 4, 4],
  [262, 2.5, 4.5, 4.5],
  [285, 6, 9, 8],
  [300, 8, 12, 8],
  [330, 9, 13, 8],
  [400, 9, 14, 8],
  [480, 13, 18, 9],
  [560, 20, 22, 11],
  [640, 24, 27, 13],
  [720, 24, 28, 14],
  [780, 24, 27, 16],
  [860, 22, 26, 18],
  [900, 20, 23, 17.6],
  [940, 18, 19.5, 17],
  [972, 16.5, 16.5, 16.5],
  [1104, 13.9, 13.9, 13.9],
]);

/* ------------------------------------------------------------------------ */
/* Göğüs kafesi                                                               */
/* ------------------------------------------------------------------------ */

/** Plevra yüzeyi: [z, yarı en, ön y, arka y, merkez y]; 600'ün altında karın duvarının iç yüzü */
const CAGE = pchip([
  [284, 28, 34, 58, 45],
  [290, 45, 20, 66, 43],
  [300, 63, 1, 74, 37],
  [315, 83, -23, 80, 30],
  [335, 101, -45, 84, 21],
  [360, 115, -59, 87, 14],
  [400, 126, -69, 88, 9],
  [450, 129, -73, 89, 6],
  [500, 124, -69, 88, 6],
  [560, 117, -62, 85, 8],
  [600, 111, -57, 82, 9],
  [650, 107, -54, 79, 10],
  [700, 109, -55, 77, 10],
  [760, 112, -58, 80, 10],
  [790, 103, -58, 85, 11],
  [820, 80, -57, 90, 14],
  [850, 62, -54, 94, 18],
  [880, 54, -48, 97, 22],
  [925, 30, -20, 80, 28],
  [940, 10, 8, 52, 28],
]);
/** Karın/leğen boşluğunun alt ucu */
export const CAVITY_Z1 = 938;
/** Arka iç oluk: omurganın yanında iç yüz öne gelir [z, derinlik, x0, x1] */
const GUTTER = pchip([
  [290, 5, 6, 40],
  [400, 9, 8, 50],
  [560, 9, 8, 52],
  [625, 17, 36, 72],
  [700, 20, 42, 78],
  [780, 10, 30, 70],
  [840, 0, 20, 60],
]);
export function cage(z: number): (ax: number, y: number) => number {
  const rx = CAGE(z, 1), yF = CAGE(z, 2), yB = CAGE(z, 3), cy = CAGE(z, 4);
  const g = GUTTER(z, 1), g0 = GUTTER(z, 2), g1 = GUTTER(z, 3);
  const nF = 2.05 + 0.25 * smooth(520, 620, z), nB = 2.7;
  return (ax, y) => {
    const dy = y - cy;
    const d = dy > 0 ? sup(ax, dy, rx, yB - cy, nB) : sup(ax, dy, rx, cy - yF, nF);
    return dy > 0 && g > 0 ? d + g * (1 - smooth(g0, g1, ax)) * smooth(4, 40, dy) : d;
  };
}
export const cageCy = (z: number) => CAGE(z, 4);
/** Kafesin yüzeyinde (dışa `off` mm) φ açısındaki nokta; φ = 0 arka orta hat, 180 ön */
export function cagePoint(z: number, phi: number, off = 0): [number, number] {
  const c = cage(z), cy = CAGE(z, 4), s = Math.sin(phi), k = Math.cos(phi);
  let a = 0, b = 190;
  for (let i = 0; i < 26; i++) {
    const m = (a + b) / 2;
    if (c(m * s, cy + m * k) < off) a = m;
    else b = m;
  }
  return [a * s, cy + a * k];
}

/* Kaburgalar: kafes yüzeyinde φ açısına göre yükseklik eğrisi */
const DROP = [0, 32, 50, 67, 80, 94, 98, 104, 106, 100, 88, 60, 38];
const PHI_END = [0, 146, 140, 134, 131, 128, 123, 116, 108, 100, 92, 70, 46];
/** Kıkırdağın sternumda (8–10. kaburgada bir üstteki kıkırdakta) bittiği yer: [φ, z] */
const CART: ([number, number] | null)[] = [null, [166, 329], [167, 360], [168, 382], [168, 404], [168, 426], [167, 446], [164, 463], [150, 488], [138, 512], [122, 540], null, null];
const PHI0 = 15;
export interface RibCurve {
  i: number;
  /** derece başına z; kıkırdak ucundan sonra NaN */
  z: Float32Array;
  end: number;
  cart: number;
  lo: number;
  hi: number;
  /** yarı yükseklik, yarı kalınlık, yüzeyden uzaklık */
  H: number;
  T: number;
  c: number;
  head: number[];
}
export const RIBS: RibCurve[] = [];
for (let i = 1; i <= 12; i++) {
  const v = vert('T' + i), zh = v.zTop + 2, end = PHI_END[i], ct = CART[i];
  const z = new Float32Array(182).fill(NaN);
  let lo = 1e9, hi = -1e9;
  const last = ct ? ct[0] : end;
  for (let p = 0; p <= Math.min(181, last + 2); p++) {
    const t = clamp((p - PHI0) / (end - PHI0), 0, 1);
    let q = zh + 3 + DROP[i] * Math.pow(t, 1.12);
    if (p > end && ct) {
      const u = clamp((p - end) / (ct[0] - end), 0, 1);
      q += (ct[1] - q) * (u * u * (3 - 2 * u) * 0.6 + 0.4 * Math.pow(u, 1.4));
    }
    z[p] = q;
    lo = Math.min(lo, q);
    hi = Math.max(hi, q);
  }
  const [H, T, c] = i === 1 ? [3.1, 7, 7.6] : i === 2 ? [5, 4.6, 5.4] : i === 10 ? [6, 3.4, 4.4] : i === 11 ? [5.2, 3.2, 4.2] : i === 12 ? [4.4, 2.9, 4] : [6.6, 3.6, 4.6];
  // baş ve boyun: omur gövdesinin yanından kafes yüzeyine
  const p0 = cagePoint(zh + 3, ((PHI0 + 4) * Math.PI) / 180, c);
  const sy = spineY(zh);
  RIBS.push({ i, z, end, cart: last, lo: lo - H - 1, hi: hi + H + 1, H, T, c, head: [v.rx + 1.5, sy + 4.5, zh, p0[0], p0[1], zh + 3.4, 3.9, 3.5] });
}
/** Kaburga eğrisinin φ (derece) açısındaki yüksekliği */
export const ribZ = (i: number, phi: number) => {
  const r = RIBS[i - 1], p = clamp(phi, 0, r.cart), a = Math.min(r.cart - 1, p | 0);
  return r.z[a] + (r.z[a + 1] - r.z[a]) * (p - a);
};

/* ------------------------------------------------------------------------ */
/* Damarlar ve hava yolları (mediastenin iskeleti)                             */
/* ------------------------------------------------------------------------ */

export const AORTA: TubePt[] = [
  [5, -13, 436, 15.5],
  [-1, -18, 420, 15.6],
  [-7, -21, 400, 15.4],
  [-9, -19, 378, 15.2],
  [-6, -13, 361, 14.4],
  [1, -4, 350, 13.6],
  [11, 9, 345.5, 13],
  [20, 24, 349, 12.6],
  [25, 37, 361, 12.4],
  [25.5, 43, 380, 12.2],
  [25, 45, 405, 12],
  [23.5, 45.5, 440, 11.8],
  [20.5, 43.5, 480, 11.4],
  [15, 39, 515, 11],
  [9.5, 32, 550, 10.7],
  [6, 23.5, 590, 10.4],
  [4.5, 15.5, 640, 10],
  [3.5, 11.5, 690, 9.2],
  [2, 11.5, 708, 8.6],
];
export const TRUNK: TubePt[] = [[17, -46, 426, 13.4], [19, -40, 412, 13.8], [19, -28, 399, 13.8], [16, -13, 391, 13]];
export const LPA: TubePt[] = [[16, -13, 391, 12], [28, 2, 386, 11.4], [41, 17, 385, 10.4], [50, 27, 392, 9.4], [53, 33, 406, 8.4], [55, 37, 424, 7]];
export const RPA: TubePt[] = [[15, -12, 392, 12], [2, 0, 395, 11.4], [-14, 7, 398, 10.8], [-32, 12, 401, 10], [-45, 17, 406, 8.8], [-52, 25, 420, 7.4], [-55, 32, 436, 6]];
export const SVC: TubePt[] = [[-27, -17, 322, 8.4], [-30, -14, 345, 9], [-32.5, -10, 375, 9.6], [-33.5, -8, 405, 10], [-33, -8, 428, 10.4]];
export const TRACHEA: TubePt[] = [[0, -9, 260, 8.2], [0, -7.6, 270, 8.8], [0, -5, 280, 9], [0, 5, 300, 9.4], [0.5, 15, 325, 9.4], [1.5, 22, 350, 9.2], [2, 27, 371, 9]];
export const RMB: TubePt[] = [[2, 27, 371, 8.2], [-11, 31, 379, 7.8], [-25, 31, 387, 7.4], [-34, 28, 398, 6], [-38, 29, 416, 5.4]];
export const LMB: TubePt[] = [[2, 27, 371, 8], [15, 31, 381, 7], [29, 31, 391, 6.6], [40, 29, 401, 6], [47, 34, 416, 4.8]];
export const ESO: TubePt[] = [[0, 10, 252, 4.6], [1, 14, 265, 5.2], [2, 19, 280, 5.6], [4, 26, 305, 5.8], [7, 33, 335, 6], [9, 37.5, 365, 6.2], [7, 38.5, 400, 6.4], [6, 38.5, 440, 6.6], [8, 37, 475, 6.8], [15, 31, 505, 7], [27, 23, 528, 7.4], [38, 15, 546, 8]];
export const AZYGOS: TubePt[] = [[-7, 38, 570, 3], [-9, 43, 520, 3.4], [-9, 43.5, 460, 3.8], [-10, 42, 400, 4.2], [-14, 35, 383, 4.4], [-25, 21, 374, 4.6], [-31, 0, 373, 4.6]];
export const IVC: TubePt[] = [[-29, 3, 474, 11.5], [-28, 14, 494, 11.8], [-26, 21, 520, 11.8], [-24, 23, 555, 11.4], [-22, 20.5, 590, 11.2], [-20, 17, 625, 11], [-18, 14.5, 655, 10.6], [-14, 14, 690, 10], [-7, 15, 712, 9.4]];

const MED: [TubePt[], number][] = [
  [AORTA, 2.6],
  [TRUNK, 3],
  [LPA, 1.8],
  [RPA, 1.8],
  [SVC, 2],
  [TRACHEA, 3.6],
  [RMB, 2.6],
  [LMB, 2.6],
  [ESO, 2.4],
  [AZYGOS, 1.8],
  // boyun kökündeki damarlar
  [[[-24, -14, 318, 14], [-24, 2, 300, 15], [-26, 14, 284, 14]], 0],
  [[[20, -8, 330, 12], [24, 6, 304, 14], [26, 14, 284, 14]], 0],
  // orta mediastenin yağı: damarlar ve hava yolu arasını doldurur
  [[[2, 0, 300, 18], [0, 4, 335, 22], [2, 8, 372, 24], [4, 14, 400, 24], [4, 16, 424, 22]], 0],
  // aortopulmoner pencere ve hilus yağı
  [[[30, 6, 370, 9], [34, 18, 392, 9]], 0],
  [[[-34, 16, 392, 9], [-38, 22, 420, 9]], 0],
  // karaciğer üstü alt ana toplardamar ve kalp-diyafram açılarındaki yağ
  [[[-28, 4, 480, 14], [-27, 16, 500, 14]], 0],
  [[[-14, -55, 484, 9], [-20, -60, 500, 5]], 0],
  [[[52, -55, 492, 10], [46, -60, 506, 5]], 0],
];

/** Mediasten (akciğerlerin arasındaki dolu bölge): z kesiti için düzlem fonksiyonu */
export function mediastinum(z: number): (x: number, y: number) => number {
  const segs: number[][] = [];
  for (const [p, g] of MED) for (const s of pathNear(p, z, g + 14)) segs.push([...s, g]);
  const vb = nearVert(z), sy = spineY(z);
  const yF = CAGE(z, 2);
  const thy = smooth(296, 312, z) * (1 - smooth(428, 452, z));
  const useHeart = z > HEART_Z0 - 14 && z < HEART_Z1 + 6;
  const hs = useHeart ? heartSlice(z) : null;
  return (x, y) => {
    const ax = Math.abs(x);
    // omurga ve kaburga boyunları
    let d = elli2(ax, y, 0, sy + 7, vb.rx + 5, vb.ry + 15);
    for (const s of segs) {
      const c = cone(x, y, z, s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]) - s[8];
      if (c < d + 9) d = smin(d, c, 9);
    }
    if (hs) {
      const e = x > KG.x0 && x < KG.x0 + (KG.nx - 1) * KG.h && y > KG.y0 && y < KG.y0 + (KG.ny - 1) * KG.h ? readField(KG, hs.epi, x, y) : heartFar(x, y, z);
      d = smin(d, e - 3.4, 9);
    }
    // ön mediasten (yağlı timus): göğüs kemiğinin arkasında geniş, geriye doğru incelir
    if (thy > 0 && y < 20) {
      const w = 7 + 17 * Math.exp(-Math.max(0, y - yF) / 15);
      d = smin(d, smax(Math.abs(x - 1.5) * 0.92 - w * thy, y - 12, 10), 9);
    }
    return d;
  };
}
const nearVert = (z: number) => {
  let b = VERTEBRAE[0], m = 1e9;
  for (const v of VERTEBRAE) {
    const q = Math.abs(z - v.zTop - v.h / 2);
    if (q < m) {
      m = q;
      b = v;
    }
  }
  return b;
};

/* ------------------------------------------------------------------------ */
/* Diyafram                                                                   */
/* ------------------------------------------------------------------------ */

/** Diyaframın yüksekliği: `rho` göğüs duvarına uzaklık (içeride negatif). */
export function diaphragmZ(x: number, y: number, rho: number, cy: number): number {
  const top = 497 + 14 * smooth(-40, 26, x) + 0.0011 * (y + 6) * (y + 6);
  const r = hyp(x, y - cy) + 1e-6, c = (y - cy) / r;
  const zw = 577 + (c > 0 ? 21 : 44) * c;
  const p = clamp(-rho / 80, 0, 1);
  return top + Math.max(0, zw - top) * Math.pow(1 - p, 2.35);
}
/** z kesitinde diyaframın altında kalan bölge (negatif = karın tarafı) */
export function belowDiaphragm(z: number, rho: Float32Array, out: Float32Array): Float32Array {
  const cy = CAGE(z, 4);
  for (let b = 0, i = 0; b < NY; b++) {
    const y = TG.y0 + b * TG.h;
    for (let a = 0; a < NX; a++, i++) {
      const x = TG.x0 + a * TG.h, r = rho[i];
      if (r > 14) {
        out[i] = r;
        continue;
      }
      const p = clamp(-r / 80, 0, 1), D = diaphragmZ(x, y, r, cy);
      // eğim: duvara yakın dik, kubbede yatık
      const s = Math.max(0.5, ((590 - 500) * 2.35 * Math.pow(1 - p, 1.35)) / 80);
      out[i] = Math.max((D - z) / s, r - 1.4);
    }
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Kesit                                                                     */
/* ------------------------------------------------------------------------ */

export interface TorsoSlice {
  z: number;
  arms: Arms;
  /** yüzeyel fasya (içeride negatif) */
  f: Float32Array;
  /** plevra / karın boşluğu iç yüzü */
  r: Float32Array;
  /** kaburga kemiği, kostal kıkırdak ve kaburga numarası */
  bone: Float32Array;
  cart: Float32Array;
  rib: Uint8Array;
  hasRib: boolean;
  /** mediasten (yalnızca göğüste) */
  med: Float32Array | null;
  /** akciğer alanı: kafes eksi mediasten (diyafram ayrıca üstüne boyanır) */
  lung: Float32Array | null;
  /** diyaframın altı */
  below: Float32Array | null;
}

const cache: TorsoSlice[] = [];
export const LUNG_Z0 = 286, LUNG_Z1 = 604, DIA_Z0 = 490;

export function torsoSlice(z: number, arms: Arms): TorsoSlice {
  const hit = cache.find((s) => Math.abs(s.z - z) < 1e-4 && s.arms === arms);
  if (hit) return hit;
  const n = NX * NY;
  const f = half(fascia(z, arms)), r = half(cage(z));
  const bone = new Float32Array(n).fill(20), cart = new Float32Array(n).fill(20), rib = new Uint8Array(n);
  const hasRib = z > 284 && z < 606;
  if (hasRib) ribField(z, r, bone, cart, rib);
  let med: Float32Array | null = null, lung: Float32Array | null = null, below: Float32Array | null = null;
  if (z > LUNG_Z0 && z < LUNG_Z1) {
    med = new Float32Array(n).fill(60);
    lung = new Float32Array(n);
    const m = mediastinum(z);
    for (let b = 0, i = 0; b < NY; b++) {
      const y = TG.y0 + b * TG.h;
      for (let a = 0; a < NX; a++, i++) {
        const x = TG.x0 + a * TG.h;
        if (r[i] < 6 && x > -112 && x < 118) med[i] = m(x, y);
        lung[i] = smax(r[i], -med[i], 5);
      }
    }
  }
  if (z > DIA_Z0 && z < 640) below = belowDiaphragm(z, r, new Float32Array(n));
  const s: TorsoSlice = { z, arms, f, r, bone, cart, rib, hasRib, med, lung, below };
  cache.push(s);
  if (cache.length > 16) cache.shift();
  return s;
}

function ribField(z: number, r: Float32Array, bone: Float32Array, cart: Float32Array, who: Uint8Array): void {
  const cy = CAGE(z, 4);
  const act = RIBS.filter((q) => z > q.lo && z < q.hi);
  const heads = RIBS.filter((q) => Math.abs(z - q.head[2] - 2) < 9);
  if (!act.length && !heads.length) return;
  for (let b = 0; b < NY; b++) {
    const y = TG.y0 + b * TG.h, m = b * NX + MID;
    for (let a = 0; a <= MID; a++) {
      const i = m + a, rho = r[i];
      if (rho < -14 || rho > 22) continue;
      const ax = a * TG.h;
      const phi = (Math.atan2(ax, y - cy) * 180) / Math.PI, R = (hyp(ax, y - cy) * Math.PI) / 180;
      let db = 20, dc = 20, w = 0;
      for (const q of act) {
        if (phi > q.cart + 4 || phi < PHI0 - 6) continue;
        const p = clamp(phi, 0, q.cart), k = Math.min(q.cart - 1, p | 0);
        const dz1 = q.z[k + 1] - q.z[k], zc = q.z[k] + dz1 * (p - k);
        const sl = dz1 / Math.max(0.4, R), ca = 1 / Math.sqrt(1 + sl * sl);
        const u = (z - zc) * ca, isCart = phi > q.end;
        const H = isCart ? 6.4 : q.H, T = isCart ? Math.min(4.8, q.T + 0.9) : q.T, v = rho - q.c;
        if (Math.abs(u) > H + 9 || Math.abs(v) > T + 8) continue;
        const du = u / H, dv = v / T, k0 = Math.sqrt(du * du + dv * dv), eu = du / H, ev = dv / T, k1 = Math.sqrt(eu * eu + ev * ev) + 1e-9;
        // 3B uzaklık: kesiti yatık geçen uçlarda kenar kendiliğinden kısmi hacimle yumuşar
        const d = (k0 * (k0 - 1)) / k1;
        const e = (phi - q.end) * R, c1 = (phi - q.cart) * R, s0 = (PHI0 - phi) * R;
        const x1 = Math.max(d, e, s0), x2 = Math.max(d, -e, c1);
        if (x1 < db) {
          db = x1;
          w = q.i;
        }
        if (q.cart > q.end && x2 < dc) {
          dc = x2;
          if (x2 < db) w = q.i;
        }
      }
      for (const q of heads) {
        const h = q.head, d = cone(ax, y, z, h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]);
        if (d < db + 3) {
          if (d < db) w = q.i;
          db = smin(db, d, 3);
        }
      }
      bone[i] = bone[m - a] = db;
      cart[i] = cart[m - a] = dc;
      who[i] = who[m - a] = w;
    }
  }
}

export const NAVEL_Z = 692;
/** Deri yüzeyi (vücut yapısı ölçekli); kesit fasya ile aynı çerçevededir, sırt masada düzleşir. */
export function skinField(s: TorsoSlice, habitus: PhantomConfig['habitus'], dy: number): Float32Array {
  const k = HABITUS_FAT[habitus], L = torsoAt(clamp(s.z, TORSO_Z0, TORSO_Z1), 1)!.muscle;
  const fa = FAT(s.z, 1), fl = FAT(s.z, 2), fp = FAT(s.z, 3);
  const back = TABLE_TOP_Y + 2 - dy;
  // kalça yarığı: iki kalçanın derisi orta hatta birbirine yaslanır
  const navel = Math.sqrt(Math.max(0, 1 - ((s.z - NAVEL_Z) / 9) ** 2)), yNavel = L.cy - L.ry - fa * k - 1;
  // çene altı: boyun derisi baş yüzeyiyle kaynaşır
  const hd = s.z < 248 ? headSlice(s.z).skin : null, hOff = 0.5 * Math.max(0, s.z - 222), hk = 1 + 9 * smooth(205, 228, s.z);
  // kasığın altında bu yarık öne doğru uzar ve uyluklar ayrılır
  const depth = 40 * smooth(852, 912, s.z) + 150 * smooth(944, 984, s.z), yBack = L.cy + Math.max(L.ry, 20) + fp * k + 2, yTop = yBack - depth;
  // kollar yandayken kolun derisi altındaki yağ gövdeninkinden incedir
  const arm = shoulderAt(s.z, s.arms), armFat = (s.arms === 'up' ? 8 : Math.min(8, fl)) * k + 2;
  return half((ax, y, i) => {
    let d = s.f[i];
    if (depth > 1 && ax < 24) {
      const c = y > yTop ? ax - 0.5 - 0.12 * Math.max(0, Math.min(y - yTop, y - yBack + 40)) : hyp(ax, y - yTop) - 0.5;
      const nx = ax / L.rx / L.rx, ny = (y - L.cy) / L.ry / L.ry, q = nx * nx + ny * ny + 1e-9, wy = (ny * ny) / q;
      d = smax(d - ((fl * (1 - wy) + (ny < 0 ? fa : fp) * wy) * k + 2), y - back, 7);
      return smax(d, -c, 5);
    }
    if (hd) {
      const t = readField(HG, hd, ax, y) + hOff - (k - 1) * 3.4;
      const wy = clamp((y - L.cy) / L.ry, -1, 1) ** 2;
      return smin(d - (fl * (1 - wy) + (y < L.cy ? fa : fp) * wy) * k - 2, t, hk);
    }
    if (d > 70 || d < -20) return d;
    const nx = ax / L.rx / L.rx, ny = (y - L.cy) / L.ry / L.ry, q = nx * nx + ny * ny + 1e-9;
    const wy = (ny * ny) / q;
    let t = (fl * (1 - wy) + (ny < 0 ? fa : fp) * wy) * k + 2;
    if (arm && ax > 60) t += (armFat - t) * (1 - smooth(0.5, 8, arm(ax, y) - d));
    const v = smax(d - t, y - back, 7);
    if (navel <= 0 || ax > 22 || y > 0) return v;
    // göbek çukuru
    return smax(v, -hyp((ax / (5.4 * navel)) * 5, ((y - yNavel) / (0.42 * fa * k + 3)) * 5) + 5, 3);
  });
}

/** 3B noktada akciğer mi? (damar ağacı için, plevradan `m` mm içeride) */
export function lungSampler(): (x: number, y: number, z: number) => number {
  const slices = new Map<number, { c: (ax: number, y: number) => number; m: (x: number, y: number) => number }>();
  return (x, y, z) => {
    const k = Math.round(z / 6) * 6;
    let q = slices.get(k);
    if (!q) slices.set(k, (q = { c: cage(k), m: mediastinum(k) }));
    const c = q.c(Math.abs(x), y);
    if (c > 0) return c;
    let d = Math.max(c, -q.m(x, y));
    if (z > DIA_Z0 - 10) d = Math.max(d, (z - diaphragmZ(x, y, c, CAGE(z, 4))) * 0.7);
    return d;
  };
}
void chambers;
void epicardium;
