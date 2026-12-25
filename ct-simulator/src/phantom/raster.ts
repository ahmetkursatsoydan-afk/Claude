/**
 * Ressam (painter) algoritmasıyla kısmi hacim (anti-aliased) rasterleştirme.
 * Her şekil, kenarlarda piksel kaplama oranıyla (coverage) karıştırılır; böylece
 * düzlem içi kısmi hacim etkisi, z yönünde alt örnekleme ile de kesit kalınlığı
 * boyunca kısmi hacim etkisi modellenir.
 */
import { fbm3, valueNoise3 } from '../sim/noise3';
import { TABLE_TOP_Y, type BlobShape, type EllShape, type FieldShape, type Paint, type SegShape, type Shape2D, type Structure, type Texture } from './types';

export interface Grid {
  n: number;
  dx: number; // mm/piksel
  x0: number; // (0,0) piksel merkezi x (hasta koordinatı)
  y0: number;
}

export interface BBox {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

export type ConcFn = (comp: string) => number;

/**
 * Doku gürültüsü önbelleği: bir dilim (slab) içinde doku alanı z'ye göre yavaş değiştiğinden
 * gürültü, piksel başına yalnızca bir kez (dilim merkezi z'sinde) hesaplanır.
 */
export class TexCache {
  private pool: Uint8Array[] = [];
  private used = 0;
  private map = new Map<string, Uint8Array>();
  private last: { t: Texture | null; a: Uint8Array | null } = { t: null, a: null };
  z = 0;
  constructor(readonly n: number) {}
  reset(z: number) {
    this.z = z;
    this.map.clear();
    this.used = 0;
    this.last = { t: null, a: null };
  }
  /** Aynı tür + ölçekteki dokular tek alanı paylaşır (8 bit, 255 = henüz hesaplanmadı). */
  get(t: Texture): Uint8Array {
    if (this.last.t === t) return this.last.a!;
    const key = t.kind + '|' + t.scale + '|' + (t.kind === 'trab' ? 0 : t.seed);
    let a = this.map.get(key);
    if (!a) {
      a = this.pool[this.used];
      if (!a) {
        a = new Uint8Array(this.n * this.n);
        this.pool.push(a);
      }
      a.fill(255);
      this.used++;
      this.map.set(key, a);
    }
    this.last = { t, a };
    return a;
  }
}

const tmpV = new Float32Array(4);

/** Solunum yer değiştirmesinin z'ye göre ağırlığı: diyafram–üst batında en büyük. */
export function breathWeight(z: number): number {
  if (z < 300) return 0;
  if (z < 430) return (z - 300) / 130;
  if (z < 650) return 1;
  if (z < 820) return 1 - (0.8 * (z - 650)) / 170;
  return 0.2;
}

export class PhantomModel {
  readonly structures: Structure[];
  private buckets: number[][] = [];
  private zBase: number;
  private bucketMm = 10;
  readonly zMin: number;
  readonly zMax: number;
  /** organik biçim bozulması (kusursuz elips görünümünü kırar); test fantomlarında kapalı */
  organic = false;

  constructor(structures: Structure[]) {
    this.structures = structures;
    let zMin = Infinity, zMax = -Infinity;
    for (const s of structures) {
      zMin = Math.min(zMin, s.zMin);
      zMax = Math.max(zMax, s.zMax);
    }
    this.zMin = zMin;
    this.zMax = zMax;
    this.zBase = Math.floor(zMin / this.bucketMm) - 1;
    const nb = Math.ceil(zMax / this.bucketMm) - this.zBase + 2;
    for (let i = 0; i < nb; i++) this.buckets.push([]);
    structures.forEach((s, idx) => {
      const b0 = Math.floor(s.zMin / this.bucketMm) - this.zBase;
      const b1 = Math.floor(s.zMax / this.bucketMm) - this.zBase;
      for (let b = Math.max(0, b0); b <= Math.min(nb - 1, b1); b++) this.buckets[b].push(idx);
    });
  }

  /**
   * z düzlemindeki boyaları üretir. disp ≠ 0 ise solunumla hareket eden yapılar
   * (motion katsayısıyla) z − disp·motion konumundan örneklenir; sıra (ressam) korunur.
   */
  emitAt(z: number, out: Paint[], disp = 0): void {
    out.length = 0;
    if (!disp) {
      const b = Math.floor(z / this.bucketMm) - this.zBase;
      if (b < 0 || b >= this.buckets.length) return;
      for (const idx of this.buckets[b]) {
        const s = this.structures[idx];
        if (z >= s.zMin && z <= s.zMax) s.emit(z, out);
      }
      return;
    }
    const ids = new Set<number>();
    for (const zz of [z, z - disp]) {
      const b = Math.floor(zz / this.bucketMm) - this.zBase;
      if (b >= 0 && b < this.buckets.length) for (const idx of this.buckets[b]) ids.add(idx);
    }
    const sorted = [...ids].sort((a, b) => a - b);
    for (const idx of sorted) {
      const s = this.structures[idx];
      const zz = s.motion ? z - disp * s.motion * breathWeight(z) : z;
      if (zz >= s.zMin && zz <= s.zMax) s.emit(zz, out);
    }
  }
}

/**
 * Organik biçim bozulması: yumuşak 3B gürültü alanıyla birkaç mm'lik yer değiştirme.
 * Masaya temas eden sırt ve masanın kendisi bozulmaz; kafatasında genlik küçüktür.
 */
export function organicShift(x: number, y: number, z: number): [number, number] {
  const fy = Math.min(1, Math.max(0, (TABLE_TOP_Y - 4 - y) / 45));
  if (fy <= 0) return [0, 0];
  const fz = z < 170 ? 0.22 : z < 300 ? 0.22 + (0.78 * (z - 170)) / 130 : 1;
  const k = fy * fz;
  const n = (xx: number, s: number, seed: number) => valueNoise3(xx / s + 40, y / s + 40, z / s + 40, seed) * 2 - 1;
  const ax = Math.abs(x), sg = Math.tanh(x / 22);
  // insan vücudu kabaca simetriktir: alanın ~%60'ı ayna simetrik, kalanı kişiye özgü asimetri
  return [
    k * (sg * 3.6 * n(ax, 88, 3) + 2.4 * n(x, 82, 13) + 1.5 * n(x, 29, 5)),
    k * (3.6 * n(ax, 84, 8) + 2 * n(x, 90, 18) + 1.5 * n(x, 27, 6)),
  ];
}

function applyOrganic(out: Float32Array[], tmp: Float32Array[], g: Grid, z: number, bb: BBox): void {
  const n = g.n, B = 8;
  const m = Math.ceil(n / B) + 2;
  const dxs = new Float32Array(m * m), dys = new Float32Array(m * m);
  for (let b = 0; b < m; b++)
    for (let a = 0; a < m; a++) {
      const [sx, sy] = organicShift(g.x0 + a * B * g.dx, g.y0 + b * B * g.dx, z);
      dxs[b * m + a] = sx / g.dx;
      dys[b * m + a] = sy / g.dx;
    }
  const pad = Math.ceil(10 / g.dx);
  const i0 = Math.max(1, bb.i0 - pad), i1 = Math.min(n - 3, bb.i1 + pad);
  const j0 = Math.max(1, bb.j0 - pad), j1 = Math.min(n - 3, bb.j1 + pad);
  // boş kanalları atla
  const active: number[] = [];
  for (let c = 0; c < 4; c++) {
    const o = out[c];
    let any = false;
    for (let j = bb.j0; j <= bb.j1 && !any; j++) for (let i = bb.i0; i <= bb.i1; i++) if (o[j * n + i] !== 0) { any = true; break; }
    if (any) active.push(c);
  }
  for (const c of active) tmp[c].set(out[c]);
  for (let j = j0; j <= j1; j++) {
    const v = j / B, b = v | 0, fv = v - b;
    for (let i = i0; i <= i1; i++) {
      const u = i / B, a = u | 0, fu = u - a;
      const q = b * m + a;
      const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
      const sx = i + dxs[q] * w00 + dxs[q + 1] * w10 + dxs[q + m] * w01 + dxs[q + m + 1] * w11;
      const sy = j + dys[q] * w00 + dys[q + 1] * w10 + dys[q + m] * w01 + dys[q + m + 1] * w11;
      const xi = Math.max(0, Math.min(n - 2, Math.floor(sx))), yi = Math.max(0, Math.min(n - 2, Math.floor(sy)));
      const fx = sx - xi, fy = sy - yi;
      const k = yi * n + xi, d = j * n + i;
      const a00 = (1 - fx) * (1 - fy), a10 = fx * (1 - fy), a01 = (1 - fx) * fy, a11 = fx * fy;
      for (let c = 0; c < active.length; c++) {
        const t = tmp[active[c]];
        out[active[c]][d] = t[k] * a00 + t[k + 1] * a10 + t[k + n] * a01 + t[k + n + 1] * a11;
      }
    }
  }
  bb.i0 = Math.min(bb.i0, i0); bb.i1 = Math.max(bb.i1, i1);
  bb.j0 = Math.min(bb.j0, j0); bb.j1 = Math.max(bb.j1, j1);
}

/** (x, y, z) noktasında en üstte görünen yapının adı (hasta koordinatı, mm). */
export function structureAt(model: PhantomModel, x: number, y: number, z: number): string | null {
  if (model.organic) {
    const [sx, sy] = organicShift(x, y, z);
    x += sx;
    y += sy;
  }
  const g: Grid = { n: 1, dx: 0.02, x0: x, y0: y };
  const buf = [0, 1, 2, 3].map(() => new Float32Array(1));
  let name: string | null = null;
  const paints: Paint[] = [];
  for (const s of model.structures) {
    if (z < s.zMin || z > s.zMax) continue;
    paints.length = 0;
    s.emit(z, paints);
    for (const p of paints) {
      const keep = buf[3][0];
      buf[3][0] = -7;
      rasterizePaints([p], g, buf, z, null, { i0: 1, i1: -1, j0: 1, j1: -1 });
      if (buf[3][0] === -7) buf[3][0] = keep;
      else name = p.pickName?.(x, y) ?? p.p.label ?? s.name;
    }
  }
  return name;
}

let covBuf = new Float32Array(1 << 16);

function ensureCov(n: number): Float32Array {
  if (covBuf.length < n) covBuf = new Float32Array(n);
  return covBuf;
}

/** Süper-elips kaplama haritası (bw×bh, satır öncelikli) */
function covEll(sh: EllShape, cov: Float32Array, i0: number, i1: number, j0: number, j1: number, g: Grid): void {
  const dx = g.dx, inv = 1 / dx, x0 = g.x0, y0 = g.y0;
  const bw = i1 - i0 + 1;
  const cx = sh.cx, cy = sh.cy, c = sh.c, s = sh.s, irx = 1 / sh.rx, iry = 1 / sh.ry, nn = sh.n;
  const rmin = Math.min(sh.rx, sh.ry);
  const h = (0.5 * dx) / rmin;
  let qIn = Math.max(0, 1 - h);
  qIn *= qIn;
  const qOut = (1 + h) * (1 + h);
  const isE = nn === 2;
  const inn = 1 / nn;
  let k = 0;
  for (let j = j0; j <= j1; j++) {
    const py = y0 + j * dx - cy;
    for (let i = i0; i <= i1; i++, k++) {
      const px = x0 + i * dx - cx;
      const u = (px * c + py * s) * irx;
      const v = (-px * s + py * c) * iry;
      let rho: number;
      const q = u * u + v * v;
      if (isE) {
        if (q >= qOut) { cov[k] = 0; continue; }
        if (q <= qIn) { cov[k] = 1; continue; }
        rho = Math.sqrt(q);
      } else {
        // n>2 süper-elips: iç elipsin içi kesin dolu, dış kutunun dışı kesin boş
        if (q <= qIn) { cov[k] = 1; continue; }
        const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
        if (au * au >= qOut || av * av >= qOut) { cov[k] = 0; continue; }
        rho = Math.exp(inn * Math.log(Math.exp(nn * Math.log(au + 1e-12)) + Math.exp(nn * Math.log(av + 1e-12))));
        if (rho <= 1e-9) { cov[k] = 1; continue; }
      }
      const d = Math.sqrt(px * px + py * py) * (1 - 1 / rho);
      const a = 0.5 - d * inv;
      cov[k] = a <= 0 ? 0 : a >= 1 ? 1 : a;
    }
  }
  void bw;
}

function covSeg(sh: SegShape, cov: Float32Array, i0: number, i1: number, j0: number, j1: number, g: Grid): void {
  const dx = g.dx, inv = 1 / dx, x0 = g.x0, y0 = g.y0;
  const sdx = sh.x1 - sh.x0, sdy = sh.y1 - sh.y0;
  const L2 = sdx * sdx + sdy * sdy;
  const iL2 = L2 > 0 ? 1 / L2 : 0;
  const r = sh.r;
  let k = 0;
  for (let j = j0; j <= j1; j++) {
    const py = y0 + j * dx - sh.y0;
    for (let i = i0; i <= i1; i++, k++) {
      const px = x0 + i * dx - sh.x0;
      let t = (px * sdx + py * sdy) * iL2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - t * sdx, ey = py - t * sdy;
      const a = 0.5 - (Math.sqrt(ex * ex + ey * ey) - r) * inv;
      cov[k] = a <= 0 ? 0 : a >= 1 ? 1 : a;
    }
  }
}

function covBlob(sh: BlobShape, cov: Float32Array, i0: number, i1: number, j0: number, j1: number, g: Grid): void {
  const dx = g.dx, inv = 1 / dx, x0 = g.x0, y0 = g.y0;
  const N = sh.radii.length;
  const kk = N / (2 * Math.PI);
  let k = 0;
  for (let j = j0; j <= j1; j++) {
    const py = y0 + j * dx - sh.cy;
    for (let i = i0; i <= i1; i++, k++) {
      const px = x0 + i * dx - sh.cx;
      const lx = px * sh.c + py * sh.s, ly = -px * sh.s + py * sh.c;
      const rr = Math.sqrt(lx * lx + ly * ly);
      if (rr > sh.rmax + dx) { cov[k] = 0; continue; }
      let ph = Math.atan2(ly, lx);
      if (ph < 0) ph += 2 * Math.PI;
      const u = ph * kk;
      const k0 = Math.floor(u) % N;
      const f = u - Math.floor(u);
      const rb = sh.radii[k0] * (1 - f) + sh.radii[(k0 + 1) % N] * f;
      const a = 0.5 - (rr - rb) * inv;
      cov[k] = a <= 0 ? 0 : a >= 1 ? 1 : a;
    }
  }
}

let rowBuf = new Float32Array(512);

/** Örneklenmiş uzaklık alanı: satır satır çift doğrusal ara değer */
function covField(sh: FieldShape, cov: Float32Array, i0: number, i1: number, j0: number, j1: number, g: Grid): void {
  const dx = g.dx, inv = 1 / dx, ih = 1 / sh.h, half = 0.5 - sh.off * inv;
  const { nx, ny, d, a0, a1 } = sh;
  if (rowBuf.length < nx) rowBuf = new Float32Array(nx);
  const row = rowBuf;
  const bw = i1 - i0 + 1;
  const du = dx * ih, u0 = (g.x0 + i0 * dx - sh.x0) * ih;
  for (let j = j0; j <= j1; j++) {
    const k0 = (j - j0) * bw;
    const v = (g.y0 + j * dx - sh.y0) * ih;
    const b = Math.floor(v);
    if (b < 0 || b >= ny - 1) {
      cov.fill(0, k0, k0 + bw);
      continue;
    }
    const fv = v - b, o = b * nx, p = o + nx;
    for (let a = a0; a <= a1; a++) row[a] = d[o + a] + (d[p + a] - d[o + a]) * fv;
    let u = u0;
    for (let i = 0; i < bw; i++, u += du) {
      if (u < a0 || u >= a1) {
        cov[k0 + i] = 0;
        continue;
      }
      const a = u | 0, l = row[a];
      const q = half - (l + (row[a + 1] - l) * (u - a)) * inv;
      cov[k0 + i] = q <= 0 ? 0 : q >= 1 ? 1 : q;
    }
  }
}

/** Bölmeler arasındaki ince düzlemler: işaretli fark ara değerlenir, sıfır geçişi sınırdır */
function covPlanes(sh: FieldShape, cov: Float32Array, i0: number, i1: number, j0: number, j1: number, g: Grid): void {
  const dx = g.dx, inv = 1 / dx, ih = 1 / sh.h, { nx, ny, a0, a1 } = sh, who = sh.who!, s = sh.s!, w = sh.g!;
  const bw = i1 - i0 + 1, du = dx * ih, u0 = (g.x0 + i0 * dx - sh.x0) * ih;
  for (let j = j0; j <= j1; j++) {
    const v = (g.y0 + j * dx - sh.y0) * ih, b = Math.floor(v);
    if (b < 0 || b >= ny - 1) continue;
    const fv = v - b, o = b * nx, k0 = (j - j0) * bw;
    let u = u0;
    for (let i = 0; i < bw; i++, u += du) {
      if (cov[k0 + i] <= 0 || u < a0 || u >= a1) continue;
      const a = u | 0, n0 = o + a, n1 = n0 + 1, n2 = n0 + nx, n3 = n2 + 1, r = who[n0];
      const same = who[n1] === r && who[n2] === r && who[n3] === r;
      const s0 = s[n0], gap = w[n0];
      if (same && s0 > gap + 1 && s[n1] > gap + 1 && s[n2] > gap + 1 && s[n3] > gap + 1) continue;
      const s1 = who[n1] === r ? s[n1] : -s[n1], s2 = who[n2] === r ? s[n2] : -s[n2], s3 = who[n3] === r ? s[n3] : -s[n3];
      const fu = u - a, p = s0 + (s1 - s0) * fu, q = s2 + (s3 - s2) * fu, d = Math.abs(p + (q - p) * fv);
      const c = 0.5 - ((gap - d) / 2) * inv;
      if (c < cov[k0 + i]) cov[k0 + i] = c <= 0 ? 0 : c;
    }
  }
}

const covOut = { cov: covBuf, i0: 0, i1: 0, j0: 0, j1: 0 };

let accBuf = new Float32Array(1 << 16);
let holeBuf = new Float32Array(1 << 16);
/** Birleşim: piksel başına en büyük kaplama */
function groupCoverage(list: NonNullable<Paint['group']>, g: Grid, hole?: Paint['hole']): typeof covOut | null {
  if (hole?.length) {
    const h = groupCoverage(hole, g);
    if (h) {
      const { i0, i1, j0, j1 } = h, w = i1 - i0 + 1, n = w * (j1 - j0 + 1);
      if (holeBuf.length < n) holeBuf = new Float32Array(n);
      holeBuf.set(h.cov.subarray(0, n));
      const c = groupCoverage(list, g);
      if (!c) return null;
      const cw = c.i1 - c.i0 + 1;
      for (let j = Math.max(j0, c.j0); j <= Math.min(j1, c.j1); j++)
        for (let i = Math.max(i0, c.i0); i <= Math.min(i1, c.i1); i++) {
          const k = (j - c.j0) * cw + i - c.i0;
          c.cov[k] = Math.max(0, c.cov[k] - holeBuf[(j - j0) * w + i - i0]);
        }
      return c;
    }
  }
  const n = g.n, inv = 1 / g.dx;
  if (accBuf.length < n * n) accBuf = new Float32Array(n * n);
  const acc = accBuf;
  let a0 = n, a1 = -1, b0 = n, b1 = -1;
  for (const q of list) {
    const cv = shapeCoverage(q.shape, g);
    if (!cv) continue;
    const { cov, i0, i1, j0, j1 } = cv, clip = q.clip;
    if (i0 < a0) a0 = i0;
    if (i1 > a1) a1 = i1;
    if (j0 < b0) b0 = j0;
    if (j1 > b1) b1 = j1;
    for (let j = j0, k = 0; j <= j1; j++) {
      const y = g.y0 + j * g.dx;
      for (let i = i0; i <= i1; i++, k++) {
        let a = cov[k];
        if (a <= 0) continue;
        if (clip) {
          const x = g.x0 + i * g.dx;
          for (const h of clip) {
            const ca = 0.5 - (h.nx * x + h.ny * y - h.d) * inv;
            if (ca < 1) a *= ca <= 0 ? 0 : ca;
          }
        }
        if (a > acc[j * n + i]) acc[j * n + i] = a;
      }
    }
  }
  if (a1 < a0) return null;
  const bw = a1 - a0 + 1, cov = ensureCov(bw * (b1 - b0 + 1));
  for (let j = b0; j <= b1; j++) {
    cov.set(acc.subarray(j * n + a0, j * n + a1 + 1), (j - b0) * bw);
    acc.fill(0, j * n + a0, j * n + a1 + 1);
  }
  covOut.cov = cov;
  covOut.i0 = a0; covOut.i1 = a1; covOut.j0 = b0; covOut.j1 = b1;
  return covOut;
}

/** Boyanın sınır kutusu ve kaplama haritası (paylaşılan tampon; bir sonraki çağrıya kadar geçerli). */
export function paintCoverage(P: Paint, g: Grid): typeof covOut | null {
  return P.group ? groupCoverage(P.group, g, P.hole) : shapeCoverage(P.shape, g);
}

function shapeCoverage(sh: Shape2D, g: Grid): typeof covOut | null {
  const n = g.n, x0 = g.x0, y0 = g.y0, inv = 1 / g.dx;
  let xmin: number, xmax: number, ymin: number, ymax: number;
  if (sh.k === 0) {
    let ex: number, ey: number;
    if (sh.n === 2) {
      ex = Math.sqrt(sh.rx * sh.rx * sh.c * sh.c + sh.ry * sh.ry * sh.s * sh.s);
      ey = Math.sqrt(sh.rx * sh.rx * sh.s * sh.s + sh.ry * sh.ry * sh.c * sh.c);
    } else {
      ex = sh.rx * Math.abs(sh.c) + sh.ry * Math.abs(sh.s);
      ey = sh.rx * Math.abs(sh.s) + sh.ry * Math.abs(sh.c);
    }
    xmin = sh.cx - ex; xmax = sh.cx + ex; ymin = sh.cy - ey; ymax = sh.cy + ey;
  } else if (sh.k === 1) {
    xmin = Math.min(sh.x0, sh.x1) - sh.r; xmax = Math.max(sh.x0, sh.x1) + sh.r;
    ymin = Math.min(sh.y0, sh.y1) - sh.r; ymax = Math.max(sh.y0, sh.y1) + sh.r;
  } else if (sh.k === 3) {
    xmin = sh.x0 + sh.a0 * sh.h; xmax = sh.x0 + sh.a1 * sh.h;
    ymin = sh.y0 + sh.b0 * sh.h; ymax = sh.y0 + sh.b1 * sh.h;
  } else {
    xmin = sh.cx - sh.rmax; xmax = sh.cx + sh.rmax; ymin = sh.cy - sh.rmax; ymax = sh.cy + sh.rmax;
  }
  if (sh.k === 0 && sh.bx0 !== undefined) {
    xmin = Math.max(xmin, sh.bx0); xmax = Math.min(xmax, sh.bx1!);
    ymin = Math.max(ymin, sh.by0!); ymax = Math.min(ymax, sh.by1!);
  }
  const i0 = Math.max(0, Math.floor((xmin - x0) * inv) - 1);
  const i1 = Math.min(n - 1, Math.ceil((xmax - x0) * inv) + 1);
  const j0 = Math.max(0, Math.floor((ymin - y0) * inv) - 1);
  const j1 = Math.min(n - 1, Math.ceil((ymax - y0) * inv) + 1);
  if (i0 > i1 || j0 > j1) return null;
  const cov = ensureCov((i1 - i0 + 1) * (j1 - j0 + 1));
  if (sh.k === 0) covEll(sh, cov, i0, i1, j0, j1, g);
  else if (sh.k === 1) covSeg(sh, cov, i0, i1, j0, j1, g);
  else if (sh.k === 2) covBlob(sh, cov, i0, i1, j0, j1, g);
  else {
    covField(sh, cov, i0, i1, j0, j1, g);
    if (sh.s) covPlanes(sh, cov, i0, i1, j0, j1, g);
  }
  covOut.cov = cov;
  covOut.i0 = i0; covOut.i1 = i1; covOut.j0 = j0; covOut.j1 = j1;
  return covOut;
}

/**
 * Boyaları kanal tamponlarına (W,B,I,M) karıştırarak çizer.
 * Önce şekle özgü sıkı döngüde kaplama haritası hesaplanır, sonra ortak karıştırma.
 */
export function rasterizePaints(paints: Paint[], g: Grid, buf: Float32Array[], z: number, conc: ConcFn | null, bb: BBox, tcache?: TexCache): void {
  const n = g.n, dx = g.dx, x0 = g.x0, y0 = g.y0;
  const inv = 1 / dx;
  const bW = buf[0], bB = buf[1], bI = buf[2], bM = buf[3];
  for (let pi = 0; pi < paints.length; pi++) {
    const P = paints[pi];
    const pp = P.p;
    tmpV[0] = pp.ch[0];
    tmpV[1] = pp.ch[1];
    tmpV[2] = pp.ch[2];
    tmpV[3] = pp.ch[3];
    if (pp.comp && conc) tmpV[2] += (conc(pp.comp) * (pp.compScale ?? 1)) / 1000;
    const vW = tmpV[0], vB = tmpV[1], vI = tmpV[2], vM = tmpV[3];

    const cv = paintCoverage(P, g);
    if (!cv) continue;
    const { cov, i0, i1, j0, j1 } = cv;
    if (i0 < bb.i0) bb.i0 = i0;
    if (i1 > bb.i1) bb.i1 = i1;
    if (j0 < bb.j0) bb.j0 = j0;
    if (j1 > bb.j1) bb.j1 = j1;

    const clip = P.clip;
    const within = P.within;
    const tex = pp.tex;
    const opacity = pp.opacity ?? 1;
    const hasMask = pp.maskMaxW !== undefined || pp.maskMinW !== undefined;
    const maskMax = pp.maskMaxW ?? Infinity;
    const maskMin = pp.maskMinW ?? -Infinity;
    const pick = P.pick;
    const simple = !clip && !within && !tex && !hasMask && opacity === 1 && !pick;
    if (simple) {
      let k = 0;
      for (let j = j0; j <= j1; j++) {
        const row = j * n;
        for (let i = i0; i <= i1; i++, k++) {
          const a = cov[k];
          if (a <= 0) continue;
          const idx = row + i;
          if (a >= 1) {
            bW[idx] = vW; bB[idx] = vB; bI[idx] = vI; bM[idx] = vM;
          } else {
            const ia = 1 - a;
            bW[idx] = bW[idx] * ia + vW * a;
            bB[idx] = bB[idx] * ia + vB * a;
            bI[idx] = bI[idx] * ia + vI * a;
            bM[idx] = bM[idx] * ia + vM * a;
          }
        }
      }
      continue;
    }
    let k = 0;
    for (let j = j0; j <= j1; j++) {
      const y = y0 + j * dx;
      const row = j * n;
      for (let i = i0; i <= i1; i++, k++) {
        let a = cov[k];
        if (a <= 0) continue;
        const x = x0 + i * dx;
        if (clip) {
          for (let c = 0; c < clip.length; c++) {
            const hp = clip[c];
            const ca = 0.5 - (hp.nx * x + hp.ny * y - hp.d) * inv;
            if (ca <= 0) { a = 0; break; }
            if (ca < 1) a *= ca;
          }
          if (a <= 0) continue;
        }
        if (within) {
          const px = x - within.cx, py = y - within.cy;
          const u = Math.abs((px * within.c + py * within.s) / within.rx);
          const v = Math.abs((-px * within.s + py * within.c) / within.ry);
          const rho = within.n === 2 ? Math.sqrt(u * u + v * v) : Math.pow(Math.pow(u, within.n) + Math.pow(v, within.n), 1 / within.n);
          const d = Math.sqrt(px * px + py * py) * (1 - 1 / Math.max(rho, 1e-9));
          const wa = 0.5 - d * inv;
          if (wa <= 0) continue;
          if (wa < 1) a *= wa;
        }
        const idx = row + i;
        const cur = bW[idx];
        if (hasMask && (cur > maskMax || cur < maskMin)) continue;
        a *= opacity;
        let w = vW, b = vB, io = vI, m = vM;
        if (pick) {
          const pc = pick(x, y);
          if (!pc) continue;
          w = pc[0]; b = pc[1]; m = pc[3];
          io = pc[2] + (vI - pp.ch[2]);
        }
        if (tex) {
          let nv: number;
          if (tcache) {
            const arr = tcache.get(tex);
            const q = arr[idx];
            if (q === 255) {
              const sc = 1 / tex.scale, zz = tcache.z;
              const r = tex.kind === 'noise' ? valueNoise3(x * sc, y * sc, zz * sc, tex.seed) : fbm3(x * sc, y * sc, zz * sc, tex.seed);
              const qq = Math.min(254, Math.max(0, Math.round(r * 254)));
              arr[idx] = qq;
              nv = (qq / 254) * 2 - 1;
            } else nv = (q / 254) * 2 - 1;
          } else {
            const sc = 1 / tex.scale;
            nv = (tex.kind === 'noise' ? valueNoise3(x * sc, y * sc, z * sc, tex.seed) : fbm3(x * sc, y * sc, z * sc, tex.seed)) * 2 - 1;
          }
          if (tex.kind === 'noise') {
            const f = 1 + tex.amp * nv;
            w *= f; b *= f; io *= f;
          } else if (tex.kind === 'trab') {
            b *= 1 + tex.amp * nv;
            w *= 1 - 0.25 * tex.amp * nv;
          } else if (tex.kind === 'lung') {
            const f = 1 + (tex.grad ?? 0) * y + tex.amp * nv;
            w *= f; b *= f; io *= f;
          } else if (tex.kind === 'mottle') {
            const t = (nv - (tex.thr ?? 0.3)) / 0.09 + 0.5, f = 1 + 0.08 * nv;
            if (t >= 1) { w = 0.0012; b = 0; io = 0; m = 0; }
            else if (t <= 0) w *= f;
            else { const s = 1 - t; w *= f * s; b *= s; io *= s; m *= s; }
          } else if (tex.kind === 'marble') {
            // kas içi yağ çizgilenmesi
            const t = nv < 0.12 ? 0 : nv > 0.6 ? 1 : (nv - 0.12) / 0.48;
            w *= 1 + 0.008 * nv - tex.amp * t * t;
          } else if (tex.kind === 'septa') {
            // deri altı yağda ince bağ dokusu bölmeleri
            const t = 1 - Math.abs(nv) / 0.07;
            if (t > 0) w *= 1 + tex.amp * t;
          } else if (tex.kind === 'gyri') {
            w *= 1 + tex.amp * nv;
          }
        }
        if (a >= 1) {
          bW[idx] = w; bB[idx] = b; bI[idx] = io; bM[idx] = m;
        } else {
          const ia = 1 - a;
          bW[idx] = cur * ia + w * a;
          bB[idx] = bB[idx] * ia + b * a;
          bI[idx] = bI[idx] * ia + io * a;
          bM[idx] = bM[idx] * ia + m * a;
        }
      }
    }
  }
}

let texCache: TexCache | null = null;
function getTexCache(n: number): TexCache {
  if (!texCache || texCache.n !== n) texCache = new TexCache(n);
  return texCache;
}

export interface SliceRaster {
  buf: Float32Array[]; // 4 kanal, n*n
  bb: BBox;
  hasI: boolean;
  hasM: boolean;
}

/**
 * Kesit hassasiyet profili boyunca (zs, ağırlıklar) alt örneklenmiş fantom kesiti.
 * Doğrusal kısmi hacim: μ ortalaması = ağırlıklı kesit ortalaması.
 */
export function rasterizeSlab(
  model: PhantomModel,
  zs: number[],
  ws: number[],
  g: Grid,
  concAt: ((z: number) => ConcFn) | null,
  work?: { tmp: Float32Array[]; out: Float32Array[] },
  disp = 0,
): SliceRaster {
  const N = g.n * g.n;
  const tmp = work?.tmp ?? [0, 1, 2, 3].map(() => new Float32Array(N));
  const out = work?.out ?? [0, 1, 2, 3].map(() => new Float32Array(N));
  for (let c = 0; c < 4; c++) out[c].fill(0);
  const total: BBox = { i0: g.n, i1: -1, j0: g.n, j1: -1 };
  const paints: Paint[] = [];
  let prev: BBox | null = null;
  const tc = getTexCache(g.n);
  let zc = 0, wsum = 0;
  for (let k = 0; k < zs.length; k++) {
    zc += zs[k] * ws[k];
    wsum += ws[k];
  }
  tc.reset(wsum > 0 ? zc / wsum : zs[0]);
  for (let k = 0; k < zs.length; k++) {
    // önceki kutuyu temizle
    if (prev && prev.i1 >= prev.i0) {
      for (let c = 0; c < 4; c++) {
        const t = tmp[c];
        for (let j = prev.j0; j <= prev.j1; j++) t.fill(0, j * g.n + prev.i0, j * g.n + prev.i1 + 1);
      }
    } else if (k === 0) {
      for (let c = 0; c < 4; c++) tmp[c].fill(0);
    }
    const bb: BBox = { i0: g.n, i1: -1, j0: g.n, j1: -1 };
    model.emitAt(zs[k], paints, disp);
    rasterizePaints(paints, g, tmp, zs[k], concAt ? concAt(zs[k]) : null, bb, zs.length > 1 ? tc : undefined);
    const w = ws[k];
    if (bb.i1 >= bb.i0) {
      for (let c = 0; c < 4; c++) {
        const t = tmp[c], o = out[c];
        for (let j = bb.j0; j <= bb.j1; j++) {
          const r = j * g.n;
          for (let i = bb.i0; i <= bb.i1; i++) o[r + i] += w * t[r + i];
        }
      }
      total.i0 = Math.min(total.i0, bb.i0);
      total.i1 = Math.max(total.i1, bb.i1);
      total.j0 = Math.min(total.j0, bb.j0);
      total.j1 = Math.max(total.j1, bb.j1);
    }
    prev = bb;
  }
  if (model.organic && total.i1 >= total.i0) applyOrganic(out, tmp, g, wsum > 0 ? zc / wsum : zs[0], total);
  let hasI = false, hasM = false;
  if (total.i1 >= total.i0) {
    for (let j = total.j0; j <= total.j1 && !(hasI && hasM); j++) {
      const r = j * g.n;
      for (let i = total.i0; i <= total.i1; i++) {
        if (out[2][r + i] > 1e-7) hasI = true;
        if (out[3][r + i] > 1e-7) hasM = true;
      }
    }
  }
  return { buf: out, bb: total, hasI, hasM };
}
