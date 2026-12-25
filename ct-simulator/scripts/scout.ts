/** Açılış ekranındaki röntgeni üretir: kolları yanda, sağ kalçası protezli sentetik hasta (ön-arka). */
import { mkdirSync } from 'node:fs';
import { buildPhantom, DEFAULT_PHANTOM_CONFIG } from '../src/phantom';
import { computeTopogramChunk } from '../src/sim/topogram';
import { writeGray } from './png';
const OUT = process.env.OUT ?? 'out/';
mkdirSync(OUT, { recursive: true });
const [from, to] = (process.argv[2] ?? '0,900').split(',').map(Number);
const model = buildPhantom({ ...DEFAULT_PHANTOM_CONFIG, arms: 'down', implant: 'hipRight' });
const c = computeTopogramChunk(model, { view: 'AP', z0: -30, z1: 1095, dz: 1.25, dx: 1.25, width: 550, kVp: 120, mA: 400, isoXp: 0, isoYp: 14, seed: 1, rowFrom: from, rowTo: to } as Parameters<typeof computeTopogramChunk>[1]);
const px = new Uint8Array(c.data.length);
for (let i = 0; i < px.length; i++) px[i] = Math.min(255, Math.round(255 * Math.pow(Math.max(0, c.data[i]) / 7.4, 0.86)));
writeGray(OUT + `scout_${from}.png`, c.cols, px.length / c.cols, px);
console.log(c.cols, px.length / c.cols);
