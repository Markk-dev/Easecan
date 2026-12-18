'use client';
/* The sheet reader, off the page: a worker when the browser allows one, otherwise the same code on the page.
   find() looks for the corner markers only, on a small frame, and is cheap enough to run a few times a second while a
   sheet is lined up. scan() reads one whole sheet at full size, once, when it is steady. */
import type { Found, ScanResult } from '@/lib/omr/scan';
import type { SheetLayout } from '@/lib/omr/sheet';

export type Reader = {
  find: (img: ImageData) => Promise<Found[]>;
  scan: (img: ImageData, layout: SheetLayout) => Promise<ScanResult>;
  close: () => void;
};

export function makeReader(): Reader {
  try {
    const w = new Worker(new URL('../../lib/omr/worker.ts', import.meta.url));
    let seq = 0;
    const wait = new Map<number, (r: unknown) => void>(); const fail = new Map<number, (e: Error) => void>();
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.kind === 'scan') wait.get(m.seq)?.(m.res);
      else if (m.kind === 'find') wait.get(m.seq)?.(m.found);
      else if (m.kind === 'error') fail.get(m.seq)?.(new Error(m.message));
      wait.delete(m.seq); fail.delete(m.seq);
    };
    const post = <T,>(msg: Record<string, unknown>, frame: ArrayBuffer) => new Promise<T>((res, rej) => {
      const s = ++seq; wait.set(s, res as (r: unknown) => void); fail.set(s, rej); w.postMessage({ ...msg, frame, seq: s }, [frame]);
    });
    return {
      find: img => post<Found[]>({ kind: 'find', w: img.width, h: img.height, maxSide: Math.max(img.width, img.height) }, img.data.buffer as ArrayBuffer),
      scan: (img, layout) => post<ScanResult>({ kind: 'scan', w: img.width, h: img.height, layout }, img.data.buffer as ArrayBuffer),
      close: () => w.terminate(),
    };
  } catch {
    return {
      find: async img => { const S = await import('@/lib/omr/scan'); return S.findMarkers(S.toGray(img.data, img.width, img.height), Math.max(img.width, img.height)); },
      scan: async (img, layout) => { const S = await import('@/lib/omr/scan'); return S.scanSheet(S.toGray(img.data, img.width, img.height), layout); },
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

/** the marks a read found, as one string: two reads of the same sheet give the same string */
export const sigOf = (r: ScanResult) => r.answers.map(a => a.marked.join('') + (a.status === 'unreadable' ? '!' : '')).join('|');
