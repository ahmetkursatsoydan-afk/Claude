/**
 * Kalbin biçimi: ventriküller, atriyumlar, aurikulalar, çıkış yolları ve perikard.
 * Boşluklar elipsoit ve kapsüllerin birleşim/farkıyla kurulur; sağ ventrikül, sol ventrikülün
 * çevresine sarılan hilaldir. Epikart, bölümlerin yumuşak birleşimidir: bölümlerin arasındaki
 * oluklar (AV ve interventriküler) kendiliğinden yağla dolar, koronerler oradan geçer.
 */
import { valueNoise3 } from '../../sim/noise3';
import { clamp, cone, elli, fieldGrid, smax, smin } from '../sdf';

/** Kalp ızgarası (hasta koordinatı, mm) */
export const KG = fieldGrid(-84, 104, -92, 60, 2);
export const HEART_Z0 = 392, HEART_Z1 = 516;

/** Sol ventrikülün uzun ekseni: taban merkezi, tepe yönü ve kısa eksen çifti (yan, alt) */
const B: V3 = [22, 2, 446];
const A: V3 = [0.6, -0.6, 0.53];
const U: V3 = [0.7071, 0.7071, 0];
const V: V3 = [-0.3748, 0.3748, 0.8485];
type V3 = [number, number, number];
/** Sağ ventrikülün ekseni */
const R1: V3 = norm([0.8, -0.34, 0.5]);
const R3: V3 = norm([-0.42, 0.1, 0.72]);
const R2: V3 = [R3[1] * R1[2] - R3[2] * R1[1], R3[2] * R1[0] - R3[0] * R1[2], R3[0] * R1[1] - R3[1] * R1[0]];
function norm(v: V3): V3 {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** LV koordinatından (eksen boyunca t, yan u, alt v) hasta koordinatına */
export const lvPoint = (t: number, u: number, v: number): V3 => [B[0] + t * A[0] + u * U[0] + v * V[0], B[1] + t * A[1] + u * U[1] + v * V[1], B[2] + t * A[2] + u * U[2] + v * V[2]];

export interface HeartSlice {
  z: number;
  /** epikart (bölümlerin yumuşak birleşimi) */
  epi: Float32Array;
  /** kas: sol ventrikül + ince duvarlar */
  myo: Float32Array;
  lv: Float32Array;
  rv: Float32Array;
  la: Float32Array;
  ra: Float32Array;
}

export function chambers(x: number, y: number, z: number): { lvo: number; lv: number; rv: number; la: number; ra: number; root: number } {
  // sol ventrikül
  const dx = x - B[0], dy = y - B[1], dz = z - B[2];
  const t = dx * A[0] + dy * A[1] + dz * A[2], u = dx * U[0] + dy * U[1], v = dx * V[0] + dy * V[1] + dz * V[2];
  let lvo = elli(t, u, v, 28, 0, 0, 52, 33.5, 33.5);
  lvo = smax(lvo, -t - 3, 8);
  const nz = valueNoise3(x / 7 + 40, y / 7 + 40, z / 7 + 40, 231) - 0.5;
  let lv = elli(t, u, v, 26, 0, 0, 43, 23, 23) + 1.6 * nz;
  // papiller kaslar boşluğa uzanır
  lv = Math.max(lv, -cone(t, u, v, 50, 12, -8, 27, 9, -7, 6.2, 3.4), -cone(t, u, v, 50, 4, 14, 28, 2, 11.5, 6.2, 3.2));
  // sol ventrikül çıkışı ve aort kökü
  const lvot = cone(x, y, z, 27, -9, 453, 6, -13, 437, 11, 12.5);
  const root = smin(cone(x, y, z, 5, -13, 435, -5, -20, 410, 16.5, 15.2), elli(x, y, z, 5, -13, 431, 17.5, 17.5, 11), 4);
  // sol atriyum: gövde, toplardamar ağızları, aurikula
  let la = elli(x, y, z, 3, 13, 430, 34, 16.5, 22);
  la = smin(la, cone(x, y, z, 26, 9, 420, 42, 5, 411, 8, 6.6), 7);
  la = smin(la, cone(x, y, z, 24, 18, 436, 42, 26, 438, 8, 6.4), 7);
  la = smin(la, cone(x, y, z, -20, 10, 422, -40, 4, 414, 8, 6.6), 7);
  la = smin(la, cone(x, y, z, -20, 18, 438, -40, 25, 441, 8, 6.4), 7);
  la = smin(la, cone(x, y, z, 30, 3, 424, 45, -15, 420, 9, 6.4), 5);
  la = smin(la, cone(x, y, z, 45, -15, 420, 41, -29, 423, 6.4, 4), 4);
  la += 1.1 * nz;
  // mitral ağız
  const mitral = cone(x, y, z, 30, -2, 452, 12, 10, 440, 14.5, 15);
  la = Math.min(la, smax(mitral, t - 1, 1));
  lv = Math.min(lv, smax(Math.min(mitral, lvot), -t + 1, 1));
  // sağ atriyum: gövde, aurikula, kava ağızları
  let ra = elli(x, y, z, -31, -7, 453, 23, 25, 33);
  ra = smin(ra, cone(x, y, z, -25, -27, 440, -10, -40, 425, 13, 8), 8);
  ra += 1.2 * nz;
  // sağ ventrikül: hilal + çıkış yolu
  const rx = x - 16, ry = y + 38, rz = z - 466;
  let rv = elli(rx * R1[0] + ry * R1[1] + rz * R1[2], rx * R2[0] + ry * R2[1] + rz * R2[2], rx * R3[0] + ry * R3[1] + rz * R3[2], 0, 0, 0, 49, 23, 30);
  rv = smin(rv, cone(x, y, z, 8, -44, 454, 18, -46, 424, 18, 13.5), 12);
  rv = smax(rv, -(lvo + 0.4), 5);
  // triküspit düzlemi: sağında sağ atriyum başlar
  const tr = (x + 13) * 0.86 - (y + 22) * 0.5 + (z - 460) * 0.08;
  const tri = cone(x, y, z, -28, -13, 458, 4, -31, 462, 15, 16);
  rv = Math.min(smax(rv, -tr, 6), smax(tri, -tr, 1));
  rv = Math.max(rv, -(lvo + 0.4), -(root - 1.5));
  ra = Math.min(smax(ra, tr + 2.5, 4), smax(tri, tr, 1));
  // trabekül ve moderatör bant
  rv = Math.max(rv + 2 * nz, -cone(x, y, z, 38, -43, 480, 32, -63, 476, 2.4, 2.2));
  // atriyumlar aort kökünü ve birbirini sarar
  ra = Math.max(ra, -(root - 1.8));
  la = Math.max(la, -(root - 1.8), -(ra - 2.6));
  return { lvo, lv, rv, la, ra, root };
}

/** Perikart kesesi: bölümlerin yumuşak birleşimi (3B sorgu; akciğer ve mediasten biçimi için de) */
export function epicardium(c: ReturnType<typeof chambers>, z: number): number {
  let e = smin(c.lvo, c.rv - 3.6, 20);
  e = smin(e, c.ra - 2, 20);
  e = smin(e, c.la - 2, 16);
  return smin(e, c.root - 1.5 + 0.25 * Math.max(0, 414 - z), 14);
}

const cache: HeartSlice[] = [];
export function heartSlice(z: number): HeartSlice {
  const hit = cache.find((s) => Math.abs(s.z - z) < 1e-4);
  if (hit) return hit;
  const n = KG.nx * KG.ny;
  const mk = () => new Float32Array(n);
  const s: HeartSlice = { z, epi: mk(), myo: mk(), lv: mk(), rv: mk(), la: mk(), ra: mk() };
  for (let b = 0, i = 0; b < KG.ny; b++) {
    const y = KG.y0 + b * KG.h;
    for (let a = 0; a < KG.nx; a++, i++) {
      const x = KG.x0 + a * KG.h;
      // kalpten uzak köşeler: kaba uzaklık yeter
      const far = elli(x, y, z, 10, -14, 452, 78, 62, 66);
      if (far > 14) {
        s.epi[i] = s.myo[i] = s.lv[i] = s.rv[i] = s.la[i] = s.ra[i] = far;
        continue;
      }
      const c = chambers(x, y, z);
      s.epi[i] = epicardium(c, z);
      s.lv[i] = c.lv;
      s.rv[i] = c.rv;
      s.la[i] = c.la;
      s.ra[i] = c.ra;
      // bölümlerin birleştiği merkezî fibröz gövde de doludur
      s.myo[i] = Math.min(c.lvo, c.rv - 3.4, c.ra - 1.8, c.la - 1.8, elli(x, y, z, 6, -6, 447, 13, 12, 13));
    }
  }
  cache.push(s);
  if (cache.length > 14) cache.shift();
  return s;
}
export const heartFar = (x: number, y: number, z: number) => clamp(elli(x, y, z, 10, -14, 452, 78, 62, 66), -50, 80);
