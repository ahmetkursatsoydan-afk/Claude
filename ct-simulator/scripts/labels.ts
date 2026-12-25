/**
 * Etiket denetimi: her bölgede birkaç kesit için etiket haritasını hesaplar, gerçek kesitle
 * karşılaştırır (ortalama HU) ve sade ad sözlüğünde karşılığı olmayan yapıları bildirir.
 * Kullanım: npx vite-node scripts/labels.ts <bölge> [z1,z2,…]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildPhantom, DEFAULT_PHANTOM_CONFIG } from '../src/phantom';
import { labelSlice } from '../src/phantom/label';
import { computeSlice } from '../src/sim/slice';
import type { SliceRequest } from '../src/sim/protocol';
import { REGIONS_EASY, friendly } from '../src/easy/content';
import { windowed } from './png';

const OUT = process.env.OUT ?? 'out/';
mkdirSync(OUT, { recursive: true });
const R = REGIONS_EASY.find((r) => r.id === process.argv[2])!;
const zs = process.argv[3] ? process.argv[3].split(',').map(Number) : [...new Set([R.startZ, ...R.tasks.map((t) => t.z)])];
const cfg = { ...DEFAULT_PHANTOM_CONFIG, arms: R.arms, implant: R.id === 'kalca' ? ('hipRight' as const) : ('none' as const) };
const model = buildPhantom(cfg);
const head = R.id === 'beyin';
const dfov = R.params.dfov ?? 380;
const N = 256, dx = dfov / N;
const isoYp = head ? 18 : 10;
const seen = new Map<string, { n: number; hu: number; hu2: number; zs: Set<number> }>();
for (const z of zs) {
  const req = { z, thickness: 3, pitch: 1, rowWidth: 0.5, kVp: 120, mAsEff: 300, angularMod: false, kernel: 'soft', recon: 'IR', irLevel: 3, mar: true, dfov, matrix: N, reconCx: 0, reconCy: 0, isoXp: 0, isoYp, quality: 'fast', bowtie: head ? 'head' : 'body', focalLarge: false, timeS: R.params.contrast ? R.params.delay! + 5 : null, seed: 3 } as SliceRequest;
  const sl = computeSlice(model, req);
  const t0 = performance.now();
  const L = labelSlice(model, { z, n: N, dx, x0: -((N - 1) / 2) * dx, y0: isoYp - ((N - 1) / 2) * dx });
  const ms = performance.now() - t0;
  for (let i = 0; i < N * N; i++) {
    const nm = L.ids[i] ? L.names[L.ids[i] - 1] : '(yok)';
    const e = seen.get(nm) ?? { n: 0, hu: 0, hu2: 0, zs: new Set() };
    e.n++;
    e.hu += sl.hu[i];
    e.hu2 += sl.hu[i] ** 2;
    e.zs.add(z);
    seen.set(nm, e);
  }
  // sade ada göre renk
  const fr = new Map<string, number>();
  const rgb = Buffer.alloc(N * 2 * N * 3);
  const g = windowed(sl.hu, N * N, head ? 80 : 400, head ? 36 : 45);
  for (let i = 0; i < N * N; i++) {
    const nm = L.ids[i] ? L.names[L.ids[i] - 1] : null;
    const f = nm ? friendly(nm, sl.hu[i]).name : '';
    if (!fr.has(f)) fr.set(f, fr.size);
    const h = (fr.get(f)! * 0.618034) % 1;
    const c = nm ? [0, 1 / 3, 2 / 3].map((o) => 90 + 140 * Math.max(0, Math.min(1, Math.abs(((h + o) % 1) * 6 - 3) - 1))) : [0, 0, 0];
    const x = i % N, y = (i / N) | 0;
    for (let k = 0; k < 3; k++) {
      rgb[(y * 2 * N + x) * 3 + k] = g[i];
      rgb[(y * 2 * N + N + x) * 3 + k] = c[k] * 0.75 + g[i] * 0.25;
    }
  }
  writeFileSync(`${OUT}lab_${R.id}_${z}.ppm`, Buffer.concat([Buffer.from(`P6 ${2 * N} ${N} 255\n`), rgb]));
  console.log('z', z, 'etiket ms', ms.toFixed(0), 'görevler:', R.tasks.filter((t) => t.z === z).map((t) => `${t.id}=${[...L.ids].filter((k) => k && t.match.test(L.names[k - 1])).length}px`).join(' '));
}
for (const [nm, e] of [...seen].sort((a, b) => b[1].n - a[1].n)) {
  const hu = e.hu / e.n;
  const f = nm === '(yok)' ? { name: '—' } : friendly(nm, hu);
  const sd = Math.sqrt(Math.max(0, e.hu2 / e.n - hu * hu));
  const fallback = f.name.toLocaleLowerCase('tr') === nm.toLocaleLowerCase('tr') ? '  <-- karşılık yok?' : '';
  if (e.n >= 3) console.log(`${nm.padEnd(38)} ${String(e.n).padStart(6)}  HU ${hu.toFixed(0).padStart(6)} ±${sd.toFixed(0).padStart(4)}  → ${f.name}${fallback}`);
}
