/**
 * Three.js sahne denetleyicisi: oluşturucu, kamera, ışıklar, oda/gantri/masa/hasta ve her karede
 * makine durumunun görselleştirilmesi. Yalnızca bir şey değiştiğinde çizer; yavaş cihazda
 * çözünürlüğü kendiliğinden düşürür.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { machine } from '../app/machine';
import type { PhantomConfig } from '../phantom/types';
import { buildGantry, type GantryParts } from './gantry';
import { buildTable, type TableParts } from './table';
import { buildEnvironment, buildRoom, type RoomParts } from './room';
import { buildPatient, type PatientModel } from './patient';
import { laserUniforms } from './lasers';
import { H_ISO } from './dims';

export type CameraPreset = 'genel' | 'yan' | 'on' | 'ust' | 'gantri' | 'konsol' | 'arka' | 'hizala' | 'isin';

const PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  genel: { pos: [3.0, 1.95, 4.35], target: [-0.1, 0.92, 0.85] },
  yan: { pos: [3.7, 1.3, 1.1], target: [0, 0.98, 1.0] },
  on: { pos: [0.0, 1.6, 5.0], target: [0, 1.0, 0.4] },
  ust: { pos: [1.0, 2.75, 2.5], target: [0, 0.9, 0.9] },
  gantri: { pos: [0.95, 1.38, 1.7], target: [0, 0.98, 0.1] },
  konsol: { pos: [-4.7, 1.55, 2.35], target: [0, 1.0, 0.9] },
  arka: { pos: [-2.2, 1.9, -2.6], target: [0, 1.0, 0.3] },
  hizala: { pos: [2.25, 1.42, 1.95], target: [0, 0.93, 0.78] },
  isin: { pos: [1.8, 1.62, 2.9], target: [0, 0.98, 0.15] },
};

/** AgX eğrisi + hafif karşıtlık ve doygunluk: ten doğal kalır, oda soluk görünmez. */
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
  vec3 d = pow( AgXToneMapping( color ), vec3( 1.0 / 2.2 ) );
  d = mix( d, d * d * ( 3.0 - 2.0 * d ), 0.42 );
  d = mix( vec3( dot( d, vec3( 0.2126, 0.7152, 0.0722 ) ) ), d, 1.2 );
  return pow( clamp( d, 0.0, 1.0 ), vec3( 2.2 ) );
}`,
);

export class SceneController {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private gantry: GantryParts;
  private table: TableParts;
  private room: RoomParts;
  private model: PatientModel | null = null;
  private cfgKey = '';
  /** sahnede şu an duran hasta modeli */
  modelKey = '';
  /** çizilen kare sayısı */
  frames = 0;
  private version = 0;
  private raf = 0;
  private lastDisplay = 0;
  private camTween: { from: THREE.Vector3; to: THREE.Vector3; tf: THREE.Vector3; tt: THREE.Vector3; t: number } | null = null;
  private clock = new THREE.Clock();
  private resizeObs: ResizeObserver;
  private key: THREE.SpotLight;
  private fill: THREE.SpotLight;
  private dim = 1;
  /** ışık dengesi: ortam, ana ışık, dolgu */
  light = { env: 0.74, key: 12, fill: 4 };
  private drawn = '';
  private shadowKey = '';
  private fade: HTMLCanvasElement;
  private shown = false;
  /** sabit çözünürlük (ekran görüntüsü almak için) */
  fixedScale = 0;
  private scale = 1;
  private slow = { n: 0, t: 0 };
  showBeam = true;
  /** görünür değilken çizimi durdur (GPU tasarrufu) */
  active = true;
  contrastVisible = false;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.fade = document.createElement('canvas');
    Object.assign(this.fade.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', opacity: '0' });
    host.appendChild(this.fade);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 40);
    this.camera.position.set(...PRESETS.genel.pos);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...PRESETS.genel.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 6.5;

    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(buildEnvironment(), 0.02).texture;
    this.scene.environmentIntensity = this.light.env;
    this.scene.background = new THREE.Color('#8d9694');

    // doğrudan ışık: masanın üstündeki panelden yumuşak gölge
    const spot = (color: string, i: number, pos: [number, number, number], to: [number, number, number], ang: number, size: number, radius: number) => {
      const l = new THREE.SpotLight(color, i, 9, ang, 1, 1.3);
      l.position.set(...pos);
      l.target.position.set(...to);
      l.castShadow = true;
      l.shadow.mapSize.set(size, size);
      l.shadow.camera.near = 0.4;
      l.shadow.camera.far = 6;
      l.shadow.bias = -0.0006;
      l.shadow.normalBias = 0.012;
      l.shadow.radius = radius;
      l.shadow.blurSamples = 14;
      this.scene.add(l, l.target);
      return l;
    };
    this.key = spot('#fff4e6', this.light.key, [0.95, 2.86, 2.3], [0, 0.6, 0.95], 0.8, 2048, 11);
    this.fill = spot('#e6f0fa', this.light.fill, [-1.8, 2.86, 0.9], [0.2, 0.5, 1.2], 0.9, 1024, 12);

    this.room = buildRoom();
    this.scene.add(this.room.group);
    this.gantry = buildGantry();
    this.scene.add(this.gantry.group);
    this.table = buildTable();
    this.scene.add(this.table.group);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    this.resize();
    this.loop();
  }

  setPatient(cfg: PhantomConfig) {
    const key = `${cfg.habitus}|${cfg.arms}`;
    if (key === this.cfgKey) return;
    this.cfgKey = key;
    this.table.setHeadRest(cfg.arms === 'up' ? 'up' : 'down');
    buildPatient(cfg)
      .then((m) => {
        if (key !== this.cfgKey) return;
        const old = this.model;
        if (old)
          for (const g of [old.body, old.support]) {
            this.table.cradle.remove(g);
            g.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
          }
        this.model = m;
        this.modelKey = key;
        m.body.visible = this.shown;
        this.table.cradle.add(m.body, m.support);
        this.version++;
      })
      .catch((e) => console.error('Hasta modeli oluşturulamadı', e));
  }

  /** Cihaz parçalarının ekrandaki konumu (öğretici etiketler için). */
  anchors(): { id: string; x: number; y: number; vis: boolean }[] {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    const rot = machine.rotorAngle;
    const pts: [string, THREE.Vector3][] = [
      ['gantri', new THREE.Vector3(-0.55, 1.72, 0.46)],
      ['masa', new THREE.Vector3(0.2, machine.tableH - 0.0, 1.9)],
      ['tup', new THREE.Vector3(-Math.sin(rot) * 0.68, H_ISO + Math.cos(rot) * 0.68, 0.05)],
      ['dedektor', new THREE.Vector3(Math.sin(rot) * 0.5, H_ISO - Math.cos(rot) * 0.5, 0.05)],
    ];
    return pts.map(([id, v]) => {
      const q = v.clone().project(this.camera);
      return { id, x: ((q.x + 1) / 2) * w, y: ((1 - q.y) / 2) * h, vis: q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1 };
    });
  }

  setPreset(p: CameraPreset) {
    const pr = PRESETS[p];
    this.camTween = { from: this.camera.position.clone(), to: new THREE.Vector3(...pr.pos), tf: this.controls.target.clone(), tt: new THREE.Vector3(...pr.target), t: 0 };
  }
  /** Kamerayı geçişsiz yerleştirir. */
  look(pos: [number, number, number] | CameraPreset, target: [number, number, number] = [0, 1, 0]): void {
    if (typeof pos === 'string') return this.look(PRESETS[pos].pos, PRESETS[pos].target);
    this.camTween = null;
    this.camera.position.set(...pos);
    this.controls.target.set(...target);
    this.controls.update();
  }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.fixedScale || Math.max(0.5, dpr * this.scale));
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    // dar (dikey) ekranda yatay görüş korunur
    this.camera.fov = w / h < 1.15 ? Math.min(68, (2 * Math.atan(Math.tan((42 * Math.PI) / 360) * (1.15 / (w / h))) * 180) / Math.PI) : 42;
    this.camera.updateProjectionMatrix();
    this.drawn = '';
  }

  /** Kare süresi uzunsa çözünürlüğü kademeli düşürür. */
  private adapt(ms: number) {
    if (this.fixedScale) return;
    const s = this.slow;
    s.n++;
    s.t += ms;
    if (s.n < (s.t > 1500 ? 3 : 24)) return;
    const avg = s.t / s.n;
    s.n = s.t = 0;
    if (avg > 38 && this.scale > 0.45) {
      this.scale = Math.max(0.45, this.scale * (avg > 90 ? 0.6 : 0.8));
      this.resize();
    }
  }

  /** Hasta belirirken/kaybolurken eski kareden yenisine yumuşak geçiş. */
  private dissolve() {
    const src = this.renderer.domElement, f = this.fade;
    if (!this.drawn) return;
    this.renderer.render(this.scene, this.camera);
    f.width = src.width;
    f.height = src.height;
    f.getContext('2d')!.drawImage(src, 0, 0);
    f.style.transition = 'none';
    f.style.opacity = '1';
    void f.offsetWidth;
    f.style.transition = 'opacity 0.9s ease-in-out';
    f.style.opacity = '0';
  }

  private update(dt: number, now: number): string {
    const m = machine, h = m.tableH, on = m.beam !== 'off';
    this.table.setHeight(h);
    this.table.cradle.position.set(0, h, -m.tableT / 1000);
    // rotor ve ışın
    this.gantry.rotor.rotation.z = m.rotorAngle;
    this.gantry.fan.visible = on && this.showBeam;
    this.gantry.fanGlow.visible = on;
    this.gantry.fan.scale.z = m.beam === 'topogram' ? 0.004 : Math.max(0.01, m.beamWidth);
    this.gantry.fanMat.uniforms.uA.value = m.beam === 'topogram' ? 0.8 : 0.62;
    this.gantry.detGlow.opacity = on ? 0.8 : 0;
    const cut = m.cover === 'cutaway';
    this.gantry.setCutaway(cut);
    // ışınlama sırasında oda hafif kararır, ışın seçilir
    const want = on && cut ? 0.5 : cut ? 0.74 : 1;
    this.dim = Math.abs(want - this.dim) < 0.004 ? want : this.dim + (want - this.dim) * (1 - Math.exp(-dt * 3.2));
    this.scene.environmentIntensity = this.light.env * this.dim;
    this.key.intensity = this.light.key * this.dim;
    this.fill.intensity = this.light.fill * this.dim;
    // LED
    const led = this.gantry.led;
    led.emissive.set(on ? '#ffb72e' : m.rotorSpeed > 0.05 ? '#53d28e' : '#58c7e6');
    led.emissiveIntensity = on ? 2.2 : 1.4;
    // lazerler ve lamba
    laserUniforms.uLaserOn.value = m.lasers && !on ? 1 : 0;
    laserUniforms.uInternal.value = m.lasers ? 1 : 0;
    this.room.lampMat.emissiveIntensity = m.xrayLamp ? 2.6 : 0.05;
    this.room.injector.visible = this.contrastVisible || m.injector;
    // hasta: yarı yolda belirir (yumuşak geçişle)
    const show = m.patientT > 0.5 && m.patientVisible;
    if (show !== this.shown && (this.model || !show)) {
      this.dissolve();
      this.shown = show;
      if (this.model) this.model.body.visible = show;
    }
    // gantri ekranları
    if (now - this.lastDisplay > 250) {
      this.lastDisplay = now;
      this.gantry.display.setInfo({
        height: Math.round(h * 1000),
        pos: Math.round(m.tableT),
        status: on ? 'Işınlama' : m.rotorSpeed > 0.05 ? 'Rotor hazır' : 'Hazır',
        color: on ? '#ffc933' : '#5fe0a0',
        hold: m.beam === 'helical' ? 'Nefesini tut' : '',
      });
    }
    // kamera geçişi
    if (this.camTween) {
      const c = this.camTween;
      c.t = Math.min(1, c.t + dt / 1.3);
      const e = c.t * c.t * (3 - 2 * c.t);
      this.camera.position.lerpVectors(c.from, c.to, e);
      this.controls.target.lerpVectors(c.tf, c.tt, e);
      if (c.t >= 1) this.camTween = null;
    }
    const sk = `${h.toFixed(4)}|${m.tableT.toFixed(1)}|${this.shown}|${this.version}|${cut}|${cut ? m.rotorAngle.toFixed(3) : ''}|${this.room.injector.visible}`;
    if (sk !== this.shadowKey) {
      this.shadowKey = sk;
      this.renderer.shadowMap.needsUpdate = true;
    }
    return `${sk}|${m.beam}|${m.rotorAngle.toFixed(4)}|${this.dim.toFixed(3)}|${m.lasers}|${m.xrayLamp}|${m.rotorSpeed > 0.05}`;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const real = this.clock.getDelta();
    if (!this.active) return;
    const now = performance.now();
    const state = this.update(Math.min(0.12, real), now);
    this.controls.update();
    const p = this.camera.position, q = this.camera.quaternion;
    const key = `${state}|${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)},${q.x.toFixed(5)},${q.y.toFixed(5)},${q.z.toFixed(5)}|${Math.floor(now / 1000)}`;
    if (key === this.drawn) return;
    const was = this.drawn;
    this.drawn = key;
    this.renderer.render(this.scene, this.camera);
    this.frames++;
    if (was) this.adapt(real * 1000);
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.fade.remove();
  }
}
