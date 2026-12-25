/**
 * Metal artefakt azaltma (MAR). Klinik sistemlerdeki gibi iki yol birleşir:
 *
 *  - Yoğun metal (CoCr, çelik, amalgam): metalin izindeki ölçüm kullanılamaz (foton açlığı). İz, komşu
 *    ölçümlerden doldurulur. Düz doğrusal doldurma (LI) kemik kenarlarını bozup yeni çizgiler üretir;
 *    bu yüzden sinogram önce, kabaca sınıflanmış bir "öncül" görüntünün izdüşümüne bölünür, düzleşen
 *    oran ara değerlenir ve geri çarpılır: normalize edilmiş MAR (NMAR; Meyer ve ark. 2010).
 *  - Az zayıflatan metal (titanyum): ışın hâlâ yeterli foton taşır, bozukluk ışın sertleşmesidir. Metalin
 *    katkısı yumuşak bir eğriyle ölçümden çıkarılır, kalan doku ölçümü NMAR ile ters varyans ağırlığıyla
 *    karıştırılır; vida çevresindeki ayrıntı böylece korunur.
 *
 * Sonuç metalsiz bir sinogramdır; metal, son görüntüye `restoreMetal` ile geri konur.
 */
import { SFOV_MM } from './protocol';
import type { BBox } from '../phantom/raster';
import { projectDD, viewAngles, type ProjGeom, type ReconGrid } from './projector';

/** metal eşiği (HU): kortikal kemiğin ve diş minesinin üstü, titanyumun altı */
const METAL_HU = 3000;
/** bu değerin üstü "yoğun metal": izdeki ölçüme güvenilmez */
const DENSE_HU = 9000;
const BONE_HU = 250;
/** metal çevresinde bulanık kenar payı (mm) */
const RIM_MM = 2;
/** çalışma ızgarası: tüm tarama alanı */
const M = 512;

export interface MetalInput {
  p: Float32Array;
  /** ışın başına etkin foton sayısı (NEQ) */
  neq: Float32Array;
  geo: ProjGeom;
  muRef: number;
  /** yumuşak doku kernel'iyle FBP: μ görüntüsü */
  fbp(p: Float32Array, geo: ProjGeom, rg: ReconGrid, out: Float32Array): void;
}

export interface MetalResult {
  /** metal izi düzeltilmiş (metalsiz) sinogram */
  p: Float32Array;
  /** her metal parçanın çevreleyen kutusu (izomerkez, mm; bulanık kenar dahil) */
  boxes: { x0: number; x1: number; y0: number; y1: number }[];
}

/** Metalde 1, çevresindeki bulanık kenarda uzaklıkla azalan ağırlık (RIM_MM'de 0). */
function rimWeight(metal: Uint8Array, m: number, pix: number): Float32Array {
  const r = Math.max(1, Math.round(RIM_MM / pix)), w = new Float32Array(metal.length);
  const near: [number, number, number][] = [];
  for (let b = -r; b <= r; b++)
    for (let a = -r; a <= r; a++) {
      const f = 1 - (Math.hypot(a, b) * pix - pix / 2) / RIM_MM;
      if (a === 0 && b === 0) near.push([0, 0, 1]);
      else if (f > 0) near.push([a, b, Math.min(1, f)]);
    }
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      if (!metal[j * m + i]) continue;
      for (const [a, b, f] of near) {
        const x = i + a, y = j + b;
        if (x >= 0 && y >= 0 && x < m && y < m && w[y * m + x] < f) w[y * m + x] = f;
      }
    }
  return w;
}

function boxOf(mask: ArrayLike<number>, m: number): BBox {
  const bb = { i0: m, i1: -1, j0: m, j1: -1 };
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++)
      if (mask[j * m + i]) {
        bb.i0 = Math.min(bb.i0, i);
        bb.i1 = Math.max(bb.i1, i);
        bb.j0 = Math.min(bb.j0, j);
        bb.j1 = Math.max(bb.j1, j);
      }
  return bb;
}

/** 3×3 Gauss (σ ≈ 0,7 piksel) */
function smooth(a: Float32Array, m: number): Float32Array {
  const w1 = 0.212, w0 = 1 - 2 * w1;
  const t = new Float32Array(a), o = new Float32Array(a);
  for (let j = 0; j < m; j++) for (let i = 1, k = j * m + 1; i < m - 1; i++, k++) t[k] = w0 * a[k] + w1 * (a[k - 1] + a[k + 1]);
  for (let k = m; k < m * (m - 1); k++) o[k] = w0 * t[k] + w1 * (t[k - m] + t[k + m]);
  return o;
}

/** İz boyunca doğrusal ara değer; kenar değeri izin dışındaki ilk üç kanalın ortalaması. */
export function fillTrace(s: Float32Array, trace: Uint8Array, geo: ProjGeom): Float32Array {
  const { nv, nb } = geo, A = 3;
  const o = new Float32Array(s);
  for (let v = 0; v < nv; v++) {
    const w = v * nb;
    let b = 0;
    while (b < nb) {
      if (!trace[w + b]) {
        b++;
        continue;
      }
      const st = b;
      while (b < nb && trace[w + b]) b++;
      let l = 0, r = 0, nl = 0, nr = 0;
      for (let x = st - 1; x >= 0 && nl < A && !trace[w + x]; x--, nl++) l += s[w + x];
      for (let x = b; x < nb && nr < A && !trace[w + x]; x++, nr++) r += s[w + x];
      l = nl ? l / nl : nr ? r / nr : 0;
      r = nr ? r / nr : l;
      const xl = st - (nl + 1) / 2, xr = b - 1 + (nr + 1) / 2;
      for (let k = st; k < b; k++) o[w + k] = l + ((r - l) * (k - xl)) / (xr - xl);
    }
  }
  return o;
}

/** Yalnızca istenen ışınların Joseph izdüşümü (n×n, izomerkez merkezli; çıktı cm). Metal izi sinogramın küçük bir payıdır. */
function projectRays(a: Float32Array, n: number, dx: number, geo: ProjGeom, need: Uint8Array, out: Float32Array): void {
  const { nv, nb, ds } = geo, { cos, sin } = viewAngles(nv), c = (n - 1) / 2;
  for (let v = 0; v < nv; v++) {
    const cc = cos[v], ss = sin[v], tall = Math.abs(cc) >= Math.abs(ss);
    const pc = tall ? cc : ss, ps = tall ? ss : cc;
    const row = tall ? n : 1, col = tall ? 1 : n, dl = (dx / Math.abs(pc)) * 0.1, step = -ps / pc;
    for (let b = 0, o = v * nb; b < nb; b++) {
      if (!need[o + b]) continue;
      // s = x·cosθ + y·sinθ → ana eksen boyunca her satırda bir ara değer
      let u = ((b - (nb - 1) / 2) * ds) / pc / dx - c * step + c, sum = 0;
      for (let j = 0; j < n; j++, u += step) {
        if (u < 0 || u >= n - 1) continue;
        const k = u | 0, f = u - k, q = j * row + k * col;
        sum += a[q] * (1 - f) + a[q + col] * f;
      }
      out[o + b] = sum * dl;
    }
  }
}

/** Bağlı metal bölgelerinin kutuları. */
function boxesOf(mask: ArrayLike<number>, m: number, pix: number): MetalResult['boxes'] {
  const seen = new Uint8Array(mask.length), out: MetalResult['boxes'] = [], h = (m - 1) / 2;
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue;
    let i0 = m, i1 = 0, j0 = m, j1 = 0;
    const st = [s];
    seen[s] = 1;
    while (st.length) {
      const k = st.pop()!, i = k % m, j = (k / m) | 0;
      i0 = Math.min(i0, i);
      i1 = Math.max(i1, i);
      j0 = Math.min(j0, j);
      j1 = Math.max(j1, j);
      for (const q of [i > 0 ? k - 1 : -1, i < m - 1 ? k + 1 : -1, k - m, k + m])
        if (q >= 0 && q < mask.length && mask[q] && !seen[q]) {
          seen[q] = 1;
          st.push(q);
        }
    }
    out.push({ x0: (i0 - h) * pix, x1: (i1 - h) * pix, y0: (j0 - h) * pix, y1: (j1 - h) * pix });
  }
  return out;
}

/** Simetrik küçük doğrusal sistem (Gauss–Jordan, pivotlu). */
function solve(A: Float64Array, B: Float64Array, n: number): number[] {
  for (let i = 0; i < n; i++) {
    let pv = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r * n + i]) > Math.abs(A[pv * n + i])) pv = r;
    if (pv !== i) {
      for (let c = 0; c < n; c++) [A[i * n + c], A[pv * n + c]] = [A[pv * n + c], A[i * n + c]];
      [B[i], B[pv]] = [B[pv], B[i]];
    }
    const d = A[i * n + i] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = A[r * n + i] / d;
      for (let c = i; c < n; c++) A[r * n + c] -= f * A[i * n + c];
      B[r] -= f * B[i];
    }
  }
  return Array.from({ length: n }, (_, i) => B[i] / (A[i * n + i] || 1e-12));
}

/**
 * Titanyum yolu. t = metal bölgesinin izdüşümü (ilk FBP'den). Ölçülen metal katkısı t'den, metal
 * kalınlığına ve önündeki dokuya bağlı ışın sertleşmesi kadar sapar:
 *   ölçüm − doku ≈ t·(1 + c₀ + c₁u + c₂u² + c₃(q − q̄)),  u = t/t_max, q = NMAR'ın doku tahmini
 */
function blendMeasured(p: Float32Array, pn: Float32Array, t: Float32Array, neq: Float32Array, trace: Uint8Array, geo: ProjGeom): Float32Array {
  const { nv, nb } = geo, K = 4, NR = nv * nb;
  let tm = 0, qm = 0, nq = 0;
  for (let i = 0; i < NR; i++)
    if (trace[i] && t[i] > 0.05) {
      if (t[i] > tm) tm = t[i];
      qm += pn[i];
      nq++;
    }
  if (!nq) return pn;
  qm /= nq;
  const A = new Float64Array(K * K), B = new Float64Array(K), x = new Float64Array(K);
  const terms = (i: number) => {
    const u = t[i] / tm;
    x[0] = t[i];
    x[1] = t[i] * u;
    x[2] = t[i] * u * u;
    x[3] = t[i] * (pn[i] - qm);
  };
  for (let i = 0; i < NR; i++) {
    if (!trace[i] || t[i] <= 0.05) continue;
    terms(i);
    const w = 1 / (0.0225 + 1 / Math.max(0.01, neq[i])), y = p[i] - pn[i] - t[i];
    for (let r = 0; r < K; r++) {
      B[r] += w * x[r] * y;
      for (let c = 0; c < K; c++) A[r * K + c] += w * x[r] * x[c];
    }
  }
  // sırt cezası: az veride eğri "sapma yok" varsayımında kalır
  for (let r = 0; r < K; r++) A[r * K + r] += r === 3 ? 20000 : 5000;
  const co = solve(A, B, K);
  const o = new Float32Array(pn);
  for (let v = 0; v < nv; v++) {
    const w = v * nb;
    let b = 0;
    while (b < nb) {
      if (!trace[w + b]) {
        b++;
        continue;
      }
      const st = b;
      while (b < nb && trace[w + b]) b++;
      for (let k = st; k < b; k++) {
        const i = w + k;
        terms(i);
        const f = t[i] + co[0] * x[0] + co[1] * x[1] + co[2] * x[2] + co[3] * x[3];
        // belirsizlikler: foton gürültüsü + eğri hatası + metal kenarının konumu ; NMAR: iz kenarından uzaklık
        const g = k > 0 && k < nb - 1 ? (t[i + 1] - t[i - 1]) / 2 : 0, e = 0.05 * t[i] * (1 + 0.6 * t[i]);
        const v1 = 1 / Math.max(0.01, neq[i]) + e * e + 0.0225 * g * g + 1e-5;
        const s2 = Math.min(0.3, 0.02 * Math.min(k - st, b - 1 - k)), v2 = s2 * s2;
        o[i] += (v2 / (v1 + v2)) * (p[i] - f - pn[i]);
      }
    }
  }
  return o;
}

/** Metal izi düzeltilmiş sinogram; kesitte metal yoksa null. */
export function reduceMetal({ p, neq, geo, muRef, fbp }: MetalInput): MetalResult | null {
  const pix = SFOV_MM / M, N = M * M, NR = geo.nv * geo.nb;
  const rg: ReconGrid = { m: M, pix, cx: 0, cy: 0 };
  const all = Array.from({ length: geo.nv }, (_, v) => v);
  const h0 = new Float32Array(N);
  fbp(p, geo, rg, h0);
  const metal = new Uint8Array(N);
  let any = false, peak = 0;
  for (let i = 0; i < N; i++) {
    h0[i] = (1000 * (h0[i] - muRef)) / muRef;
    if (h0[i] > METAL_HU) {
      metal[i] = 1;
      any = true;
      if (h0[i] > peak) peak = h0[i];
    }
  }
  if (!any) return null;

  // --- metal bölgesi (bulanık kenarıyla) ve sinogramdaki izi
  const region = rimWeight(metal, M, pix);
  const mImg = new Float32Array(N);
  for (let i = 0; i < N; i++) if (metal[i]) mImg[i] = 1;
  const t = new Float32Array(NR);
  projectDD(mImg, M, pix, boxOf(metal, M), geo, t, all);
  const trace = new Uint8Array(NR), G = Math.max(1, Math.round(1.24 / geo.ds));
  for (let v = 0; v < geo.nv; v++)
    for (let b = 0, o = v * geo.nb; b < geo.nb; b++)
      if (t[o + b] > 0.005) for (let k = Math.max(0, b - G), e = Math.min(geo.nb - 1, b + G); k <= e; k++) trace[o + k] = 1;

  // --- öncül görüntü: ilk FBP ile doğrusal doldurmanın ortak görüşü. İkisinin çizgileri farklı
  // yerlerde olduğundan yalnızca birinde parlayan piksel kemik sayılmaz.
  // Doldurulmuş görüntü yalnızca sınıflamaya girer: görünümlerin yarısı yeter.
  const hl = new Float32Array(N), half: ProjGeom = { ...geo, nv: geo.nv >> 1 };
  const li = fillTrace(p, trace, geo);
  for (let v = 1; v < half.nv; v++) li.copyWithin(v * geo.nb, 2 * v * geo.nb, (2 * v + 1) * geo.nb);
  fbp(li.subarray(0, half.nv * geo.nb), half, rg, hl);
  for (let i = 0; i < N; i++) hl[i] = (1000 * (hl[i] - muRef)) / muRef;
  const a = smooth(h0, M), b = smooth(hl, M), prior = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const lo = Math.min(a[i], b[i]), hi = Math.max(a[i], b[i]), av = 0.5 * (a[i] + b[i]);
    let h = 0;
    if (metal[i]) h = 40;
    else if (hi < -400) h = Math.max(-1000, av);
    else if (lo > BONE_HU) h = av;
    prior[i] = muRef * (1 + h / 1000);
  }
  // iz + iki yanındaki kenar kanalları
  const need = new Uint8Array(NR);
  for (let i = 0; i < NR; i++) if (trace[i]) for (let k = Math.max(0, i - 3), e = Math.min(NR - 1, i + 3); k <= e; k++) need[k] = 1;
  const q = new Float32Array(NR), ratio = new Float32Array(NR);
  projectRays(prior, M, pix, geo, need, q);
  for (let i = 0; i < NR; i++) ratio[i] = q[i] > 0.05 ? p[i] / q[i] : 1;
  const fr = fillTrace(ratio, trace, geo);
  const pn = new Float32Array(p);
  for (let i = 0; i < NR; i++) if (trace[i]) pn[i] = fr[i] * q[i];
  const boxes = boxesOf(region, M, pix);
  if (peak > DENSE_HU) return { p: pn, boxes };

  for (let i = 0; i < N; i++) mImg[i] = region[i] * Math.max(0, ((h0[i] - 50) / 1000) * muRef);
  projectDD(mImg, M, pix, boxOf(region, M), geo, t, all);
  return { p: blendMeasured(p, pn, t, neq, trace, geo), boxes };
}

/**
 * Metali, dedektör bulanıklığından gelen yumuşak kenarıyla birlikte ilk görüntüden geri koyar.
 * `recon` ilk (düzeltmesiz) veriyi verilen ızgarada kurar; yalnızca metalin çevresi hesaplanır.
 */
export function restoreMetal(hu: Float32Array, rg: ReconGrid, box: MetalResult['boxes'][number], recon: (g: ReconGrid) => Float32Array): void {
  const { m, pix } = rg, h = (m - 1) / 2, r = Math.max(1, Math.round(RIM_MM / pix));
  const c0 = Math.floor((box.x0 - rg.cx) / pix + h) - r, c1 = Math.ceil((box.x1 - rg.cx) / pix + h) + r;
  const r0 = Math.floor((box.y0 - rg.cy) / pix + h) - r, r1 = Math.ceil((box.y1 - rg.cy) / pix + h) + r;
  if (c1 < 0 || r1 < 0 || c0 >= m || r0 >= m) return;
  const s = Math.max(c1 - c0, r1 - r0) + 1;
  const sub = smooth(recon({ m: s, pix, cx: rg.cx + (c0 + (s - 1) / 2 - h) * pix, cy: rg.cy + (r0 + (s - 1) / 2 - h) * pix }), s);
  const metal = new Uint8Array(s * s);
  for (let i = 0; i < s * s; i++) metal[i] = sub[i] > METAL_HU ? 1 : 0;
  const w = rimWeight(metal, s, pix);
  for (let j = 0; j < s; j++)
    for (let i = 0; i < s; i++) {
      const x = c0 + i, y = r0 + j, k = j * s + i, o = y * m + x;
      if (w[k] && x >= 0 && y >= 0 && x < m && y < m && sub[k] > hu[o]) hu[o] += w[k] * (sub[k] - hu[o]);
    }
}
