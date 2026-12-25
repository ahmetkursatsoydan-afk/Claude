/**
 * Tarama odası: vinil zemin, boyalı duvarlar, asma tavanda ışık ve gökyüzü panelleri, kumanda
 * odası penceresi, dolap–lavabo hattı, kurşunlu kapı, önlük askısı, kontrast enjektörü.
 * Köşe ve temas gölgeleri dokulara işlenir (ek gölgelendirici geçişi gerekmez).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ceilingTexture, contactTexture, floorTexture, screenTexture, signTexture, skyTexture, wallTexture } from './textures';
import scoutUrl from '../easy/scout.jpg';

export interface RoomParts {
  group: THREE.Group;
  lampMat: THREE.MeshStandardMaterial;
  injector: THREE.Group;
}

export const ROOM = { x0: -4.2, x1: 4.2, z0: -3.2, z1: 6.4, h: 2.9 };
const CX = (ROOM.x0 + ROOM.x1) / 2, CZ = (ROOM.z0 + ROOM.z1) / 2;
/** Tavan ışık panelleri [x, z] (0,6 × 1,2 m) */
const PANELS: [number, number][] = [-1.8, 1.8].flatMap((x) => [-2, 0.4, 2.8, 5.2].map((z): [number, number] => [x, z]));
/** Gökyüzü paneli: masanın üstünde */
const SKY = { x: 0, z: 1.6, w: 1.8, d: 1.2 };
/** Kumanda odası penceresi (x0 duvarı) */
const WIN = { z: 2.35, w: 2.5, h: 1.05, y: 1.5 };

const rbox = (w: number, h: number, d: number, r = 0.01, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

/** Yansıma ve ortam ışığı için sadeleştirilmiş oda (merkez: hastanın üstü). */
export function buildEnvironment(): THREE.Scene {
  const s = new THREE.Scene();
  const c = new THREE.Vector3(0, 1.3, 1.2);
  const basic = (v: number, tint = '#ffffff') => {
    const m = new THREE.MeshBasicMaterial({ color: tint, side: THREE.DoubleSide });
    m.color.multiplyScalar(v);
    return m;
  };
  const plane = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, rx: number, ry: number) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    o.position.set(x, y, z).sub(c);
    o.rotation.set(rx, ry, 0);
    s.add(o);
  };
  const W = ROOM.x1 - ROOM.x0, D = ROOM.z1 - ROOM.z0;
  plane(W, D, basic(0.24, '#d6d8d0'), CX, 0, CZ, Math.PI / 2, 0);
  plane(W, D, basic(0.42, '#fbfbf8'), CX, ROOM.h, CZ, Math.PI / 2, 0);
  plane(W, ROOM.h, basic(0.34, '#a9c4bc'), CX, ROOM.h / 2, ROOM.z0, 0, 0);
  plane(W, ROOM.h, basic(0.42, '#f3f1ea'), CX, ROOM.h / 2, ROOM.z1, 0, 0);
  plane(D, ROOM.h, basic(0.42, '#f3f1ea'), ROOM.x0, ROOM.h / 2, CZ, 0, Math.PI / 2);
  plane(D, ROOM.h, basic(0.4, '#f3f1ea'), ROOM.x1, ROOM.h / 2, CZ, 0, Math.PI / 2);
  plane(WIN.w, WIN.h, basic(0.06, '#9fc0d8'), ROOM.x0 + 0.02, WIN.y, WIN.z, 0, Math.PI / 2);
  for (const [x, z] of PANELS) plane(0.56, 1.16, basic(15, '#fff6ea'), x, ROOM.h - 0.01, z, Math.PI / 2, 0);
  plane(SKY.w, SKY.d, basic(4.2, '#a8d2f2'), SKY.x, ROOM.h - 0.01, SKY.z, Math.PI / 2, 0);
  return s;
}

export function buildRoom(): RoomParts {
  const g = new THREE.Group();
  g.name = 'room';
  const W = ROOM.x1 - ROOM.x0, D = ROOM.z1 - ROOM.z0, HH = ROOM.h;
  const std = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g, shadow = true) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = shadow;
    parent.add(o);
    return o;
  };

  // ---- zemin ----
  const ft = floorTexture();
  const floor = add(new THREE.PlaneGeometry(W, D), new THREE.MeshPhysicalMaterial({ map: ft.map, roughnessMap: ft.rough, roughness: 0.95, clearcoat: 0.22, clearcoatRoughness: 0.34 }), CX, 0, CZ);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const contact = add(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshBasicMaterial({
      map: contactTexture(ROOM.x0, ROOM.z0, W, D, [
        [0, 0, 1.75, 0.86, 0.17, 0.62],
        [0, 0, 1.5, 0.68, 0.04, 0.9],
        [0, 2.17, 0.62, 1.44, 0.12, 0.5],
        [0, 2.17, 0.54, 1.34, 0.03, 0.85],
        [ROOM.x0 + 0.3, -1.3, 0.62, 3.7, 0.07, 0.75],
        [ROOM.x1 - 0.25, 3.3, 0.5, 1.9, 0.07, 0.7],
      ]),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    CX,
    0.002,
    CZ,
    g,
    false,
  );
  contact.rotation.x = -Math.PI / 2;

  // ---- tavan ----
  const ct = ceilingTexture(W / 0.6, D / 0.6);
  ct.offset.set(0.5, 0);
  const ceil = add(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map: ct, color: '#c3c6c4' }), CX, HH, CZ, g, false);
  ceil.rotation.x = Math.PI / 2;
  const glow = new THREE.MeshBasicMaterial({ color: '#fffdf8' });
  glow.color.multiplyScalar(1.5);
  const trim = std('#cfd3d3', 0.5);
  for (const [x, z] of PANELS) {
    add(new THREE.BoxGeometry(0.6, 0.012, 1.2), trim, x, HH - 0.004, z, g, false);
    const p = add(new THREE.PlaneGeometry(0.55, 1.15), glow, x, HH - 0.012, z, g, false);
    p.rotation.x = Math.PI / 2;
  }
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture() });
  skyMat.color.multiplyScalar(1.06);
  add(new THREE.BoxGeometry(SKY.w + 0.05, 0.014, SKY.d + 0.05), trim, SKY.x, HH - 0.004, SKY.z, g, false);
  const sky = add(new THREE.PlaneGeometry(SKY.w, SKY.d), skyMat, SKY.x, HH - 0.013, SKY.z, g, false);
  sky.rotation.x = Math.PI / 2;

  // ---- duvarlar ----
  const wall = (color: string, w: number) => new THREE.MeshStandardMaterial({ map: wallTexture(color, w, HH), roughness: 0.86 });
  const cream = '#d9d8cf', sage = '#8fa9a1';
  const rail = std('#b79a78', 0.5), railTrim = std('#8e979a', 0.4, 0.5), skirt = std('#5e686b', 0.6);
  const side = (w: number, m: THREE.Material, x: number, z: number, ry: number, railOk = true) => {
    const p = add(new THREE.PlaneGeometry(w, HH), m, x, HH / 2, z);
    p.rotation.y = ry;
    p.castShadow = false;
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = ry;
    g.add(grp);
    add(rbox(w, 0.11, 0.02, 0.008), skirt, 0, 0.055, 0.01, grp, false);
    if (railOk) {
      add(rbox(w - 0.04, 0.14, 0.022, 0.01), rail, 0, 0.88, 0.024, grp, false);
      add(rbox(w - 0.04, 0.012, 0.028, 0.004), railTrim, 0, 0.955, 0.024, grp, false);
    }
    return grp;
  };
  side(W, wall(sage, W), CX, ROOM.z0, 0);
  side(W, wall(cream, W), CX, ROOM.z1, Math.PI);
  side(D, wall(cream, D), ROOM.x1, CZ, -Math.PI / 2);

  // pencereli duvar (x0)
  {
    const sh = new THREE.Shape();
    sh.moveTo(-D / 2, -HH / 2);
    sh.lineTo(D / 2, -HH / 2);
    sh.lineTo(D / 2, HH / 2);
    sh.lineTo(-D / 2, HH / 2);
    sh.closePath();
    const h = new THREE.Path();
    const u0 = -(WIN.z - CZ) - WIN.w / 2, v0 = WIN.y - HH / 2 - WIN.h / 2;
    h.moveTo(u0, v0);
    h.lineTo(u0, v0 + WIN.h);
    h.lineTo(u0 + WIN.w, v0 + WIN.h);
    h.lineTo(u0 + WIN.w, v0);
    h.closePath();
    sh.holes.push(h);
    const geo = new THREE.ShapeGeometry(sh);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + D / 2) / D, (uv.getY(i) + HH / 2) / HH);
    const m = add(geo, wall(cream, D), ROOM.x0, HH / 2, CZ);
    m.rotation.y = Math.PI / 2;
    m.castShadow = false;
    add(rbox(0.02, 0.11, D, 0.008), skirt, ROOM.x0 + 0.01, 0.055, CZ, g, false);
    // pencere derinliği ve çerçeve
    const fr = std('#a9b1b3', 0.35, 0.6);
    const T = 0.05, dpt = 0.2;
    for (const [y, hh] of [[WIN.y + WIN.h / 2 - T / 2, T], [WIN.y - WIN.h / 2 + T / 2, T]]) add(rbox(dpt, hh, WIN.w, 0.006), fr, ROOM.x0 - dpt / 2 + 0.025, y, WIN.z);
    for (const s of [-1, 1]) add(rbox(dpt, WIN.h, T, 0.006), fr, ROOM.x0 - dpt / 2 + 0.025, WIN.y, WIN.z + s * (WIN.w / 2 - T / 2));
    const glass = add(new THREE.PlaneGeometry(WIN.w - 2 * T, WIN.h - 2 * T), new THREE.MeshPhysicalMaterial({ color: '#2c3a42', transparent: true, opacity: 0.16, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.03 }), ROOM.x0 - 0.05, WIN.y, WIN.z, g, false);
    glass.rotation.y = Math.PI / 2;
    controlRoom(g);
  }

  // ---- dolap hattı (x0 duvarı, pencerenin solunda) ----
  const cab = std('#d5d9d7', 0.5), top = new THREE.MeshPhysicalMaterial({ color: '#59666a', roughness: 0.35, clearcoat: 0.3 }), grip = std('#8f989b', 0.3, 0.8);
  const gap = std('#8a9292', 0.7);
  const run = new THREE.Group();
  run.position.set(ROOM.x0, 0, 0);
  g.add(run);
  const Z0 = -3.1, N = 6, CW = 0.6;
  add(new THREE.BoxGeometry(0.56, 0.1, N * CW), skirt, 0.28, 0.05, Z0 + (N * CW) / 2, run);
  add(new THREE.BoxGeometry(0.57, 0.74, N * CW), gap, 0.285, 0.47, Z0 + (N * CW) / 2, run);
  for (let i = 0; i < N; i++) {
    const z = Z0 + CW * (i + 0.5);
    if (i % 3 === 1) for (let d = 0; d < 3; d++) {
      add(rbox(0.02, 0.238, CW - 0.008, 0.004), cab, 0.58, 0.225 + d * 0.245, z, run);
      add(rbox(0.014, 0.012, 0.2, 0.004), grip, 0.6, 0.305 + d * 0.245, z, run);
    } else {
      add(rbox(0.02, 0.728, CW - 0.008, 0.004), cab, 0.58, 0.47, z, run);
      add(rbox(0.014, 0.18, 0.012, 0.004), grip, 0.6, 0.7, z + (i % 2 ? -0.24 : 0.24), run);
    }
  }
  add(rbox(0.63, 0.035, N * CW + 0.02, 0.006), top, 0.315, 0.858, Z0 + (N * CW) / 2, run);
  add(rbox(0.014, 0.1, N * CW, 0.004), top, 0.007, 0.92, Z0 + (N * CW) / 2, run);
  for (let i = 0; i < 4; i++) {
    const z = Z0 + CW * (i + 0.5);
    add(new THREE.BoxGeometry(0.3, 0.7, CW), gap, 0.15, 1.93, z, run);
    add(rbox(0.018, 0.69, CW - 0.008, 0.004), cab, 0.31, 1.93, z, run);
    add(rbox(0.014, 0.14, 0.012, 0.004), grip, 0.326, 1.68, z + (i % 2 ? -0.24 : 0.24), run);
  }
  // lavabo ve batarya
  add(rbox(0.4, 0.012, 0.5, 0.004), std('#c5cbcd', 0.25, 0.85), 0.32, 0.873, Z0 + 0.95, run);
  add(rbox(0.33, 0.012, 0.42, 0.004), std('#6b7477', 0.35, 0.8), 0.32, 0.8765, Z0 + 0.95, run);
  const tap = new THREE.CatmullRomCurve3([[0.09, 0.875, 0], [0.09, 1.08, 0], [0.13, 1.15, 0], [0.22, 1.15, 0], [0.26, 1.09, 0]].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
  add(new THREE.TubeGeometry(tap, 32, 0.011, 12), std('#d3d8da', 0.2, 0.95), 0, 0, Z0 + 0.95, run);
  // tezgah üstü: eldiven kutuları, şişeler, havlular, tıbbi atık kutusu
  for (const [i, c] of ['#6f8fb3', '#8a78a8', '#6fa58e'].entries()) {
    add(rbox(0.09, 0.12, 0.24, 0.006), std(c, 0.7), 0.06, 1.28 + i * 0.13, Z0 + 2.75, run);
    add(rbox(0.004, 0.03, 0.12, 0.002), std('#e8edf0', 0.8), 0.107, 1.28 + i * 0.13, Z0 + 2.75, run);
  }
  for (const [z, c, r, hh] of [[1.72, '#e9ecec', 0.034, 0.17], [1.83, '#dfe9ef', 0.03, 0.15], [1.95, '#6d4b2f', 0.028, 0.13]] as [number, string, number, number][]) {
    add(new THREE.CylinderGeometry(r, r, hh, 24), std(c, 0.4), 0.16, 0.876 + hh / 2, Z0 + z, run);
    add(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.04, 16), std('#3b7fa8', 0.5), 0.16, 0.89 + hh, Z0 + z, run);
  }
  for (let i = 0; i < 4; i++) add(rbox(0.32, 0.055, 0.4, 0.024, 4), std(['#e8ebea', '#dfe6e4', '#9dbdb8', '#e8ebea'][i], 0.95), 0.27, 0.905 + i * 0.055, Z0 + 3.15, run);
  add(rbox(0.14, 0.2, 0.15, 0.012), std('#e0ad1a', 0.5), 0.16, 0.978, Z0 + 2.3, run);
  add(rbox(0.142, 0.03, 0.152, 0.006), std('#a81e1a', 0.5), 0.16, 1.085, Z0 + 2.3, run);

  // ---- arka duvar: saat, gaz paneli, askı ----
  const clock = add(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 48), std('#f2f4f3', 0.5), -2.5, 2.28, ROOM.z0 + 0.02, g, false);
  clock.rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.15, 0.011, 12, 60), std('#3c4649', 0.4), -2.5, 2.28, ROOM.z0 + 0.035, g, false);
  for (const [l, a, w] of [[0.08, 0.9, 0.012], [0.115, -1.1, 0.008]]) {
    const hnd = add(new THREE.BoxGeometry(w, l, 0.004), std('#232b2e', 0.5), -2.5 + (Math.sin(a) * l) / 2, 2.28 + (Math.cos(a) * l) / 2, ROOM.z0 + 0.04, g, false);
    hnd.rotation.z = -a;
  }
  add(rbox(0.9, 0.16, 0.05, 0.012), std('#e3e6e4', 0.5), 2.35, 1.38, ROOM.z0 + 0.026, g, false);
  for (const [i, c] of ['#e9eeee', '#2a2f31', '#d8b01e', '#3a6fb0'].entries()) {
    const o = add(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 28), std(c, 0.4), 2.05 + i * 0.2, 1.38, ROOM.z0 + 0.06, g, false);
    o.rotation.x = Math.PI / 2;
  }

  // ---- karşı duvar (x1): önlük askısı, konumlandırma süngerleri ----
  const bar = add(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 16), std('#aab2b5', 0.3, 0.85), ROOM.x1 - 0.16, 1.72, 0.9);
  bar.rotation.x = Math.PI / 2;
  for (const [i, c] of ['#28527c', '#5d3f78', '#2c6b57', '#7a2f3a'].entries()) {
    const s = new THREE.Shape();
    s.moveTo(-0.24, -0.5);
    s.quadraticCurveTo(0, -0.54, 0.24, -0.5);
    s.quadraticCurveTo(0.22, 0, 0.25, 0.28);
    s.quadraticCurveTo(0.16, 0.34, 0.15, 0.47);
    s.lineTo(0.08, 0.49);
    s.quadraticCurveTo(0, 0.38, -0.08, 0.49);
    s.lineTo(-0.15, 0.47);
    s.quadraticCurveTo(-0.16, 0.34, -0.25, 0.28);
    s.quadraticCurveTo(-0.22, 0, -0.24, -0.5);
    const a = add(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 }), std(c, 0.8), ROOM.x1 - 0.17, 1.22, 0.35 + i * 0.34);
    a.rotation.y = -Math.PI / 2 + 0.9;
  }
  const shelf = std('#cdd3d2', 0.5);
  add(rbox(0.46, 1.5, 0.03, 0.006), shelf, ROOM.x1 - 0.25, 0.75, 2.38);
  add(rbox(0.46, 1.5, 0.03, 0.006), shelf, ROOM.x1 - 0.25, 0.75, 4.22);
  for (const y of [0.08, 0.55, 1.02, 1.49]) add(rbox(0.46, 0.025, 1.84, 0.006), shelf, ROOM.x1 - 0.25, y, 3.3);
  const foam = ['#3f6f8f', '#54616a', '#7d9aa0', '#3f6f8f'];
  for (let i = 0; i < 6; i++) {
    const w = new THREE.Shape();
    w.moveTo(-0.13, 0);
    w.lineTo(0.13, 0);
    w.lineTo(-0.13, 0.13 + (i % 3) * 0.05);
    w.closePath();
    add(new THREE.ExtrudeGeometry(w, { depth: 0.3, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 }), std(foam[i % 4], 0.95), ROOM.x1 - 0.25, 0.58 + (i > 2 ? 0.47 : 0), 2.55 + (i % 3) * 0.55);
  }

  // ---- kapı, ışınlama lambası, uyarı levhası (z1) ----
  add(rbox(1.42, 2.22, 0.1, 0.01), std('#9aa3a5', 0.4, 0.5), 2.5, 1.11, ROOM.z1 - 0.02);
  add(rbox(1.3, 2.12, 0.05, 0.008), std('#7f979a', 0.5), 2.5, 1.06, ROOM.z1 - 0.07);
  add(rbox(0.2, 0.62, 0.012, 0.01), new THREE.MeshPhysicalMaterial({ color: '#1c272c', roughness: 0.08, clearcoat: 1 }), 2.78, 1.5, ROOM.z1 - 0.1);
  add(rbox(0.028, 0.34, 0.05, 0.01), std('#c9cfd1', 0.25, 0.9), 1.98, 1.05, ROOM.z1 - 0.12);
  const lampMat = new THREE.MeshStandardMaterial({ color: '#661010', emissive: '#ff2a1a', emissiveIntensity: 0.0 });
  add(rbox(0.62, 0.17, 0.07, 0.014), lampMat, 2.5, 2.42, ROOM.z1 - 0.04);
  const lab = add(new THREE.PlaneGeometry(0.56, 0.12), new THREE.MeshBasicMaterial({ map: signTexture(['IŞINLAMA VAR'], '#3a0606', '#ffb0a0', false), transparent: true, opacity: 0.9 }), 2.5, 2.42, ROOM.z1 - 0.077, g, false);
  lab.rotation.y = Math.PI;
  const sign = add(new THREE.PlaneGeometry(0.42, 0.315), new THREE.MeshStandardMaterial({ map: signTexture(['RADYASYON', 'KONTROLLÜ ALAN']), roughness: 0.6 }), 0.95, 1.62, ROOM.z1 - 0.012, g, false);
  sign.rotation.y = Math.PI;

  const injector = buildInjector();
  injector.position.set(-0.86, 0, 1.75);
  injector.rotation.y = 0.5;
  injector.visible = false;
  g.add(injector);
  return { group: g, lampMat, injector };
}

/** Pencerenin arkasındaki kumanda odası */
function controlRoom(g: THREE.Group) {
  const x = ROOM.x0, wz = WIN.z;
  const bg = new THREE.BoxGeometry(2.4, ROOM.h, 4.2), bm = new THREE.MeshStandardMaterial({ color: '#5a676c', roughness: 0.9, side: THREE.BackSide, emissive: '#1c262b', emissiveIntensity: 0.5 });
  // odaya bakan yüz açık (pencereden iki yönde de görülebilsin)
  bg.groups.shift();
  const box = new THREE.Mesh(bg, Array(6).fill(bm));
  box.position.set(x - 1.28, ROOM.h / 2, wz);
  g.add(box);
  const l = new THREE.PointLight('#bcd3e6', 1.6, 4, 1.8);
  l.position.set(x - 1.2, 2.5, wz);
  g.add(l);
  const dark = new THREE.MeshStandardMaterial({ color: '#20272b', roughness: 0.6 });
  const desk = new THREE.Mesh(new RoundedBoxGeometry(0.75, 0.04, 2.9, 2, 0.01), new THREE.MeshStandardMaterial({ color: '#8d7c67', roughness: 0.6 }));
  desk.position.set(x - 0.6, 0.86, wz);
  g.add(desk);
  const img = new Image();
  const draws: (() => void)[] = [];
  for (let i = 0; i < 3; i++) {
    const s = screenTexture((c, w, h) => {
      c.fillStyle = '#0b1215';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#17242a';
      c.fillRect(0, 0, w, 26);
      c.fillRect(w - 120, 26, 120, h);
      c.fillStyle = '#5f7b84';
      for (let k = 0; k < 7; k++) c.fillRect(w - 106, 48 + k * 34, 60 + ((k * 37) % 40), 9);
      if (img.complete && img.naturalWidth) {
        if (i === 1) c.drawImage(img, 0, 90, 440, 440, 40, 30, 320, 284);
        else c.drawImage(img, 60, i ? 380 : 20, 320, 320, 60, 40, 270, 264);
      }
    });
    draws.push(s.redraw);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.362), new THREE.MeshBasicMaterial({ map: s.texture }));
    m.position.set(x - 0.86, 1.22, wz + (i - 1) * 0.66);
    m.rotation.y = Math.PI / 2 + Math.PI;
    g.add(m);
    // operatöre bakan ekranların arkası görünür
    const b = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.39, 0.61, 2, 0.01), dark);
    b.position.set(x - 0.84, 1.22, wz + (i - 1) * 0.66);
    g.add(b);
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.06), dark);
    st.position.set(x - 0.82, 0.96, wz + (i - 1) * 0.66);
    g.add(st);
  }
  img.onload = () => draws.forEach((d) => d());
  img.src = scoutUrl;
  // arka duvarda büyük görüntü ekranı (odadan görünür)
  const wallScr = screenTexture(
    (c, w, h) => {
      c.fillStyle = '#0a1012';
      c.fillRect(0, 0, w, h);
      if (img.complete && img.naturalWidth) {
        c.drawImage(img, 20, 130, 400, 400, 20, 20, h - 40, h - 40);
        c.drawImage(img, 90, 0, 260, 260, h, 20, (h - 60) / 2, (h - 60) / 2);
        c.drawImage(img, 60, 520, 320, 320, h, h / 2 + 10, (h - 60) / 2, (h - 60) / 2);
      }
    },
    640,
    400,
  );
  draws.push(wallScr.redraw);
  const big = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.78), new THREE.MeshBasicMaterial({ map: wallScr.texture }));
  big.position.set(x - 2.38, 1.62, wz + 0.2);
  big.rotation.y = Math.PI / 2;
  g.add(big);
}

/** Çift şırıngalı kontrast enjektörü */
function buildInjector(): THREE.Group {
  const inj = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = inj) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    p.add(o);
    return o;
  };
  const metal = new THREE.MeshStandardMaterial({ color: '#c3c9cc', metalness: 0.85, roughness: 0.28 });
  const white = new THREE.MeshPhysicalMaterial({ color: '#e6eaea', roughness: 0.4, clearcoat: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: '#3b4549', roughness: 0.6 });
  add(new THREE.CylinderGeometry(0.02, 0.024, 1.16, 24), metal, 0, 0.66, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = add(rbox(0.3, 0.03, 0.045, 0.012), dark, Math.cos(a) * 0.15, 0.085, Math.sin(a) * 0.15);
    leg.rotation.y = -a;
    add(new THREE.SphereGeometry(0.032, 18, 12), dark, Math.cos(a) * 0.29, 0.034, Math.sin(a) * 0.29);
  }
  const head = new THREE.Group();
  head.position.set(0, 1.28, 0);
  head.rotation.x = 0.55;
  inj.add(head);
  add(rbox(0.2, 0.13, 0.3, 0.03, 5), white, 0, 0, -0.05, head);
  add(rbox(0.15, 0.004, 0.1, 0.002), new THREE.MeshBasicMaterial({ color: '#4fa7c9' }), 0, 0.067, -0.09, head);
  const fluid = [new THREE.MeshPhysicalMaterial({ color: '#d9c9a0', transparent: true, opacity: 0.75, roughness: 0.1 }), new THREE.MeshPhysicalMaterial({ color: '#dfeaf0', transparent: true, opacity: 0.6, roughness: 0.1 })];
  for (const [i, s] of [-1, 1].entries()) {
    const c = add(new THREE.CylinderGeometry(0.029, 0.029, 0.19, 28), fluid[i], s * 0.046, 0.005, 0.19, head);
    c.rotation.x = Math.PI / 2;
    const t = add(new THREE.CylinderGeometry(0.004, 0.02, 0.035, 20), fluid[i], s * 0.046, 0.005, 0.302, head);
    t.rotation.x = Math.PI / 2;
  }
  return inj;
}
