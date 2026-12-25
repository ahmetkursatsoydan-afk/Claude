/**
 * Görüntüleme kalitesi: kesit HU uzayında 2× bikübik (Catmull–Rom) büyütülür, pencere sonra
 * uygulanır. Böylece kenarlar basamaksız görünür, gri tonlar bozulmaz.
 */
const cache = new WeakMap<Int16Array, Int16Array>();
const W = [-0.0703125, 0.8671875, 0.2265625, -0.0234375];

export function upscale2(src: Int16Array, m: number): Int16Array {
  const hit = cache.get(src);
  if (hit) return hit;
  const M = 2 * m;
  const tmp = new Float32Array(M * m);
  const c = (i: number) => (i < 0 ? 0 : i >= m ? m - 1 : i);
  for (let y = 0; y < m; y++) {
    const r = y * m, o = y * M;
    for (let x = 0; x < m; x++) {
      const a = src[r + c(x - 2)], b = src[r + c(x - 1)], d = src[r + x], e = src[r + c(x + 1)], f = src[r + c(x + 2)];
      tmp[o + 2 * x] = a * W[3] + b * W[2] + d * W[1] + e * W[0];
      tmp[o + 2 * x + 1] = b * W[0] + d * W[1] + e * W[2] + f * W[3];
    }
  }
  const out = new Int16Array(M * M);
  for (let y = 0; y < m; y++) {
    const ra = c(y - 2) * M, rb = c(y - 1) * M, rd = y * M, re = c(y + 1) * M, rf = c(y + 2) * M;
    const o0 = 2 * y * M, o1 = o0 + M;
    for (let x = 0; x < M; x++) {
      const a = tmp[ra + x], b = tmp[rb + x], d = tmp[rd + x], e = tmp[re + x], f = tmp[rf + x];
      out[o0 + x] = a * W[3] + b * W[2] + d * W[1] + e * W[0];
      out[o1 + x] = b * W[0] + d * W[1] + e * W[2] + f * W[3];
    }
  }
  cache.set(src, out);
  return out;
}

/** Büyütülmüş kesiti pencere ayarıyla tuvale basar. */
export function paintSlice(src: Int16Array, m: number, ww: number, wl: number, c: HTMLCanvasElement): HTMLCanvasElement {
  const up = upscale2(src, m), M = 2 * m;
  if (c.width !== M) {
    c.width = M;
    c.height = M;
  }
  const g = c.getContext('2d')!;
  const id = g.createImageData(M, M);
  const px = new Uint32Array(id.data.buffer);
  const lo = wl - ww / 2, k = 255 / ww;
  for (let i = 0; i < px.length; i++) {
    let v = (up[i] - lo) * k;
    v = v < 0 ? 0 : v > 255 ? 255 : v | 0;
    px[i] = 0xff000000 | (v << 16) | (v << 8) | v;
  }
  g.putImageData(id, 0, 0);
  return c;
}
