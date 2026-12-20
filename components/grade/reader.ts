'use client';
/* The sheet reader, off the page: in workers when the browser allows them, otherwise the same code on the page.
   track() looks at a small, cut-down camera frame for where the sheet is, many times a second. scan() reads one whole
   sheet at full size when it is steady, in a worker of its own, so the outline does not stop while a frame is read (a
   phone with only two cores shares one; one with six or more has two, and reads two frames at once). A frame is an ImageBitmap where the browser can cut and shrink the
   camera's picture on the GPU (its pixels are then read in the worker, never on the page), else ImageData. */
import type { ScanResult, Track } from '@/lib/omr/scan';
import type { SheetLayout } from '@/lib/omr/sheet';

export type Frame = { bitmap: ImageBitmap; w: number; h: number } | { img: ImageData };
export type Reader = {
  track: (f: Frame, layout: SheetLayout, pass: number) => Promise<Track>;
  scan: (f: Frame | ImageData, layout: SheetLayout) => Promise<ScanResult>;
  /** how many frames can be read at the same time */
  desks: number;
  close: () => void;
};

/** one worker and its questions still unanswered */
function makeDesk() {
    const w = new Worker(new URL('../../lib/omr/worker.ts', import.meta.url));
    let seq = 0; let sent: SheetLayout | null = null; let busy = 0;
    const wait = new Map<number, (r: unknown) => void>(); const fail = new Map<number, (e: Error) => void>();
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.kind === 'scan') wait.get(m.seq)?.(m.res);
      else if (m.kind === 'track') wait.get(m.seq)?.(m.t);
      else if (m.kind === 'error') fail.get(m.seq)?.(new Error(m.message));
      wait.delete(m.seq); fail.delete(m.seq);
    };
    const post = <T,>(kind: 'track' | 'scan', f: Frame, layout: SheetLayout, extra: Record<string, unknown> = {}) => new Promise<T>((res, rej) => {
      const s = ++seq; busy++; wait.set(s, r => { busy--; res(r as T); }); fail.set(s, e => { busy--; rej(e); });
      // the sheet's layout goes once; a scan always carries it
      const L = kind === 'scan' || layout !== sent ? layout : undefined; if (L) sent = layout;
      if ('bitmap' in f) w.postMessage({ kind, bitmap: f.bitmap, w: f.w, h: f.h, layout: L, seq: s, ...extra }, [f.bitmap]);
      else w.postMessage({ kind, frame: f.img.data.buffer, w: f.img.width, h: f.img.height, layout: L, seq: s, ...extra }, [f.img.data.buffer as ArrayBuffer]);
    });
    return { post, close: () => w.terminate(), busy: () => busy };
}

export function makeReader(): Reader {
  try {
    // a phone with six cores or more reads two frames of a sheet at once (a sheet is never taken on one frame)
    const cores = navigator.hardwareConcurrency || 4; const eye = makeDesk();
    const desks = cores > 2 ? (cores >= 6 ? [makeDesk(), makeDesk()] : [makeDesk()]) : [eye];
    return {
      track: (f, layout, pass) => eye.post<Track>('track', f, layout, { pass }),
      scan: (f, layout) => desks.reduce((a, b) => (b.busy() < a.busy() ? b : a)).post<ScanResult>('scan', f instanceof ImageData ? { img: f } : f, layout),
      desks: desks.length,
      close: () => { eye.close(); desks.forEach(d => { if (d !== eye) d.close(); }); },
    };
  } catch {
    const gray = async (f: Frame) => {
      const S = await import('@/lib/omr/scan');
      if ('img' in f) return S.toGray(f.img.data, f.img.width, f.img.height);
      const c = document.createElement('canvas'); c.width = f.w; c.height = f.h; const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(f.bitmap, 0, 0, f.w, f.h); f.bitmap.close(); const d = g.getImageData(0, 0, f.w, f.h).data; c.width = c.height = 0;
      return S.toGray(d, f.w, f.h);
    };
    return {
      track: async (f, layout, pass) => { const S = await import('@/lib/omr/scan'); return S.trackSheet(await gray(f), layout, pass); },
      scan: async (f, layout) => { const S = await import('@/lib/omr/scan'); return S.scanSheet(await gray(f instanceof ImageData ? { img: f } : f), layout); },
      desks: 1,
      close: () => {},
    };
  }
}

let actx: AudioContext | null = null;
/** a short soft tone and a tap of the phone's motor */
export function beep(ok = true) {
  try {
    actx ||= new AudioContext(); const a = actx; const o = a.createOscillator(); const g = a.createGain();
    o.frequency.value = ok ? 1046 : 330; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(0.16, a.currentTime + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.16);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.18);
    navigator.vibrate?.(ok ? 30 : [20, 40, 20]);
  } catch { /* sound is optional */ }
}
