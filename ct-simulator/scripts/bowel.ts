/**
 * Barsak yerleşimi (çevrimdışı): kalın barsak kılavuz yolundan, ince barsak ise mezenter
 * kökünden başlayarak serbest karın boşluğuna sıkıştırılır. Organlar, kaslar ve damarlar
 * engeldir; boncuk zinciri komşularıyla çakışmayacak biçimde gevşetilir.
 * Sonuç: src/phantom/anatomy/bowelPath.ts   (npx vite-node scripts/bowel.ts)
 */
import { writeFileSync } from 'node:fs';
import { buildPhantom, DEFAULT_PHANTOM_CONFIG } from '../src/phantom';
import { labelSlice } from '../src/phantom/label';
import { smoothPath, type TubePt } from '../src/phantom/primitives';
import { DUODENUM, SMA, SMV } from '../src/phantom/anatomy/abdomen';
import { mulberry } from '../src/phantom/anatomy/common';

const H = 3, NX = 86, NY = 62, X0 = -127.5, Y0 = -82, Z0 = 592, NZ = 112;
const id = (a: number, b: number, c: number) => (c * NY + b) * NX + a;
const model = buildPhantom(DEFAULT_PHANTOM_CONFIG);
model.organic = false;
model.structures = model.structures.filter((s) => !/kolon|çekum|barsak|jejunum|ileum|rektum|mezenter|apendiks/.test(s.name));
const free = new Uint8Array(NX * NY * NZ);
const seen = new Map<string, number>();
for (let c = 0; c < NZ; c++) {
  const m = labelSlice(model, { z: Z0 + c * H, n: NX, dx: H, x0: X0, y0: Y0 });
  for (let b = 0; b < NY; b++)
    for (let a = 0; a < NX; a++) {
      const k = m.ids[b * NX + a], nm = k ? m.names[k - 1] : '';
      seen.set(nm, (seen.get(nm) ?? 0) + 1);
      if (nm === 'karın içi yağ' || nm === 'spermatik kord' || nm === 'damar çevresi yağ' || /IMA|IMV/.test(nm)) free[id(a, b, c)] = 1;
    }
}
console.log([...seen].sort((p, q) => q[1] - p[1]).slice(0, 14).map((q) => q.join(':')).join(' | '));

/** Felzenszwalb kareli uzaklık dönüşümü */
function edt(mask: Uint8Array, want: number): Float32Array {
  const f = new Float32Array(mask.length);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] === want ? 1e8 : 0;
  const pass = (n: number, stride: number, starts: number[]) => {
    const v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n);
    for (const s of starts) {
      for (let q = 0; q < n; q++) g[q] = f[s + q * stride];
      let k = 0;
      v[0] = 0;
      z[0] = -1e20;
      z[1] = 1e20;
      for (let q = 1; q < n; q++) {
        let t = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (t <= z[k]) {
          k--;
          t = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        }
        k++;
        v[k] = q;
        z[k] = t;
        z[k + 1] = 1e20;
      }
      k = 0;
      for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        f[s + q * stride] = (q - v[k]) * (q - v[k]) + g[v[k]];
      }
    }
  };
  const sx: number[] = [], sy: number[] = [], sz: number[] = [];
  for (let c = 0; c < NZ; c++) for (let b = 0; b < NY; b++) sx.push(id(0, b, c));
  for (let c = 0; c < NZ; c++) for (let a = 0; a < NX; a++) sy.push(id(a, 0, c));
  for (let b = 0; b < NY; b++) for (let a = 0; a < NX; a++) sz.push(id(a, b, 0));
  pass(NX, 1, sx);
  pass(NY, NX, sy);
  pass(NZ, NX * NY, sz);
  return f;
}
const inn = edt(free, 1), out = edt(free, 0), sdf = new Float32Array(free.length);
for (let i = 0; i < sdf.length; i++) sdf[i] = (Math.sqrt(inn[i]) - Math.sqrt(out[i])) * H + (free[i] ? -H / 2 : H / 2);
/** Serbest boşlukta pozitif uzaklık */
const S = (x: number, y: number, z: number): number => {
  const u = Math.min(NX - 1.001, Math.max(0, (x - X0) / H)), v = Math.min(NY - 1.001, Math.max(0, (y - Y0) / H)), w = Math.min(NZ - 1.001, Math.max(0, (z - Z0) / H));
  const a = u | 0, b = v | 0, c = w | 0, p = u - a, q = v - b, r = w - c, i = id(a, b, c), j = i + NX * NY;
  const l = (k: number) => (sdf[k] * (1 - p) + sdf[k + 1] * p) * (1 - q) + (sdf[k + NX] * (1 - p) + sdf[k + NX + 1] * p) * q;
  return l(i) * (1 - r) + l(j) * r;
};
const grad = (f: typeof S, x: number, y: number, z: number): number[] => {
  const e = 2, g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], n = Math.hypot(g[0], g[1], g[2]) + 1e-6;
  return g.map((v) => v / n);
};
const resample = (p: TubePt[], L: number): TubePt[] => {
  const d = smoothPath(p, 12), o: TubePt[] = [d[0]];
  let acc = 0;
  for (let i = 1; i < d.length; i++) {
    const l = Math.hypot(d[i][0] - d[i - 1][0], d[i][1] - d[i - 1][1], d[i][2] - d[i - 1][2]);
    let t = L - acc;
    while (t <= l) {
      o.push([0, 1, 2, 3].map((q) => d[i - 1][q] + ((d[i][q] - d[i - 1][q]) * t) / l) as TubePt);
      t += L;
    }
    acc = l - (t - L);
  }
  return o;
};
const report = (name: string, p: TubePt[], extra?: (x: number, y: number, z: number) => number) => {
  let bad = 0, worst = 0;
  const w: string[] = [];
  for (const q of p) {
    const d = Math.min(S(q[0], q[1], q[2]), extra?.(q[0], q[1], q[2]) ?? 99) - q[3];
    if (d < -1.5) {
      bad++;
      if (d < -4) w.push(q.map((v) => v.toFixed(0)).join(',') + ':' + d.toFixed(0));
    }
    worst = Math.min(worst, d);
  }
  let len = 0;
  for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]);
  console.log(name, 'uzunluk', len.toFixed(0), 'mm; taşan', bad, '/', p.length, 'en kötü', worst.toFixed(1), w.slice(0, 12).join(' '));
};

/* Kalın barsak ------------------------------------------------------------ */
const GUIDE: TubePt[] = [
  [-60, -20, 800, 21], [-66, -14, 786, 25], [-76, 0, 760, 23], [-84, 6, 730, 21], [-85, 4, 704, 19], [-72, -8, 685, 18], [-54, -30, 676, 16.5], [-24, -39, 686, 15.5],
  [8, -40, 692, 15.5], [40, -37, 682, 15.5], [66, -28, 656, 15], [82, -14, 626, 14], [90, 2, 610, 14], [95, 14, 634, 11], [94, 18, 670, 10.5], [90, 20, 710, 10.5],
  [84, 14, 745, 10.5], [76, 0, 775, 11], [62, -12, 800, 12], [36, -10, 812, 13], [8, 2, 806, 14], [-14, 20, 804, 14], [-18, 42, 814, 14], [-4, 56, 830, 15],
  [0, 60, 846, 16], [0, 64, 866, 17], [0, 63, 882, 14.5], [0, 59, 898, 9],
];
const L0 = 7, guide = resample(GUIDE, L0), col = guide.map((p) => [...p] as TubePt), nc = col.length;
for (let it = 0; it < 900; it++) {
  for (let i = 0; i < nc; i++) {
    const p = col[i], g = guide[i], k = it < 700 ? 0.012 : 0.004;
    for (let q = 0; q < 3; q++) p[q] += (g[q] - p[q]) * k;
    if (i > 0 && i < nc - 1) for (let q = 0; q < 3; q++) p[q] += ((col[i - 1][q] + col[i + 1][q]) / 2 - p[q]) * 0.1;
    const d = S(p[0], p[1], p[2]) - p[3] - 1.2;
    if (d < 0 && p[2] < 880) {
      const n = grad(S, p[0], p[1], p[2]);
      for (let q = 0; q < 3; q++) p[q] += n[q] * Math.min(2, -d) * 0.5;
    }
    for (let j = 0; j < i - 6; j++) {
      const e = [0, 1, 2].map((q) => p[q] - col[j][q]), l = Math.hypot(e[0], e[1], e[2]) + 1e-6, o = p[3] + col[j][3] + 2 - l;
      if (o > 0) for (let q = 0; q < 3; q++) {
        p[q] += (e[q] / l) * o * 0.25;
        col[j][q] -= (e[q] / l) * o * 0.25;
      }
    }
  }
}
// hâlâ sıkışan yerlerde lümen daralır
for (const p of col) if (p[2] < 880) p[3] = Math.max(8, Math.min(p[3], S(p[0], p[1], p[2]) - 0.6));
for (let k = 0; k < 2; k++) for (let i = 1; i < nc - 1; i++) col[i][3] = Math.min(col[i][3], (col[i - 1][3] + col[i][3] * 2 + col[i + 1][3]) / 4 + 0.8);
report('kolon', col);

/* Apendiks ---------------------------------------------------------------- */
const cec = col[1];
const APX: TubePt[] = [[cec[0] + 14, cec[1] + 14, cec[2] + 2, 3], [cec[0] + 20, cec[1] + 24, cec[2] + 12, 3], [cec[0] + 24, cec[1] + 27, cec[2] + 24, 3], [cec[0] + 20, cec[1] + 26, cec[2] + 36, 3.2]];

/* İnce barsak ------------------------------------------------------------- */
const segD = (x: number, y: number, z: number, p: TubePt[]): number => {
  let d = 99;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * u[0] + (y - a[1]) * u[1] + (z - a[2]) * u[2]) / l));
    d = Math.min(d, Math.hypot(x - a[0] - u[0] * t, y - a[1] - u[1] * t, z - a[2] - u[2] * t) - a[3] - (b[3] - a[3]) * t);
  }
  return d;
};
const smvP = smoothPath(SMV, 3), smaP = smoothPath(SMA, 3);
// kolon + mezenter damarları + arka periton sınırını ızgaraya ekle
const S0 = sdf.slice();
let vol = 0;
for (let c = 0; c < NZ; c++)
  for (let b = 0; b < NY; b++)
    for (let a = 0; a < NX; a++) {
      const x = X0 + a * H, y = Y0 + b * H, z = Z0 + c * H, i = id(a, b, c);
      if (S0[i] < -6) continue;
      const back = (z < 760 ? 24 + 0.12 * Math.max(0, Math.abs(x) - 40) : 24 + 0.55 * (z - 760)) - y;
      sdf[i] = Math.min(S0[i], segD(x, y, z, col) - 0.6, segD(x, y, z, APX) - 1.5, segD(x, y, z, smvP) - 5, segD(x, y, z, smaP) - 5, back, z - 634, 852 - z, x < 0 ? z - 676 + Math.max(0, x + 40) * 0.6 : 99);
      if (sdf[i] > 0) vol += H * H * H;
    }
console.log('ince barsak boşluğu', (vol / 1000).toFixed(0), 'mL');
const rnd = mulberry(Number(process.env.SEED ?? 11));
const N = Number(process.env.NB ?? 300), L = 8.5;
const DJ = DUODENUM[DUODENUM.length - 1], ICV: number[] = (() => {
  const c = col[5];
  return [c[0] + c[3] - 2, c[1] - 2, c[2]];
})();
const B: TubePt[] = [];
const rad: number[] = [];
let ph = 0;
for (let i = 0; i < N; i++) {
  const t = i / (N - 1);
  // çoğu ans gevşek, bazı bölümler büzüşmüş
  ph += 0.05 + 0.1 * rnd();
  const w = Math.sin(ph) + 0.6 * Math.sin(ph * 2.3 + 1);
  rad.push((12.2 - 2.4 * t) * (1 + 0.1 * w) * (w < -0.95 ? 0.8 : 1));
}
const C = [[42, -8, 668], [50, -6, 705], [30, -20, 735], [0, -24, 745], [-24, -14, 735], [-14, -18, 775], [20, -14, 785], [0, -6, 800], [-26, 4, 800], ICV];
for (let i = 0; i < N; i++) {
  const t = (i / (N - 1)) * (C.length - 1), k = Math.min(C.length - 2, t | 0), f = t - k, a = i * 0.62, m = Math.min(1, Math.min(i, N - 1 - i) / 12);
  const w = [Math.sin(a) * 26, Math.cos(a * 0.53) * 14, Math.cos(a) * 18];
  B.push([...[0, 1, 2].map((q) => C[k][q] + (C[k + 1][q] - C[k][q]) * f + (w[q] + (rnd() - 0.5) * 14) * m), rad[i]] as TubePt);
}
B[0] = [DJ[0], DJ[1], DJ[2], 10];
const IT = Number(process.env.IT ?? 9000);
for (let it = 0; it < IT; it++) {
  const T = Math.max(0, 1 - it / (IT * 0.75)), heat = 1.5 * T * T, far = 10 * (1 - 0.6 * T);
  for (let i = 1; i < N - 1; i++) for (let q = 0; q < 3; q++) B[i][q] += (rnd() - 0.5) * heat;
  for (let i = 0; i < N; i++)
    for (let j = i + 1; j < N; j++) {
      const p = B[i], o = B[j], dx = p[0] - o[0], dy = p[1] - o[1], dz = p[2] - o[2], k = j - i;
      const want = k === 1 ? L : k === 2 ? L * 1.62 : k === 3 ? L * 2.05 : k < 6 ? p[3] + o[3] - 2 : p[3] + o[3] + 0.8;
      const lim = want + (k > 8 ? far : 0);
      if (k > 1 && (dx > lim || dx < -lim || dy > lim || dy < -lim || dz > lim || dz < -lim)) continue;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      let c = 0;
      if (k === 1) c = (want - l) * 0.5;
      else if (l < want) c = (want - l) * (k < 4 ? 0.22 : 0.42);
      else if (k > 8 && l < lim) c = (lim - l) * 0.012;
      if (!c) continue;
      const u = c / l;
      p[0] += dx * u; p[1] += dy * u; p[2] += dz * u;
      o[0] -= dx * u; o[1] -= dy * u; o[2] -= dz * u;
    }
  for (let i = 0; i < N; i++) {
    const p = B[i], d = S(p[0], p[1], p[2]) - p[3] - 0.8;
    if (d < 0) {
      const n = grad(S, p[0], p[1], p[2]);
      for (let q = 0; q < 3; q++) p[q] += n[q] * Math.min(3, -d) * 0.8;
    }
  }
  B[0][0] = DJ[0]; B[0][1] = DJ[1]; B[0][2] = DJ[2];
  for (let q = 0; q < 3; q++) B[N - 1][q] = ICV[q];
}
for (const p of B) p[3] = Math.max(6.5, Math.min(p[3], S(p[0], p[1], p[2]) + 0.3));
let over = 0, wo = 0;
for (let i = 0; i < N; i++) for (let j = i + 6; j < N; j++) {
  const o = B[i][3] + B[j][3] - Math.hypot(B[i][0] - B[j][0], B[i][1] - B[j][1], B[i][2] - B[j][2]);
  if (o > 1) over++;
  wo = Math.max(wo, o);
}
report('ince barsak', B);
console.log('çakışan çift', over, 'en çok', wo.toFixed(1), 'mm; doluluk', ((B.reduce((a, p) => a + Math.PI * p[3] * p[3] * L, 0) / vol) * 100).toFixed(0) + '%');
// kolon bölümlerinin bittiği yol uzunlukları: çekum | çıkan | transvers | inen | sigmoid (kalanı rektum)
const cum = [0];
for (let i = 1; i < nc; i++) cum.push(cum[i - 1] + Math.hypot(col[i][0] - col[i - 1][0], col[i][1] - col[i - 1][1], col[i][2] - col[i - 1][2]));
const parts = [2, 6, 12, 17, 23].map((k) => {
  let b = 0, m = 1e9;
  guide.forEach((p, i) => {
    const d = Math.hypot(p[0] - GUIDE[k][0], p[1] - GUIDE[k][1], p[2] - GUIDE[k][2]);
    if (d < m) {
      m = d;
      b = i;
    }
  });
  return Math.round(cum[b]);
});
const fmt = (p: TubePt[]) => p.map((q) => q.map((v, i) => (i === 3 ? Math.round(v * 10) / 10 : Math.round(v * 2) / 2)).join(',')).join(',');
writeFileSync(
  new URL('../src/phantom/anatomy/bowelPath.ts', import.meta.url),
  `/** scripts/bowel.ts çıktısı – elle düzenlemeyin. Ardışık x, y, z, r (mm). */
// prettier-ignore
export const COLON_PATH = [${fmt(col)}];
export const COLON_PARTS = [${parts.join(', ')}];
// prettier-ignore
export const APPENDIX_PATH = [${fmt(APX)}];
// prettier-ignore
export const SMALL_BOWEL_PATH = [${fmt(B)}];
`,
);
