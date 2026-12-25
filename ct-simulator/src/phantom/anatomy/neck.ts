/**
 * Boyun: gırtlak (tiroid ve krikoid kıkırdak, epiglot, ses telleri, piriform sinüsler), hiyoid,
 * tiroid bezi, çene altı kasları ve yüzeyel toplardamarlar. Boyun kasları `muscles` paketindedir.
 */
import { ellipsoid, props, smoothPath, structure, tube, type TubePt } from '../primitives';
import { clamp, cone, elli, elli2, fieldGrid, fieldShape, hyp, line2, smax, smin, smooth } from '../sdf';
import type { Paint, PaintProps, Structure } from '../types';

const LG = fieldGrid(-32, 32, -36, 28, 1);
function put(o: Paint[], p: PaintProps, f: (ax: number, y: number, x: number) => number, off = 0): void {
  const d = new Float32Array(LG.nx * LG.ny);
  for (let b = 0, i = 0; b < LG.ny; b++) for (let a = 0; a < LG.nx; a++, i++) d[i] = f(Math.abs(LG.x0 + a * LG.h), LG.y0 + b * LG.h, LG.x0 + a * LG.h);
  const shape = fieldShape(LG, d, off);
  if (shape) o.push({ shape, p });
}

/** Hava yolu ekseni (y) */
const airY = (z: number) => (z < 232 ? -1 - (z - 222) * 0.6 : -7 - 2 * smooth(232, 250, z));

/** Baş ve gövde modellerinden sonra boyanır: farinks ile trakea arasındaki açıklığı kurar */
export function larynx(): Structure[] {
  const cart = props('cartilage', { label: 'tiroid kıkırdak' }), calc = props('cartilageCalc', { label: 'tiroid kıkırdak' });
  const cric = props('cartilageCalc', { label: 'krikoid kıkırdak' }), cricIn = props('marrowFat', { label: 'krikoid kıkırdak' });
  const soft = props('softTissue', { label: 'gırtlak duvarı' }), fat = props('fat', { label: 'gırtlak çevresi yağ' });
  const cord = props('muscle', { comp: 'muscle', label: 'ses telleri' }), epi = props('softTissue', { label: 'epiglot' });
  const air = props('air', { label: 'gırtlak (hava yolu)' });
  return [
    structure('gırtlak', 214, 271, (z, o) => {
      const yc = airY(z);
      // yumuşak doku yatağı: tiroid kıkırdak içi ve hipofarinks arka duvarı
      const zr = Math.min(z - 220, 268 - z);
      if (zr > 0) {
        put(o, soft, (ax, y) => Math.max(smin(elli2(ax, y, 0, -7, 15, 14.5), elli2(ax, y, 0, 8, 15, 6), 5), 1 - zr));
        // preepiglottik ve paraglottik yağ
        if (z < 243) put(o, fat, (ax, y) => Math.max(Math.abs(elli2(ax, y, 0, -7, 12.5, 14)) - 2.2, y + 4, (z - 243) * 0.5));
      }
      if (z > 235 && z < 254) {
        // glottis: ses telleri iki yandan yaklaşır
        const g = Math.sqrt(clamp(1 - ((z - 245) / 8) ** 2, 0, 1));
        put(o, cord, (ax, y) => Math.max(line2(ax, y, 1.2, -20, 7.5, -1, 3.4 * g + 0.1, 5.2 * g + 0.1), -0.5 - 20 * g + ax));
      }
      // hava: vestibül → ses aralığı → subglottis
      put(o, air, (ax, y) => {
        const wide = elli2(ax, y, 0, yc, 8.4 - 1.6 * smooth(226, 236, z), 7 + 2 * smooth(226, 240, z));
        const slit = line2(ax, y, 0, yc - 9, 0, yc + 8.5, 0.5, 3.6);
        const sub = elli2(ax, y, 0, yc, 7.6, 8.6), a = smooth(237, 243, z), b = smooth(247, 254, z);
        let d = wide * (1 - a) + slit * a;
        d = d * (1 - b) + sub * b;
        return Math.max(d, 222 - z);
      });
      // piriform sinüsler
      if (z > 229 && z < 248) {
        const w = Math.sqrt(clamp(Math.min((z - 229) / 5, (248 - z) / 8), 0, 1));
        put(o, air, (ax, y) => elli2((ax - 12.6) * 0.86 + (y - 1) * 0.5, (y - 1) * 0.86 - (ax - 12.6) * 0.5, 0, 0, 2.7 * w, 5.6 * w));
      }
      // epiglot: öne içbükey ince yaprak; önünde vallekula
      if (z < 240) {
        const ye = -7 - (z - 214) * 0.42, hw = 10.5 * Math.sqrt(clamp(1 - ((z - 222) / 17) ** 2, 0, 1));
        if (z > 217 && z < 226) put(o, air, (ax, y) => elli2(ax, y, 0, ye - 4, Math.min(8.5, hw), 2.6 * Math.sqrt(clamp((226 - z) / 5, 0, 1))));
        put(o, epi, (ax, y) => Math.max(Math.abs(y - ye - ax * ax * 0.035) - 1.25, ax - hw));
      }
      // tiroid kıkırdak: önde birleşen iki plaka, üst ve alt boynuzlar
      if (z > 220) {
        const lam = (ax: number, y: number) => {
          const top = 232 + 6 * Math.exp(-((ax / 7) ** 2)), bot = 257;
          let d = smax(line2(ax, y, 0.4, -24.5, 19, -3, 1.25, 1.35), Math.max(top - z, z - bot) * 0.8, 1);
          d = Math.min(d, cone(ax, y, z, 19, -1, 236, 18, 3, 221, 1.7, 1.4), cone(ax, y, z, 18, 0, 254, 14.5, 3, 263, 1.7, 1.3));
          return d;
        };
        put(o, calc, lam);
        put(o, cart, lam, 0.62);
      }
      // krikoid: arkada yüksek halka
      if (z > 246) {
        const ring = (ax: number, y: number) => {
          const q = smooth(-14, 2, y), top = 260 - 12 * q, bot = 266 + 2 * q;
          return smax(Math.abs(elli2(ax, y, 0, -8.6 + 0.6 * q, 10.6, 11.4)) - (1.5 + 1 * q), Math.max(top - z, z - bot) * 0.8, 1);
        };
        put(o, cric, ring);
        put(o, cricIn, ring, 0.95);
        if (z < 254) put(o, cric, (ax, y) => elli(ax, y, z, 6, 0.5, 247.5, 2.6, 3.4, 5.5));
      }
    }),
    tube('hiyoid', smoothPath([[-20, -2, 219, 1.5], [-17, -14, 222, 1.8], [-10, -24, 224.5, 2.6], [0, -27.5, 225, 3.2], [10, -24, 224.5, 2.6], [17, -14, 222, 1.8], [20, -2, 219, 1.5]], 4), props('corticalBone', { label: 'hiyoid kemik' }), { lumen: [props('trabecularBone', { label: 'hiyoid kemik' }), 1.1] }),
  ];
}

export function neck(): Structure[] {
  const out: Structure[] = [];
  const mus = (label: string) => props('muscle', { comp: 'muscle', label, tex: { kind: 'marble', amp: 0.05, scale: 3, seed: 98 } });
  const vein = props('blood', { comp: 'vein' });
  const lobe = props('thyroid', { comp: 'thyroid', tex: { kind: 'noise', amp: 0.02, scale: 3, seed: 99 } });
  // tiroid bezi: trakeayı saran iki lob ve istmus
  out.push(
    structure('tiroid bezi', 243, 293, (z, o) => {
      put(o, lobe, (ax, y, x) => {
        const l = elli((ax - 16.6) * 0.94 + (y + 3) * 0.34, (y + 3) * 0.94 - (ax - 16.6) * 0.34, z, 0, 0, x < 0 ? 267 : 269, 7.2, 10.6, x < 0 ? 24 : 22);
        const i = elli(ax, y, z, 0, -18.4, 278, 13, 2.8, 8);
        return smax(smin(l, i, 5), 11.4 - hyp(ax, y + 7), 1.5);
      });
    }),
  );
  for (const s of [-1, 1]) {
    // ağız tabanı: digastrik ön karın ve geniohiyoid
    out.push(tube('digastrik kas', smoothPath([[s * 11, -64, 211, 4], [s * 10, -47, 216, 5.4], [s * 8, -30, 221, 3.4]]), mus('digastrik kas (çene altı)')));
    out.push(tube('geniohiyoid', smoothPath([[s * 3.6, -62, 208, 3], [s * 3.8, -45, 212, 3.7], [s * 4.4, -28, 219, 2.8]]), mus('geniohiyoid kas (çene altı)')));
    // digastriğin arka karnı ve stiloid kasları: mastoidin iç yanından hiyoide
    out.push(tube('digastrik kas', smoothPath([[s * 47, 38, 153, 3], [s * 45, 27, 170, 4.4], [s * 39, 13, 192, 4], [s * 30, -2, 210, 3], [s * 22, -13, 220, 2]]), mus('digastrik kas (arka karnı)')));
    out.push(tube('stiloid kasları', smoothPath([[s * 36, 16, 168, 2], [s * 31, 7, 186, 2.6], [s * 25, -3, 202, 2.4], [s * 20, -10, 214, 1.8]]), mus('stiloid kasları')));
    // kulak altı bezinin içinden inen retromandibular ven ve çene altındaki yüz veni
    out.push(tube('retromandibular ven', smoothPath([[s * 53, 7, 142, 1.8], [s * 53, 10, 164, 2.4], [s * 53, 13, 188, 2.4], [s * 52, 14, 206, 1.9]]), vein));
    out.push(tube('yüz veni', smoothPath([[s * 45, -40, 172, 1.4], [s * 46, -33, 194, 1.6], [s * 43, -20, 212, 1.8], [s * 37, 0, 222, 2]]), vein));
    out.push(tube('eksternal juguler ven', smoothPath([[s * 52, 14, 206, 1.7], [s * 51, 10, 240, 1.9], [s * 50, 14, 275, 2], [s * 46, 8, 300, 2]] as TubePt[]), vein));
    for (const [x, y, z, a, b, c] of [[38, 1, 228, 3, 5, 7], [43, 9, 206, 3.2, 5.4, 8], [40, -28, 208, 2.6, 3.6, 4.4], [46, 24, 196, 2.4, 4, 6], [44, 26, 250, 2.6, 3.6, 5]]) out.push(ellipsoid('boyun lenf nodu', { c: [s * x, y, z], r: [a, b, c] }, props('lymph', { comp: 'lymph', label: 'lenf nodu (normal)' })));
  }
  return out;
}
