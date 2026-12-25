/**
 * Toraks: kalp ve büyük damarlar, hava yolları, pulmoner damar/bronş ağaçları, özofagus,
 * sternum, kaburgalar ve kostal kıkırdaklar, klavikulalar, skapulalar, humerus başları, lenf
 * nodları. Kalp `heartShape`, göğüs kafesi ve mediasten `torso` alanlarından gelir.
 */
import { ell, ellipsoid, props, smoothPath, structure, tube, tubeTree, type TubePt } from '../primitives';
import { clamp, cone, elli, elli2, fieldShape, line2, pchip, smax, smin, smooth } from '../sdf';
import type { Paint, PaintProps, PhantomConfig, Structure } from '../types';
import { humerusPath, torsoAt } from './common';
import { HEART_Z0, HEART_Z1, KG, heartSlice } from './heartShape';
import { ARTERY_LOBES, BRONCHUS_LOBES, VEIN_LOBES, growTree } from './lungTree';
import { scapLine } from './muscles';
import { AORTA, AZYGOS, ESO, IVC, LMB, LPA, RMB, RPA, SVC, TG, TRACHEA, TRUNK, half, lungSampler, torsoSlice } from './torso';

const pCort = () => props('corticalBone');
const pTrab = (seed = 61) => props('trabecularBone', { comp: 'marrow', tex: { kind: 'trab', amp: 0.7, scale: 1.3, seed } });

/* ------------------------------------------------------------------------ */
/* Kalp                                                                      */
/* ------------------------------------------------------------------------ */

export function heart(): Structure[] {
  const out: Structure[] = [];
  const pPeri = props('softTissue', { label: 'perikard' });
  const pFat = props('fat', { label: 'kalp çevresi yağ (epikardiyal)', tex: { kind: 'noise', amp: 0.03, scale: 3, seed: 25 } });
  const pMyo = props('myocardium', { comp: 'myocardium', label: 'miyokard' });
  const pR = (label: string) => props('blood', { comp: 'rightHeart', label });
  const pL = (label: string) => props('blood', { comp: 'leftHeart', label });
  const pRa = pR('sağ atriyum'), pRv = pR('sağ ventrikül'), pLa = pL('sol atriyum'), pLv = pL('sol ventrikül');
  out.push(
    structure('kalp', HEART_Z0, HEART_Z1, (z, o) => {
      const s = heartSlice(z);
      const put = (d: Float32Array, off: number, p: PaintProps) => {
        const shape = fieldShape(KG, d, off);
        if (shape) o.push({ shape, p });
      };
      put(s.epi, -2.3, pPeri);
      put(s.epi, -1, pFat);
      put(s.myo, 0, pMyo);
      put(s.ra, 0, pRa);
      put(s.rv, 0, pRv);
      put(s.la, 0, pLa);
      put(s.lv, 0, pLv);
    }),
  );
  const art = props('blood', { comp: 'artery' });
  // koroner arterler oluk yağı içinde ilerler
  out.push(tube('sol ana koroner / LAD', smoothPath([[16, -20, 425, 2], [27, -29, 428, 1.9], [36, -42, 438, 1.8], [46, -52, 452, 1.7], [56, -57, 468, 1.5], [65, -56, 484, 1.2], [69, -50, 496, 0.9]]), art));
  out.push(tube('sirkumfleks koroner', smoothPath([[24, -25, 427, 1.8], [35, -16, 436, 1.7], [50, -3, 442, 1.6], [57, 11, 452, 1.4], [53, 22, 464, 1.2], [42, 28, 476, 0.9]]), art));
  out.push(tube('sağ koroner (RCA)', smoothPath([[-10, -24, 430, 2], [-19, -38, 436, 1.9], [-27, -41, 448, 1.8], [-28, -37, 464, 1.7], [-24, -24, 480, 1.6], [-14, -4, 490, 1.5], [6, 8, 494, 1.3], [26, 8, 498, 1]]), art));
  out.push(tube('koroner sinüs', smoothPath([[50, 20, 452, 2.6], [34, 25, 464, 3.6], [14, 22, 472, 4.4], [-8, 12, 476, 4.6], [-20, 2, 478, 4]]), props('blood', { comp: 'rightHeart' })));
  // yaşla ilişkili küçük kalsifikasyonlar
  out.push(ellipsoid('koroner kalsifikasyon', { c: [32, -36, 433], r: [2.1, 1.7, 3] }, props('cartilageCalc', {})));
  out.push(ellipsoid('koroner kalsifikasyon', { c: [48, -53, 455], r: [1.5, 1.4, 2.4] }, props('cartilageCalc', {})));
  return out;
}

/* ------------------------------------------------------------------------ */
/* Büyük damarlar                                                             */
/* ------------------------------------------------------------------------ */

export function greatVessels(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const art = props('blood', { comp: 'aorta' });
  const up = cfg.arms === 'up';
  const p3 = (p: TubePt[]) => smoothPath(p, 3);
  out.push(tube('aorta', p3(AORTA), art));
  for (const s of [-1, 1]) {
    out.push(
      tube('iliak arter', p3([
        [s * 4, 11.5, 706, 6.6],
        [s * 20, 14, 738, 6],
        [s * 40, 12, 780, 5.4],
        [s * 56, -4, 826, 5.1],
        [s * 66, -28, 866, 5],
        [s * 71, -38, 906, 4.6],
        [s * 70, -33, 990, 4.2],
        [s * 63, -18, 1090, 3.9],
        [s * 70, 8, 1200, 3.7],
        [s * 84, 24, 1290, 3.5],
      ]), props('blood', { comp: 'artery' })),
    );
    out.push(tube('internal iliak', p3([[s * 37, 13, 772, 3.8], [s * 45, 34, 796, 3.3], [s * 54, 54, 826, 2.6], [s * 56, 60, 850, 2]]), props('blood', { comp: 'artery' })));
    out.push(
      tube('iliak ven', p3([
        [s * 4 - 4, 17, 712, 8.4],
        [s * 21, 23, 742, 7.2],
        [s * 41, 23, 785, 6.8],
        [s * 51, 6, 830, 6.6],
        [s * 57, -20, 869, 6.4],
        [s * 60, -33, 908, 6.2],
        [s * 62, -25, 990, 5.5],
        [s * 57, -10, 1090, 5],
        [s * 66, 18, 1200, 4.7],
        [s * 80, 32, 1290, 4.5],
      ]), props('blood', { comp: 'legVein' })),
    );
    out.push(tube('safen ven', p3([[s * 60, -36, 902, 2.2], [s * 50, -50, 920, 2.2], [s * 38, -42, 965, 2.1], [s * 32, -32, 1000, 2], [s * 32, -20, 1104, 2], [s * 38, -7, 1200, 1.8]]), props('blood', { comp: 'legVein' })));
  }
  // Arkus dalları
  out.push(tube('brakiyosefalik arter', p3([[-4, -8, 346, 6.8], [-9, -9, 332, 6.4], [-14, -6, 317, 6]]), art));
  const ax: TubePt[] = up ? [[104, 2, 303, 3.8], [126, 12, 308, 3.6], [141, 29, 296, 3.4], [136, 45, 262, 3.2], [118, 54, 190, 3], [102, 58, 90, 2.8], [96, 62, 0, 2.6]] : [[104, 4, 308, 3.8], [128, 16, 322, 3.6], [148, 44, 346, 3.4], [172, 66, 392, 3.2], [184, 74, 470, 3], [188, 78, 590, 2.8]];
  const mir = (p: TubePt[], s: number): TubePt[] => p.map((q) => [s * q[0], q[1], q[2], q[3]]);
  out.push(tube('sağ subklavyen arter', p3([[-14, -6, 317, 5], [-24, 6, 305, 4.8], [-44, 14, 298, 4.5], [-74, 8, 298, 4.2], ...mir(ax, -1)]), art));
  out.push(tube('sol subklavyen arter', p3([[14, 13, 342, 5.4], [21, 17, 325, 5], [30, 18, 306, 4.8], [48, 15, 298, 4.5], [76, 8, 298, 4.2], ...ax]), art));
  for (const s of [-1, 1]) {
    const start: TubePt[] = s < 0 ? [[-14, -6, 317, 4.6], [-17, 0, 304, 4.4]] : [[4, 1, 344, 4.8], [9, 3, 326, 4.6], [16, 4, 306, 4.4]];
    out.push(tube('ana karotis', p3([...start, [s * 21, 5, 285, 4.2], [s * 23, 6, 265, 4], [s * 22, 5, 245, 4.4]]), art));
    // 182'nin üstünde iç karotis ve juguler ven kafa tabanındaki devamlarıyla (`head`) birleşir
    out.push(tube('internal karotis', p3([[s * 22, 5, 245, 3.6], [s * 24, 11, 215, 3], [s * 28, 14, 195, 2.8], [s * 30, 14, 181, 2.6]]), art));
    out.push(tube('eksternal karotis', p3([[s * 23, 1, 245, 2.8], [s * 27, -3, 218, 2.4], [s * 38, 4, 192, 2.1], [s * 46, 9, 170, 1.9], [s * 48, 9, 148, 1.6]]), art));
    out.push(tube('vertebral arter', p3([[s * 27, 14, 308, 2], [s * 19, 28, 290, 2], [s * 20, 32, 262, 2], [s * 20, 32, 220, 2], [s * 21, 32, 190, 2], [s * 27, 33, 172, 2], [s * 25, 42, 164, 2], [s * 16, 42, 162.5, 1.9], [s * 15, 28, 165, 1.8]]), art));
    out.push(tube('internal juguler ven', p3([[s * 33, -5, 309, 7], [s * 34, 4, 290, 7], [s * 34, 8, 262, 6.6], [s * 34, 10, 235, 6.4], [s * 35, 14, 210, 6], [s * 34, 21, 190, 5.2], [s * 33, 22, 180, 4.6]]), props('blood', { comp: s < 0 ? 'svc' : 'vein' })));
    const sv: TubePt[] = [[s * 33, -5, 309, 6.6], [s * 52, -14, 306, 6], [s * 82, -13, 309, 5.4], ...mir(ax, s).map((q, i): TubePt => [q[0] - s * 1, q[1] - (i < 3 ? 9 : 7), q[2] + (i < 2 ? 8 : 0), q[3] + 1.2])];
    // kol sinirleri (brakiyal pleksus): boyun köklerinden atardamarın çevresinde kola
    const axS: TubePt[] = [[32, 24, 270, 1.8], [50, 24, 290, 2], [76, 16, 297, 2], ...ax];
    for (const [dx, dy, dz] of [[0, 7, -3], [3, 6.5, 4], [-3, -5.5, -4]]) out.push(tube('brakiyal pleksus (kol sinirleri)', p3(axS.map((q, i): TubePt => [s * (q[0] + (i < 2 ? 0 : dx)), q[1] + (i < 2 ? dy * 0.5 : dy), q[2] + (i < 2 ? dz * 1.4 : dz), i > 6 ? 1.5 : 1.9])), props('softTissue', { label: 'brakiyal pleksus (kol sinirleri)' })));
    out.push(tube('subklavyen ven', p3(sv), props('blood', { comp: s < 0 ? 'svc' : 'vein' })));
  }
  // Pulmoner arterler
  const pa = props('blood', { comp: 'pulmArtery' });
  out.push(tube('pulmoner trunkus', p3(TRUNK), pa));
  out.push(tube('sol pulmoner arter', p3(LPA), pa));
  out.push(tube('sağ pulmoner arter', p3(RPA), pa));
  out.push(tube('sağ pulmoner arter', p3([[-26, 10, 399, 7.4], [-38, 9, 391, 6.8], [-48, 9, 384, 5.8]]), pa));
  // Pulmoner venler (sol atriyuma)
  const pv = props('blood', { comp: 'pulmVein' });
  for (const p of [
    [[-34, 5, 416, 7], [-43, 2, 411, 6.2], [-50, -2, 406, 5.4]],
    [[-34, 4, 417, 5], [-42, 0, 419, 4.4], [-48, 0, 420, 4]],
    [[-34, 23, 440, 7], [-44, 28, 443, 6], [-52, 33, 445, 5]],
    [[36, 6, 413, 7], [45, 0, 407, 6.2], [52, -4, 402, 5.4]],
    [[37, 5, 414, 5], [45, -1, 414, 4.4], [51, -4, 414, 4]],
    [[36, 24, 437, 7], [46, 30, 440, 6], [54, 35, 441, 5]],
  ] as TubePt[][]) out.push(tube('pulmoner ven', p3(p), pv));
  // Venler
  const svc = props('blood', { comp: 'svc' });
  out.push(tube('SVC', p3([[-29, -16, 334, 8.6], ...SVC.slice(1)]), svc));
  out.push(tube('sağ brakiyosefalik ven', p3([[-33, -5, 309, 7.4], [-31, -13, 322, 7.8], [-29, -16, 336, 8.4]]), svc));
  out.push(tube('sol brakiyosefalik ven', p3([[33, -5, 309, 6.8], [22, -20, 321, 6.6], [2, -30, 331, 6.4], [-18, -26, 337, 6.6], [-29, -17, 343, 6.8]]), props('blood', { comp: 'vein' })));
  out.push(tube('IVC', p3(IVC.filter((q) => q[2] <= 630)), props('blood', { comp: 'ivcSupra' })));
  out.push(tube('IVC infrarenal', p3(IVC.filter((q) => q[2] >= 620)), props('blood', { comp: 'ivcInfra' })));
  out.push(tube('azigos', p3(AZYGOS), props('blood', { comp: 'vein' })));
  out.push(tube('hemiazigos', p3([[12, 42, 570, 2.4], [11, 46, 520, 2.6], [10, 46, 470, 2.8], [2, 46, 448, 2.6], [-6, 44, 440, 2.6]]), props('blood', { comp: 'vein' })));
  // internal torasik (mamaryan) damarlar
  for (const s of [-1, 1]) {
    out.push(tube('internal torasik damarlar', p3([[s * 24, -2, 306, 1.5], [s * 23, -34, 326, 1.4], [s * 22, -56, 352, 1.4], [s * 22, -67, 400, 1.3], [s * 23, -71, 450, 1.2], [s * 28, -68, 490, 1]]), props('blood', { comp: 'artery' })));
    out.push(tube('internal torasik damarlar', p3([[s * 20, -36, 328, 1.6], [s * 18.5, -57, 354, 1.5], [s * 18.5, -67.5, 400, 1.4], [s * 19.5, -71.5, 450, 1.2]]), props('blood', { comp: 'vein' })));
  }
  // aort duvarında küçük kalsifik plaklar
  const calc = props('cartilageCalc', { label: 'aort duvarı kalsifikasyonu' });
  out.push(tube('aort duvarı kalsifikasyonu', [[25, 12, 341, 1], [30, 20, 343, 1.1], [33, 27, 347, 0.8]], calc));
  out.push(tube('aort duvarı kalsifikasyonu', [[34, 50, 418, 0.9], [32, 54, 424, 1]], calc));
  return out;
}

/* ------------------------------------------------------------------------ */
/* Hava yolları                                                              */
/* ------------------------------------------------------------------------ */

export function airways(): Structure[] {
  const out: Structure[] = [];
  const air = props('air');
  const cart = props('cartilage');
  const p3 = (p: TubePt[]) => smoothPath(p, 3);
  const grow = (p: TubePt[], g: number): TubePt[] => p.map((q) => [q[0], q[1], q[2], q[3] + g]);
  // önce bütün duvarlar, sonra bütün lümenler: dal ağızları açık kalır
  const parts: [string, TubePt[], number][] = [
    ['trakea', p3([...TRACHEA, [2, 29, 377, 7]]), 1.7],
    ['sağ ana bronş', p3(RMB), 1.3],
    ['sol ana bronş', p3(LMB), 1.3],
    ['üst lob bronşu', p3([[-22, 31, 385, 5.2], [-36, 33, 384, 4.8], [-50, 33, 382, 4]]), 1.1],
    ['orta lob bronşu', p3([[-37, 28, 412, 3.6], [-42, 23, 419, 3.3], [-46, 20, 424, 2.9]]), 1],
    ['alt lob bronşu', p3([[-38, 29, 412, 4.8], [-41, 31, 424, 4.4], [-46, 36, 440, 3.6]]), 1],
    ['üst lob bronşu', p3([[38, 29, 398, 4.8], [46, 25, 397, 4.4], [52, 22, 396, 3.8]]), 1.1],
    ['lingula bronşu', p3([[44, 26, 399, 3.4], [50, 21, 404, 3.1], [54, 18, 408, 2.8]]), 1],
    ['alt lob bronşu', p3([[45, 32, 410, 4.8], [50, 36, 424, 4.4], [54, 40, 440, 3.6]]), 1],
  ];
  for (const [name, p, w] of parts) out.push(tube(name, grow(p, w), cart));
  for (const [name, p] of parts) out.push(tube(name, p, air));
  return out;
}

export function lungTrees(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const art = props('blood', { comp: 'pulmArtery', maskMaxW: 0.5 });
  const vein = props('blood', { comp: 'pulmVein', maskMaxW: 0.5 });
  const wall = props('softTissue', { maskMaxW: 0.5 });
  const air = props('air', { maskMaxW: 0.5 });
  const sample = lungSampler();
  const arteries = growTree(cfg.seed * 13 + 1, 0.62, 9.6, 14, ARTERY_LOBES, 6, sample);
  const veins = growTree(cfg.seed * 13 + 7, 0.62, 10.6, 14, VEIN_LOBES, 4.8, sample);
  const bronchi = growTree(cfg.seed * 13 + 1, 0.42, 9.6, 6, BRONCHUS_LOBES, 3.4, sample);
  out.push(tubeTree('akciğer atardamarı dalı', arteries, art));
  out.push(tubeTree('akciğer toplardamarı dalı', veins, vein));
  out.push(
    tubeTree(
      'bronş (hava yolu)',
      bronchi.map((s) => ({ pts: s.pts.map((p): TubePt => [p[0], p[1], p[2], p[3] * 0.92 + 0.6]), lumen: 0.6 + 0.06 * (6 - s.gen) })),
      wall,
      air,
    ),
  );
  return out;
}

export function esophagus(): Structure[] {
  return [tube('özofagus', smoothPath(ESO), props('stomachWall', { comp: 'stomachWall' }), { lumen: [props('air'), 4.8] })];
}

export function lymphNodes(): Structure[] {
  const p = props('lymph', { comp: 'lymph', opacity: 0.9 });
  const nodes: [number, number, number, number, number, number][] = [
    // mediasten: prekarinal, sağ alt paratrakeal, aortopulmoner, subkarinal, prevasküler
    [-13, 12, 364, 5, 4, 7],
    [-15, 6, 350, 4, 3.4, 6],
    [31, 6, 372, 4.6, 3.6, 6],
    [2, 38, 392, 8, 4.6, 8],
    [16, -26, 352, 3.6, 3, 5],
    [-6, -34, 356, 3, 2.6, 4],
    // aksiller (yağlı hiluslu küçük nodlar)
    [122, 6, 334, 4.6, 3.4, 6],
    [-118, 10, 338, 5, 3.6, 6],
    [128, 20, 350, 3.6, 3, 5],
    [-126, 22, 352, 3.8, 3, 5],
    [112, -4, 344, 3.4, 2.6, 4],
    // retroperiton, iliyak
    [-24, 30, 640, 4.4, 3.2, 6],
    [17, 24, 660, 4.4, 3.2, 6],
    [20, 22, 690, 3.6, 3, 5],
    [-40, 24, 776, 4.4, 3.2, 6],
    [44, 14, 792, 4.4, 3.2, 6],
  ];
  return nodes.map(([x, y, z, a, b, c]) => ellipsoid('lenf nodu', { c: [x, y, z], r: [a, b, c] }, p));
}

/* ------------------------------------------------------------------------ */
/* Kemikler                                                                  */
/* ------------------------------------------------------------------------ */

export function ribs(cfg: PhantomConfig): Structure[] {
  const cort = pCort(), marrow = pTrab(62);
  const cart = props('cartilage', { label: 'kostal kıkırdak' });
  const calc = props('cartilageCalc', { label: 'kostal kıkırdak', opacity: 0.4, tex: { kind: 'trab', amp: 0.9, scale: 4, seed: 63 } });
  return [
    structure('kaburga', 285, 606, (z, o) => {
      const s = torsoSlice(z, cfg.arms);
      if (!s.hasRib) return;
      const pickName = (x: number, y: number) => {
        const a = clamp(Math.round((x - TG.x0) / TG.h), 0, TG.nx - 1), b = clamp(Math.round((y - TG.y0) / TG.h), 0, TG.ny - 1);
        return `kaburga ${s.rib[b * TG.nx + a] || 1}`;
      };
      const put = (d: Float32Array, off: number, p: PaintProps, names = false) => {
        const shape = fieldShape(TG, d, off);
        if (shape) o.push(names ? { shape, p, pickName } : { shape, p });
      };
      put(s.cart, 0, cart);
      put(s.cart, 2.2, calc);
      put(s.bone, 0, cort, true);
      put(s.bone, 1.35, marrow, true);
    }),
  ];
}

/** Göğüs kemiği: [z, yarı en, yarı kalınlık]; ön yüz fasyanın hemen altında */
const STERN = pchip([[313, 22, 5.4], [320, 30, 7.4], [338, 28, 7], [352, 21, 6], [360, 17, 5.6], [380, 15.5, 5.6], [420, 17.5, 5.6], [452, 18, 5.4], [466, 13, 5], [472, 8, 3.6], [488, 6, 3], [502, 3, 2]]);
export const sternumY = (z: number) => {
  const m = torsoAt(z, 1)!.muscle;
  return m.cy - m.ry + 2.6 + 1.2 + STERN(z, 2);
};
export function sternum(): Structure[] {
  const cort = pCort(), trab = pTrab(64), cart = props('cartilage', { label: 'sternum kıkırdak eklemi' });
  return [
    structure('sternum', 313, 502, (z, o) => {
      const y = sternumY(z), hw = STERN(z, 1), th = STERN(z, 2);
      // manubriyumun üst kenarında çentik
      const n = z < 345 ? 3.2 : 2.7;
      o.push({ shape: ell(0, y, hw, th, 0, n), p: cort });
      if (hw > 4) o.push({ shape: ell(0, y, hw - 1.3, th - 1.2, 0, n), p: trab });
      if (Math.abs(z - 360) < 2 || Math.abs(z - 468) < 1.6) o.push({ shape: ell(0, y, hw, th, 0, n), p: cart });
      if (z < 319) o.push({ shape: ell(0, y - 5, 12, 7), p: props('fat', { label: 'boyun kökü yağı' }) });
    }),
  ];
}

/** Kürek kemiği alanı (kesit düzlemi + 3B çıkıntılar) */
const scapCache: { k: string; d: Float32Array }[] = [];
function scapula(z: number, arms: PhantomConfig['arms']): Float32Array {
  const k = arms + z.toFixed(3);
  const hit = scapCache.find((s) => s.k === k);
  if (hit) return hit.d;
  const up = arms === 'up', dz = up ? 0 : 12, l = scapLine(z, arms);
  const zg = 312 + dz, x0 = up ? 0 : -2;
  // spina: kök (iç kenar) → akromiyon
  const crest: number[][] = [[73, 103, 322 + dz], [100, 103.5, 314 + dz], [126, 93, 304 + dz], [146, 76, 292 + dz], [160, 52, 283 + dz], [161, 34, 282 + dz]];
  const cr = [2.8, 3.8, 4.4, 5.4, 6, 5];
  const d = half((x, y) => {
    if (x < 50 || x > 182 || y < -20 || y > 120) return 20;
    let v = 20;
    if (l) {
      const { M, K, L } = l, taper = clamp((z - (up ? 296 : 306)) / 8, 0.35, 1);
      v = Math.min(line2(x, y, M[0], M[1], K[0], K[1], 2.3 * taper, 1.5), line2(x, y, K[0], K[1], L[0], L[1], 1.5, 2.8));
      if (z > zg + 14) v = smin(v, line2(x, y, L[0] - 1, L[1] + 0.5, L[0], L[1], 4.4, 4), 3);
    }
    // glenoid ve boyun
    let g = elli(x, y, z, 141 + x0, 41, zg, 5.6, 14.5, 18);
    g = smin(g, cone(x, y, z, 139 + x0, 43, zg, 126 + x0, 58, zg + 2, 9, 4.4), 6);
    v = smin(v, g, 3);
    // korakoid
    v = Math.min(v, cone(x, y, z, 134 + x0, 33, zg - 8, 124 + x0, 10, zg - 11, 6.6, 6), cone(x, y, z, 124 + x0, 10, zg - 11, 133 + x0, -3, zg - 4, 6, 5));
    for (let i = 0; i < crest.length - 1; i++) {
      const a = crest[i], b = crest[i + 1];
      v = Math.min(v, cone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], cr[i], cr[i + 1]));
    }
    // spina levhası: neredeyse yatay düzlem, kürek kemiğinin arka yüzünden kretin dibine
    if (x > 78 && x < 136) {
      const p = 0.3686 * (x - 80) + 0.147 * (y - 98) + 0.9177 * (z - 322 - dz);
      v = Math.min(v, Math.max(Math.abs(p) - 1.5, 97 - (x - 80) * 0.82 - y, y - 103 + Math.max(0, x - 100) * 0.42));
    }
    return v;
  });
  scapCache.push({ k, d });
  if (scapCache.length > 12) scapCache.shift();
  return d;
}

export function shoulderGirdle(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const up = cfg.arms === 'up';
  const cort = pCort(), tr = pTrab(67);
  out.push(
    structure('skapula', 272, 462, (z, o) => {
      const d = scapula(z, cfg.arms);
      for (const [off, p] of [[0, cort], [1.3, tr]] as [number, PaintProps][]) {
        const shape = fieldShape(TG, d, off);
        if (shape) o.push({ shape, p });
      }
    }),
  );
  for (const s of [-1, 1]) {
    const lat: TubePt[] = up ? [[108, 0, 299, 6], [136, 22, 289, 6.4], [152, 36, 283, 7]] : [[108, 0, 304, 6], [136, 22, 300, 6.4], [153, 38, 295, 7]];
    out.push(tube('klavikula', smoothPath(([[23, -42, 318, 10.5], [32, -44, 315, 8.4], [50, -42, 311, 6.6], [78, -24, 305, 6.2], ...lat] as TubePt[]).map((q): TubePt => [s * q[0], q[1], q[2], q[3]]), 4), pCort(), { lumen: [pTrab(66), 1.9] }));
  }
  // humerusun üst ucu: baş, büyük/küçük tüberkül, bisipital oluk ve cisme daralan metafiz
  const C = [168, 40, up ? 306 : 318], [P, Q] = humerusPath(cfg), k = up ? -1 : 1, hc = props('trabecularBone', { comp: 'marrow', tex: { kind: 'trab', amp: 0.6, scale: 1.3, seed: 69 } });
  // cisme yaklaştıkça süngerimsi kemik seyrelir, yerini yağlı ilik alır
  const fatty = [0.12, 0.3, 0.5, 0.7, 0.9].map((opacity) => props('marrowFat', { opacity }));
  out.push(
    structure('humerus başı', up ? P[2] - 9 : C[2] - 24.5, up ? C[2] + 24.5 : P[2] + 9, (z, o) => {
      const t = clamp((z - C[2]) / (P[2] - C[2]), 0, 1);
      const d = half((x, y) => {
        if (x < 134 || x > 214 || y < -10 || y > 104) return 20;
        let v = Math.hypot(x - C[0], y - C[1], z - C[2]) - 23.5;
        v = smin(v, cone(x, y, z, C[0] + 2, C[1] + 4, C[2] + k * 5, P[0], P[1], P[2], 19, P[3] - 1), 4);
        v = smin(v, elli(x, y, z, C[0] + 9, C[1] + 2, C[2] + k * 6, 13.5, 15, 17), 4);
        v = smin(v, elli(x, y, z, C[0], C[1] - 17, C[2] + k * 9, 7, 7.5, 11), 3);
        // cismin başlangıcı: kemik borusunun eğik ucu burada tamamlanır
        v = Math.min(v, cone(x, y, z, P[0], P[1], P[2], Q[0], Q[1], Q[2], P[3], Q[3]));
        return smax(v, -elli2(x, y, C[0] + 10.5, C[1] - 16.5 + 12 * t, 3, 4.6), 1.6);
      });
      for (const [off, p] of [[0, cort], [1.1 + 2.4 * smooth(0.45, 1, t), hc]] as [number, PaintProps][]) {
        const shape = fieldShape(TG, d, off);
        if (!shape) continue;
        o.push({ shape, p });
        if (p === hc && t > 0.5) o.push({ shape, p: fatty[Math.min(4, ((t - 0.5) * 10) | 0)] });
      }
    }),
  );
  return out;
}

export function thoraxBones(cfg: PhantomConfig): Structure[] {
  return [...ribs(cfg), ...sternum(), ...shoulderGirdle(cfg)];
}

export type { Paint, PaintProps };
