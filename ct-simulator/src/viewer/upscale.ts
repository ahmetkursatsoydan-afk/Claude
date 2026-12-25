/**
 * Görüntüleme kalitesi: görüntü kendi biriminde (HU) 2× bikübik (Catmull–Rom) büyütülür, pencere
 * sonra uygulanır. Böylece kenarlar basamaksız görünür, gri tonlar bozulmaz.
 */
type Img = Int16Array | Float32Array;
const cache = new WeakMap<Img, Img>();
const W = [-0.0703125, 0.8671875, 0.2265625, -0.0234375];

export function upscale2<T extends Img>(src: T, w: number, h = w): T {
  const hit = cache.get(src);
  if (hit) return hit as T;
  const M = 2 * w;
  const tmp = new Float32Array(M * h);
  const cx = (i: number) => (i < 0 ? 0 : i >= w ? w - 1 : i);
  const cy = (i: number) => (i < 0 ? 0 : i >= h ? h - 1 : i);
  for (let y = 0; y < h; y++) {
    const r = y * w, o = y * M;
    for (let x = 0; x < w; x++) {
      const a = src[r + cx(x - 2)], b = src[r + cx(x - 1)], d = src[r + x], e = src[r + cx(x + 1)], f = src[r + cx(x + 2)];
      tmp[o + 2 * x] = a * W[3] + b * W[2] + d * W[1] + e * W[0];
      tmp[o + 2 * x + 1] = b * W[0] + d * W[1] + e * W[2] + f * W[3];
    }
  }
  const out = src instanceof Int16Array ? new Int16Array(M * 2 * h) : new Float32Array(M * 2 * h);
  for (let y = 0; y < h; y++) {
    const ra = cy(y - 2) * M, rb = cy(y - 1) * M, rd = y * M, re = cy(y + 1) * M, rf = cy(y + 2) * M;
    const o0 = 2 * y * M, o1 = o0 + M;
    for (let x = 0; x < M; x++) {
      const a = tmp[ra + x], b = tmp[rb + x], d = tmp[rd + x], e = tmp[re + x], f = tmp[rf + x];
      out[o0 + x] = a * W[3] + b * W[2] + d * W[1] + e * W[0];
      out[o1 + x] = b * W[0] + d * W[1] + e * W[2] + f * W[3];
    }
  }
  cache.set(src, out);
  return out as T;
}

const painted = new WeakMap<HTMLCanvasElement, { src: Img; ww: number; wl: number }>();
/** Büyütülmüş görüntüyü pencere ayarıyla tuvale basar; tuvalde zaten aynısı varsa yeniden çizmez. */
export function paintSlice(src: Img, m: number, ww: number, wl: number, c: HTMLCanvasElement): HTMLCanvasElement {
  const was = painted.get(c);
  if (was && was.src === src && was.ww === ww && was.wl === wl) return c;
  painted.set(c, { src, ww, wl });
  const up = upscale2(src, m), M = 2 * m;
  if (c.width !== M) {
    c.width = M;
    c.height = M;
  }
  const g = c.getContext('2d')!;
  const id = g.createImageData(M, M);
  const px = new Uint32Array(id.data.buffer);
  const lo = wl - ww / 2, k = 255 / Math.max(1e-6, ww);
  for (let i = 0; i < px.length; i++) {
    let v = (up[i] - lo) * k;
    v = v < 0 ? 0 : v > 255 ? 255 : v | 0;
    px[i] = 0xff000000 | (v << 16) | (v << 8) | v;
  }
  g.putImageData(id, 0, 0);
  return c;
}
