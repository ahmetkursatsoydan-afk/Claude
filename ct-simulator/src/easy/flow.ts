/**
 * Kolay modun akışı: seçilen bölge için hastayı yatırma, ortalama, ön görüntü, ayar, çekim.
 * Uzman konsoluyla AYNI denetleyici ve fizik çalışır; burada yalnızca sıralama ve hız ayarı var.
 */
import { machine, waitFor } from '../app/machine';
import { abortScan, abortTopogram, acquireTopogram, applyProtocol, currentPlan, loadPatient, patientCenterY, registerPatient, setAutoSkipWait, startScan, startWhatIf } from '../app/controller';
import { seriesStore, topoStore } from '../app/data';
import { cameraPreset } from '../app/sceneBus';
import { heightForCenter, isoYp, T_LOAD } from '../scene/dims';
import { getPool } from '../sim/pool';
import { useApp } from '../state/store';
import { runFormation } from '../app/formation';
import { DEFAULT_SOURCE } from '../app/formationSource';
import { DOSE_MULT, regionById, type Region, type RegionId, type WhatIf } from './content';
import { learn, useEasy } from './store';

const S = () => useApp.getState();
const E = () => useEasy.getState();

/** Hazırlık hareketleri hızlandırılır, ışınlama ise izlenebilsin diye yavaşlatılır. */
const FAST = 3.4;
const SLOW = 0.34;
/** Hasta yatırıldığında masa bilerek bu kadar alçakta kalır; ortalamayı kullanıcı yapar (mm). */
const START_LOW = 46;
export const CENTER_TOL = 5;

let gen = 0;

export const region = (): Region => regionById(E().region)!;

/** Vücut merkezinin izomerkeze göre konumu (mm): + yukarıda, − aşağıda. */
export const centerOffset = (tableH: number): number => isoYp(tableH) - patientCenterY();

function paramsFor(R: Region) {
  const e = E();
  return {
    ...R.params,
    mAs: Math.round(R.mAs * DOSE_MULT[e.dose]),
    thickness: R.thick[e.thick],
    interval: R.interval,
    kernel: e.sharp ? R.kernels[1] : R.kernels[0],
    matrix: 512,
    quality: 'standard' as const,
  };
}

/** Bölge seçildi: protokol, hasta ve oda bu bölgeye göre hazırlanır. */
export function chooseRegion(id: RegionId) {
  gen++;
  const R = regionById(id)!;
  getPool().cancelAll();
  machine.timeScale = FAST;
  machine.driveSpeed = null;
  machine.beam = 'off';
  machine.xrayLamp = false;
  machine.injector = false;
  machine.rotorTarget = 0;
  machine.patientTarget = 0;
  machine.patientT = 0;
  machine.targetT = T_LOAD;
  machine.targetH = 0.56;
  machine.cover = 'opaque';
  topoStore.current = null;
  const st = S();
  st.set({ patient: { ...st.patient, onTable: false, breathing: 'hold' } });
  applyProtocol(R.protocol);
  S().setPatientCfg({ arms: R.arms, implant: id === 'kalca' ? 'hipRight' : 'none' });
  E().set({ region: id, step: 'yatir', auto: false, loading: false, centered: false, dose: 1, thick: 1, sharp: R.sharp, quiz: {}, found: [], tried: [], seriesId: null, what: null, tab: 'bul', task: 0, win: R.windows[0].id, lessonK: 0, lessonFilter: false });
  S().setParams({ ...paramsFor(R), scanStart: R.range[0], scanEnd: R.range[1] });
  S().set({ topo: { ...S().topo, status: 'none', view: 'AP', z0: R.topo[0], z1: R.topo[1] }, scan: { ...S().scan, status: 'idle', message: '', progress: 0, reconDone: 0, reconTotal: 0 } });
  registerPatient();
  setAutoSkipWait(true);
  cameraPreset('genel');
}

export function backToStart() {
  gen++;
  if (S().topo.status === 'acquiring') abortTopogram();
  if (['preparing', 'waiting', 'breath', 'scanning'].includes(S().scan.status)) abortScan();
  machine.timeScale = FAST;
  E().set({ step: 'sec', auto: false, loading: false, what: null });
  cameraPreset('genel');
}

/** Hastayı masaya alır ve masayı ortaya yakın, ama biraz alçak bir yüksekliğe getirir. */
export async function layPatient(): Promise<boolean> {
  const g = gen;
  E().set({ loading: true });
  machine.timeScale = FAST;
  await loadPatient();
  if (g !== gen) return false;
  cameraPreset('hizala');
  machine.targetH = heightForCenter(patientCenterY()) - START_LOW / 1000;
  await waitFor(() => Math.abs(machine.tableH - machine.targetH) < 0.001 || g !== gen, 15000);
  if (g !== gen) return false;
  machine.targetT = region().range[0] - 460;
  machine.hSpeed = 220;
  await waitFor(() => Math.abs(machine.tableT - machine.targetT) < 1 || g !== gen, 15000);
  machine.timeScale = 1;
  if (g !== gen) return false;
  E().set({ loading: false });
  return true;
}

/** Bırakıldığında ortaya yeterince yakınsa tam ortaya oturur. */
export function settleCenter(): boolean {
  machine.manualH = 0;
  const off = centerOffset(machine.tableH);
  if (Math.abs(off) <= CENTER_TOL) {
    machine.targetH = heightForCenter(patientCenterY());
    E().set({ centered: true });
    return true;
  }
  machine.targetH = machine.tableH;
  E().set({ centered: false });
  return false;
}

export async function centerForMe(): Promise<void> {
  const g = gen;
  machine.timeScale = 1.6;
  machine.targetH = heightForCenter(patientCenterY());
  await waitFor(() => Math.abs(machine.tableH - machine.targetH) < 0.0006 || g !== gen, 12000);
  machine.timeScale = 1;
  if (g === gen) E().set({ centered: true });
}

export function goScout() {
  E().set({ step: 'on' });
  cameraPreset('isin');
}

/** Ön görüntüyü çeker; bitince çizgiler bilerek dar bir aralıkta başlar. */
export async function takeScout(tight = true): Promise<boolean> {
  const g = gen;
  const R = region();
  machine.timeScale = 1.35;
  await acquireTopogram();
  machine.timeScale = FAST;
  if (g !== gen || S().topo.status !== 'done') return false;
  const [a, b] = tight ? tightRange(R) : R.range;
  S().setParams({ scanStart: a, scanEnd: b });
  return true;
}

function tightRange(R: Region): [number, number] {
  const L = R.need[1] - R.need[0];
  return [Math.round(R.need[0] + L * 0.22), Math.round(R.need[1] - L * 0.24)];
}

export interface RangeCheck {
  ok: boolean;
  text: string;
}
/** Seçilen aralığı değerlendirir. */
export function checkRange(R: Region, a: number, b: number): RangeCheck {
  if (a > R.need[0] + 1) return { ok: false, text: R.needSay[0] };
  if (b < R.need[1] - 1) return { ok: false, text: R.needSay[1] };
  const extra = R.need[0] - a + (b - R.need[1]);
  const len = R.need[1] - R.need[0];
  if (extra > Math.max(90, len * 0.45)) return { ok: true, text: 'Hepsi içeride, ama aralık gereğinden uzun. Fazladan her santim fazladan ışın demektir.' };
  return { ok: true, text: 'Tamam, görmek istediğimiz her yer çizgilerin arasında.' };
}

export function rangeForMe() {
  const R = region();
  S().setParams({ scanStart: R.range[0], scanEnd: R.range[1] });
}

export function goSettings() {
  E().set({ step: 'ayar' });
}

export function setChoice(p: Partial<Pick<ReturnType<typeof E>, 'dose' | 'thick' | 'sharp'>>) {
  E().set(p);
  S().setParams(paramsFor(region()));
}

export function goScan() {
  E().set({ step: 'cek' });
  machine.cover = 'cutaway';
  cameraPreset('isin');
}

export async function shoot(): Promise<boolean> {
  const g = gen;
  const R = region();
  S().set({ patient: { ...S().patient, breathing: 'hold' } });
  machine.cover = 'cutaway';
  machine.timeScale = FAST;
  const unsub = useApp.subscribe((s, p) => {
    if (s.scan.status === p.scan.status) return;
    machine.timeScale = s.scan.status === 'scanning' ? SLOW : FAST;
  });
  try {
    if (R.contrastSay) {
      machine.injector = true;
      E().set({ loading: true });
      await waitFor(() => g !== gen, E().auto ? 1200 : 3600);
      E().set({ loading: false });
      if (g !== gen) return false;
    }
    await startScan();
  } finally {
    unsub();
    machine.timeScale = FAST;
    machine.injector = false;
  }
  if (g !== gen || S().scan.status !== 'done') return false;
  const id = S().activeSeries!;
  S().updateSeries(id, { name: 'Senin çekimin' });
  const sd = seriesStore.get(id)!;
  E().set({ seriesId: id, what: null, k: nearestIndex(sd.zs, R.startZ) });
  if (!E().done.includes(R.id)) E().set({ done: [...E().done, R.id] });
  return true;
}

export const nearestIndex = (zs: number[], z: number): number => {
  let b = 0;
  for (let i = 1; i < zs.length; i++) if (Math.abs(zs[i] - z) < Math.abs(zs[b] - z)) b = i;
  return b;
};

export function goLook() {
  machine.cover = 'opaque';
  E().set({ step: 'bak' });
}

/** Aynı hastayı, aynı ön görüntüyle farklı ayarda yeniden çekmek için ayar adımına döner. */
export function shootAgain() {
  E().set({ step: 'ayar', what: null });
}

/** "Ya şöyle olsaydı?" karşılaştırmasını başlatır. */
export function tryWhatIf(w: WhatIf) {
  const e = E();
  const src = e.seriesId ? seriesStore.get(e.seriesId) : null;
  if (!src) return;
  if (e.what) getPool().cancelTag(e.what.seriesId);
  if (e.what?.id === w.id) {
    e.set({ what: null });
    return;
  }
  const k = w.z !== undefined ? nearestIndex(src.zs, w.z) : e.k;
  const id = startWhatIf(src.id, w.label, w.params ?? {}, { cfg: w.cfg, breathing: w.breathing }, k);
  if (!id) return;
  // uzman görüntüleyicide kullanıcının kendi çekimi etkin kalsın
  S().set({ activeSeries: src.id });
  e.set({ what: { id: w.id, seriesId: id }, k, ...(w.win ? { win: w.win } : {}), tried: e.tried.includes(w.id) ? e.tried : [...e.tried, w.id] });
  learn(w.learned);
}

/** "Nasıl oluştu?" dersi için aynı bölgenin ham verisini hesaplar. */
export function startLesson() {
  const R = region();
  const src = { ...DEFAULT_SOURCE, region: R.formation, kernel: 'soft' as const, mAs: 200, thickness: 3 };
  const f = S().formation;
  if (f.status !== 'idle' && f.src.region === src.region && f.src.mAs === src.mAs && f.status !== 'error') return;
  void runFormation(src, false);
}

/** Bütün adımları kullanıcı yerine yapar ve görüntülere götürür. */
export async function runAll(id: RegionId) {
  chooseRegion(id);
  const g = gen;
  E().set({ auto: true });
  if (!(await layPatient()) || g !== gen) return;
  await centerForMe();
  if (g !== gen) return;
  goScout();
  if (!(await takeScout(false)) || g !== gen) return;
  goScan();
  if (!(await shoot()) || g !== gen) return;
  E().set({ auto: false });
  goLook();
}

export { currentPlan };
