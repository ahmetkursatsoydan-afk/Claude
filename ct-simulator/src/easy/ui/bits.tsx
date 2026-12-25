/** Kolay modun küçük yapı taşları: simgeler, soru kartı, seçenek grubu, ölçer. */
import { useState, type ReactNode } from 'react';
import { QUIZ } from '../content';
import { learn, useEasy } from '../store';

const PATHS = {
  up: 'M12 5v14M5 12l7-7 7 7',
  down: 'M12 19V5M5 12l7 7 7-7',
  check: 'M4.5 12.5l5 5 10-11',
  close: 'M6 6l12 12M18 6L6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8.5 5.5v13M15.5 5.5v13',
  book: 'M5 4.5h9.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h9.5',
  again: 'M5 12a7 7 0 1 1 2.2 5.1M5 18.5V13.6h4.9',
  hand: 'M9 11.5V5.7a1.5 1.5 0 0 1 3 0v5M12 10.5V9.3a1.5 1.5 0 0 1 3 0v1.9M15 11a1.5 1.5 0 0 1 3 0v3.6c0 3.3-2.2 5.4-5.4 5.4-2.6 0-3.9-1-5.1-3l-2.2-3.7c-.9-1.6 1-2.8 2.1-1.5L9 13.4',
} as const;

export function Icon({ n, size = 22 }: { n: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={n === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={n === 'play' ? 0 : 2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[n]} />
    </svg>
  );
}

/** Kısa soru: yanıt verilince nedenini hemen açıklar. Yanlış yanıt cezasızdır. */
export function QuizCard({ id }: { id: keyof typeof QUIZ }) {
  const Q = QUIZ[id];
  const ans = useEasy((s) => s.quiz[id]);
  const quiz = useEasy((s) => s.quiz);
  const set = useEasy((s) => s.set);
  const done = ans !== undefined;
  return (
    <section className="ez-quiz" aria-label="Kısa soru">
      <p className="q">{Q.q}</p>
      <div className="opts">
        {Q.a.map((a, i) => {
          const cls = !done ? '' : i === Q.ok ? ' ok' : i === ans ? ' no' : ' off';
          return (
            <button
              key={a}
              className={'opt' + cls}
              disabled={done}
              onClick={() => {
                set({ quiz: { ...quiz, [id]: i } });
                learn(Q.learned);
              }}
            >
              <span>{a}</span>
              {done && i === Q.ok && <Icon n="check" size={20} />}
              {done && i === ans && i !== Q.ok && <Icon n="close" size={20} />}
            </button>
          );
        })}
      </div>
      {done && (
        <p className="why" role="status">
          <b>{ans === Q.ok ? 'Doğru.' : 'Tam değil.'}</b> {Q.why}
        </p>
      )}
    </section>
  );
}

export function Choice<T extends string | number | boolean>({ label, value, options, note, onChange }: { label: string; value: T; options: { v: T; l: string }[]; note: string; onChange: (v: T) => void }) {
  return (
    <fieldset className="ez-choice">
      <legend>{label}</legend>
      <div className="row">
        {options.map((o) => (
          <button key={String(o.v)} type="button" aria-pressed={o.v === value} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)}>
            {o.l}
          </button>
        ))}
      </div>
      <p>{note}</p>
    </fieldset>
  );
}

export function Meter({ label, text, value, tone }: { label: string; text: string; value: number; tone: 'dose' | 'noise' }) {
  return (
    <div className={'ez-meter ' + tone}>
      <div className="t">
        <span>{label}</span>
        <b>{text}</b>
      </div>
      <div className="bar">
        <i style={{ width: `${Math.max(4, Math.min(100, value * 100))}%` }} />
      </div>
    </div>
  );
}

export function Bar({ value, xray }: { value: number; xray?: boolean }) {
  return (
    <div className={'ez-bar' + (xray ? ' xray' : '')} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function More({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  const [o, setO] = useState(open);
  return (
    <details className="ez-more" open={o} onToggle={(e) => setO((e.target as HTMLDetailsElement).open)}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
