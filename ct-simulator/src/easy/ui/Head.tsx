import { useEasy } from '../store';

export function EasyHead({ toPro }: { toPro: () => void }) {
  const set = useEasy((s) => s.set);
  return (
    <header className="ez-head">
      <b>SIM-CT</b>
      <button onClick={() => set({ glossary: '' })}>Sözlük</button>
      <button onClick={toPro}>Uzman modu</button>
    </header>
  );
}
