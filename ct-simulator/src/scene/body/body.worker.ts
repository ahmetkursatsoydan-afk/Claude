import { buildBody, type BodyParts, type Part } from './build';
import type { PhantomConfig } from '../../phantom/types';

self.onmessage = (ev: MessageEvent<PhantomConfig>) => {
  const b = buildBody(ev.data);
  const t: ArrayBuffer[] = [b.bed.data.buffer as ArrayBuffer];
  for (const k of Object.keys(b) as (keyof BodyParts)[]) {
    const p = b[k] as Part | null;
    if (!p || !('idx' in p)) continue;
    t.push(p.pos.buffer as ArrayBuffer, p.nor.buffer as ArrayBuffer, p.idx.buffer as ArrayBuffer, p.ao.buffer as ArrayBuffer);
    if (p.uv) t.push(p.uv.buffer as ArrayBuffer);
  }
  (self as unknown as Worker).postMessage(b, t);
};
