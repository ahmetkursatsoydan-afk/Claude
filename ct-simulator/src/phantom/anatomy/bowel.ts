/**
 * Kalın ve ince barsak, apendiks, anal kanal ve mezenter damarları. Merkez yolları
 * `scripts/bowel.ts` tarafından komşu organlara çarpmayacak biçimde yerleştirilmiştir;
 * burada duvar, kıvrım (haustra, valvula) ve içerik (gaita, sıvı, gaz) eklenir.
 */
import { valueNoise3 } from '../../sim/noise3';
import { chain, chainField } from '../loft';
import { props, smoothPath, structure, tube, tubeTree, type TubePt } from '../primitives';
import { clamp, fieldShape, smooth, type FieldGrid } from '../sdf';
import type { Paint, PaintProps, Structure } from '../types';
import { SMA, SMV } from './abdomen';
import { APPENDIX_PATH, COLON_PARTS, COLON_PATH, SMALL_BOWEL_PATH } from './bowelPath';
import { mulberry } from './common';
import { growInto, type Segment } from './lungTree';

const pts = (a: number[]): TubePt[] => Array.from({ length: a.length / 4 }, (_, i) => a.slice(i * 4, i * 4 + 4) as TubePt);
const put = (o: Paint[], g: FieldGrid, d: Float32Array, p: PaintProps, extra?: Partial<Paint>) => {
  const shape = fieldShape(g, d, 0);
  if (shape) o.push({ shape, p, ...extra });
};
/** Yol uzunluğuna göre merkez y'si (gaz-sıvı seviyesi için) */
const centerY = (p: TubePt[]) => {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]));
  const n = Math.ceil(s[s.length - 1] / 4) + 2, t = new Float32Array(n);
  for (let k = 0, i = 0; k < n; k++) {
    while (i < s.length - 2 && s[i + 1] < k * 4) i++;
    const f = clamp((k * 4 - s[i]) / (s[i + 1] - s[i] + 1e-6), 0, 1);
    t[k] = p[i][1] + (p[i + 1][1] - p[i][1]) * f;
  }
  return { at: (q: number) => t[clamp(Math.round(q / 4), 0, n - 1)], total: s[s.length - 1] };
};

/* ------------------------------------------------------------------------ */
/* Kalın barsak                                                               */
/* ------------------------------------------------------------------------ */

const COLON = smoothPath(pts(COLON_PATH), 2);
const PART = ['çekum', 'çıkan kolon', 'transvers kolon', 'inen kolon', 'sigmoid kolon', 'rektum'];
const partAt = (s: number) => {
  let k = 0;
  while (k < COLON_PARTS.length && s > COLON_PARTS[k]) k++;
  return k;
};

export function colon(): Structure[] {
  const c = chain(COLON), cy = centerY(COLON), [s1, s2, s3, s4, s5] = COLON_PARTS;
  const wall = props('bowelWall', { comp: 'bowelWall', label: 'kolon' });
  const stool = props('feces', { tex: { kind: 'mottle', amp: 1, scale: 4.4, seed: 81, thr: 0.2 }, label: 'gaita (kolon içeriği)' });
  const gas = props('bowelGas', { label: 'kolon gazı' });
  // gaz payı: merkezden öne doğru sınır (mm); büyük değer → gaz yok
  const level = (s: number) => cy.at(s) + (s < s1 ? -11 : s < s2 ? -10 : s < s3 ? 1 : s < s4 ? -7 : s < s5 ? -4 + 6 * Math.sin(s / 21) : -5);
  return [
    structure('kolon', c.z0, c.z1, (z, o) => {
      const f = chainField(c, z, 1.6, 45);
      if (!f) return;
      const { g, d, s, d2 } = f, n = d.length, lum = new Float32Array(n), air = new Float32Array(n);
      for (let b = 0, i = 0; b < g.ny; b++) {
        const y = g.y0 + b * g.h;
        for (let a = 0; a < g.nx; a++, i++) {
          if (d[i] > 4) {
            lum[i] = air[i] = 20;
            continue;
          }
          const x = g.x0 + a * g.h, q = s[i];
          // haustra: yaklaşık 30 mm'de bir boğum; semilunar kıvrım çevrenin bir bölümünde derinleşir
          const h = q > s5 ? 0.25 : q > s3 ? 0.65 : 1, w = Math.max(0, Math.cos((q * Math.PI) / (q > s3 ? 11 : 15.5))) ** 8;
          const side = smooth(0.3, 0.62, valueNoise3(x / 15 + 5, y / 15 + 5, z / 15 + 5, 82));
          d[i] += w * 2.6 * h + 0.7 * (valueNoise3(x / 9 + 3, y / 9 + 3, z / 9 + 3, 83) - 0.5);
          const e = (0.7 - (d2[i] - d[i])) / 2;
          if (e > d[i]) d[i] = e;
          lum[i] = d[i] + (q > s5 ? 2.8 : 1.9) + w * 5.4 * h * side;
          air[i] = Math.max(lum[i] + 0.2, y - level(q) + 1.6 * (valueNoise3(x / 7 + 1, y / 7 + 1, z / 7 + 1, 84) - 0.5) * (q > s2 && q < s3 ? 0.3 : 1));
        }
      }
      const name = (x: number, y: number) => {
        const a = clamp(Math.round((x - g.x0) / g.h), 0, g.nx - 1), b = clamp(Math.round((y - g.y0) / g.h), 0, g.ny - 1);
        return PART[partAt(s[b * g.nx + a])];
      };
      put(o, g, d, wall, { pickName: name });
      put(o, g, lum, stool);
      put(o, g, air, gas);
    }),
    tube('apendiks', smoothPath(pts(APPENDIX_PATH), 3), props('bowelWall', { comp: 'bowelWall' }), { lumen: [props('bowelGas', { label: 'apendiks lümeni' }), 2.3] }),
    // anal kanal: sfinkter kasları ile çevrili, kapalı lümen
    tube('anal kanal (sfinkter)', smoothPath([[0, 60, 897, 9], [0, 62, 910, 10], [0, 70, 926, 10], [0, 79, 938, 8]]), props('muscle', { comp: 'muscle' }), { lumen: [props('bowelWall', { comp: 'bowelWall', label: 'anal kanal mukozası' }), 6.4] }),
  ];
}

/* ------------------------------------------------------------------------ */
/* İnce barsak                                                                */
/* ------------------------------------------------------------------------ */

const SMALL = pts(SMALL_BOWEL_PATH);

export function smallBowel(): Structure[] {
  const P = smoothPath(SMALL, 2), c = chain(P), cy = centerY(P), total = cy.total;
  const wall = props('bowelWall', { comp: 'bowelWall', label: 'ince barsak' });
  const fluid = props('bowelFluid', { tex: { kind: 'noise', amp: 0.018, scale: 5, seed: 86 }, label: 'ince barsak içeriği' });
  const gas = props('bowelGas', { label: 'ince barsak gazı' });
  const level = (s: number) => {
    const k = Math.sin(s / 61 + 0.6) + 0.5 * Math.sin(s / 23);
    return k > 1.12 ? cy.at(s) - 1.5 : -999;
  };
  return [
    structure('ince barsak', c.z0, c.z1, (z, o) => {
      const f = chainField(c, z, 1.6, 34);
      if (!f) return;
      const { g, d, s, d2 } = f, n = d.length, lum = new Float32Array(n), air = new Float32Array(n);
      for (let b = 0, i = 0; b < g.ny; b++) {
        const y = g.y0 + b * g.h;
        for (let a = 0; a < g.nx; a++, i++) {
          if (d[i] > 4) {
            lum[i] = air[i] = 20;
            continue;
          }
          const x = g.x0 + a * g.h, q = s[i], t = q / total;
          d[i] += 1.1 * (valueNoise3(x / 8 + 3, y / 8 + 3, z / 8 + 3, 87) - 0.5);
          const e = (0.6 - (d2[i] - d[i])) / 2;
          if (e > d[i]) d[i] = e;
          // valvulae conniventes: jejunumda sık ve yüksek, ileuma doğru silinir
          const jej = 1 - smooth(0.32, 0.62, t), fold = Math.max(0, Math.cos((q * Math.PI) / 2.7 + 2.4 * valueNoise3(x / 6 + 2, y / 6 + 2, z / 6 + 2, 88)));
          lum[i] = d[i] + 1.7 + 0.5 * jej + 3.2 * jej * fold;
          air[i] = Math.max(lum[i], y - level(q));
        }
      }
      const name = (x: number, y: number) => {
        const a = clamp(Math.round((x - g.x0) / g.h), 0, g.nx - 1), b = clamp(Math.round((y - g.y0) / g.h), 0, g.ny - 1);
        return s[b * g.nx + a] < total * 0.42 ? 'jejunum (ince barsak)' : 'ileum (ince barsak)';
      };
      put(o, g, d, wall, { pickName: name });
      put(o, g, lum, fluid);
      put(o, g, air, gas);
    }),
  ];
}

/* ------------------------------------------------------------------------ */
/* Mezenter                                                                   */
/* ------------------------------------------------------------------------ */

const onPath = (p: TubePt[], z: number): number[] => {
  for (let i = 0; i < p.length - 1; i++)
    if (z <= p[i + 1][2]) {
      const t = clamp((z - p[i][2]) / (p[i + 1][2] - p[i][2] + 1e-6), 0, 1);
      return [0, 1, 2].map((q) => p[i][q] + (p[i + 1][q] - p[i][q]) * t);
    }
  return p[p.length - 1].slice(0, 3);
};

export function mesentery(): Structure[] {
  const art = props('blood', { comp: 'artery' }), ven = props('blood', { comp: 'portal' });
  const rnd = mulberry(77), A: Segment[] = [], V: Segment[] = [], N = SMALL.length, G = 11;
  for (let k = 0; k < G; k++) {
    const i0 = Math.round((k * N) / G), i1 = Math.round(((k + 1) * N) / G), z = 640 + (k / (G - 1)) * 118;
    const a = onPath(SMA, z), v = onPath(SMV, z), ta: number[][] = [], tv: number[][] = [];
    for (let i = i0; i < i1; i += 3) {
      const b = SMALL[i], u = [0, 1, 2].map((q) => a[q] - b[q]), l = Math.hypot(u[0], u[1], u[2]) + 1e-6;
      const e = (b[3] + 2.5) / l;
      ta.push([0, 1, 2].map((q) => b[q] + u[q] * e + (rnd() - 0.5) * 3));
      tv.push([0, 1, 2].map((q) => b[q] + u[q] * e * 1.3 + (rnd() - 0.5) * 5));
    }
    const dir = (r: number[], t: number[][]) => {
      const c = [0, 1, 2].map((q) => t.reduce((s, p) => s + p[q], 0) / t.length - r[q]), l = Math.hypot(c[0], c[1], c[2]) + 1e-6;
      return c.map((q) => q / l);
    };
    growInto(rnd, a, dir(a, ta), ta, { rLeaf: 0.62, rMax: 1.7, maxGen: 6, rMin: 0.5 }, A);
    growInto(rnd, v, dir(v, tv), tv, { rLeaf: 0.8, rMax: 2.5, maxGen: 6, rMin: 0.6 }, V);
  }
  const pair = (p: TubePt[], r: number) => {
    A.push({ pts: smoothPath(p, 3), gen: 0 });
    V.push({ pts: smoothPath(p.map((q) => [q[0] + 2.6, q[1] + 1.6, q[2] + 2.4, q[3] * r] as TubePt), 3), gen: 0 });
  };
  // orta, sağ ve ileokolik; sol kolik ve süperior rektal
  pair([[7, -8, 634, 1.8], [4, -20, 650, 1.6], [-2, -26, 668, 1.4], [-20, -24, 680, 1.1]], 1.4);
  pair([[4, -20, 652, 1.3], [22, -24, 664, 1.2], [40, -21, 672, 1]], 1.4);
  pair([[8, -25, 690, 1.7], [-18, -18, 706, 1.5], [-46, -8, 716, 1.2], [-60, -2, 724, 0.9]], 1.4);
  pair([[0, -27, 733, 2], [-22, -20, 748, 1.8], [-40, -18, 764, 1.4], [-48, -10, 778, 1]], 1.4);
  pair([[17, 0, 698, 1.6], [42, 8, 692, 1.4], [70, 14, 684, 1.1], [82, 18, 672, 0.9]], 1.3);
  pair([[24, 6, 736, 1.4], [46, 6, 752, 1.2], [66, 8, 768, 0.9]], 1.3);
  pair([[10, 40, 800, 1.5], [5, 44, 822, 1.5], [4, 47, 846, 1.3], [8, 52, 866, 1]], 1.3);
  return [tubeTree('mezenter toplardamarı', V, ven), tubeTree('mezenter atardamarı', A, art)];
}

export function bowel(): Structure[] {
  return [...mesentery(), ...smallBowel(), ...colon()];
}
