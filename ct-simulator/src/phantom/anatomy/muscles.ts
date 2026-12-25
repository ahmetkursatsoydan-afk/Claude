/**
 * Gövde kasları: fasya ile göğüs kafesi / karın boşluğu arasındaki duvar, her kasın kendi
 * tohum alanına göre paylaştırılır. Komşu kaslar arasında ince yağ düzlemi kalır; hiçbir kasın
 * ulaşmadığı yerler (koltuk altı, kas araları) yağdır.
 */
import { bump, clamp, cone, elli, elli2, fieldShape, hyp, line2, pathNear, pchip, smax, smin, smooth } from '../sdf';
import type { FieldShape } from '../types';
import { THIGH_Z1, armPath, spineY, torsoAt, type Vertebra } from './common';
import { MUSCLE_TABS } from './muscleTables';
import { pelvisSlice } from './pelvisShape';
import { MID, RIBS, TG, at, cageCy, cagePoint, torsoSlice, type Arms, type TorsoSlice } from './torso';

/** Düğüm: x = |x|, f = fasyaya, r = kafes iç yüzüne uzaklık, phi = arka orta hattan açı (derece) */
export interface Node {
  x: number;
  y: number;
  f: number;
  r: number;
  phi: number;
}
export type SeedFn = (p: Node) => number;
export interface Seed {
  name: string;
  z0: number;
  z1: number;
  at: (z: number) => SeedFn;
  /** boşluk içinde de yer alabilir (psoas, iliakus, kalça ve uyluk kasları) */
  inner?: boolean;
  /** bu yükseklikten sonra göğüs boşluğuna giremez */
  outside?: number;
}

const lens = (t: number) => Math.sqrt(Math.max(0, 1 - t * t));
/** Kasın alt/üst ucunda kalınlığın sönümü */
const ends = (z: number, z0: number, z1: number, a: number, b: number) => Math.sqrt(clamp(Math.min((z - z0) / a, (z1 - z) / b), 0, 1));

/* ------------------------------------------------------------------------ */
/* Kürek kemiği (kesit düzleminde: iç kenar M, orta K, dış kenar L)             */
/* ------------------------------------------------------------------------ */

const SCAP: Record<Arms, { tab: (z: number, c?: number) => number; z0: number; z1: number }> = {
  up: {
    tab: pchip([
      [296, 66, 92, 104, 76, 137, 48],
      [330, 70, 98, 108, 80, 139, 49],
      [360, 78, 99, 111, 83, 138, 56],
      [400, 92, 96, 115, 86, 133, 69],
      [440, 109, 90, 120, 84, 127, 77],
      [460, 119, 84, 121, 82.5, 123, 81],
    ]),
    z0: 296,
    z1: 460,
  },
  down: {
    tab: pchip([
      [306, 58, 97, 100, 78, 137, 50],
      [340, 60, 102, 98, 86, 131, 60],
      [380, 63, 103, 92, 95, 115, 80],
      [420, 68, 102, 82, 98, 95, 92],
      [446, 76, 100, 79, 99, 82, 98],
    ]),
    z0: 306,
    z1: 446,
  },
};
export function scapLine(z: number, arms: Arms): { M: [number, number]; K: [number, number]; L: [number, number] } | null {
  const s = SCAP[arms];
  if (z < s.z0 || z > s.z1) return null;
  return { M: [s.tab(z, 1), s.tab(z, 2)], K: [s.tab(z, 3), s.tab(z, 4)], L: [s.tab(z, 5), s.tab(z, 6)] };
}

/* ------------------------------------------------------------------------ */
/* Göğüs ve omuz kuşağı                                                       */
/* ------------------------------------------------------------------------ */

const PEC_L = pchip([[300, 122], [318, 134], [335, 144], [350, 138], [366, 127], [386, 117], [420, 103], [450, 86], [486, 52]]);
const PMIN = pchip([[304, 48, 100, 5], [314, 38, 101, 6.5], [330, 25, 104, 8.5], [345, 17, 107, 10], [368, 10.5, 121, 13], [400, 9.4, 131, 12]]);
const SERR = pchip([[292, 24, 70], [306, 28, 92], [322, 34, 104], [380, 40, 119], [430, 54, 123], [480, 74, 121], [506, 88, 112]]);
const LAT_UP = pchip([[318, 74, 94, 7], [334, 66, 92, 10], [350, 58, 92, 12], [380, 52, 92, 13], [410, 43, 97, 12], [440, 35, 98, 11], [480, 25, 95, 9.5], [520, 19, 87, 8.5], [565, 16, 77, 7], [610, 15, 63, 5], [655, 17, 46, 3]]);
const TRAP_LOW = [[350, 82, 8], [380, 68, 7.5], [420, 52, 6.5], [460, 36, 5.5], [500, 20, 4.5], [530, 8, 2.5]];
const TRAP = pchip([[200, 20, 3.6], [235, 34, 4.6], [255, 50, 6.4], [266, 80, 9], [276, 108, 12], [286, 118, 12], [300, 116, 10], [320, 100, 9], ...TRAP_LOW]);
/** Kollar yandayken üst lifler boyundan akromiyona iner */
const TRAP_DOWN = pchip([[200, 20, 3.6], [235, 34, 4.6], [248, 54, 6.6], [260, 84, 10], [272, 114, 13], [286, 138, 13], [300, 124, 10], [320, 102, 9], ...TRAP_LOW]);
const TERES: Record<Arms, number[][]> = {
  up: [[118, 86, 452, 7], [131, 77, 412, 11.5], [143, 66, 378, 13], [150, 58, 348, 15], [157, 48, 318, 14]],
  down: [[80, 100, 446, 7], [102, 91, 412, 12], [124, 74, 376, 12.5], [146, 46, 344, 9]],
};

/** Kesitte paylaşılan ölçüler */
const backY = (z: number) => {
  const m = torsoAt(z, 1)!.muscle;
  return m.cy + m.ry;
};

/** Kol kökünün ekseni ve kol borusuna yaklaşma oranı (1: boruya geçilen düzey) */
function armAxis(arms: Arms, z: number): [number, number, number] {
  const [a, b, c] = armPath({ arms }), up = arms === 'up', q = up && z < b[2] ? [b, c] : [a, b], t = (z - q[0][2]) / (q[1][2] - q[0][2]);
  return [q[0][0] + (q[1][0] - q[0][0]) * t, q[0][1] + (q[1][1] - q[0][1]) * t, up ? smooth(284, 256, z) : smooth(338, 366, z)];
}

const chest = (arms: Arms): Seed[] => [
  {
    // üst lifler köprücük kemiğinden, alt lifler göğüs kemiğinden başlar
    name: 'büyük göğüs kası (pektoralis major)', z0: 298, z1: 486,
    at: (z) => {
      const xm = 11 + 40 * (1 - smooth(300, 326, z)), xl = PEC_L(z), T = 14.5 * ends(z, 298, 486, 24, 70), c = (xm + xl) / 2, h = (xl - xm) / 2 + 9;
      return (p) => (p.y > 14 ? 30 : Math.max(p.f, -p.f - T * lens((p.x - c) / h), xm - p.x));
    },
  },
  {
    name: 'küçük göğüs kası (pektoralis minör)', z0: 304, z1: 402,
    at: (z) => {
      const r0 = PMIN(z, 1), c = PMIN(z, 2), w = PMIN(z, 3), T = 8.5 * ends(z, 304, 402, 14, 26);
      return (p) => {
        const l = lens((p.phi - c) / (w * 1.15));
        return l <= 0 ? 20 : Math.max(r0 - p.r, p.r - r0 - T * l);
      };
    },
  },
  {
    name: 'serratus anterior', z0: 292, z1: 506,
    at: (z) => {
      const a = SERR(z, 1), b = SERR(z, 2), c = (a + b) / 2, w = (b - a) / 2, e = ends(z, 292, 506, 12, 40);
      // üst bölüm: ilk iki kaburgadan kürek kemiğinin iç kenarına uzanan kalın bant
      const s = scapLine(clamp(z, SCAP[arms].z0 + 1, SCAP[arms].z1 - 1), arms)!, k = 5.4 * e * (1 - smooth(322, 344, z)), q = cagePoint(z, (74 * Math.PI) / 180, 13);
      return (p) => {
        const l = lens((p.phi - c) / w);
        let d = k > 0.4 ? line2(p.x, p.y, s.M[0] + 1, s.M[1] - 5, q[0], q[1], k, k * 1.1) : 20;
        if (l > 0) {
          // kaburgalara dişli tutunma; kürek kemiğinin altında incelir
          const T = 9 * e * l * (0.84 + 0.16 * Math.cos((z + 0.55 * p.phi) / 3.9)) * (0.58 + 0.42 * smooth(58, 78, p.phi));
          d = Math.min(d, Math.max(8.8 - p.r, p.r - 8.8 - T));
        }
        return d;
      };
    },
  },
  {
    name: 'latissimus dorsi (geniş sırt kası)', z0: arms === 'up' ? 322 : 346, z1: 655,
    at: (z) => {
      const a = LAT_UP(z, 1), b = LAT_UP(z, 2), T = LAT_UP(z, 3) * ends(z, arms === 'up' ? 322 : 346, 655, 14, 60), c = a + (b - a) * 0.62;
      return (p) => {
        const t = p.phi < c ? (p.phi - c) / (c - a) : (p.phi - c) / (b - c);
        const l = p.phi < c ? Math.max(0, 1 - t * t * t * t * 0.4 - 0.6 * t * t) : lens(t);
        return l <= 0 ? 20 : Math.max(p.f, -p.f - T * l);
      };
    },
  },
  {
    name: 'teres major', z0: arms === 'up' ? 318 : 325, z1: 460,
    at: (z) => {
      const s = pathNear(TERES[arms], z, 8);
      return (p) => {
        let d = 20;
        for (const q of s) d = Math.min(d, cone(p.x, p.y, z, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]));
        return d;
      };
    },
  },
  {
    name: 'trapezius', z0: 200, z1: 530,
    at: (z) => {
      const tr = arms === 'up' ? TRAP : TRAP_DOWN, X = tr(z, 1), T = tr(z, 2), cy = torsoAt(Math.max(206, z), 1)!.muscle.cy, front = cy + 14 - 24 * smooth(248, 296, z);
      return (p) => {
        if (p.y < front) return 20;
        const t = p.x / X;
        // ön kenarda incelerek biter
        const e = z > 296 ? 1 : Math.sqrt(clamp((p.y - front) / 26, 0, 1));
        return t >= 1 ? 20 : Math.max(p.f, -p.f - T * e * Math.sqrt(1 - t * t * t * t), 1.4 - p.x);
      };
    },
  },
  {
    name: 'romboid kaslar', z0: 316, z1: 438,
    at: (z) => {
      const T = 7 * ends(z, 316, 438, 14, 24), s = scapLine(clamp(z, 307, 445), arms)!, d0 = TRAP(z, 2) + 1;
      // trapeziusun altından kürek kemiğinin iç kenarına: derinlik fasyadan ölçülür
      const dm = Math.max(d0, -at(torsoSlice(z, arms).f, s.M[0], s.M[1]) - T / 2);
      return (p) => {
        const t = clamp((p.x - 5) / (s.M[0] - 5), 0, 1), d = d0 + (dm - d0) * t * t;
        return Math.max(d + p.f, -p.f - d - T, 5 - p.x, p.x - s.M[0] + 1);
      };
    },
  },
  {
    name: 'subskapularis', z0: SCAP[arms].z0 - 10, z1: 446,
    at: (z) => {
      const z0 = SCAP[arms].z0, s = scapLine(clamp(z, z0 + 1, 445), arms)!, e = ends(z, z0 - 10, 446, 14, 60), h = z < z0 + 32 ? smooth(z0, z0 + 32, z) : 1;
      return (p) => Math.min(line2(p.x, p.y, s.M[0] + 1, s.M[1] - 8 * e, s.K[0] - 4, s.K[1] - 11 * e, 4.4 * e, 11 * e), line2(p.x, p.y, s.K[0] - 4, s.K[1] - 11 * e, s.L[0] + 2 * h, s.L[1] - 11 * e, 11 * e, 9 * e));
    },
  },
  {
    name: 'infraspinatus', z0: 314, z1: 442,
    at: (z) => {
      const s = scapLine(clamp(z, 307, 445), arms)!, e = ends(z, 314, 442, 10, 50);
      return (p) => Math.min(line2(p.x, p.y, s.M[0] + 5, s.M[1] + 5 * e, s.K[0] + 4, s.K[1] + 9 * e, 4 * e, 10 * e), line2(p.x, p.y, s.K[0] + 4, s.K[1] + 9 * e, s.L[0] + 4, s.L[1] + 9 * e, 10 * e, 7 * e));
    },
  },
  {
    name: 'teres minör', z0: 322, z1: 396,
    at: (z) => {
      const s = scapLine(z, arms)!, e = ends(z, 322, 396, 16, 24);
      return (p) => elli2(p.x, p.y, s.L[0] + 8, s.L[1] + 6, 7.5 * e, 7 * e);
    },
  },
  {
    name: 'supraspinatus', z0: 282, z1: 318,
    at: (z) => {
      const e = ends(z, 282, 318, 12, 9), dy = arms === 'up' ? 0 : 1;
      return (p) => Math.min(line2(p.x, p.y, 78, 93 + dy, 112, 74 + dy, 8 * e, 12 * e), line2(p.x, p.y, 112, 74 + dy, 150, 44 + dy, 12 * e, 6 * e));
    },
  },
  {
    name: 'deltoid (omuz kası)', z0: arms === 'up' ? 244 : 262, z1: arms === 'up' ? 356 : 380,
    at: (z) => {
      const [bx, by] = armAxis(arms, z);
      if (arms === 'down') {
        // humerus başından cisme: kol eksenini önden, yandan ve arkadan saran kabuk
        const t = clamp((z - 318) / 34.8, 0, 1), ax = z < 352.8 ? 168 + 13.6 * t : bx, ay = z < 352.8 ? 40 + 27.6 * t : by, ri = 25.5 - 13 * t, top = Math.sqrt(Math.max(0, 1 - (Math.max(0, 300 - z) / 34) ** 2));
        return (p) => {
          const q = hyp(p.x - ax, p.y - ay);
          return Math.max(q - 46 * top, z > 292 ? ri - q : -9, ax - 20 + 12 * smooth(318, 352, z) - p.x);
        };
      }
      // köprücük kemiğinin dış ucundan akromiyona: omuz başını önden, yandan ve arkadan sarar
      const low = 2 * Math.max(0, z - 268);
      return (p) => {
        const d = Math.max(elli(p.x, p.y, z, 168, 41, 304, 54, 52, 58), -elli(p.x, p.y, z, 166, 39.5, 307, 30, 29, 32), 118 + 16 * smooth(14, 40, p.y) - p.x) + 16 * smooth(322, 340, z);
        if (low > 20) return d;
        // kol kökünde kol eksenini dıştan sarar
        const q = hyp(p.x - bx, p.y - by);
        return Math.min(d, Math.max(q - 46, 13 - q, bx + 2 - p.x) + low);
      };
    },
  },
  {
    // köprücük kemiğinin altında, birinci kaburgaya
    name: 'subklavius', z0: 298, z1: 330,
    at: (z) => (p) => Math.min(cone(p.x, p.y, z, 42, -37, 323, 72, -23, 316, 3, 5.4), cone(p.x, p.y, z, 72, -23, 316, 104, 2, 308, 5.4, 4.6), cone(p.x, p.y, z, 104, 2, 308, 122, 13, 299, 4.6, 3)),
  },
  {
    name: 'omohiyoid kas', z0: 252, z1: 300,
    at: (z) => (p) => Math.min(cone(p.x, p.y, z, 26, -17, 258, 46, 0, 281, 2.2, 2.4), cone(p.x, p.y, z, 46, 0, 281, 76, 34, 291, 2.4, 2.8), cone(p.x, p.y, z, 76, 34, 291, 106, 62, 296, 2.8, 3.4)),
  },
  {
    name: 'biseps ve korakobrakiyalis', z0: arms === 'down' ? 306 : 244, z1: arms === 'down' ? 380 : 288,
    at: (z) => {
      const t = smooth(306, 352, z), [bx, by, w] = armAxis(arms, z), up = arms === 'up';
      return (p) => Math.min(up ? 20 : elli2(p.x, p.y, 138 + 27 * t + 0.62 * Math.max(0, z - 352), 10 + 34 * t + 0.5 * Math.max(0, z - 352), 5 + 9 * t, 5 + 6.5 * t), Math.max(hyp(p.x - bx, p.y - by) - 35, p.y - by + 1) + 16 * (1 - w));
    },
  },
  {
    name: 'triseps', z0: arms === 'down' ? 326 : 244, z1: arms === 'down' ? 380 : 288,
    at: (z) => {
      const t = smooth(326, 356, z), [bx, by, w] = armAxis(arms, z), up = arms === 'up';
      return (p) => Math.min(up ? 20 : elli2(p.x, p.y, 150 + 18 * t + 0.62 * Math.max(0, z - 352), 62 + 26 * t + 0.4 * Math.max(0, z - 352), 5 + 10 * t, 5 + 7 * t), Math.max(hyp(p.x - bx, p.y - by) - 35, by + 1 - p.y) + 16 * (1 - w));
    },
  },
  {
    name: 'kol kasları', z0: 262, z1: arms === 'up' ? 352 : 262,
    at: (z) => (p) => Math.max(elli(p.x, p.y, z, 158, 52, 296, 38, 32, 60) + 5, 118 - p.x) + 14 * smooth(280, 264, z) + 14 * smooth(320, 338, z),
  },
  {
    name: 'sırt kasları (erektör spina)', z0: 262, z1: 590.01,
    at: (z) => {
      const y = backY(z) - TRAP(z, 2) - 7 * ends(z, 312, 440, 16, 24) - 1, g = smooth(440, 560, z), e = ends(z, 262, 2000, 26, 1);
      return (p) => elli2(p.x, p.y, 12, y - 7, (10 + 2 * g) * e, (15 + 4 * g) * e);
    },
  },
  {
    name: 'sırt kasları (erektör spina)', z0: 266, z1: 590.01,
    at: (z) => {
      const y = backY(z) - TRAP(z, 2) - 7 * ends(z, 312, 440, 16, 24) - 1, g = smooth(440, 560, z), e = ends(z, 266, 2000, 28, 1);
      return (p) => elli2(p.x, p.y, 30 + 2 * g, y - 7 - 2 * g, (13 + 3 * g) * e, (13 + 5 * g) * e);
    },
  },
  {
    name: 'sırt kasları (erektör spina)', z0: 300, z1: 590.01,
    at: (z) => {
      const y = backY(z) - TRAP(z, 2) - 7 * ends(z, 312, 440, 16, 24) - 1, g = smooth(440, 560, z), e = ends(z, 300, 600, 40, 10);
      return (p) => elli2(p.x, p.y, 49 + 6 * g, y - 10 - 2 * g, (12 + 3 * g) * e, (11 + 5 * g) * e);
    },
  },
  {
    name: 'kaburgalar arası kaslar (interkostal)', z0: 294, z1: 600,
    at: (z) => {
      // her açıda birinci kaburganın altı ile on ikinci kaburganın üstü arası
      const top = new Float32Array(182), bot = new Float32Array(182);
      for (let k = 0; k < 182; k++) {
        let a = 1e9, b = -1e9;
        for (const q of RIBS) {
          const v = q.z[Math.min(k, q.cart)];
          if (k > q.cart + 3 || Number.isNaN(v)) continue;
          a = Math.min(a, v);
          b = Math.max(b, v);
        }
        top[k] = a;
        bot[k] = b;
      }
      return (p) => {
        const k = clamp(p.phi, 12, 169) | 0;
        return Math.max(1.3 - p.r, p.r - 7.9, (top[k] - z) * 0.8, (z - bot[k]) * 0.8, 11 - p.phi, p.phi - 166);
      };
    },
  },
];

/* ------------------------------------------------------------------------ */
/* Karın duvarı ve bel                                                        */
/* ------------------------------------------------------------------------ */

const RECT = pchip([[462, 40, 5], [500, 60, 9], [560, 68, 10.5], [640, 68, 11], [720, 66, 11], [790, 56, 11], [850, 42, 11.5], [894, 26, 10]]);
/** Kaburga yayının (alt sınır) açıya göre yüksekliği */
const MARGIN = new Float32Array(182);
for (let k = 0; k < 182; k++) {
  let b = 0;
  for (const q of RIBS) if (k <= q.cart && !Number.isNaN(q.z[k])) b = Math.max(b, q.z[k]);
  MARGIN[k] = k > 150 ? Math.min(b, 500) : b;
}
const OBL = pchip([[470, 74, 118], [520, 62, 126], [560, 55, 132], [610, 50, 138], [695, 48, 140], [711, 60, 142], [724, 95, 142], [745, 103, 143], [765, 108, 144], [790, 110, 146], [812, 116, 147], [838, 126, 149], [862, 138, 150]]);

const wall: Seed[] = [
  {
    name: 'rektus abdominis (düz karın kası)', z0: 462, z1: 894,
    at: (z) => {
      const X = RECT(z, 1), T = RECT(z, 2) * ends(z, 462, 894, 20, 12), cy = cageCy(z);
      return (p) => (p.y > cy - 14 ? 30 : Math.max(p.f, -p.f - T * Math.sqrt(Math.max(0, 1 - Math.pow((p.x - X * 0.46) / (X * 0.58), 4))), 1.6 - p.x));
    },
  },
  ...([
    ['dış oblik karın kası', 0.17, 0.16, 0],
    ['iç oblik karın kası', 0.55, 0.21, -9],
    ['transversus abdominis (enine karın kası)', 0.88, 0.12, -11],
  ] as const).map(([name, q, w, back]): Seed => ({
    name, z0: q < 0.3 ? 470 : 500, z1: q < 0.3 ? 800 : 862,
    at: (z) => {
      const a = OBL(z, 1) + back, b = OBL(z, 2), X = RECT(clamp(z, 500, 880), 1) + 5, cy = cageCy(z), outer = q < 0.3;
      const e = ends(z, 470, outer ? 800 : 862, outer ? 24 : 1, 30);
      return (p) => {
        const W = p.r - p.f;
        if (W <= 0.5) return 20;
        const m = MARGIN[clamp(p.phi, 0, 181) | 0];
        // kaburgaların üstünde yalnızca dış oblik vardır ve kaburgaların dışını örter
        const s = smooth(m - 2, m + 16, z);
        if (!outer && s <= 0) return 20;
        let d = (Math.abs(-p.f / W - q) - w) * W;
        if (outer && s < 1) d = d * s + (1 - s) * Math.max(8.8 - p.r, p.f, -p.f - 9);
        else if (!outer) d += (1 - s) * 8;
        const ant = p.y < cy ? X - p.x : -20;
        return Math.max(d + (1 - e) * 8, (a - p.phi) * 1.4, ant * 0.8, p.phi - b - 12);
      };
    },
  })),
];

/** Tablodaki kas: eğik elips, uçlarda kapanır */
const fromTab = ([name, keys, outside]: (typeof MUSCLE_TABS)[number]): Seed => {
  const f = pchip(keys), z0 = keys[0][0], z1 = keys[keys.length - 1][0], len = Math.min(10, 0.28 * (z1 - z0));
  // tablonun ucunda gerçekten biten kas incelerek söner; baştan, sırttan ve uyluğa süren kas tam kalınlıktadır
  const fade0 = z0 > 206 && z0 !== 590, fade1 = z1 < THIGH_Z1;
  return {
    name, z0, z1, inner: true, outside,
    at: (z) => {
      const pen = 12 * ((fade0 ? 1 - smooth(z0, z0 + len, z) : 0) + (fade1 ? smooth(z1 - len, z1, z) : 0));
      const cx = f(z, 1), cy = f(z, 2), rx = f(z, 3), ry = f(z, 4), a = (f(z, 5) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), R = Math.max(rx, ry) + 7;
      return (p) => {
        const dx = p.x - cx, dy = p.y - cy;
        if (dx > R || dx < -R || dy > R || dy < -R) return 20;
        return elli2(dx * c + dy * s, dy * c - dx * s, 0, 0, rx, ry) + pen;
      };
    },
  };
};
const table = MUSCLE_TABS.map(fromTab);
/** Levator ani: pubisten rektumun arkasına uzanan huni; aşağı indikçe daralır */
const LEV = pchip([
  [868, 47, -4, 46, 14, 42, 34, 32, 54, 14, 70, 0, 74],
  [880, 14, -42, 30, -14, 32, 14, 28, 42, 16, 66, 0, 73],
  [892, 9, -43, 22, -16, 23, 12, 21, 40, 13, 62, 0, 68],
  [906, 8, -44, 15, -18, 15, 10, 15, 36, 11, 57, 0, 63],
  [916, 8, -40, 12, -18, 12, 8, 12, 32, 9, 52, 0, 58],
]);
const levator: Seed = {
  name: 'levator ani (pelvis tabanı kası)', z0: 868, z1: 916, inner: true,
  at: (z) => {
    const q: number[] = [];
    for (let i = 1; i <= 12; i++) q.push(LEV(z, i));
    return (p) => {
      if (p.x > 52 || p.y > 80 || p.y < -50) return 20;
      let d = 20;
      for (let i = 0; i < 10; i += 2) d = Math.min(d, line2(p.x, p.y, q[i], q[i + 1], q[i + 2], q[i + 3], 1.5 + i * 0.12, 1.7 + i * 0.12));
      return d;
    };
  },
};

/* ------------------------------------------------------------------------ */
/* Paketleme                                                                 */
/* ------------------------------------------------------------------------ */

const packs = new Map<string, { shape: FieldShape | null; nameAt: (x: number, y: number) => string }>();

export function trunkPack(z: number, arms: Arms, extra?: (z: number) => Seed[]): { shape: FieldShape | null; nameAt: (x: number, y: number) => string; s: TorsoSlice } {
  const s = torsoSlice(z, arms);
  const key = arms + z.toFixed(3);
  const hit = packs.get(key);
  if (hit) return { ...hit, s };
  const list = [...chest(arms), ...wall, ...table, levator, ...(extra?.(z) ?? [])].filter((q) => z > q.z0 && z < q.z1);
  const pel = pelvisSlice(z)?.bone;
  const fn = list.map((q) => q.at(z));
  const { nx: NX, ny: NY, h, y0 } = TG;
  const d = new Float32Array(NX * NY), who = new Uint8Array(NX * NY), df = new Float32Array(NX * NY).fill(12), gp = new Float32Array(NX * NY).fill(1.3), cy = cageCy(z);
  // leğen ve uylukta kaslar komşularına kadar genişler; sırt kaslarının arası neredeyse bitişiktir
  const grow = list.map((q) => (q.name.includes('sırt kas') || q.name === 'multifidus' ? 1.2 : z > 760 && q.inner ? 2.4 * smooth(760, 800, z) : z < 300 && q.inner ? 1.5 : 0));
  const free = list.map((q) => q.inner && !(q.outside && z > q.outside));
  const back = list.map((q) => q.name.includes('sırt kas') || q.name === 'multifidus');
  const p: Node = { x: 0, y: 0, f: 0, r: 0, phi: 0 };
  for (let b = 0; b < NY; b++) {
    const y = y0 + b * h, m = b * NX + MID;
    for (let a = 0; a <= MID; a++) {
      const i = m + a;
      // zarf: fasyanın içi, kemik ve kıkırdakların dışı; duvar kasları boşluğa da girmez
      const e = Math.max(s.f[i] + 0.3, 0.9 - s.bone[i], 0.9 - s.cart[i], pel ? 0.8 - pel[i] : -9), rim = 1.1 - s.r[i];
      let v = e, w = 0;
      if (e < 3) {
        p.x = a * h;
        p.y = y;
        p.f = s.f[i];
        p.r = s.r[i];
        p.phi = (Math.atan2(p.x, y - cy) * 180) / Math.PI;
        let q0 = 1e9, q1 = 1e9, w1 = 0, qb = 20;
        const wave = (z < 300 ? 0.25 : 1.1) * Math.sin(p.x * 0.21 + y * 0.33 + z * 0.02);
        for (let k = 0; k < fn.length; k++) {
          let q = fn[k](p);
          if (q > 15) continue;
          if (back[k]) qb = smin(qb, q, 11);
          q += (k & 1 ? wave : -wave) * 0.5 - grow[k];
          if (rim > q && !free[k]) q = rim;
          if (q < q0) {
            q1 = q0;
            w1 = w;
            q0 = q;
            w = k;
          } else if (q < q1) {
            q1 = q;
            w1 = k;
          }
        }
        // komşu kaslar arasında ~1,3 mm yağ düzlemi (`covPlanes` piksel düzeyinde çizer)
        gp[i] = gp[m - a] = back[w] && back[w1] ? 0.6 : 1.3;
        df[i] = df[m - a] = Math.min(12, q1 - q0);
        // sırt kasları ortak kılıfı doldurur: aralarındaki girintiler kapanır
        v = Math.max(e, back[w] ? Math.min(q0, qb - 0.6) : q0);
      }
      d[i] = d[m - a] = v;
      who[i] = who[m - a] = w;
    }
  }
  const shape = fieldShape(TG, d);
  const out = {
    shape: shape && { ...shape, who, s: df, g: gp },
    nameAt: (x: number, y: number) => {
      const a = clamp(Math.round((x - TG.x0) / h), 0, NX - 1), b = clamp(Math.round((y - y0) / h), 0, NY - 1);
      return list[who[b * NX + a]]?.name ?? 'gövde kasları';
    },
  };
  packs.set(key, out);
  if (packs.size > 16) packs.delete(packs.keys().next().value!);
  return { ...out, s };
}
void bump;
void smax;
void spineY;
export type { Vertebra };
