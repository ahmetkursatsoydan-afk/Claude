/**
 * Gövde duvarı (deri, deri altı yağ, kaslar; omuz ve uyluk kökleriyle birlikte), toraks ve batın
 * boşlukları, diyafram, fissürler. Yüzeyler `torso`, kaslar `muscles`, kol ve bacaklar `limbs` içinde.
 */
import { props, smoothPath, structure, tube } from '../primitives';
import { fieldShape, smooth, type FieldGrid } from '../sdf';
import type { Paint, PaintProps, PhantomConfig, Structure } from '../types';
import { HABITUS_FAT, THIGH_Z1, TORSO_Z0, habitusShift, obliqueY } from './common';
import { trunkPack } from './muscles';
import { CAVITY_Z1, DIA_Z0, LUNG_Z1, TG, skinField, torsoSlice } from './torso';

const muscleTex = { kind: 'marble' as const, amp: 0.05, scale: 3.4, seed: 151 };
export const fatTex = { kind: 'septa' as const, amp: 0.05, scale: 8, seed: 152 };
/** Karın içi yağ: ince mezenter/omentum çizgilenmesi */
export const bellyTex = { kind: 'septa' as const, amp: 0.032, scale: 7, seed: 154 };
/** Kas: ince yağ çizgilenmeli */
export const muscleP = (label?: string) => props('muscle', { comp: 'muscle', tex: muscleTex, ...(label ? { label } : {}) });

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
  const pBelly = props('fat', { tex: bellyTex, label: 'karın içi yağ' });
  return [
    structure('gövde duvarı', TORSO_Z0, THIGH_Z1, (z, o) => {
      const s = torsoSlice(z, cfg.arms);
      const skin = skinField(s, cfg.habitus, habitusShift(z, k));
      put(o, TG, skin, 0, pSkin);
      put(o, TG, skin, 2, pFat);
      put(o, TG, s.f, 0.4, pDeep);
      if (z > 286 && z < CAVITY_Z1) put(o, TG, s.r, z < LUNG_Z1 ? -1.2 : -0.6, z < 552 ? pMed : pBelly);
      // akciğer kaslardan önce: karın arka duvarındaki psoas ve kuadratus lumborum üstte kalır
      if (z < LUNG_Z1) put(o, TG, s.lung, 0, pLung);
      const m = trunkPack(z, cfg.arms);
      if (m.shape) o.push({ shape: m.shape, p: pMus, pickName: m.nameAt });
    }),
  ];
}

/** Diyafram kubbeleri: akciğer tabanını örter, altı karın yağıdır (solunumla birlikte kayar) */
export function diaphragm(cfg: PhantomConfig): Structure[] {
  const pMus = props('muscle', { comp: 'muscle', label: 'diyafram' });
  // yalnızca akciğerin yerine geçer (kaslar ve omurga çevresi olduğu gibi kalır)
  const pAbd = props('fat', { tex: bellyTex, maskMaxW: 0.975, label: 'karın içi yağ' });
  const out: Structure[] = [
    structure('diyafram', DIA_Z0, 639, (z, o) => {
      const below = torsoSlice(z, cfg.arms).below;
      const shape = below && fieldShape(TG, below, 0), inner = below && fieldShape(TG, below, 2.8 - 1.4 * smooth(580, 625, z));
      if (!shape) return;
      o.push({ shape, p: pAbd });
      o.push({ shape, group: [{ shape }], hole: inner ? [{ shape: inner }] : undefined, p: pMus });
    }),
  ];
  // Krura (aortanın iki yanında)
  out.push(tube('diyafram krusu', smoothPath([[14, 26, 512, 3], [19, 30, 545, 4.6], [18, 28, 585, 6.4], [15, 24, 625, 5.6], [13, 26, 655, 3]]), pMus));
  out.push(tube('diyafram krusu', smoothPath([[-6, 24, 508, 3.4], [-10, 28, 545, 5.4], [-10, 25, 585, 7.4], [-11, 22, 630, 6.6], [-12, 24, 672, 3.4]]), pMus));
  return out;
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
