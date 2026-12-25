/**
 * Leğen kuşağının kemik yüzeyleri (|x| yarısında, simetrik): iliyak kanat eğri bir levha,
 * asetabulum kapsüllü küre, pubis ve iskiyum kolları, sakrum (kanatlar, kanal, foramenler) ve
 * proksimal femur. Kaslar da bu alanlara göre yerleşir.
 */
import { closedCurve, polyField } from '../loft';
import { clamp, cone, elli, elli2, hyp, line2, pchip, smax, smin, smooth } from '../sdf';
import { MID, TG, half } from './torso';

/** Kalça ekleminin merkezi */
export const HIP: [number, number, number] = [90, 6, 868];
/** Asetabulum ağzının yönü: dışa, öne ve aşağı bakar */
export const MOUTH = [0.8, -0.27, 0.535];

/** İliyak kanat: arkadan (PSIS) öne (ASIS) altı istasyon [x, y, yarı kalınlık] */
const ILIUM = pchip([
  [690, 98, 38, 1, 101, 34, 1.4, 104, 29, 1.6, 107, 24, 1.6, 109, 19, 1.4, 111, 14, 1],
  [697, 92, 47, 3.6, 98, 40, 4.4, 104, 31, 4.6, 109, 21, 4.8, 113, 11, 4.8, 115, 3, 3.6],
  [708, 82, 60, 4.2, 91, 51, 4.6, 101, 39, 4.2, 109, 24, 4.2, 115, 9, 5, 118, -4, 4.4],
  [725, 66, 74, 4.6, 80, 62, 3.8, 95, 46, 3, 108, 26, 2.8, 116, 6, 3.8, 119.5, -11, 5.2],
  [745, 54, 83, 6.4, 68, 69, 5, 86, 49, 3.2, 104, 25, 2.6, 116, 1, 3.2, 120, -20, 5.6],
  [765, 48, 86, 8.4, 61, 69, 7.4, 79, 47, 4, 99, 21, 2.8, 113, -4, 3.6, 117, -27, 6],
  [785, 47, 85, 8, 59, 67, 7.8, 75, 45, 5, 93, 19, 3.6, 106, -4, 4.6, 111, -24, 6.4],
  [805, 52, 80, 5, 61, 63, 6.8, 74, 42, 6.4, 88, 18, 5.6, 99, -3, 6.2, 105, -19, 6.6],
  [820, 62, 65, 3.6, 68, 54, 5.4, 76, 38, 7.4, 86, 17, 8.2, 95, -3, 8.6, 100, -16, 7.4],
  [835, 72, 48, 4.6, 75, 42, 7, 80, 30, 10, 86, 13, 12.4, 92, -4, 11, 96, -15, 8],
  [848, 78, 36, 6.6, 80, 30, 10, 84, 20, 14, 87, 8, 16, 90, -5, 13.6, 90, -14, 9],
]);
function iliumLine(z: number): number[] | null {
  if (z < 690 || z > 860) return null;
  const c: number[] = [];
  for (let i = 0; i < 6; i++) c.push(ILIUM(z, i * 3 + 1), ILIUM(z, i * 3 + 2), ILIUM(z, i * 3 + 3));
  // Catmull-Rom ile sıklaştır (açık eğri)
  const out: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.max(0, i - 1) * 3, b = i * 3, e = (i + 1) * 3, d = Math.min(5, i + 2) * 3;
    for (let j = 0; j < 3; j++) {
      const t = j / 3, t2 = t * t, t3 = t2 * t;
      for (let k = 0; k < 3; k++) out.push(0.5 * (2 * c[b + k] + (-c[a + k] + c[e + k]) * t + (2 * c[a + k] - 5 * c[b + k] + 4 * c[e + k] - c[d + k]) * t2 + (-c[a + k] + 3 * c[b + k] - 3 * c[e + k] + c[d + k]) * t3));
    }
  }
  out.push(c[15], c[16], c[17]);
  return out;
}

const RAMI: number[][] = [
  // arka kolon ve iskiyum
  [79, 33, 846, 80, 34, 868, 12, 11.5],
  [80, 34, 868, 74, 36, 896, 11.5, 13],
  [74, 36, 896, 66, 41, 926, 13, 13.4],
  // iskiyal spina
  [72, 42, 868, 62, 50, 872, 6, 3],
  // ön kolon ve üst pubik kol
  [88, -18, 846, 74, -27, 862, 11, 9.4],
  [74, -27, 862, 46, -43, 874, 9.4, 7.4],
  [46, -43, 874, 14, -56, 884, 7.4, 8.4],
  // alt pubik kol ve iskiyal kol
  [11, -50, 902, 26, -31, 917, 6.6, 6],
  [26, -31, 917, 44, -3, 929, 6, 6.4],
  [44, -3, 929, 63, 30, 934, 6.4, 9],
];

function hipBone(z: number): Float32Array | null {
  if (z < 688 || z > 942) return null;
  const line = iliumLine(z), rami = RAMI.filter((q) => z > Math.min(q[2], q[5]) - 22 && z < Math.max(q[2], q[5]) + 22);
  const ac = z > 824 && z < 902, fade = z > 846 ? 4 * (z - 846) : z < 697 ? (697 - z) * 0.35 : 0;
  return half((x, y) => {
    if (x > 142 || y < -84 || y > 104) return 30;
    let d = 30;
    if (line && x > 36)
      for (let i = 0; i < line.length - 3; i += 3) {
        const v = line2(x, y, line[i], line[i + 1], line[i + 3], line[i + 4], line[i + 2], line[i + 5]);
        if (v < d) d = v;
      }
    d += fade;
    for (const q of rami) d = smin(d, cone(x, y, z, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]), 7);
    if (z > 860 && z < 916) d = smin(d, elli(x, y, z, 10.5, -56, 889, 9.5, 12.5, 21), 5);
    if (ac && x > 40) {
      const e = elli(x, y, z, 86, 8, 861, 29.5, 35, 37);
      d = smin(d, e, 8);
      // eklem çukuru ve ağzı
      const ux = x - HIP[0], uy = y - HIP[1], uz = z - HIP[2], r = Math.sqrt(ux * ux + uy * uy + uz * uz);
      const m = ux * MOUTH[0] + uy * MOUTH[1] + uz * MOUTH[2];
      d = smax(d, -(r - 27), 1.2);
      // ağzın dışında kalan kemik kenarı
      d = smax(d, r < 46 ? m - 6 - Math.max(0, r - 30) * 0.8 : -30, 3);
      // asetabuler fossa
      d = smax(d, -elli(x, y, z, 65, 6, 873, 5.4, 11, 13), 2);
    }
    // simfiz aralığı
    return smax(d, 2.4 - x, 1.6);
  });
}

/** Sakrum yarı konturu: ön orta hat → kanat → SI eklem → arka yüz → orta krest */
const SACRUM = pchip([
  [764, -8, 35.5, 14, 36, 24, 42, 33, 50, 38, 57, 38, 63, 35, 70, 28, 74, 15, 78, 4, 88, -8, 88],
  [775, -8, 38, 17, 38.5, 29, 43, 45, 49, 56.5, 53.5, 50.5, 63, 41, 77.5, 31, 80, 15, 82, 4, 93, -8, 93],
  [790, -8, 46, 16, 46.5, 29, 48.5, 46, 50, 58, 52, 50, 64, 39, 79.5, 29, 83, 14, 85, 4, 96, -8, 96],
  [805, -8, 55, 15, 55.5, 28, 56, 42, 57, 53, 59.5, 50, 69.5, 42, 81, 30, 87, 14, 90, 4, 98, -8, 98],
  [822, -8, 66, 14, 66.5, 26, 66.5, 38, 68, 47, 71, 45, 79, 37, 87, 28, 92, 13, 95, 4, 101, -8, 101],
  [840, -8, 78, 13, 78.5, 22, 78.5, 31, 80, 37, 83, 35, 89, 30, 95, 22, 99, 12, 101, 4, 105, -8, 105],
  [856, -8, 87, 9, 87.5, 15, 88, 20, 90, 22, 93, 20, 97, 16, 100, 12, 102, 8, 104, 3, 105, -8, 105],
  [872, -8, 93, 5, 93.5, 8, 94, 10, 95.5, 11, 97.5, 10, 99.5, 8, 101.5, 6, 102.5, 4, 103, 2, 103.5, -8, 103.5],
  [888, -8, 95, 3, 95.2, 5, 95.8, 6.4, 97, 7, 98.4, 6.4, 99.8, 5, 101, 3.6, 101.6, 2, 102, 1, 102, -8, 102],
  [904, -8, 92, 2, 92.2, 3, 92.8, 4, 93.8, 4.4, 95, 4, 96.2, 3, 97.2, 2, 97.8, 1, 98, 0.6, 98, -8, 98],
]);
/** Sakral kanal: [z, y, rx, ry] */
const CANAL = pchip([[764, 71, 15, 7], [785, 74.5, 14, 6.4], [805, 82, 11, 5], [822, 89, 8.4, 3.6], [840, 95.5, 5.4, 2.2], [852, 100, 3, 1]]);
/** Foramenler: [z merkezi, ön ağız x, y] */
const FORAMEN: [number, number, number][] = [[801, 24, 50], [820, 21, 61], [838, 18, 73], [852, 14, 83]];

function sacrumBone(z: number): Float32Array | null {
  if (z < 763 || z > 910) return null;
  // orta hattın ötesine uzatılan uçlar: aynalamada tepe oluşmaz
  const c: number[] = [-30, SACRUM(z, 2)];
  for (let i = 1; i <= 22; i++) c.push(SACRUM(z, i));
  c.push(-30, SACRUM(z, 22));
  const poly = polyField(TG, closedCurve(c, 3), z < 764.6 ? (764.6 - z) * 4 : z > 904 ? (z - 904) * 0.9 : 0, 12);
  const cy = CANAL(z, 1), crx = CANAL(z, 2), cry = CANAL(z, 3);
  const fo = FORAMEN.filter((f) => Math.abs(z - f[0]) < 8);
  const upper = 1 - smooth(766, 774, z);
  const out = half((x, y, i) => {
    if (x > 66 || y < 24 || y > 112) return 30;
    let d = poly[i];
    if (d > 10) return d;
    // S1 üst uç plağı: kanatlar gövdeden biraz aşağıda başlar
    if (upper > 0) d = smax(d, (elli2(x, y, 0, 52, 26, 18.5) * 0.6 - 4) * upper - 4 * (1 - upper), 3);
    if (z < 853) d = smax(d, -smin(elli2(x, y, 0, cy, crx, cry), elli2(x, y, 0, cy + 2, crx * 0.45, cry * 1.3), 2), 1);
    for (const f of fo) {
      const q = Math.min(cone(x, y, z, crx - 1, cy - 1, f[0] - 2, 20, cy - 7, f[0], 3.2, 3.4), cone(x, y, z, 20, cy - 7, f[0], f[1], f[2], f[0] + 2, 3.6, 5.2), cone(x, y, z, 20, cy - 4, f[0], 25, cy + 12, f[0] + 1, 2.2, 2.2));
      d = smax(d, -q, 1.4);
    }
    return d;
  });
  return out;
}

/** Proksimal femur; `cut`: protezde baş ve boyun çıkarılır */
function femurBone(z: number, cut: boolean): Float32Array | null {
  if (z < 842 || z > 975) return null;
  return half((x, y) => {
    if (x < 56 || x > 156 || y < -32 || y > 56) return 30;
    const head = cut ? 30 : hyp(x - HIP[0], y - HIP[1], z - HIP[2]) - 24;
    let d = cone(x, y, z, 123, 14, 902, 118, 12, 950, 17.4, 15);
    d = Math.min(d, cone(x, y, z, 118, 12, 950, 113, 9.6, 1000, 15, 14.2));
    d = smin(d, elli(x, y, z, 131, 20, 887, 15, 17.5, 25), 9);
    d = smin(d, elli(x, y, z, 105, 31, 922, 9, 9, 13), 7);
    const neck = cone(x, y, z, 100, 7.6, 876, 119, 13, 891, 14.6, 17);
    d = smin(d, cut ? Math.max(neck, 112 - x) : neck, 9);
    return smin(d, head, 5);
  });
}

export interface PelvisSlice {
  z: number;
  hip: Float32Array | null;
  sac: Float32Array | null;
  fem: Float32Array | null;
  femCut: Float32Array | null;
  /** hepsinin birleşimi (kaslar bu alanın dışında kalır) */
  bone: Float32Array;
}
const cache: PelvisSlice[] = [];
export const PELVIS_Z0 = 688, PELVIS_Z1 = 975;
export function pelvisSlice(z: number, needCut = false): PelvisSlice | null {
  if (z < PELVIS_Z0 || z > PELVIS_Z1) return null;
  let s = cache.find((q) => Math.abs(q.z - z) < 1e-4);
  if (!s) {
    const hip = hipBone(z), sac = sacrumBone(z), fem = femurBone(z, false);
    const bone = new Float32Array(TG.nx * TG.ny).fill(30);
    for (const f of [hip, sac, fem]) if (f) for (let i = 0; i < bone.length; i++) if (f[i] < bone[i]) bone[i] = f[i];
    s = { z, hip, sac, fem, femCut: null, bone };
    cache.push(s);
    if (cache.length > 14) cache.shift();
  }
  if (needCut && !s.femCut) s.femCut = femurBone(z, true);
  return s;
}
/** Sakral kanal ve sinir kökleri için ölçüler */
export const sacralCanal = (z: number) => (z < 764 || z > 852 ? null : { y: CANAL(z, 1), rx: CANAL(z, 2), ry: CANAL(z, 3) });
export const sacralForamina = FORAMEN;
void MID;
void clamp;
