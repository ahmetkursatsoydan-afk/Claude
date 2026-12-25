import { useApp, type Step, type ViewMode } from '../state/store';
import { useEasy } from '../easy/store';

const STEPS: { id: Step; l: string }[] = [
  { id: 'patient', l: 'Hasta' },
  { id: 'position', l: 'Konumlandırma' },
  { id: 'topogram', l: 'Topogram' },
  { id: 'plan', l: 'Planlama' },
  { id: 'scan', l: 'Tarama' },
  { id: 'review', l: 'İnceleme' },
];

const VIEWS: { id: ViewMode; l: string }[] = [
  { id: 'room', l: 'Tarama Odası' },
  { id: 'viewer', l: 'Görüntüler' },
  { id: 'formation', l: 'Görüntü Oluşumu' },
  { id: 'physics', l: 'Fizik & Veri' },
];

export function TopBar({ toEasy }: { toEasy: () => void }) {
  const { step, view, set, scan, series } = useApp();
  const idx = STEPS.findIndex((s) => s.id === step);
  return (
    <div className="topbar">
      <div className="brand">
        <b>SIM-CT 256</b>
        <span>Çok kesitli BT simülatörü</span>
      </div>
      <div className="edu-badge" title="Bu uygulama gerçek bir BT cihazını kontrol etmez ve X-ışını üretmez. Tüm anatomik görüntüler analitik/prosedürel sentetik fantomdan üretilir; klinik tanı amaçlı değildir.">
        EĞİTİM AMAÇLI<span> SİMÜLASYON</span> · SENTETİK<span> ANATOMİ</span>
      </div>
      <div className="steps">
        {STEPS.map((s, i) => (
          <div key={s.id} className={'step' + (i < idx ? ' done' : i === idx ? ' active' : '')} title={`${i + 1}. adım: ${s.l}`}>
            {i + 1}
            <span> {s.l}</span>
          </div>
        ))}
      </div>
      <div className="views">
        <span className="dose-chip">
          DLP <b>{scan.dlpAccum.toFixed(0)}</b> mGy·cm · seri <b>{series.length}</b>
        </span>
        <button className="vbtn" onClick={() => useEasy.getState().set({ glossary: '' })}>
          Sözlük
        </button>
        <button className="vbtn" onClick={toEasy}>
          Kolay mod
        </button>
        {VIEWS.map((v) => (
          <button key={v.id} className={'vbtn' + (view === v.id ? ' active' : '')} onClick={() => set({ view: v.id })}>
            {v.l}
          </button>
        ))}
      </div>
    </div>
  );
}
