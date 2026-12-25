/**
 * Seyrek "surface nets": işaretli uzaklık alanından (SDF) düzgün üçgen ağ çıkarır.
 * Yalnızca yüzeye yakın bloklar örneklenir; köşeler Newton adımıyla yüzeye oturtulur.
 */
export type Sdf = (x: number, y: number, z: number) => number;

export interface NetMesh {
  /** hasta koordinatı, mm (xyz sıralı) */
  pos: Float32Array;
  nor: Float32Array;
  idx: Uint32Array;
}

export function surfaceNets(sdf: Sdf, box: [number, number, number, number, number, number], h: number): NetMesh {
  const [bx, by, bz, ex, ey, ez] = box;
  const B = 4;
  const cells = (a: number, b: number) => Math.ceil((b - a) / h / B) * B;
  const cx = cells(bx, ex), cy = cells(by, ey), cz = cells(bz, ez);
  const nx = cx + 1, ny = cy + 1, nz = cz + 1, sy = nx, sz = nx * ny;
  const val = new Float32Array(nx * ny * nz).fill(NaN);
  const active: number[] = [];
  const half = B * h * 0.8661;
  for (let k = 0; k < cz; k += B)
    for (let j = 0; j < cy; j += B)
      for (let i = 0; i < cx; i += B) {
        const d = sdf(bx + (i + B / 2) * h, by + (j + B / 2) * h, bz + (k + B / 2) * h);
        if (Math.abs(d) > half * 1.45) continue;
        active.push(i, j, k);
        for (let c = 0; c <= B; c++)
          for (let b = 0; b <= B; b++) {
            let q = (k + c) * sz + (j + b) * sy + i;
            for (let a = 0; a <= B; a++, q++) if (Number.isNaN(val[q])) val[q] = sdf(bx + (i + a) * h, by + (j + b) * h, bz + (k + c) * h);
          }
      }
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const corner = new Float64Array(8);
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  for (let t = 0; t < active.length; t += 3)
    for (let c = 0; c < B; c++)
      for (let b = 0; b < B; b++)
        for (let a = 0; a < B; a++) {
          const i = active[t] + a, j = active[t + 1] + b, k = active[t + 2] + c;
          const q = k * sz + j * sy + i;
          let neg = 0;
          for (let m = 0; m < 8; m++) {
            const v = val[q + (m & 1) + ((m >> 1) & 1) * sy + (m >> 2) * sz];
            corner[m] = v;
            if (v < 0) neg++;
          }
          if (neg === 0 || neg === 8) continue;
          let x = 0, y = 0, z = 0, n = 0;
          for (let e = 0; e < 24; e += 2) {
            const p = E[e], r = E[e + 1], vp = corner[p], vr = corner[r];
            if (vp < 0 === vr < 0) continue;
            const s = vp / (vp - vr);
            x += (p & 1) + ((r & 1) - (p & 1)) * s;
            y += ((p >> 1) & 1) + (((r >> 1) & 1) - ((p >> 1) & 1)) * s;
            z += (p >> 2) + ((r >> 2) - (p >> 2)) * s;
            n++;
          }
          vid[q] = pos.length / 3;
          pos.push(bx + (i + x / n) * h, by + (j + y / n) * h, bz + (k + z / n) * h);
        }
  // yüzeyler: işaret değiştiren her ızgara kenarı dört hücreyi birleştirir
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let t = 0; t < active.length; t += 3)
    for (let c = 0; c < B; c++)
      for (let b = 0; b < B; b++)
        for (let a = 0; a < B; a++) {
          const i = active[t] + a, j = active[t + 1] + b, k = active[t + 2] + c;
          const q = k * sz + j * sy + i;
          const v0 = val[q] < 0;
          if (j > 0 && k > 0 && v0 !== val[q + 1] < 0) quad(vid[q - sy - sz], vid[q - sz], vid[q], vid[q - sy], !v0);
          if (i > 0 && k > 0 && v0 !== val[q + sy] < 0) quad(vid[q - 1 - sz], vid[q - 1], vid[q], vid[q - sz], !v0);
          if (i > 0 && j > 0 && v0 !== val[q + sz] < 0) quad(vid[q - 1 - sy], vid[q - sy], vid[q], vid[q - 1], !v0);
        }
  const P = new Float32Array(pos), N = new Float32Array(pos.length);
  const e = h * 0.45;
  for (let v = 0; v < P.length; v += 3) {
    let x = P[v], y = P[v + 1], z = P[v + 2];
    let gx = 0, gy = 0, gz = 0;
    for (let it = 0; it < 2; it++) {
      gx = sdf(x + e, y, z) - sdf(x - e, y, z);
      gy = sdf(x, y + e, z) - sdf(x, y - e, z);
      gz = sdf(x, y, z + e) - sdf(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      gx /= l;
      gy /= l;
      gz /= l;
      if (it) break;
      const d = Math.max(-h, Math.min(h, sdf(x, y, z) / Math.max(0.5, l / (2 * e))));
      x -= gx * d;
      y -= gy * d;
      z -= gz * d;
    }
    P[v] = x;
    P[v + 1] = y;
    P[v + 2] = z;
    N[v] = gx;
    N[v + 1] = gy;
    N[v + 2] = gz;
  }
  return { pos: P, nor: N, idx: new Uint32Array(idx) };
}
