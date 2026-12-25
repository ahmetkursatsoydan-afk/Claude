/** Hasta dokuları ve malzemeleri: yüz, saç, önlük, battaniye. Hepsi tuvalde üretilir. */
import * as THREE from 'three';
import { withLasers } from '../lasers';
import { mouthLine } from '../../phantom/anatomy/headShape';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
function tex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const SKIN_TONE = '#cf9f82';

/** Önden izdüşümlü yüz dokusu: 180×270 mm, 5 px/mm. */
function faceTexture(): THREE.CanvasTexture {
  const K = 5, W = Math.round(180 * K), H = Math.round(270 * K);
  const [c, g] = canvas(W, H);
  const r = rng(41);
  const X = (x: number) => (x + 90) * K, Z = (z: number) => (z + 10) * K;
  g.fillStyle = SKIN_TONE;
  g.fillRect(0, 0, W, H);
  const blob = (x: number, z: number, rx: number, rz: number, col: string, a: number) => {
    g.save();
    g.translate(X(x), Z(z));
    g.scale(rx * K, rz * K);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    q.addColorStop(0, col + Math.round(a * 255).toString(16).padStart(2, '0'));
    q.addColorStop(1, col + '00');
    g.fillStyle = q;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  // ten alacası
  for (let i = 0; i < 420; i++) blob(r() * 180 - 90, r() * 270 - 10, 3 + r() * 11, 3 + r() * 11, r() < 0.5 ? '#b57456' : '#e3b89b', 0.05 + r() * 0.06);
  for (const s of [-1, 1]) {
    blob(s * 46, 146, 30, 26, '#c25a45', 0.3);
    blob(s * 84, 126, 16, 34, '#c4604c', 0.35);
    blob(s * 33, 108, 19, 10, '#a0604e', 0.3);
    blob(s * 32, 121, 17, 6, '#8d5a4e', 0.28);
    blob(s * 9, 104, 7, 9, '#8a5346', 0.22);
    blob(s * 6.4, 157.5, 4.6, 3.6, '#3d1a13', 0.85);
    blob(s * 17, 152, 5, 9, '#96503f', 0.3);
    // burun-dudak oluğu
    g.strokeStyle = 'rgba(120,62,46,0.16)';
    g.lineWidth = 2.6 * K;
    g.lineCap = 'round';
    g.filter = `blur(${1.4 * K}px)`;
    g.beginPath();
    g.moveTo(X(s * 18), Z(153));
    g.quadraticCurveTo(X(s * 27), Z(161), X(s * 30), Z(174));
    g.stroke();
    g.filter = 'none';
  }
  blob(0, 146, 13, 11, '#c65f49', 0.34);
  blob(0, 206, 20, 14, '#bd6d55', 0.2);
  // tıraşlı sakal gölgesi
  blob(0, 200, 58, 34, '#6b5a55', 0.22);
  blob(0, 163, 24, 7, '#6b5a55', 0.18);
  for (const s of [-1, 1]) blob(s * 40, 186, 22, 30, '#6b5a55', 0.15);
  for (let i = 0; i < 11000; i++) {
    const x = (r() - 0.5) * 118, z = 158 + r() * 66;
    if (r() < Math.max(0, (Math.abs(x) - 27) / 21) || r() < Math.max(0, (z - 198) / 24)) continue;
    const lip = Math.abs(x) < 24 && z > 164 && z < 186, chin = z > 178 || Math.abs(x) > 34 || z < 167;
    if (lip || !chin || (Math.abs(x) < 34 && z < 158)) continue;
    g.fillStyle = `rgba(52,38,34,${0.1 + r() * 0.17})`;
    g.fillRect(X(x), Z(z), 1.4, 1.6 + r() * 2);
  }
  // dudaklar: kenarı yumuşak, ağız çizgisine doğru koyulaşan renk; üstünde ince dikey çizgiler
  const lipTop = (x: number) => mouthLine(Math.abs(x)) - Math.sqrt(Math.max(0, 1 - (x / 25) ** 2)) * (6.4 + 1.5 * Math.exp(-((Math.abs(x) - 5) ** 2) / 14) - 0.7 * Math.exp(-(x * x) / 5));
  const lipLow = (x: number) => mouthLine(Math.abs(x)) + 8.6 * Math.pow(Math.max(0, 1 - (x / 25) ** 2), 0.8);
  const trace = (f: (x: number) => number, from: number, to: number) => {
    for (let i = 0; i <= 50; i++) g.lineTo(X(from + ((to - from) * i) / 50), Z(f(from + ((to - from) * i) / 50)));
  };
  g.save();
  g.filter = `blur(${0.75 * K}px)`;
  for (const [f, z0, z1, tint] of [[lipTop, 174.6, 166.6, 'rgba(166,90,79,'], [lipLow, 175, 183.4, 'rgba(178,98,86,']] as const) {
    const q = g.createLinearGradient(0, Z(z0), 0, Z(z1));
    q.addColorStop(0, tint + '0.86)');
    q.addColorStop(0.6, tint + '0.74)');
    q.addColorStop(1, tint + '0.55)');
    g.fillStyle = q;
    g.beginPath();
    trace((x) => mouthLine(Math.abs(x)), -25, 25);
    trace(f, 25, -25);
    g.fill();
  }
  g.filter = `blur(${0.18 * K}px)`;
  for (let i = 0; i < 90; i++) {
    const x = (r() - 0.5) * 42, low = r() < 0.55, z0 = mouthLine(Math.abs(x)) + (low ? 0.8 : -0.8), z1 = low ? lipLow(x) : lipTop(x);
    g.strokeStyle = r() < 0.5 ? `rgba(112,52,46,${0.1 + r() * 0.14})` : `rgba(226,164,150,${0.08 + r() * 0.12})`;
    g.lineWidth = (0.22 + r() * 0.2) * K;
    g.beginPath();
    g.moveTo(X(x), Z(z0));
    g.lineTo(X(x * 1.05), Z(z0 + (z1 - z0) * (0.45 + r() * 0.4)));
    g.stroke();
  }
  // alt dudağın ıslak parlaklığı
  g.filter = `blur(${1.1 * K}px)`;
  g.strokeStyle = 'rgba(236,184,168,0.2)';
  g.lineWidth = 1.6 * K;
  g.beginPath();
  trace((x) => mouthLine(Math.abs(x)) + 4, -11, 11);
  g.stroke();
  // ağız çizgisi: ortada ince ve koyu, köşelerde kaybolur
  for (const [w, blur, al] of [[2, 0.8, 0.22], [0.75, 0.2, 0.78]] as const) {
    g.filter = `blur(${blur * K}px)`;
    const q = g.createLinearGradient(X(-27), 0, X(27), 0);
    for (const [t, k] of [[0, 0], [0.08, 0.75], [0.25, 1], [0.75, 1], [0.92, 0.75], [1, 0]]) q.addColorStop(t, `rgba(70,26,23,${al * k})`);
    g.strokeStyle = q;
    g.lineWidth = w * K;
    g.beginPath();
    trace((x) => mouthLine(Math.abs(x)), -27, 27);
    g.stroke();
  }
  g.restore();
  // kapalı göz: kirpik çizgisi ve kirpikler
  for (const s of [-1, 1]) {
    const lash = (x: number) => 114.6 - 2.6 * ((x - 32.5) / 14) ** 2;
    g.strokeStyle = 'rgba(38,24,20,0.85)';
    g.lineWidth = 1.15 * K;
    g.filter = `blur(${0.25 * K}px)`;
    g.beginPath();
    for (let x = 18; x <= 47; x += 1) (x === 18 ? g.moveTo : g.lineTo).call(g, X(s * x), Z(lash(x)));
    g.stroke();
    g.filter = 'none';
    g.lineWidth = 0.34 * K;
    g.strokeStyle = 'rgba(30,20,17,0.8)';
    for (let i = 0; i < 46; i++) {
      const x = 19 + (i / 45) * 28 + r() * 0.5;
      g.beginPath();
      g.moveTo(X(s * x), Z(lash(x)));
      g.lineTo(X(s * (x + (x - 30) * 0.12)), Z(lash(x) + 3.6 + r() * 1.4));
      g.stroke();
    }
    // göz kapağı kıvrımı
    g.strokeStyle = 'rgba(122,70,56,0.35)';
    g.lineWidth = 0.9 * K;
    g.beginPath();
    g.moveTo(X(s * 18), Z(108));
    g.quadraticCurveTo(X(s * 32), Z(101.5), X(s * 48), Z(108.5));
    g.stroke();
    // kaş
    for (let i = 0; i < 430; i++) {
      const t = Math.pow(r(), 0.85), x = 12 + t * 39;
      const mid = 95.5 - 6.5 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) + t * t * 5;
      const w = (3.4 - 2.3 * t) * (r() - 0.5) * 2;
      const a = -0.95 + t * 1.15 + (r() - 0.5) * 0.35, l = 4.4 + r() * 3;
      g.strokeStyle = `rgba(${50 + r() * 22},${35 + r() * 14},${26 + r() * 12},${(0.2 + r() * 0.26) * (1 - 0.45 * t * t)})`;
      g.lineWidth = 0.4 * K;
      g.beginPath();
      g.moveTo(X(s * x), Z(mid + w));
      g.lineTo(X(s * (x + Math.cos(a) * l)), Z(mid + w + Math.sin(a) * l * 0.55));
      g.stroke();
    }
  }
  // saç diplerinin yumuşak geçişi
  for (let i = 0; i < 2600; i++) {
    const x = (r() - 0.5) * 150, z = 30 + r() * 26;
    g.fillStyle = `rgba(40,28,22,${0.16 * (1 - (z - 30) / 26)})`;
    g.fillRect(X(x), Z(z), 1.4, 3 + r() * 3);
  }
  return tex(c);
}

/** Küçük baskılı pamuklu önlük: 60×60 mm döşeme */
function gownTexture(): THREE.CanvasTexture {
  const N = 256, [c, g] = canvas(N, N);
  g.fillStyle = '#a9c6d6';
  g.fillRect(0, 0, N, N);
  const r = rng(5);
  for (let y = 0; y < N; y += 2) {
    g.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.06})`;
    g.fillRect(0, y, N, 1);
  }
  for (let x = 0; x < N; x += 2) {
    g.fillStyle = `rgba(40,70,95,${0.02 + r() * 0.05})`;
    g.fillRect(x, 0, 1, N);
  }
  for (const [x, y] of [[64, 64], [192, 192]]) {
    g.fillStyle = '#4d7893';
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.fillRect(-9, -9, 18, 18);
    g.fillStyle = '#a9c6d6';
    g.fillRect(-4, -4, 8, 8);
    g.restore();
  }
  for (const [x, y] of [[192, 64], [64, 192]]) {
    g.fillStyle = '#6f97ae';
    g.beginPath();
    g.arc(x, y, 5, 0, 7);
    g.fill();
  }
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 60, 1 / 60);
  return t;
}

/** Petek dokuma battaniye: renk ve kabartma (24×24 mm döşeme) */
function waffle(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const N = 128, h = new Float32Array(N * N), r = rng(9);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x / N) * 4, v = (y / N) * 4;
      const a = Math.abs((u % 1) - 0.5) * 2, b = Math.abs((v % 1) - 0.5) * 2;
      h[y * N + x] = Math.pow(Math.max(a, b), 3) * 1.0 + 0.16 * Math.sin(x * 1.6) * Math.sin(y * 1.6) + 0.08 * r();
    }
  const [c, g] = canvas(N, N), [c2, g2] = canvas(N, N);
  const im = g.createImageData(N, N), im2 = g2.createImageData(N, N);
  const H = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const p = 4 * (y * N + x), s = 0.8 + 0.2 * Math.min(1, H(x, y));
      im.data.set([228 * s, 236 * s, 238 * s, 255], p);
      const dx = (H(x - 1, y) - H(x + 1, y)) * 1.5, dy = (H(x, y - 1) - H(x, y + 1)) * 1.5, l = Math.hypot(dx, dy, 1);
      im2.data.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], p);
    }
  g.putImageData(im, 0, 0);
  g2.putImageData(im2, 0, 0);
  const map = tex(c), normal = tex(c2, false);
  for (const t of [map, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / 24, 1 / 24);
  }
  return { map, normal };
}

export interface Skins {
  face: THREE.Material;
  skin: THREE.Material;
  hair: THREE.Material;
  gown: THREE.Material;
  blanket: THREE.Material;
  cuff: THREE.Material;
  pad: THREE.Material;
}

/** Deri altı saçılımı taklidi: ışık–gölge sınırı sıcak tona kayar, kenarda hafif kızarma. */
const SUBSURFACE = `
{
  vec3 nV = normalize(vViewPosition);
  float rim = pow(1.0 - clamp(dot(normal, nV), 0.0, 1.0), 3.0);
  float lum = dot(outgoingLight, vec3(0.3, 0.59, 0.11));
  outgoingLight += diffuseColor.rgb * vec3(0.20, 0.045, 0.02) * (1.0 - smoothstep(0.05, 0.5, lum)) * 0.6;
  outgoingLight += diffuseColor.rgb * vec3(0.18, 0.05, 0.03) * rim;
}
#include <opaque_fragment>`;

function inject(m: THREE.Material, f: (s: THREE.WebGLProgramParametersWithUniforms) => void, key: string) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    f(s);
  };
  m.customProgramCacheKey = () => key;
}

let cached: Skins | null = null;
export function skins(): Skins {
  if (cached) return cached;
  const sub = (s: THREE.WebGLProgramParametersWithUniforms) => (s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', SUBSURFACE));
  const face = withLasers(new THREE.MeshPhysicalMaterial({ map: faceTexture(), vertexColors: true, roughness: 0.52, specularIntensity: 0.55 }));
  inject(face, sub, 'face');
  const skin = withLasers(new THREE.MeshPhysicalMaterial({ color: SKIN_TONE, vertexColors: true, roughness: 0.55, specularIntensity: 0.5 }));
  inject(
    skin,
    (s) => {
      sub(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkinP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinP = position;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vSkinP;
float sh3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float sn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(sh3(i), sh3(i+vec3(1,0,0)), f.x), mix(sh3(i+vec3(0,1,0)), sh3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(sh3(i+vec3(0,0,1)), sh3(i+vec3(1,0,1)), f.x), mix(sh3(i+vec3(0,1,1)), sh3(i+vec3(1,1,1)), f.x), f.y), f.z); }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float sBig = sn3(vSkinP * 28.0) * 0.6 + sn3(vSkinP * 75.0) * 0.4;
diffuseColor.rgb *= mix(vec3(0.93, 0.86, 0.83), vec3(1.05, 1.06, 1.06), sBig);
diffuseColor.rgb *= 0.965 + 0.07 * sn3(vSkinP * 700.0);`,
        );
    },
    'skin',
  );
  const hair = withLasers(new THREE.MeshPhysicalMaterial({ color: '#2b1e17', vertexColors: true, roughness: 0.62, specularIntensity: 0.5 }));
  // tepeden yayılan ince teller
  inject(
    hair,
    (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHairP; varying float vEdge;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHairP = position; vEdge = uv.x;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vHairP; varying float vEdge;
float hh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float hn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
vec3 hp = vHairP - vec3(0.0, 0.108, 0.010);
float ha = atan(hp.x, hp.y * 0.75 + hp.z * 0.9), hr = length(hp);
float strand = hn(vec2(ha * 95.0 + hn(vec2(ha * 9.0, hr * 30.0)) * 5.0, hr * 26.0)) * 0.6 + hn(vec2(ha * 210.0, hr * 40.0)) * 0.4;
float fade = clamp(1.0 - fwidth(ha * 95.0) * 0.6, 0.0, 1.0);
if (vEdge < 4.0 + 10.0 * hn(vec2(ha * 170.0, hr * 60.0))) discard;
diffuseColor.rgb *= mix(1.0, 0.55 + 0.95 * strand, fade);
normal = normalize(normal + (strand - 0.5) * 0.9 * fade * normalize(cross(normal, vec3(0.2, 0.9, 0.35))));`,
        );
    },
    'hair',
  );
  const gown = withLasers(new THREE.MeshPhysicalMaterial({ map: gownTexture(), vertexColors: true, roughness: 0.88, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color('#dcecf5'), side: THREE.DoubleSide }));
  const w = waffle();
  const blanket = withLasers(new THREE.MeshPhysicalMaterial({ map: w.map, normalMap: w.normal, normalScale: new THREE.Vector2(0.8, 0.8), color: '#8fb8b4', vertexColors: true, roughness: 0.94, sheen: 0.5, sheenRoughness: 0.55, sheenColor: new THREE.Color('#d8efec'), side: THREE.DoubleSide }));
  const cuff = withLasers(new THREE.MeshPhysicalMaterial({ color: '#eef1f0', vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
  const pad = withLasers(new THREE.MeshPhysicalMaterial({ color: '#3f4f5c', vertexColors: true, roughness: 0.75 }));
  cached = { face, skin, hair, gown, blanket, cuff, pad };
  return cached;
}
