/**
 * Baş: saçlı deri, kafatası (dış tabula / diploe / iç tabula), kafa tabanı (doldur–oy yaklaşımı),
 * beyin (gri/beyaz cevher, sulkuslar, ventriküller, bazal ganglionlar, talamus, kalsifikasyonlar,
 * beyin sapı, serebellum, sisternalar, Willis poligonu, dural sinüsler), orbitalar, paranazal
 * sinüsler, yüz kemikleri, mandibula, dişler, dil, tükürük bezleri.
 */
import { axisEllipsoid, ell, ellipsoid, ellipsoidSection, props, seg, smoothPath, structure, sweep, sweepSampler, tissueCh, tube, type SweepKey, type TubePt } from '../primitives';
import { valueNoise3 } from '../../sim/noise3';
import type { EllShape } from '../types';
import type { HalfPlane, Paint, PhantomConfig, Structure } from '../types';
import { HABITUS_FAT, interpTable } from './common';

export const SKULL_C: [number, number, number] = [0, 18, 103];
export const SKULL_R: [number, number, number] = [71, 94, 98];
/** saçlı deri kalınlığı (mm) */
const SCALP = 6;

/** Kafa dış hattı (saçlı deri) – orta habitus. [z, cx, cy, rx, ry] */
export const HEAD_KEYS: SweepKey[] = [
  [-3, 0, 22, 6, 7],
  [1, 0, 22, 32, 40],
  [7, 0, 21, 48, 62],
  [17, 0, 21, 61, 79],
  [32, 0, 20, 70, 90],
  [50, 0, 19, 76, 98],
  [70, 0, 18, 79, 101],
  [90, 0, 17, 80, 102],
  [108, 0, 15, 79, 102],
  [122, 0, 12, 77, 101],
  [138, 0, 10, 74, 98],
  [152, 0, 8, 69, 93],
  [168, 0, 6, 64, 87],
  [185, 0, 2, 59, 79],
  [200, 0, -4, 56, 71],
  [215, 0, -10, 52, 61],
  [228, 0, -16, 44, 50],
  [236, 0, -22, 22, 26],
];

const yClipTab = [
  [100, -400],
  [104, -90],
  [108, -64],
  [115, -48],
  [125, -32],
  [140, -16],
  [150, 4],
  [160, 24],
  [172, 46],
  [180, 70],
];
function vaultClip(z: number): HalfPlane[] | undefined {
  if (z <= 100) return undefined;
  const yc = interpTable(yClipTab, z, 1);
  return [{ nx: 0, ny: -1, d: -yc }]; // y ≥ yc
}

export function headSoft(cfg: PhantomConfig): Structure[] {
  const k = HABITUS_FAT[cfg.habitus];
  const fs = 1 + (k - 1) * 0.04;
  return [
    sweep('baş derisi', HEAD_KEYS, props('skin', { comp: 'skin' }), {
      scaleX: fs,
      scaleY: fs,
      layers: [
        [props('fat'), 1.8],
        [props('softTissue', { comp: 'muscle' }), 3.2 * Math.min(1.6, k)],
      ],
    }),
    ellipsoid('burun', { c: [0, -98, 142], r: [12, 16, 26] }, props('skin', { comp: 'skin' })),
    ellipsoid('burun kıkırdağı', { c: [0, -100, 150], r: [9, 11, 16] }, props('cartilage')),
    ...[-1, 1].map((s) => ellipsoid('kulak kepçesi', { c: [s * 80, 26, 132], r: [5, 16, 28], rot: [0, 0, s * -12] }, props('skin', { comp: 'skin' }))),
    ...[-1, 1].map((s) => ellipsoid('kulak kıkırdağı', { c: [s * 80, 26, 132], r: [2, 13, 24], rot: [0, 0, s * -12] }, props('cartilage'))),
    ...[-1, 1].map((s) => ellipsoid('masseter', { c: [s * 52, -18, 186], r: [9, 18, 24] }, props('muscle', { comp: 'muscle' }))),
    ...[-1, 1].map((s) => ellipsoid('temporal kas', { c: [s * 70, -10, 95], r: [5, 30, 30] }, props('muscle', { comp: 'muscle' }))),
  ];
}

const headSampler = sweepSampler(HEAD_KEYS);
/** Kafa dış hattından içe doğru `inset` mm kesit (kafatası/beyin boşluğu ile tutarlı). */
export function headSection(z: number, inset: number, apExtra = 0): EllShape | null {
  // Kafatası tabanı bölgesinde dış hat yüz/boyun içerdiği için z>100'de hattı dondur.
  const zz = Math.min(z, 112);
  const r = headSampler.at(zz);
  if (!r) return null;
  let rx = r[2] - inset + apExtra * 0.35, ry = r[3] - inset - apExtra;
  let cy = r[1];
  if (z > 112) {
    // taban: elipsoidal daralma (verteks–taban yüksekliği ~ 98 mm ellipsoid gibi)
    const t = (z - 112) / (SKULL_C[2] + SKULL_R[2] - 4 - 112);
    if (t >= 1) return null;
    const f = Math.sqrt(Math.max(0, 1 - t * t));
    rx *= f;
    ry *= f;
    cy += (1 - f) * 10;
  }
  if (rx < 0.5 || ry < 0.5) return null;
  return ell(r[0], cy, rx, ry);
}

export function skull(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const pCort = props('corticalBone');
  const pDip = props('diploe', { tex: { kind: 'trab', amp: 0.5, scale: 1.4, seed: 101 } });
  const pBase = props('diploe', { tex: { kind: 'trab', amp: 0.35, scale: 1.6, seed: 102 } });
  out.push(
    structure('kafatası', 0, 182, (z, o) => {
      const clip = vaultClip(z);
      const a = headSection(z, SCALP), b = headSection(z, SCALP + 1.8, 0.2), c = headSection(z, SCALP + 4.4, 1.5), d = headSection(z, SCALP + 5.8, 1.6);
      if (a) o.push({ shape: a, p: pCort, clip });
      if (b) o.push({ shape: b, p: pDip, clip });
      if (c) o.push({ shape: c, p: pCort, clip });
      // kafa tabanı dolgusu (sonra oyulur)
      if (d && z > 103) o.push({ shape: d, p: pBase, clip });
    }),
  );
  void cfg;
  return out;
}

/* ------------------------------------------------------------------------ */
/* Korteks kıvrımları                                                         */
/* ------------------------------------------------------------------------ */

const CSF = tissueCh('csf'), GRAY = tissueCh('grayMatter'), WHITE = tissueCh('whiteMatter');
/** korteks (gri cevher) kalınlığı, mm */
const CORTEX = 2.9;

/** Sulkus alanı: sıfır düzey kümesi sulkus tabakalarını verir (yüzey üzerinde ~14 mm aralıklı). */
function sulcalField(x: number, y: number, z: number): number {
  return 0.72 * valueNoise3(x / 12.5 + 60, y / 12.5 + 60, z / 12.5 + 60, 17) + 0.28 * valueNoise3(x / 5.6 + 60, y / 5.6 + 60, z / 5.6 + 60, 23) - 0.5;
}

/**
 * Yüzey altı derinliği `d` ve yüzeydeki izdüşümü p=(px,py,pz) olan nokta için doku seçer:
 * sulkuslar yüzeye dik BOS yarıkları, çevreleri korteks, derini beyaz cevherdir.
 * @returns 0 BOS, 1 gri, 2 beyaz
 */
function cortexAt(d: number, px: number, py: number, pz: number, shrink: number, deep = 1, curl = 1): 0 | 1 | 2 {
  if (d > 25) return 2;
  // derine indikçe hafif kıvrılan sulkus tabakaları
  const bend = d * 0.6 * curl;
  const qx = px + bend * (valueNoise3(px / 13 + 30, py / 13 + 30, pz / 13 + 30, 31) - 0.5) * 2;
  const qy = py + bend * (valueNoise3(px / 13 + 30, py / 13 + 30, pz / 13 + 30, 37) - 0.5) * 2;
  const depth = deep * (5 + 17 * valueNoise3(px / 21 + 30, py / 21 + 30, pz / 21 + 30, 41));
  const wide = 0.55 + 0.8 * valueNoise3(px / 27 + 30, py / 27 + 30, pz / 27 + 30, 43);
  const f = sulcalField(qx, qy, pz);
  if (d < CORTEX && Math.abs(f) > 0.12) return 1;
  const e = 1.4;
  const gx = (sulcalField(qx + e, qy, pz) - f) / e, gy = (sulcalField(qx, qy + e, pz) - f) / e, gz = (sulcalField(qx, qy, pz + e) - f) / e;
  const lat = (Math.abs(f) / Math.max(0.012, Math.hypot(gx, gy, gz))) * shrink;
  const open = d < depth ? wide * (0.3 + 0.75 * Math.sqrt(1 - d / depth)) : 0;
  const below = Math.max(0, d - depth);
  if (below === 0 && lat < open) return 0;
  if (d < CORTEX) return 1;
  const dist = Math.hypot(Math.max(0, lat - open), below);
  return dist < CORTEX ? 1 : 2;
}
const PICK_CH = [CSF, GRAY, WHITE];
const PICK_NAME = ['sulkus (beyin omurilik sıvısı)', 'gri cevher (beyin kabuğu)', 'beyaz cevher'];

/** Bu düzeyin altında beyin, kafa tabanı çukurlarına oturan loblarla temsil edilir. */
const LOBE_Z0 = 103;

/** Elipsoid biçimli bir beyin lobu için kortikal boyama. */
function cortexLobe(name: string, c: [number, number, number], r: [number, number, number], rz: number): Structure {
  const sec = ellipsoidSection({ c, r, rot: [0, 0, rz] });
  const pB = props('grayMatter', { comp: 'brain' });
  const rm = (r[0] + r[1] + r[2]) / 3;
  const cr = Math.cos((rz * Math.PI) / 180), sr = Math.sin((rz * Math.PI) / 180);
  return structure(name, Math.max(LOBE_Z0, sec.zMin), sec.zMax, (z, o) => {
    const a = sec.at(z);
    if (!a) return;
    const w = (z - c[2]) / r[2];
    const at = (x: number, y: number): 0 | 1 | 2 => {
      const dx = x - c[0], dy = y - c[1];
      const u = (dx * cr + dy * sr) / r[0], v = (-dx * sr + dy * cr) / r[1];
      const rho = Math.sqrt(u * u + v * v + w * w);
      if (rho < 0.05) return 2;
      const k = 1 / rho;
      return cortexAt((1 - rho) * rm, c[0] + dx * k, c[1] + dy * k, c[2] + (z - c[2]) * k, Math.min(1, rho));
    };
    o.push({ shape: a, p: pB, pick: (x, y) => PICK_CH[at(x, y)], pickName: (x, y) => PICK_NAME[at(x, y)] });
  });
}

/** Beyin ve kafa içi yapılar. */
export function brain(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const C = SKULL_C, R = SKULL_R;
  const cav = { at: (z: number) => headSection(z, SCALP + 5.8, 1.6) };
  const br = { at: (z: number) => headSection(z, SCALP + 7.4, 1.6) };
  const pCsf = props('csf', { label: 'beyin omurilik sıvısı' });
  const pVent = props('csf');
  const pGray = props('grayMatter', { comp: 'brain' });
  const pWhite = props('whiteMatter', { comp: 'brain', label: 'beyaz cevher' });
  const pBG = props('basalGanglia', { comp: 'brain', opacity: 0.8 });
  const pDura = props('dura', { label: 'falks (beyin zarı)' });
  void cfg;
  // Verteks yüzeyinin yüksekliği: en geniş kesite göre normalize yarıçap → yüzeyin z'si
  const ref = br.at(94)!;
  const zTop = new Float32Array(102);
  for (let i = 0; i <= 101; i++) {
    let z = 94;
    for (let q = 94; q >= 3; q -= 0.5) {
      const e = br.at(q);
      if (!e || e.rx / ref.rx < i / 100) break;
      z = q;
    }
    zTop[i] = z;
  }
  // serebral hemisferler (tentoryum üstü), z ≤ 106
  out.push(
    structure('beyin', 0, 103.5, (z, o) => {
      const a = cav.at(z), b = br.at(z);
      if (a) o.push({ shape: a, p: pCsf });
      if (!b) return;
      // interhemisferik fissürün açık olduğu y aralıkları (korpus kallozum düzeyinde kapalı)
      const cc = z < 48 ? 1 : Math.max(0, 1 - (z - 48) / 8);
      const yF = b.cy - b.ry * (0.34 - 0.34 * cc) , yB = b.cy + b.ry * (0.42 - 0.42 * cc);
      const at = (x: number, y: number): 0 | 1 | 2 => {
        const dx = x - b.cx, dy = y - b.cy;
        const u = dx / b.rx, v = dy / b.ry;
        const rho = Math.sqrt(u * u + v * v);
        const r2 = Math.hypot(dx, dy);
        const lat = rho > 1e-3 ? r2 * (1 / rho - 1) : b.rx;
        const qn = Math.hypot(dx / ref.rx, dy / ref.ry);
        const vert = Math.max(0.01, z - zTop[Math.min(101, Math.round(qn * 100))]);
        const d = (Math.max(0, lat) * vert) / Math.hypot(Math.max(0.01, lat), vert);
        // merkezden yüzeye izdüşüm (72 mm referans küre)
        const px = dx, py = dy * 0.78, pz = (z - 92) * 0.95;
        const pr = Math.max(6, Math.hypot(px, py, pz));
        const k = 74 / pr;
        let t = cortexAt(d, px * k, py * k, pz * k, Math.min(1.1, pr / 74));
        // iç yüz (medial) korteksi ve singulat/parieto-oksipital sulkuslar
        const ax = Math.abs(x);
        if (ax < 16 && t !== 0) {
          const gap = Math.max(0, Math.min(Math.max(0, y - yF), Math.max(0, yB - y)));
          const dm = Math.hypot(Math.max(0, ax - 1.2), gap);
          if (dm < 16) {
            const m = cortexAt(dm, (x < 0 ? -140 : 140) + y * 0.4, y, z * 1.1, 1, 0.55, 1.8);
            if (m < t) t = m;
          }
        }
        return t;
      };
      o.push({ shape: b, p: pGray, pick: (x, y) => PICK_CH[at(x, y)], pickName: (x, y) => PICK_NAME[at(x, y)] });
    }),
  );
  // kafa tabanı kompartmanları: [ad, merkez, yarıçap, rot]
  const comps: [string, [number, number, number], [number, number, number], number][] = [
    ['frontal lob tabanı', [0, -26, 98], [54, 46, 15], 0],
    ['temporal lob', [-44, 0, 118], [25, 40, 24], -10],
    ['temporal lob', [44, 0, 118], [25, 40, 24], 10],
    ['oksipital lob', [0, 66, 106], [60, 42, 24], 0],
  ];
  for (const [name, c, r, rz] of comps) {
    const rim = ellipsoid('beyin omurilik sıvısı', { c, r: [r[0] + 1.6, r[1] + 1.6, r[2] + 1.6], rot: [0, 0, rz] }, pCsf);
    rim.zMin = Math.max(LOBE_Z0, rim.zMin);
    out.push(rim);
    out.push(cortexLobe(name, c, r, rz));
  }
  out.push(ellipsoid('beyin omurilik sıvısı', { c: [0, 52, 140], r: [61.6, 47.6, 30.6] }, pCsf));
  out.push(ellipsoid('beyincik (serebellum)', { c: [0, 52, 140], r: [60, 46, 29] }, pGray));
  // derin gri cevher
  for (const s of [-1, 1]) {
    out.push(ellipsoid('insula', { c: [s * 41, 2, 88], r: [4.4, 23, 15], rot: [0, 0, s * 5] }, pGray));
    out.push(ellipsoid('silvian fissür', { c: [s * 47, 0, 91], r: [2.4, 23, 16], rot: [0, 0, s * 6] }, pCsf));
    // silvian fissürün beyin yüzeyine açılan kısmı
    out.push(tube('silvian fissür', smoothPath([[s * 47, -14, 92, 1.9], [s * 56, -20, 94, 1.7], [s * 66, -22, 96, 1.6]]), pCsf));
    out.push(ellipsoid('kaudat nükleus', { c: [s * 14.5, -13, 78], r: [6, 11, 12], rot: [0, 0, s * -14] }, pBG));
    out.push(tube('kaudat nükleus', smoothPath([[s * 15, -6, 68, 4.5], [s * 17, 8, 62, 3.8], [s * 21, 24, 64, 3]]), pBG));
    out.push(ellipsoid('putamen', { c: [s * 28, 2, 84], r: [5, 16.5, 12], rot: [0, 0, s * 12] }, pBG));
    out.push(ellipsoid('globus pallidus', { c: [s * 21, 5, 86], r: [4.2, 9, 8], rot: [0, 0, s * 26] }, props('basalGanglia', { comp: 'brain', opacity: 0.7 })));
    out.push(ellipsoid('talamus', { c: [s * 11, 21, 83], r: [9, 14, 11], rot: [0, 0, s * -24] }, pBG));
  }
  // ventriküller: gövde + birbirine bağlanan boynuzlar
  for (const s of [-1, 1]) {
    out.push(ellipsoid('lateral ventrikül', { c: [s * 10, 4, 61], r: [5, 26, 7.5], rot: [0, 0, s * -7] }, pVent));
    out.push(ellipsoid('lateral ventrikül (ön boynuz)', { c: [s * 10.5, -21, 73], r: [4.6, 14, 11], rot: [0, 0, s * 22] }, pVent));
    out.push(tube('lateral ventrikül', smoothPath([[s * 8, -8, 63, 4.6], [s * 10, 14, 60, 5], [s * 16, 32, 64, 5.6], [s * 23, 44, 72, 6.6], [s * 26, 50, 80, 6.4], [s * 24, 64, 85, 4], [s * 21, 76, 87, 2]], 3), pVent));
    out.push(tube('lateral ventrikül (temporal boynuz)', smoothPath([[s * 26, 48, 80, 5], [s * 33, 32, 94, 3.4], [s * 35, 12, 104, 2.8], [s * 32, -6, 108, 2]], 3), pVent));
    out.push(ellipsoid('koroid pleksus', { c: [s * 23.5, 47, 76], r: [2.6, 3.4, 3] }, props('choroidCalc', { comp: 'choroid' })));
  }
  out.push(ellipsoid('3. ventrikül', { c: [0, 14, 86], r: [2.4, 15, 11] }, pVent));
  out.push(ellipsoid('pineal kalsifikasyon', { c: [0, 38, 84], r: [2.4, 2.6, 2.4] }, props('pinealCalc')));
  // interhemisferik fissür ve falks
  out.push(
    structure('falks (beyin zarı)', 3, 100, (z, o) => {
      const b = br.at(z);
      if (!b) return;
      const cc = z < 48 ? 1 : Math.max(0, 1 - (z - 48) / 8);
      const y0 = b.cy - b.ry, y1 = b.cy + b.ry;
      const yF = b.cy - b.ry * (0.34 - 0.34 * cc), yB = b.cy + b.ry * (0.42 - 0.42 * cc);
      const wob = (y: number) => 1.1 * Math.sin(y / 15 + z / 24);
      const run = (a0: number, a1: number, r: number, p: typeof pCsf) => {
        for (let y = a0; y < a1; y += 7) o.push({ shape: seg(wob(y), y, wob(y + 7), Math.min(a1, y + 7), r), p });
      };
      run(y0 - 1, yF, 1.15, pCsf);
      run(yB, y1 + 1, 1.15, pCsf);
      run(y0 - 1, yF - 7, 0.5, pDura);
      run(yB + 5, y1 + 1, 0.5, pDura);
    }),
  );
  // orta beyin, sisternalar, beyin sapı, serebellum
  out.push(ellipsoid('suprasellar sisterna', { c: [0, -4, 106], r: [13, 9, 5] }, pCsf));
  out.push(ellipsoid('ambiens sisterna', { c: [0, 22, 102], r: [19, 18, 6] }, pCsf));
  out.push(ellipsoid('mezensefalon', { c: [0, 20, 102], r: [14, 12, 8] }, pWhite));
  out.push(ellipsoid('interpedinküler sisterna', { c: [0, 10, 104], r: [4, 4, 5] }, pCsf));
  out.push(ellipsoid('kuadrigeminal sisterna', { c: [0, 40, 100], r: [9, 5, 6] }, pCsf));
  out.push(ellipsoid('beyincik (serebellum)', { c: [-25, 62, 142], r: [30, 27, 20] }, props('grayMatter', { comp: 'brain', tex: { kind: 'noise', amp: 0.008, scale: 1.6, seed: 113 } })));
  out.push(ellipsoid('beyincik (serebellum)', { c: [25, 62, 142], r: [30, 27, 20] }, props('grayMatter', { comp: 'brain', tex: { kind: 'noise', amp: 0.008, scale: 1.6, seed: 114 } })));
  for (const s of [-1, 1]) out.push(ellipsoid('beyincik beyaz cevheri', { c: [s * 23, 55, 139], r: [14, 8, 10], rot: [0, 0, s * 28] }, props('whiteMatter', { comp: 'brain', opacity: 0.7 })));
  out.push(ellipsoid('prepontin sisterna', { c: [0, 10, 132], r: [13, 5, 16] }, pCsf));
  out.push(ellipsoid('pons', { c: [0, 26, 130], r: [17, 13, 15] }, pWhite));
  out.push(ellipsoid('medulla', { c: [0, 32, 158], r: [10, 10, 14] }, pWhite));
  out.push(ellipsoid('4. ventrikül', { c: [0, 46, 134], r: [8, 4.5, 9] }, pVent));
  out.push(ellipsoid('sisterna magna', { c: [0, 88, 160], r: [14, 9, 9] }, pCsf));
  // Willis poligonu ve damarlar
  const art = props('blood', { comp: 'artery' });
  out.push(tube('baziler arter', smoothPath([[0, 14, 156, 1.7], [0, 10, 132, 1.8], [0, 8, 110, 1.8]]), art));
  for (const s of [-1, 1]) {
    out.push(tube('MCA', smoothPath([[s * 12, -4, 112, 1.6], [s * 26, -6, 106, 1.5], [s * 40, -2, 100, 1.3], [s * 50, 4, 90, 1]]), art));
    out.push(tube('ACA', smoothPath([[s * 12, -4, 112, 1.3], [s * 3, -14, 104, 1.2], [s * 2, -36, 92, 1.1], [s * 2, -50, 70, 1]]), art));
    out.push(tube('PCA', smoothPath([[0, 8, 110, 1.4], [s * 14, 16, 106, 1.3], [s * 24, 34, 100, 1.2], [s * 22, 60, 96, 1]]), art));
    out.push(tube('transvers sinüs', smoothPath([[0, 100, 120, 3.6], [s * 40, 92, 124, 3.8], [s * 58, 62, 136, 4], [s * 50, 46, 150, 4]]), props('blood', { comp: 'venousSinus' })));
  }
  // süperior sagittal sinüs (iç tabla boyunca orta hat)
  const sss: TubePt[] = [];
  for (let a = -1.0; a <= 1.9; a += 0.25) {
    const ry = R[1] - 7.5, rz = R[2] - 7.5;
    sss.push([0, C[1] + Math.sin(a) * ry, C[2] - Math.cos(a) * rz, 3.2]);
  }
  out.push(tube('süperior sagittal sinüs', smoothPath(sss, 2), props('blood', { comp: 'venousSinus' })));
  out.push(tube('düz sinüs', smoothPath([[0, 42, 86, 2.4], [0, 70, 100, 2.6], [0, 98, 118, 3]]), props('blood', { comp: 'venousSinus' })));
  return out;
}

/** Kafa tabanı kemikleri, orbitalar, sinüsler, yüz iskeleti, dişler. */
export function face(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const pCort = props('corticalBone');
  const pDense = props('denseBone');
  const pDip = props('diploe', { tex: { kind: 'trab', amp: 0.4, scale: 1.4, seed: 121 } });
  const pTrab = props('trabecularBone', { tex: { kind: 'trab', amp: 0.6, scale: 1.3, seed: 122 } });
  const pAir = props('air');
  const pFat = props('fat');
  const pMuc = props('softTissue');
  // petröz kemikler
  for (const s of [-1, 1]) {
    out.push(ellipsoid('petröz kemik', axisEllipsoid([s * 44, 36, 136], [s * 0.78, 0.6, 0.12], [28, 8, 9]), pDense));
    out.push(ellipsoid('iç kulak', { c: [s * 38, 32, 134], r: [3, 3, 3] }, pMuc));
    out.push(ellipsoid('mastoid hava hücreleri', { c: [s * 62, 50, 148], r: [9, 13, 14] }, props('diploe', { tex: { kind: 'mottle', amp: 1, scale: 2.2, seed: 123 + s, thr: -0.05 } })));
    out.push(tube('dış kulak yolu', [[s * 82, 24, 136, 3.8], [s * 70, 26, 136, 3.5], [s * 56, 28, 135, 3]], pAir));
    out.push(ellipsoid('orta kulak', { c: [s * 50, 28, 134], r: [4, 5, 4] }, pAir));
    // büyük kanat
    out.push(structure('sfenoid büyük kanat', 108, 142, (_z, o) => o.push({ shape: seg(s * 26, -30, s * 58, -14, 2.6), p: pCort })));
  }
  // sfenoid gövde + sinüs, klivus
  out.push(ellipsoid('sfenoid gövdesi', { c: [0, 2, 132], r: [22, 24, 20] }, pDip));
  out.push(ellipsoid('sfenoid sinüs', { c: [0, -8, 132], r: [15, 14, 12] }, pAir));
  out.push(ellipsoid('sella', { c: [0, 6, 115], r: [7, 6, 5] }, props('softTissue')));
  out.push(ellipsoid('klivus', axisEllipsoid([0, 12, 145], [0, 0.5, 0.86], [22, 10, 7]), pDip));
  // orbitalar
  for (const s of [-1, 1]) {
    const oc: [number, number, number] = [s * 33, -58, 122];
    out.push(ellipsoid('orbita duvarı', { c: oc, r: [22, 38, 21], rot: [0, 0, s * -12] }, pCort));
    out.push(ellipsoid('orbita yağı', { c: oc, r: [20, 36, 19], rot: [0, 0, s * -12] }, pFat));
    out.push(ellipsoid('medial rektus', { c: [s * 19, -56, 122], r: [3, 18, 4.5], rot: [0, 0, s * -5] }, props('muscle', { comp: 'muscle' })));
    out.push(ellipsoid('lateral rektus', { c: [s * 46, -56, 122], r: [3, 18, 4.5], rot: [0, 0, s * -18] }, props('muscle', { comp: 'muscle' })));
    out.push(tube('optik sinir', [[s * 31, -64, 122, 2.6], [s * 22, -40, 121, 2.4], [s * 12, -18, 118, 2.2]], props('whiteMatter')));
    out.push(ellipsoid('sklera', { c: [s * 32, -74, 121], r: [12.8, 12.8, 12.8] }, props('softTissue')));
    out.push(ellipsoid('vitreus', { c: [s * 32, -74, 121], r: [11.6, 11.6, 11.6] }, props('vitreous')));
    out.push(ellipsoid('lens', { c: [s * 32, -84, 121], r: [4.4, 1.9, 4.4] }, props('lens')));
    out.push(ellipsoid('göz kapağı', { c: [s * 32, -88, 121], r: [12, 2.5, 10] }, props('skin')));
    // maksiller sinüs
    out.push(ellipsoid('maksiller sinüs duvarı', { c: [s * 32, -48, 154], r: [20, 23, 21] }, pCort));
    out.push(ellipsoid('maksiller sinüs', { c: [s * 32, -48, 154], r: [18, 21, 19] }, pAir));
    // zigoma ve zigomatik ark
    out.push(ellipsoid('zigoma', { c: [s * 52, -64, 134], r: [10, 10, 14] }, pCort));
    out.push(ellipsoid('zigoma iç', { c: [s * 52, -64, 134], r: [8, 8, 12] }, pTrab));
    out.push(tube('zigomatik ark', smoothPath([[s * 54, -62, 140, 4], [s * 64, -38, 142, 4], [s * 67, -12, 141, 4], [s * 60, 8, 140, 3.6]]), pCort));
    // pterigoid kaslar, parotis, submandibuler bez
    out.push(ellipsoid('pterigoid kas', { c: [s * 30, 2, 174], r: [9, 13, 16] }, props('muscle', { comp: 'muscle' })));
    out.push(ellipsoid('parotis', { c: [s * 47, 22, 180], r: [12, 16, 24] }, props('breast', { comp: 'gland' })));
    out.push(ellipsoid('submandibuler bez', { c: [s * 32, -22, 228], r: [10, 12, 10] }, props('pancreas', { comp: 'gland' })));
  }
  // etmoid hava hücreleri
  out.push(ellipsoid('etmoid', { c: [0, -52, 122], r: [12, 26, 16] }, props('diploe', { tex: { kind: 'mottle', amp: 1, scale: 2.4, seed: 131, thr: -0.25 } })));
  // frontal sinüs
  out.push(ellipsoid('frontal kemik kalınlaşması', { c: [0, -71, 86], r: [20, 9, 13] }, pDip));
  out.push(ellipsoid('frontal sinüs', { c: [-7.5, -71, 88], r: [6.6, 4.6, 9] }, pAir));
  out.push(ellipsoid('frontal sinüs', { c: [8.5, -70.5, 86], r: [8, 4.4, 8] }, pAir));
  // nazal kavite
  out.push(ellipsoid('nazal kavite', { c: [0, -56, 150], r: [14, 38, 23] }, pAir));
  out.push(structure('nazal septum', 126, 174, (_z, o) => o.push({ shape: seg(0, -92, 0, -22, 1.1), p: pCort })));
  for (const s of [-1, 1]) {
    out.push(ellipsoid('alt konka', { c: [s * 10, -52, 160], r: [4, 24, 6] }, pMuc));
    out.push(ellipsoid('orta konka', { c: [s * 8, -50, 146], r: [3, 20, 5] }, pMuc));
  }
  // nazofarinks
  out.push(tube('farinks', smoothPath([[0, 2, 142, 8], [0, 8, 160, 9], [0, 10, 180, 8.5], [0, 6, 205, 8], [0, -2, 228, 8.5], [0, -10, 244, 7]]), pAir));
  // sert damak
  out.push(ellipsoid('sert damak', { c: [0, -48, 178], r: [24, 30, 2.6] }, pCort));
  // mandibula
  for (const s of [-1, 1]) {
    out.push(tube('mandibula ramus', smoothPath([[s * 52, 14, 142, 5.5], [s * 51, 9, 168, 5], [s * 48, 2, 196, 6], [s * 45, -10, 212, 6.5]]), pCort, { lumen: [pTrab, 2] }));
    out.push(tube('koronoid', [[s * 47, -6, 150, 3], [s * 49, 0, 176, 3.4]], pCort));
    out.push(ellipsoid('kondil', { c: [s * 52, 16, 138], r: [9, 5, 6] }, pCort));
  }
  out.push(
    tube('mandibula gövdesi', smoothPath([
      [-45, -10, 212, 6.5],
      [-38, -36, 218, 7],
      [-24, -60, 222, 7.5],
      [0, -74, 226, 8],
      [24, -60, 222, 7.5],
      [38, -36, 218, 7],
      [45, -10, 212, 6.5],
    ], 3), pCort, { lumen: [pTrab, 2.2] }),
  );
  // dil, ağız boşluğu
  out.push(ellipsoid('dil', { c: [0, -34, 200], r: [26, 32, 17] }, props('muscle', { comp: 'muscle' })));
  out.push(ellipsoid('ağız boşluğu', { c: [0, -54, 197], r: [18, 12, 2.2] }, pAir));
  // dişler
  out.push(...teeth(cfg));
  return out;
}

function archPoint(t: number, upper: boolean): [number, number] {
  // t ∈ [-1, 1] ark boyunca
  const w = upper ? 31 : 29;
  const x = w * Math.sin(t * 1.25);
  const y = (upper ? -74 : -70) + 44 * (1 - Math.cos(t * 1.25));
  return [x, y];
}

function teeth(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const enamel = props('enamel');
  const dentin = props('dentin');
  const alv = props('trabecularDense', { tex: { kind: 'trab', amp: 0.4, scale: 1.3, seed: 141 } });
  const amalgam = props('amalgam');
  const N = 14;
  for (const upper of [true, false]) {
    const zc = upper ? 192 : 205; // oklüzal düzlem ~198
    out.push(
      structure(upper ? 'üst alveol' : 'alt alveol', upper ? 178 : 199, upper ? 197 : 216, (z, o) => {
        // alveol kemiği (kök bölgesi)
        const inRoot = upper ? z < 190 : z > 206;
        for (let i = 0; i < N; i++) {
          const t = -0.95 + (1.9 * i) / (N - 1);
          const [x, y] = archPoint(t, upper);
          const molar = Math.abs(t) > 0.55;
          const r = molar ? 5.2 : Math.abs(t) > 0.3 ? 4.2 : 3.4;
          if (inRoot) o.push({ shape: ell(x, y, r + 2.5, r + 2.5), p: alv });
          const crown = upper ? z >= 190 : z <= 206;
          o.push({ shape: ell(x, y, r, r * 0.85), p: crown ? enamel : dentin });
          if (crown) o.push({ shape: ell(x, y, r * 0.55, r * 0.45), p: dentin });
          if (cfg.implant === 'dental' && molar && (i % 3 !== 1) && Math.abs(z - zc) < 3.5) o.push({ shape: ell(x, y, r * 0.55, r * 0.5), p: amalgam });
        }
      }),
    );
  }
  return out;
}

export function head(cfg: PhantomConfig): { soft: Structure[]; bone: Structure[]; brain: Structure[]; face: Structure[] } {
  return { soft: headSoft(cfg), bone: skull(cfg), brain: brain(cfg), face: face(cfg) };
}

export type { Paint };
