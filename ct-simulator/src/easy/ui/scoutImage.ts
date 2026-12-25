/** Ön görüntüyü (topogram) kenarları belirginleştirilmiş gri tonlu tuvale çevirir. */
import type { TopogramData } from '../../app/data';

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let a = 0, n = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) { a += src[y * w + x + r]; n++; }
      if (x - r - 1 >= 0) { a -= src[y * w + x - r - 1]; n--; }
      if (x >= 0) tmp[y * w + x] = a / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let a = 0, n = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) { a += tmp[(y + r) * w + x]; n++; }
      if (y - r - 1 >= 0) { a -= tmp[(y - r - 1) * w + x]; n--; }
      if (y >= 0) out[y * w + x] = a / n;
    }
  }
  return out;
}

/** limitZ verilirse yalnızca masanın geçtiği satırlar gösterilir (canlı oluşum). */
export function scoutCanvas(td: TopogramData, limitZ: number | null, c: HTMLCanvasElement = document.createElement('canvas')): HTMLCanvasElement {
  const { cols: w, rows: h } = td;
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const id = g.createImageData(w, h);
  const px = new Uint32Array(id.data.buffer);
  // yerel karşıtlık: gerçek konsollardaki gibi kemik ve hava sınırları belirginleşir
  const lo = limitZ === null ? boxBlur(td.data, w, h, 11) : null;
  let hi = 0;
  for (let i = 0; i < td.data.length; i += 7) hi = Math.max(hi, td.data[i]);
  hi = Math.max(2, hi * 0.95);
  for (let r = 0; r < h; r++) {
    const show = td.rowsReady[r] && (limitZ === null || td.z0 + (r + 0.5) * td.dz < limitZ);
    for (let i = 0; i < w; i++) {
      const k = r * w + i;
      let v = 0;
      if (show) {
        const p = td.data[k];
        const q = lo ? lo[k] * 0.82 + (p - lo[k]) * 1.75 : p;
        v = Math.round(255 * Math.pow(Math.min(1, Math.max(0, q / hi)), 0.78));
      }
      px[k] = 0xff000000 | (v << 16) | (v << 8) | v;
    }
  }
  g.putImageData(id, 0, 0);
  return c;
}
