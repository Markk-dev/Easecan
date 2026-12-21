'use client';
import { useLayoutEffect, type RefObject } from 'react';

/* The scanner's notch changes size by transforms alone. Its dark and its outline are drawn in pieces (grade.css,
   .isl-shape): the body and the run along the bottom are flat colour, so stretching them shows nothing but their new
   size, and the round corners and the shoulders only slide. Each piece is laid out at the island's real size at once,
   then moved back to where the notch was drawn the moment before and eased in, so nothing is laid out while it moves
   and the compositor plays it however busy the page is. A change that comes mid-way starts from where the notch is. */

type Size = { w: number; h: number };
const PIECES = ['b', 'bm', 'bl', 'br', 'l', 'r', 'tl', 'tr'] as const;
type Piece = (typeof PIECES)[number];
/** quick to move, long to settle, never past where it is going */
const EASE = 'cubic-bezier(.32, .72, 0, 1)';
const MOVE_MS = 520;
/** a paper landing: the notch draws in a little as it takes the paper, then opens onto the score */
const LAND_MS = 600, DIP_AT = 0.18, DIP_W = 0.94, DIP_H = 0.86;

export function useNotch(island: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = island.current; const shape = el?.querySelector<HTMLElement>('.isl-shape'); if (!el || !shape) return;
    const part = Object.fromEntries(PIECES.map(k => [k, shape.querySelector<HTMLElement>(`[data-p=${k}]`)])) as Record<Piece, HTMLElement | null>;
    if (PIECES.some(k => !part[k])) return;
    // the mark in the notch (components/grade/Buddy.tsx) is laid at its left edge: it moves as the left corners do
    const bud = el.querySelector<HTMLElement>('.isl-bud');
    const css = getComputedStyle(el); const px = (name: string, d: number) => parseFloat(css.getPropertyValue(name)) || d;
    const R = px('--R', 19), S = px('--S', 8), T = px('--t', 1.5), O = parseFloat(getComputedStyle(shape).getPropertyValue('--o')) || 2;
    // the stretchable runs: the body (from just above the edge to just under the corners), the sides, the bottom
    const body = (h: number) => Math.max(1, h - R + 2 * O), side = (h: number) => Math.max(0.01, h - R - S - T), run = (w: number) => Math.max(0.01, w - 2 * R + 2 * O);
    /** where a piece goes to draw the notch at size g while it is laid out at size L */
    const place = (k: Piece, g: Size, L: Size) => {
      const dx = (L.w - g.w) / 2, dy = g.h - L.h;
      switch (k) {
        case 'b': return `scale(${g.w / L.w}, ${body(g.h) / body(L.h)})`;
        case 'bm': return `translateY(${dy}px) scaleX(${run(g.w) / run(L.w)})`;
        case 'bl': return `translate(${dx}px, ${dy}px)`;
        case 'br': return `translate(${-dx}px, ${dy}px)`;
        case 'l': return `translateX(${dx}px) scaleY(${side(g.h) / side(L.h)})`;
        case 'r': return `translateX(${-dx}px) scaleY(${side(g.h) / side(L.h)})`;
        case 'tl': return `translateX(${dx}px)`;
        case 'tr': return `translateX(${-dx}px)`;
      }
    };
    let laid: Size | null = null; let phase = el.dataset.phase; let moving: Animation[] = [];
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    /** the notch as drawn this moment: mid-way through a change, read back from the body's stretch */
    const drawn = (): Size | null => {
      if (!laid || !moving.length) return laid;
      const tf = getComputedStyle(part.b!).transform; if (!tf || tf === 'none') return laid;
      const m = new DOMMatrixReadOnly(tf);
      return { w: m.a * laid.w, h: m.d * body(laid.h) + R - 2 * O };
    };
    const settle = (list: Animation[]) => {
      Promise.all(list.map(a => a.finished)).then(() => { if (moving !== list) return; moving = []; PIECES.forEach(k => { part[k]!.style.willChange = ''; }); if (bud) bud.style.willChange = ''; }, () => {});
    };
    const ro = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize?.[0];
      const L = { w: box ? box.inlineSize : el.offsetWidth, h: box ? box.blockSize : el.offsetHeight };
      const was = drawn(); const landed = el.dataset.phase === 'got' && phase !== 'got'; phase = el.dataset.phase;
      moving.forEach(a => a.cancel()); moving = []; laid = L;
      if (!was || still.matches || (Math.abs(was.w - L.w) < 0.5 && Math.abs(was.h - L.h) < 0.5)) { PIECES.forEach(k => { part[k]!.style.willChange = ''; }); if (bud) bud.style.willChange = ''; return; }
      const dip = landed ? { w: was.w * DIP_W, h: Math.max(R + S + T + 1, was.h * DIP_H) } : null;
      for (const k of PIECES) {
        const p = part[k]!; p.style.willChange = 'transform';
        const frames: Keyframe[] = dip
          ? [{ transform: place(k, was, L), easing: 'cubic-bezier(.45, 0, .55, 1)' }, { transform: place(k, dip, L), offset: DIP_AT, easing: EASE }, { transform: 'none' }]
          : [{ transform: place(k, was, L), easing: EASE }, { transform: 'none' }];
        moving.push(p.animate(frames, { duration: dip ? LAND_MS : MOVE_MS }));
      }
      if (bud) {
        bud.style.willChange = 'transform';
        const at = (g: Size) => `translateX(${(L.w - g.w) / 2}px)`;
        moving.push(bud.animate(dip
          ? [{ transform: at(was), easing: 'cubic-bezier(.45, 0, .55, 1)' }, { transform: at(dip), offset: DIP_AT, easing: EASE }, { transform: 'none' }]
          : [{ transform: at(was), easing: EASE }, { transform: 'none' }], { duration: dip ? LAND_MS : MOVE_MS }));
      }
      settle(moving);
    });
    ro.observe(el);
    return () => { ro.disconnect(); moving.forEach(a => a.cancel()); };
  }, [island]);
}
