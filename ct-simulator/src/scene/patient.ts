/**
 * 3B hasta: BT fantomuyla aynı dış hatlardan arka planda üretilen beden, önlük ve battaniye.
 * Yerel koordinat: X = x/1000, Y = (164 − y)/1000 (masa beşiği üstü = 0), Z = z/1000.
 */
import * as THREE from 'three';
import type { PhantomConfig } from '../phantom/types';
import type { BodyParts, Part } from './body/build';
import BodyWorker from './body/body.worker?worker&inline';
import { skins } from './body/skins';

const cache = new Map<string, Promise<BodyParts>>();
const keyOf = (cfg: PhantomConfig) => `${cfg.habitus}|${cfg.arms}`;

/** Geometri arka planda hesaplanır; aynı duruş ikinci kez istenirse hazır döner. */
function geometry(cfg: PhantomConfig): Promise<BodyParts> {
  const k = keyOf(cfg);
  let p = cache.get(k);
  if (!p) {
    p = new Promise<BodyParts>((res, rej) => {
      const inline = () => import('./body/build').then((m) => res(m.buildBody(cfg)), rej);
      try {
        const w = new BodyWorker();
        w.onmessage = (e: MessageEvent<BodyParts>) => {
          res(e.data);
          w.terminate();
        };
        w.onerror = () => {
          w.terminate();
          void inline();
        };
        w.postMessage({ habitus: cfg.habitus, arms: cfg.arms, implant: cfg.implant });
      } catch {
        void inline();
      }
    });
    cache.set(k, p);
    p.catch(() => cache.delete(k));
  }
  return p;
}

function toMesh(p: Part, mat: THREE.Material, mirror = false): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3));
  const c = new Float32Array(p.ao.length * 3);
  for (let i = 0; i < p.ao.length; i++) {
    const r = p.root ? p.root[i] : 0;
    c[3 * i] = p.ao[i] * (1 - 0.72 * r);
    c[3 * i + 1] = p.ao[i] * (1 - 0.77 * r);
    c[3 * i + 2] = p.ao[i] * (1 - 0.79 * r);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
  g.setIndex(new THREE.BufferAttribute(p.idx, 1));
  const m = new THREE.Mesh(g, mat);
  if (mirror) m.scale.x = -1;
  m.castShadow = m.receiveShadow = true;
  return m;
}

export interface PatientModel {
  body: THREE.Group;
  /** destek süngeri ve minder gölgesi */
  support: THREE.Group;
}

export async function buildPatient(cfg: PhantomConfig): Promise<PatientModel> {
  const b = await geometry(cfg);
  const S = skins();
  const body = new THREE.Group(), support = new THREE.Group();
  body.name = 'patient';
  body.add(toMesh(b.head, S.face), toMesh(b.hair, S.hair), toMesh(b.gown, S.gown), toMesh(b.blanket, S.blanket), toMesh(b.cuff, S.cuff));
  for (const m of [false, true]) {
    body.add(toMesh(b.arm, S.skin, m));
    if (b.hand) body.add(toMesh(b.hand, S.skin, m));
  }
  support.add(toMesh(b.pad, S.pad));
  // minder üzerinde temas gölgesi
  const d = new Uint8Array(b.bed.w * b.bed.h * 4);
  for (let i = 0; i < b.bed.data.length; i++) d[4 * i + 3] = b.bed.data[i];
  const t = new THREE.DataTexture(d, b.bed.w, b.bed.h);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 1.96), new THREE.MeshBasicMaterial({ map: t, color: '#0a1016', transparent: true, opacity: 0.75, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2;
  sh.scale.y = -1;
  (sh.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
  sh.position.set(0, 0.0407, 1.08);
  body.add(sh);
  return { body, support };
}
