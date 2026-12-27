/**
 * Kolay modun içeriği: bölgeler, basit ayar eşlemeleri, "bul ve dokun" görevleri, sorular,
 * sözlük ve dokunulan yapının sade dille açıklaması. Yalnızca veri ve küçük saf işlevler.
 */
import type { ScanParams } from '../sim/scan';
import type { Breathing } from '../sim/scan';
import type { PhantomConfig } from '../phantom/types';
import type { FormationRegion } from '../app/formationSource';

export type RegionId = 'beyin' | 'akciger' | 'karin' | 'damar' | 'kalca';

export interface WindowDef {
  id: string;
  label: string;
  ww: number;
  wl: number;
  say: string;
}

export interface Task {
  id: string;
  ask: string;
  match: RegExp;
  hint: string;
  /** ipucunda gidilecek yaklaşık z (mm) */
  z: number;
  learned: string;
}

export interface WhatIf {
  id: string;
  label: string;
  params?: Partial<ScanParams>;
  cfg?: Partial<PhantomConfig>;
  breathing?: Breathing;
  /** hangi pencerede bakılsın */
  win?: string;
  /** gidilecek kesit (mm) */
  z?: number;
  /** karşılaştırma sürgüsünün durduğu yer (0 sol, 1 sağ); fark yalnızca bir yandaysa oradan geçsin */
  split?: number;
  say: string;
  learned: string;
}

export interface Region {
  id: RegionId;
  title: string;
  /** açılış listesindeki tek satır */
  why: string;
  /** açılış röntgenindeki alan (görüntü yüzdesi) */
  zone: { x: number; y: number; w: number; h: number };
  protocol: string;
  arms: 'up' | 'down';
  armsSay: string;
  range: [number, number];
  /** kapsaması gereken aralık (mm) */
  need: [number, number];
  needSay: [string, string];
  topo: [number, number];
  interval: number;
  thick: [number, number, number];
  mAs: number;
  kernels: ['soft', 'lung' | 'bone'];
  sharp: boolean;
  params: Partial<ScanParams>;
  contrastSay?: string;
  scanSay: string;
  windows: WindowDef[];
  startZ: number;
  tasks: Task[];
  whatIfs: WhatIf[];
  formation: FormationRegion;
}

const W = {
  beyin: { id: 'beyin', label: 'Beyin', ww: 80, wl: 36, say: 'Beyindeki çok küçük yoğunluk farklarını ayırmak için dar bir aralık. Kemik düz beyaz kalır.' },
  yumusak: { id: 'yumusak', label: 'Yumuşak doku', ww: 400, wl: 45, say: 'Organlar, kaslar ve yağ birbirinden ayrılır. Akciğer simsiyah görünür.' },
  karaciger: { id: 'karaciger', label: 'Karaciğer', ww: 170, wl: 90, say: 'Daha dar aralık: karaciğerin içindeki damarlar belirginleşir.' },
  akciger: { id: 'akciger', label: 'Akciğer', ww: 1500, wl: -600, say: 'Hava dolu akciğerin içindeki damar ve bronşlar ortaya çıkar. Kalp düz beyaz görünür.' },
  damar: { id: 'damar', label: 'Damar', ww: 700, wl: 200, say: 'Kontrast maddeyle parlayan damarlar öne çıkar, arka plan kararır.' },
  kemik: { id: 'kemik', label: 'Kemik', ww: 2000, wl: 500, say: 'Kemiğin sert kabuğu ile süngerimsi içi ayrılır. Yumuşak dokular birbirine karışır.' },
  metal: { id: 'metal', label: 'Metal', ww: 8000, wl: 3000, say: 'Protezin gerçek sınırları görünür. Geri kalan her şey neredeyse siyah kalır.' },
} satisfies Record<string, WindowDef>;

export const DOSE_MULT = [0.25, 1, 2.5] as const;

export const REGIONS_EASY: Region[] = [
  {
    id: 'beyin',
    title: 'Beyin',
    why: 'Baş ağrısı, düşme, inme şüphesi',
    zone: { x: 35.5, y: 2, w: 29, h: 17.5 },
    protocol: 'head',
    arms: 'down',
    armsSay: 'Kafa çekiminde kollar yanda durur; başın hizasında kol kalmaz.',
    range: [4, 164],
    need: [14, 150],
    needSay: ['Başın tepesi dışarıda kaldı.', 'Beynin alt kısmı dışarıda kaldı.'],
    topo: [-20, 260],
    interval: 5,
    thick: [2.5, 5, 10],
    mAs: 230,
    kernels: ['soft', 'bone'],
    sharp: false,
    params: { dfov: 230, recon: 'IR', irLevel: 2 },
    scanSay: 'Bu çekimde nefes tutmak gerekmez, ama baş hiç oynamamalı.',
    windows: [W.beyin, W.kemik],
    startZ: 64,
    tasks: [
      { id: 'b-kafatas', ask: 'Kafatasını bul ve dokun', match: /kafatası|frontal kemik/, hint: 'Beyni çepeçevre saran bembeyaz halka.', z: 64, learned: 'Kemik ışını çok tutar, bu yüzden beyaz görünür.' },
      { id: 'b-ventrikul', ask: 'Beynin ortasındaki sıvı dolu boşluğa dokun', match: /ventrikül/, hint: 'Ortada, iki yana ayrılan koyu şerit. İçinde su gibi bir sıvı var.', z: 62, learned: 'Beyin karıncıklarında sıvı vardır; sıvı beyin dokusundan koyu görünür.' },
      { id: 'b-korteks', ask: 'Beynin dış kabuğuna (gri cevher) dokun', match: /gri cevher/, hint: 'Kafatasının hemen içindeki, biraz daha açık renkli kıvrımlı şerit.', z: 40, learned: 'Beyin kabuğu (gri cevher) içteki beyaz cevherden biraz daha açık görünür.' },
    ],
    whatIfs: [
      { id: 'az', label: 'Işını 5 kat azaltsaydık', params: { mAs: 46 }, say: 'Hasta 5 kat az ışın aldı ama görüntü kumlandı. Beyin kabuğunu seçmek zorlaştı.', learned: 'Az ışın, daha kumlu görüntü demektir.' },
      { id: 'kalin', label: 'Kesiti 10 mm yapsaydık', params: { thickness: 10 }, say: 'Her kesit 1 cm kalınlığı tek resimde ortaladı. Kum azaldı, ince kıvrımlar da silindi.', learned: 'Kalın kesit temiz görünür ama küçük ayrıntıyı siler.' },
      { id: 'keskin', label: 'Keskin filtre kullansaydık', params: { kernel: 'bone', recon: 'FBP' }, win: 'kemik', say: 'Kemiğin kenarları jilet gibi oldu. Beyin penceresine dönersen kumun da çok arttığını görürsün.', learned: 'Keskin filtre kemik için, yumuşak filtre beyin için uygundur.' },
    ],
    formation: 'brain',
  },
  {
    id: 'akciger',
    title: 'Akciğer',
    why: 'Uzun süren öksürük, nefes darlığı',
    zone: { x: 24, y: 28, w: 52, h: 22 },
    protocol: 'thorax',
    arms: 'up',
    armsSay: 'Gövde çekiminde kollar başın üstüne alınır. Yanda kalsalar ışını tutar, görüntüyü bozarlardı.',
    range: [292, 568],
    need: [304, 548],
    needSay: ['Akciğerin tepesi dışarıda kaldı.', 'Akciğerin altı dışarıda kaldı.'],
    topo: [240, 640],
    interval: 6,
    thick: [1.5, 3, 8],
    mAs: 110,
    kernels: ['soft', 'lung'],
    sharp: true,
    params: { dfov: 370, recon: 'IR', irLevel: 2 },
    scanSay: 'Hasta derin nefes alıp tutar. Akciğer açılır ve kımıldamaz.',
    windows: [W.akciger, W.yumusak, W.kemik],
    startZ: 420,
    tasks: [
      { id: 'a-trakea', ask: 'Soluk borusuna dokun', match: /trakea|ana bronş/, hint: 'Yukarı kesitlerde, tam ortadaki yuvarlak siyah delik.', z: 340, learned: 'Soluk borusu hava dolu olduğu için simsiyahtır.' },
      { id: 'a-damar', ask: 'Akciğerin içinden geçen bir damara dokun', match: /akciğer (atardamarı|toplardamarı)|pulmoner/, hint: 'Siyah akciğerin içindeki küçük beyaz noktalar ve çizgiler.', z: 420, learned: 'Akciğerin içindeki beyaz noktaların çoğu damardır.' },
      { id: 'a-kalp', ask: 'Kalbi bul ve dokun', match: /atriyum|sağ ventrikül|sol ventrikül|miyokard|papiller|perikard/, hint: 'Ortada, biraz sola yatık büyük yuvarlak. Ekranda sağda durur, çünkü hastanın solu ekranın sağındadır.', z: 462, learned: 'Ekranın sağı, hastanın solu demektir.' },
    ],
    whatIfs: [
      { id: 'nefes', label: 'Hasta nefesini tutmasaydı', breathing: 'deep', params: { rotTime: 1 }, z: 516, win: 'yumusak', say: 'Çekim sürerken karaciğer ve diyafram oynadı. Kenarlar çift göründü, çizgiler çıktı.', learned: 'Çekim sırasında hareket, kenarları ikiye katlar.' },
      { id: 'az', label: 'Işını 5 kat azaltsaydık', params: { mAs: 22 }, say: 'Akciğer yine okunuyor! Havanın içindeki damarlar çok zıt olduğu için düşük ışın yetiyor. Akciğer taramaları bu yüzden düşük ışınla yapılır.', learned: 'Akciğer taramasında düşük ışın yeterli olur.' },
      { id: 'kalin', label: 'Kesiti 10 mm yapsaydık', params: { thickness: 10 }, say: 'İnce damarlar silikleşti. 1 cm kalınlığın ortalaması alınınca küçük şeyler kaybolur.', learned: 'Küçük nodül aramak için ince kesit gerekir.' },
    ],
    formation: 'thorax',
  },
  {
    id: 'karin',
    title: 'Karın',
    why: 'Karın ağrısı, organlara bakmak',
    zone: { x: 23, y: 50.5, w: 54, h: 20.5 },
    protocol: 'abdomen',
    arms: 'up',
    armsSay: 'Gövde çekiminde kollar başın üstüne alınır. Yanda kalsalar ışını tutar, görüntüyü bozarlardı.',
    range: [500, 820],
    need: [516, 790],
    needSay: ['Karaciğerin üstü dışarıda kaldı.', 'Karnın alt kısmı dışarıda kaldı.'],
    topo: [440, 920],
    interval: 8,
    thick: [2, 5, 10],
    mAs: 170,
    kernels: ['soft', 'bone'],
    sharp: false,
    params: { dfov: 380, recon: 'IR', irLevel: 2, contrast: true, phaseId: 'portal', delay: 70 },
    contrastSay: 'Koldan kontrast madde verildi. Organlara yayılması için 70 saniye beklenir; burada beklemeyi atlıyoruz.',
    scanSay: 'Hasta nefesini tutar. Karaciğer nefesle birkaç santim oynadığı için bu önemli.',
    windows: [W.yumusak, W.karaciger, W.kemik],
    startZ: 612,
    tasks: [
      { id: 'k-karaciger', ask: 'Karaciğere dokun', match: /karaciğer|kaudat lob/, hint: 'Karnın en büyük organı. Ekranın solunda, yani hastanın sağında.', z: 580, learned: 'Karaciğer hastanın sağındadır, ekranda solda görünür.' },
      { id: 'k-bobrek', ask: 'Bir böbreğe dokun', match: /böbrek|renal sinüs|renal pelvis/, hint: 'Omurganın iki yanında, parlak kenarlı fasulye biçimli organlar.', z: 620, learned: 'Böbrekler kontrast maddeyi topladığı için parlak görünür.' },
      { id: 'k-aort', ask: 'Vücudun ana damarına (aort) dokun', match: /^aorta$/, hint: 'Omurganın hemen önündeki parlak yuvarlak. Yanındaki ikinci yuvarlak ise ana toplardamar.', z: 660, learned: 'Aort omurganın önünden iner ve kontrastla parlar.' },
    ],
    whatIfs: [
      { id: 'kontrastsiz', label: 'Kontrast madde vermeseydik', params: { contrast: false }, say: 'Damarlar ve organlar aynı griye büründü. Kontrast madde kanı parlatır, organları ayırır.', learned: 'Kontrast madde damarları ve organları ayırt etmeyi kolaylaştırır.' },
      { id: 'kollar', label: 'Kollar yanda kalsaydı', cfg: { arms: 'down' }, params: { dfov: 480, mAs: 80 }, say: 'Işın önce kol kemiklerini geçmek zorunda kaldı. Kollar hizasında yatay çizgiler ve kum oluştu.', learned: 'Kollar yanda kalırsa görüntüde yatay çizgiler oluşur.' },
      { id: 'az', label: 'Işını 5 kat azaltsaydık', params: { mAs: 34 }, say: 'Görüntü kumlandı. Karaciğerdeki küçük damarları seçmek zorlaştı.', learned: 'Az ışın, daha kumlu görüntü demektir.' },
    ],
    formation: 'abdomen',
  },
  {
    id: 'damar',
    title: 'Damarlar (aort)',
    why: 'Ani göğüs veya sırt ağrısı',
    zone: { x: 43, y: 29, w: 14, h: 33 },
    protocol: 'cta',
    arms: 'up',
    armsSay: 'Gövde çekiminde kollar başın üstüne alınır. Yanda kalsalar ışını tutar, görüntüyü bozarlardı.',
    range: [330, 730],
    need: [345, 700],
    needSay: ['Aortun üst kavisi dışarıda kaldı.', 'Aortun alt ucu dışarıda kaldı.'],
    topo: [280, 820],
    interval: 8,
    thick: [1.5, 3, 8],
    mAs: 140,
    kernels: ['soft', 'bone'],
    sharp: false,
    params: { dfov: 360, recon: 'IR', irLevel: 2, contrast: true, phaseId: 'cta', delay: 24, rows: 128, rotTime: 0.5, pitch: 1.1 },
    contrastSay: 'Koldan hızlıca kontrast madde verildi. 24 saniye sonra tam aorttan geçer; burada beklemeyi atlıyoruz.',
    scanSay: 'Çekim, kontrast maddenin aorttan geçtiği birkaç saniyeye denk getirilir.',
    windows: [W.damar, W.yumusak, W.kemik],
    startZ: 420,
    tasks: [
      { id: 'd-aort', ask: 'İnen aorta dokun', match: /^aorta$/, hint: 'Omurganın hemen önünde ve biraz solunda duran parlak yuvarlak.', z: 470, learned: 'Aort omurganın önünden aşağı iner.' },
      { id: 'd-kalp', ask: 'Kalbin içindeki kana dokun', match: /atriyum|sağ ventrikül|sol ventrikül/, hint: 'Göğsün ortasındaki parlak odacıklar.', z: 455, learned: 'Kontrast madde kanla birlikte kalbin odacıklarını da parlatır.' },
      { id: 'd-bobrek', ask: 'Bir böbreğe dokun', match: /böbrek/, hint: 'Aşağı kesitlere in. Omurganın iki yanında, kenarı parlak organlar.', z: 620, learned: 'Erken çekimde böbreğin yalnızca kenarı parlar, çünkü kan önce oraya gelir.' },
    ],
    whatIfs: [
      { id: 'kv', label: '80 kV ile çekseydik', params: { kVp: 80, mAs: 260 }, say: 'Damarlar daha da parladı. Düşük kV, kontrast maddenin içindeki iyodu daha görünür yapar.', learned: 'Düşük kV, kontrast maddeli damarları daha parlak gösterir.' },
      { id: 'kontrastsiz', label: 'Kontrast madde vermeseydik', params: { contrast: false }, say: 'Aort ortadan kayboldu gibi. Kan ile kas neredeyse aynı yoğunlukta olduğu için ayırt edilemiyor.', learned: 'Kontrast madde olmadan damar ile kas aynı görünür.' },
      { id: 'kalin', label: 'Kesiti 10 mm yapsaydık', params: { thickness: 10 }, say: 'İnce damar dalları silindi. Damar çekimlerinde ince kesit bu yüzden şart.', learned: 'Damar çekimlerinde ince kesit gerekir.' },
    ],
    formation: 'thorax',
  },
  {
    id: 'kalca',
    title: 'Protezli kalça',
    why: 'Metal görüntüyü nasıl bozar?',
    zone: { x: 22, y: 74, w: 24, h: 14 },
    protocol: 'pelvis',
    arms: 'up',
    armsSay: 'Gövde çekiminde kollar başın üstüne alınır. Yanda kalsalar ışını tutar, görüntüyü bozarlardı.',
    range: [806, 930],
    need: [830, 910],
    needSay: ['Kalça ekleminin üstü dışarıda kaldı.', 'Kalça ekleminin altı dışarıda kaldı.'],
    topo: [680, 1060],
    interval: 5,
    thick: [2, 4, 8],
    mAs: 220,
    kernels: ['soft', 'bone'],
    sharp: false,
    params: { dfov: 390, recon: 'FBP', mar: false, kVp: 140 },
    scanSay: 'Bu bölge nefesle oynamaz. Hastanın kımıldamaması yeter.',
    windows: [W.yumusak, W.kemik, W.metal],
    startZ: 868,
    tasks: [
      { id: 'p-metal', ask: 'Metal proteze dokun', match: /protez|asetabular kap|femoral stem/, hint: 'Ekranın solundaki en parlak yuvarlak. Çevresine ışın gibi çizgiler saçıyor.', z: 868, learned: 'Metal ışını neredeyse tamamen durdurur ve çevresine çizgiler saçar.' },
      { id: 'p-mesane', ask: 'İdrar torbasına (mesane) dokun', match: /mesane/, hint: 'Ortada, önde duran koyu gri yuvarlak.', z: 858, learned: 'Mesanede idrar vardır; su yoğunluğunda olduğu için kaslardan koyu görünür.' },
      { id: 'p-femur', ask: 'Sağlam taraftaki uyluk kemiğine dokun', match: /uyluk kemiği/, hint: 'Ekranın sağında, yani hastanın solunda.', z: 880, learned: 'Uyluk kemiğinin başı, leğen kemiğindeki yuvada döner.' },
    ],
    whatIfs: [
      { id: 'mar', label: 'Metal düzeltmesini açsaydık', params: { mar: true }, split: 0.27, say: 'Çizgilerin çoğu silindi. Bilgisayar, metalin bozduğu ölçümleri komşularına bakarak tahmin etti.', learned: 'Metal düzeltmesi, bozuk ölçümleri komşularından tahmin eder.' },
      { id: 'yok', label: 'Protez hiç olmasaydı', cfg: { implant: 'none' }, split: 0.27, say: 'Tertemiz bir görüntü. Çizgilerin tek kaynağı metalmiş.', learned: 'Çizgilerin kaynağı metaldir; hastada böyle bir şey yoktur.' },
      { id: 'kv', label: 'Daha zayıf ışınla (80 kV) çekseydik', params: { kVp: 80, mAs: 260 }, split: 0.27, say: 'Çizgiler arttı. Zayıf ışın metali hiç geçemiyor; bu yüzden metalde yüksek kV seçilir.', learned: 'Metal varsa daha güçlü ışın (yüksek kV) kullanılır.' },
    ],
    formation: 'pelvis',
  },
];

export const regionById = (id: RegionId | null): Region | null => REGIONS_EASY.find((r) => r.id === id) ?? null;

/* ------------------------------------------------------------------ */
/* Sorular                                                              */
/* ------------------------------------------------------------------ */

export interface Quiz {
  q: string;
  a: string[];
  ok: number;
  why: string;
  learned: string;
}

export const QUIZ: Record<'ortala' | 'on' | 'ayar' | 'cek' | 'ders', Quiz> = {
  ortala: {
    q: 'Hasta neden halkanın tam ortasına getirilir?',
    a: ['Işın ortaya göre ayarlıdır', 'Daha rahat yatsın diye', 'Masa ancak orada durur'],
    ok: 0,
    why: 'Işın demeti, ortadaki bir vücuda göre şekillendirilir. Hasta alçakta kalırsa hem görüntü kumlanır hem deri gereksiz ışın alır.',
    learned: 'Hasta ortalanınca hem görüntü temiz olur hem gereksiz ışın alınmaz.',
  },
  on: {
    q: 'Ön görüntü ne işe yarar?',
    a: ['Hastalığı göstermeye', 'Nereden nereye çekileceğini seçmeye', 'Cihazı ısıtmaya'],
    ok: 1,
    why: 'Ön görüntü düz bir röntgendir. Üzerinde aralığı seçeriz; cihaz da vücudun kalınlığını buradan öğrenip ışını ayarlar.',
    learned: 'Önce düz bir ön görüntü alınır, çekim aralığı onun üzerinde seçilir.',
  },
  ayar: {
    q: 'Işını 4 kat azaltırsak görüntüdeki kum ne olur?',
    a: ['Hiç değişmez', '2 katına çıkar', '4 katına çıkar'],
    ok: 1,
    why: 'Kum, ışın miktarının kareköküyle ters değişir. 4 kat az ışın, 2 kat kum demektir.',
    learned: 'Işın 4 kat azalınca kum 2 katına çıkar.',
  },
  cek: {
    q: 'Tüp neden hastanın çevresinde döner?',
    a: ['Her açıdan bir gölge toplamak için', 'Isınmamak için', 'Hastayı taramak için ışığa ihtiyaç var'],
    ok: 0,
    why: 'Tek açıdan bakınca organlar üst üste biner. Yüzlerce açıdan toplanan gölgelerden bilgisayar kesiti hesaplar.',
    learned: 'BT, yüzlerce açıdan toplanan gölgelerden kesit hesaplar.',
  },
  ders: {
    q: 'Daha az açıdan baksaydık ne olurdu?',
    a: ['Görüntü renkli olurdu', 'Görüntüde çizgiler kalırdı', 'Hiçbir şey değişmezdi'],
    ok: 1,
    why: 'Az açı, gölgeler arasında boşluk bırakır. Boşluklar görüntüde ışınsal çizgilere dönüşür.',
    learned: 'Yeterince açıdan bakılmazsa görüntüde çizgiler kalır.',
  },
};

/* ------------------------------------------------------------------ */
/* Sözlük                                                               */
/* ------------------------------------------------------------------ */

export interface Term {
  id: string;
  title: string;
  text: string;
  /** uzman panelindeki satır etiketleri (yanında "?" çıkar) */
  labels?: string[];
}

export const GLOSSARY: Term[] = [
  { id: 'bt', title: 'BT (bilgisayarlı tomografi)', text: 'X-ışını tüpü vücudun çevresinde döner, karşısındaki dedektör gölgeleri ölçer. Bilgisayar bu gölgelerden vücudun içini dilim dilim hesaplar.' },
  { id: 'gantri', title: 'Gantri', text: 'Cihazın halka biçimindeki gövdesi. Tüp ve dedektör bunun içinde döner.' },
  { id: 'kesit', title: 'Kesit', text: 'Vücudun ekmek dilimi gibi tek bir dilimi. Hastanın ayak ucundan bakıyormuşsun gibi gösterilir: ekranın solu, hastanın sağıdır.' },
  { id: 'kesit-kalinligi', title: 'Kesit kalınlığı', text: 'Bir dilimin kaç milimetre olduğu. İnce dilim küçük ayrıntıyı gösterir ama kumludur; kalın dilim temizdir ama ayrıntıyı siler.', labels: ['Kesit kalınlığı', 'Kesit'] },
  { id: 'aralik', title: 'Kesit aralığı', text: 'Art arda iki kesitin merkezleri arasındaki uzaklık. Kalınlıktan büyük olursa arada bakılmayan boşluk kalır.', labels: ['Aralık (increment)', 'Aralık'] },
  { id: 'kum', title: 'Kum (gürültü)', text: 'Görüntüdeki rastgele tanecikler. Dedektöre az foton ulaşınca artar. Ölçüsü, düz bir bölgedeki HU oynamasıdır.' },
  { id: 'doz', title: 'Doz', text: 'Hastanın aldığı X-ışını miktarı. Dünyada bir insan doğadan yılda ortalama 2,4 mSv alır; karşılaştırmayı bununla yapıyoruz.', labels: ['DLP', 'CTDIvol'] },
  { id: 'hu', title: 'HU (Hounsfield birimi)', text: 'BT’nin yoğunluk ölçüsü. Hava −1000, yağ yaklaşık −100, su 0, organlar 30–70, sert kemik 1000 ve üstüdür.' },
  { id: 'pencere', title: 'Pencere', text: 'BT binlerce gri ton ölçer, göz hepsini ayıramaz. Pencere, hangi yoğunluk aralığının ekrana yayılacağını seçer. Ölçüm değişmez, yalnızca görünüş değişir.' },
  { id: 'kontrast', title: 'Kontrast madde', text: 'Damardan verilen iyotlu sıvı. İyot ışını çok tuttuğu için kan ve kanlanan organlar parlar.', labels: ['İV kontrast', 'Faz', 'Gecikme'] },
  { id: 'kvp', title: 'kV (tüp gerilimi)', text: 'Işının gücü. Yüksek kV vücudu daha kolay geçer; düşük kV, kontrast maddeyi daha parlak gösterir.', labels: ['Tüp gerilimi', 'Tüp gerilimi (kVp)', 'kVp'] },
  { id: 'mas', title: 'mAs (ışın miktarı)', text: 'Tüpten çıkan foton sayısını belirler. Artınca görüntü temizlenir ama doz da aynı oranda artar.', labels: ['Tüp akımı', 'mAs', 'mAs / rotasyon', 'Etkin mAs', 'Tüp yükü (mAs)'] },
  { id: 'atcm', title: 'Otomatik ışın ayarı (ATCM)', text: 'Cihaz ışını vücudun kalınlığına göre kendisi artırıp azaltır: omuzda çok, boyunda az.', labels: ['ATCM', 'Otomatik mA (ATCM)', 'mA modülasyonu'] },
  { id: 'pitch', title: 'Pitch', text: 'Tüp bir tur dönerken masanın ne kadar ilerlediği. Büyük pitch daha hızlı ve daha az ışınlı çekimdir.', labels: ['Pitch'] },
  { id: 'rotasyon', title: 'Dönüş süresi', text: 'Tüpün bir turunu kaç saniyede attığı. Kısa süre hareket bulanıklığını azaltır.', labels: ['Rotasyon', 'Rotasyon süresi'] },
  { id: 'kolimasyon', title: 'Kolimasyon', text: 'Işın demetinin genişliği. Geniş demet daha çok kesiti birden çeker ama saçılan ışın da artar.', labels: ['Kolimasyon'] },
  { id: 'sacilma', title: 'Saçılma', text: 'Vücutta yön değiştiren ışınlar dedektöre yanlış yerden girer ve görüntüyü soluklaştırır. Düzeltme, bunu hesaplayıp çıkarır.', labels: ['Saçılma düzeltmesi'] },
  { id: 'filtre', title: 'Filtre (kernel)', text: 'Görüntüyü hesaplarken kullanılan keskinlik ayarı. Keskin filtre kenarları belirginleştirir ama kumu da artırır.', labels: ['Kernel'] },
  { id: 'iteratif', title: 'İteratif hesaplama', text: 'Bilgisayar bir görüntü tahmin eder, bundan çıkacak gölgeleri hesaplayıp gerçek ölçümle karşılaştırır ve tahmini düzeltir. Bunu tekrarladıkça kum azalır.', labels: ['Algoritma', 'IR seviyesi'] },
  { id: 'mar', title: 'Metal düzeltmesi (MAR)', text: 'Metalin bozduğu ölçümleri çevresindeki sağlam ölçümlerden tahmin ederek çizgileri azaltır.', labels: ['Metal artefakt azaltma', 'MAR'] },
  { id: 'fov', title: 'Görüntü alanı (FOV)', text: 'Ekrana kaç santimlik bir alanın sığacağı. Küçük alan, aynı pikselle daha çok ayrıntı demektir.', labels: ['Rekon FOV (DFOV)', 'DFOV'] },
  { id: 'matris', title: 'Matris', text: 'Kesitin kaç piksele bölündüğü. 512, yani 512×512 piksel en yaygın olanıdır.', labels: ['Matris'] },
  { id: 'topogram', title: 'Ön görüntü (topogram)', text: 'Asıl çekimden önce alınan düz röntgen. Çekilecek aralık bunun üzerinde seçilir.', labels: ['Projeksiyon'] },
  { id: 'artefakt', title: 'Artefakt', text: 'Görüntüde olup hastada olmayan şey: çizgi, gölge, halka. Metal, hareket veya az ışın yüzünden oluşur.' },
  { id: 'sinogram', title: 'Sinogram', text: 'Bütün açılardan toplanan gölgelerin alt alta dizilmiş hâli. Bilgisayarın kesiti hesapladığı ham veri budur.' },
];

export const termByLabel = (label: string): Term | null => GLOSSARY.find((t) => t.labels?.includes(label)) ?? null;
export const termById = (id: string): Term | null => GLOSSARY.find((t) => t.id === id) ?? null;

/* ------------------------------------------------------------------ */
/* Dokunulan yapının sade adı                                           */
/* ------------------------------------------------------------------ */

const KAS = 'Yumuşak doku. İçindeki ince koyu çizgiler yağdır.';
/** İlk eşleşen satır geçerlidir: özel adlar, benzer adlı genel satırlardan önce gelir. */
const NAMES: [RegExp, string, string][] = [
  [/yağ planı|mezorektal|perirenal|kaslar arası yağ|karın içi yağ/, 'Yağ', 'Organların ve kasların arasını dolduran yağ. Sudan hafif olduğu için koyu gri görünür.'],
  [/interkostal|sternokleido|levator skapula|subskapularis|(geni|mil|om)ohiyoid|spinatus|subklavius|damak kasları|stiloid kasları|dudak kası|yanak kası|yüz kasları/, 'Kas', KAS],
  [/^dil( \(|$)/, 'Dil', 'Neredeyse tümü kastır. İçindeki yağ yüzünden boyun kaslarından biraz koyu görünür.'],
  [/parotis|submandibuler|tükürük/, 'Tükürük bezi', 'Tükürük üretir. İçinde yağ bulunduğu için kaslardan koyu görünebilir.'],
  [/bademcik/, 'Bademcik (tonsil)', 'Boğazın iki yanındaki bağışıklık dokusu.'],
  [/yumuşak damak/, 'Yumuşak damak', 'Ağzın tavanının arkadaki hareketli bölümü. Küçük dil de buna bağlıdır.'],
  [/ağız içi doku/, 'Diş eti ve damak dokusu', 'Çene kemiklerini ve ağzın içini örten yumuşak doku.'],
  [/^maksilla \(diş/, 'Üst çene kemiği', 'Üst dişlerin köklerini tutar. Hemen üstünde sinüs boşluğu vardır.'],
  [/^mandibula$/, 'Alt çene kemiği', 'Yüzün tek hareketli kemiği. Alt dişleri taşır.'],
  [/mandibular kanal/, 'Alt çene siniri kanalı', 'Alt dişlerin siniri bu kemik tünelden geçer. Diş hekimi iğneyi bu sinire yapar.'],
  [/metal diş dolgusu/, 'Metal diş dolgusu', 'Işını neredeyse tamamen durdurur. Çevresine çizgiler saçar.'],
  [/brakiyal pleksus/, 'Kol sinirleri (brakiyal pleksus)', 'Boyundan çıkıp kola giden sinir demetleri.'],
  [/retromandibular ven|yüz veni|safen ven|yüzeyel toplardamar/, 'Toplardamar', 'Kirli kanı kalbe geri taşır.'],
  [/aort duvarı kals|koroner kals|prostat kals/, 'Kireçlenme', 'Damarda ya da dokuda biriken kalsiyum. Kemik gibi bembeyaz görünür.'],
  [/^omurilik$|sakral sinir/, 'Omurilik ve sinirler', 'Beyinden vücuda giden sinir demeti. Omurganın içindeki kanaldan geçer.'],
  [/protez kabının/, 'Protezin plastik yuvası', 'Metal başın içinde döndüğü plastik gömlek. Metalin tersine ışını az tutar.'],
  [/protez|asetabular kap|femoral stem|pedikül|^rod$/, 'Metal protez', 'Titanyum ve krom-kobalt alaşımı. Işını neredeyse tamamen durdurur.'],
  [/lateral ventrikül|3\. ventrikül|4\. ventrikül/, 'Beyin karıncığı (ventrikül)', 'İçi beyin omurilik sıvısı dolu boşluk. Su gibi olduğu için koyu görünür.'],
  [/omurilik sıvısı|sulkus|sisterna|silvian/, 'Beyin omurilik sıvısı', 'Beyni saran ve kıvrımların arasını dolduran sıvı.'],
  [/gri cevher|insula|temporal lob|oksipital lob|frontal lob/, 'Beyin kabuğu (gri cevher)', 'Sinir hücrelerinin gövdeleri burada. İçteki beyaz cevherden biraz açık görünür.'],
  [/beyaz cevher|mezensefalon|pons|^medulla$/, 'Beyaz cevher', 'Beyin bölgelerini birbirine bağlayan lifler. Yağlı kılıfları yüzünden biraz koyudur.'],
  [/beyincik/, 'Beyincik', 'Dengeyi ve hareketlerin uyumunu sağlar.'],
  [/kaudat nükleus|putamen|pallidus|talamus/, 'Beynin derin çekirdekleri', 'Hareketi ve duyuları düzenleyen gri cevher kümeleri.'],
  [/tentoryum/, 'Beyincik çadırı (tentoryum)', 'Beyin ile beyinciği ayıran gergin zar.'],
  [/falks/, 'Beyin zarı (falks)', 'İki beyin yarımküresini ayıran ince, sert zar.'],
  [/pineal/, 'Pineal bez kireçlenmesi', 'Yetişkinlerde çok sık görülen zararsız bir kireçlenme.'],
  [/koroid/, 'Koroid pleksus', 'Beyin omurilik sıvısını üreten doku. Sıkça kireçlenir.'],
  [/venöz|sagittal sinüs|transvers sinüs|düz sinüs/, 'Beynin toplardamarı', 'Beyinden dönen kanı toplayan geniş damar.'],
  [/baziler|MCA|ACA|PCA/, 'Beyin atardamarı', 'Beyne kan taşıyan damarlardan biri.'],
  [/orta kulak kemikçik/, 'Kulak kemikçikleri', 'Sesi iç kulağa ileten, vücudun en küçük kemikleri.'],
  [/iç kulak/, 'İç kulak', 'İşitme ve denge organı. Vücudun en sert kemiğinin içindedir.'],
  [/mastoid hava/, 'Kulak arkası hava hücreleri', 'Kulağın arkasındaki kemiğin içi arı peteği gibi hava doludur.'],
  [/kafatası|frontal kemik|petröz|klivus|sfenoid (gövde|büyük)|mastoid/, 'Kafatası', 'Beyni koruyan kemik. Işını çok tuttuğu için beyazdır.'],
  [/burun mukozası|konka|geniz duvarı|farinks duvarı/, 'Burun ve boğaz duvarı', 'Hava yolunu döşeyen yumuşak doku.'],
  [/frontal sinüs|maksiller sinüs$|sfenoid sinüs|etmoid|nazal kavite|farinks|ağız boşluğu|kulak yolu|orta kulak|vallekula/, 'Hava boşluğu', 'Yüzdeki ve boyundaki hava dolu boşluklar siyah görünür.'],
  [/sklera|vitreus|lens|göz kapağı|gözyaşı|orbita|rektus$|optik/, 'Göz çukuru', 'Göz küresi, onu oynatan kaslar ve çevresindeki yağ.'],
  [/^diş/, 'Diş', 'Mine tabakası vücudun en sert dokusudur, bu yüzden çok parlaktır.'],
  [/yüz kemiği|stiloid|maksiller sinüs duvarı|zigoma|damak|mandibula|koronoid|kondil|alveol|hiyoid|septum/, 'Yüz kemiği', 'Yüzün iskeletini oluşturan kemiklerden biri.'],
  [/trakea/, 'Soluk borusu (trakea)', 'Havayı akciğerlere taşır. İçi hava dolu olduğu için siyahtır.'],
  [/ana bronş|bronş/, 'Bronş', 'Soluk borusunun akciğer içindeki dalı.'],
  [/fissürü \(lob/, 'Akciğer lob sınırı', 'Akciğeri loblara ayıran incecik zar.'],
  [/akciğer atardamarı|akciğer toplardamarı|pulmoner/, 'Akciğer damarı', 'Kalp ile akciğer arasında kan taşır. Hava içinde beyaz görünür.'],
  [/^akciğer$/, 'Akciğer', 'Büyük kısmı hava olduğu için neredeyse siyah görünür.'],
  [/sol ventrikül|sağ ventrikül|atriyum/, 'Kalp odacığı', 'Kalbin kan dolu boşluklarından biri.'],
  [/miyokard|papiller/, 'Kalp kası', 'Kasılarak kanı pompalayan duvar.'],
  [/perikard|epikard/, 'Kalp çevresi', 'Kalbi saran zar ve ince yağ tabakası.'],
  [/LAD|RCA|koroner/, 'Kalp damarı (koroner)', 'Kalp kasını besleyen küçük atardamar.'],
  [/^aorta$/, 'Aort', 'Vücudun en büyük atardamarı. Kanı kalpten bütün organlara taşır.'],
  [/IVC|SVC|iliak ven|renal ven|brakiyosefalik ven|subklavyen ven|juguler|azigos/, 'Toplardamar', 'Kirli kanı kalbe geri taşır.'],
  [/portal|hepatik ven|SMV|IMV|splenik ven|mezenter(ik ven| toplardamarı)/, 'Karaciğer ve bağırsak toplardamarı', 'Bağırsaktan ve karaciğerden dönen kanı taşır.'],
  [/arter|atardamar|SMA|IMA|çölyak|karotis|internal iliak|internal torasik/, 'Atardamar', 'Temiz kanı organlara taşır.'],
  [/özofagus/, 'Yemek borusu', 'Yiyecekleri mideye taşır.'],
  [/karaciğer|kaudat lob|lig\. teres/, 'Karaciğer', 'Karnın en büyük organı. Hastanın sağında durur.'],
  [/safra kanalı/, 'Safra kanalı', 'Safrayı karaciğerden on iki parmak bağırsağına taşıyan ince boru.'],
  [/safra/, 'Safra kesesi', 'Safrayı depolar. İçi sıvı dolu olduğu için karaciğerden koyudur.'],
  [/dalak/, 'Dalak', 'Kanı süzer. Hastanın sol üst karnındadır.'],
  [/pankrea/, 'Pankreas', 'Sindirim enzimleri ve insülin üretir. Midenin arkasındadır.'],
  [/^mide( |$)/, 'Mide', 'Hasta sırtüstü yattığı için gaz önde, sıvı arkada toplanır.'],
  [/duodenum/, 'On iki parmak bağırsağı (duodenum)', 'İnce bağırsağın midenin hemen ardındaki ilk bölümü. Safra ve pankreas sıvısı buraya akar.'],
  [/apendiks/, 'Apandis (apendiks)', 'Kör bağırsaktan çıkan, parmak gibi ince uzantı. İltihabına apandisit denir.'],
  [/^çekum$/, 'Kör bağırsak (çekum)', 'Kalın bağırsağın başladığı geniş kese. Hastanın sağ alt karnındadır.'],
  [/^rektum$/, 'Kalın bağırsağın son bölümü (rektum)', 'Dışkının atılmadan önce biriktiği düz bölüm. Kuyruk sokumunun önündedir.'],
  [/anal kanal/, 'Makat kanalı', 'Bağırsağın son birkaç santimi. Çevresini sıkma kasları sarar.'],
  [/ince barsak|^barsak gazı/, 'İnce bağırsak', 'Besinlerin emildiği uzun boru. Kesitte halkalar hâlinde görünür.'],
  [/kolon|gaita/, 'Kalın bağırsak', 'İçindeki dışkı ve gaz yüzünden benekli görünür.'],
  [/adrenal/, 'Böbrek üstü bezi', 'Hormon üreten, ters V biçimli küçük bez.'],
  [/böbrek|renal sinüs|renal pelvis|kaliks/, 'Böbrek', 'Kanı süzüp idrar üretir. Kontrast maddeyi topladığı için parlar.'],
  [/üreter/, 'İdrar borusu (üreter)', 'İdrarı böbrekten mesaneye taşıyan ince boru.'],
  [/mesane/, 'İdrar torbası (mesane)', 'İçindeki idrar su yoğunluğundadır.'],
  [/prostat|seminal|spermatik/, 'Prostat ve çevresi', 'Mesanenin hemen altında yer alır.'],
  [/ses telleri/, 'Ses telleri', 'Soluk verirken titreşip sesi oluşturan iki kıvrım.'],
  [/gırtlak (duvarı|\()/, 'Gırtlak', 'Soluk borusunun ağzı. Ses telleri burada, tiroit kıkırdağının içindedir.'],
  [/tiroid (bezi|lobu|istmusu)/, 'Tiroit bezi', 'Doğal olarak iyot tuttuğu için kendiliğinden parlak görünür.'],
  [/lenf/, 'Lenf düğümü', 'Bağışıklık sisteminin küçük süzgeçleri.'],
  [/patella/, 'Diz kapağı', 'Dizin önündeki küçük, yuvarlak kemik.'],
  [/uyluk kemiği/, 'Uyluk kemiği', 'Vücudun en uzun kemiği. Dışı sert kabuk, içi ilik doludur.'],
  [/sakroiliyak/, 'Kuyruk sokumu eklemi (sakroiliyak)', 'Kuyruk sokumu kemiği ile leğen kemiği arasındaki dar eklem.'],
  [/simfizis/, 'Çatı eklemi (simfizis)', 'İki leğen kemiğinin önde birleştiği kıkırdaklı yer.'],
  [/^sakrum/, 'Kuyruk sokumu kemiği (sakrum)', 'Omurganın leğen kemikleri arasına oturan geniş son bölümü.'],
  [/leğen kemiği/, 'Leğen kemiği', 'Omurga ile bacakları birbirine bağlar.'],
  [/kalça eklemi|fovea/, 'Kalça eklemi', 'Uyluk kemiği ile leğen kemiği arasındaki kıkırdaklı boşluk.'],
  [/kaburga/, 'Kaburga', 'Göğüs kafesini oluşturur. Eğik indiği için kesitte parça parça görünür.'],
  [/kıkırda[kğ]|krikoid|epiglot/, 'Kıkırdak', 'Kemikten yumuşak, kastan sert esnek doku.'],
  [/sternum/, 'Göğüs kemiği', 'Kaburgaların önde birleştiği yassı kemik.'],
  [/klavikula/, 'Köprücük kemiği', 'Omuzu göğüs kemiğine bağlar.'],
  [/skapula/, 'Kürek kemiği', 'Sırtın üst kısmındaki yassı kemik.'],
  [/el kemikleri/, 'El kemikleri', 'Elde bilekten parmak uçlarına kadar 27 kemik vardır.'],
  [/humerus|radius|ulna/, 'Kol kemiği', 'Kolun içindeki uzun kemiklerden biri.'],
  [/tibia|fibula/, 'Bacak kemiği', 'Diz ile ayak bileği arasındaki kemik.'],
  [/spinal kanal/, 'Omurilik kanalı', 'Omuriliğin geçtiği kemik tünel.'],
  [/omurga|omur|disk/, 'Omurga', 'Vücudu taşır, içinden geçen omuriliği korur.'],
  [/diyafram/, 'Diyafram', 'Nefes almayı sağlayan ana kas. Göğüsle karnı ayırır.'],
  [/biseps|triseps|semitendinosus|semimembranosus|kol kasları|el kasları|psoas|iliakus|erektör|quadratus|gluteus|deltoid|omuz kuşağı|kas(ı|ları)?( |\)|$)|obturator|sternokleido|trapez|semispinalis|splenius|oblikus|rektus kapitis|levator|skalen|pterigoid|temporalis|masseter|longus|rektus kılıfı|adduktor|grasilis|latissimus|longissimus|iliokostalis|multifidus|pektineus|piriformis|femoris|romboid|sartorius|serratus|^teres|tensor fasya|vastus|gövde duvarı|bacaklar/, 'Kas', KAS],
  [/deri altı yağ|yağ|mediasten|timus|gövde boşluğu/, 'Yağ', 'Sudan hafif olduğu için koyu gri görünür.'],
  [/kafa derisi/, 'Kafa derisi', 'Derinin altındaki sıkı bağ dokusu tabakası.'],
  [/deri|kalça yarığı|burun|kulak/, 'Deri', 'Vücudun en dış tabakası.'],
  [/masa/, 'Hasta masası', 'Işını az tutsun diye karbon fiberden yapılır.'],
  [/kiriş/, 'Kiriş (tendon)', 'Kası kemiğe bağlayan sağlam bağ dokusu.'],
  [/linea alba|tendon/, 'Bağ dokusu', 'Karın kaslarını ortada birleştiren şerit.'],
];

/** Sade adın yanında gösterilecek anatomik ad; sade ad zaten onu söylüyorsa null. */
export function formalName(raw: string | null, name: string): string | null {
  if (!raw || raw === 'gövde duvarı') return null;
  const a = raw.toLocaleLowerCase('tr'), b = name.toLocaleLowerCase('tr');
  // "Aort" ↔ "aorta" gibi neredeyse aynı adlar yinelenmez
  return b.includes(a) || (a.startsWith(b) && a.length - b.length < 2) ? null : raw.replace(/barsak/g, 'bağırsak');
}

export function friendly(raw: string | null, hu: number): { name: string; info: string } {
  if (!raw) return { name: 'Boşluk (hava)', info: 'Burada vücut yok. Hava ışını hiç tutmadığı için siyahtır.' };
  if (raw === 'gövde duvarı') {
    // boşlukların dolgusu: yoğunluğa göre
    if (hu < -600) return { name: 'Akciğer', info: 'Büyük kısmı hava olduğu için neredeyse siyah görünür.' };
    if (hu < -40) return { name: 'Yağ', info: 'Organların arasını dolduran yağ. Sudan hafif olduğu için koyu gri görünür.' };
  }
  for (const [re, name, info] of NAMES) if (re.test(raw)) return { name, info };
  return { name: raw.charAt(0).toLocaleUpperCase('tr') + raw.slice(1), info: 'Vücudun içindeki yapılardan biri.' };
}

/** HU değerini günlük dile çevirir. */
export function huWords(hu: number): string {
  if (hu < -900) return 'hava';
  if (hu < -400) return 'havalı doku';
  if (hu < -30) return 'yağ';
  if (hu < 18) return 'su gibi';
  if (hu < 90) return 'yumuşak doku';
  if (hu < 180) return 'kontrastla parlamış organ veya süngerimsi kemik';
  if (hu < 600) return 'kontrast maddeli kan ya da kemik';
  if (hu < 2600) return 'sert kemik';
  return 'metal';
}

/** Etkin dozu doğal arka plan ışımasıyla karşılaştırır (dünya ortalaması ≈ 2,4 mSv/yıl). */
export function doseWords(mSv: number): string {
  const days = (mSv / 2.4) * 365;
  if (days < 45) return `${Math.max(1, Math.round(days))} günlük doğal ışıma kadar`;
  const months = days / 30.4;
  if (months < 23) return `${Math.round(months)} aylık doğal ışıma kadar`;
  const y = months / 12;
  return `${y < 10 ? y.toFixed(1).replace('.', ',').replace(',0', '') : Math.round(y)} yıllık doğal ışıma kadar`;
}

export const num = (v: number, d = 0) => v.toFixed(d).replace('.', ',').replace('-', '−');
