/**
 * Kol ve bacaklar. Omuz, kol kökü ve uylukların taranabilen bölümü gövde yüzeyinin (`torso`)
 * parçasıdır; burada onların devamı vardır: kas bölmeleri arasındaki yağ düzlemleriyle kol,
 * kol ve el kemikleri, topogramda görünen alt bacak.
 */
import { ell, ellipsoid, props, seg, structure, tube, type TubePt } from '../primitives';
import { smooth } from '../sdf';
import type { Paint, PhantomConfig, Structure } from '../types';
import { fatTex, muscleP } from './body';
import { HABITUS_FAT, THIGH_KEYS, THIGH_Z1, armPath, humerusPath, interpTable, legAt } from './common';
import { ARM_SPLIT } from './torso';

/* ------------------------------------------------------------------------ */
/* Bacaklar                                                                  */
/* ------------------------------------------------------------------------ */

export function legs(cfg: PhantomConfig): Structure[] {
  const k = HABITUS_FAT[cfg.habitus];
  const pSkin = props('skin', { comp: 'skin' }), pFat = props('fat'), pMus = muscleP();
  return [
    structure('bacaklar', THIGH_Z1 + 0.01, THIGH_KEYS[THIGH_KEYS.length - 1][0], (z, o) => {
      const g = legAt(z);
      if (!g) return;
      const fat = interpTable([[895, 18], [1100, 14], [1300, 8], [1700, 4]], z, 1) * k;
      const mr = g.r - 18, rr = mr + fat + 2; // orta yapıda deri + yağ = 18
      for (const s of [-1, 1]) {
        const cx = s * g.cx, cy = Math.min(g.cy, 124 + 2 - rr);
        o.push({ shape: ell(cx, cy, rr, rr), p: pSkin }, { shape: ell(cx, cy, rr - 2, rr - 2), p: pFat });
        if (mr <= 4) continue;
        o.push({ shape: ell(cx, cy, mr, mr), p: pMus });
        for (const a of [0.7, 2.6, 4.4]) {
          const t = s > 0 ? a : Math.PI - a, c = Math.cos(t) * mr, d = Math.sin(t) * mr;
          o.push({ shape: seg(cx + c * 0.25, cy + d * 0.25, cx + c * 0.95, cy + d * 0.95, 0.8), p: pFat });
        }
      }
    }),
  ];
}

/* ------------------------------------------------------------------------ */
/* Kollar                                                                    */
/* ------------------------------------------------------------------------ */

type P2 = [number, number];
/** Köşeli taslağı yumuşak eğriye çevirir (Catmull–Rom) */
function curve(q: P2[], m = 5): P2[] {
  if (q.length < 3) return q;
  const out: P2[] = [];
  for (let i = 0; i < q.length - 1; i++) {
    const a = q[Math.max(0, i - 1)], b = q[i], c = q[i + 1], d = q[Math.min(q.length - 1, i + 2)];
    for (let j = 0; j < m; j++) {
      const t = j / m, f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(q[q.length - 1]);
  return out;
}

/** Kol kemikleri yolu (humerus + önkol) */
function armBones(cfg: PhantomConfig): { humerus: TubePt[]; radius: TubePt[]; ulna: TubePt[] } {
  const p = armPath(cfg);
  const at = (a: TubePt, b: TubePt, t: number, r: number, dx = 0, dy = 0): TubePt => [a[0] + (b[0] - a[0]) * t + dx, a[1] + (b[1] - a[1]) * t + dy, a[2] + (b[2] - a[2]) * t, r];
  return {
    humerus: humerusPath(cfg),
    radius: [at(p[3], p[4], 0.3, 7, -9, 0), at(p[4], p[5], 0.5, 6, -9, 0), at(p[5], p[6], 0.9, 9, -8, 0)],
    ulna: [at(p[3], p[4], 0.1, 8, 9, 2), at(p[4], p[5], 0.5, 6, 9, 2), at(p[5], p[6], 0.85, 5, 8, 2)],
  };
}

/*
 * Kas bölmelerini ayıran yağ düzlemleri; kemik merkezli, kas yarıçapına oranlı.
 * u gövdeden uzağa, v arkaya doğru.
 */
/** Üst kol: iç ve dış septum, brakiyalis–biseps, biseps başları, triseps başları */
const UPPER = ([
  [[-0.32, -0.06], [-0.62, -0.2], [-1, -0.27]],
  [[0.32, 0.12], [0.64, 0.27], [1, 0.33]],
  [[-0.62, -0.2], [-0.32, -0.49], [0.1, -0.55], [0.48, -0.38], [0.72, -0.05], [0.64, 0.27]],
  [[0.04, -0.55], [0.05, -0.8], [-0.05, -1]],
  [[-0.6, 0.2], [-0.32, 0.5], [0.06, 0.6], [0.42, 0.45], [0.64, 0.27]],
  [[0.06, 0.6], [0.05, 0.82], [0.14, 1]],
] as P2[][]).map((q) => curve(q));
/** Deltoidin humerusa yapıştığı yere kadar dıştan saran bölümü */
const DELTOID: P2[] = [-80, -52, -24, 4, 32, 60, 84].map((a) => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]);
/** Önkol: kemikler arası zar, iç ve dış sınır, bükücü ve açıcı kaslar */
const FORE = ([
  [[-0.24, 0], [0.24, 0.05]],
  [[-0.5, -0.02], [-1, -0.14]],
  [[0.54, 0.1], [1, 0.22]],
  [[-0.2, -0.16], [-0.34, -1]],
  [[0.2, -0.1], [0.32, -1]],
  [[-0.66, 0.24], [-0.18, 0.5], [0.3, 0.52], [0.68, 0.34]],
  [[-0.1, 0.52], [-0.18, 1]],
  [[0.32, 0.52], [0.36, 0.74], [0.46, 0.92]],
] as P2[][]).map((q) => curve(q));

/** Kol: yumuşak doku gövdeden önce, kemikler gövdeden sonra boyanır (omuzda gövde kolu örter) */
export function arms(cfg: PhantomConfig, layer: 'soft' | 'bone'): Structure[] {
  const k = HABITUS_FAT[cfg.habitus], up = cfg.arms === 'up';
  const path = armPath(cfg), bones = armBones(cfg);
  const mir = (s: number, pts: TubePt[], radd = 0): TubePt[] => pts.map((q) => [s * q[0], q[1], q[2], q[3] + radd]);
  const out: Structure[] = [];
  if (layer === 'bone') {
    const pCort = props('corticalBone'), pMarrow = props('marrowFat'), pTrab = props('trabecularBone', { tex: { kind: 'trab', amp: 0.6, scale: 1.3, seed: 41 } });
    for (const s of [-1, 1]) {
      out.push(tube('humerus', mir(s, bones.humerus), pCort, { lumen: [pMarrow, 3.5] }));
      out.push(tube('radius', mir(s, bones.radius), pCort, { lumen: [pTrab, 2] }));
      out.push(tube('ulna', mir(s, bones.ulna), pCort, { lumen: [pTrab, 2] }));
      if (!up) out.push(...handBones(s));
    }
    return out;
  }
  const pSkin = props('skin', { comp: 'skin' }), pFat = props('fat', { tex: fatTex }), pPlane = props('fat', { label: 'kaslar arası yağ' }), pMus = muscleP();
  // kollar yandayken el ayrı çizilir
  const soft: TubePt[] = up ? path : [...path.slice(0, 7), [203, 98, 852, 21]];
  const zEl = path[3][2], dir = up ? -1 : 1;
  for (const s of [-1, 1]) {
    // dış yarıçap: kas + vücut yapısına göre yağ
    const skin = soft.map((q): TubePt => {
      const r = q[3] - 10 + 8 * k + 2;
      return [s * q[0], q[1] + (q[3] - r) * (up ? 0.3 : 1), q[2], r];
    });
    const layers: Structure[] = [];
    layers.push(tube('deri', skin, pSkin));
    layers.push(tube('deri altı yağ', skin.map((q): TubePt => [q[0], q[1], q[2], q[3] - 2]), pFat));
    layers.push(tube('kol kasları', mir(s, soft, -10), pMus));
    const zs = soft.map((q) => q[2]);
    layers.push(
      structure('kol kasları', Math.min(...zs), Math.max(...zs), (z, o) => {
        let i = 0;
        while (i < soft.length - 2 && (z - soft[i + 1][2]) * dir > 0) i++;
        const a = soft[i], b = soft[i + 1], t = (z - a[2]) / (b[2] - a[2]), at = (c: number) => a[c] + (b[c] - a[c]) * t;
        const cx = at(0), cy = at(1), R = at(3) - 10, w = (z - zEl) * dir; // w: dirsekten ele doğru uzaklık
        const plane = (q: P2[], r: number, m = 1, hide = 9) => {
          for (let j = 0; j < q.length - 1; j++) {
            const a0 = Math.atan2(q[j][1] + q[j + 1][1], q[j][0] + q[j + 1][0]);
            if (Math.abs(a0) < 1.45 && Math.hypot(q[j][0] + q[j + 1][0], q[j][1] + q[j + 1][1]) / 2 > hide - 0.04) continue;
            o.push({ shape: seg(s * (cx + q[j][0] * R * m), cy + q[j][1] * R * m, s * (cx + q[j + 1][0] * R * m), cy + q[j + 1][1] * R * m, r), p: pPlane });
          }
        };
        // dirsekte bölmeler birbirine karışır, bilekte kaslar kirişe döner
        const u = smooth(-14, -44, w), f = smooth(12, 44, w) * (1 - smooth(190, 226, w));
        const d = Math.abs(z - (up ? 304 : 318)) - 54, dm = d < 62 ? 1 - 0.54 * (1 - smooth(0, 62, d)) : 9;
        if (u > 0.2) for (const q of UPPER) plane(q, 0.75 * u, 1, dm);
        if (f > 0.2) for (const q of FORE) plane(q, 0.65 * f);
        if (d < 62 && u > 0.2) plane(DELTOID, 0.75, dm);
      }),
    );
    // deri altı toplardamarları
    const vein = (du: number, dv: number, r: number) => tube('kolun yüzeyel toplardamarı', soft.slice(1).map((q): TubePt => [s * (q[0] + du * (q[3] - 5.5)), q[1] + dv * (q[3] - 5.5), q[2], r]), props('blood', { comp: 'legVein' }));
    layers.push(vein(0.62, -0.78, 1.7), vein(-0.86, 0.5, 1.9));
    out.push(...layers.map((q) => (up ? { ...q, zMax: Math.min(q.zMax, ARM_SPLIT.up) } : { ...q, zMin: Math.max(q.zMin, ARM_SPLIT.down) })));
    if (!up) out.push(...handSoft(s));
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* El (kollar yandayken: avuç içi masada, başparmak uyluğa bakar)              */
/* ------------------------------------------------------------------------ */

/** Avuç: [z, cx, cy, yarı en, yarı kalınlık] */
const PALM: number[][] = [
  [838, 203, 97, 27, 20],
  [852, 204, 99, 31, 17],
  [870, 205, 101.5, 38, 15.5],
  [900, 206, 103, 42, 14.5],
  [924, 206, 104, 42, 13],
  [938, 206, 104, 40, 9],
];
/** Parmaklar: kökten uca [x, y, z, yarıçap]; ilk sıra başparmak */
const FINGERS: TubePt[][] = [
  [[180, 102, 866, 12], [167, 104, 893, 11.5], [160, 107, 916, 10], [157, 110, 937, 8]],
  [[181, 103, 924, 10.5], [178, 105, 972, 9.2], [179, 110, 1002, 8.2], [180, 114, 1020, 7]],
  [[197, 102, 928, 11], [197, 104, 982, 9.6], [197, 109, 1012, 8.6], [197, 114, 1032, 7.2]],
  [[214, 103, 924, 10.5], [216, 105, 974, 9.2], [216, 110, 1004, 8.2], [215, 114, 1023, 7]],
  [[230, 105, 916, 9.5], [234, 107, 955, 8.2], [234, 111, 979, 7.4], [233, 114, 995, 6.4]],
];

function handSoft(s: number): Structure[] {
  const pSkin = props('skin', { comp: 'skin' }), pFat = props('fat', { tex: fatTex }), pMus = muscleP('el kasları');
  const palm = (name: string, inset: number, p: Paint['p']) =>
    structure(name, PALM[0][0], PALM[PALM.length - 1][0], (z, o) => {
      const v = (c: number) => interpTable(PALM, z, c);
      o.push({ shape: ell(s * v(1), v(2), v(3) - inset, v(4) - inset, 0, 2.5), p });
    });
  const mir = (q: TubePt[], r: number) => q.map((v): TubePt => [s * v[0], v[1], v[2], v[3] - r]);
  return [
    palm('deri', 0, pSkin),
    ...FINGERS.map((q) => tube('deri', mir(q, 0), pSkin)),
    palm('deri altı yağ', 1.8, pFat),
    ...FINGERS.map((q) => tube('deri altı yağ', mir(q, 1.6), pFat)),
    structure('el kasları', 856, 928, (z, o) => {
      const e = smooth(856, 870, z) * (1 - smooth(908, 928, z)), cx = interpTable(PALM, z, 1), cy = interpTable(PALM, z, 2);
      if (e < 0.1) return;
      o.push({ shape: ell(s * cx, cy + 1, 34 * e, 7.5 * e), p: pMus }, { shape: ell(s * (cx - 25), cy + 3, 11 * e, 8.5 * e), p: pMus }, { shape: ell(s * (cx + 25), cy + 3, 10 * e, 8 * e), p: pMus });
    }),
    ...FINGERS.map((q) => tube('bükücü kiriş', q.slice(0, 3).map((v): TubePt => [s * v[0], v[1] + v[3] * 0.5, v[2], 1.7]), props('softTissue', { label: 'bükücü kiriş' }))),
  ];
}

/** Bilek kemikleri [x, y, z, rx, ry, rz] */
const CARPALS: number[][] = [
  [190, 98, 851, 8, 6, 6.4],
  [201.5, 98, 849, 6.4, 6.4, 6.2],
  [212, 99, 850, 5.8, 5.6, 6.2],
  [217, 107, 853, 4, 4, 4.4],
  [183.5, 100, 863, 6.2, 6, 6],
  [193, 98, 863, 5, 5.6, 5.4],
  [203, 98, 862, 5.8, 7, 8],
  [214, 99, 863, 6.4, 6.4, 6.6],
];
/** Tarak kemikleri; ilk sıra başparmağınki */
const METACARPALS: TubePt[][] = [
  [[178, 101, 872, 5.4], [171, 102.5, 887, 4], [165.5, 104, 902, 5.4]],
  [[185, 99, 874, 5.6], [183, 98, 900, 3.8], [181, 99, 926, 5.6]],
  [[198, 98, 875, 5.4], [197.5, 97, 902, 3.8], [197, 98, 931, 5.7]],
  [[209, 99, 874, 5], [212, 98, 899, 3.5], [214, 99, 926, 5.2]],
  [[218, 100, 873, 5], [224, 100.5, 895, 3.4], [229.5, 101.5, 918, 5]],
];
/** Parmak kemiklerinin parmak boyunca yeri (oran) ve kalınlığı */
const PHALANGES: [number, number, number][] = [[0.13, 0.5, 4.4], [0.57, 0.77, 3.8], [0.84, 0.97, 3.3]];
const PHALANGES_THUMB: [number, number, number][] = [[0.6, 0.78, 4.4], [0.85, 0.98, 3.7]];

function handBones(s: number): Structure[] {
  const pCort = props('corticalBone', { label: 'el kemikleri' }), pTrab = props('trabecularBone', { label: 'el kemikleri', tex: { kind: 'trab', amp: 0.5, scale: 1.1, seed: 42 } });
  const out: Structure[] = [];
  for (const [x, y, z, a, b, c] of CARPALS) {
    out.push(ellipsoid('el kemikleri', { c: [s * x, y, z], r: [a, b, c] }, pCort), ellipsoid('el kemikleri', { c: [s * x, y, z], r: [a - 1, b - 1, c - 1] }, pTrab));
  }
  const bone = (q: TubePt[]) => out.push(tube('el kemikleri', q.map((v): TubePt => [s * v[0], v[1], v[2], v[3]]), pCort, { lumen: [pTrab, 1.5] }));
  METACARPALS.forEach(bone);
  FINGERS.forEach((f, i) => {
    const L = [0];
    for (let j = 1; j < f.length; j++) L.push(L[j - 1] + Math.hypot(f[j][0] - f[j - 1][0], f[j][1] - f[j - 1][1], f[j][2] - f[j - 1][2]));
    const at = (t: number, r: number): TubePt => {
      const l = t * L[L.length - 1];
      let j = 1;
      while (j < L.length - 1 && L[j] < l) j++;
      const u = (l - L[j - 1]) / (L[j] - L[j - 1]), a = f[j - 1], b = f[j];
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 1, a[2] + (b[2] - a[2]) * u, r * (a[3] / 10)];
    };
    for (const [a, b, r] of i ? PHALANGES : PHALANGES_THUMB) bone([at(a, r), at((a + b) / 2, r * 0.74), at(b, r * 0.9)]);
  });
  return out;
}
