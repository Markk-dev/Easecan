/* Scanner worker: keeps the camera view smooth while frames are read. A frame comes either as an ImageBitmap (the
   camera's picture, cut and shrunk on the GPU by the page; its pixels are read here, off the page) or as RGBA bytes.
   Messages:
   { kind: 'track', bitmap | frame, w, h, layout?, pass, seq } → where the sheet is (live guides); the layout is sent
                                                                 once and kept
   { kind: 'scan', bitmap | frame, w, h, layout, seq }          → full read of one sheet */
import { scanSheet, toGray, trackSheet } from './scan';
import type { SheetLayout } from './sheet';

type Msg = { kind: 'track' | 'scan'; frame?: ArrayBuffer; bitmap?: ImageBitmap; w: number; h: number; seq: number; layout?: SheetLayout; pass?: number };
const ctx = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent<Msg>) => void) | null };
let layout: SheetLayout | null = null;
let canvas: OffscreenCanvas | null = null; let c2: OffscreenCanvasRenderingContext2D | null = null;

function pixels(m: Msg): Uint8ClampedArray {
  if (!m.bitmap) return new Uint8ClampedArray(m.frame!);
  if (!canvas || canvas.width !== m.w || canvas.height !== m.h) {
    canvas = new OffscreenCanvas(m.w, m.h); c2 = canvas.getContext('2d', { willReadFrequently: true });
  }
  c2!.drawImage(m.bitmap, 0, 0, m.w, m.h); m.bitmap.close();
  const px = c2!.getImageData(0, 0, m.w, m.h).data;
  if (m.kind === 'scan' && m.w * m.h > 2.2e6) { canvas.width = canvas.height = 1; canvas = null; } // a 4K canvas is not kept; a 1080p one is, for the next frame
  return px;
}

ctx.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.layout) layout = m.layout;
    const g = toGray(pixels(m), m.w, m.h);
    if (m.kind === 'track') ctx.postMessage({ kind: 'track', seq: m.seq, t: trackSheet(g, layout!, m.pass || 0) });
    else ctx.postMessage({ kind: 'scan', seq: m.seq, res: scanSheet(g, layout!) });
  } catch (err) {
    m.bitmap?.close();
    ctx.postMessage({ kind: 'error', seq: m.seq, message: (err as Error).message });
  }
};
