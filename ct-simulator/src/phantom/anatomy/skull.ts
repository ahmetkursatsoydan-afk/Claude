/**
 * Baş kesitleri, işaretli uzaklık alanlarıyla: saçlı deri, kafa içi boşluk, kafatası ve kafa tabanı,
 * yüz iskeleti, hava boşlukları. Kafa tabanının iç yüzü tek bir yükseklik haritasıdır (ön, orta ve
 * arka çukur, sella, klivus, petröz sırt, foramen magnum); kemik bu yüzeyin çevresindeki değişken
 * kalınlıktaki kabuk ile petröz piramit, mastoid, klivus gibi dolu parçaların birleşimidir.
 */
import { valueNoise3 } from '../../sim/noise3';
import { sweepSampler } from '../primitives';
import { bump, clamp, cone, elli, fieldGrid, hyp, readField, sampleField, smax, smin, smooth } from '../sdf';
import { HEAD_KEYS, Loft, headSdf, vault } from './headShape';

/** Ortak ızgara: x = 0 tam düğümde, alanlar önce sağ yarıda hesaplanıp yansıtılır. */
export const HG = fieldGrid(-98, 98, -112, 128, 2);
const NX = HG.nx, NY = HG.ny, MID = (NX - 1) / 2;

function sym(f: (ax: number, y: number, i: number) => number): Float32Array {
  const d = new Float32Array(NX * NY);
  for (let b = 0; b < NY; b++) {
    const y = HG.y0 + b * HG.h, o = b * NX + MID;
    for (let a = 0; a <= MID; a++) d[o + a] = d[o - a] = f(a * HG.h, y, o + a);
  }
  return d;
}

const loft = (() => {
  const hs = sweepSampler(HEAD_KEYS);
  return vault(
    new Loft(-3, 236, (z) => {
      const r = hs.at(z)!;
      return { cy: r[1], rx: r[2], ry: r[3], n: 2.16 };
    }),
  );
})();
const headFace = headSdf(loft);
/** Ense: baş kesitleri aşağıda öne çekilirken boynun arka hattı oksiputtan omuza iner */
const nape = (ax: number, y: number, z: number) => {
  const t = smooth(150, 178, z), rx = 40 + 18 * t, ry = 34 + 24 * t;
  return (hyp(ax / rx, (y - 34) / ry) - 1) * Math.min(rx, ry);
};
const faced = (ax: number, y: number, z: number) => (z < 150 ? headFace(ax, y, z) : smin(headFace(ax, y, z), nape(ax, y, z), 14 - 11 * smooth(200, 224, z)));

/** Baş önde dar, yanlarda ve arkada geniştir (yumurta biçimi). */
export const egg = (y: number, z: number) => 1 + 0.105 * (1 - 0.75 * smooth(98, 140, z)) * clamp((y - 14) / 95, -1.1, 1.1);

/** Frontal sinüsün yerleştiği kalınlaşma */
const frontalBoss = (ax: number, y: number, z: number) => (1 - smooth(20, 40, ax)) * bump(z, 95, 19) * smooth(-38, -60, y);
const occBoss = (ax: number, y: number, z: number) => bump(ax, 0, 15) * bump(z, 117, 13) * smooth(84, 102, y);
const templeMask = (ax: number, y: number, z: number) => smooth(36, 52, ax) * bump(y, -6, 36) * smooth(58, 88, z);

/** Deriden iç tabulaya derinlik */
const innerDepth = (ax: number, y: number, z: number) =>
  12.4 + 6.2 * frontalBoss(ax, y, z) + 3.2 * occBoss(ax, y, z) + 4.6 * smooth(36, 50, ax) * bump(y, -28, 24) * bump(z, 104, 24) + 1.1 * smooth(-20, -70, y);
/** Kalvaryum kemik kalınlığı */
const boneThick = (ax: number, y: number, z: number) =>
  6 + 0.8 * smooth(-30, -66, y) + 1.4 * smooth(55, 96, y) + 5.4 * frontalBoss(ax, y, z) + 4.4 * occBoss(ax, y, z) - 3.4 * templeMask(ax, y, z) + 1.6 * (valueNoise3(ax / 23 + 40, y / 23 + 40, z / 23 + 40, 71) - 0.5);

/* ------------------------------------------------------------------------ */
/* Kafa tabanının iç yüzü: z = F(x, y)                                        */
/* ------------------------------------------------------------------------ */

const MIDLINE: [number, number][] = [
  [-80, 103],
  [-60, 104],
  [-30, 103],
  [-15, 104.5],
  [-10, 107],
  [-5.5, 115],
  [-1, 117.5],
  [3, 116],
  [6, 111],
  [8.5, 111],
  [11, 118],
  [14, 130],
  [18, 145],
  [21.5, 157],
  [24, 172],
  [40, 200],
];
function midline(y: number): number {
  if (y <= MIDLINE[0][0]) return MIDLINE[0][1];
  for (let i = 0; i < MIDLINE.length - 1; i++) {
    const a = MIDLINE[i], b = MIDLINE[i + 1];
    if (y <= b[0]) return a[1] + (b[1] - a[1]) * smooth(0, 1, (y - a[0]) / (b[0] - a[0])) * 0.5 + (b[1] - a[1]) * 0.5 * ((y - a[0]) / (b[0] - a[0]));
  }
  return 200;
}
/** Sfenoid kanat sırtının y'si */
const wingY = (ax: number) => -7 - 20 * smooth(9, 46, ax) - 3 * smooth(46, 62, ax);
/** Petröz sırtın y'si */
export const ridgeY = (ax: number) => 12 + (ax - 13) * 0.66;

function floorAt(ax: number, y: number): number {
  const roof = 99.5 + 5 * bump(ax, 0, 11) * smooth(-72, -58, y) - 8.5 * bump(ax, 33, 17) * bump(y, -52, 24) + 1.8 * (valueNoise3(ax / 10 + 40, y / 10 + 40, 7, 77) - 0.5) * smooth(8, 20, ax);
  const back = smooth(-3, 6, y - wingY(ax));
  const base = roof + (104 - roof) * back;
  const qm = hyp((ax - 42) / 25, (y - 3) / 36);
  const mid = 133.5 - 29.5 * Math.pow(qm, 2.1) - 0.09 * (y + 10);
  const qp = hyp(ax / 58, (y - 58) / 45.5);
  const post = 125 + 33 * (1 - Math.pow(qp, 3.2));
  const hole = 220 - 90 * smooth(0.86, 1.2, hyp(ax / 15.5, (y - 39) / 18.5));
  let f = Math.max(base, back > 0 ? smax(mid, smax(post, hole, 3), 5) : base);
  // sfenoid küçük kanat ve petröz sırt: iki yanı dik tepeler
  if (ax > 9 && ax < 66) f = smin(f, 96.8 + 1.9 * (hyp(y - wingY(ax), 3.6) - 3.6), 2.5);
  {
    const ux = 49 / 59.1, uy = 33 / 59.1;
    const s = clamp((ax - 13) * ux + (y - 12) * uy, 0, 59.1), t = s / 59.1;
    const dist = hyp(ax - 13 - s * ux, y - 12 - s * uy);
    f = smin(f, 122.5 - 3.5 * t + (1.5 - 0.62 * t) * dist, 4);
  }
  // sella ve klivus
  const w = y < 6 ? 8 : 12.5, m = midline(y);
  if (y > -24 && y < 27) {
    const e = ax - w;
    f = e < 0 ? m : smin(f, m + 2.4 * e, 3);
  }
  return f;
}
/** Çadır (tentoryum): beyincik ile oksipital loblar arasındaki zar */
export const tentAt = (ax: number, y: number) => 95.6 + 0.18 * (hyp(y - 40, 7) + (y - 40)) + 0.26 * hyp(ax, 6) + 0.0013 * ax * ax;

interface Base {
  f: Float32Array;
  /** √(1+|∇F|²) */
  g: Float32Array;
}
let base: Base | null = null;
function skullBase(): Base {
  if (base) return base;
  const f = sym((ax, y) => floorAt(ax, y));
  const g = new Float32Array(f.length);
  for (let b = 0, i = 0; b < NY; b++)
    for (let a = 0; a < NX; a++, i++) {
      const gx = (f[i + (a < NX - 1 ? 1 : 0)] - f[i - (a > 0 ? 1 : 0)]) / (2 * HG.h);
      const gy = (f[i + (b < NY - 1 ? NX : 0)] - f[i - (b > 0 ? NX : 0)]) / (2 * HG.h);
      g[i] = Math.sqrt(1 + gx * gx + gy * gy);
    }
  return (base = { f, g });
}

/* ------------------------------------------------------------------------ */
/* Yüz boşlukları                                                             */
/* ------------------------------------------------------------------------ */

/** Orbita: arkada dar, önde geniş koni */
export const orbit = (ax: number, y: number, z: number) => cone(ax, y, z, 15, -11, 113.5, 33, -65, 112, 4, 18.6);
export const maxSinus = (ax: number, y: number, z: number) => {
  const w = 2.4 * (valueNoise3(ax / 9 + 40, y / 9 + 40, z / 11 + 40, 87) - 0.5);
  const lat = smax(15.5 - ax, (-73 + 0.45 * (ax - 18) - y) * 0.91, 8);
  const post = smax(lat, 0.78 * ax + 0.63 * y + 2.2, 8);
  return smax(post, smax(133 + 0.12 * (ax - 20) - z, z - 156.5 + 0.25 * Math.abs(ax - 27), 6), 7) + w - 0.6;
};
export const nasal = (ax: number, y: number, z: number) => smax(ax - 5 - 8.5 * smooth(110, 142, z), smax(Math.abs(y + 54) - 35, Math.abs(z - 135) - 24, 4), 4);
export const ethmoid = (ax: number, y: number, z: number) => smax(ax - 11.4, smax(Math.abs(y + 50) - 24, Math.max(101.4 + 5 * bump(ax, 0, 11) - z, z - 124.5), 3), 2);
export const mastoidCells = (ax: number, y: number, z: number) => smin(elli(ax, y, z, 58, 47, 149, 8.5, 13, 18), elli(ax, y, z, 55, 36, 129, 5, 7, 5), 4);
/** Frontal sinüsün lobları [x, y, z, rx, ry, rz]; üst kenarı girintili, sağı ile solu eşit değildir */
const FRONTAL = [
  [-5.6, -73, 95, 4.6, 4, 9.5],
  [-13.4, -72, 91.5, 5.4, 3.9, 12],
  [-21.8, -69.5, 95.5, 4.8, 3.3, 7.6],
  [5.8, -73, 94, 4.9, 4.1, 11.5],
  [14.6, -71.8, 93.5, 5.8, 3.9, 9.6],
  [23.6, -68.8, 94.5, 4.8, 3.3, 9],
  [30, -66, 97.5, 3.4, 2.6, 4.8],
];
export const frontalSinus = (x: number, y: number, z: number) => {
  let d = 20;
  for (const q of FRONTAL) d = x * q[0] < -30 ? d : smin(d, elli(x, y, z, q[0], q[1], q[2], q[3], q[4], q[5]), 0.7);
  return d + 1.1 * (valueNoise3(x / 5 + 40, y / 9 + 40, z / 5 + 40, 81) - 0.5);
};
export const sphenoidSinus = (x: number, y: number, z: number) => Math.min(elli(x, y, z, -8.5, -9, 124, 8.4, 11.5, 9), elli(x, y, z, 8.8, -7, 125, 8.2, 12.5, 9.6));

/* ------------------------------------------------------------------------ */
/* Kesit                                                                     */
/* ------------------------------------------------------------------------ */

export interface HeadSlice {
  z: number;
  /** deri yüzeyi (yüz ve kulak dahil) */
  skin: Float32Array;
  /** kafa içi boşluk */
  cav: Float32Array;
  /** kalvaryumun iç yüzü (tabansız) */
  vault: Float32Array;
  /** kafa tabanına düşey uzaklık (+ altında) */
  floor: Float32Array;
  /** kafatası dış yüzü: boşluk dahil dolu */
  solid: Float32Array;
  /** yalnız kemik (iki tabula arası) */
  bone: Float32Array;
  /** süngerimsi orta tabaka (ince kemikte yok) */
  diploe: Float32Array;
  /** yüz iskeleti, boşlukları dolu (üzerine orbita, sinüs içerikleri boyanır); yoksa null */
  face: Float32Array | null;
  /** şakak kası */
  temporalis: Float32Array | null;
}

const cache: HeadSlice[] = [];

export function headSlice(z: number): HeadSlice {
  const hit = cache.find((s) => Math.abs(s.z - z) < 1e-4);
  if (hit) return hit;
  const { f, g } = skullBase();
  const skin = sym((ax, y) => (z > 70 ? faced : loft)(ax / egg(y, z), y, z));
  const cav = new Float32Array(NX * NY), vaultD = new Float32Array(NX * NY), floor = new Float32Array(NX * NY), solid = new Float32Array(NX * NY).fill(50), diploe = new Float32Array(NX * NY).fill(20);
  const inside = z < 215;
  const bone = sym((ax, y, i) => {
    if (!inside) return 50;
    const e = egg(y, z), d = loft(ax / e, y, z);
    if (d > 3) {
      cav[i] = vaultD[i] = d + 12;
      floor[i] = -50;
      return (solid[i] = d + 6);
    }
    const T = innerDepth(ax, y, z), V = d + T;
    const dz = (z - f[i]) / g[i];
    const c = smax(V, dz, 4);
    cav[i] = c;
    vaultD[i] = V;
    floor[i] = dz;
    if (c > 34) return (solid[i] = c);
    const wv = smooth(-5, 3, V - dz);
    const tb = 2.4 + 1.4 * smooth(-32, -12, y) + 2.2 * smooth(30, 62, y);
    const t = tb + (boneThick(ax, y, z) - tb) * wv;
    let b = c - t;
    if (z > 92) {
      let s = elli(ax, y, z, 0, -6, 124, 18.5, 19, 15.5);
      s = smin(s, cone(ax * 0.6, y, z, 0, 5, 119, 0, 15.5, 156, 8.5, 5), 4);
      s = smin(s, cone(ax, y, z, 58, 41, 139, 15, 14, 131, 13.5, 6.4), 3);
      s = smin(s, elli(ax, y, z, 58, 47, 151, 11, 16.5, 22), 5);
      s = smin(s, elli(ax, y, z, 19, 29, 162, 6.5, 11, 8), 4);
      s = smin(s, cone(ax, y, z, 26, -19, 114, 52, -42, 109, 4, 6.4), 3);
      b = smin(b, s, 3);
    }
    solid[i] = b;
    const w = Math.max(b, -c);
    diploe[i] = Math.max(w + 1.5, 4.4 - (c - b));
    return w;
  });
  if (inside) for (const d of [cav, vaultD, floor, solid, diploe]) for (let b = 0; b < NY; b++) for (let a = 1; a <= MID; a++) d[b * NX + MID - a] = d[b * NX + MID + a];
  else cav.fill(50);
  let face: Float32Array | null = null;
  if (z > 86 && z < 178)
    face = sym((ax, y, i) => {
      if (y > 26 || skin[i] > 4 || ax > 78) return 30;
      const o = orbit(ax, y, z), mx = maxSinus(ax, y, z), nc = nasal(ax, y, z), et = ethmoid(ax, y, z);
      // ince duvarlar
      let d = smax(o - 1.35, -68 - y, 3);
      d = Math.min(d, mx - 1.5, smax(nc - 1.2, Math.max(-80 - y, y + 22), 2), smax(et - 1, -74 - y, 2));
      // orbita kenarı, elmacık, burun kemikleri
      let r = Math.min(cone(ax, y, z, 13, -82, 98, 36, -78, 95.5, 4.2, 4.6), cone(ax, y, z, 36, -78, 95.5, 49, -62, 104, 4.6, 5));
      r = smin(r, cone(ax, y, z, 49, -62, 104, 50, -59, 122, 4.8, 4.6), 2);
      r = smin(r, elli(ax, y, z, 50, -57, 131, 8.5, 9.5, 11), 3);
      r = smin(r, cone(ax, y, z, 52, -52, 134, 66, -27, 137, 3.6, 2.7), 2);
      r = Math.min(r, cone(ax, y, z, 66, -27, 137, 67, 4, 137, 2.7, 2.8), cone(ax, y, z, 67, 4, 137, 61, 17, 136, 2.8, 4));
      r = smin(r, cone(ax, y, z, 14, -82, 127, 32, -77, 131, 3.4, 3.4), 3);
      r = smin(r, cone(ax, y, z, 32, -77, 131, 48, -61, 129, 3.4, 4.4), 3);
      r = Math.min(r, cone(ax, y, z, 4, -86, 106, 4.5, -95, 123, 2.8, 1.5), cone(ax, y, z, 9, -84, 108, 15, -83, 129, 2.6, 3.2));
      // pterigoid çıkıntı, sert damak
      r = Math.min(r, elli(ax - 0.0, y, z, 13.5, -17, 150, 1.7, 8.5, 14), elli(ax - 0.4 * (y + 16), y, z, 18.5, -13, 150, 1.7, 9, 13));
      r = Math.min(r, smax(elli(ax, y, z - 0.006 * ax * ax, 0, -44, 159.5, 27, 36, 1.7), -80 - y, 2));
      d = smin(d, r, 1.5);
      return Math.max(d, -cav[i], skin[i] + 2.2);
    });
  let temporalis: Float32Array | null = null;
  if (z > 54 && z < 176)
    temporalis = sym((ax, y, i) => {
      if (ax < 34 || skin[i] > 2) return 20;
      let d = 20;
      if (z < 132) d = smax((hyp((y + 12) / 48, (z - 98) / (z > 98 ? 27 : 46)) - 1) * (z > 98 ? 27 : 46), 38 + 0.6 * Math.max(0, -20 - y) - ax, 3);
      // elmacık kemiğinin iç yanından çene çıkıntısına iner
      if (z > 96) d = smin(d, elli(ax, y, z, 56 - 0.32 * Math.max(0, z - 134), -19, 124, 7, 19.5, 34), 4);
      return smax(d, skin[i] + 5.4, 2);
    });
  const s: HeadSlice = { z, skin, cav, vault: vaultD, floor, solid, bone, diploe, face, temporalis };
  cache.push(s);
  if (cache.length > 14) cache.shift();
  return s;
}

export const at = (d: Float32Array, x: number, y: number) => readField(HG, d, x, y);
export { sampleField };
