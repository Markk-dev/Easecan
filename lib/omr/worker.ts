/* Scanner worker: keeps the camera view smooth while frames are read. Messages:
   { kind: 'find', frame, w, h, seq }            → markers only (live guide)
   { kind: 'scan', frame, w, h, layout, seq }    → full read of one sheet */
import { findMarkers, scanSheet, toGray } from './scan';
import type { SheetLayout } from './sheet';

type Msg = { kind: 'find' | 'scan'; frame: ArrayBuffer; w: number; h: number; seq: number; layout?: SheetLayout; maxSide?: number };
const ctx = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent<Msg>) => void) | null };
ctx.onmessage = (e) => {
  const m = e.data;
  try {
    const g = toGray(new Uint8ClampedArray(m.frame), m.w, m.h);
    if (m.kind === 'find') {
      const found = findMarkers(g, m.maxSide || 1400);
      ctx.postMessage({ kind: 'find', seq: m.seq, found });
    } else {
      const res = scanSheet(g, m.layout!);
      ctx.postMessage({ kind: 'scan', seq: m.seq, res });
    }
  } catch (err) {
    ctx.postMessage({ kind: 'error', seq: m.seq, message: (err as Error).message });
  }
};
