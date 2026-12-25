/**
 * Baş: saçlı deri, şakak ve ense kasları, kafatası (dış tabula / diploe / iç tabula), kafa tabanı,
 * orbitalar, paranazal sinüsler, kulak, yüz kemikleri, çene, dişler. Yüzeyler `skull.ts`
 * alanlarından gelir; beyin `brain.ts` içindedir.
 */
import { valueNoise3 } from '../../sim/noise3';
import { ell, ellipsoid, axisEllipsoid, props, seg, smoothPath, structure, tissueCh, tube, type TubePt } from '../primitives';
import { cone, elli, fieldShape, packMuscles, smax, smin, type MuscleSeed } from '../sdf';
import type { Ch4, Paint, PaintProps, PhantomConfig, Shape2D, Structure } from '../types';
import { brain } from './brain';
import { HABITUS_FAT } from './common';
import { HG, ethmoid, frontalSinus, headSlice, mastoidCells, maxSinus, nasal, orbit, sphenoidSinus } from './skull';

const muscle = (label: string) => props('muscle', { comp: 'muscle', label, tex: { kind: 'marble', amp: 0.04, scale: 3.2, seed: 91 } });
const put = (o: Paint[], shape: Shape2D | null, p: PaintProps, extra?: Partial<Paint>) => {
  if (shape) o.push({ shape, p, ...extra });
};

/* ------------------------------------------------------------------------ */
/* Yumuşak dokular                                                           */
/* ------------------------------------------------------------------------ */

const NAPE: MuscleSeed[] = [
  ['trapezius', (x, y, z) => cone(Math.abs(x), y, z, 9, 104, 128, 16, 86, 230, 2, 3)],
  ['semispinalis kapitis', (x, y, z) => cone(Math.abs(x), y, z, 15, 92, 136, 14, 62, 230, 7, 8)],
  ['splenius kapitis', (x, y, z) => cone(Math.abs(x), y, z, 48, 72, 150, 24, 68, 230, 4, 5)],
  ['rektus kapitis', (x, y, z) => cone(Math.abs(x), y, z, 12, 76, 158, 7, 52, 190, 5, 4)],
  ['oblikus kapitis', (x, y, z) => cone(Math.abs(x), y, z, 34, 62, 162, 12, 54, 190, 6, 5)],
  ['levator kası (kürek kemiğini kaldıran)', (x, y, z) => cone(Math.abs(x), y, z, 36, 44, 178, 40, 42, 240, 5, 7)],
  ['longus kapitis', (x, y, z) => cone(Math.abs(x), y, z, 10, 17, 160, 12, 22, 240, 5, 4)],
  ['skalen kaslar', (x, y, z) => cone(Math.abs(x), y, z, 24, 32, 196, 28, 30, 240, 4, 6)],
];
const JAW: MuscleSeed[] = [
  ['masseter', (x, y, z) => elli(Math.abs(x), y, z, 57, -26, 162, 6.5, 17, 27)],
  ['lateral pterigoid', (x, y, z) => cone(Math.abs(x), y, z, 24, -18, 144, 45, 6, 141, 8, 5)],
  ['medial pterigoid', (x, y, z) => cone(Math.abs(x), y, z, 22, -12, 154, 41, -2, 186, 7, 6)],
];

function headSoft(cfg: PhantomConfig): Structure[] {
  const k = HABITUS_FAT[cfg.habitus];
  const grow = (k - 1) * 3.4;
  const pSkin = props('skin', { comp: 'skin' });
  const pFat = props('fat', { label: 'deri altı yağ', tex: { kind: 'septa', amp: 0.05, scale: 6, seed: 93 } });
  const pGalea = props('softTissue', { label: 'kafa derisi bağ dokusu' });
  const pTemp = muscle('şakak kası (temporalis)');
  const pNape = muscle('ense kasları'), pJaw = muscle('çiğneme kasları');
  const pParotid = props('breast', { comp: 'gland', label: 'parotis', tex: { kind: 'noise', amp: 0.02, scale: 2.4, seed: 95 } });
  const pMimic = props('muscle', { comp: 'muscle', label: 'yüz kasları' });
  const env = new Float32Array(HG.nx * HG.ny);
  return [
    structure('baş derisi', -3, 236, (z, o) => {
      const s = headSlice(z);
      put(o, fieldShape(HG, s.skin, -grow), pSkin);
      put(o, fieldShape(HG, s.skin, 2.5), pFat);
      if (z < 150) put(o, fieldShape(HG, s.solid, -1.1), pGalea);
      if (s.temporalis) put(o, fieldShape(HG, s.temporalis), pTemp);
      if (z > 122) {
        // ense: oksipital kemiğin altından omuza
        for (let b = 0, i = 0; b < HG.ny; b++) {
          const y = HG.y0 + b * HG.h;
          for (let a = 0; a < HG.nx; a++, i++) {
            const x = Math.abs(HG.x0 + a * HG.h);
            env[i] = Math.max(s.skin[i] + (z < 180 ? 7.5 : 6), 14 - y, 132 - z + (98 - y) * 0.62, x - 58 + Math.max(0, 30 - y) * 1.4);
          }
        }
        const n = packMuscles(HG, z, env, NAPE, 1.7);
        put(o, n.shape, pNape, { pickName: n.nameAt });
      }
      if (z > 130 && z < 206) {
        for (let b = 0, i = 0; b < HG.ny; b++) {
          const y = HG.y0 + b * HG.h;
          for (let a = 0; a < HG.nx; a++, i++) {
            const x = HG.x0 + a * HG.h;
            let m = 1e9;
            for (const [, f] of JAW) m = Math.min(m, f(x, y, z));
            env[i] = Math.max(m, s.skin[i] + 6);
          }
        }
        const n = packMuscles(HG, z, env, JAW, 1.6);
        put(o, n.shape, pJaw, { pickName: n.nameAt });
      }
      // boyun yan kası ve kulak altı tükürük bezi deriyi izler
      if (z > 146 && z < 206) {
        for (let b = 0, i = 0; b < HG.ny; b++) {
          const y = HG.y0 + b * HG.h;
          for (let a = 0; a < HG.nx; a++, i++) env[i] = smax(cone(Math.abs(HG.x0 + a * HG.h), y, z, 58, 50, 150, 48, 16, 214, 8, 11.5), s.skin[i] + 4.2, 3);
        }
        put(o, fieldShape(HG, env), muscle('sternokleidomastoid'));
      }
      if (z > 136 && z < 186) {
        for (let b = 0, i = 0; b < HG.ny; b++) {
          const y = HG.y0 + b * HG.h;
          for (let a = 0; a < HG.nx; a++, i++) env[i] = smax(elli(Math.abs(HG.x0 + a * HG.h), y, z, 58, 13, 161, 12, 16, 24), s.skin[i] + 4.6, 3);
        }
        put(o, fieldShape(HG, env), pParotid);
      }
      // mimik kasları: derinin 6 mm altında ince tabaka
      if (z > 118 && z < 212) {
        for (let i = 0; i < env.length; i++) {
          const y = HG.y0 + ((i / HG.nx) | 0) * HG.h;
          env[i] = Math.max(Math.abs(s.skin[i] + 7.2) - 0.9, y + 48, Math.abs(z - 168) - 40);
        }
        put(o, fieldShape(HG, env), pMimic);
      }
    }),
    ...[-1, 1].map((s) => ellipsoid('kulak kıkırdağı', { c: [s * 82, 24, 124], r: [1.4, 11, 22], rot: [0, 0, s * -20] }, props('cartilage'))),
    ...[-1, 1].map((s) => ellipsoid('burun kıkırdağı', { c: [s * 3.4, -101, 141], r: [2, 7, 9] }, props('cartilage'))),
  ];
}

/* ------------------------------------------------------------------------ */
/* Kafatası                                                                  */
/* ------------------------------------------------------------------------ */

const AIR = tissueCh('air');
/** Hücreli hava boşlukları: 3B hücresel gürültünün hücre duvarları kemik kalır (F2 − F1). */
function cells(x: number, y: number, z: number, size: number, wall: number, seed: number): boolean {
  const u = x / size + 50, v = y / size + 50, w = z / size + 50;
  const iu = Math.floor(u), iv = Math.floor(v), iw = Math.floor(w);
  let f1 = 9, f2 = 9;
  for (let c = -1; c <= 1; c++)
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        let h = Math.imul(iu + a, 374761393) ^ Math.imul(iv + b, 668265263) ^ Math.imul(iw + c, 2147483647) ^ Math.imul(seed, 1274126177);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        h ^= h >>> 16;
        const dx = a + 0.15 + 0.7 * ((h & 255) / 255) - (u - iu), dy = b + 0.15 + 0.7 * (((h >>> 8) & 255) / 255) - (v - iv), dz = c + 0.15 + 0.7 * (((h >>> 16) & 255) / 255) - (w - iw);
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) f2 = d;
      }
  return (f2 - f1) * size > wall * 2;
}

/** Düğüm koordinatından dizin */
const node = (x: number, y: number) => Math.round((y - HG.y0) / HG.h) * HG.nx + Math.round((x - HG.x0) / HG.h);

/** Izgarada sürekli bir fonksiyonu şekle çevirir (yarısı değil tamamı; asimetrik yapılar için). */
function field(f: (x: number, y: number) => number): Shape2D | null {
  const d = new Float32Array(HG.nx * HG.ny);
  for (let b = 0, i = 0; b < HG.ny; b++) for (let a = 0; a < HG.nx; a++, i++) d[i] = f(HG.x0 + a * HG.h, HG.y0 + b * HG.h);
  return fieldShape(HG, d);
}

function skull(): Structure[] {
  const pCort = props('corticalBone');
  const pDip = props('diploe', { tex: { kind: 'trab', amp: 0.45, scale: 1.5, seed: 101 } });
  const pDense = props('denseBone', { label: 'petröz kemik' });
  const pMuc = props('softTissue', { label: 'orta kulak' });
  const pFluid = props('csf', { label: 'iç kulak' });
  const pAir = (label: string) => props('air', { label });
  const pCells = props('corticalBone', { label: 'mastoid hava hücreleri' });
  const out: Structure[] = [
    structure('kafatası', 2, 182, (z, o) => {
      const s = headSlice(z);
      put(o, fieldShape(HG, s.solid), pCort);
      // iki tabula arasında süngerimsi diploe
      put(o, fieldShape(HG, s.diploe), pDip);
      if (z > 104 && z < 158) {
        // petröz kemik: iç kulağı saran yoğun kapsül
        const pet = field((x, y) => {
          const ax = Math.abs(x);
          return Math.max(smin(cone(ax, y, z, 52, 34, 132, 24, 18, 131, 7.5, 5), elli(ax, y, z, 44, 27, 130, 9, 8, 8), 4), s.bone[node(x, y)] + 0.4);
        });
        put(o, pet, pDense);
      }
      if (z > 122 && z < 170) {
        const m = field((x, y) => mastoidCells(Math.abs(x), y, z));
        if (m) o.push({ shape: m, p: pCells, pick: (x, y) => (cells(x, y, z, 5.6, 0.42, 7) ? AIR : null) });
      }
    }),
  ];
  for (const s of [-1, 1]) {
    out.push(ellipsoid('orta kulak', { c: [s * 51, 27, 131], r: [2.6, 5.2, 6.5], rot: [0, 0, s * 20] }, pAir('orta kulak')));
    out.push(ellipsoid('orta kulak kemikçikleri', { c: [s * 51, 26, 128], r: [1, 1.9, 1.9] }, props('corticalBone', { label: 'orta kulak kemikçikleri' })));
    out.push(tube('dış kulak yolu', smoothPath([[s * 84, 21, 137, 4.4], [s * 72, 22, 136, 3.9], [s * 62, 25, 134, 3.4], [s * 53, 27, 133, 3.2]]), pAir('dış kulak yolu')));
    // iç kulak: salyangoz, vestibül, yarım daire kanalları
    const co: TubePt[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = i * 0.75, r = 3.7 - i * 0.2;
      co.push([s * (40 + r * Math.cos(a) * 0.75), 21 + r * Math.sin(a) * 0.75 - i * 0.16, 131 + r * Math.sin(a + 1.2), 0.85]);
    }
    out.push(tube('iç kulak', co, pFluid));
    out.push(ellipsoid('iç kulak', { c: [s * 43.5, 27, 129.5], r: [2, 2.9, 2.4] }, pFluid));
    const ring = (c: [number, number, number], u: [number, number, number], v: [number, number, number], r: number) => {
      const pts: TubePt[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * 5.4;
        pts.push([c[0] + r * (u[0] * Math.cos(a) + v[0] * Math.sin(a)), c[1] + r * (u[1] * Math.cos(a) + v[1] * Math.sin(a)), c[2] + r * (u[2] * Math.cos(a) + v[2] * Math.sin(a)), 0.62]);
      }
      out.push(tube('iç kulak', pts, pFluid));
    };
    ring([s * 47, 30, 128.6], [1, 0, 0], [0, 0.98, 0.17], 3.9);
    ring([s * 45, 27, 125], [s * 0.72, -0.7, 0], [0, 0, 1], 3.8);
    ring([s * 45, 34, 128], [s * 0.7, 0.72, 0], [0, 0, 1], 3.8);
    out.push(tube('iç kulak yolu', [[s * 22, 21, 131, 3.4], [s * 30, 23, 130.6, 2.8], [s * 37, 24.5, 130.2, 2.3]], props('csf', { label: 'iç kulak yolu (beyin omurilik sıvısı)' })));
    // karotis kanalı ve juguler çukur
    out.push(tube('internal karotis arter', smoothPath([[s * 30, 14, 182, 2.6], [s * 33, 17, 152, 2.6], [s * 32, 15, 140, 2.6], [s * 22, 9, 134, 2.6], [s * 12, 3, 129, 2.5], [s * 10.5, 0, 119, 2.4], [s * 10, -8, 114, 2.3], [s * 8.5, -4, 108, 2.1], [s * 10, -5, 104, 1.9]]), props('blood', { comp: 'artery' })));
    out.push(tube('sigmoid sinüs (venöz)', smoothPath([[s * 57, 74, 124, 3.6], [s * 53, 58, 132, 4], [s * 45, 46, 143, 4.2], [s * 35, 33, 150, 4.6], [s * 33, 26, 160, 4.4], [s * 33, 22, 182, 4.6]]), props('blood', { comp: 'venousSinus' })));
  }
  void pMuc;
  return out;
}

/* ------------------------------------------------------------------------ */
/* Yüz                                                                       */
/* ------------------------------------------------------------------------ */

function face(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const pCort = props('corticalBone', { label: 'yüz kemiği (maksilla, zigoma)' });
  const pTrab = props('trabecularBone', { label: 'yüz kemiği (maksilla, zigoma)', tex: { kind: 'trab', amp: 0.6, scale: 1.3, seed: 122 } });
  const pFat = props('fat', { label: 'orbita yağı' });
  const pMuc = props('softTissue', { label: 'burun mukozası', comp: 'gland', compScale: 0.6 });
  const pMus = props('muscle', { comp: 'muscle' });
  const air = (label: string) => props('air', { label });
  out.push(
    structure('yüz kemiği', 86, 178, (z, o) => {
      const s = headSlice(z);
      if (!s.face) return;
      put(o, fieldShape(HG, s.face), pCort);
      put(o, field((x, y) => { const i = node(x, y), ax = Math.abs(x); return Math.max(s.face![i], 1.4 - orbit(ax, y, z), 1.4 - maxSinus(ax, y, z), 1.4 - nasal(ax, y, z)) + 1.5; }), pTrab);
      const ext = (f: (ax: number, y: number, z: number) => number) => field((x, y) => f(Math.abs(x), y, z));
      if (z > 90 && z < 134) put(o, field((x, y) => { const i = node(x, y); return smax(smax(orbit(Math.abs(x), y, z), s.skin[i] + 3.4, 2), 1.8 - s.cav[i], 1); }), pFat);
      if (z > 104 && z < 126) {
        const e = ext(ethmoid);
        if (e) {
          o.push({ shape: e, p: air('etmoid hava hücreleri') });
          o.push({ shape: e, p: props('corticalBone', { label: 'etmoid hava hücreleri', opacity: 0.75 }), pick: (x, y) => (cells(x, y * 0.75, z, 8.5, 0.42, 17) ? null : tissueCh('corticalBone')) });
          o.push({ shape: seg(0, -74, 0.8, -28, 0.7), p: pCort });
        }
      }
      if (z > 113 && z < 137) {
        put(o, field((x, y) => sphenoidSinus(x, y, z)), air('sfenoid sinüs'));
      }
      if (z > 78 && z < 107) put(o, field((x, y) => frontalSinus(x, y, z)), air('frontal sinüs'));
      if (z > 130 && z < 162) put(o, ext(maxSinus), air('maksiller sinüs'));
      if (z > 110 && z < 161) {
        put(o, ext(nasal), pMuc);
        put(o, field((x, y) => nasal(Math.abs(x), y, z) + 1.5), air('nazal kavite'));
        // konkalar ve septum
        const w = 5 + 8.5 * Math.min(1, Math.max(0, (z - 110) / 32));
        for (const q of [-1, 1]) {
          if (z > 142 && z < 158) {
            const r = Math.sqrt(1 - ((z - 150) / 8) ** 2);
            o.push({ shape: ell(q * (w - 5.4), -56, 3.7 * r, 23 * r, q * 0.05), p: pMuc });
            o.push({ shape: seg(q * (w - 5.8), -74 + (1 - r) * 20, q * (w - 5), -40 - (1 - r) * 16, 0.5), p: pCort });
          }
          if (z > 126 && z < 143) {
            const r = Math.sqrt(1 - ((z - 134.5) / 8.5) ** 2);
            o.push({ shape: ell(q * (w - 6.4), -50, 2.5 * r, 17 * r, q * 0.08), p: pMuc });
            o.push({ shape: seg(q * (w - 6.7), -62 + (1 - r) * 12, q * (w - 5.8), -38 - (1 - r) * 10, 0.45), p: pCort });
          }
        }
        for (let y = -88; y < -20; y += 8) {
          const dv = (v: number) => 1.6 * Math.sin((v + 88) / 22) * Math.sin((z - 108) / 20);
          o.push({ shape: seg(dv(y), y, dv(y + 8), y + 8, 1.5), p: pMuc });
          if (y > -68) o.push({ shape: seg(dv(y), y, dv(y + 8), y + 8, 0.6), p: pCort });
        }
      }
    }),
  );
  // göz küresi, kaslar, optik sinir
  for (const s of [-1, 1]) {
    out.push(ellipsoid('medial rektus', { c: [s * 18.6, -41, 112.5], r: [2.1, 24, 5.2], rot: [0, 0, s * 5] }, pMus));
    out.push(ellipsoid('lateral rektus', { c: [s * 34.5, -39, 112.5], r: [2, 27, 5.2], rot: [0, 0, s * 29] }, pMus));
    out.push(ellipsoid('superior rektus', { c: [s * 26, -42, 101.5], r: [5, 25, 2.2], rot: [-4, 0, s * 17] }, pMus));
    out.push(ellipsoid('inferior rektus', { c: [s * 26, -42, 123.5], r: [5, 25, 2.2], rot: [4, 0, s * 17] }, pMus));
    out.push(tube('optik sinir kılıfı', smoothPath([[s * 30.5, -50, 112.5, 2.9], [s * 25, -36, 113.6, 2.7], [s * 14.5, -12, 112.6, 2.4], [s * 6, -5, 107, 2.2]]), props('csf', { label: 'optik sinir kılıfı' })));
    out.push(tube('optik sinir', smoothPath([[s * 30.5, -50, 112.5, 2.1], [s * 25, -36, 113.6, 2], [s * 14.5, -12, 112.6, 1.9], [s * 6, -5, 107, 1.9], [0, -2, 105.5, 2]]), props('whiteMatter', { label: 'optik sinir' })));
    out.push(ellipsoid('lakrimal bez (orbita)', { c: [s * 43.5, -59, 103.5], r: [2.8, 6.6, 5.6], rot: [0, 0, s * 35] }, props('softTissue', { label: 'gözyaşı bezi (orbita)', comp: 'gland' })));
    out.push(ellipsoid('sklera', { c: [s * 32.5, -62, 112], r: [12.4, 12.4, 12.4] }, props('softTissue', { label: 'sklera' })));
    out.push(ellipsoid('vitreus', { c: [s * 32.5, -62, 112], r: [11.2, 11.2, 11.2] }, props('vitreous')));
    out.push(ellipsoid('lens', { c: [s * 32.5, -70.6, 112], r: [4.5, 2, 4.5] }, props('lens')));
    // geniz çevresi ve tükürük bezleri
    out.push(ellipsoid('submandibuler bez', { c: [s * 34, -22, 208], r: [9, 13, 11] }, props('pancreas', { comp: 'gland' })));
    out.push(ellipsoid('torus tubarius', { c: [s * 11, -2, 148], r: [5, 6, 9] }, props('softTissue', { label: 'geniz duvarı' })));
    out.push(ellipsoid('stiloid çıkıntı', axisEllipsoid([s * 46, 22, 166], [s * -0.2, -0.24, 0.95], [16, 1.5, 1.5]), pCort));
  }
  // nazofarinks → orofarinks → hipofarinks
  const pharynx: TubePt[] = smoothPath([[0, -5, 147, 7.6], [0, 1, 154, 9], [0, 4, 168, 8], [0, 5, 190, 7.5], [0, 2, 210, 8], [0, -4, 230, 8.5], [0, -10, 246, 7]]);
  out.push(tube('farinks duvarı', pharynx.map((p) => [p[0], p[1] + 1, p[2], p[3] + 3.4] as TubePt), props('softTissue', { label: 'farinks duvarı' })));
  out.push(tube('farinks', pharynx, air('farinks')));
  // çene
  const pJaw = props('corticalBone', { label: 'mandibula' }), pJawIn = props('trabecularBone', { label: 'mandibula', tex: { kind: 'trab', amp: 0.6, scale: 1.4, seed: 124 } });
  for (const s of [-1, 1]) {
    out.push(ellipsoid('kondil', { c: [s * 53, 12, 137], r: [8.5, 4.4, 5.5], rot: [0, 0, s * 14] }, pJaw));
    out.push(ellipsoid('kondil içi', { c: [s * 53, 12, 137.5], r: [6.8, 2.8, 4] }, pJawIn));
    out.push(
      structure('mandibula ramus', 137, 200, (z, o) => {
        // yassı kemik: önde çene çıkıntısı, arkada kondil boynu
        const t = (z - 137) / 63, x = 52 - 5 * t, ya = 12 - 10 * t * t, yb = -14 - 16 * t * t;
        const notch = z < 152 ? (152 - z) / 15 : 0;
        const mid = (ya + yb) / 2;
        const bar = (y0: number, y1: number) => {
          if (Math.abs(y1 - y0) < 0.5) return;
          o.push({ shape: seg(s * x, y0, s * (x - 1.5), y1, 3.3), p: pJaw });
          o.push({ shape: seg(s * x, y0, s * (x - 1.5), y1, 1.5), p: pJawIn });
        };
        if (notch > 0) {
          bar(ya - 1, ya - 1 - (1 - notch) * (ya - mid));
          bar(yb + 1 + (1 - notch) * (mid - yb), yb + 1);
        } else bar(ya, yb);
      }),
    );
  }
  out.push(tube('mandibula gövdesi', smoothPath([
    [-46, -12, 194, 5.6], [-42, -32, 197, 6.4], [-31, -54, 201, 6.8], [-15, -69, 204, 7.4], [0, -74, 205, 8],
    [15, -69, 204, 7.4], [31, -54, 201, 6.8], [42, -32, 197, 6.4], [46, -12, 194, 5.6],
  ], 4), pJaw, { lumen: [pJawIn, 2.1] }));
  // dil ve ağız tabanı
  out.push(ellipsoid('ağız tabanı kasları', { c: [0, -36, 206], r: [23, 30, 10] }, props('muscle', { comp: 'muscle', tex: { kind: 'marble', amp: 0.06, scale: 3, seed: 97 } })));
  out.push(ellipsoid('dil', { c: [0, -35, 184], r: [24, 33, 20] }, props('muscle', { comp: 'muscle', tex: { kind: 'marble', amp: 0.08, scale: 3, seed: 96 } })));
  out.push(ellipsoid('dil septumu', { c: [0, -36, 182], r: [0.7, 26, 14] }, props('fat', { label: 'dil' })));
  out.push(ellipsoid('ağız boşluğu', { c: [0, -48, 166], r: [18, 20, 1.5] }, air('ağız boşluğu')));
  out.push(...teeth(cfg));
  return out;
}

function archPoint(t: number, upper: boolean): [number, number] {
  const w = upper ? 31 : 29;
  return [w * Math.sin(t * 1.25), (upper ? -75 : -72) + 44 * (1 - Math.cos(t * 1.25))];
}

function teeth(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const enamel = props('enamel', { label: 'diş' });
  const dentin = props('dentin', { label: 'diş' });
  const alvC = props('corticalBone', { label: 'diş yuvası (alveol)' });
  const alv = props('trabecularDense', { label: 'diş yuvası (alveol)', tex: { kind: 'trab', amp: 0.4, scale: 1.3, seed: 141 } });
  const amalgam = props('amalgam');
  const N = 16, OCC = 177;
  for (const upper of [true, false]) {
    const zc = OCC + (upper ? -5 : 5);
    out.push(
      structure(upper ? 'üst alveol' : 'alt alveol', upper ? 157 : OCC, upper ? OCC : 197, (z, o) => {
        const h = upper ? OCC - z : z - OCC; // oklüzal düzlemden uzaklık
        const pos = Array.from({ length: N }, (_, i) => {
          const t = -0.98 + (1.96 * i) / (N - 1);
          const [x, y] = archPoint(t, upper), a = Math.abs(t);
          return { x, y, r: a > 0.62 ? 5 : a > 0.3 ? 3.6 : 2.9, molar: a > 0.62, i, rot: t * 1.25 };
        });
        if (h > 8) {
          for (const q of pos) o.push({ shape: ell(q.x, q.y, q.r + 3.2, q.r + 3.4), p: alvC });
          for (const q of pos) o.push({ shape: ell(q.x, q.y, q.r + 1.9, q.r + 2.1), p: alv });
        }
        for (const q of pos) {
          const len = q.molar ? 19 : 21;
          if (h > len) continue;
          const taper = h < 8 ? 1 : 1 - 0.55 * ((h - 8) / (len - 8));
          const rx = q.r * taper * (q.molar ? 1 : 0.95), ry = q.r * taper * (q.molar ? 0.95 : 1.15);
          if (h < 8) o.push({ shape: ell(q.x, q.y, rx, ry, q.rot), p: enamel });
          o.push({ shape: ell(q.x, q.y, rx - (h < 8 ? 1.3 : 0), ry - (h < 8 ? 1.3 : 0), q.rot), p: dentin });
          o.push({ shape: ell(q.x, q.y, 0.7, 0.8), p: props('softTissue', { label: 'diş özü' }) });
          if (cfg.implant === 'dental' && q.molar && q.i % 3 !== 1 && Math.abs(z - zc) < 3.5) o.push({ shape: ell(q.x, q.y, q.r * 0.55, q.r * 0.5), p: amalgam });
        }
      }),
    );
  }
  return out;
}

export function head(cfg: PhantomConfig): { soft: Structure[]; bone: Structure[]; brain: Structure[]; face: Structure[] } {
  return { soft: headSoft(cfg), bone: skull(), brain: brain(cfg), face: face(cfg) };
}

void valueNoise3;
export type { Paint, Ch4 };
