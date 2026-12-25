/** Prosedürel (canvas) dokular – harici varlık dosyası gerektirmez. */
import * as THREE from 'three';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, repeat?: [number, number], srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Vinil zemin: ince benekli, neredeyse düz renk; hafif parlaklık değişimi için ayrı pürüz haritası. */
export function floorTexture(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const [c, g] = canvas(1024, 1024);
  const r = rand(7);
  g.fillStyle = '#a9aca6';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26000; i++) {
    const v = r();
    g.fillStyle = v < 0.45 ? `rgba(126,130,126,${0.25 + r() * 0.4})` : v < 0.85 ? `rgba(198,200,193,${0.25 + r() * 0.4})` : `rgba(104,122,126,${0.3 + r() * 0.3})`;
    const s = 0.8 + r() * r() * 3.2;
    g.beginPath();
    g.ellipse(r() * 1024, r() * 1024, s, s * (0.5 + r() * 0.5), r() * 3, 0, 7);
    g.fill();
  }
  // kaynak dikişi (2 m'lik rulolar)
  g.strokeStyle = 'rgba(92,98,98,0.5)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(512, 0);
  g.lineTo(512, 1024);
  g.stroke();
  const [d, q] = canvas(256, 256);
  q.fillStyle = '#7a7a7a';
  q.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const x = r() * 256, y = r() * 256, s = 10 + r() * 46, e = q.createRadialGradient(x, y, 0, x, y, s);
    const v = r() < 0.5 ? '255,255,255' : '0,0,0';
    e.addColorStop(0, `rgba(${v},0.07)`);
    e.addColorStop(1, `rgba(${v},0)`);
    q.fillStyle = e;
    q.fillRect(x - s, y - s, 2 * s, 2 * s);
  }
  return { map: tex(c, [4.2, 4.8]), rough: tex(d, [2, 2], false) };
}

/** Duvar boyası: köşe, tavan ve süpürgelik yakınında ortam karartması dokuya işlenir. */
export function wallTexture(color: string, w: number, h: number): THREE.CanvasTexture {
  const W = 1024, H = Math.max(128, Math.round((1024 * h) / w));
  const [c, g] = canvas(W, H);
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  // boyada çok hafif, yumuşak ton farkları
  const r = rand(3);
  for (let i = 0; i < 90; i++) {
    const x = r() * W, y = r() * H, q = 50 + r() * 150, e = g.createRadialGradient(x, y, 0, x, y, q), v = r() < 0.5 ? '255,255,255' : '30,30,20';
    e.addColorStop(0, `rgba(${v},0.022)`);
    e.addColorStop(1, `rgba(${v},0)`);
    g.fillStyle = e;
    g.fillRect(x - q, y - q, 2 * q, 2 * q);
  }
  const k = W / w;
  const edge = (x0: number, y0: number, x1: number, y1: number, a: number) => {
    const e = g.createLinearGradient(x0, y0, x1, y1);
    e.addColorStop(0, `rgba(24,32,38,${a})`);
    e.addColorStop(0.35, `rgba(24,32,38,${a * 0.36})`);
    e.addColorStop(1, 'rgba(24,32,38,0)');
    g.fillStyle = e;
    g.fillRect(0, 0, W, H);
  };
  edge(0, 0, 0, 0.7 * k, 0.2);
  edge(0, H, 0, H - 0.85 * k, 0.34);
  edge(0, 0, 0.9 * k, 0, 0.26);
  edge(W, 0, W - 0.9 * k, 0, 0.26);
  return tex(c);
}

/** Asma tavan: 60×60 cm taş yünü levhalar */
export function ceilingTexture(nx: number, nz: number): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#e4e5e2';
  g.fillRect(0, 0, 256, 256);
  const r = rand(19);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(120,122,120,${0.12 + r() * 0.2})`;
    g.fillRect(r() * 256, r() * 256, 1 + r() * 1.6, 1 + r() * 1.2);
  }
  g.strokeStyle = '#f4f5f3';
  g.lineWidth = 9;
  g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(90,94,94,0.55)';
  g.lineWidth = 1.6;
  g.strokeRect(5.5, 5.5, 245, 245);
  return tex(c, [nx, nz]);
}

/** Tavandaki ışıklı gökyüzü paneli (hastanın yattığı yerden göreceği) */
export function skyTexture(): THREE.CanvasTexture {
  const W = 1152, H = 768, [c, g] = canvas(W, H);
  const sky = g.createLinearGradient(0, 0, W * 0.4, H);
  sky.addColorStop(0, '#2f7fd0');
  sky.addColorStop(0.55, '#6db3ea');
  sky.addColorStop(1, '#b9def6');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const r = rand(77);
  const puff = (x: number, y: number, s: number) => {
    for (let i = 0; i < 46; i++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * s, px = x + Math.cos(a) * d * 1.9, py = y + Math.sin(a) * d * 0.62, q = s * (0.25 + r() * 0.42);
      const e = g.createRadialGradient(px, py - q * 0.2, 0, px, py, q);
      e.addColorStop(0, 'rgba(255,255,255,0.32)');
      e.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = e;
      g.fillRect(px - q, py - q, 2 * q, 2 * q);
    }
  };
  for (const [x, y, s] of [[250, 520, 120], [430, 600, 150], [760, 250, 110], [930, 330, 90], [600, 90, 60], [1080, 640, 90]]) puff(x, y, s);
  // köşelerden sarkan yapraklı dallar
  const branch = (x: number, y: number, a: number, l: number, w: number) => {
    if (l < 14) return;
    const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
    g.strokeStyle = '#4a3a2c';
    g.lineWidth = w;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(nx, ny);
    g.stroke();
    for (let i = 0; i < 9; i++) {
      const t = r(), px = x + (nx - x) * t + (r() - 0.5) * 34, py = y + (ny - y) * t + (r() - 0.5) * 34;
      g.save();
      g.translate(px, py);
      g.rotate(r() * 6.28);
      g.fillStyle = ['#5f9e3a', '#7fb94a', '#4b8431', '#a3cf5e'][(r() * 4) | 0];
      g.beginPath();
      g.ellipse(0, 0, 15 + r() * 8, 6 + r() * 3, 0, 0, 7);
      g.fill();
      g.restore();
    }
    branch(nx, ny, a + (r() - 0.35) * 0.9, l * 0.8, w * 0.72);
    if (r() < 0.75) branch(nx, ny, a - 0.35 - r() * 0.6, l * 0.62, w * 0.6);
  };
  branch(-20, 40, 0.45, 150, 15);
  branch(W + 10, 90, 2.5, 130, 13);
  branch(W + 10, H - 40, 3.5, 120, 11);
  // levha birleşimleri
  g.strokeStyle = 'rgba(235,238,238,0.95)';
  g.lineWidth = 7;
  for (const x of [W / 3, (2 * W) / 3]) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(0, H / 2);
  g.lineTo(W, H / 2);
  g.stroke();
  return tex(c);
}

/** Zemindeki temas gölgeleri: [x, z, genişlik, derinlik, bulanıklık, koyuluk] metre */
export function contactTexture(x0: number, z0: number, w: number, d: number, boxes: [number, number, number, number, number, number][]): THREE.CanvasTexture {
  const K = 90, W = Math.round(w * K), H = Math.round(d * K), [c, g] = canvas(W, H);
  const wall = (a: number, b: number, e: number, f: number, k: number) => {
    const q = g.createLinearGradient(a, b, e, f);
    q.addColorStop(0, `rgba(10,16,20,${k})`);
    q.addColorStop(0.4, `rgba(10,16,20,${k * 0.32})`);
    q.addColorStop(1, 'rgba(10,16,20,0)');
    g.fillStyle = q;
    g.fillRect(0, 0, W, H);
  };
  const E = 0.8 * K;
  wall(0, 0, E, 0, 0.32);
  wall(W, 0, W - E, 0, 0.32);
  wall(0, 0, 0, E, 0.32);
  wall(0, H, 0, H - E, 0.32);
  for (const [x, z, bw, bd, blur, a] of boxes) {
    g.save();
    g.filter = `blur(${blur * K}px)`;
    g.fillStyle = `rgba(8,13,17,${a})`;
    g.fillRect((x - bw / 2 - x0) * K, (z - bd / 2 - z0) * K, bw * K, bd * K);
    g.restore();
  }
  const t = tex(c);
  t.anisotropy = 2;
  return t;
}

export function signTexture(lines: string[], bg = '#ffd400', fg = '#111', trefoil = true): THREE.CanvasTexture {
  const [c, g] = canvas(512, 384);
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 384);
  g.strokeStyle = fg;
  g.lineWidth = 10;
  g.strokeRect(10, 10, 492, 364);
  if (trefoil) {
    g.save();
    g.translate(256, 140);
    g.fillStyle = fg;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, 85, ((k * 120 - 90 - 30) * Math.PI) / 180, ((k * 120 - 90 + 30) * Math.PI) / 180);
      g.closePath();
      g.fill();
    }
    g.fillStyle = bg;
    g.beginPath();
    g.arc(0, 0, 24, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = fg;
    g.beginPath();
    g.arc(0, 0, 16, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.fillStyle = fg;
  g.font = 'bold 40px Arial, sans-serif';
  g.textAlign = 'center';
  lines.forEach((l, i) => g.fillText(l, 256, (trefoil ? 285 : 140) + i * 46));
  return tex(c);
}

export function labelTexture(text: string, sub: string, w = 1024, h = 160): THREE.CanvasTexture {
  const [c, g] = canvas(w, h);
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#2c3a4a';
  g.font = 'bold 74px "Segoe UI", Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillText(text, 20, h * 0.42);
  g.fillStyle = '#5b6b7c';
  g.font = '36px "Segoe UI", Arial, sans-serif';
  g.fillText(sub, 24, h * 0.82);
  return tex(c);
}

export function detectorTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 64);
  g.fillStyle = '#1b1f24';
  g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 64; i++) {
    g.fillStyle = i % 2 ? '#3d4b57' : '#2e3a44';
    g.fillRect(i * 8 + 1, 4, 6, 56);
    g.fillStyle = '#b87333';
    g.fillRect(i * 8 + 2, 54, 4, 6);
  }
  return tex(c);
}

export function screenTexture(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 512, h = 320): { texture: THREE.CanvasTexture; redraw: () => void } {
  const [c, g] = canvas(w, h);
  const t = tex(c);
  const redraw = () => {
    draw(g, w, h);
    t.needsUpdate = true;
  };
  redraw();
  return { texture: t, redraw };
}

/** Minder: mat suni deri, enine dikişler */
export function mattressTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 1024);
  g.fillStyle = '#3c4c5a';
  g.fillRect(0, 0, 256, 1024);
  const r = rand(11);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${r() * 0.035})` : `rgba(0,0,0,${r() * 0.05})`;
    g.fillRect(r() * 256, r() * 1024, 2, 1.5);
  }
  for (let y = 128; y < 1024; y += 256) {
    const e = g.createLinearGradient(0, y - 9, 0, y + 9);
    e.addColorStop(0, 'rgba(0,0,0,0)');
    e.addColorStop(0.45, 'rgba(0,0,0,0.42)');
    e.addColorStop(0.55, 'rgba(0,0,0,0.42)');
    e.addColorStop(1, 'rgba(255,255,255,0.05)');
    g.fillStyle = e;
    g.fillRect(0, y - 9, 256, 18);
  }
  return tex(c);
}

/** Karbon fiber dokuma */
export function carbonTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const o = (x + y) % 4 < 2;
      const e = o ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8);
      e.addColorStop(0, '#17191c');
      e.addColorStop(0.5, o ? '#34383d' : '#2a2e32');
      e.addColorStop(1, '#17191c');
      g.fillStyle = e;
      g.fillRect(x * 8, y * 8, 8, 8);
    }
  return tex(c, [1, 1]);
}
