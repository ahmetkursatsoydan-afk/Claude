/**
 * Ortak anatomik referanslar: omurga seviyeleri, gövde dış hattı ve katmanları,
 * vücut yapısına (habitus) bağlı ölçekleme.
 * Tüm ölçüler mm; z verteksten kaudale, y posteriora, x hastanın soluna pozitif.
 */
import { pchip } from '../sdf';
import type { TubePt } from '../primitives';
import type { PhantomConfig } from '../types';
import { TABLE_TOP_Y } from '../types';

export interface Vertebra {
  name: string;
  zTop: number;
  h: number; // gövde yüksekliği
  disc: number; // alttaki disk
  rx: number;
  ry: number;
  type: 'C' | 'T' | 'L';
}

const V = (name: string, zTop: number, h: number, disc: number, rx: number, ry: number, type: 'C' | 'T' | 'L'): Vertebra => ({ name, zTop, h, disc, rx, ry, type });

export const VERTEBRAE: Vertebra[] = [
  V('C2', 172, 22, 5, 9, 8, 'C'),
  V('C3', 199, 13, 5, 9, 8, 'C'),
  V('C4', 217, 13, 5, 9.5, 8, 'C'),
  V('C5', 235, 13, 5, 10, 8, 'C'),
  V('C6', 253, 13, 5, 10.5, 8.5, 'C'),
  V('C7', 271, 14, 5, 11, 9, 'C'),
  V('T1', 290, 16, 4, 12, 10, 'T'),
  V('T2', 310, 17, 4, 12.5, 11, 'T'),
  V('T3', 331, 18, 4, 13, 12, 'T'),
  V('T4', 353, 18, 4, 13.5, 12.5, 'T'),
  V('T5', 375, 19, 4, 14, 13, 'T'),
  V('T6', 398, 19, 4.5, 14.5, 13.5, 'T'),
  V('T7', 421.5, 20, 4.5, 15, 14, 'T'),
  V('T8', 446, 21, 5, 15.5, 14.5, 'T'),
  V('T9', 472, 21, 5, 16, 15, 'T'),
  V('T10', 498, 22, 5, 17, 15.5, 'T'),
  V('T11', 525, 23, 6, 18, 16, 'T'),
  V('T12', 554, 24, 7, 19.5, 16.5, 'T'),
  V('L1', 585, 26, 9, 21, 17, 'L'),
  V('L2', 620, 27, 10, 22, 17.5, 'L'),
  V('L3', 657, 28, 10, 23, 18, 'L'),
  V('L4', 695, 28, 10, 24, 18, 'L'),
  V('L5', 733, 27, 9, 25, 17.5, 'L'),
];

export function vert(name: string): Vertebra {
  const v = VERTEBRAE.find((x) => x.name === name);
  if (!v) throw new Error(name);
  return v;
}

function interpTable(tab: number[][], z: number, col: number): number {
  if (z <= tab[0][0]) return tab[0][col];
  for (let i = 0; i < tab.length - 1; i++) {
    if (z <= tab[i + 1][0]) {
      const t = (z - tab[i][0]) / (tab[i + 1][0] - tab[i][0]);
      const s = t * t * (3 - 2 * t);
      return tab[i][col] + (tab[i + 1][col] - tab[i][col]) * s;
    }
  }
  return tab[tab.length - 1][col];
}

/** Omur gövdesi merkezinin y koordinatı (lordoz/kifoz). */
const SPINE_Y = [
  [150, 28],
  [185, 30],
  [215, 32],
  [240, 34],
  [275, 42],
  [295, 48],
  [330, 53.5],
  [360, 57],
  [410, 60],
  [450, 61],
  [500, 60.5],
  [540, 58],
  [580, 53],
  [610, 48],
  [640, 43.5],
  [670, 41],
  [700, 40.5],
  [730, 42],
  [770, 50],
];
const spineCurve = pchip(SPINE_Y);
export function spineY(z: number): number {
  return spineCurve(z);
}

/* ------------------------------------------------------------------------ */
/* Gövde dış hattı ve katmanlar                                              */
/* ------------------------------------------------------------------------ */

/** [z, cy, rx, ry, n] — orta habitus, deri yüzeyi */
const OUTLINE = [
  [205, 33, 58, 58, 2.0],
  [240, 33, 59, 60, 2.0],
  [265, 32, 61, 62, 2.0],
  [285, 34, 74, 66, 2.1],
  [300, 38, 128, 80, 2.6],
  [315, 31, 156, 92, 2.45],
  [340, 22, 164, 103, 2.3],
  [380, 16, 166, 110, 2.25],
  [440, 12, 166, 114, 2.25],
  [500, 12, 163, 113, 2.25],
  [560, 14, 158, 112, 2.25],
  [620, 16, 153, 110, 2.3],
  [680, 16, 156, 108, 2.35],
  [720, 15, 165, 106, 2.4],
  [780, 14, 175, 104, 2.45],
  [840, 14, 182, 104, 2.5],
  [880, 15, 183, 104, 2.5],
  [905, 16, 178, 102, 2.4],
  [925, 19, 158, 95, 2.3],
  [945, 21, 116, 78, 2.15],
  [962, 23, 60, 48, 2],
  [972, 24, 18, 14, 2],
];

/** [z, yağ ön, yan, arka, kas ön, yan, arka] (orta habitus) */
const LAYERS = [
  [205, 5, 7, 7, 0, 0, 0],
  [285, 7, 9, 8, 0, 0, 0],
  [300, 9, 12, 8, 16, 14, 26],
  [330, 10, 14, 8, 18, 14, 28],
  [400, 10, 15, 9, 18, 13, 30],
  [480, 14, 18, 10, 14, 13, 30],
  [560, 20, 22, 12, 12, 14, 30],
  [640, 24, 26, 14, 12, 16, 32],
  [720, 24, 28, 14, 12, 18, 30],
  [780, 24, 28, 16, 14, 30, 38],
  [860, 22, 26, 18, 14, 34, 42],
  [935, 20, 24, 18, 14, 30, 40],
];

export const HABITUS_FAT: Record<PhantomConfig['habitus'], number> = { small: 0.45, medium: 1, large: 2.2 };

export interface Ell {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  n: number;
}

export interface TorsoLayers {
  skin: Ell;
  fat: Ell; // deri altı yağ başlangıcı (deri içi)
  muscle: Ell;
  cavity: Ell;
  /** sırt (masa teması) y değeri */
  backY: number;
  antY: number;
}

export const TORSO_Z0 = 205;
export const TORSO_Z1 = 972;
/** Uylukların ayrıntılı kas kesitiyle çizildiği alt sınır (taranabilen en alt düzey) */
export const THIGH_Z1 = 1104;

function inset(e: Ell, ant: number, lat: number, post: number): Ell {
  return { cx: e.cx, cy: e.cy + (ant - post) / 2, rx: e.rx - lat, ry: e.ry - (ant + post) / 2, n: e.n };
}

/** Gövde katmanları – habitus ölçeklemesi kas duvarı korunarak yağ ile yapılır. */
export function torsoAt(z: number, fatScale: number): TorsoLayers | null {
  if (z < TORSO_Z0 || z > TORSO_Z1) return null;
  const base: Ell = { cx: 0, cy: interpTable(OUTLINE, z, 1), rx: interpTable(OUTLINE, z, 2), ry: interpTable(OUTLINE, z, 3), n: interpTable(OUTLINE, z, 4) };
  const fa = interpTable(LAYERS, z, 1), fl = interpTable(LAYERS, z, 2), fp = interpTable(LAYERS, z, 3);
  const ma = interpTable(LAYERS, z, 4), ml = interpTable(LAYERS, z, 5), mp = interpTable(LAYERS, z, 6);
  // kas duvarı (habitustan bağımsız)
  const muscle = inset(base, fa + 2, fl + 2, fp + 2);
  // yeni dış yüzey: kas + ölçekli yağ + deri; sırt masaya oturacak biçimde
  const k = fatScale;
  const skin: Ell = {
    cx: 0,
    cy: muscle.cy - ((fa - fp) * k) / 2,
    rx: muscle.rx + fl * k + 2,
    ry: muscle.ry + ((fa + fp) * k) / 2 + 2,
    n: base.n,
  };
  // sırtı masaya yasla (yumuşak doku sıkışması)
  const back = skin.cy + skin.ry;
  const shift = Math.min(0, TABLE_TOP_Y + 2 - back);
  skin.cy += shift;
  muscle.cy += shift;
  const fat = inset(skin, 2, 2, 2);
  const cavity = inset(muscle, ma, ml, mp);
  return { skin, fat, muscle, cavity, backY: skin.cy + skin.ry, antY: skin.cy - skin.ry };
}

/** Kalın sırt yağında kaslar ve organlar masadan bu kadar öne kayar (orta yapıda 0). */
export function habitusShift(z: number, k: number): number {
  if (k === 1) return 0;
  const a = torsoAt(z, k), b = torsoAt(z, 1);
  return a && b ? (a.muscle.cy - b.muscle.cy) * Math.min(1, Math.max(0, (z - 260) / 50)) : 0;
}

/** Uyluk ve bacak: [z, |cx|, cy, r] deri yüzeyi (orta yapı); kas yarıçapı r − 18 */
export const THIGH_KEYS: [number, number, number, number][] = [
  [895, 92, 20, 88],
  [940, 92, 18, 92],
  [1000, 90, 16, 85],
  [1100, 89, 15, 76],
  [1200, 87, 16, 64],
  [1280, 86, 18, 56],
  [1330, 86, 22, 52],
  [1400, 86, 26, 48],
  [1500, 86, 30, 44],
  [1600, 86, 34, 36],
  [1700, 86, 40, 26],
  [1745, 86, 45, 12],
];
export function legAt(z: number): { cx: number; cy: number; r: number } | null {
  if (z < THIGH_KEYS[0][0] || z > THIGH_KEYS[THIGH_KEYS.length - 1][0]) return null;
  return { cx: interpTable(THIGH_KEYS, z, 1), cy: interpTable(THIGH_KEYS, z, 2), r: interpTable(THIGH_KEYS, z, 3) };
}

/** Oblik fissürün y konumu: arkada T4 düzeyinden önde diyaframa iner. */
export function obliqueY(z: number): number {
  return 74 - (z - 358) * 0.7;
}

/** Superelips sınırında açıyla nokta (φ: 0 = +x, π/2 = +y posterior). */
export function ellPt(e: Ell, phi: number, grow = 0): [number, number] {
  const c = Math.cos(phi), s = Math.sin(phi);
  const n = e.n;
  const r = Math.pow(Math.pow(Math.abs(c) / (e.rx + grow), n) + Math.pow(Math.abs(s) / (e.ry + grow), n), -1 / n);
  return [e.cx + r * c, e.cy + r * s];
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Basit tohumlu rastgele. */
export function mulberry(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Kol yolu: [x, y, z, r] (deri yarıçapı, orta habitus) – sol kol için (+x); sağ = −x */
export function armPath(cfg: Pick<PhantomConfig, 'arms'>): TubePt[] {
  if (cfg.arms === 'down') {
    return [
      [160, 52, 312, 44],
      [196, 78, 380, 43],
      [206, 82, 470, 40],
      [208, 84, 590, 37],
      [206, 88, 650, 35],
      [204, 92, 760, 30],
      [202, 96, 830, 26],
      [196, 100, 880, 22],
      [190, 102, 960, 16],
    ];
  }
  // kollar başın üstünde
  return [
    [160, 50, 312, 44],
    [150, 60, 250, 43],
    [132, 66, 150, 40],
    [118, 68, 40, 37],
    [110, 70, -10, 35],
    [92, 72, -100, 30],
    [60, 74, -170, 26],
    [36, 76, -205, 22],
    [16, 78, -240, 16],
  ];
}

/** Humerus cisminin üst ucu: buradan omuz tarafı `thorax` içindeki alanla (baş, tüberküller) çizilir */
export function humerusTop(cfg: Pick<PhantomConfig, 'arms'>): TubePt {
  const [a, b] = armPath(cfg), t = cfg.arms === 'down' ? 0.6 : 0.55;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 11.5];
}
/** Humerus: üst uçtan dirseğe */
export function humerusPath(cfg: Pick<PhantomConfig, 'arms'>): TubePt[] {
  const p = armPath(cfg), at = (a: TubePt, b: TubePt, t: number, r: number): TubePt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, r];
  return [humerusTop(cfg), at(p[1], p[2], 0.5, 10), at(p[2], p[3], 0.6, 11), at(p[2], p[3], 0.95, 16)];
}
export { interpTable };
