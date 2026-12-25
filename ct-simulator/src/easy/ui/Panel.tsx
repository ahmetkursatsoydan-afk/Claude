/** Kolay modun yönlendirme paneli: her adımda tek iş, tek büyük düğme ve kısa bir açıklama. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { currentPlan } from '../../app/controller';
import { machine } from '../../app/machine';
import { seriesStore } from '../../app/data';
import { useApp } from '../../state/store';
import { torsoAt } from '../../phantom/anatomy/common';
import scout from '../scout.jpg';
import { doseWords, num, regionById, REGIONS_EASY, type Region, type RegionId } from '../content';
import {
  backToStart, centerForMe, centerOffset, CENTER_TOL, checkRange, chooseRegion, goLook, goScan, goScout, goSettings, layPatient, nearestIndex, rangeForMe, runAll, setChoice, settleCenter, shoot, shootAgain, takeScout, tryWhatIf,
} from '../flow';
import { STEPS, useEasy } from '../store';
import { Bar, Choice, Icon, Meter, More, QuizCard } from './bits';
import { viewerBus } from './EasyViewer';
import { LessonPanel } from './Lesson';

export function EasyPanel({ toPro }: { toPro: (view?: 'formation') => void }) {
  const step = useEasy((s) => s.step);
  const auto = useEasy((s) => s.auto);
  const R = regionById(useEasy((s) => s.region));
  const box = useRef<HTMLDivElement>(null);
  const topo = useApp((s) => s.topo.status);
  // yeni adımda başa dön ve başlığa odaklan (ekran okuyucu için)
  useEffect(() => {
    box.current?.scrollTo({ top: 0 });
  }, [step, topo === 'done']);
  return (
    <div className="ez-panel" ref={box}>
      <Progress />
      {auto ? <AutoRun /> : step === 'sec' || !R ? <Pick /> : step === 'yatir' ? <Lay R={R} /> : step === 'on' ? <Scout R={R} /> : step === 'ayar' ? <Settings R={R} /> : step === 'cek' ? <Shoot R={R} /> : <Look R={R} toPro={toPro} />}
    </div>
  );
}

function Progress() {
  const step = useEasy((s) => s.step);
  const i = STEPS.findIndex((s) => s.id === step);
  return (
    <div className="ez-steps">
      <ol>
        {STEPS.map((s, k) => (
          <li key={s.id} className={k < i ? 'done' : k === i ? 'now' : ''} aria-current={k === i ? 'step' : undefined}>
            <span className="sr">{s.label}</span>
          </li>
        ))}
      </ol>
      <span>
        {i + 1}. adım: {STEPS[i].label}
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------- 1 */
function Pick() {
  const done = useEasy((s) => s.done);
  const learned = useEasy((s) => s.learned);
  const parts = useEasy((s) => s.parts);
  const set = useEasy((s) => s.set);
  const [sel, setSel] = useState<RegionId>(() => REGIONS_EASY.find((r) => !done.includes(r.id) && r.id === 'akciger')?.id ?? REGIONS_EASY.find((r) => !done.includes(r.id))?.id ?? 'akciger');
  const R = regionById(sel)!;
  return (
    <>
      <h1>Hangi bölgeye bakalım?</h1>
      <p>Röntgende bir yere dokun ya da listeden seç. Sonra hastayı birlikte yatırıp tomografisini çekeceğiz.</p>
      <div className="ez-pick">
        <div className="xr">
          <img src={scout} alt="Sentetik hastanın önden röntgeni" />
          {REGIONS_EASY.map((r) => (
            <button key={r.id} aria-label={r.title} aria-pressed={r.id === sel} className={r.id === sel ? 'on' : ''} style={{ left: `${r.zone.x}%`, top: `${r.zone.y}%`, width: `${r.zone.w}%`, height: `${r.zone.h}%` }} onClick={() => setSel(r.id)} />
          ))}
        </div>
        <div className="list" role="radiogroup" aria-label="Bölge">
          {REGIONS_EASY.map((r) => (
            <button key={r.id} role="radio" aria-checked={r.id === sel} className={r.id === sel ? 'on' : ''} onClick={() => setSel(r.id)}>
              <b>
                {r.title}
                {done.includes(r.id) && <Icon n="check" size={18} />}
              </b>
              <span>{r.why}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ez-act">
        <button className="ez-go" onClick={() => chooseRegion(sel)}>
          {R.title} çekimine başla
        </button>
      </div>
      <button className="ez-second" onClick={() => void runAll(sel)}>
        Hazırlığı sen yap, doğrudan görüntülere geçelim
      </button>
      <button className="ez-link" onClick={() => set({ parts: !parts })}>
        {parts ? 'Cihazın parça adlarını gizle' : 'Önce cihazı tanımak istiyorum'}
      </button>
      {learned.length > 0 && <Learned />}
      <p className="ez-note">Buradaki hasta ve bütün görüntüler bilgisayarda üretildi. Gerçek bir cihaz çalışmıyor, gerçek ışın yok; tanı için kullanılamaz.</p>
    </>
  );
}

function AutoRun() {
  const step = useEasy((s) => s.step);
  const scan = useApp((s) => s.scan);
  const loading = useEasy((s) => s.loading);
  const say =
    step === 'yatir' ? (loading ? 'Hasta masaya uzanıyor, masa yükseliyor.' : 'Vücut halkanın ortasına getiriliyor.') : step === 'on' ? 'Çekim aralığını seçmek için önce düz bir röntgen alınıyor.' : scan.status === 'scanning' ? 'Tüp hastanın çevresinde dönüyor, gölgeler toplanıyor.' : 'Tüp dönüşe hazırlanıyor.';
  const p = step === 'yatir' ? 0.2 : step === 'on' ? 0.45 : scan.status === 'scanning' ? 0.6 + 0.4 * scan.progress : 0.58;
  return (
    <>
      <h1>Hazırlığı ben yapıyorum</h1>
      <p aria-live="polite">{say}</p>
      <Bar value={p} xray={scan.status === 'scanning'} />
      <button className="ez-second" onClick={backToStart}>
        Vazgeç
      </button>
    </>
  );
}

/* ---------------------------------------------------------------- 2 */
function Lay({ R }: { R: Region }) {
  const onTable = useApp((s) => s.patient.onTable);
  const loading = useEasy((s) => s.loading);
  const centered = useEasy((s) => s.centered);
  const h = useApp((s) => s.hw.tableH);
  if (!onTable || loading)
    return (
      <>
        <h1>Hastayı masaya al</h1>
        <p>Hasta sırtüstü yatar, başı halkaya yakın durur. {R.armsSay}</p>
        {loading ? (
          <p className="ez-status" role="status">
            {onTable ? 'Masa yükseliyor…' : 'Hasta uzanıyor…'}
          </p>
        ) : (
          <button className="ez-go" onClick={() => void layPatient()}>
            Hastayı masaya al
          </button>
        )}
        <BackLink />
      </>
    );
  const off = centerOffset(h);
  return (
    <>
      <h1>Vücudu halkanın ortasına getir</h1>
      <p>Masa biraz alçakta kaldı. Yükselt tuşunu basılı tut; vücudun ortası kırmızı ışık çizgisine gelince bırak.</p>
      <div className="ez-center">
        <Gauge off={off} head={R.id === 'beyin'} z={(R.range[0] + R.range[1]) / 2} />
        <div className="hold">
          <Hold label="Yükselt" icon="up" dir={1} />
          <Hold label="Alçalt" icon="down" dir={-1} />
        </div>
      </div>
      <p className={'ez-status' + (centered ? ' ok' : '')} role="status">
        {centered ? 'Tam ortada.' : `${num(Math.abs(off) / 10, 1)} cm ${off < 0 ? 'alçakta' : 'yüksekte'}`}
      </p>
      {centered ? (
        <>
          <div className="ez-act">
            <button className="ez-go" onClick={goScout}>
              Devam
            </button>
          </div>
          <QuizCard id="ortala" />
        </>
      ) : (
        <div className="ez-act">
          <button className="ez-second" onClick={() => void centerForMe()}>
            Benim yerime ortala
          </button>
        </div>
      )}
    </>
  );
}

function Hold({ label, icon, dir }: { label: string; icon: 'up' | 'down'; dir: 1 | -1 }) {
  const start = () => {
    machine.timeScale = 1;
    useEasy.getState().set({ centered: false });
    machine.manualH = dir;
  };
  const end = () => {
    if (machine.manualH) settleCenter();
  };
  return (
    <button
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start();
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Icon n={icon} size={26} />
      {label}
    </button>
  );
}

/** Halkanın ayak ucundan görünüşü: vücut kesiti, masa ve lazer çizgileri. */
function Gauge({ off, head, z }: { off: number; head: boolean; z: number }) {
  const L = torsoAt(Math.min(900, Math.max(260, z)), 1);
  const rx = head ? 78 : L?.skin.rx ?? 165, ry = head ? 100 : L?.skin.ry ?? 112;
  const dy = -off; // + aşağı
  const ok = Math.abs(off) <= CENTER_TOL;
  return (
    <svg viewBox="-460 -460 920 920" className={'ez-gauge' + (ok ? ' ok' : '')} role="img" aria-label="Vücudun halka içindeki konumu">
      <circle r="452" className="ring" />
      <circle r="390" className="bore" />
      <clipPath id="ezbore">
        <circle r="390" />
      </clipPath>
      <g clipPath="url(#ezbore)">
        <g transform={`translate(0 ${dy})`}>
          <path d={`M-215 ${ry + 14}h430v30q-215 44-430 0z`} className="tbl" />
          <ellipse rx={rx} ry={ry} className="body" />
          <line x1={-rx} x2={rx} className="mid" />
        </g>
      </g>
      <line x1="-390" x2="390" className="laser" />
      <line y1="-390" y2="390" className="laser" />
    </svg>
  );
}

function BackLink() {
  return (
    <button className="ez-link" onClick={backToStart}>
      Başka bölge seç
    </button>
  );
}

/* ---------------------------------------------------------------- 3 */
function Scout({ R }: { R: Region }) {
  const topo = useApp((s) => s.topo);
  const p = useApp((s) => s.params);
  const T = useApp((s) => s.hw.tableT);
  if (topo.status !== 'done')
    return (
      <>
        <h1>Önce düz bir röntgen</h1>
        <p>Tüp dönmeden, yalnızca masa kayarken tek yönden çekilir. Asıl çekimin nereden başlayıp nerede biteceğini bunun üzerinde seçeceğiz.</p>
        {topo.status === 'acquiring' ? (
          <>
            <p className="ez-status" role="status">
              Masa kayıyor, röntgen satır satır oluşuyor…
            </p>
            <Bar value={(T - topo.z0) / Math.max(1, topo.z1 - topo.z0)} xray />
          </>
        ) : (
          <button className="ez-go" onClick={() => void takeScout()}>
            Ön görüntüyü çek
          </button>
        )}
      </>
    );
  const a = Math.min(p.scanStart, p.scanEnd), b = Math.max(p.scanStart, p.scanEnd);
  const c = checkRange(R, a, b);
  const what = R.id === 'beyin' ? 'Beynin tamamı' : R.id === 'akciger' ? 'Akciğerlerin tamamı' : R.id === 'karin' ? 'Karaciğerden leğen kemiğine kadar olan bölüm' : R.id === 'damar' ? 'Aort kavisinden böbreklere kadar olan bölüm' : 'Kalça eklemleri';
  return (
    <>
      <h1>Nereden nereye çekelim?</h1>
      <p>Sarı çizgileri röntgenin üzerinde sürükle. {what} iki çizginin arasında kalsın.</p>
      <p className={'ez-status' + (c.ok ? ' ok' : ' bad')} role="status">
        {c.text}
      </p>
      <div className="ez-act">
        <button className="ez-go" disabled={!c.ok} onClick={goSettings}>
          Aralık tamam
        </button>
      </div>
      {!c.ok && (
        <button className="ez-second" onClick={rangeForMe}>
          Benim yerime ayarla
        </button>
      )}
      <QuizCard id="on" />
    </>
  );
}

/* ---------------------------------------------------------------- 4 */
function Settings({ R }: { R: Region }) {
  const dose = useEasy((s) => s.dose);
  const thick = useEasy((s) => s.thick);
  const sharp = useEasy((s) => s.sharp);
  const noise = useEasy((s) => s.previewNoise);
  const params = useApp((s) => s.params);
  const plan = useMemo(() => currentPlan(), [params]);
  const full = dose === 0 ? 10 : dose === 1 ? 2.5 : 1;
  return (
    <>
      <h1>Görüntü nasıl olsun?</h1>
      <p>Bir seçeneği değiştir, örnek kesitin nasıl değiştiğine bak. Yanlış seçim yok; hedef, organı görmeye yeten en az ışın.</p>
      <Choice
        label="Işın miktarı"
        value={dose}
        options={[{ v: 0 as const, l: 'Az' }, { v: 1 as const, l: 'Normal' }, { v: 2 as const, l: 'Çok' }]}
        note={['Hasta daha az ışın alır, görüntü kumlanır.', 'Bu bölge için alışılmış miktar.', 'Kum azalır, hastanın aldığı ışın artar.'][dose]}
        onChange={(v) => setChoice({ dose: v })}
      />
      <Choice
        label="Kesit kalınlığı"
        value={thick}
        options={R.thick.map((t, i) => ({ v: i as 0 | 1 | 2, l: `${num(t, t % 1 ? 1 : 0)} mm` }))}
        note={['İnce dilim küçük ayrıntıyı gösterir ama daha kumludur.', 'Ayrıntı ile temizlik arasında orta yol.', 'Kalın dilim temiz görünür, küçük şeyler içinde erir.'][thick]}
        onChange={(v) => setChoice({ thick: v })}
      />
      <Choice
        label="Netlik"
        value={sharp}
        options={[{ v: false, l: 'Yumuşak' }, { v: true, l: 'Keskin' }]}
        note={sharp ? 'Kenarlar belirginleşir, kum da öyle. Kemik ve akciğer için uygun.' : 'Kenarlar yumuşar, kum bastırılır. Organlar için uygun.'}
        onChange={(v) => setChoice({ sharp: v })}
      />
      <div className="ez-meters">
        <Meter tone="dose" label="Hastanın alacağı ışın" text={`${num(plan.effDose, plan.effDose < 1 ? 2 : 1)} mSv, ${doseWords(plan.effDose)}`} value={1 / full} />
        <Meter tone="noise" label="Görüntüdeki kum" text={noise ? `±${num(noise, 0)} HU` : 'hesaplanıyor'} value={noise / (R.id === 'beyin' ? 16 : R.id === 'akciger' ? 130 : 45)} />
      </div>
      <div className="ez-act">
        <button className="ez-go" onClick={goScan}>
          Bu ayarlarla devam
        </button>
      </div>
      <QuizCard id="ayar" />
    </>
  );
}

/* ---------------------------------------------------------------- 5 */
function Shoot({ R }: { R: Region }) {
  const scan = useApp((s) => s.scan);
  const loading = useEasy((s) => s.loading);
  const running = loading || ['preparing', 'waiting', 'breath', 'scanning'].includes(scan.status);
  const done = scan.status === 'done';
  const say = loading ? R.contrastSay! : scan.status === 'preparing' ? 'Masa başlangıç noktasına gidiyor, tüp hızlanıyor.' : scan.status === 'breath' ? (R.id === 'beyin' || R.id === 'kalca' ? 'Kımıldamadan durun…' : '“Nefes alın… ve tutun.”') : scan.status === 'scanning' ? 'Tüp dönüyor, masa kayıyor. Işın hastanın çevresinde bir sarmal çiziyor.' : '';
  return (
    <>
      <h1>{done ? 'Çekim bitti' : running ? 'Çekim sürüyor' : 'Her şey hazır'}</h1>
      {!running && !done && (
        <>
          <p>
            {R.scanSay} {R.contrastSay && 'Çekimden önce koldan kontrast madde verilecek.'} Halkanın kapağını saydam yaptık; içinde dönen tüpü ve dedektörü izle.
          </p>
          <button className="ez-go xray" onClick={() => void shoot()}>
            Çekimi başlat
          </button>
          <button className="ez-link" onClick={() => useEasy.getState().set({ step: 'ayar' })}>
            Ayarlara dön
          </button>
        </>
      )}
      {running && (
        <>
          <p className="ez-status" role="status">
            {say}
          </p>
          <Bar value={scan.status === 'scanning' ? scan.progress : 0} xray />
        </>
      )}
      {done && (
        <>
          <p role="status">
            {scan.reconDone < scan.reconTotal ? `Bilgisayar gölgelerden kesitleri hesaplıyor: ${scan.reconDone} / ${scan.reconTotal}. Beklemeden bakmaya başlayabilirsin.` : `${scan.reconTotal} kesitin hepsi hazır.`}
          </p>
          <Bar value={scan.reconTotal ? scan.reconDone / scan.reconTotal : 0} />
          <button className="ez-go" disabled={scan.reconDone < 1} onClick={goLook}>
            Görüntülere bak
          </button>
        </>
      )}
      {(running || done) && <QuizCard id="cek" />}
    </>
  );
}

/* ---------------------------------------------------------------- 6 */
function Look({ R, toPro }: { R: Region; toPro: (view?: 'formation') => void }) {
  const tab = useEasy((s) => s.tab);
  const set = useEasy((s) => s.set);
  const TABS = [
    { id: 'bul', l: 'Bul' },
    { id: 'dene', l: 'Değiştir' },
    { id: 'ders', l: 'Nasıl oluştu?' },
  ] as const;
  return (
    <>
      <div className="ez-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => set({ tab: t.id, what: t.id === 'dene' ? useEasy.getState().what : null })}>
            {t.l}
          </button>
        ))}
      </div>
      {tab === 'bul' ? <Find R={R} /> : tab === 'dene' ? <Try R={R} /> : <LessonPanel more={() => toPro('formation')} />}
      <Learned />
      <div className="ez-end">
        <button className="ez-second" onClick={backToStart}>
          <Icon n="again" size={20} /> Yeni çekim yap
        </button>
        <button className="ez-link" onClick={() => toPro()}>
          Aynı çekimi uzman ekranında aç
        </button>
      </div>
    </>
  );
}

function Find({ R }: { R: Region }) {
  const found = useEasy((s) => s.found);
  const task = useEasy((s) => s.task);
  const set = useEasy((s) => s.set);
  const [hint, setHint] = useState<string | null>(null);
  const all = R.tasks.every((t) => found.includes(t.id));
  // biten görevden sonra sıradakini aç
  useEffect(() => {
    if (!found.includes(R.tasks[task]?.id)) return;
    const next = R.tasks.findIndex((t) => !found.includes(t.id));
    if (next < 0) return;
    const t = setTimeout(() => {
      set({ task: next });
      setHint(null);
    }, 3600);
    return () => clearTimeout(t);
  }, [found, task]);
  return (
    <>
      <h1>{all ? 'Üçünü de buldun' : 'Görüntüde bul'}</h1>
      <p>{all ? 'Merak ettiğin başka bir yere dokun, adını söyleyelim. Ya da bir ayarı değiştirip farkı gör.' : 'Dokunduğun her yerin adı yazar. Kesitler arasında gezinmek için görüntüyü yukarı aşağı sürükle.'}</p>
      <ol className="ez-tasks">
        {R.tasks.map((t, i) => {
          const ok = found.includes(t.id), on = i === task && !ok;
          return (
            <li key={t.id} className={ok ? 'ok' : on ? 'on' : ''}>
              <button className="t" onClick={() => (set({ task: i }), setHint(null))} aria-expanded={on}>
                <i>{ok ? <Icon n="check" size={18} /> : i + 1}</i>
                <span>{ok ? t.learned : t.ask}</span>
              </button>
              {on && (
                <div className="h">
                  {hint === t.id && <p>{t.hint}</p>}
                  <div>
                    {hint !== t.id && <button onClick={() => (setHint(t.id), jump(t.z))}>İpucu ver</button>}
                    <button onClick={() => viewerBus.show?.(t.id)}>Yerini göster</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {all && (
        <button className="ez-go" onClick={() => set({ tab: 'dene' })}>
          Bir ayarı değiştir, farkı gör
        </button>
      )}
    </>
  );
}

function jump(z: number) {
  const s = useEasy.getState();
  const sd = s.seriesId ? seriesStore.get(s.seriesId) : null;
  if (sd) s.set({ k: nearestIndex(sd.zs, z) });
}

function Try({ R }: { R: Region }) {
  const what = useEasy((s) => s.what);
  const tried = useEasy((s) => s.tried);
  return (
    <>
      <h1>Ya şöyle yapsaydık?</h1>
      <p>Aynı hastayı tek bir farkla yeniden çekiyoruz. Görüntünün ortasındaki sürgüyü sağa sola çekerek ikisini karşılaştır.</p>
      <div className="ez-what">
        {R.whatIfs.map((w) => {
          const on = what?.id === w.id;
          return (
            <div key={w.id} className={on ? 'on' : ''}>
              <button aria-pressed={on} onClick={() => tryWhatIf(w)}>
                <span>{w.label}</span>
                {on ? <Icon n="close" size={20} /> : tried.includes(w.id) ? <Icon n="check" size={20} /> : <Icon n="right" size={20} />}
              </button>
              {on && <p>{w.say}</p>}
            </div>
          );
        })}
      </div>
      <button className="ez-second" onClick={shootAgain}>
        Kendi ayarımla yeniden çekeyim
      </button>
    </>
  );
}

function Learned() {
  const learned = useEasy((s) => s.learned);
  if (!learned.length) return null;
  return (
    <More title={`Öğrendiklerin (${learned.length})`}>
      <ul>
        {learned
          .slice()
          .reverse()
          .map((l) => (
            <li key={l.text}>{l.text}</li>
          ))}
      </ul>
    </More>
  );
}
