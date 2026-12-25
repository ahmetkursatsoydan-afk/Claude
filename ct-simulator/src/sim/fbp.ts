/**
 * Filtreli geri izdüşüm (FBP): Kak–Slaney ayrık rampa filtresi (DC ofsetsiz)
 * × kernel apodizasyon penceresi, sıfır dolgulu FFT ile görünüm başına konvolüsyon.
 */
import { FFT, nextPow2 } from './fft';
import { kernelWindow, type KernelDef } from '../physics/kernels';
import { backproject, type ProjGeom, type ReconGrid } from './projector';

const filterCache = new Map<string, { fft: FFT; H: Float64Array; L: number }>();

export function rampFilter(nb: number, dsMm: number, kernel: KernelDef) {
  const key = `${nb}|${dsMm}|${kernel.id}`;
  const hit = filterCache.get(key);
  if (hit) return hit;
  const L = nextPow2(2 * nb);
  const fft = new FFT(L);
  const ds = dsMm / 10; // cm
  const re = new Float64Array(L), im = new Float64Array(L);
  // uzaysal rampa çekirdeği
  re[0] = 1 / (4 * ds * ds);
  for (let k = 1; k < L / 2; k++) {
    if (k % 2 === 1) {
      const v = -1 / (k * k * Math.PI * Math.PI * ds * ds);
      re[k] = v;
      re[L - k] = v;
    }
  }
  fft.transform(re, im);
  const H = new Float64Array(L);
  for (let k = 0; k < L; k++) {
    const kk = k <= L / 2 ? k : L - k;
    const fLpCm = (kk / (L * dsMm)) * 10;
    H[k] = re[k] * ds * kernelWindow(kernel, fLpCm);
  }
  const r = { fft, H, L };
  filterCache.set(key, r);
  return r;
}

/** Sinogramı (nv×nb) kernel ile filtreler; iki görünüm tek karmaşık FFT'de işlenir. */
export function filterSinogram(p: Float32Array, geo: ProjGeom, kernel: KernelDef, out?: Float32Array): Float32Array {
  return filterSinogramUp(p, geo, kernel, 1, out).q;
}

const upFft = new Map<number, FFT>();

/**
 * Filtreleme + bant sınırlı ara değerleme: ters FFT öncesinde tayf sıfırla uzatılır, böylece
 * filtrelenmiş izdüşüm `up` kat sık örneklenir. Geri izdüşümün doğrusal ara değerlemesi, seyrek
 * örneklerde tayfın kopyalarını tam bastıramaz ve kemik çevresinde ince tarama çizgileri bırakır;
 * sık örnekleme bu kopyaları gözle görülmeyecek düzeye indirir.
 */
export function filterSinogramUp(p: Float32Array, geo: ProjGeom, kernel: KernelDef, up = 2, out?: Float32Array): { q: Float32Array; geo: ProjGeom } {
  const { nv, nb, ds } = geo;
  const { fft, H, L } = rampFilter(nb, ds, kernel);
  const nbu = nb * up, LU = L * up;
  const q = out ?? new Float32Array(nv * nbu);
  const re = new Float64Array(L), im = new Float64Array(L);
  let inv = fft;
  if (up > 1) {
    inv = upFft.get(LU) ?? new FFT(LU);
    upFft.set(LU, inv);
  }
  const re2 = up > 1 ? new Float64Array(LU) : re, im2 = up > 1 ? new Float64Array(LU) : im;
  // yeni örnekler dedektör merkezine göre simetrik kalsın: kesirli kayma (up−1)/(2·up)
  const cs = new Float64Array(L), sn = new Float64Array(L);
  const sh = (up - 1) / (2 * up);
  for (let k = 0; k < L; k++) {
    const kk = k <= L / 2 ? k : k - L;
    const a = (-2 * Math.PI * kk * sh) / L;
    cs[k] = Math.cos(a) * H[k] * up;
    sn[k] = Math.sin(a) * H[k] * up;
  }
  for (let v = 0; v < nv; v += 2) {
    re.fill(0);
    im.fill(0);
    const r0 = v * nb;
    const has2 = v + 1 < nv;
    const r1 = (v + 1) * nb;
    for (let b = 0; b < nb; b++) {
      re[b] = p[r0 + b];
      if (has2) im[b] = p[r1 + b];
    }
    fft.transform(re, im);
    if (up === 1)
      for (let k = 0; k < L; k++) {
        re[k] *= H[k];
        im[k] *= H[k];
      }
    else {
      re2.fill(0);
      im2.fill(0);
      const h = L / 2;
      for (let k = 0; k < L; k++) {
        const a = re[k] * cs[k] - im[k] * sn[k], b = re[k] * sn[k] + im[k] * cs[k];
        if (k === h) {
          // Nyquist bileşeni iki yana eşit bölünür (yalnız reel kısım kaymaz)
          const w = 0.5 * H[k] * up * Math.cos(Math.PI * sh);
          re2[h] += re[k] * w;
          im2[h] += im[k] * w;
          re2[LU - h] += re[k] * w;
          im2[LU - h] += im[k] * w;
        } else {
          const d = k < h ? k : LU - (L - k);
          re2[d] = a;
          im2[d] = b;
        }
      }
    }
    inv.transform(re2, im2, true);
    const o0 = v * nbu, o1 = (v + 1) * nbu;
    for (let b = 0; b < nbu; b++) {
      q[o0 + b] = re2[b];
      if (has2) q[o1 + b] = im2[b];
    }
  }
  return { q, geo: up === 1 ? geo : { nv, nb: nbu, ds: ds / up } };
}

export function fbp(p: Float32Array, geo: ProjGeom, kernel: KernelDef, rg: ReconGrid): Float32Array {
  const q = filterSinogram(p, geo, kernel);
  const img = new Float32Array(rg.m * rg.m);
  backproject(q, geo, rg, img);
  return img;
}
