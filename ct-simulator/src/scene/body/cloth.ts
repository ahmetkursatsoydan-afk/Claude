/**
 * Kumaş: örneklenmiş uzaklık alanı üzerinde konum tabanlı (PBD) çözüm. Battaniye serbest
 * düşerek vücuda dökülür; önlük ise bedene göre az bol dikilmiş gibi gevşetilip kırıştırılır.
 */
import type { NetMesh, Sdf } from './nets';
import { valueNoise3 } from '../../sim/noise3';

/** Uzaklık alanının üç doğrusal örneklenmiş ızgarası (yüzeyden uzak bölgeler kaba). */
export class SdfGrid {
  private v: Float32Array;
  private nx: number;
  private ny: number;
  private nz: number;
  constructor(sdf: Sdf, private box: [number, number, number, number, number, number], private h: number, far = 70) {
    const [x0, y0, z0, x1, y1, z1] = box;
    const B = 4, up = (a: number, b: number) => Math.ceil((b - a) / h / B) * B + 1;
    const nx = (this.nx = up(x0, x1)), ny = (this.ny = up(y0, y1)), nz = (this.nz = up(z0, z1));
    const v = (this.v = new Float32Array(nx * ny * nz).fill(NaN));
    for (let k = 0; k < nz - 1; k += B)
      for (let j = 0; j < ny - 1; j += B)
        for (let i = 0; i < nx - 1; i += B) {
          const c = sdf(x0 + (i + 2) * h, y0 + (j + 2) * h, z0 + (k + 2) * h);
          const skip = Math.abs(c) > far + B * h * 0.9;
          for (let r = 0; r <= B; r++)
            for (let q = 0; q <= B; q++)
              for (let p = 0; p <= B; p++) {
                const o = ((k + r) * ny + j + q) * nx + i + p;
                if (skip) {
                  if (Number.isNaN(v[o])) v[o] = c;
                } else v[o] = sdf(x0 + (i + p) * h, y0 + (j + q) * h, z0 + (k + r) * h);
              }
        }
  }
  at(x: number, y: number, z: number): number {
    const { nx, ny, nz, h, box, v } = this;
    let u = (x - box[0]) / h, w = (y - box[1]) / h, t = (z - box[2]) / h;
    u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u;
    w = w < 0 ? 0 : w > ny - 1.001 ? ny - 1.001 : w;
    t = t < 0 ? 0 : t > nz - 1.001 ? nz - 1.001 : t;
    const i = u | 0, j = w | 0, k = t | 0;
    u -= i;
    w -= j;
    t -= k;
    const o = (k * ny + j) * nx + i, a = nx, b = nx * ny;
    const c0 = (v[o] * (1 - u) + v[o + 1] * u) * (1 - w) + (v[o + a] * (1 - u) + v[o + a + 1] * u) * w;
    const c1 = (v[o + b] * (1 - u) + v[o + b + 1] * u) * (1 - w) + (v[o + a + b] * (1 - u) + v[o + a + b + 1] * u) * w;
    return c0 * (1 - t) + c1 * t;
  }
}

/** Izgara ağ (I×J) olarak kumaş; dönen konumlar mm. */
export interface Sheet {
  I: number;
  J: number;
  s: number;
  p: Float32Array;
}

/** Kaba ızgarada düşürür, sonra ince ızgarada kıvrımları oturtur. */
export function drape(col: SdfGrid, o: { w: number; z0: number; z1: number; s: number; yTop: number }): Sheet {
  const S = o.s * 2;
  const Ic = Math.round(o.w / S) + 1, Jc = Math.round((o.z1 - o.z0) / S) + 1;
  const c = new Float32Array(Ic * Jc * 3);
  const slack = 0.982, rot = 0.018;
  for (let j = 0; j < Jc; j++)
    for (let i = 0; i < Ic; i++) {
      // ayakların olduğu yerde kumaş boldur (çadır gibi yükselmesi için)
      const b0 = j * S * slack, zf = o.z0 + b0 - 1640, b = b0 - (zf > 0 ? 0.42 * Math.min(zf, 330) : 0);
      const a = (i - (Ic - 1) / 2) * S * slack + 9, k = 3 * (j * Ic + i);
      c[k] = a - b * rot + 6;
      c[k + 1] = o.yTop - 14 + 12 * (valueNoise3(a / 60 + 9, b / 60 + 9, 0.5, 3) - 0.5);
      c[k + 2] = o.z0 + b + a * rot * 0.6;
    }
  settle(col, c, Ic, Jc, S, 85, 6, 9, 13);
  // inceltme: ara düğümler komşuların ortasına
  const I = 2 * Ic - 1, J = 2 * Jc - 1, p = new Float32Array(I * J * 3);
  for (let j = 0; j < J; j++)
    for (let i = 0; i < I; i++) {
      const i0 = i >> 1, i1 = (i + 1) >> 1, j0 = j >> 1, j1 = (j + 1) >> 1, k = 3 * (j * I + i);
      for (let q = 0; q < 3; q++) p[k + q] = (c[3 * (j0 * Ic + i0) + q] + c[3 * (j0 * Ic + i1) + q] + c[3 * (j1 * Ic + i0) + q] + c[3 * (j1 * Ic + i1) + q]) / 4;
      p[k + 1] += 2.4 * (valueNoise3(p[k] / 22 + 40, p[k + 2] / 22 + 40, 0.5, 7) - 0.5);
    }
  settle(col, p, I, J, o.s, 38, 6, 5, 4.5);
  return { I, J, s: o.s, p };
}

function settle(col: SdfGrid, p: Float32Array, I: number, J: number, s: number, steps: number, iters: number, vmax: number, T: number) {
  const q = p.slice();
  // bağlar: komşu, çapraz (kayma) ve üç atlamalı (eğilme)
  const A: number[] = [], L: number[] = [], K: number[] = [];
  const add = (a: number, b: number, l: number, k: number) => {
    A.push(a * 3, b * 3);
    L.push(l);
    K.push(k);
  };
  for (let j = 0; j < J; j++)
    for (let i = 0; i < I; i++) {
      const a = j * I + i;
      if (i + 1 < I) add(a, a + 1, s, 0.5);
      if (j + 1 < J) add(a, a + I, s, 0.5);
      if (i + 1 < I && j + 1 < J) {
        add(a, a + I + 1, s * Math.SQRT2, 0.22);
        add(a + 1, a + I, s * Math.SQRT2, 0.22);
      }
      if (i + 3 < I) add(a, a + 3, 3 * s, 0.09);
      if (j + 3 < J) add(a, a + 3 * I, 3 * s, 0.09);
    }
  const ai = new Int32Array(A), al = new Float32Array(L), ak = new Float32Array(K);
  const e = 5;
  const collide = () => {
    for (let k = 0; k < p.length; k += 3) {
      const x = p[k], y = p[k + 1], z = p[k + 2];
      const d = col.at(x, y, z);
      if (d >= T) continue;
      let gx = col.at(x + e, y, z) - col.at(x - e, y, z), gy = col.at(x, y + e, z) - col.at(x, y - e, z), gz = col.at(x, y, z + e) - col.at(x, y, z - e);
      const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      gx /= l;
      gy /= l;
      gz /= l;
      const m = Math.min(26, T - d);
      p[k] += gx * m;
      p[k + 1] += gy * m;
      p[k + 2] += gz * m;
      // sürtünme
      const fr = 0.5;
      q[k] += (p[k] - q[k]) * fr;
      q[k + 1] += (p[k + 1] - q[k + 1]) * fr;
      q[k + 2] += (p[k + 2] - q[k + 2]) * fr;
    }
  };
  for (let st = 0; st < steps; st++) {
    const damp = st < steps * 0.6 ? 0.975 : 0.9;
    for (let k = 0; k < p.length; k += 3) {
      for (let c = 0; c < 3; c++) {
        const cur = p[k + c];
        let v = (cur - q[k + c]) * damp + (c === 1 ? 0.55 : 0);
        v = v > vmax ? vmax : v < -vmax ? -vmax : v;
        q[k + c] = cur;
        p[k + c] = cur + v;
      }
    }
    for (let it = 0; it < iters; it++) {
      for (let n = 0; n < al.length; n++) {
        const a = ai[2 * n], b = ai[2 * n + 1];
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        // kumaş uzamaya dirençli, sıkışmaya (kırışmaya) daha gevşek
        const f = ((l - al[n]) / l) * ak[n] * (l < al[n] ? 0.6 : 1);
        p[a] += dx * f;
        p[a + 1] += dy * f;
        p[a + 2] += dz * f;
        p[b] -= dx * f;
        p[b + 1] -= dy * f;
        p[b + 2] -= dz * f;
      }
      if (it & 1) collide();
    }
  }
}

export function sheetMesh(sh: Sheet, uvMm: number): { pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint32Array } {
  const { I, J, p } = sh;
  const nor = new Float32Array(p.length), uv = new Float32Array(I * J * 2), idx = new Uint32Array((I - 1) * (J - 1) * 6);
  for (let j = 0; j < J; j++)
    for (let i = 0; i < I; i++) {
      const a = 3 * (j * I + Math.max(0, i - 1)), b = 3 * (j * I + Math.min(I - 1, i + 1)), c = 3 * (Math.max(0, j - 1) * I + i), d = 3 * (Math.min(J - 1, j + 1) * I + i);
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[c], vy = p[d + 1] - p[c + 1], vz = p[d + 2] - p[c + 2];
      // dış yüz yukarı bakar (−y)
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const k = 3 * (j * I + i);
      nor[k] = nx;
      nor[k + 1] = ny;
      nor[k + 2] = nz;
      uv[2 * (j * I + i)] = (i * sh.s) / uvMm;
      uv[2 * (j * I + i) + 1] = (j * sh.s) / uvMm;
    }
  let t = 0;
  for (let j = 0; j + 1 < J; j++)
    for (let i = 0; i + 1 < I; i++) {
      const a = j * I + i;
      idx[t++] = a;
      idx[t++] = a + 1;
      idx[t++] = a + I;
      idx[t++] = a + 1;
      idx[t++] = a + I + 1;
      idx[t++] = a + I;
    }
  return { pos: p, nor, uv, idx };
}

/** Vücuda oturan giysi ağını biraz bol kumaş gibi gevşetir: doğal kırışıklar oluşur. */
export function crumple(m: NetMesh, col: SdfGrid, o: { ease: number; steps: number; gap: number; pin: (x: number, y: number, z: number) => boolean }): void {
  const { pos: p, idx } = m, n = p.length / 3;
  const seen = new Set<number>(), A: number[] = [];
  const nb: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < idx.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = Math.min(idx[t + e], idx[t + ((e + 1) % 3)]), b = Math.max(idx[t + e], idx[t + ((e + 1) % 3)]);
      const key = a * n + b;
      if (seen.has(key)) continue;
      seen.add(key);
      A.push(a, b);
      nb[a].push(b);
      nb[b].push(a);
    }
  const L = new Float32Array(A.length / 2), pinned = new Uint8Array(n), q = p.slice(), sm = new Float32Array(p.length);
  for (let v = 0; v < n; v++) if (o.pin(p[3 * v], p[3 * v + 1], p[3 * v + 2])) pinned[v] = 1;
  for (let e = 0; e < L.length; e++) {
    const a = 3 * A[2 * e], b = 3 * A[2 * e + 1];
    const x = (p[a] + p[b]) / 2, y = (p[a + 1] + p[b + 1]) / 2, z = (p[a + 2] + p[b + 2]) / 2;
    const l = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]), az = (p[a + 2] - p[b + 2]) / (l || 1);
    // bolluk çevre boyunca: kıvrımlar bedenin boyunca uzanır
    const loose = o.ease * (0.25 + 1.5 * valueNoise3(x / 80 + 20, y / 80 + 20, z / 150 + 20, 13)) * (1 - 0.82 * az * az);
    L[e] = l * (1 + loose);
  }
  // simetriyi kırmak için küçük başlangıç pürüzü
  for (let v = 0; v < p.length; v += 3) {
    const g = 3 * (valueNoise3(p[v] / 26 + 50, p[v + 1] / 26 + 50, p[v + 2] / 110 + 50, 29) - 0.35);
    for (let c = 0; c < 3; c++) p[v + c] += m.nor[v + c] * g;
  }
  const e = 4;
  for (let st = 0; st < o.steps; st++) {
    for (let v = 0; v < p.length; v += 3) {
      if (pinned[v / 3]) continue;
      for (let c = 0; c < 3; c++) {
        const cur = p[v + c];
        p[v + c] = cur + (cur - q[v + c]) * 0.7 + (c === 1 ? 0.1 : 0);
        q[v + c] = cur;
      }
    }
    for (let it = 0; it < 6; it++)
      for (let k = 0; k < L.length; k++) {
        const ia = A[2 * k], ib = A[2 * k + 1], a = 3 * ia, b = 3 * ib;
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, f = ((l - L[k]) / l) * 0.42;
        if (!pinned[ia]) {
          p[a] += dx * f;
          p[a + 1] += dy * f;
          p[a + 2] += dz * f;
        }
        if (!pinned[ib]) {
          p[b] -= dx * f;
          p[b + 1] -= dy * f;
          p[b + 2] -= dz * f;
        }
      }
    // eğilme direnci: iki geçişli yumuşatma (küçük buruşuklukları büyük kıvrıma çevirir)
    for (let pass = 0; pass < 4; pass++) {
      for (let v = 0; v < n; v++) {
        let x = 0, y = 0, z = 0;
        for (const w of nb[v]) {
          x += p[3 * w];
          y += p[3 * w + 1];
          z += p[3 * w + 2];
        }
        const c = nb[v].length || 1;
        sm[3 * v] = x / c - p[3 * v];
        sm[3 * v + 1] = y / c - p[3 * v + 1];
        sm[3 * v + 2] = z / c - p[3 * v + 2];
      }
      const f = pass & 1 ? -0.42 : 0.5;
      for (let v = 0; v < n; v++) if (!pinned[v]) for (let c = 0; c < 3; c++) p[3 * v + c] += sm[3 * v + c] * f;
    }
    for (let v = 0; v < p.length; v += 3) {
      if (pinned[v / 3]) continue;
      const x = p[v], y = p[v + 1], z = p[v + 2], d = col.at(x, y, z);
      if (d >= o.gap) continue;
      let gx = col.at(x + e, y, z) - col.at(x - e, y, z), gy = col.at(x, y + e, z) - col.at(x, y - e, z), gz = col.at(x, y, z + e) - col.at(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      const mv = Math.min(10, o.gap - d) / l;
      gx *= mv;
      gy *= mv;
      gz *= mv;
      p[v] += gx;
      p[v + 1] += gy;
      p[v + 2] += gz;
      for (let c = 0; c < 3; c++) q[v + c] += (p[v + c] - q[v + c]) * 0.6;
    }
  }
  // köşe normalleri
  const N = m.nor.fill(0);
  for (let t = 0; t < idx.length; t += 3) {
    const a = 3 * idx[t], b = 3 * idx[t + 1], c = 3 * idx[t + 2];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const w of [a, b, c]) {
      N[w] += x;
      N[w + 1] += y;
      N[w + 2] += z;
    }
  }
  for (let v = 0; v < N.length; v += 3) {
    const l = Math.hypot(N[v], N[v + 1], N[v + 2]) || 1;
    N[v] /= l;
    N[v + 1] /= l;
    N[v + 2] /= l;
  }
}
