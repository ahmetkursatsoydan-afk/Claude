/**
 * Beyin: kafa içi boşluğu dolduran beyin omurilik sıvısı, kıvrımlı kabuk (gri cevher), beyaz cevher,
 * silvian fissür ve insula, derin çekirdekler, ventriküller, beyin sapı, sisternalar, beyincik,
 * falks ve tentoryum, damarlar ve venöz sinüsler. Yüzeyler `skull.ts` boşluğundan gelir.
 */
import { valueNoise3 } from '../../sim/noise3';
import { ellipsoid, props, seg, smoothPath, structure, tissueCh, tube, type TubePt } from '../primitives';
import { cone, elli, fieldShape, hyp, readField, smax, smin, smooth } from '../sdf';
import type { Ch4, Paint, PaintProps, PhantomConfig, Structure } from '../types';
import { HG, headSlice, ridgeY, tentAt } from './skull';

const CSF = tissueCh('csf'), GRAY = tissueCh('grayMatter'), WHITE = tissueCh('whiteMatter');
const PICK_CH = [CSF, GRAY, WHITE];
const PICK_NAME = ['sulkus (beyin omurilik sıvısı)', 'gri cevher (beyin kabuğu)', 'beyaz cevher'];
type Tis = 0 | 1 | 2;
/** korteks (gri cevher) kalınlığı, mm */
const CORTEX = 2.8;

/** Sulkus alanı: sıfır düzey kümesi sulkus tabakalarını verir (yüzey üzerinde ~14 mm aralıklı). */
function sulcalField(x: number, y: number, z: number): number {
  return 0.72 * valueNoise3(x / 12.5 + 60, y / 12.5 + 60, z / 12.5 + 60, 17) + 0.28 * valueNoise3(x / 5.6 + 60, y / 5.6 + 60, z / 5.6 + 60, 23) - 0.5;
}

/**
 * Yüzey altı derinliği `d` ve yüzeydeki izdüşümü p olan nokta için doku seçer: sulkuslar yüzeye dik
 * BOS yarıkları, çevreleri korteks, derini beyaz cevherdir.
 */
function cortexAt(d: number, px: number, py: number, pz: number, shrink: number, deep = 1, curl = 1): Tis {
  if (d > 25) return 2;
  const bend = d * 0.6 * curl;
  const qx = px + bend * (valueNoise3(px / 13 + 30, py / 13 + 30, pz / 13 + 30, 31) - 0.5) * 2;
  const qy = py + bend * (valueNoise3(px / 13 + 30, py / 13 + 30, pz / 13 + 30, 37) - 0.5) * 2;
  const depth = deep * (6 + 16 * valueNoise3(px / 21 + 30, py / 21 + 30, pz / 21 + 30, 41));
  const wide = 0.36 + 0.62 * valueNoise3(px / 27 + 30, py / 27 + 30, pz / 27 + 30, 43);
  const f = sulcalField(qx, qy, pz);
  if (d < CORTEX && Math.abs(f) > 0.12) return 1;
  const e = 1.4;
  const gx = (sulcalField(qx + e, qy, pz) - f) / e, gy = (sulcalField(qx, qy + e, pz) - f) / e, gz = (sulcalField(qx, qy, pz + e) - f) / e;
  const lat = (Math.abs(f) / Math.max(0.012, Math.hypot(gx, gy, gz))) * shrink;
  const open = d < depth ? wide * (0.35 + 0.75 * Math.sqrt(1 - d / depth)) : 0;
  const below = Math.max(0, d - depth);
  if (below === 0 && lat < open) return 0;
  if (d < CORTEX) return 1;
  const dist = Math.hypot(Math.max(0, lat - open), below);
  return dist < CORTEX ? 1 : 2;
}

function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const ux = bx - ax, uy = by - ay;
  let t = ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return hyp(x - ax - ux * t, y - ay - uy * t);
}

const SYL0 = 71, SYL1 = 102;
/** Silvian fissür: insula boyunca uzanan yarık ve yüzeye açılan kolu. BOS yarığına uzaklık (mm) */
function sylvian(ax: number, y: number, z: number, side: number): number {
  if (z < SYL0 || z > SYL1 || ax < 28) return 99;
  const q = (z - SYL0) / (SYL1 - SYL0);
  const x = ax + 1.5 * Math.sin(y / 2.7 + z / 6 + side) * smooth(50, 40, ax);
  // insula: önde ve arkada dışa döner
  const x0 = 40.5 - 1.5 * q, len = smooth(0, 0.18, q) * smooth(1.02, 0.8, q);
  let d = Math.min(segDist(x, y, x0 + 3.5, -17 * len, x0, -8 * len), segDist(x, y, x0, -8 * len, x0 + 0.6, 8 * len), segDist(x, y, x0 + 0.6, 8 * len, x0 + 5.5, 25 * len));
  const yo = 25 - 47 * q;
  const yi = Math.max(-16, Math.min(22, yo + 5));
  const xi = yi < -8 ? x0 + 2 : yi > 8 ? x0 + 0.6 + (4.9 * (yi - 8)) / 17 : x0 + 0.3;
  d = Math.min(d, segDist(x, y, xi, yi, 54, yo + 2), segDist(x, y, 54, yo + 2, 74, yo - 3));
  return d;
}

const put = (o: Paint[], d: Float32Array, p: PaintProps, off = 0, extra?: Partial<Paint>) => {
  const s = fieldShape(HG, d, off);
  if (s) o.push({ shape: s, p, ...extra });
};

/** Orta hatta (x = 0) boşluğun ön ve arka sınırı */
function midSpan(cav: Float32Array): [number, number] | null {
  let y0 = NaN, y1 = NaN;
  const m = (HG.nx - 1) / 2;
  for (let b = 0; b < HG.ny - 1; b++) {
    const p = cav[b * HG.nx + m], q = cav[(b + 1) * HG.nx + m];
    if (p > 0 !== q > 0) {
      const y = HG.y0 + (b + p / (p - q)) * HG.h;
      if (Number.isNaN(y0)) y0 = y;
      y1 = y;
    }
  }
  return Number.isNaN(y1) || y1 - y0 < 4 ? null : [y0, y1];
}

/** İç tabula üzerinde (merkezden φ yönünde) `depth` mm içerideki nokta */
function onInner(phi: number, z: number, depth: number, cy = 30): [number, number] {
  const { cav } = headSlice(z);
  let r = 20;
  for (; r < 110; r += 0.5) if (readField(HG, cav, r * Math.cos(phi), cy + r * Math.sin(phi)) > -depth) break;
  return [r * Math.cos(phi), cy + r * Math.sin(phi)];
}

function map(f: (x: number, y: number, i: number) => number): Float32Array {
  const d = new Float32Array(HG.nx * HG.ny);
  for (let b = 0, i = 0; b < HG.ny; b++) for (let a = 0; a < HG.nx; a++, i++) d[i] = f(HG.x0 + a * HG.h, HG.y0 + b * HG.h, i);
  return d;
}

/** Çadırın altı: pozitif = arka çukur */
const infra = (ax: number, y: number, z: number) => Math.min((z - tentAt(ax, y)) / 1.11, (y - ridgeY(ax)) * 0.83);

export function brain(cfg: PhantomConfig): Structure[] {
  void cfg;
  const out: Structure[] = [];
  const pCsf = props('csf', { label: 'beyin omurilik sıvısı' });
  const pVent = props('csf');
  const pGray = props('grayMatter', { comp: 'brain' });
  const pWhite = props('whiteMatter', { comp: 'brain', label: 'beyaz cevher' });
  const pDeep = props('basalGanglia', { comp: 'brain' });
  const pDura = props('dura', { label: 'falks (beyin zarı)' });
  const pVein = props('blood', { comp: 'venousSinus' });

  // boşluğun tamamı önce BOS ile dolar
  out.push(structure('beyin omurilik sıvısı', 8, 176, (z, o) => put(o, headSlice(z).cav, pCsf)));

  out.push(
    structure('beyin', 12, 133, (z, o) => {
      const { cav, vault, floor } = headSlice(z);
      const low = z > 90;
      const dS = map((x, y, i) => {
        let d = cav[i] + 1.4;
        if (!low || d > 12) return d;
        const ax = Math.abs(x);
        d = smax(d, infra(ax, y, z) + 0.9, 2);
        // orta hat: sella ve sisternalar beynin dışında kalır
        return smax(d, Math.min(z - 100.5, (1 - hyp(ax / 18.5, (y - 13) / 29)) * 18), 4);
      });
      const vD = (x: number, y: number) => -readField(HG, vault, x, y) - 1.4;
      const fD = (x: number, y: number) => -readField(HG, floor, x, y) - 1.4;
      const span = midSpan(dS);
      const cy = span ? (span[0] + span[1]) / 2 : 18, ry = span ? (span[1] - span[0]) / 2 : 40;
      // korpus kallozum düzeyinde orta yarık yalnız önde ve arkada açık
      const cc = z < 48 ? 1 : Math.max(0, 1 - (z - 48) / 8);
      const yF = cy - ry * (0.34 - 0.34 * cc), yB = cy + ry * (0.42 - 0.42 * cc);
      const at = (x: number, y: number): Tis => {
        const ax = Math.abs(x), side = x < 0 ? 0 : 2.1;
        let t: Tis;
        if (z > 95 && ax > 15 && y < ridgeY(ax) + 6 && y > -34) {
          // şakak lobu kendi merkezinden
          const d = -readField(HG, dS, x, y);
          const px = x - Math.sign(x) * 40, py = (y - 3) * 0.8, pz = (z - 106) * 1.1;
          const k = 34 / Math.max(5, hyp(px, py, pz));
          t = cortexAt(d, Math.sign(x) * 120 + px * k, py * k, 60 + pz * k, Math.min(1, 1 / k), 0.7);
        } else {
          const px = x, py = (y - 18) * 0.78, pz = (z - 92) * 0.95;
          const pr = Math.max(6, hyp(px, py, pz)), k = 74 / pr;
          t = cortexAt(vD(x, y), px * k, py * k, pz * k, Math.min(1.1, pr / 74));
          // alın lobunun tabanı: kıvrımlar tabana dik
          if (z > 72 && t !== 0 && y < -14) {
            const f = fD(x, y);
            if (f < 16) t = Math.min(t, cortexAt(f, x + 200, y, 40, 1, 0.6)) as Tis;
          }
          // oksipital lobun çadıra bakan yüzü
          if (z > 92 && t !== 0 && y > 30) {
            if (-infra(ax, y, z) - 0.7 < CORTEX) t = 1;
          }
        }
        // iç yüz (medial) korteksi, singulat ve parieto-oksipital sulkuslar
        if (ax < 16 && t !== 0 && z < 104 && !(z > 88 && y < -12)) {
          const gap = Math.max(0, Math.min(Math.max(0, y - yF), Math.max(0, yB - y)));
          const dm = hyp(Math.max(0, ax - 1), gap);
          if (dm < 16) {
            const m = cortexAt(dm, (x < 0 ? -140 : 140) + y * 0.4, y, z * 1.1, 1, 0.55, 1.8);
            if (m < t) t = m;
          }
        }
        // düz girus: orta yarığa bakan ince kabuk
        if (z > 88 && y < -12 && ax < 1 + CORTEX && t === 2) t = 1;
        if (t !== 0) {
          const s = sylvian(ax, y, z, side);
          if (s < 5) {
            const w = 0.55 + 0.75 * valueNoise3(x / 9 + 30, y / 9 + 30, z / 9 + 30, 47);
            if (s < w) t = 0;
            else if (s < w + CORTEX) t = 1;
          }
        }
        return t;
      };
      put(o, dS, pGray, 0, { pick: (x, y) => PICK_CH[at(x, y)], pickName: (x, y) => PICK_NAME[at(x, y)] });
    }),
  );

  // derin çekirdekler ve ventriküller
  for (const s of [-1, 1]) {
    out.push(ellipsoid('lateral ventrikül', { c: [s * 9.2, 6, 58], r: [4.6, 27, 7], rot: [-4, 0, s * -7] }, pVent));
    out.push(ellipsoid('lateral ventrikül (ön boynuz)', { c: [s * 8.6, -17, 71], r: [4.8, 15, 13], rot: [0, 0, s * 20] }, pVent));
    out.push(tube('lateral ventrikül', smoothPath([[s * 12, 22, 59, 4.4], [s * 17, 34, 63, 5.4], [s * 24, 45, 71, 6.4], [s * 26.5, 49, 78, 6.4], [s * 25, 60, 82, 4.2], [s * 21, 74, 85, 2.2]], 3), pVent));
    out.push(tube('lateral ventrikül (temporal boynuz)', smoothPath([[s * 27, 47, 80, 5], [s * 33, 34, 93, 3], [s * 33.5, 16, 103, 2], [s * 31, 0, 109, 1.7]], 3), pVent));
    out.push(ellipsoid('koroid pleksus', { c: [s * 25, 47, 76], r: [2.7, 4.4, 4.6], rot: [0, 0, s * -20] }, props('softTissue', { comp: 'choroid', label: 'koroid pleksus' })));
    out.push(ellipsoid('koroid pleksus', { c: [s * 25.4, 48.6, 76.5], r: [1.7, 2.6, 2.4] }, props('choroidCalc', { comp: 'choroid' })));
    out.push(ellipsoid('kaudat nükleus', { c: [s * 14.6, -13, 74], r: [5.6, 10.5, 13], rot: [0, 0, s * 18] }, pDeep));
    out.push(tube('kaudat nükleus', smoothPath([[s * 15, -4, 65, 3.6], [s * 16.2, 10, 59.5, 2.8], [s * 20, 24, 61, 2]]), pDeep));
    out.push(
      structure('putamen', 70, 97, (z, o) => {
        // merceksi çekirdek: dışı putamen, içi globus pallidus
        const f = (x: number, y: number) => {
          const u = s * x;
          return u < 8 || u > 44 ? 20 : smax(elli(u + 0.24 * (y - 2), y, z, 27.6, 1, 83.5, 8.4, 18.5, 12.5), -elli(u, y, z, 47.5, 2, 83.5, 13.6, 33, 26), 3);
        };
        put(o, map(f), pDeep);
        put(o, map((x, y) => smax(f(x, y) + 0.6, elli(s * x, y, z, 17.5, 5, 86, 8, 12, 9), 1)), props('whiteMatter', { comp: 'brain', label: 'globus pallidus', opacity: 0.35 }));
      }),
    );
    out.push(ellipsoid('talamus', { c: [s * 11.8, 20, 79], r: [8.4, 14.5, 10.5], rot: [0, 0, s * -26] }, pDeep));
  }
  out.push(ellipsoid('3. ventrikül', { c: [0, 13, 84], r: [2, 15, 12] }, pVent));
  out.push(ellipsoid('pineal kalsifikasyon', { c: [0.4, 37.5, 84], r: [2, 2.4, 2.2] }, props('pinealCalc')));

  // interhemisferik fissür ve falks
  out.push(
    structure('falks (beyin zarı)', 12, 103, (z, o) => {
      const sp = midSpan(headSlice(z).cav);
      if (!sp) return;
      const cc = z < 48 ? 1 : Math.max(0, 1 - (z - 48) / 8);
      const cy = (sp[0] + sp[1]) / 2, ry = (sp[1] - sp[0]) / 2;
      const yF = cy - ry * (0.36 - 0.36 * cc), yB = cy + ry * (0.42 - 0.42 * cc);
      const wob = (y: number) => 0.9 * Math.sin(y / 15 + z / 24);
      const run = (a0: number, a1: number, r: number, p: PaintProps) => {
        for (let y = a0; y < a1; y += 7) o.push({ shape: seg(wob(y), y, wob(y + 7), Math.min(a1, y + 7), r), p });
      };
      run(sp[0], yF, 0.95, pCsf);
      if (z < 99) run(yB, sp[1], 0.95, pCsf);
      run(sp[0], yF - 7, 0.5, pDura);
      if (z < 97) run(yB + 6, sp[1], 0.5, pDura);
    }),
  );

  // çadır: arka çukur önce ince zar payıyla, sonra BOS ile dolar; zar çizgi olarak kalır
  out.push(
    structure('tentoryum (beyin zarı)', 96, 128, (z, o) => {
      const { cav } = headSlice(z);
      const d = map((x, y, i) => (cav[i] > 6 || y < 0 ? 9 : Math.max(-infra(Math.abs(x), y, z), cav[i])));
      // kesit içinde eğimli zar: gerçekten kalın, yoğunluğu düşük çizilir (alt kesitlerin çizgileri birleşir)
      put(o, map((x, y, i) => Math.max(d[i] - 1.1, 31 - y - Math.abs(x) * 0.3)), props('dura', { label: 'tentoryum (beyin zarı falks)', opacity: 0.55 }));
      put(o, d, pCsf);
    }),
  );

  // bazal sisternalar, orta beyin
  out.push(
    structure('suprasellar sisterna', 95, 112, (z, o) => {
      const star = map((x, y) => {
        const ax = Math.abs(x);
        if (ax > 34 || y < -30 || y > 46) return 20;
        let d = elli(ax, y, z, 0, -3, 104.5, 10, 9.5, 6.5);
        d = smin(d, cone(ax, y, z, 0, -8, 103.5, 0, -24, 101.5, 3.4, 1.2), 3);
        d = smin(d, cone(ax, y, z, 7, -6, 104, 30, -16, 101.5, 4, 1.7), 3);
        d = smin(d, cone(ax, y, z, 7, 2, 104, 17.5, 15, 102, 4, 2.6), 3);
        // ambiens ve kuadrigeminal sisterna orta beyni sarar
        d = Math.min(d, cone(ax, y, z, 17.5, 15, 102, 15.5, 29, 100.5, 2.4, 2.6), cone(ax, y, z, 15.5, 29, 100.5, 0, 37.5, 98.5, 2.6, 4.2));
        return d;
      });
      put(o, star, props('csf', { label: 'suprasellar sisterna' }));
    }),
  );
  out.push(
    structure('mezensefalon', 92, 113, (z, o) => {
      const m = map((x, y) => {
        const ax = Math.abs(x);
        if (ax > 24 || y < 0 || y > 42) return 20;
        let d = elli(ax, y, z, 0, 21, 102, 13.2, 10.5, 12);
        d = smin(d, elli(ax, y, z, 9.6, 11.5, 103, 5.6, 7.4, 12), 3);
        return smin(d, elli(ax, y, z, 4.8, 30.5, 99.5, 4.4, 3.8, 6), 2);
      });
      put(o, m, pWhite);
      put(o, m, props('grayMatter', { comp: 'brain', label: 'mezensefalon', opacity: 0.45 }), 1.2);
    }),
  );
  out.push(ellipsoid('interpedinküler sisterna', { c: [0, 8, 104], r: [3.4, 5, 6] }, pCsf));
  out.push(ellipsoid('akuaduktus', { c: [0, 27.5, 102], r: [1.1, 1.2, 9] }, props('csf', { label: '4. ventrikül (akuaduktus)' })));

  // arka çukur
  const cb = (x: number, y: number, z: number) => {
    const ax = Math.abs(x);
    let d = smin(elli(ax, y, z, 28, 60, 138, 40, 44, 36), elli(ax, y, z, 0, 64, 126, 17, 33, 31), 9);
    // önde köprü ve serebellopontin köşe sisternası
    d = smax(d, 31 + 0.16 * ax - 9 * smooth(16, 34, ax) - y, 5);
    // arkada iki yarımküre arasındaki çentik
    d = smax(d, -elli(ax, y, z, 0, 106, 146, 4.5, 15, 26), 4);
    return d;
  };
  const FOLIA: Ch4 = new Float32Array(GRAY.map((v, i) => v * 0.76 + CSF[i] * 0.24));
  out.push(
    structure('beyincik (serebellum)', 98, 166, (z, o) => {
      const { cav } = headSlice(z);
      const d = map((x, y, i) => (cav[i] > 6 ? 10 : smax(smax(cav[i] + 1.8, 0.9 - infra(Math.abs(x), y, z), 2), cb(x, y, z), 4)));
      const fol = (x: number, y: number) => {
        const r = hyp((Math.abs(x) - 6) * 0.86, y - 24, (z - 126) * 1.1) + 9 * (valueNoise3(x / 19 + 40, y / 19 + 40, z / 19 + 40, 53) - 0.5);
        return Math.sin(r * 1.35) > 0.62 + 0.9 * valueNoise3(x / 8 + 40, y / 8 + 40, z / 8 + 40, 59) - 0.2 && r > 16;
      };
      put(o, d, props('grayMatter', { comp: 'brain' }), 0, { pick: (x, y) => (fol(x, y) ? FOLIA : GRAY), pickName: () => 'beyincik (serebellum)' });
      put(
        o,
        map((x, y, i) => Math.max(d[i] + 6, smin(elli(Math.abs(x), y, z, 24, 55, 138, 15, 11, 10), cone(Math.abs(x), y, z, 12, 38, 131, 25, 52, 136, 6, 6), 4))),
        props('whiteMatter', { comp: 'brain', label: 'beyincik beyaz cevheri', opacity: 0.8 }),
      );
    }),
  );
  out.push(
    structure('pons', 108, 146, (z, o) => {
      const d = map((x, y) => {
        const ax = Math.abs(x);
        if (ax > 40 || y < 5 || y > 62) return 20;
        let v = elli(ax, y, z, 0, 27, 125, 17.5, 13, 16.5);
        v = smin(v, cone(ax, y, z, 12, 33, 128, 26, 46, 133, 7, 7), 5);
        return smax(v, -elli(ax, y, z, 0, 12.6, 125, 2.2, 2, 14), 1.5);
      });
      put(o, d, pWhite);
      put(o, d, props('grayMatter', { comp: 'brain', label: 'pons', opacity: 0.4 }), 1);
    }),
  );
  out.push(
    structure('medulla', 136, 180, (z, o) => {
      const d = map((x, y) => {
        const ax = Math.abs(x);
        return ax > 20 ? 20 : smin(cone(ax * 0.86, y, z, 0, 31, 138, 0, 36, 164, 8.4, 6.4), cone(ax * 0.8, y, z, 0, 36, 164, 0, 40, 188, 6.4, 5), 2);
      });
      put(o, d, pWhite);
      put(o, d, props('grayMatter', { comp: 'brain', label: 'medulla', opacity: 0.4 }), 1);
    }),
  );
  out.push(
    structure('4. ventrikül', 118, 150, (z, o) => {
      put(o, map((x, y) => {
        const ax = Math.abs(x);
        return ax > 22 ? 20 : smin(smax(elli(ax, y, z, 0, 43.5, 133, 9.5, 5, 13.5), -elli(ax, y, z, 0, 51.5, 133, 5.5, 5, 12), 2), cone(ax, y, z, 7, 43, 139, 15, 39, 142, 2, 1.4), 2);
      }), pVent);
    }),
  );

  // damarlar
  const art = props('blood', { comp: 'artery' });
  out.push(tube('baziler arter', smoothPath([[2, 13.5, 148, 1.7], [-1, 10.5, 132, 1.8], [0.5, 8.4, 116, 1.8], [0, 5.6, 105.5, 1.8]]), art));
  for (const s of [-1, 1]) {
    out.push(tube('vertebral arter', smoothPath([[s * 15, 27, 166, 1.8], [s * 10, 20, 158, 1.8], [s * 2, 13.6, 148, 1.7]]), art));
    out.push(tube('MCA', smoothPath([[s * 10, -5, 104, 1.6], [s * 22, -12, 102, 1.5], [s * 34, -15, 100, 1.4], [s * 41, -11, 93, 1.1], [s * 41, 4, 85, 0.9]]), art));
    out.push(tube('ACA', smoothPath([[s * 10, -5, 104, 1.3], [s * 3, -13, 102.5, 1.2], [s * 1.6, -24, 96, 1.1], [s * 1.5, -36, 82, 1], [s * 1.4, -34, 62, 0.9]]), art));
    out.push(tube('PCA', smoothPath([[0, 5.8, 105.5, 1.4], [s * 10, 8, 104, 1.3], [s * 17, 17, 102, 1.2], [s * 16, 31, 100, 1.1], [s * 14, 52, 96, 0.9]]), art));
  }
  // venöz sinüsler: üst sagital sinüs iç tabulanın orta hattını izler (üçgen kesit)
  out.push(
    structure('süperior sagittal sinüs', 11, 121, (z, o) => {
      const { cav } = headSlice(z);
      put(o, map((x, y, i) => {
        const ax = Math.abs(x);
        if (ax > 8 || cav[i] < -9 || cav[i] > 6 || (y < 0 && z > 84) || (y < 60 && y > -20 && z > 40)) return 9;
        const w = y > 0 ? 3.7 : 2.4;
        return Math.max(ax - w * (1 + cav[i] / 6.5), cav[i]);
      }), pVein);
    }),
  );
  out.push(tube('düz sinüs (venöz)', smoothPath([[0, 43, 90, 2], [0, 70, 103, 2.4], [0, 99, 116, 3]]), pVein));
  for (const s of [-1, 1]) {
    const pts: TubePt[] = [];
    for (const [ph, z, r] of [[90, 118, 3.4], [74, 119, 3.4], [58, 120.5, 3.5], [44, 122, 3.6], [34, 124, 3.7]] as const) {
      const [x, y] = onInner((ph * Math.PI) / 180, z, 3.2);
      pts.push([s * Math.abs(x), y, z, r]);
    }
    out.push(tube('transvers sinüs', smoothPath(pts), pVein));
  }
  return out;
}
