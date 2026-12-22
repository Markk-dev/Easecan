'use client';
/* The app's own logo, alive. While you work it is the plain mark (components/Nav.tsx). With nothing going on for a few
   seconds it blinks and looks about, has a think, wonders where everyone is, tries a jump, gets bored, and after about a
   minute falls asleep. A touch, a scroll, a key or a message on the screen has it back in its place; from sleep it wakes with a start.
   The moods are in components/mark-motion.ts, which is only loaded the first time they are needed.
   Its face is the logo's own, two upright lines, whatever the mood: no mouth, no brows, no other kind of eye. The lines are
   drawn around the point between them, in units of 1/24 of the mark's height. */
import { useEffect, useRef } from 'react';
import { MARK_BAND, MARK_FACE, MARK_VIEW } from '@/components/mark';
import { subscribe } from '@/lib/toast';

const QUIET = 6000;  // ms with nothing going on before it stirs
const PAUSE = 2600;  // ms between two moods
const MOODS = ['markGlances', 'markThinks', 'markWonders', 'markJumps', 'markBored', 'markGlances'] as const; // and then it sleeps
const SIGNS = ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'scroll', 'keydown'] as const;

function useMoods(mark: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let m: typeof import('@/components/mark-motion') | null = null;
    let run: { cancel: () => unknown } | null = null;
    let state: 'still' | 'up' | 'asleep' = 'still', done = 0, last = performance.now(), timer = 0, gone = false;
    const wait = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(next, ms); };
    /** on the screen, and not behind the scanner's camera */
    const seen = () => { const r = mark.current?.getBoundingClientRect(); return !document.hidden && document.body.dataset.cam === undefined && !!r && r.width > 0 && r.bottom > 0; };
    const settle = () => {
      if (!m || state === 'still') return;
      run?.cancel(); m.markBreathesOut(); run = state === 'asleep' ? m.markWakes() : m.markSettles(); state = 'still';
    };
    async function next() {
      const left = QUIET - (performance.now() - last); if (left > 30) return wait(left);
      if (!seen()) { settle(); last = performance.now(); return wait(QUIET); }
      try { m ??= await import('@/components/mark-motion'); } catch { return; }
      if (gone) return;
      if (performance.now() - last < QUIET) return wait(QUIET);
      if (state === 'still') { state = 'up'; done = 0; m.markBreathes(); }
      run = done < MOODS.length ? m[MOODS[done++]](() => wait(PAUSE)) : m.markSleeps(() => { state = 'asleep'; });
    }
    const stirred = () => { last = performance.now(); if (state !== 'still') { settle(); wait(QUIET); } };
    wait(QUIET);
    SIGNS.forEach(k => window.addEventListener(k, stirred, { passive: true, capture: true }));
    let newest = 0; // a new message counts as something going on, such as a paper coming in from the phone
    const off = subscribe(l => { const id = l.at(-1)?.id ?? 0; if (id > newest) { newest = id; stirred(); } });
    return () => { gone = true; clearTimeout(timer); off(); SIGNS.forEach(k => window.removeEventListener(k, stirred, { capture: true })); run?.cancel(); };
  }, [mark]);
}

export default function LiveMark() {
  const mark = useRef<HTMLSpanElement>(null);
  useMoods(mark);
  return (
    <span ref={mark} className="lm-pose">
      <span className="lm-breath">
        <svg className="brand-mark" viewBox={MARK_VIEW} aria-hidden focusable="false">
          <path d={MARK_BAND} fillRule="evenodd" fill="#c96442" />
          <path d={MARK_FACE} fill="#fffdf8" />
          <g transform="translate(296.2 254.9) scale(22.25)" fill="none" stroke="#c96442" strokeWidth={1.17} strokeLinecap="round">
            <g className="lm-look">
              <g className="lm-blink">
                <line className="lm-eye-l" x1={-2.05} x2={-2.05} y1={-2.09} y2={2.09} />
                <line className="lm-eye-r" x1={2.05} x2={2.05} y1={-2.09} y2={2.09} />
              </g>
            </g>
          </g>
        </svg>
      </span>
    </span>
  );
}
