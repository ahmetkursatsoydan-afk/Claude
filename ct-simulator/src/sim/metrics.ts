/**
 * Gerçek görüntünün (fantom haritasının) bilindiği yerde kullanılan ölçüler.
 * Masa ve hava dışarıda bırakılır: karbon masanın ince kabuğu her yöntemde aynı biçimde
 * eksik çözülür ve hata ölçüsünü anatomiden bağımsız olarak şişirir.
 */

/** Vücut: gerçekte −500 HU üstündeki en büyük bağlı parça (masa, baş desteği, ayrı duran kollar dışarıda kalır). */
export function bodyMask(truth: Float32Array, m: number): Uint8Array {
  const N = m * m;
  const lab = new Int32Array(N);
  const st = new Int32Array(N);
  let id = 0, best = 0, bestN = 0;
  for (let k0 = 0; k0 < N; k0++) {
    if (lab[k0] || truth[k0] <= -500) continue;
    id++;
    let sp = 0, n = 0;
    st[sp++] = k0;
    lab[k0] = id;
    while (sp) {
      const k = st[--sp];
      n++;
      const i = k % m;
      if (i > 0 && !lab[k - 1] && truth[k - 1] > -500) { lab[k - 1] = id; st[sp++] = k - 1; }
      if (i < m - 1 && !lab[k + 1] && truth[k + 1] > -500) { lab[k + 1] = id; st[sp++] = k + 1; }
      if (k >= m && !lab[k - m] && truth[k - m] > -500) { lab[k - m] = id; st[sp++] = k - m; }
      if (k < N - m && !lab[k + m] && truth[k + m] > -500) { lab[k + m] = id; st[sp++] = k + m; }
    }
    if (n > bestN) {
      bestN = n;
      best = id;
    }
  }
  const out = new Uint8Array(N);
  if (best) for (let k = 0; k < N; k++) out[k] = lab[k] === best ? 1 : 0;
  return out;
}

/** Vücuttaki yumuşak doku (−200…+200 HU). Metalin bulanık kenarı doku sayılmaz: 3 piksellik çevresi dışarıda kalır. */
export function softTissueMask(truth: Float32Array, m: number): Uint8Array {
  const b = bodyMask(truth, m), o = new Uint8Array(m * m);
  for (let i = 0; i < m * m; i++) o[i] = b[i] && truth[i] > -200 && truth[i] < 200 ? 1 : 0;
  for (let i = 0; i < m * m; i++) {
    if (truth[i] < 3000) continue;
    const x = i % m, y = (i / m) | 0;
    for (let v = Math.max(0, y - 3); v <= Math.min(m - 1, y + 3); v++) for (let u = Math.max(0, x - 3); u <= Math.min(m - 1, x + 3); u++) o[v * m + u] = 0;
  }
  return o;
}

/** Maske içinde görüntü − gerçek farkının karekök ortalaması (HU). */
export function rmseIn(img: Float32Array, truth: Float32Array, mask: Uint8Array): number {
  let s = 0, c = 0;
  for (let k = 0; k < mask.length; k++)
    if (mask[k]) {
      const d = img[k] - truth[k];
      s += d * d;
      c++;
    }
  return c ? Math.sqrt(s / c) : 0;
}

/**
 * Gürültü σ (HU): gerçeğin neredeyse düz olduğu 7×7 pencerelerde (görüntü − gerçek) farkının
 * standart sapması; pencerelerin medyanı. Anatomik yapı gürültü sanılmaz.
 */
export function noiseSigma(img: Float32Array, truth: Float32Array, mask: Uint8Array, m: number): number {
  const h = 3, sds: number[] = [];
  const flat = (range: number) => {
    sds.length = 0;
    for (let j = h; j < m - h; j += 3)
      for (let i = h; i < m - h; i += 3) {
        let lo = Infinity, hi = -Infinity, s = 0, s2 = 0, ok = true;
        for (let dj = -h; dj <= h && ok; dj++) {
          const r = (j + dj) * m + i;
          for (let di = -h; di <= h; di++) {
            const k = r + di;
            if (!mask[k]) {
              ok = false;
              break;
            }
            const t = truth[k];
            if (t < lo) lo = t;
            if (t > hi) hi = t;
            const d = img[k] - t;
            s += d;
            s2 += d * d;
          }
        }
        if (!ok || hi - lo > range) continue;
        const n = (2 * h + 1) ** 2, mean = s / n;
        sds.push(Math.sqrt(Math.max(0, s2 / n - mean * mean)));
      }
  };
  for (const range of [12, 25, 50, 100]) {
    flat(range);
    if (sds.length >= 12) break;
  }
  if (!sds.length) return 0;
  sds.sort((a, b) => a - b);
  return sds[sds.length >> 1];
}
