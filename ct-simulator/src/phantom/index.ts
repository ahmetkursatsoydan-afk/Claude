/**
 * Sentetik tam vücut (verteks → ayak) BT fantomunun montajı.
 * Yapılar ressam algoritması sırasıyla eklenir (sonraki, öncekinin üzerine çizer).
 *
 * ÖNEMLİ: Bu fantom gerçek hasta verisi DEĞİLDİR; eğitim amaçlı, analitik/prosedürel
 * olarak üretilmiş yaklaşık bir anatomik modeldir.
 */
import { PhantomModel } from './raster';
import type { EllShape, Paint, PhantomConfig, Shape2D, Structure } from './types';
import { HABITUS_FAT, habitusShift, torsoAt, type TorsoLayers } from './anatomy/common';
import { ell } from './primitives';
import { arms, bodyWall, fissures, diaphragm, legs } from './anatomy/body';
import { spine } from './anatomy/spine';
import { airways, esophagus, greatVessels, heart, lungTrees, lymphNodes, thoraxBones } from './anatomy/thorax';
import { abdomen, kidneys, retroperitoneum } from './anatomy/abdomen';
import { bowel } from './anatomy/bowel';
import { pelvis, sacrum } from './anatomy/pelvis';
import { head } from './anatomy/head';
import { neck } from './anatomy/neck';
import { table } from './anatomy/table';
import { implants } from './anatomy/implants';

/** Solunumla hareket eden yapılar için katsayı ata. */
function moving(list: Structure[], k: number): Structure[] {
  for (const s of list) s.motion = k;
  return list;
}

function shifted(sh: Shape2D, dy: number): Shape2D {
  if (sh.k === 1) return { ...sh, y0: sh.y0 + dy, y1: sh.y1 + dy };
  if (sh.k === 2) return { ...sh, cy: sh.cy + dy };
  if (sh.k === 3) return { ...sh, y0: sh.y0 + dy };
  return sh.by0 === undefined ? { ...sh, cy: sh.cy + dy } : { ...sh, cy: sh.cy + dy, by0: sh.by0 + dy, by1: sh.by1! + dy };
}

/**
 * Gövde içi yapıları vücut yapısına uydurur: kalın sırt yağında iç organlar gövdeyle birlikte
 * öne kayar; `layer` verilirse yapı o katmanın (kas/boşluk/deri altı) dışına taşamaz.
 */
function fit(list: Structure[], cfg: PhantomConfig, layer?: (L: TorsoLayers, z: number) => EllShape): Structure[] {
  const k = HABITUS_FAT[cfg.habitus];
  return list.map((s) => {
    const buf: Paint[] = [];
    return {
      ...s,
      emit(z: number, out: Paint[]) {
        const L = torsoAt(z, k);
        if (!L) return s.emit(z, out);
        const dy = habitusShift(z, k);
        const w = layer ? layer(L, z) : undefined;
        buf.length = 0;
        s.emit(z, buf);
        for (const p of buf) {
          const q: Paint = dy ? { ...p, shape: shifted(p.shape, dy) } : p;
          const move = (c: NonNullable<Paint['clip']>) => c.map((h) => ({ ...h, d: h.d + h.ny * dy }));
          if (dy && p.clip) q.clip = move(p.clip);
          const moveAll = (l: NonNullable<Paint['group']>) => l.map((g) => ({ shape: shifted(g.shape, dy), clip: g.clip && move(g.clip) }));
          if (dy && p.group) q.group = moveAll(p.group);
          if (dy && p.hole) q.hole = moveAll(p.hole);
          if (dy && p.within) q.within = shifted(p.within, dy) as EllShape;
          if (dy && p.pick) q.pick = (x, y) => p.pick!(x, y - dy);
          if (dy && p.pickName) q.pickName = (x, y) => p.pickName!(x, y - dy);
          if (w && !q.within) out.push({ ...q, within: w });
          else out.push(q);
        }
      },
    };
  });
}
const toEll = (e: TorsoLayers['skin'], grow = 0) => ell(e.cx, e.cy, e.rx + grow, e.ry + grow, 0, e.n);
const inSkin = (L: TorsoLayers) => toEll(L.fat, -2);

export function buildPhantom(cfg: PhantomConfig): PhantomModel {
  const h = head(cfg);
  const s: Structure[] = [
    ...table(),
    ...arms(cfg, 'soft'),
    ...legs(cfg),
    ...h.soft,
    ...fit(bodyWall(cfg), cfg),
    ...moving(fit(fissures(), cfg), 0.6),
    ...moving(fit(lungTrees(cfg), cfg), 0.6),
    ...moving(fit(diaphragm(cfg), cfg), 1),
    ...fit(neck(), cfg, inSkin),
    ...moving(fit(retroperitoneum(), cfg), 0.7),
    ...moving(fit(kidneys(), cfg), 0.7),
    ...moving(fit(bowel(), cfg), 0.6),
    ...moving(fit(abdomen(cfg), cfg), 1),
    ...fit(pelvis(cfg), cfg),
    ...moving(fit(heart(), cfg), 0.3),
    ...fit(greatVessels(cfg), cfg),
    ...fit(airways(), cfg),
    ...fit(esophagus(), cfg),
    ...fit(lymphNodes(), cfg),
    ...arms(cfg, 'bone'),
    ...fit(thoraxBones(cfg), cfg),
    ...fit([...sacrum(), ...spine()], cfg),
    ...h.bone,
    ...h.brain,
    ...h.face,
    ...fit(implants(cfg), cfg),
  ];
  const model = new PhantomModel(s);
  model.organic = true;
  return model;
}

export * from './types';
