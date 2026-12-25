/** Sözlük: terimlerin sade karşılıkları. İki modda da açılır. */
import { useEffect, useRef, useState } from 'react';
import { GLOSSARY } from '../easy/content';
import { Icon } from '../easy/ui/bits';

export function Glossary({ focus, onClose }: { focus: string; onClose: () => void }) {
  const [q, setQ] = useState('');
  const dlg = useRef<HTMLDialogElement>(null);
  const norm = (s: string) => s.toLocaleLowerCase('tr');
  const list = GLOSSARY.filter((t) => !q || norm(t.title + ' ' + t.text).includes(norm(q)));
  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) d.showModal();
    if (focus) d?.querySelector(`#t-${focus}`)?.scrollIntoView({ block: 'center' });
  }, [focus]);
  return (
    <dialog
      ref={dlg}
      className="glossary"
      aria-label="Sözlük"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dlg.current) dlg.current?.close();
      }}
    >
      <div className="in">
        <header>
          <h2>Sözlük</h2>
          <button aria-label="Kapat" onClick={() => dlg.current?.close()}>
            <Icon n="close" />
          </button>
        </header>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            // arama kutusu Esc'i kendine saklamasın, pencere kapansın
            if (e.key === 'Escape') {
              e.preventDefault();
              dlg.current?.close();
            }
          }}
          placeholder="Terim ara"
          aria-label="Terim ara"
        />
        <dl>
          {list.map((t) => (
            <div key={t.id} id={`t-${t.id}`} className={t.id === focus ? 'on' : ''}>
              <dt>{t.title}</dt>
              <dd>{t.text}</dd>
            </div>
          ))}
          {!list.length && <p>“{q}” sözlükte yok. Daha kısa yazmayı dene.</p>}
        </dl>
      </div>
    </dialog>
  );
}
