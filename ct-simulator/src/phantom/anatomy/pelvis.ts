/**
 * Pelvis: kalça kemiği (ilium, iskiyum, pubis), sakrum, SI ve kalça eklemleri, proksimal femur;
 * mesane (geç fazda kontrast tabakalaşması), prostat, seminal veziküller. Kemik yüzeyleri
 * `pelvisShape` alanlarından, kaslar `muscles` paketinden gelir.
 */
import { ell, ellipsoid, props, smoothPath, structure, tube } from '../primitives';
import { fieldShape, pchip, smooth } from '../sdf';
import type { Paint, PaintProps, PhantomConfig, Structure } from '../types';
import { HIP, PELVIS_Z0, PELVIS_Z1, pelvisSlice, sacralCanal, sacralForamina } from './pelvisShape';
import { TG } from './torso';

const pCort = props('corticalBone');
const pTrab = props('trabecularBone', { comp: 'marrow', tex: { kind: 'trab', amp: 0.75, scale: 1.3, seed: 91 } });
const pDense = props('trabecularDense', { tex: { kind: 'trab', amp: 0.45, scale: 1.3, seed: 92 } });
const pMarrow = props('marrowFat');
const pCart = (label: string) => props('cartilage', { label });

const put = (o: Paint[], d: Float32Array | null, off: number, p: PaintProps, extra?: Partial<Paint>) => {
  const shape = d && fieldShape(TG, d, off);
  if (shape) o.push({ shape, p, ...extra });
};

/** Kemiklerden önce boyanan eklem dokuları */
function joints(): Structure[] {
  const out: Structure[] = [];
  const pSi = pCart('sakroiliyak eklem'), pJoint = pCart('kalça eklemi kıkırdağı'), pCapsule = props('softTissue', { label: 'kalça eklemi kapsülü' });
  for (const s of [-1, 1]) {
    const c: [number, number, number] = [s * HIP[0], HIP[1], HIP[2]];
    out.push(ellipsoid('kalça eklemi kapsülü', { c: [c[0] + s * 4, c[1], c[2] + 3], r: [30, 29, 30] }, pCapsule));
    out.push(ellipsoid('kalça eklemi kıkırdağı', { c, r: [27.4, 27.4, 27.4] }, pJoint));
  }
  out.push(structure('simfizis pubis', 868, 910, (z, o) => o.push({ shape: ell(0, -56, 4.4, 11 * Math.sqrt(Math.max(0.01, 1 - ((z - 889) / 21) ** 2))), p: pCart('simfizis pubis') })));
  // SI eklem: sakrum ile ilium arasındaki ince aralık
  const buf = new Float32Array(TG.nx * TG.ny);
  out.push(
    structure('sakroiliyak eklem', 766, 832, (z, o) => {
      const s = pelvisSlice(z);
      if (!s?.sac || !s.hip) return;
      const d = buf.slice();
      for (let i = 0; i < d.length; i++) d[i] = Math.max(s.sac[i], s.hip[i]) - 3;
      put(o, d, 0, pSi);
    }),
  );
  return out;
}

export function pelvisBones(cfg: PhantomConfig): Structure[] {
  const hip = (s: number) => cfg.implant === 'hipBilateral' || (cfg.implant === 'hipRight' && s < 0);
  const both = cfg.implant === 'hipBilateral', none = !hip(-1);
  const out: Structure[] = joints();
  out.push(
    structure('leğen kemiği', PELVIS_Z0, 942, (z, o) => {
      const s = pelvisSlice(z);
      put(o, s?.hip ?? null, 0, pCort);
      put(o, s?.hip ?? null, 1.5, pTrab);
    }),
  );
  // femur: baş/boyun/trokanter trabeküler, cisim kalın korteksli ve yağlı ilikli
  const wall = pchip([[842, 1.3], [896, 1.6], [918, 3], [945, 5.2], [975, 5.6]]);
  const femur = (z: number, o: Paint[], d: Float32Array | null, clip?: Paint['clip']) => {
    put(o, d, 0, pCort, { clip });
    put(o, d, wall(z), z < 928 ? pTrab : pMarrow, { clip });
    // baskı trabekülleri: baş merkezine doğru kademeli yoğunluk
    if (z > 848 && z < 886 && d) for (const s of [-1, 1]) if (!hip(s) && (!clip || clip[0].nx === -s)) for (const r of [19, 15, 11, 7]) o.push({ shape: ell(s * (HIP[0] + 1), HIP[1] - 1, r * 0.85 * Math.sqrt(Math.max(0.01, 1 - ((z - 866) / 20) ** 2)), r * Math.sqrt(Math.max(0.01, 1 - ((z - 866) / 20) ** 2))), p: { ...pDense, opacity: 0.12 }, clip });
  };
  out.push(
    structure('uyluk kemiği (femur)', 842, PELVIS_Z1, (z, o) => {
      const s = pelvisSlice(z, !none);
      if (!s) return;
      if (none) femur(z, o, s.fem);
      else if (both) femur(z, o, s.femCut);
      else {
        femur(z, o, s.femCut, [{ nx: 1, ny: 0, d: 0 }]);
        femur(z, o, s.fem, [{ nx: -1, ny: 0, d: 0 }]);
      }
    }),
  );
  for (const s of [-1, 1]) {
    if (!hip(s)) out.push(ellipsoid('fovea', { c: [s * 66.4, 7, 873], r: [2.6, 4, 4] }, props('softTissue')));
    out.push(tube('uyluk kemiği (femur)', smoothPath([[s * 115.5, 10.6, 974, 14.6], [s * 110, 8, 1030, 14], [s * 100, 8, 1130, 14], [s * 92, 12, 1220, 16], [s * 88, 18, 1290, 24], [s * 88, 20, 1315, 26]], 3), pCort, { lumen: [pMarrow, 5.5], caps: false }));
    // tibia, fibula, patella (topogram / uzun tarama için)
    out.push(tube('tibia', smoothPath([[s * 84, 22, 1330, 24], [s * 82, 14, 1380, 17], [s * 80, 10, 1500, 12], [s * 80, 18, 1700, 14]], 3), pCort, { lumen: [pMarrow, 4] }));
    out.push(tube('fibula', [[s * 110, 34, 1350, 7], [s * 108, 34, 1500, 6], [s * 106, 36, 1700, 7]], pCort));
    out.push(ellipsoid('patella', { c: [s * 88, -30, 1295], r: [20, 9, 22] }, pCort));
  }
  return out;
}

export function sacrum(): Structure[] {
  const fat = props('fat', { label: 'epidural yağ' }), nerve = props('softTissue', { label: 'sakral sinir kökü' }), csf = props('csf', { label: 'beyin omurilik sıvısı (dural kese)' }), disc = props('disc', { label: 'sakral disk kalıntısı' });
  return [
    structure('sakrum', 763, 910, (z, o) => {
      const s = pelvisSlice(z);
      const c = sacralCanal(z);
      if (c) o.push({ shape: ell(0, c.y, c.rx + 1, c.ry + 1), p: fat });
      for (const f of sacralForamina) {
        const w = Math.sqrt(Math.max(0, 1 - ((z - f[0]) / 8) ** 2));
        if (w > 0) for (const k of [-1, 1]) o.push({ shape: ell(k * 21, (c?.y ?? f[2] + 24) - 6, 7 * w, 8 * w), p: fat });
      }
      put(o, s?.sac ?? null, 0, pCort);
      put(o, s?.sac ?? null, 1.2, pTrab);
      if (Math.abs(z - 796) < 1.6) o.push({ shape: ell(0, 57, 15, 5), p: disc });
      if (c && z < 826) o.push({ shape: ell(0, c.y - 0.6, (c.rx - 3) * (1 - 0.5 * smooth(785, 826, z)), c.ry - 1.6), p: csf });
      for (const f of sacralForamina) if (Math.abs(z - f[0] - 1) < 6) for (const k of [-1, 1]) o.push({ shape: ell(k * f[1], f[2] + 3, 2.6, 2.6), p: nerve });
    }),
  ];
}

export function pelvicOrgans(): Structure[] {
  const out: Structure[] = [];
  out.push(ellipsoid('mesane duvarı', { c: [0, -22, 856], r: [43, 31, 32] }, props('bowelWall', { comp: 'bowelWall' })));
  out.push(ellipsoid('mesane', { c: [0, -22, 856], r: [40, 28, 29] }, props('urine')));
  // geç fazda yoğun kontrastın bağımlı (posterior) kısımda tabakalaşması
  out.push(ellipsoid('mesane kontrast tabakası', { c: [0, -22, 856], r: [40, 28, 29] }, props('urine', { comp: 'bladderLayer' }), [{ nx: 0, ny: -1, d: 14 }]));
  out.push(ellipsoid('prostat', { c: [0, -10, 898], r: [20, 15, 16] }, props('prostate', { comp: 'prostate', tex: { kind: 'noise', amp: 0.02, scale: 3, seed: 95 } })));
  out.push(ellipsoid('prostat kalsifikasyonu', { c: [3, -8, 895], r: [1.5, 1.5, 1.5] }, props('cartilageCalc')));
  for (const s of [-1, 1]) {
    out.push(tube('seminal vezikül', smoothPath([[s * 3, 9, 884, 3], [s * 10, 12, 879, 5], [s * 20, 14, 873, 5.4], [s * 29, 15, 868, 4]]), props('water', { tex: { kind: 'noise', amp: 0.03, scale: 2.4, seed: 96 } })));
    out.push(tube('spermatik kord', smoothPath([[s * 56, -56, 862, 5], [s * 38, -69, 888, 6], [s * 27, -67, 912, 5]]), props('fatDirty')));
    out.push(tube('spermatik kord', smoothPath([[s * 56, -55, 862, 1.4], [s * 38, -68, 888, 1.8], [s * 27, -66, 912, 1.8]]), props('softTissue', { label: 'spermatik kord' })));
  }
  return out;
}

export function pelvis(cfg: PhantomConfig): Structure[] {
  return [...pelvicOrgans(), ...pelvisBones(cfg)];
}
