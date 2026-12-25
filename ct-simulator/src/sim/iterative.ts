/**
 * Tam istatistiksel (model tabanlı) iteratif rekonstrüksiyon – eğitim gösterimi.
 *
 * Amaç fonksiyonu (cezalı ağırlıklı en küçük kareler, PWLS):
 *     Φ(x) = ½ Σᵢ wᵢ ([Ax]ᵢ − yᵢ)²  +  β Σ_{j~k} ω_jk ψ_δ(x_j − x_k)
 *  - y: log-dönüştürülmüş, BHC uygulanmış ölçüm (sinogram)
 *  - A: sistem modeli (mesafe güdümlü ileri izdüşüm: kare piksel, sonlu kanal + odak bulanıklığı)
 *  - wᵢ: istatistiksel ağırlık ≈ 1/Var(yᵢ) ≈ ışının etkin foton sayısı (NEQ). Az foton alan
 *    (gürültülü) ışınlar daha az güvenilir sayılır → metal/omuz çizgileri ve gürültü azalır.
 *  - ψ_δ: Huber kenar koruyucu ceza (küçük farklar – gürültü – karesel cezalanır,
 *    büyük farklar – gerçek kenarlar – doğrusal: kenarlar korunur).
 *
 * Çözücü: sıralı alt kümeli ayrılabilir karesel vekil (OS-SQS, Erdoğan & Fessler 1999):
 *     x ← [x − (M·Aₛᵀ Wₛ(Aₛx − yₛ) + β∇R(x)) / (Aᵀ W A 1 + β·D_R)]₊
 * Her alt-iterasyon görünümlerin 1/M'ini kullanır; tam iterasyon = M alt-iterasyon.
 *
 * Döngü (klinik IR'nin özü):  tahmin → ileri izdüşüm → ölçümle karşılaştır (artık) →
 * artığı geri izdüşür → düzenlileştir → güncelle → tekrar.
 */
import { projectDD, viewAngles, type ProjGeom, type ReconGrid } from './projector';
import { estimateNoise } from './ir';
import { noiseSigma, rmseIn, softTissueMask } from './metrics';
import { blurRows } from './slice';

export interface IterOptions {
  /** tam iterasyon sayısı */
  iters: number;
  /** sıralı alt küme sayısı (görünüm sayısını bölmeli) */
  subsets: number;
  /** düzenlileştirme oranı (ceza eğriliği / tipik veri eğriliği) */
  beta: number;
  /** Huber eşiği (HU) */
  deltaHU: number;
  /** başlangıç görüntüsü */
  init: 'zero' | 'fbp';
  /** istatistiksel ağırlıklar (PWLS) – false: ağırlıksız en küçük kareler */
  weighted: boolean;
  /** Nesterov ivmesi */
  momentum?: boolean;
}

/** destek eşiği (HU) ve genişletme (mm) */
const SUPPORT_HU = -950;
/** ivme ilk birkaç tam iterasyonda serbest, sonra her iterasyonda sıfırlanır (hızlı başlangıç + kararlılık) */
const MOMENTUM_FREE_ITERS = 4;
const SUPPORT_DIL_MM = 10;
/**
 * İç ızgara, gösterilen görüntüden bu kadar ince. 1,56 mm'lik pikseller keskin kenarı (cilt/hava)
 * temsil edemez; veri terimi bunu komşu piksellerde taşma olarak telafi eder (kenar artefaktı,
 * Zbijewski & Beekman 2004). İnce ızgarada çözüp 2×2 ortalamak bu hatayı giderir.
 */
export const OVER = 2;

export const DEFAULT_ITER: IterOptions = { iters: 6, subsets: 20, beta: 0.02, deltaHU: 8, init: 'fbp', weighted: true, momentum: false };

export interface IterSnapshot {
  /** toplam alt-iterasyon (güncelleme) sayısı */
  update: number;
  /** tam iterasyon (kesirli olabilir: update / M) */
  iter: number;
  /** görüntü (HU) */
  img: Float32Array;
  /** artık sinogram Ax − y (her ikinci görünüm, kanal çiftlerinin ortalaması: rnv × rnb) */
  residual: Float32Array;
  /** bu anlık görüntüye kadar yapılan son güncelleme (HU, aynı ızgara) */
  update_img: Float32Array;
}

export interface IterCurvePoint {
  iter: number;
  /** ½ Σ w (Ax−y)² / Σw (ağırlıklı ortalama kare artık) */
  data: number;
  /** β·R(x) (aynı normalizasyon) */
  penalty: number;
  /** gürültü σ (HU, homojen yumuşak doku pencereleri) */
  noise: number;
  /** gerçeğe (fantom) uzaklık – RMSE (HU), vücudun yumuşak dokusunda */
  rmse: number | null;
}

export interface IterResult {
  opts: IterOptions;
  subsets: number;
  snaps: IterSnapshot[];
  curve: IterCurvePoint[];
  rnv: number;
  rnb: number;
  ms: number;
}

/** Alt küme sırası: bit ters çevrilmiş sıra → ardışık alt kümeler açısal olarak uzak. */
function subsetOrder(M: number): number[] {
  const bits = Math.max(1, Math.ceil(Math.log2(M)));
  const rev = (x: number) => {
    let r = 0;
    for (let i = 0; i < bits; i++) if (x & (1 << i)) r |= 1 << (bits - 1 - i);
    return r;
  };
  return Array.from({ length: M }, (_, i) => i).sort((a, b) => rev(a) - rev(b));
}

/** nv'yi bölen ve hedefe en yakın alt küme sayısı. */
export function pickSubsets(nv: number, target: number): number {
  let best = 1;
  for (let d = 1; d <= nv; d++) if (nv % d === 0 && Math.abs(d - target) < Math.abs(best - target)) best = d;
  return best;
}

/**
 * @param y      sinogram (nv×nb)
 * @param w      etkin NEQ (istatistiksel ağırlık) veya null
 * @param geo    sinogram geometrisi
 * @param rg     görüntü ızgarası (izomerkez merkezli: cx = cy = 0)
 * @param muRef  suyun lineer katsayısı (1/cm) – HU dönüşümü
 * @param fbpHU  FBP görüntüsü (init='fbp' ve destek için, aynı ızgara)
 * @param truthHU gerçek (fantom) görüntü – gürültü ve RMSE eğrileri için (isteğe bağlı)
 * @param snapAt anlık görüntü alınacak güncelleme sayıları
 * @param fbpFine aynı FBP'nin iç ızgaradaki hâli (HU, OVER× ince) – başlangıcın ince ayrıntısı
 */
export function iterativeRecon(
  y: Float32Array,
  w: Float32Array | null,
  geo: ProjGeom,
  rg: ReconGrid,
  muRef: number,
  opts: IterOptions,
  fbpHU: Float32Array | null,
  truthHU: Float32Array | null,
  snapAt?: number[],
  blurBins = 0,
  fbpFine: Float32Array | null = null,
): IterResult {
  const t0 = performance.now();
  const { nv, nb, ds } = geo;
  const mo = rg.m, NO = mo * mo;
  const m = mo * OVER, pix = rg.pix / OVER, N = m * m;
  const M = pickSubsets(nv, opts.subsets);
  const order = subsetOrder(M);
  const toHU = (mu: number) => (1000 * (mu - muRef)) / muRef;
  const fromHU = (hu: number) => muRef * (1 + hu / 1000);

  // --- destek (çıktı ızgarasında): FBP'de cisim görünen yerler ve 10 mm çevresi. Tarama dairesinin dışı
  // yalnızca cismin daireyi aştığı satır/sütunlarda açılır (masa kenarı, kollar): veride bulunan ama modelde
  // yer verilmeyen zayıflatma çizgi üretir; gereksiz açılan alan ise hesabı uzatır.
  const { sup, inCircle } = supportMask(fbpHU, mo, rg.pix, Math.min((mo * rg.pix) / 2, (nb * ds) / 2) - rg.pix);
  const supp = new Uint8Array(N);
  /** satır başına desteğin ilk ve son sütunu */
  const ia = new Int32Array(m).fill(m), ib = new Int32Array(m).fill(-1);
  for (let j = 0; j < m; j++) {
    const jo = ((j / OVER) | 0) * mo;
    for (let i = 0; i < m; i++)
      if (sup[jo + ((i / OVER) | 0)]) {
        supp[j * m + i] = 1;
        if (i < ia[j]) ia[j] = i;
        ib[j] = i;
      }
  }
  const bb = { i0: m, i1: -1, j0: m, j1: -1 };
  for (let j = 0; j < m; j++)
    if (ib[j] >= 0) {
      if (ia[j] < bb.i0) bb.i0 = ia[j];
      if (ib[j] > bb.i1) bb.i1 = ib[j];
      if (j < bb.j0) bb.j0 = j;
      bb.j1 = j;
    }
  const jA = Math.max(1, bb.j0), jB = Math.min(m - 2, bb.j1);
  bb.i0 = Math.max(0, bb.i0 - 1);
  bb.j0 = Math.max(0, bb.j0 - 1);
  bb.i1 = Math.min(m - 1, bb.i1 + 2);
  bb.j1 = Math.min(m - 1, bb.j1 + 2);

  // --- istatistiksel ağırlıklar (medyana normalize)
  const NR = nv * nb;
  const wn = new Float32Array(NR);
  if (opts.weighted && w) {
    const vals: number[] = [];
    for (let k = 0; k < NR; k += 7) if (y[k] > 0.05) vals.push(w[k]);
    vals.sort((a, b) => a - b);
    const med = vals.length ? vals[vals.length >> 1] : 1;
    for (let k = 0; k < NR; k++) wn[k] = Math.min(20, w[k] / Math.max(1e-9, med));
  } else wn.fill(1);

  // --- sistem modeli A: kare piksellerin sonlu genişlikte kanallara izdüşümü + odak bulanıklığı (simetrik → kendi eşleniği)
  const all = Array.from({ length: nv }, (_, v) => v);
  const rowTmp = new Float32Array(nb);
  /** kanal açıklığı izdüşümün içinde (kutu, σ² = 1/12); kalan: odak noktası */
  const focal = Math.sqrt(Math.max(0, blurBins * blurBins - 1 / 12));
  const blurViews = (a: Float32Array, views: number[]) => {
    if (focal < 0.05) return;
    for (const v of views) {
      rowTmp.set(a.subarray(v * nb, (v + 1) * nb));
      blurRows(rowTmp, 1, nb, focal);
      a.set(rowTmp, v * nb);
    }
  };
  const fwd = (x: Float32Array, out: Float32Array, views: number[]) => {
    projectDD(x, m, pix, bb, geo, out, views);
    blurViews(out, views);
  };
  const scaleB = (0.1 * pix * pix) / ds;
  const area: Area = { m, pix, jA, jB, ia, ib };
  const back = (sg: Float32Array, out: Float32Array, views: number[]) => backViews(sg, geo, views, area, out);

  // --- SQS paydası: Aᵀ W A 1 (nesne desteği üzerinde)
  const ones = new Float32Array(N);
  for (let i = 0; i < N; i++) ones[i] = supp[i];
  const fx = new Float32Array(NR);
  const rs = new Float32Array(NR);
  fwd(ones, fx, all);
  for (let k = 0; k < NR; k++) rs[k] = fx[k] * wn[k];
  const dData = new Float32Array(N);
  back(rs, dData, all);
  // ceza eğriliği: 8 komşu, ω = 1 (eksen) / 1/√2 (çapraz); SQS: 2·Σω
  const omegaSum = 4 + 4 * W2;
  const dVals: number[] = [];
  for (let i = 0; i < N; i += 13) if (supp[i] && dData[i] > 0) dVals.push(dData[i] * scaleB);
  dVals.sort((a, b) => a - b);
  const dTyp = dVals.length ? dVals[dVals.length >> 1] : 1;
  const beta = (opts.beta * dTyp) / (2 * omegaSum);
  const delta = (opts.deltaHU / 1000) * muRef;
  // adımın çarpanları: x ← x − (kG·Aᵀr + kP·∇R)
  const kG = new Float32Array(N), kP = new Float32Array(N);
  for (let i = 0; i < N; i++)
    if (supp[i]) {
      const d = Math.max(dData[i] * scaleB, 1e-3 * dTyp) + beta * 2 * omegaSum;
      kG[i] = (M * scaleB) / d;
      kP[i] = beta / d;
    }

  // --- başlangıç: 2×2 ortalaması gösterilen FBP'ye eşit, ince ayrıntısı ince FBP'den
  let x = new Float32Array(N);
  if (opts.init === 'fbp' && fbpHU)
    for (let jo = 0; jo < mo; jo++)
      for (let io = 0; io < mo; io++) {
        const ko = jo * mo + io;
        if (!sup[ko]) continue;
        let mean = 0;
        if (fbpFine) for (let a = 0; a < OVER; a++) for (let b = 0; b < OVER; b++) mean += fbpFine[(jo * OVER + a) * m + io * OVER + b];
        mean /= OVER * OVER;
        for (let a = 0; a < OVER; a++)
          for (let b = 0; b < OVER; b++) {
            const k = (jo * OVER + a) * m + io * OVER + b;
            x[k] = Math.max(0, fromHU(fbpHU[ko] + (fbpFine ? fbpFine[k] - mean : 0)));
          }
      }

  const subViews: number[][] = Array.from({ length: M }, (_, sIdx) => {
    const vs: number[] = [];
    for (let v = sIdx; v < nv; v += M) vs.push(v);
    return vs;
  });
  const g = new Float32Array(N);
  const gp = new Float32Array(N);

  const huber = (t: number) => (t = Math.abs(t)) <= delta ? 0.5 * t * t : delta * (t - 0.5 * delta);
  const penaltyValue = (a: Float32Array) => {
    let val = 0;
    for (let j = jA; j <= jB; j++)
      for (let i = Math.max(1, ia[j]), k = j * m + i; i <= Math.min(m - 2, ib[j]); i++, k++)
        val += huber(a[k] - a[k + 1]) + huber(a[k] - a[k + m]) + W2 * (huber(a[k] - a[k + m + 1]) + huber(a[k] - a[k + m - 1]));
    return val;
  };

  const R2 = Math.max(1, nv >> 1), B2 = Math.max(1, nb >> 1);
  const snaps: IterSnapshot[] = [];
  const curve: IterCurvePoint[] = [];
  const total = opts.iters * M;
  const snapSet = new Set((snapAt ?? defaultSnaps(M, opts.iters)).filter((u) => u <= total));
  /** gösterilen görüntü: ince ızgaranın OVER×OVER ortalaması (HU) */
  const huImg = (a: Float32Array) => {
    const o = new Float32Array(NO).fill(-1024);
    for (let jo = 0; jo < mo; jo++)
      for (let io = 0; io < mo; io++) {
        const ko = jo * mo + io;
        if (!inCircle[ko]) continue;
        let s = 0;
        for (let p = 0; p < OVER; p++) for (let q = 0; q < OVER; q++) s += a[(jo * OVER + p) * m + io * OVER + q];
        o[ko] = toHU(s / (OVER * OVER));
      }
    return o;
  };
  const soft = truthHU ? softTissueMask(truthHU, mo) : null;
  let prevSnap = huImg(x);
  // veri terimi ve gösterilen artık için görünümlerin yarısı yeter
  const even = all.filter((v) => v % 2 === 0);
  let wsum = 0;
  for (const v of even) for (let k = v * nb, e = k + nb; k < e; k++) wsum += wn[k];
  const metrics = (a: Float32Array, iterF: number, wantSnap: boolean, upd: number) => {
    fwd(a, fx, even);
    let dsum = 0;
    for (const v of even)
      for (let k = v * nb, e = k + nb; k < e; k++) {
        const r = fx[k] - y[k];
        rs[k] = r;
        dsum += wn[k] * r * r;
      }
    const img = huImg(a);
    curve.push({
      iter: iterF,
      data: (0.5 * dsum) / wsum,
      penalty: (0.5 * beta * penaltyValue(a)) / wsum,
      noise: truthHU && soft ? noiseSigma(img, truthHU, soft, mo) : estimateNoise(img, mo),
      rmse: truthHU && soft ? rmseIn(img, truthHU, soft) : null,
    });
    if (wantSnap) {
      const res = new Float32Array(R2 * B2);
      for (let v = 0; v < R2; v++)
        for (let b = 0; b < B2; b++) {
          const k0 = 2 * v * nb + 2 * b;
          res[v * B2 + b] = 0.5 * (rs[k0] + rs[k0 + 1]);
        }
      const di = new Float32Array(NO);
      for (let i = 0; i < NO; i++) di[i] = img[i] > -1024 ? img[i] - prevSnap[i] : 0;
      snaps.push({ update: upd, iter: upd / M, img, residual: res, update_img: di });
      prevSnap = img;
    }
  };
  metrics(x, 0, true, 0);

  // --- OS-SQS + Nesterov ivmesi (Kim–Ramani–Fessler 2015), gradyan tabanlı yeniden başlatma
  const mom = opts.momentum !== false;
  let z = mom ? new Float32Array(x) : x;
  let xNew = mom ? new Float32Array(N) : x;
  let tk = 1;
  let upd = 0;
  for (let it = 0; it < opts.iters; it++) {
    // ivme her tam iterasyonda sıfırlanır: OS + Nesterov birikimli kararsızlığını önler
    if (mom && it >= MOMENTUM_FREE_ITERS) {
      tk = 1;
      z.set(x);
    }
    for (const sIdx of order) {
      const views = subViews[sIdx];
      fwd(z, fx, views);
      for (const v of views) for (let k = v * nb, e = k + nb; k < e; k++) rs[k] = wn[k] * (fx[k] - y[k]);
      blurViews(rs, views);
      back(rs, g, views);
      huberGrad(z, area, delta, gp);
      let dot = 0;
      for (let j = jA; j <= jB; j++)
        for (let k = j * m + ia[j], e = j * m + ib[j]; k <= e; k++) {
          const zk = z[k];
          const v = supp[k] ? zk - kG[k] * g[k] - kP[k] * gp[k] : 0;
          const nx = v > 0 ? v : 0;
          if (mom) dot += (zk - nx) * (nx - x[k]);
          xNew[k] = nx;
        }
      if (mom) {
        const xo = x; // önceki tahmin
        x = xNew;
        xNew = xo;
        if (dot > 0) {
          // ivme ters yöne itiyor → yeniden başlat (kararlılık)
          tk = 1;
          z.set(x);
        } else {
          const t1 = (1 + Math.sqrt(1 + 4 * tk * tk)) / 2, c = (tk - 1) / t1;
          for (let j = jA; j <= jB; j++) for (let k = j * m + ia[j], e = j * m + ib[j]; k <= e; k++) z[k] = Math.max(0, x[k] + c * (x[k] - xo[k]));
          tk = t1;
        }
      }
      upd++;
      if (snapSet.has(upd) && upd % M !== 0) metrics(x, upd / M, true, upd);
    }
    metrics(x, it + 1, snapSet.has(upd), upd);
  }
  return { opts, subsets: M, snaps, curve, rnv: R2, rnb: B2, ms: performance.now() - t0 };
}

/** Hesap alanı: satır j'de [ia[j], ib[j]] sütunları, j ∈ [jA, jB]. */
interface Area {
  m: number;
  pix: number;
  jA: number;
  jB: number;
  ia: Int32Array;
  ib: Int32Array;
}

const W2 = Math.SQRT1_2;
let qpScratch = new Float32Array(0);

/** Geri izdüşüm Aᵀ (ölçeksiz): verilen görünümler, yalnızca hesap alanında; dörder görünüm birlikte. */
function backViews(sg: Float32Array, geo: ProjGeom, views: number[], area: Area, out: Float32Array): void {
  const { nv, nb, ds } = geo, { m, pix, jA, jB, ia, ib } = area;
  const { cos, sin } = viewAngles(nv);
  const half = (m - 1) / 2, n = views.length;
  const P = Math.max(2, Math.ceil((Math.SQRT1_2 * m * pix) / ds - (nb - 1) / 2) + 4);
  const nbp = nb + 2 * P, cb = (nbp - 1) / 2;
  if (qpScratch.length < n * nbp + 4) qpScratch = new Float32Array(n * nbp + 4);
  const qp = qpScratch;
  for (let q = 0; q < n; q++) qp.set(sg.subarray(views[q] * nb, (views[q] + 1) * nb), q * nbp + P);
  for (let j = jA; j <= jB; j++) if (ib[j] >= ia[j]) out.fill(0, j * m + ia[j], j * m + ib[j] + 1);
  let q = 0;
  for (; q + 3 < n; q += 4) {
    const a0 = views[q], a1 = views[q + 1], a2 = views[q + 2], a3 = views[q + 3];
    const d0 = (pix * cos[a0]) / ds, d1 = (pix * cos[a1]) / ds, d2 = (pix * cos[a2]) / ds, d3 = (pix * cos[a3]) / ds;
    const e0 = (pix * sin[a0]) / ds, e1 = (pix * sin[a1]) / ds, e2 = (pix * sin[a2]) / ds, e3 = (pix * sin[a3]) / ds;
    const r0 = q * nbp, r1 = r0 + nbp, r2 = r1 + nbp, r3 = r2 + nbp;
    for (let j = jA; j <= jB; j++) {
      const i0 = ia[j], i1 = ib[j];
      if (i1 < i0) continue;
      const u = i0 - half, v = j - half;
      let t0 = u * d0 + v * e0 + cb, t1 = u * d1 + v * e1 + cb, t2 = u * d2 + v * e2 + cb, t3 = u * d3 + v * e3 + cb;
      for (let o = j * m + i0, e = j * m + i1; o <= e; o++) {
        let b = t0 | 0, k = r0 + b;
        let acc = qp[k] + (qp[k + 1] - qp[k]) * (t0 - b);
        b = t1 | 0; k = r1 + b;
        acc += qp[k] + (qp[k + 1] - qp[k]) * (t1 - b);
        b = t2 | 0; k = r2 + b;
        acc += qp[k] + (qp[k + 1] - qp[k]) * (t2 - b);
        b = t3 | 0; k = r3 + b;
        acc += qp[k] + (qp[k + 1] - qp[k]) * (t3 - b);
        out[o] += acc;
        t0 += d0; t1 += d1; t2 += d2; t3 += d3;
      }
    }
  }
  for (; q < n; q++) {
    const a0 = views[q], d0 = (pix * cos[a0]) / ds, e0 = (pix * sin[a0]) / ds, r0 = q * nbp;
    for (let j = jA; j <= jB; j++) {
      const i0 = ia[j], i1 = ib[j];
      if (i1 < i0) continue;
      let t = (i0 - half) * d0 + (j - half) * e0 + cb;
      for (let o = j * m + i0, e = j * m + i1; o <= e; o++) {
        const b = t | 0, k = r0 + b;
        out[o] += qp[k] + (qp[k + 1] - qp[k]) * (t - b);
        t += d0;
      }
    }
  }
}

/** Huber cezasının gradyanı: sağ, alt ve iki alt çapraz komşu (her çift bir kez). */
function huberGrad(a: Float32Array, area: Area, delta: number, gp: Float32Array): void {
  const { m, jA, jB, ia, ib } = area;
  gp.fill(0, jA * m, Math.min(gp.length, (jB + 2) * m));
  for (let j = jA; j <= jB; j++) {
    const i0 = Math.max(1, ia[j]), i1 = Math.min(m - 2, ib[j]);
    for (let k = j * m + i0, e = j * m + i1; k <= e; k++) {
      const v = a[k];
      let s = 0, d = v - a[k + 1];
      d = d > delta ? delta : d < -delta ? -delta : d;
      s += d; gp[k + 1] -= d;
      d = v - a[k + m];
      d = d > delta ? delta : d < -delta ? -delta : d;
      s += d; gp[k + m] -= d;
      d = v - a[k + m + 1];
      d = W2 * (d > delta ? delta : d < -delta ? -delta : d);
      s += d; gp[k + m + 1] -= d;
      d = v - a[k + m - 1];
      d = W2 * (d > delta ? delta : d < -delta ? -delta : d);
      s += d; gp[k + m - 1] -= d;
      gp[k] += s;
    }
  }
}

/** Hesaplanacak alan (çıktı ızgarasında) ve tarama dairesi. */
function supportMask(fbpHU: Float32Array | null, m: number, pix: number, R: number): { sup: Uint8Array; inCircle: Uint8Array } {
  const N = m * m, half = (m - 1) / 2;
  const inCircle = new Uint8Array(N);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const xx = (i - half) * pix, yy = (j - half) * pix;
      inCircle[j * m + i] = xx * xx + yy * yy <= R * R ? 1 : 0;
    }
  if (!fbpHU) return { sup: new Uint8Array(N).fill(1), inCircle };
  let obj = new Uint8Array(N);
  for (let k = 0; k < N; k++) obj[k] = inCircle[k] && fbpHU[k] > SUPPORT_HU ? 1 : 0;
  for (let it = Math.max(2, Math.round(SUPPORT_DIL_MM / pix)); it > 0; it--) {
    const o2 = new Uint8Array(obj);
    for (let j = 1; j < m - 1; j++)
      for (let i = 1, k = j * m + 1; i < m - 1; i++, k++) if (!obj[k] && (obj[k - 1] || obj[k + 1] || obj[k - m] || obj[k + m])) o2[k] = 1;
    obj = o2;
  }
  // dairenin dışı: cisim dairenin kenarına dayanıyorsa o yönde ızgara kenarına kadar aç
  const sup = new Uint8Array(obj);
  const E = 4;
  for (let q = 0; q < m; q++) {
    for (const [first, step] of [[q * m, 1], [q * m + m - 1, -1], [q, m], [q + (m - 1) * m, -m]]) {
      let n = 0;
      while (n < m && !inCircle[first + n * step]) n++;
      if (n >= m) continue;
      let touch = false;
      for (let e = 0; e < E; e++) if (n + e < m && obj[first + (n + e) * step]) touch = true;
      if (touch) for (let e = 0; e < n + E && e < m; e++) sup[first + e * step] = 1;
    }
  }
  return { sup, inCircle };
}

/** Varsayılan anlık görüntü noktaları: ilk iterasyonun içinden birkaç alt-iterasyon + iterasyon sonları. */
export function defaultSnaps(M: number, iters: number): number[] {
  const s = new Set<number>([1, 2, Math.max(3, Math.round(M / 4)), Math.max(4, Math.round(M / 2))]);
  for (const k of [1, 2, 3, 5, 8, 12, 16, 20, 30]) if (k <= iters) s.add(k * M);
  s.add(iters * M);
  return [...s].sort((a, b) => a - b);
}
