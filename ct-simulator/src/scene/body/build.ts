/** Hastanın bütün parçalarını üretir: baş, saç, kollar, eller, önlük, battaniye, destek süngeri. */
import type { PhantomConfig } from '../../phantom/types';
import { crumple, drape, SdfGrid, sheetMesh, type Sheet } from './cloth';
import { surfaceNets, type NetMesh, type Sdf } from './nets';
import { BED_Y, bodyShape, cone, elli, smax, smin, smooth } from './shape';

export interface Part {
  /** beşik yerel koordinatı (metre) */
  pos: Float32Array;
  nor: Float32Array;
  idx: Uint32Array;
  /** 0–1 çevresel örtülme */
  ao: Float32Array;
  /** 0–1 saç dibi koyuluğu (yalnız baş) */
  root?: Float32Array;
  uv?: Float32Array;
}
export interface BodyParts {
  head: Part;
  hair: Part;
  /** x>0 tarafı; karşısı aynalanır */
  arm: Part;
  hand: Part | null;
  gown: Part;
  blanket: Part;
  cuff: Part;
  pad: Part;
  /** minder üst yüzeyi temas gölgesi: x −220..220, z 100..2060 */
  bed: { w: number; h: number; data: Uint8Array };
}

/** Battaniyenin üst kenarı: çekilecek bölge açıkta kalır. */
export const blanketTop = (cfg: PhantomConfig): number => (cfg.arms === 'up' ? 668 : 452);

const box = (x: number, y: number, z: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number): number => {
  const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r;
  const p = a > 0 ? a : 0, q = b > 0 ? b : 0, s = c > 0 ? c : 0;
  return Math.sqrt(p * p + q * q + s * s) + Math.min(0, Math.max(a, b, c)) - r;
};

export function buildBody(cfg: PhantomConfig): BodyParts {
  const S = bodyShape(cfg);
  const up = cfg.arms === 'up';
  const top = blanketTop(cfg);

  // baş + boyun + üst göğüs tek parça deri
  const skin: Sdf = (x, y, z) => {
    if (z < 138) return S.head(x, y, z);
    const t = S.trunk(x, y, z);
    return z < 300 ? smin(S.head(x, y, z), t, 16) : t;
  };
  // yaka açıklığının biraz altından kesilir (gerisi önlüğün içinde)
  const neckCut = 342;
  const head = surfaceNets(
    (x, y, z) => {
      const d = skin(x, y, z);
      return z > 236 && d < 20 ? smax(d, elli(x, y, z, 0, -10, 268, 116, 116, 74), 3) : d;
    },
    [-118, -118, -12, 118, 134, neckCut + 4],
    2.5,
  );
  const hair = surfaceNets(S.hair, [-96, -98, -20, 96, 140, 200], 2.6);

  // kol: önlük altında başlar
  const last = 900;
  // bilekte kol ve el aynı yüzeyi paylaşır; dikiş görünmez
  const limb: Sdf = (x, y, z) => (S.hand && z < -180 ? smin(S.arm(x, y, z), S.hand(x, y, z), 6) : S.arm(x, y, z));
  const arm = surfaceNets((x, y, z) => smax(limb(x, y, z), up ? z - 262 : 352 - z, 4), up ? [20, 10, -246, 215, 128, 270] : [130, 10, 346, 268, 160, last], 3.4);
  const hand = S.hand ? surfaceNets(limb, [-14, 10, -470, 130, 132, -238], 2.3) : null;

  // önlük
  const dress: Sdf = (x, y, z) => (z < 330 ? smin(S.dressed(x, y, z), S.head(x, y, z), 12) : S.dressed(x, y, z));
  const sleeveEnd = up ? 186 : 452;
  const gownEnd = top + 90;
  const gownSdf: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    let d = dress(x, y, z) - 7;
    // yakalar ve kol ağızları
    d = smax(d, 298 - (y + 60) * 0.3 - 70 * (ax / 88) ** 4 - z, 6);
    if (up) {
      if (ax > 84) d = smax(d, sleeveEnd - z, 6);
      else d = smax(d, 262 - z, 5);
    } else {
      if (ax > 160) d = smax(d, z - sleeveEnd, 6);
      if (ax < 104) d = smax(d, 270 - z, 5);
    }
    d = smax(d, z - gownEnd, 5);
    // ensede kumaş minderden önce biter
    return smax(d, y - (BED_Y - 1 - 26 * smooth(335, 280, z)), 5);
  };
  const gown = surfaceNets(gownSdf, up ? [-228, -118, 176, 228, 130, gownEnd + 10] : [-272, -118, 240, 272, 130, gownEnd + 10], 5.6);

  // çarpışma alanı: giyinik beden + minder + beşik kenarı
  const bed = (x: number, y: number, z: number) => Math.min(box(x, y, z, 0, BED_Y + 20, 1100, 211, 20, 985, 9), box(x, y, z, 0, 173, 1100, 225, 13, 985, 10));
  const under: Sdf = (x, y, z) => {
    const t = S.trunk(x, y, z);
    if (z <= 850) return t;
    const l = S.legs(x, y, z), w = smooth(880, 968, z);
    return smin(t, l, 26) * (1 - w) + l * w;
  };
  const colSdf: Sdf = (x, y, z) => {
    let d = under(x, y, z);
    if (!up && z < 960 && Math.abs(x) > 120) d = smin(d, S.arm(x, y, z), 14);
    // battaniye iki ayağın ucu arasında gerilir
    if (z > 1640) {
      const ax = Math.abs(x);
      d = smin(d, box(ax, y, z, 100, 10, 1796, 50, 108, 44, 34), 20);
      d = smin(d, cone(ax, y, z, 100, -62, 1806, 0, -48, 1800, 34, 30), 20);
    }
    return Math.min(d, bed(x, y, z));
  };
  const body = new SdfGrid((x, y, z) => Math.min(dress(x, y, z), bed(x, y, z)), up ? [-260, -140, 150, 260, 160, gownEnd + 40] : [-290, -140, 240, 290, 160, gownEnd + 40], 9);
  crumple(gown, body, { ease: 0.075, steps: 46, gap: 3.2, pin: (_x, y, z) => z > gownEnd - 14 || y > BED_Y - 8 });

  const col = new SdfGrid(colSdf, [-330, -190, top - 40, 330, 330, 2060], 13);
  // battaniye önlüğün üstünde durur
  let hi = 0;
  for (let z = top; z < 2000; z += 20) for (let x = -160; x <= 160; x += 20) for (let y = -160; y < 60; y += 6) if (col.at(x, y, z) < 0) { hi = Math.min(hi, y); break; }
  const sheet = drape(col, { w: 1120, z0: top, z1: 2090, s: 12, yTop: hi - 8 });
  liftOver(sheet, body, gownEnd);
  const bl = sheetMesh(sheet, 1);
  const cuff = cuffMesh(sheet, 10);

  // destek süngeri
  const lying: Sdf = (x, y, z) => {
    let d = z < 262 ? S.head(x, y, z) : 1e9;
    if (up) {
      if (z < 330) d = Math.min(d, S.arm(x, y, z));
      if (S.hand && z < -200) d = Math.min(d, S.hand(x, y, z));
    }
    return d;
  };
  const padSdf: Sdf = up
    ? (x, y, z) => smax(box(x, y, z, 0, 130, -158, 208, 19, 270, 15), -(lying(x, y, z) - 0.5), 9)
    : (x, y, z) => {
        // fantomdaki kafa tutucuyla aynı U kesit
        const g = Math.pow(Math.pow(Math.abs(x) / 98.5, 2.2) + Math.pow(Math.max(0, y - 30) / 114.5, 2.2), 1 / 2.2);
        let d = (g - 1) * 98;
        d = smax(d, 80 - y, 8);
        d = smax(d, Math.abs(z - 62) - 138, 9);
        return smax(d, -(lying(x, y, z) - 0.5), 8);
      };
  const pad = surfaceNets(padSdf, up ? [-214, 104, -434, 214, 156, 118] : [-104, 74, -84, 104, 150, 206], 4.4);

  // örtülme: derinlik boyunca birkaç adımda yakındaki yüzeylere bakılır
  const all: Sdf = (x, y, z) => {
    let d = 1e9;
    if (z < 330) d = Math.min(d, skin(x, y, z), padSdf(x, y, z));
    if (z > 150) d = Math.min(d, dress(x, y, z) - 6);
    if (up ? z < 340 : z > 280 && z < 980) d = Math.min(d, limb(x, y, z));
    return Math.min(d, bed(x, y, z));
  };
  const scene = new SdfGrid(all, [-330, -200, -480, 330, 210, 2060], 14, 90);
  const occ = (pos: Float32Array, nor: Float32Array, k = 1): Float32Array => {
    const out = new Float32Array(pos.length / 3);
    for (let v = 0; v < out.length; v++) {
      const i = 3 * v;
      let s = 0;
      for (const [t, w] of [[9, 0.34], [22, 0.3], [48, 0.24], [95, 0.18]]) {
        const d = scene.at(pos[i] + nor[i] * t, pos[i + 1] + nor[i + 1] * t, pos[i + 2] + nor[i + 2] * t);
        s += w * Math.max(0, Math.min(1, (t - d) / t));
      }
      out[v] = Math.max(0.12, 1 - s * k);
    }
    return out;
  };

  const part = (m: { pos: Float32Array; nor: Float32Array; idx: Uint32Array }, ao: Float32Array, uv?: Float32Array): Part => local({ ...m, ao, uv });
  // saç diplerinde deri kademeli koyulaşır (konumlar metreye çevrilmeden önce hesaplanır)
  const root = new Float32Array(head.pos.length / 3);
  for (let v = 0; v < root.length; v++) root[v] = smooth(-3, 15, S.hairEdge(head.pos[3 * v], head.pos[3 * v + 1], head.pos[3 * v + 2])) * smooth(200, 180, head.pos[3 * v + 2]);
  const gownAo = occ(gown.pos, gown.nor, 0.75);
  shadeFolds(gown, gownAo, 0.5);
  blurOver(gown, gownAo, 3);
  const blAo = occ(bl.pos, bl.nor, 0.6);
  shadeSheet(sheet, bl.nor, blAo);
  blurOver(bl, blAo, 4);
  const bedMap = { w: 56, h: 246, data: new Uint8Array(56 * 246) };
  for (let j = 0; j < bedMap.h; j++)
    for (let i = 0; i < bedMap.w; i++) {
      const x = -220 + (i * 440) / (bedMap.w - 1), z = 100 + (j * 1960) / (bedMap.h - 1);
      let s = 0;
      for (const [t, w] of [[6, 0.4], [18, 0.3], [45, 0.2], [90, 0.1]]) {
        const d = Math.min(under(x, BED_Y - t, z), !up && z > 300 && z < 950 ? S.arm(x, BED_Y - t, z) : 1e9, z < 300 ? S.head(x, BED_Y - t, z) : 1e9);
        s += w * Math.max(0, Math.min(1, (t - d) / t));
      }
      bedMap.data[j * bedMap.w + i] = Math.round(255 * Math.min(1, s * 0.9));
    }
  return {
    head: { ...part(head, occ(head.pos, head.nor), faceUv(head.pos)), root },
    hair: part(hair, occ(hair.pos, hair.nor, 0.7), hairUv(hair.pos, S.hairEdge)),
    arm: part(arm, occ(arm.pos, arm.nor)),
    hand: hand ? part(hand, occ(hand.pos, hand.nor)) : null,
    gown: part(gown, gownAo, gownUv(gown.pos)),
    blanket: part(bl, blAo, bl.uv),
    cuff: part(cuff, occ(cuff.pos, cuff.nor, 0.5), cuff.uv),
    pad: part(pad, occ(pad.pos, pad.nor, 0.9)),
    bed: bedMap,
  };
}

/** Yüz dokusu önden izdüşümle kaplanır: x −90..90, z −10..260 */
function faceUv(p: Float32Array): Float32Array {
  const uv = new Float32Array((p.length / 3) * 2);
  for (let v = 0; v < uv.length / 2; v++) {
    uv[2 * v] = (p[3 * v] + 90) / 180;
    uv[2 * v + 1] = 1 - (p[3 * v + 2] + 10) / 270;
  }
  return uv;
}
/** Saç çizgisine uzaklık: kenarda teller seyrelir */
function hairUv(p: Float32Array, edge: Sdf): Float32Array {
  const uv = new Float32Array((p.length / 3) * 2);
  for (let v = 0; v < uv.length / 2; v++) uv[2 * v] = edge(p[3 * v], p[3 * v + 1], p[3 * v + 2]);
  return uv;
}
function gownUv(p: Float32Array): Float32Array {
  const uv = new Float32Array((p.length / 3) * 2);
  for (let v = 0; v < uv.length / 2; v++) {
    const x = p[3 * v], y = p[3 * v + 1];
    uv[2 * v] = Math.atan2(x, -(y - 60)) * 165;
    uv[2 * v + 1] = p[3 * v + 2];
  }
  return uv;
}

/** Battaniyenin üst ucunun önlüğe gömülmesini önler. */
function liftOver(sh: Sheet, body: SdfGrid, zEnd: number) {
  const { p } = sh;
  for (let k = 0; k < p.length; k += 3) {
    if (p[k + 2] > zEnd + 20) continue;
    const d = body.at(p[k], p[k + 1], p[k + 2]);
    if (d < 13 && Math.abs(p[k]) < 220) p[k + 1] -= Math.min(16, 13 - d);
  }
}

/** Üst kenarda dışa katlanmış çarşaf şeridi */
function cuffMesh(sh: Sheet, rows: number): { pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint32Array } {
  const { I, s } = sh;
  const base = sheetMesh(sh, 1);
  const R = rows + 4;
  const p = new Float32Array(I * R * 3);
  for (let i = 0; i < I; i++)
    for (let r = 0; r < R; r++) {
      const o = 3 * (r * I + i);
      // r=0..3: kenarı dolanan yuvarlak, sonrası üstte geriye uzanır
      const j = Math.max(0, r - 3);
      const a = r < 4 ? (r / 3) * Math.PI : Math.PI;
      const k = 3 * (j * I + i), k1 = 3 * (Math.min(j + 1, sh.J - 1) * I + i);
      const nx = base.nor[k], ny = base.nor[k + 1], nz = base.nor[k + 2];
      let tx = base.pos[k] - base.pos[k1], ty = base.pos[k + 1] - base.pos[k1 + 1], tz = base.pos[k + 2] - base.pos[k1 + 2];
      const l = Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      const H = 5.5 + (r > 3 ? Math.min(2.5, (r - 3) * 0.3) : 0);
      const nu = (H * (1 - Math.cos(a))) / 2 - 1.5, tu = (r < 4 ? Math.sin(a) * H * 0.6 : 0) + 2;
      p[o] = base.pos[k] + nx * nu + tx * tu;
      p[o + 1] = base.pos[k + 1] + ny * nu + ty * tu;
      p[o + 2] = base.pos[k + 2] + nz * nu + tz * tu;
    }
  const m = sheetMesh({ I, J: R, s, p }, 1);
  return m;
}

/** Köşe değerlerini ağ üzerinde yumuşatır. */
function blurOver(m: { idx: Uint32Array }, a: Float32Array, passes: number) {
  const s = new Float32Array(a.length), w = new Float32Array(a.length);
  for (let q = 0; q < passes; q++) {
    s.fill(0);
    w.fill(0);
    for (let t = 0; t < m.idx.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const i = m.idx[t + e], j = m.idx[t + ((e + 1) % 3)];
        s[i] += a[j];
        s[j] += a[i];
        w[i]++;
        w[j]++;
      }
    for (let v = 0; v < a.length; v++) if (w[v]) a[v] = 0.4 * a[v] + (0.6 * s[v]) / w[v];
  }
}

/** Kıvrım diplerini koyulaştırır (ağ komşuluğuna göre içbükeylik). */
function shadeFolds(m: NetMesh, ao: Float32Array, k: number) {
  const { pos: p, nor: n, idx } = m, c = new Float32Array(ao.length), w = new Float32Array(ao.length);
  for (let t = 0; t < idx.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = idx[t + e], b = idx[t + ((e + 1) % 3)];
      const f = (p[3 * b] - p[3 * a]) * n[3 * a] + (p[3 * b + 1] - p[3 * a + 1]) * n[3 * a + 1] + (p[3 * b + 2] - p[3 * a + 2]) * n[3 * a + 2];
      c[a] += f;
      w[a]++;
    }
  for (let v = 0; v < ao.length; v++) ao[v] = Math.max(0.15, Math.min(1, ao[v] * (1 - Math.max(-0.12, Math.min(0.5, (c[v] / Math.max(1, w[v])) * k * 0.55)))));
}
function shadeSheet(sh: Sheet, n: Float32Array, ao: Float32Array) {
  const { I, J, p } = sh, out = ao.slice();
  for (let j = 0; j < J; j++)
    for (let i = 0; i < I; i++) {
      const a = j * I + i, k = 3 * a;
      let s = 0, c = 0;
      for (const r of [1, 3, 6])
        for (const [di, dj] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
          const x = i + di, y = j + dj;
          if (x < 0 || y < 0 || x >= I || y >= J) continue;
          const q = 3 * (y * I + x);
          s += ((p[q] - p[k]) * n[k] + (p[q + 1] - p[k + 1]) * n[k + 1] + (p[q + 2] - p[k + 2]) * n[k + 2]) / (r * sh.s);
          c++;
        }
      out[a] = Math.max(0.15, Math.min(1, ao[a] * (1 - Math.max(-0.1, Math.min(0.55, (s / Math.max(1, c)) * 1.25)))));
    }
  ao.set(out);
}

/** mm hasta koordinatı → beşik yerel metre (y ters döner, üçgen yönü çevrilir). */
function local(m: Part): Part {
  const { pos: p, nor: n, idx } = m;
  for (let i = 0; i < p.length; i += 3) {
    p[i] /= 1000;
    p[i + 1] = (164 - p[i + 1]) / 1000;
    p[i + 2] /= 1000;
    n[i + 1] = -n[i + 1];
  }
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx[i + 1];
    idx[i + 1] = idx[i + 2];
    idx[i + 2] = t;
  }
  return m;
}
