/**
 * Prosedürel pulmoner damar ve bronş ağacı (alan doldurucu ikiye bölünme).
 * Her lob için hacim içinde rastgele hedef noktalar üretilir; dal, alt bölgenin
 * ağırlık merkezine yönelir ve bölge ana eksene göre ikiye bölünerek yinelenir.
 * Kesitlerde damarlar nokta/kısa elips, bronkovasküler demetler olarak görünür.
 */
import type { TubePt } from '../primitives';
import { lungScale, mulberry, obliqueY, torsoAt } from './common';

export interface Lobe {
  root: [number, number, number];
  /** taraf: −1 sağ, +1 sol */
  s: number;
  part: 'upper' | 'middle' | 'lower';
}

export const LOBES: Lobe[] = [
  { root: [-46, 22, 400], s: -1, part: 'upper' },
  { root: [-50, 10, 412], s: -1, part: 'middle' },
  { root: [-50, 30, 418], s: -1, part: 'lower' },
  { root: [48, 22, 396], s: 1, part: 'upper' },
  { root: [52, 10, 410], s: 1, part: 'middle' },
  { root: [52, 32, 416], s: 1, part: 'lower' },
];

export interface Segment {
  pts: TubePt[];
  gen: number;
}

/** Nokta bu lobun akciğer parankimi içinde mi? (plevradan ~6 mm içeride) */
function inLobe(p: number[], l: Lobe): boolean {
  const [x, y, z] = p;
  const L = torsoAt(z, 1);
  if (!L) return false;
  const c = L.cavity;
  const narrow = lungScale(z - 4);
  if (narrow < 0.2) return false;
  const u = Math.abs(x - c.cx) / ((c.rx - 6) * narrow), v = Math.abs(y - c.cy - (1 - narrow) * 16) / ((c.ry - 6) * narrow);
  if (Math.pow(u, c.n) + Math.pow(v, c.n) > 1) return false;
  // mediasten ve kalp
  const heart = ((x - 20) / 62) ** 2 + ((y + 14) / 52) ** 2 + ((z - 455) / 52) ** 2;
  if (Math.abs(x) < 34 || heart < 1) return false;
  // diyafram kubbesi altı
  const dx = x - (l.s < 0 ? -48 : 52), dz = z - (l.s < 0 ? 652 : 667);
  if ((dx / 124) ** 2 + (y / 118) ** 2 + (dz / 160) ** 2 < 1) return false;
  const low = y > obliqueY(z);
  if (l.part === 'lower') return low;
  if (low) return false;
  return l.part === 'middle' ? z > 432 : z <= 432;
}

/** rLeaf: uç dal yarıçapı; ana dallar Murray yasasıyla (r³ toplamı korunur) kalınlaşır. */
export function growTree(seed: number, rLeaf: number, nPts: number, maxGen: number, offset: [number, number, number] = [0, 0, 0]): Segment[] {
  const rnd = mulberry(seed);
  const segs: Segment[] = [];
  for (const lobe of LOBES) {
    const pts: number[][] = [];
    let guard = 0;
    while (pts.length < nPts && guard++ < nPts * 60) {
      const p = [lobe.s * (34 + rnd() * 112), -96 + rnd() * 190, 302 + rnd() * 262];
      if (inLobe(p, lobe)) pts.push(p);
    }
    const root: number[] = [lobe.root[0] + offset[0], lobe.root[1] + offset[1], lobe.root[2] + offset[2]];
    const rOf = (n: number) => rLeaf * Math.pow(Math.max(1, n), 1 / 2.75);
    const rec = (from: number[], set: number[][], gen: number) => {
      const r = rOf(set.length);
      const cx = set.reduce((a, p) => a + p[0], 0) / set.length;
      const cy = set.reduce((a, p) => a + p[1], 0) / set.length;
      const cz = set.reduce((a, p) => a + p[2], 0) / set.length;
      // hedefe doğru uzunluk: merkezin %55'i (yaprakta tamamı)
      const leaf = set.length <= 1 || gen >= maxGen;
      const f = leaf ? 1 : 0.55;
      const to = [from[0] + (cx - from[0]) * f, from[1] + (cy - from[1]) * f, from[2] + (cz - from[2]) * f];
      // hafif kıvrım için ara nokta
      const mid = [(from[0] + to[0]) / 2 + (rnd() - 0.5) * 3, (from[1] + to[1]) / 2 + (rnd() - 0.5) * 3, (from[2] + to[2]) / 2 + (rnd() - 0.5) * 3];
      const rEnd = leaf ? Math.max(0.5, r * 0.66) : rOf(set.length * 0.62);
      segs.push({ pts: [[from[0], from[1], from[2], r], [mid[0], mid[1], mid[2], (r + rEnd) / 2], [to[0], to[1], to[2], rEnd]], gen });
      if (leaf) return;
      // geniş eksenlere ağırlık veren, hafif rastgele eğik bir düzlemle ikiye böl
      // (hep aynı eksene dik bölmek o düzlemde damarsız bir tabaka bırakır)
      const dir = [0, 1, 2].map((q) => {
        const m = [cx, cy, cz][q];
        const sd = Math.sqrt(set.reduce((acc, p) => acc + (p[q] - m) * (p[q] - m), 0) / set.length);
        return sd * sd * (0.25 + rnd()) * (rnd() < 0.5 ? -1 : 1);
      });
      const sorted = [...set].sort((p, q) => (p[0] - q[0]) * dir[0] + (p[1] - q[1]) * dir[1] + (p[2] - q[2]) * dir[2]);
      const h = Math.floor(sorted.length / 2);
      rec(to, sorted.slice(0, h), gen + 1);
      rec(to, sorted.slice(h), gen + 1);
    };
    if (pts.length) rec(root, pts, 0);
  }
  return segs;
}
