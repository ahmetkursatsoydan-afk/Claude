/**
 * Prosedürel pulmoner damar ve bronş ağacı (alan doldurucu ikiye bölünme).
 * Her lob için akciğer hacmi içinde rastgele hedef noktalar üretilir; dal, alt bölgenin
 * ağırlık merkezine yönelir ve bölge ana eksene göre ikiye bölünerek yinelenir. Dallar bir
 * öncekinin doğrultusundan yumuşakça ayrılır.
 */
import type { TubePt } from '../primitives';
import { mulberry, obliqueY } from './common';
import { lungSampler } from './torso';

export interface Lobe {
  /** ağacın bu loba girdiği nokta */
  root: [number, number, number];
  /** girişteki doğrultu */
  dir: [number, number, number];
  /** taraf: −1 sağ, +1 sol */
  s: number;
  part: 'upper' | 'middle' | 'lower';
}

const L = (root: Lobe['root'], dir: Lobe['dir'], part: Lobe['part']): Lobe => ({ root, dir, s: Math.sign(root[0]), part });
export const ARTERY_LOBES: Lobe[] = [
  L([-48, 9, 384], [-0.7, -0.1, -0.7], 'upper'),
  L([-55, 24, 428], [-0.6, -0.5, 0.6], 'middle'),
  L([-55, 32, 436], [-0.3, 0.4, 0.86], 'lower'),
  L([50, 22, 386], [0.7, -0.2, -0.7], 'upper'),
  L([54, 31, 408], [0.6, -0.6, 0.5], 'middle'),
  L([55, 37, 424], [0.3, 0.4, 0.86], 'lower'),
];
export const VEIN_LOBES: Lobe[] = [
  L([-50, -2, 406], [-0.6, -0.4, -0.7], 'upper'),
  L([-47, 0, 420], [-0.7, -0.5, 0.4], 'middle'),
  L([-52, 33, 445], [-0.5, 0.4, 0.75], 'lower'),
  L([52, -4, 402], [0.6, -0.4, -0.7], 'upper'),
  L([51, -4, 414], [0.7, -0.6, 0.4], 'middle'),
  L([54, 35, 441], [0.5, 0.4, 0.75], 'lower'),
];
export const BRONCHUS_LOBES: Lobe[] = [
  L([-50, 33, 382], [-0.9, 0, -0.4], 'upper'),
  L([-46, 20, 424], [-0.6, -0.6, 0.5], 'middle'),
  L([-41, 31, 424], [-0.3, 0.4, 0.86], 'lower'),
  L([52, 22, 396], [0.8, -0.3, -0.5], 'upper'),
  L([54, 18, 408], [0.7, -0.6, 0.4], 'middle'),
  L([50, 36, 424], [0.3, 0.4, 0.86], 'lower'),
];

export interface Segment {
  pts: TubePt[];
  gen: number;
}

/**
 * rLeaf: uç dal yarıçapı; ana dallar Murray yasasıyla (r³ toplamı korunur) kalınlaşır.
 * step: hedef noktaların aralığı (mm); noktalar titretilmiş ızgaradadır, akciğerde boşluk kalmaz.
 */
export function growTree(seed: number, rLeaf: number, step: number, maxGen: number, lobes: Lobe[], rMax: number, sample = lungSampler()): Segment[] {
  const rnd = mulberry(seed);
  const segs: Segment[] = [];
  const byLobe: number[][][] = lobes.map(() => []);
  for (let z = 290; z < 596; z += step)
    for (let y = -74; y < 92; y += step)
      for (const s of [-1, 1])
        for (let x = 18; x < 130; x += step) {
          const p = [s * (x + rnd() * step), y + rnd() * step, z + rnd() * step];
          const low = p[1] > obliqueY(p[2]);
          const part = low ? 'lower' : p[2] > 432 ? 'middle' : 'upper';
          // plevradan ~5 mm, fissürden ~2 mm içeride
          if (Math.abs(p[1] - obliqueY(p[2])) < 2 || sample(p[0], p[1], p[2]) > -5) continue;
          byLobe[lobes.findIndex((l) => l.s === s && l.part === part)].push(p);
        }
  lobes.forEach((lobe, li) => growInto(rnd, lobe.root, lobe.dir, byLobe[li], { rLeaf, rMax, maxGen }, segs));
  return segs;
}

/** Tek kökten, verilen hedef noktalara dallanan ağaç (akciğer, karaciğer, mezenter damarları) */
export function growInto(rnd: () => number, root: number[], dir0: number[], pts: number[][], o: { rLeaf: number; rMax: number; maxGen: number; rMin?: number }, segs: Segment[] = []): Segment[] {
  const { rLeaf, rMax, maxGen } = o, rMin = o.rMin ?? 0.42;
  const rOf = (n: number) => Math.min(rMax, rLeaf * Math.pow(Math.max(1, n), 1 / 2.75));
  const rec = (from: number[], dir: number[], r0: number, set: number[][], gen: number) => {
    const n = set.length;
    const c = [0, 1, 2].map((q) => set.reduce((a, p) => a + p[q], 0) / n);
    // hedefe doğru uzunluk: merkezin yarısı (yaprakta tamamı)
    const leaf = n <= 1 || gen >= maxGen;
    const f = leaf ? 1 : gen === 0 ? 0.42 : 0.54;
    const to = [0, 1, 2].map((q) => from[q] + (c[q] - from[q]) * f);
    const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    // çıkış doğrultusu öncekinin devamı; hafif kıvrım
    const w = Math.min(0.42, 0.22 + 2 / (len + 4)) * len;
    const k = [0, 1, 2].map((q) => from[q] + dir[q] * w + (rnd() - 0.5) * Math.min(5, len * 0.12));
    const rEnd = leaf ? Math.max(rMin, r0 * 0.55) : Math.min(r0, rOf(n * 0.62));
    const path: TubePt[] = [];
    const S = len > 9 ? 4 : len > 4 ? 3 : 2;
    for (let i = 0; i <= S; i++) {
      const t = i / S, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), e = t * t;
      path.push([a * from[0] + b * k[0] + e * to[0], a * from[1] + b * k[1] + e * to[1], a * from[2] + b * k[2] + e * to[2], r0 + (rEnd - r0) * t]);
    }
    segs.push({ pts: path, gen });
    if (leaf) return;
    const e = [0, 1, 2].map((q) => to[q] - k[q]), el = Math.hypot(e[0], e[1], e[2]) + 1e-6;
    const dOut = e.map((v) => v / el);
    // geniş eksenlere ağırlık veren, hafif rastgele eğik bir düzlemle ikiye böl
    // (hep aynı eksene dik bölmek o düzlemde damarsız bir tabaka bırakır)
    const cut = [0, 1, 2].map((q) => {
      const sd = Math.sqrt(set.reduce((acc, p) => acc + (p[q] - c[q]) * (p[q] - c[q]), 0) / n);
      return sd * sd * (0.25 + rnd()) * (rnd() < 0.5 ? -1 : 1);
    });
    const sorted = [...set].sort((p, q) => (p[0] - q[0]) * cut[0] + (p[1] - q[1]) * cut[1] + (p[2] - q[2]) * cut[2]);
    // eşit olmayan bölünme: bir ana, bir yan dal
    const h = Math.max(1, Math.min(n - 1, Math.round(n * (0.36 + 0.28 * rnd()))));
    const A = sorted.slice(0, h), B = sorted.slice(h);
    rec(to, dOut, Math.min(rEnd, rOf(A.length)), A, gen + 1);
    rec(to, dOut, Math.min(rEnd, rOf(B.length)), B, gen + 1);
  };
  if (pts.length) rec([...root], [...dir0], rOf(pts.length), pts, 0);
  return segs;
}
