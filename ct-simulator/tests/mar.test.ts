import { describe, expect, it } from 'vitest';
import { buildPhantom, DEFAULT_PHANTOM_CONFIG } from '../src/phantom';
import { eduPhantom } from '../src/phantom/testPhantoms';
import { computeFormation } from '../src/sim/formation';
import { computeSlice } from '../src/sim/slice';
import type { SliceRequest } from '../src/sim/protocol';

const req: SliceRequest = {
  z: 0, thickness: 5, pitch: 1, rowWidth: 0.5, kVp: 120, mAsEff: 200, angularMod: false, kernel: 'soft', recon: 'FBP', irLevel: 3, mar: false,
  dfov: 500, matrix: 256, reconCx: 0, reconCy: 0, isoXp: 0, isoYp: 0, quality: 'fast', bowtie: 'body', focalLarge: false, timeS: null, seed: 4,
};
const F = (model: ReturnType<typeof buildPhantom>, r: SliceRequest) => computeFormation(model, { req: r, m: 256, progressive: false, iterative: null });

describe('metal artefakt azaltma', () => {
  it('çelik çubuklar: hata yarıdan fazla azalır, metal yerinde kalır', () => {
    const model = eduPhantom(true);
    const a = F(model, req), b = F(model, { ...req, mar: true });
    expect(b.fbpRmse).toBeLessThan(0.5 * a.fbpRmse);
    let hit = 0, n = 0;
    for (let i = 0; i < b.truthHU.length; i++) if (b.truthHU[i] > 20000) { n++; if (b.fbpHU[i] > 3000) hit++; }
    expect(n).toBeGreaterThan(0);
    expect(hit).toBe(n);
  });

  it('kalça protezi: hem yoğun metalde (baş) hem titanyumda (sap) düzeltmesizden iyi', () => {
    const cfg = { ...DEFAULT_PHANTOM_CONFIG, arms: 'up' as const, implant: 'hipBilateral' as const };
    const model = buildPhantom(cfg);
    for (const z of [862, 890]) {
      const r = { ...req, z, kVp: 140, isoYp: 8 };
      const a = F(model, r), b = F(model, { ...r, mar: true });
      expect(b.fbpRmse).toBeLessThan((z === 862 ? 0.4 : 0.9) * a.fbpRmse);
    }
  });

  it('metal yoksa görüntü değişmez', () => {
    const model = eduPhantom(false);
    const a = computeSlice(model, req), b = computeSlice(model, { ...req, mar: true });
    expect(Array.from(b.hu.slice(0, 5000))).toEqual(Array.from(a.hu.slice(0, 5000)));
  });
});
