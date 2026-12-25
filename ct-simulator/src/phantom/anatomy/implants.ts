/**
 * İsteğe bağlı metal implantlar (metal artefaktı gösterimi için). Konumlar `pelvisShape` ve omurga
 * ölçülerinden gelir: kap asetabulum çukuruna, stem femur iliğine, vidalar pediküllere oturur.
 */
import { ell, ellipsoid, props, smoothPath, structure, tube } from '../primitives';
import type { HalfPlane, PhantomConfig, Structure } from '../types';
import { spineY, vert } from './common';
import { HIP, MOUTH } from './pelvisShape';

export function implants(cfg: PhantomConfig): Structure[] {
  const out: Structure[] = [];
  const ti = props('titanium');
  const cocr = props('cocr');
  if (cfg.implant === 'hipRight' || cfg.implant === 'hipBilateral') {
    const [X, Y, Z] = HIP, L = Math.hypot(MOUTH[0], MOUTH[1]);
    const liner = props('plastic', { label: 'protez kabının plastik gömleği' });
    for (const s of cfg.implant === 'hipRight' ? [-1] : [-1, 1]) {
      // asetabular kap: ağzı dışa, öne ve aşağıya bakan yarım küre (Ti kabuk + plastik gömlek)
      out.push(
        structure('asetabular kap', Z - 27.5, Z + 27.5, (z, o) => {
          const dz = z - Z;
          const clip = (rim: number): HalfPlane[] => [{ nx: (s * MOUTH[0]) / L, ny: MOUTH[1] / L, d: (MOUTH[0] * X + MOUTH[1] * Y - MOUTH[2] * dz + rim) / L }];
          for (const [r, p, rim] of [[27.4, ti, 1], [24, liner, 1.6]] as const) if (Math.abs(dz) < r) o.push({ shape: ell(s * X, Y, Math.sqrt(r * r - dz * dz), Math.sqrt(r * r - dz * dz)), p, clip: clip(rim) });
        }),
      );
      out.push(ellipsoid('protez başı (CoCr)', { c: [s * X, Y, Z], r: [16, 16, 16] }, cocr));
      // boyun → omuz → femur ekseni boyunca incelen sap
      out.push(tube('femoral stem (Ti)', smoothPath([[s * 97, 8, 873.5, 6], [s * 108, 10.6, 882, 6.6], [s * 117.5, 13, 894, 9.4], [s * 121.6, 13.6, 910, 8.8], [s * 118.6, 12.2, 945, 7], [s * 114, 10, 985, 5.6], [s * 111.4, 8.8, 1014, 4.2]], 3), ti));
    }
  }
  if (cfg.implant === 'spine') {
    const lev = ['L4', 'L5'].map((n) => {
      const v = vert(n), z = v.zTop + 0.34 * v.h;
      return { v, z, y: spineY(z) };
    });
    for (const s of [-1, 1]) {
      for (const { v, z, y } of lev) {
        out.push(tube('pedikül vidası', [[s * 22, y + v.ry + 20, z - 1, 3.2], [s * 9, y - 5, z + 2, 2.8]], ti));
        out.push(ellipsoid('pedikül vidası başı', { c: [s * 22.4, y + v.ry + 22, z - 1], r: [6.4, 6.4, 6.6] }, ti));
      }
      const [a, b] = lev;
      out.push(tube('rod', [[s * 22.4, a.y + a.v.ry + 23, a.z - 9, 2.9], [s * 22.4, b.y + b.v.ry + 23, b.z + 8, 2.9]], ti));
    }
  }
  return out;
}
