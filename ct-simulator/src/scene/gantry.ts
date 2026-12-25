/**
 * Gantri: huni biçimli açıklığı olan gövde, ışık halkası, dokunmatik paneller ve nefes ekranı;
 * içinde dönen kısım (rotor): X-ışını tüpü, kolimatör, yüksek gerilim jeneratörü, soğutucu,
 * eğri dedektör dizisi, veri toplama kartları ve kablolar; X-ışını yelpazesi (görselleştirme).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DETECTOR_R, FAN_HALF_ANGLE, GANTRY_FRONT_Z, H_ISO, SOURCE_R } from './dims';
import { detectorTexture, screenTexture } from './textures';
import { withLasers } from './lasers';

export interface GantryParts {
  group: THREE.Group;
  rotor: THREE.Group;
  /** kapakları cam gibi saydam göster / normale döndür */
  setCutaway: (on: boolean) => void;
  led: THREE.MeshStandardMaterial;
  fan: THREE.Mesh;
  fanMat: THREE.ShaderMaterial;
  fanGlow: THREE.Object3D;
  /** dedektörün ışınlama sırasında parlayan yüzü */
  detGlow: THREE.MeshBasicMaterial;
  display: { setInfo: (o: { height: number; pos: number; status: string; color: string; hold: string }) => void };
}

const BORE = 0.42;
const W = 2.12, H = 1.94, CY = H_ISO + 0.02;

function rrect(w: number, h: number, r: number, cx = 0, cy = 0): THREE.Shape {
  const s = new THREE.Shape();
  const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2;
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x1, y1 - r);
  s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, y1);
  s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, y0 + r);
  s.absarc(x0 + r, y0 + r, r, Math.PI, 1.5 * Math.PI, false);
  return s;
}
/** Daire biçimli delik: uç noktası yinelenmez, pahta çentik oluşmaz. */
function ring(r: number, n = 128): THREE.Path {
  const p = new THREE.Path();
  p.setFromPoints(Array.from({ length: n }, (_, i) => new THREE.Vector2(Math.cos((-i / n) * 2 * Math.PI) * r, H_ISO + Math.sin((-i / n) * 2 * Math.PI) * r)));
  return p;
}
const rbox = (w: number, h: number, d: number, r = 0.012, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

/** Alt kısımlarda ortam karartması (zemine yakınlık) */
function groundShade<T extends THREE.Material>(m: T): T {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <project_vertex>', '#include <project_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.95, vWY));');
  };
  return m;
}

export function buildGantry(): GantryParts {
  const group = new THREE.Group();
  group.name = 'gantry';
  const covers = new THREE.Group();
  group.add(covers);
  const white = groundShade(new THREE.MeshPhysicalMaterial({ color: '#e9ecec', roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.3 }));
  const pearl = groundShade(new THREE.MeshPhysicalMaterial({ color: '#cfd8da', roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.22 }));
  const seam = new THREE.MeshStandardMaterial({ color: '#5d676c', roughness: 0.7 });
  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };

  // ön ve arka kapak; aralarında ince birleşim çizgisi
  const F = GANTRY_FRONT_Z, bev = 0.085, R_FLARE = 0.69;
  const shell = (depth: number) => {
    const s = rrect(W - 2 * bev, H - 2 * bev, 0.4, 0, CY);
    s.holes.push(ring(R_FLARE + bev));
    return toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 10, curveSegments: 40 }), 0.55);
  };
  const halfDepth = F - 0.006;
  const front = add(covers, shell(halfDepth - bev), white);
  front.geometry.translate(0, 0, 0.006);
  const rear = add(covers, shell(halfDepth - bev), white);
  rear.geometry.translate(0, 0, 0.006);
  rear.rotation.y = Math.PI;
  const bs = rrect(W - 0.02, H - 0.02, 0.475, 0, CY);
  bs.holes.push(ring(R_FLARE + 0.03));
  add(covers, new THREE.ExtrudeGeometry(bs, { depth: 0.03, bevelEnabled: false, curveSegments: 40 }), seam, 0, 0, -0.015);

  // huni: ön yüzden açıklığa yumuşak iniş
  const flare = (s: number) => {
    const pts: THREE.Vector2[] = [new THREE.Vector2(R_FLARE + 0.012, F - 0.05), new THREE.Vector2(R_FLARE + 0.004, F - 0.012), new THREE.Vector2(R_FLARE - 0.012, F + 0.004)];
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * (Math.PI / 2);
      pts.push(new THREE.Vector2(BORE + (R_FLARE - 0.026 - BORE) * (1 - Math.sin(a)), F + 0.006 - 0.2 * (1 - Math.cos(a))));
    }
    const g = new THREE.LatheGeometry(pts, 128);
    g.rotateX(Math.PI / 2);
    const m = add(covers, g, pearl, 0, H_ISO, 0);
    if (s < 0) m.rotation.y = Math.PI;
    return m;
  };
  flare(1);
  flare(-1);
  (pearl as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;

  // ışık halkası (ön kapakla huni arasında)
  const led = new THREE.MeshStandardMaterial({ color: '#0d2b33', emissive: '#58c7e6', emissiveIntensity: 1.4, roughness: 0.4 });
  add(covers, new THREE.TorusGeometry(R_FLARE + 0.004, 0.0055, 10, 180), led, 0, H_ISO, F + 0.004);

  // açıklığın iç yüzeyi: ortası gölgeli; tarama düzleminde koyu ışın penceresi
  const boreCv = document.createElement('canvas');
  boreCv.width = 4;
  boreCv.height = 256;
  const bg = boreCv.getContext('2d')!;
  const lg = bg.createLinearGradient(0, 0, 0, 256);
  for (const [t, c] of [[0, '#d3dbdd'], [0.25, '#b9c3c6'], [0.5, '#a3adb1'], [0.75, '#b9c3c6'], [1, '#d3dbdd']] as [number, string][]) lg.addColorStop(t, c);
  bg.fillStyle = lg;
  bg.fillRect(0, 0, 4, 256);
  bg.fillStyle = '#1a1f22';
  bg.fillRect(0, 118, 4, 20);
  bg.fillStyle = '#39444a';
  bg.fillRect(0, 116, 4, 2);
  bg.fillRect(0, 138, 4, 2);
  const boreTex = new THREE.CanvasTexture(boreCv);
  boreTex.colorSpace = THREE.SRGBColorSpace;
  const boreMat = withLasers(new THREE.MeshPhysicalMaterial({ map: boreTex, roughness: 0.42, clearcoat: 0.3, side: THREE.BackSide }));
  const bore = add(covers, new THREE.CylinderGeometry(BORE, BORE, 2 * (F - 0.19), 128, 1, true), boreMat, 0, H_ISO, 0);
  bore.rotation.x = Math.PI / 2;

  // kaide ve gölge boşluğu
  add(group, rbox(W * 0.72, 0.1, 0.72, 0.02), new THREE.MeshStandardMaterial({ color: '#3f484d', roughness: 0.7 }), 0, 0.05, 0);
  add(covers, rbox(W * 0.8, 0.09, 0.84, 0.03), pearl, 0, 0.095, 0);

  // ---------------- Paneller ----------------
  const info = { height: 0, pos: 0, status: 'Hazır', color: '#5fe0a0', hold: '' };
  const panel = screenTexture(
    (g, w, h) => {
      g.fillStyle = '#0a1114';
      g.fillRect(0, 0, w, h);
      g.textAlign = 'left';
      g.fillStyle = '#7f979d';
      g.font = '500 25px "Segoe UI", Arial, sans-serif';
      g.fillText('Masa yüksekliği', 30, 52);
      g.fillText('Masa konumu', 30, 158);
      g.fillStyle = '#f0f6f6';
      g.font = '600 58px "Segoe UI", Arial, sans-serif';
      g.fillText(info.height.toFixed(0), 28, 108);
      g.fillText(info.pos.toFixed(0), 28, 214);
      g.fillStyle = '#7f979d';
      g.font = '500 25px "Segoe UI", Arial, sans-serif';
      g.fillText('mm', w - 74, 108);
      g.fillText('mm', w - 74, 214);
      // tuşlar
      const key = (x: number, y: number, dx: number, dy: number, c = '#d8e4e5') => {
        g.strokeStyle = '#2f4147';
        g.lineWidth = 3;
        g.beginPath();
        g.roundRect(x - 40, y - 34, 80, 68, 14);
        g.stroke();
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(x + dx * 17, y + dy * 17);
        g.lineTo(x - dx * 11 - dy * 17, y - dy * 11 - dx * 17);
        g.lineTo(x - dx * 11 + dy * 17, y - dy * 11 + dx * 17);
        g.fill();
      };
      key(w / 2, 284, 0, -1);
      key(w / 2, 366, 0, 1);
      key(w / 2 - 88, 325, -1, 0);
      key(w / 2 + 88, 325, 1, 0);
      g.fillStyle = info.color;
      g.beginPath();
      g.arc(40, 440, 9, 0, 7);
      g.fill();
      g.font = '600 27px "Segoe UI", Arial, sans-serif';
      g.fillText(info.status, 62, 450);
    },
    320,
    480,
  );
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0b0f11', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const panelMat = new THREE.MeshBasicMaterial({ map: panel.texture, toneMapped: false });
  panelMat.color.setScalar(0.92);
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    add(p, rbox(0.178, 0.262, 0.016, 0.018, 5), glass);
    add(p, new THREE.PlaneGeometry(0.156, 0.234), panelMat, 0, 0, 0.0086);
    p.position.set(s * 0.875, H_ISO + 0.16, F + 0.004);
    covers.add(p);
    // acil durdurma
    const e = new THREE.Group();
    const ring = add(e, new THREE.CylinderGeometry(0.03, 0.032, 0.012, 32), new THREE.MeshStandardMaterial({ color: '#e7b416', roughness: 0.5 }));
    ring.rotation.x = Math.PI / 2;
    const knob = add(e, new THREE.CylinderGeometry(0.019, 0.017, 0.026, 32), new THREE.MeshPhysicalMaterial({ color: '#c4201b', roughness: 0.35, clearcoat: 0.6 }), 0, 0, 0.016);
    knob.rotation.x = Math.PI / 2;
    e.position.set(s * 0.875, H_ISO - 0.065, F + 0.006);
    covers.add(e);
  }
  // üst ekran: marka ve nefes talimatı
  const top = screenTexture(
    (g, w, h) => {
      g.fillStyle = '#0a1114';
      g.fillRect(0, 0, w, h);
      g.textBaseline = 'middle';
      if (info.hold) {
        g.fillStyle = '#ffc933';
        g.font = '700 76px "Segoe UI", Arial, sans-serif';
        g.textAlign = 'center';
        g.fillText(info.hold, w / 2, h / 2 + 4);
      } else {
        g.textAlign = 'left';
        g.fillStyle = '#f0f6f6';
        g.font = '700 74px "Segoe UI", Arial, sans-serif';
        g.fillText('SIM-CT', 40, h / 2 + 2);
        g.fillStyle = '#8ba3a8';
        g.font = '500 38px "Segoe UI", Arial, sans-serif';
        g.fillText('Eğitim simülatörü', 340, h / 2 + 6);
      }
      g.textBaseline = 'alphabetic';
    },
    720,
    128,
  );
  const tg = new THREE.Group();
  add(tg, rbox(0.52, 0.1, 0.016, 0.02, 5), glass);
  const topMat = new THREE.MeshBasicMaterial({ map: top.texture, toneMapped: false });
  add(tg, new THREE.PlaneGeometry(0.496, 0.088), topMat, 0, 0, 0.0086);
  tg.position.set(0, H_ISO + 0.815, F + 0.004);
  covers.add(tg);

  // ---------------- Rotor ----------------
  const rotor = new THREE.Group();
  rotor.position.y = H_ISO;
  group.add(rotor);
  const alu = new THREE.MeshStandardMaterial({ color: '#a9b1b6', roughness: 0.38, metalness: 0.85 });
  const steel = new THREE.MeshStandardMaterial({ color: '#70797f', roughness: 0.42, metalness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2c3338', roughness: 0.55, metalness: 0.45 });
  const paint = new THREE.MeshPhysicalMaterial({ color: '#dfe3e4', roughness: 0.45, clearcoat: 0.3 });
  const copper = new THREE.MeshStandardMaterial({ color: '#b87333', roughness: 0.35, metalness: 0.95 });
  // taşıyıcı tambur: delikli halka + iç/dış çemberler
  const ds = new THREE.Shape();
  ds.absarc(0, 0, 0.9, 0, Math.PI * 2, false);
  const hole0 = new THREE.Path();
  hole0.absarc(0, 0, 0.455, 0, Math.PI * 2, true);
  ds.holes.push(hole0);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + 0.13, p = new THREE.Path();
    p.absarc(Math.cos(a) * 0.835, Math.sin(a) * 0.835, 0.024, 0, Math.PI * 2, true);
    ds.holes.push(p);
  }
  add(rotor, new THREE.ExtrudeGeometry(ds, { depth: 0.035, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 96 }), steel, 0, 0, -0.25);
  for (const [r, t, z] of [[0.462, 0.014, -0.12], [0.9, 0.014, -0.19]]) {
    const c = add(rotor, new THREE.CylinderGeometry(r, r, 0.14, 128, 1, true), new THREE.MeshStandardMaterial({ color: '#8b949a', roughness: 0.35, metalness: 0.8, side: THREE.DoubleSide }), 0, 0, z);
    c.rotation.x = Math.PI / 2;
    void t;
  }
  for (const r of [0.87, 0.845]) add(rotor, new THREE.TorusGeometry(r, 0.007, 8, 160), copper, 0, 0, -0.285);

  // X-ışını tüpü
  const tube = new THREE.Group();
  const body = add(tube, new THREE.CylinderGeometry(0.108, 0.108, 0.3, 48), paint);
  body.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const f = add(tube, new THREE.CylinderGeometry(0.116 - i * 0.006, 0.116 - i * 0.006, 0.009, 48), alu, s * (0.158 + i * 0.017), 0, 0);
      f.rotation.z = Math.PI / 2;
    }
    const cap = add(tube, new THREE.SphereGeometry(0.075, 32, 16), dark, s * 0.232, 0, 0);
    cap.scale.x = 0.55;
  }
  add(tube, rbox(0.21, 0.075, 0.17, 0.012), dark, 0, -0.112, 0);
  add(tube, rbox(0.24, 0.02, 0.2, 0.006), alu, 0, -0.152, 0);
  const lab = screenTexture(
    (g, w, h) => {
      g.fillStyle = '#ffc400';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#111';
      g.font = '700 58px "Segoe UI", Arial, sans-serif';
      g.textBaseline = 'middle';
      g.fillText('X-IŞINI TÜPÜ', 92, h / 2 + 2);
      g.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = ((k * 120 - 90) * Math.PI) / 180;
        g.moveTo(48, h / 2);
        g.arc(48, h / 2, 34, a - 0.52, a + 0.52);
      }
      g.fill();
      g.beginPath();
      g.fillStyle = '#ffc400';
      g.arc(48, h / 2, 10, 0, 7);
      g.fill();
    },
    512,
    96,
  );
  add(tube, new THREE.PlaneGeometry(0.2, 0.0375), new THREE.MeshStandardMaterial({ map: lab.texture, roughness: 0.6 }), 0, 0.01, 0.1085);
  tube.position.y = SOURCE_R + 0.11;
  rotor.add(tube);

  // jeneratör, soğutucu, denge ağırlıkları
  const place = (o: THREE.Object3D, ang: number, r: number, z: number) => {
    o.position.set(Math.sin(ang) * r, Math.cos(ang) * r, z);
    o.rotation.z = -ang;
    rotor.add(o);
  };
  const gen = new THREE.Group();
  add(gen, rbox(0.36, 0.19, 0.27, 0.014), paint);
  add(gen, rbox(0.3, 0.012, 0.21, 0.004), dark, 0, 0.1, 0);
  for (let i = 0; i < 7; i++) add(gen, rbox(0.012, 0.13, 0.006, 0.002), dark, -0.13 + i * 0.022, 0, 0.137);
  add(gen, rbox(0.07, 0.035, 0.008, 0.003), copper, 0.11, 0.03, 0.137);
  place(gen, 1.02, 0.685, -0.07);
  const cool = new THREE.Group();
  add(cool, rbox(0.32, 0.17, 0.25, 0.014), steel);
  for (const x of [-0.075, 0.075]) {
    const f = add(cool, new THREE.CylinderGeometry(0.058, 0.058, 0.012, 32), dark, x, 0, 0.128);
    f.rotation.x = Math.PI / 2;
    add(cool, new THREE.TorusGeometry(0.058, 0.005, 8, 40), alu, x, 0, 0.133);
    for (let b = 0; b < 6; b++) {
      const bl = add(cool, rbox(0.045, 0.012, 0.003, 0.001), alu, x + Math.cos((b / 6) * 6.283) * 0.029, Math.sin((b / 6) * 6.283) * 0.029, 0.136);
      bl.rotation.z = (b / 6) * 6.283;
    }
  }
  place(cool, -1.02, 0.69, -0.07);
  for (const s of [-1, 1]) {
    const cw = new THREE.Group();
    add(cw, rbox(0.15, 0.2, 0.2, 0.01), dark);
    for (let i = 0; i < 3; i++) add(cw, rbox(0.152, 0.004, 0.202, 0.001), steel, 0, -0.05 + i * 0.05, 0);
    place(cw, s * 2.02, 0.72, -0.08);
  }

  // eğri dedektör dizisi (odak noktası merkezli yay)
  const arcR = SOURCE_R + DETECTOR_R, half = FAN_HALF_ANGLE + 0.045;
  const det = new THREE.Group();
  det.position.y = SOURCE_R;
  rotor.add(det);
  const arc = (r: number, w: number, m: THREE.Material) => {
    // CylinderGeometry (r sinθ, h, r cosθ); x ekseninde +90° → θ=0 aşağı bakar
    const c = add(det, new THREE.CylinderGeometry(r, r, w, 120, 1, true, -half, 2 * half), m);
    c.rotation.x = Math.PI / 2;
    return c;
  };
  arc(arcR, 0.16, new THREE.MeshStandardMaterial({ map: detectorTexture(), roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide }));
  const detGlow = new THREE.MeshBasicMaterial({ color: '#ffd45c', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  arc(arcR - 0.004, 0.13, detGlow);
  const cradle = new THREE.Shape();
  const a0 = -Math.PI / 2 - half - 0.03, a1 = -Math.PI / 2 + half + 0.03;
  cradle.absarc(0, 0, arcR + 0.006, a0, a1, false);
  cradle.absarc(0, 0, arcR + 0.05, a1, a0, true);
  const cg = new THREE.ExtrudeGeometry(cradle, { depth: 0.012, bevelEnabled: false, curveSegments: 80 });
  add(det, cg, alu, 0, 0, 0.082);
  add(det, cg, alu, 0, 0, -0.094);
  const n = 17;
  for (let i = 0; i < n; i++) {
    const a = -half + 0.04 + ((2 * half - 0.08) * i) / (n - 1);
    const m = new THREE.Group();
    add(m, rbox(0.044, 0.07, 0.15, 0.004), i % 2 ? dark : steel);
    add(m, rbox(0.03, 0.006, 0.12, 0.002), copper, 0, -0.038, 0);
    m.position.set(Math.sin(a) * (arcR + 0.052), -Math.cos(a) * (arcR + 0.052), 0);
    m.rotation.z = a;
    det.add(m);
  }

  // kablolar: tüp–jeneratör (yüksek gerilim) ve dedektör–kayar halka
  const cable = (pts: [number, number, number][], r: number, col: string) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    add(rotor, new THREE.TubeGeometry(c, 40, r, 10), new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 }));
  };
  cable([[0.24, 0.69, 0.02], [0.34, 0.72, 0.09], [0.45, 0.64, 0.1], [0.5, 0.52, 0.05]], 0.012, '#c2301f');
  cable([[0.24, 0.66, -0.02], [0.35, 0.66, 0.05], [0.45, 0.58, 0.07], [0.49, 0.47, 0.03]], 0.012, '#1d2226');
  cable([[-0.24, 0.68, 0], [-0.36, 0.7, 0.07], [-0.47, 0.6, 0.08], [-0.53, 0.47, 0.03]], 0.014, '#2f6f9e');
  cable([[-0.24, 0.65, -0.04], [-0.36, 0.64, 0.02], [-0.46, 0.55, 0.04], [-0.52, 0.43, 0]], 0.014, '#a63a34');
  for (const s of [-1, 1]) cable([[s * 0.42, -0.42, 0.02], [s * 0.6, -0.36, 0.05], [s * 0.68, -0.18, 0], [s * 0.7, 0.05, -0.1]], 0.01, '#23292d');

  // X-ışını yelpazesi (görselleştirme; gerçekte görünmez)
  const fanMat = new THREE.ShaderMaterial({
    uniforms: { uA: { value: 0.3 }, uT: { value: 0 } },
    vertexShader: 'attribute vec2 fanUv; varying vec2 vF; void main(){ vF = fanUv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vF; uniform float uA; uniform float uT;
void main(){
  float rays = 0.72 + 0.28 * sin(vF.x * 150.0) * sin(vF.x * 37.0 + 1.0);
  float edge = smoothstep(0.0, 0.05, vF.x) * smoothstep(1.0, 0.95, vF.x);
  // hasta içinde soğurulma: ortadaki ışınlar dedektöre zayıflamış ulaşır
  float body = smoothstep(0.42, 0.62, vF.y) * exp(-pow((vF.x - 0.5) / 0.27, 4.0));
  float a = uA * rays * edge * (1.0 - 0.62 * body) * (1.08 - 0.45 * vF.y);
  gl_FragColor = vec4(vec3(1.0, 0.80, 0.26), a);
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fan = new THREE.Mesh(buildFanGeometry(SOURCE_R, SOURCE_R + DETECTOR_R, FAN_HALF_ANGLE, 48), fanMat);
  fan.visible = false;
  fan.renderOrder = 5;
  rotor.add(fan);
  const fanGlow = new THREE.Mesh(new THREE.SphereGeometry(0.016, 20, 14), new THREE.MeshBasicMaterial({ color: '#fff1c4' }));
  fanGlow.position.y = SOURCE_R;
  fanGlow.visible = false;
  rotor.add(fanGlow);

  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o !== fan && o !== fanGlow) o.castShadow = o.receiveShadow = true;
  });

  // cam görünümü: düz bakışta neredeyse saydam, kenarda belirgin
  const ghost = new THREE.ShaderMaterial({
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 vN; varying vec3 vV;
void main(){
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  gl_FragColor = vec4(mix(vec3(0.80, 0.90, 0.92), vec3(1.0), f), 0.045 + 0.5 * pow(f, 2.6));
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
  });
  let cut = false;
  const setCutaway = (on: boolean) => {
    if (on === cut) return;
    cut = on;
    covers.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (on) {
        m.userData.mat = m.material;
        if (m.material !== led) m.material = ghost;
        m.castShadow = m.receiveShadow = false;
      } else if (m.userData.mat) {
        m.material = m.userData.mat as THREE.Material;
        m.castShadow = m.receiveShadow = true;
      }
      m.renderOrder = on ? 6 : 0;
    });
    // ekran camları saydam görünümde kaybolsun
    tg.visible = !on;
  };

  return {
    group,
    rotor,
    setCutaway,
    led,
    fan,
    fanMat,
    fanGlow,
    detGlow,
    display: {
      setInfo: (o) => {
        const a = info.height !== o.height || info.pos !== o.pos || info.status !== o.status, b = info.hold !== o.hold;
        if (!a && !b) return;
        Object.assign(info, o);
        if (a) panel.redraw();
        if (b) top.redraw();
      },
    },
  };
}

/** Odak noktasından dedektöre uzanan, z yönünde genişleyen (koni) yelpaze. Birim genişlik. */
function buildFanGeometry(sr: number, sid: number, halfAngle: number, n: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const apexW = 0.02, wz = (sid / sr) * 0.5;
  // yan yüzler: tepe her dilimde yinelenir ki (açı, uzaklık) koordinatı düzgün aksın
  for (const s of [-1, 1]) {
    const o = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = -halfAngle + 2 * halfAngle * u;
      pos.push(0, sr, (s * apexW) / 2, Math.sin(a) * sid, sr - Math.cos(a) * sid, s * wz);
      uv.push(u, 0, u, 1);
    }
    for (let i = 0; i < n; i++) {
      const a = o + i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('fanUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
