/**
 * Paralel ışın (fan→paralel yeniden gruplanmış) geometrisinde Joseph ileri izdüşümü
 * ve piksel güdümlü doğrusal enterpolasyonlu geri izdüşüm.
 *
 * Görüntü ızgarası izomerkez merkezlidir: piksel (i,j) → x=(i−c)·dx, y=(j−c)·dx.
 * Görünüm açısı θ_v = v·π/nv; ışın: x·cosθ + y·sinθ = s.
 */
import type { BBox } from '../phantom/raster';

export interface ProjGeom {
  nv: number;
  nb: number;
  ds: number; // mm
}

export function viewAngles(nv: number): { cos: Float64Array; sin: Float64Array } {
  const cos = new Float64Array(nv), sin = new Float64Array(nv);
  for (let v = 0; v < nv; v++) {
    const t = (v * Math.PI) / nv;
    cos[v] = Math.cos(t);
    sin[v] = Math.sin(t);
  }
  return { cos, sin };
}

let tScratch: Float32Array | null = null;

/** Her satırın dolu aralığı: boş hava izdüşüme katılmaz. */
function rowExtents(a: Float32Array, n: number, j0: number, j1: number, i0: number, i1: number, ra: Int32Array, rb: Int32Array): void {
  ra.fill(1);
  rb.fill(0);
  for (let j = j0; j <= j1; j++) {
    const o = j * n;
    let x = i0;
    while (x <= i1 && a[o + x] === 0) x++;
    if (x > i1) continue;
    let y = i1;
    while (a[o + y] === 0) y--;
    ra[j] = x;
    rb[j] = y;
  }
}

/** Işınların satırları kestiği görünümler: her satırı bütün kanallara sırayla dağıtır (ardışık bellek erişimi). */
function projectRows(a: Float32Array, n: number, j0: number, j1: number, ra: Int32Array, rb: Int32Array, pc: number, ps: number, ds: number, dx: number, acc: Float64Array, nb: number): void {
  const c0 = (n - 1) / 2, cb = (nb - 1) / 2;
  const du = ds / pc / dx, inv = 1 / du, tan = ps / pc;
  const base = c0 - cb * du;
  for (let j = j0; j <= j1; j++) {
    const e0 = ra[j], e1 = rb[j];
    if (e0 > e1) continue;
    const u0 = base - (j - c0) * tan;
    const lo = e0 > 0 ? e0 - 1 : 0, hi = e1 + 1 < n - 2 ? e1 + 1 : n - 2;
    let xa = (lo - u0) * inv, xb = (hi - u0) * inv;
    if (xa > xb) { const t = xa; xa = xb; xb = t; }
    const ba = xa > 0 ? Math.ceil(xa) : 0, be = xb < nb - 1 ? Math.floor(xb) : nb - 1;
    const o = j * n;
    let u = u0 + ba * du;
    for (let b = ba; b <= be; b++) {
      const iu = u | 0;
      const k = o + iu;
      const v = a[k];
      acc[b] += v + (a[k + 1] - v) * (u - iu);
      u += du;
    }
  }
}

/**
 * Kanalları ayrı ayrı izdüşürür. Çıktı birimi: kanal değeri × cm.
 * Yatık ışınlarda aynı döngü devrik görüntü üzerinde çalışır.
 * @param n ızgara boyutu, dx mm/piksel
 * @param views [v0, v1) aralığı veya görünüm listesi; verilmeyenlere dokunulmaz
 */
export function projectJoseph(
  imgs: Float32Array[],
  n: number,
  dx: number,
  bb: BBox,
  geo: ProjGeom,
  outs: Float32Array[],
  views?: { v0: number; v1: number } | number[],
): void {
  const { nv, nb, ds } = geo;
  const { cos, sin } = viewAngles(nv);
  const list: number[] = [];
  if (Array.isArray(views)) list.push(...views);
  else for (let v = views?.v0 ?? 0; v < (views?.v1 ?? nv); v++) list.push(v);
  const i0 = Math.max(0, bb.i0), i1 = Math.min(n - 2, bb.i1);
  const j0 = Math.max(0, bb.j0), j1 = Math.min(n - 2, bb.j1);
  const steep = list.some((v) => Math.abs(cos[v]) < Math.abs(sin[v]));
  const acc = new Float64Array(nb);
  const ra = new Int32Array(n), rb = new Int32Array(n), ta = new Int32Array(n), tb = new Int32Array(n);
  for (let c = 0; c < imgs.length; c++) {
    const a = imgs[c], out = outs[c];
    const empty = i1 < i0 || j1 < j0;
    if (!empty) rowExtents(a, n, j0, j1, i0, i1, ra, rb);
    let t = a;
    if (steep && !empty) {
      if (!tScratch || tScratch.length !== n * n) tScratch = new Float32Array(n * n);
      t = tScratch;
      const I0 = Math.max(0, i0 - 2), I1 = Math.min(n - 1, i1 + 2), J0 = Math.max(0, j0 - 2), J1 = Math.min(n - 1, j1 + 2);
      const B = 24;
      for (let jj = J0; jj <= J1; jj += B)
        for (let ii = I0; ii <= I1; ii += B) {
          const je = Math.min(J1, jj + B - 1), ie = Math.min(I1, ii + B - 1);
          for (let j = jj; j <= je; j++) for (let i = ii, k = j * n + ii; i <= ie; i++, k++) t[i * n + j] = a[k];
        }
      rowExtents(t, n, i0, i1, j0, j1, ta, tb);
    }
    for (const v of list) {
      acc.fill(0);
      const cc = cos[v], ss = sin[v];
      let dl: number;
      if (Math.abs(cc) >= Math.abs(ss)) {
        dl = (dx / Math.abs(cc)) * 0.1; // cm
        if (!empty) projectRows(a, n, j0, j1, ra, rb, cc, ss, ds, dx, acc, nb);
      } else {
        dl = (dx / Math.abs(ss)) * 0.1;
        if (!empty) projectRows(t, n, i0, i1, ta, tb, ss, cc, ds, dx, acc, nb);
      }
      const o = v * nb;
      for (let b = 0; b < nb; b++) out[o + b] = acc[b] * dl;
    }
  }
}

export interface ReconGrid {
  m: number; // matris
  pix: number; // mm
  cx: number; // rekon merkezi (izomerkez koordinatı, mm)
  cy: number;
}

/**
 * Filtrelenmiş sinogramın geri izdüşümü. out += (π/nv)·Σ q.
 * Yalnızca [v0, v1) görünümleri (aşamalı görselleştirme için).
 * Sinogram iki yandan sıfır dolgulanır; böylece iç döngü sınır kontrolü içermez
 * ve dört görünüm aynı anda işlenir (bellek trafiği azalır).
 */
export function backproject(q: Float32Array, geo: ProjGeom, rg: ReconGrid, out: Float32Array, v0 = 0, v1 = geo.nv): void {
  const { nv, nb, ds } = geo;
  const { m, pix, cx, cy } = rg;
  const { cos, sin } = viewAngles(nv);
  const half = (m - 1) / 2;
  const scale = Math.PI / nv;
  const maxS = Math.SQRT2 * (m * pix) / 2 + Math.hypot(cx, cy) + 2 * pix;
  const P = Math.max(2, Math.ceil(maxS / ds - (nb - 1) / 2) + 3);
  const nbp = nb + 2 * P;
  const cb = (nbp - 1) / 2;
  const nvv = v1 - v0;
  const qp = new Float32Array(nvv * nbp + 4);
  for (let v = 0; v < nvv; v++) qp.set(q.subarray((v0 + v) * nb, (v0 + v + 1) * nb), v * nbp + P);
  const xStart = cx - half * pix;
  let v = 0;
  for (; v + 3 < nvv; v += 4) {
    const va = v0 + v;
    const c0 = cos[va], c1 = cos[va + 1], c2 = cos[va + 2], c3 = cos[va + 3];
    const s0 = sin[va], s1 = sin[va + 1], s2 = sin[va + 2], s3 = sin[va + 3];
    const r0 = v * nbp, r1 = r0 + nbp, r2 = r1 + nbp, r3 = r2 + nbp;
    const d0 = (pix * c0) / ds, d1 = (pix * c1) / ds, d2 = (pix * c2) / ds, d3 = (pix * c3) / ds;
    for (let r = 0; r < m; r++) {
      const y = cy + (r - half) * pix;
      let t0 = (xStart * c0 + y * s0) / ds + cb;
      let t1 = (xStart * c1 + y * s1) / ds + cb;
      let t2 = (xStart * c2 + y * s2) / ds + cb;
      let t3 = (xStart * c3 + y * s3) / ds + cb;
      const o = r * m;
      for (let col = 0; col < m; col++) {
        let i = t0 | 0, f = t0 - i, k = r0 + i;
        let acc = qp[k] + (qp[k + 1] - qp[k]) * f;
        i = t1 | 0; f = t1 - i; k = r1 + i;
        acc += qp[k] + (qp[k + 1] - qp[k]) * f;
        i = t2 | 0; f = t2 - i; k = r2 + i;
        acc += qp[k] + (qp[k + 1] - qp[k]) * f;
        i = t3 | 0; f = t3 - i; k = r3 + i;
        acc += qp[k] + (qp[k + 1] - qp[k]) * f;
        out[o + col] += acc * scale;
        t0 += d0; t1 += d1; t2 += d2; t3 += d3;
      }
    }
  }
  for (; v < nvv; v++) {
    const va = v0 + v;
    const c = cos[va], s = sin[va];
    const row = v * nbp;
    const dt = (pix * c) / ds;
    for (let r = 0; r < m; r++) {
      const y = cy + (r - half) * pix;
      let t = (xStart * c + y * s) / ds + cb;
      const o = r * m;
      for (let col = 0; col < m; col++) {
        const it = t | 0;
        const f = t - it;
        const k = row + it;
        out[o + col] += (qp[k] + (qp[k + 1] - qp[k]) * f) * scale;
        t += dt;
      }
    }
  }
}
