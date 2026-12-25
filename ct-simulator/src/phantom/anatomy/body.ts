/**
 * Gövde duvarı (deri, deri altı yağ, kaslar), toraks ve batın boşlukları, diyafram, fissürler,
 * psoas/gluteal kaslar, uyluklar, bacaklar ve kollar. Yüzeyler `torso`, kaslar `muscles` içindedir.
 */
import { ell, ellipsoid, props, smoothPath, structure, tube, type TubePt } from '../primitives';
import { fieldShape, smooth, type FieldGrid } from '../sdf';
import type { Paint, PaintProps, PhantomConfig, Structure } from '../types';
import { HABITUS_FAT, TORSO_Z0, TORSO_Z1, habitusShift, interpTable, obliqueY, spineY, torsoAt } from './common';
import { trunkPack } from './muscles';
import { DIA_Z0, LUNG_Z1, TG, skinField, torsoSlice } from './torso';

const muscleTex = { kind: 'marble' as const, amp: 0.05, scale: 3.4, seed: 151 };
const fatTex = { kind: 'septa' as const, amp: 0.05, scale: 8, seed: 152 };
/** Kas: ince yağ çizgilenmeli */
const muscleP = (label?: string) => props('muscle', { comp: 'muscle', tex: muscleTex, ...(label ? { label } : {}) });

const lungTex = { kind: 'lung' as const, amp: 0.1, scale: 2.2, seed: 11, grad: 0.0016 };
const put = (o: Paint[], g: FieldGrid, d: Float32Array | null, off: number, p: PaintProps, extra?: Partial<Paint>) => {
  const shape = d && fieldShape(g, d, off);
  if (shape) o.push({ shape, p, ...extra });
};

/** Deri, deri altı yağ, kaslar, göğüs ve karın boşluğu */
export function bodyWall(cfg: PhantomConfig): Structure[] {
  const k = HABITUS_FAT[cfg.habitus];
  const pSkin = props('skin', { comp: 'skin', label: 'deri' });
  const pFat = props('fat', { tex: fatTex, label: 'deri altı yağ' });
  const pDeep = props('fat', { tex: { kind: 'septa', amp: 0.035, scale: 6.5, seed: 153 }, label: 'kaslar arası yağ' });
  const pMus = muscleP('gövde kasları');
  const pMed = props('fat', { tex: { kind: 'septa', amp: 0.04, scale: 5.5, seed: 21 }, label: 'mediasten yağı' });
  const pLung = props('lung', { comp: 'lung', tex: lungTex, label: 'akciğer' });
  const pBelly = props('fatDirty', { tex: { kind: 'noise', amp: 0.02, scale: 3, seed: 9 }, label: 'karın içi yağ' });
  return [
    structure('gövde duvarı', TORSO_Z0, TORSO_Z1, (z, o) => {
      const s = torsoSlice(z, cfg.arms);
      const skin = skinField(s, cfg.habitus, habitusShift(z, k));
      put(o, TG, skin, 0, pSkin);
      put(o, TG, skin, 2, pFat);
      put(o, TG, s.f, 0.4, pDeep);
      const m = trunkPack(z, cfg.arms);
      if (m.shape) o.push({ shape: m.shape, p: pMus, pickName: m.nameAt });
      if (z < LUNG_Z1) {
        put(o, TG, s.r, -1.2, pMed);
        put(o, TG, s.lung, 0, pLung);
      } else put(o, TG, s.r, -0.6, pBelly);
    }),
  ];
}

/** Diyafram kubbeleri: akciğer tabanını örter, altı karın yağıdır (solunumla birlikte kayar) */
export function diaphragm(cfg: PhantomConfig): Structure[] {
  const pMus = props('muscle', { comp: 'muscle', label: 'diyafram' });
  const pAbd = props('fatDirty', { tex: { kind: 'noise', amp: 0.02, scale: 3, seed: 9 }, label: 'karın içi yağ' });
  const out: Structure[] = [
    structure('diyafram', DIA_Z0, 639, (z, o) => {
      const s = torsoSlice(z, cfg.arms);
      put(o, TG, s.below, 0, pMus);
      put(o, TG, s.below, 2.8 - 1.4 * smooth(580, 625, z), pAbd);
    }),
  ];
  // Krura (aortanın iki yanında)
  out.push(tube('diyafram krusu', smoothPath([[14, 26, 512, 3], [19, 30, 545, 4.6], [18, 28, 585, 6.4], [15, 24, 625, 5.6], [13, 26, 655, 3]]), pMus));
  out.push(tube('diyafram krusu', smoothPath([[-6, 24, 508, 3.4], [-10, 28, 545, 5.4], [-10, 25, 585, 7.4], [-11, 22, 630, 6.6], [-12, 24, 672, 3.4]]), pMus));
  return out;
}

/** Omuz başı (deltoid) katmanı – kol katmanlarıyla iç içe boyanır */
function shoulderCap(cfg: PhantomConfig, s: number, layer: 'skin' | 'fat' | 'muscle'): Structure {
  const f = 7 * HABITUS_FAT[cfg.habitus];
  const up = cfg.arms === 'up';
  const g = layer === 'skin' ? f + 2 : layer === 'fat' ? f : 0;
  const name = layer === 'skin' ? 'deri' : layer === 'fat' ? 'deri altı yağ' : 'deltoid (omuz kası)';
  return ellipsoid(name, { c: [s * 132, 40, up ? 304 : 322], r: [58 + g, 36 + g, 40 + g], rot: [0, s * (up ? -14 : 14), 0] }, layer === 'muscle' ? muscleP() : props(layer));
}

/** Akciğer lob fissürleri: ince plevra çizgileri (ince kesitte seçilir) */
export function fissures(): Structure[] {
  const p = props('softTissue', { maskMaxW: 0.5, opacity: 0.42, label: 'akciğer fissürü (lob sınırı)' });
  const wav = (x: number, z: number, k: number) => 5 * Math.sin(x / 21 + k) + 3 * Math.sin(z / 17 + x / 40);
  const line = (s: number, yAt: (x: number) => number, x0: number, x1: number, o: Parameters<Structure['emit']>[1]) => {
    for (let x = x0; x < x1; x += 6) o.push({ shape: { k: 1, x0: s * x, y0: yAt(x), x1: s * (x + 6), y1: yAt(x + 6), r: 0.42 }, p });
  };
  return [-1, 1].map((s) =>
    structure('akciğer fissürü (lob sınırı)', 340, 578, (z, o) => {
      const y0 = obliqueY(z);
      line(s, (x) => y0 + wav(x, z, s) - (x - 80) * 0.12, 24, 138, o);
    }),
  );
}

export function trunkMuscles(): Structure[] {
  const pMus = muscleP();
  const pPl = props('fat', { opacity: 0.9, label: 'kaslar arası yağ' });
  const pFat = props('fat');
  const out: Structure[] = [];
  // Paraspinal (erektör spina) – arka gövde
  for (const s of [-1, 1]) {
    const pts: TubePt[] = [];
    for (let z = 580; z <= 790; z += 30) {
      const sy = spineY(z);
      const r = interpTable([[280, 14], [330, 18], [450, 19], [560, 22], [650, 26], [740, 24], [790, 16]], z, 1);
      pts.push([s * (28 + r * 0.45), sy + 32 + r * 0.55, z, r]);
    }
    out.push(tube('kaslar arası yağ', pts.map((p): TubePt => [p[0], p[1], p[2], p[3] + 1.6]), pPl));
    out.push(tube('sırt kasları (erektör spina)', pts, pMus));
    // multifidus–longissimus arası yağ planı
    const fp: TubePt[] = pts.map((p) => [p[0] + s * p[3] * 0.25, p[1] + 2, p[2], 1.2]);
    out.push(tube('paraspinal yağ planı', fp, pFat));
  }
  for (const s of [-1, 1]) {
    out.push(
      tube('quadratus lumborum', [
        [s * 58, 88, 575, 6],
        [s * 66, 93, 620, 12],
        [s * 71, 90, 680, 13],
        [s * 74, 84, 715, 8],
      ], pMus),
    );
    out.push(ellipsoid('iliakus', { c: [s * 88, 14, 768], r: [18, 16, 42] }, pMus));
    out.push(ellipsoid('obturator internus', { c: [s * 64, 18, 890], r: [10, 28, 30] }, pMus));
    // gluteal kaslar
    out.push(ellipsoid('kaslar arası yağ', { c: [s * 122, 58, 775], r: [28, 44, 57] }, pPl));
    out.push(ellipsoid('gluteus medius (kalça kası)', { c: [s * 122, 58, 775], r: [26, 42, 55] }, pMus));
    out.push(ellipsoid('gluteus maximus yağ planı', { c: [s * 78, 96, 870], r: [70, 33, 74] }, pFat));
    out.push(ellipsoid('gluteus maximus (kalça kası)', { c: [s * 78, 96, 870], r: [67, 30, 72] }, pMus));
    // rektus abdominis (ön duvar, linea alba ile ayrık)
    out.push(
      structure('rektus kılıfı', 500, 900, (z, o) => {
        const L = torsoAt(z, 1);
        if (!L) return;
        const y = L.muscle.cy - L.muscle.ry + 6;
        const w = interpTable([[500, 30], [700, 38], [880, 26]], z, 1);
        o.push({ shape: ell(s * (w + 4), y, w, 6.5, 0, 2.2), p: pMus });
      }),
    );
  }
  // kalça yarığı (natal kleft)
  out.push(
    structure('kalça yarığı', 858, 934, (z, o) => {
      const L = torsoAt(z, 1);
      if (!L) return;
      const d = 34 * Math.min(1, (z - 856) / 30);
      o.push({ shape: ell(0, L.backY - d * 0.5, 9, d * 0.62), p: pFat });
      o.push({ shape: { k: 1, x0: 0, y0: L.backY - d, x1: 1, y1: L.backY + 1, r: 1.9 }, p: props('skin') });
    }),
  );
  // linea alba
  out.push(
    structure('linea alba', 520, 880, (z, o) => {
      const L = torsoAt(z, 1);
      if (!L) return;
      const y = L.muscle.cy - L.muscle.ry + 6;
      o.push({ shape: ell(0, y, 2.2, 7), p: props('tendon') });
    }),
  );
  return out;
}

/** Psoas – T12'den femura (retroperitoneal yağın önüne boyanır) */
export function psoas(): Structure[] {
  const pMus = muscleP();
  const out: Structure[] = [];
  for (const s of [-1, 1]) {
    out.push(
      tube('psoas kası', [
        [s * 24, 58, 555, 4],
        [s * 30, 56, 600, 10],
        [s * 38, 50, 650, 16],
        [s * 46, 46, 700, 21],
        [s * 54, 42, 740, 23],
        [s * 66, 25, 790, 22],
        [s * 76, 2, 840, 20],
        [s * 78, -16, 880, 18],
        [s * 80, -14, 915, 14],
        [s * 86, 0, 945, 9],
      ], pMus),
    );
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Uyluklar ve bacaklar                                                      */
/* ------------------------------------------------------------------------ */

export const THIGH_KEYS: [number, number, number, number][] = [
  // z, cx(|x|), cy, r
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

export function legs(cfg: PhantomConfig): Structure[] {
  const k = HABITUS_FAT[cfg.habitus];
  const pSkin = props('skin', { comp: 'skin' });
  const pFat = props('fat');
  const pMus = muscleP();
  const pSeptum = props('fat');
  const z0 = THIGH_KEYS[0][0], z1 = THIGH_KEYS[THIGH_KEYS.length - 1][0];
  return [
    structure('bacaklar', z0, z1, (z, o) => {
      const g = legAt(z);
      if (!g) return;
      const fat = interpTable([[895, 18], [1100, 14], [1300, 8], [1700, 4]], z, 1) * k;
      const mr = g.r - 18; // kas yarıçapı (orta habitusta deri+yağ=18)
      const rr = mr + fat + 2;
      for (const s of [-1, 1]) {
        const cx = s * g.cx;
        const cy = Math.min(g.cy, 124 + 2 - rr);
        o.push({ shape: ell(cx, cy, rr * 1.02, rr), p: pSkin });
        o.push({ shape: ell(cx, cy, rr * 1.02 - 2, rr - 2), p: pFat });
        if (mr > 4) {
          o.push({ shape: ell(cx, cy, mr * 1.02, mr), p: pMus });
          // kas kompartman septaları
          for (const a of [0.7, 2.6, 4.4]) {
            const ang = s > 0 ? a : Math.PI - a;
            o.push({ shape: { k: 1, x0: cx + Math.cos(ang) * mr * 0.25, y0: cy + Math.sin(ang) * mr * 0.25, x1: cx + Math.cos(ang) * mr * 0.95, y1: cy + Math.sin(ang) * mr * 0.95, r: 0.8 }, p: pSeptum });
          }
        }
      }
    }),
  ];
}

/* ------------------------------------------------------------------------ */
/* Kollar                                                                    */
/* ------------------------------------------------------------------------ */

/** Kol yolu: [x, y, z, r] (deri yarıçapı, orta habitus) – sol kol için (+x); sağ = −x */
export function armPath(cfg: PhantomConfig): TubePt[] {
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

/** Kol kemikleri yolu (humerus + önkol) */
function armBones(cfg: PhantomConfig): { humerus: TubePt[]; radius: TubePt[]; ulna: TubePt[] } {
  const p = armPath(cfg);
  const lerpPt = (a: TubePt, b: TubePt, t: number, r: number, dx = 0, dy = 0): TubePt => [a[0] + (b[0] - a[0]) * t + dx, a[1] + (b[1] - a[1]) * t + dy, a[2] + (b[2] - a[2]) * t, r];
  // humerus: p0..p3 (dirsek)
  const humerus: TubePt[] = [lerpPt(p[0], p[1], 0.35, 11), lerpPt(p[1], p[2], 0.5, 10), lerpPt(p[2], p[3], 0.6, 11), lerpPt(p[2], p[3], 0.95, 16)];
  const radius: TubePt[] = [lerpPt(p[3], p[4], 0.3, 7, -9, 0), lerpPt(p[4], p[5], 0.5, 6, -9, 0), lerpPt(p[5], p[6], 0.9, 9, -8, 0)];
  const ulna: TubePt[] = [lerpPt(p[3], p[4], 0.1, 8, 9, 2), lerpPt(p[4], p[5], 0.5, 6, 9, 2), lerpPt(p[5], p[6], 0.85, 5, 8, 2)];
  return { humerus, radius, ulna };
}

/** Kol: yumuşak doku gövdeden önce, kemikler gövdeden sonra boyanır (omuzda gövde kolu örter) */
export function arms(cfg: PhantomConfig, layer: 'soft' | 'bone'): Structure[] {
  const k = HABITUS_FAT[cfg.habitus];
  const pSkin = props('skin', { comp: 'skin' });
  const pFat = props('fat', { tex: fatTex });
  const pMus = muscleP();
  const pCort = props('corticalBone');
  const pMarrow = props('marrowFat');
  const pTrab = props('trabecularBone', { tex: { kind: 'trab', amp: 0.6, scale: 1.3, seed: 41 } });
  const out: Structure[] = [];
  const path = armPath(cfg);
  const bones = armBones(cfg);
  for (const s of [-1, 1]) {
    const mir = (pts: TubePt[], rs = 1, radd = 0): TubePt[] => pts.map((q) => [s * q[0], q[1], q[2], q[3] * rs + radd]);
    // dış yarıçap: kas + habitus yağı
    const skinPts = path.map((q): TubePt => {
      const fat = 8 * k;
      const r = q[3] - 10 + fat + 2;
      return [s * q[0], q[1] + (q[3] - r) * (cfg.arms === 'down' ? 1 : 0.3), q[2], r];
    });
    if (layer === 'soft') {
      out.push(shoulderCap(cfg, s, 'skin'));
      out.push(tube('deri', skinPts, pSkin));
      out.push(shoulderCap(cfg, s, 'fat'));
      out.push(tube('deri altı yağ', skinPts.map((q): TubePt => [q[0], q[1], q[2], q[3] - 2]), pFat));
      out.push(shoulderCap(cfg, s, 'muscle'));
      out.push(tube('kol kasları', mir(path, 1, -10), pMus));
      continue;
    }
    out.push(tube('humerus', mir(bones.humerus), pCort, { lumen: [pMarrow, 3.5] }));
    out.push(tube('radius', mir(bones.radius), pCort, { lumen: [pTrab, 2] }));
    out.push(tube('ulna', mir(bones.ulna), pCort, { lumen: [pTrab, 2] }));
  }
  // kollar yukarıdayken omuzu gövde yüzeyi içerir
  if (layer === 'soft' && cfg.arms === 'up') return out.map((q) => ({ ...q, zMax: Math.min(q.zMax, 286) }));
  return out;
}
