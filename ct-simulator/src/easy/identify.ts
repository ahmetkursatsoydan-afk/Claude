/**
 * "Bu ne?" – görüntüde dokunulan noktadaki yapıyı bulur, sade adını verir ve çevresini çizer.
 * Etiket haritası worker'da hesaplanır ve kesit başına önbelleğe alınır.
 */
import type { SeriesData } from '../app/data';
import type { LabelMap } from '../phantom/label';
import { getPool } from '../sim/pool';
import { friendly, huWords } from './content';

const GRID = 320;
const cache = new Map<string, Promise<LabelMap>>();

/** Kesitin etiket haritası (hastayla aynı koordinatlarda, görüntü alanının tamamı). */
export function labelsFor(sd: SeriesData, k: number): Promise<LabelMap> {
  const key = [JSON.stringify(sd.cfg), sd.zs[k], sd.params.dfov, sd.cx, sd.base.isoYp].join('|');
  let p = cache.get(key);
  if (!p) {
    const dx = sd.params.dfov / GRID;
    p = getPool().run<LabelMap>(
      {
        type: 'label',
        cfg: sd.cfg,
        req: { z: sd.zs[k], n: GRID, dx, x0: sd.base.isoXp + sd.cx - ((GRID - 1) / 2) * dx, y0: sd.base.isoYp + sd.cy - ((GRID - 1) / 2) * dx },
      },
      -60,
    );
    p.catch(() => cache.delete(key));
    cache.set(key, p);
    if (cache.size > 48) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

export interface Hit {
  /** fantomdaki ham yapı adı */
  raw: string | null;
  name: string;
  info: string;
  hu: number;
  words: string;
  /** dokunulan nokta, görüntü genişliğine göre 0–1 */
  u: number;
  v: number;
  /** yapının çevresi (0–1 koordinatlarında doğru parçaları) */
  outline: Float32Array;
}

const rawAt = (L: LabelMap, i: number, j: number): string | null => {
  if (i < 0 || j < 0 || i >= L.n || j >= L.n) return null;
  const id = L.ids[j * L.n + i];
  return id ? L.names[id - 1] : null;
};

/** (u, v) çevresinde ortalama HU (5×5 piksel) */
function huAt(sd: SeriesData, k: number, u: number, v: number): number {
  const s = sd.slices[k];
  if (!s) return -1000;
  const m = sd.m;
  const ci = Math.round(u * m - 0.5), cj = Math.round(v * m - 0.5);
  let a = 0, n = 0;
  for (let j = cj - 2; j <= cj + 2; j++)
    for (let i = ci - 2; i <= ci + 2; i++) {
      if (i < 0 || j < 0 || i >= m || j >= m) continue;
      a += s[j * m + i];
      n++;
    }
  return n ? a / n : -1000;
}

/** Aynı sade ada sahip bitişik bölgenin çevre çizgisi. */
function outlineOf(L: LabelMap, si: number, sj: number): Float32Array {
  const n = L.n;
  const nameOf = L.names.map((nm) => friendly(nm, 0).name);
  const seed = L.ids[sj * n + si];
  if (!seed) return new Float32Array(0);
  const want = nameOf[seed - 1];
  const same = new Uint8Array(L.names.length + 1);
  nameOf.forEach((nm, i) => (same[i + 1] = nm === want ? 1 : 0));
  const mask = new Float32Array(n * n);
  const stack = [sj * n + si];
  mask[stack[0]] = 1;
  while (stack.length) {
    const q = stack.pop()!;
    const i = q % n, j = (q / n) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 1 || b < 1 || a >= n - 1 || b >= n - 1) continue;
      const w = b * n + a;
      if (!mask[w] && same[L.ids[w]]) {
        mask[w] = 1;
        stack.push(w);
      }
    }
  }
  // kenarı yumuşat (3×3 ortalama) ve yürüyen kareler ile eşdeğer çizgi çıkar
  const f = new Float32Array(n * n);
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const q = j * n + i;
      f[q] = (4 * mask[q] + 2 * (mask[q - 1] + mask[q + 1] + mask[q - n] + mask[q + n]) + mask[q - n - 1] + mask[q - n + 1] + mask[q + n - 1] + mask[q + n + 1]) / 16;
    }
  const out: number[] = [];
  const T = 0.42;
  const P = (i: number, j: number, a: number, b: number, horiz: boolean): [number, number] => {
    const t = (T - a) / (b - a);
    return horiz ? [i + t, j] : [i, j + t];
  };
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = f[j * n + i], b = f[j * n + i + 1], c = f[(j + 1) * n + i + 1], d = f[(j + 1) * n + i];
      const code = (a > T ? 1 : 0) | (b > T ? 2 : 0) | (c > T ? 4 : 0) | (d > T ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const top = () => P(i, j, a, b, true), right = () => P(i + 1, j, b, c, false), bottom = () => P(i, j + 1, d, c, true), left = () => P(i, j, a, d, false);
      const add = (p: [number, number], q: [number, number]) => out.push((p[0] + 0.5) / n, (p[1] + 0.5) / n, (q[0] + 0.5) / n, (q[1] + 0.5) / n);
      switch (code) {
        case 1: case 14: add(left(), top()); break;
        case 2: case 13: add(top(), right()); break;
        case 3: case 12: add(left(), right()); break;
        case 4: case 11: add(right(), bottom()); break;
        case 6: case 9: add(top(), bottom()); break;
        case 7: case 8: add(left(), bottom()); break;
        case 5: add(left(), top()); add(right(), bottom()); break;
        case 10: add(top(), right()); add(left(), bottom()); break;
      }
    }
  return new Float32Array(out);
}

function makeHit(sd: SeriesData, k: number, L: LabelMap, i: number, j: number, u: number, v: number): Hit {
  const raw = rawAt(L, i, j);
  const hu = huAt(sd, k, u, v);
  const f = friendly(raw, hu);
  return { raw, name: f.name, info: f.info, hu, words: huWords(hu), u, v, outline: raw ? outlineOf(L, i, j) : new Float32Array(0) };
}

/**
 * Noktadaki yapı. `prefer` verilirse (aranan yapı) `tol` mm yarıçap içinde ona öncelik tanınır;
 * parmakla dokunurken küçük yapıları ıskalamamak için.
 */
export async function identify(sd: SeriesData, k: number, u: number, v: number, prefer?: RegExp, tol = 5): Promise<Hit> {
  const L = await labelsFor(sd, k);
  const ci = Math.min(L.n - 1, Math.max(0, Math.floor(u * L.n))), cj = Math.min(L.n - 1, Math.max(0, Math.floor(v * L.n)));
  let bi = ci, bj = cj;
  if (prefer && !prefer.test(rawAt(L, ci, cj) ?? '')) {
    const R = Math.ceil(tol / L.dx);
    let bd = Infinity;
    for (let j = cj - R; j <= cj + R; j++)
      for (let i = ci - R; i <= ci + R; i++) {
        const d = (i - ci) ** 2 + (j - cj) ** 2;
        if (d > R * R || d >= bd) continue;
        const r = rawAt(L, i, j);
        if (r && prefer.test(r)) {
          bd = d;
          bi = i;
          bj = j;
        }
      }
  }
  const moved = bi !== ci || bj !== cj;
  return makeHit(sd, k, L, bi, bj, moved ? (bi + 0.5) / L.n : u, moved ? (bj + 0.5) / L.n : v);
}

/** Kesitte aranan yapının en iç noktasını bulur ("Göster" düğmesi). */
export async function locate(sd: SeriesData, k: number, match: RegExp): Promise<Hit | null> {
  const L = await labelsFor(sd, k);
  const n = L.n;
  const ok = new Uint8Array(L.names.length + 1);
  L.names.forEach((nm, i) => (ok[i + 1] = match.test(nm) ? 1 : 0));
  // basit uzaklık dönüşümü: kenardan en uzak piksel
  const D = new Float32Array(n * n);
  let best = 0, bq = -1;
  for (let q = n + 1; q < n * n; q++) if (ok[L.ids[q]]) D[q] = 1 + Math.min(D[q - 1], D[q - n], D[q - n - 1] + 0.4);
  for (let q = n * n - n - 2; q >= 0; q--)
    if (D[q]) {
      D[q] = Math.min(D[q], 1 + Math.min(D[q + 1], D[q + n], D[q + n + 1] + 0.4));
      if (D[q] > best) {
        best = D[q];
        bq = q;
      }
    }
  if (bq < 0) return null;
  const i = bq % n, j = (bq / n) | 0;
  return makeHit(sd, k, L, i, j, (i + 0.5) / n, (j + 0.5) / n);
}
