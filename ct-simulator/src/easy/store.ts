/** Kolay modun durumu: hangi adımdayız, kullanıcı ne seçti, ne öğrendi. */
import { create } from 'zustand';
import type { RegionId } from './content';

export type EasyStep = 'sec' | 'yatir' | 'on' | 'ayar' | 'cek' | 'bak';
export const STEPS: { id: EasyStep; label: string }[] = [
  { id: 'sec', label: 'Bölge seç' },
  { id: 'yatir', label: 'Hastayı yatır' },
  { id: 'on', label: 'Ön görüntü' },
  { id: 'ayar', label: 'Ayarlar' },
  { id: 'cek', label: 'Çekim' },
  { id: 'bak', label: 'İnceleme' },
];

export interface LearnedItem {
  text: string;
  region: RegionId;
}

export interface EasyState {
  step: EasyStep;
  region: RegionId | null;
  /** "benim yerime yap" çalışıyor */
  auto: boolean;
  /** adım içi durum: hasta masada mı, ortalandı mı */
  loading: boolean;
  centered: boolean;
  dose: 0 | 1 | 2;
  thick: 0 | 1 | 2;
  sharp: boolean;
  /** soru kimliği → seçilen yanıt */
  quiz: Record<string, number>;
  /** bulunan görevler ve denenen "ya şöyle olsaydı"lar */
  found: string[];
  tried: string[];
  learned: LearnedItem[];
  /** tamamlanan bölgeler */
  done: RegionId[];
  seriesId: string | null;
  /** karşılaştırılan ikinci seri */
  what: { id: string; seriesId: string } | null;
  tab: 'bul' | 'dene' | 'ders';
  /** görüntüleyici */
  k: number;
  win: string;
  /** etkin görev */
  task: number;
  /** ders: kaç açı kullanıldı (dizin) ve filtre */
  lessonK: number;
  lessonFilter: boolean;
  glossary: string | null;
  /** 3B sahnede cihaz parçalarının adları */
  parts: boolean;
  /** ayar önizlemesindeki kum düzeyi (HU) */
  previewNoise: number;
  set: (p: Partial<EasyState>) => void;
}

const KEY = 'simct.kolay';
function load(): { learned: LearnedItem[]; done: RegionId[] } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { learned: Array.isArray(v.learned) ? v.learned : [], done: Array.isArray(v.done) ? v.done : [] };
  } catch {
    return { learned: [], done: [] };
  }
}

export const useEasy = create<EasyState>()((set) => ({
  step: 'sec',
  region: null,
  auto: false,
  loading: false,
  centered: false,
  dose: 1,
  thick: 1,
  sharp: false,
  quiz: {},
  found: [],
  tried: [],
  ...load(),
  seriesId: null,
  what: null,
  tab: 'bul',
  k: 0,
  win: '',
  task: 0,
  lessonK: 0,
  lessonFilter: false,
  glossary: null,
  parts: false,
  previewNoise: 0,
  set: (p) => set(p),
}));

useEasy.subscribe((s, prev) => {
  if (s.learned === prev.learned && s.done === prev.done) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ learned: s.learned, done: s.done }));
  } catch {
    /* depolama kapalı olabilir */
  }
});

/** Öğrenilen cümleyi listeye ekler (yinelenmez). */
export function learn(text: string) {
  const s = useEasy.getState();
  if (!s.region || s.learned.some((l) => l.text === text)) return;
  s.set({ learned: [...s.learned, { text, region: s.region }] });
}
