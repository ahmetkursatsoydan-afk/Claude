/**
 * Motorize hasta masası: zemin kaidesi, iç içe geçen kaldırma kolonu, sabit taşıyıcı,
 * kayan karbon fiber beşik, minder ve değişebilen baş/kol desteği.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CRADLE_FOOT_Z_P, CRADLE_HEAD_Z_P, TABLE_BASE_Z } from './dims';
import { carbonTexture, mattressTexture } from './textures';
import { withLasers } from './lasers';

export interface TableParts {
  group: THREE.Group;
  /** yükseklikle boyu değişen kolon parçaları */
  setHeight: (h: number) => void;
  cradle: THREE.Group;
  /** kollar yukarıda: geniş kol desteği; aşağıda: dar baş tutucu */
  setHeadRest: (arms: 'up' | 'down') => void;
}

const rbox = (w: number, h: number, d: number, r = 0.02, seg = 4) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

export function buildTable(): TableParts {
  const group = new THREE.Group();
  group.name = 'table';
  const shell = new THREE.MeshPhysicalMaterial({ color: '#e3e7e7', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const pearl = new THREE.MeshPhysicalMaterial({ color: '#c3cdd0', roughness: 0.42, clearcoat: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: '#353e43', roughness: 0.6, metalness: 0.15 });
  const add = (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    p.add(o);
    return o;
  };
  // kaide
  add(group, rbox(0.56, 0.1, 1.36, 0.045, 6), shell, 0, 0.06, TABLE_BASE_Z + 0.02);
  add(group, rbox(0.5, 0.04, 1.28, 0.01), dark, 0, 0.02, TABLE_BASE_Z + 0.02);
  // kaldırma kolonu: üç iç içe kutu, yükseklikle açılır
  const cols = [
    add(group, rbox(0.4, 1, 0.82, 0.03), shell, 0, 0, TABLE_BASE_Z),
    add(group, rbox(0.37, 1, 0.77, 0.03), pearl, 0, 0, TABLE_BASE_Z),
    add(group, rbox(0.34, 1, 0.72, 0.03), shell, 0, 0, TABLE_BASE_Z),
  ];
  // sabit taşıyıcı: beşikten dar, böylece sarkan battaniye serbest kalır
  const support = new THREE.Group();
  add(support, rbox(0.385, 0.075, 2.0, 0.03, 5), shell, 0, -0.098, TABLE_BASE_Z - 0.16);
  add(support, rbox(0.34, 0.014, 1.98, 0.005), dark, 0, -0.055, TABLE_BASE_Z - 0.16);
  group.add(support);

  // kayan beşik (yerel z: hasta z/1000)
  const cradle = new THREE.Group();
  const ct = carbonTexture();
  ct.repeat.set(26, 26);
  const carbon = withLasers(new THREE.MeshPhysicalMaterial({ map: ct, roughness: 0.4, clearcoat: 0.9, clearcoatRoughness: 0.14, metalness: 0.05 }));
  const len = (CRADLE_FOOT_Z_P - 120) / 1000;
  const w = 0.436;
  const profile = (hw: number, top: number, sag: number, t: number) => {
    const s = new THREE.Shape();
    s.moveTo(-hw, top);
    s.bezierCurveTo(-hw * 0.7, top - sag, hw * 0.7, top - sag, hw, top);
    s.quadraticCurveTo(hw + 0.006, top - t * 0.5, hw - 0.004, top - t);
    s.bezierCurveTo(hw * 0.7, top - sag - t, -hw * 0.7, top - sag - t, -hw + 0.004, top - t);
    s.quadraticCurveTo(-hw - 0.006, top - t * 0.5, -hw, top);
    return s;
  };
  add(cradle, new THREE.ExtrudeGeometry(profile(w / 2, 0.003, 0.004, 0.022), { depth: len, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 24 }), carbon, 0, 0, 0.12);

  // baş tutucu: fantomdaki U kesitin aynısı (kollar aşağıdayken)
  const cup = new THREE.Group();
  const cs = new THREE.Shape();
  const uArc = (rx: number, ry: number, rev: boolean) => {
    // süperelips |x/rx|^2,2 + |(y−30)/ry|^2,2 = 1, y ≥ 64
    const t0 = Math.asin(Math.pow(34 / ry, 1.1)), out: [number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const t = t0 + ((Math.PI - 2 * t0) * i) / 40, c = Math.cos(t);
      out.push([(Math.sign(c) * Math.pow(Math.abs(c), 2 / 2.2) * rx) / 1000, (134 - Math.pow(Math.sin(t), 2 / 2.2) * ry) / 1000]);
    }
    return rev ? out.reverse() : out;
  };
  [...uArc(105, 120.5, false), ...uArc(99.5, 115.5, true)].forEach(([x, y], i) => (i ? cs.lineTo(x, y) : cs.moveTo(x, y)));
  cs.closePath();
  add(cup, new THREE.ExtrudeGeometry(cs, { depth: 0.31, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 28 }), carbon, 0, 0, -0.092);
  add(cup, rbox(0.17, 0.016, 0.34, 0.006), carbon, 0, 0.004, 0.09);
  cradle.add(cup);
  // kol desteği: geniş tabla (kollar yukarıdayken)
  const board = new THREE.Group();
  add(board, rbox(0.43, 0.012, 0.58, 0.005), carbon, 0, 0.01, -0.158);
  add(board, rbox(0.3, 0.012, 0.3, 0.005), carbon, 0, -0.004, 0.12);
  cradle.add(board);

  // minder
  const mat = withLasers(new THREE.MeshPhysicalMaterial({ map: mattressTexture(), roughness: 0.62, clearcoat: 0.08 }));
  const mg = rbox(0.418, 0.04, len - 0.05, 0.014, 4);
  add(cradle, mg, mat, 0, 0.02, 0.125 + len / 2);
  group.add(cradle);
  void CRADLE_HEAD_Z_P;
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
  });
  return {
    group,
    cradle,
    setHeight: (h) => {
      support.position.y = h;
      const top = h - 0.12, bot = 0.09, seg = 0.3;
      cols.forEach((c, i) => {
        // en alttaki sabit, üstekiler yukarı çıkar
        const y1 = Math.min(top, bot + seg + (i * Math.max(0, top - bot - seg)) / 2), y0 = Math.max(bot, y1 - seg - 0.02);
        c.scale.y = Math.max(0.02, y1 - y0);
        c.position.y = (y0 + y1) / 2;
      });
    },
    setHeadRest: (arms) => {
      cup.visible = arms === 'down';
      board.visible = arms === 'up';
    },
  };
}
