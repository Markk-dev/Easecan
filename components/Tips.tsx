'use client';
/* Tooltips: one clean bubble for the whole app in the main UI font, its tail pointing at the button.
   Anything with data-tip has one, and so does every icon-only button (its aria-label is the text). A mouse resting on
   the element brings it up, and so does reaching it with the keyboard; a finger never does, since there is no resting
   with one. The label stays the accessible name, so the bubble itself is hidden from screen readers. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const WHERE = '[data-tip], .btn.icon[aria-label]';
const GAP = 9, EDGE = 8, TAIL = 6;
interface Tip { text: string; r: DOMRect; x: number }

/** the bubble's outline, subtly hand-drawn, with the tail part of the same line */
function bubble(w: number, h: number, tx: number, below: boolean) {
  const r = Math.min(10, h / 2 - 1);
  const down = `C${tx + 4} ${h + .3} ${tx + 2.5} ${h + 3.4} ${tx + .4} ${h + TAIL} C${tx - .5} ${h + 3.6} ${tx - 2.8} ${h + 1} ${tx - 5.5} ${h - .1}`;
  const up = `C${tx - 3.8} ${-.4} ${tx - 2.4} ${-3.3} ${tx - .3} ${-TAIL} C${tx + .7} ${-3.6} ${tx + 2.6} ${-1} ${tx + 5.5} ${.15}`;
  return `M${r} .5${below ? `C${r + 5} -.15 ${tx - 9} .1 ${tx - 5.5} .15 ${up}` : ''}C${w * .72} -.4 ${w - r - 4} .6 ${w - r} .3`
    + `C${w - 2.4} -.2 ${w + .5} 2.8 ${w} ${r}C${w - .4} ${h * .6} ${w + .4} ${h - r - 2} ${w - .2} ${h - r}C${w - .7} ${h - 2.2} ${w - 3.2} ${h + .5} ${w - r} ${h}`
    + `${below ? '' : `C${w - r - 5} ${h + .4} ${tx + 9} ${h - .2} ${tx + 5.5} ${h} ${down}`}C${w * .28} ${h + .5} ${r + 4} ${h - .6} ${r} ${h - .2}`
    + `C2.8 ${h + .15} -.4 ${h - 3} .2 ${h - r}C.5 ${h * .55} -.4 ${r + 2.5} 0 ${r}C.4 2.4 3.2 -.1 ${r} .5Z`;
}

export default function Tips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPathElement>(null);

  useEffect(() => {
    let el: HTMLElement | null = null; let timer = 0; let hidden = 0; let shown = false; let x = 0;
    const hide = () => { window.clearTimeout(timer); if (shown) { shown = false; hidden = performance.now(); setTip(null); } };
    const show = (t: HTMLElement) => {
      const text = (t.dataset.tip ?? t.getAttribute('aria-label') ?? '').trim();
      if (!text || !t.isConnected || t.getAttribute('aria-expanded') === 'true') return;
      shown = true; setTip({ text, r: t.getBoundingClientRect(), x });
    };
    const find = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>(WHERE) : null);
    const over = (e: PointerEvent) => {
      x = e.clientX;
      if (e.pointerType === 'touch') return;
      const t = find(e.target); if (t === el) return;
      hide(); el = t;
      // the first bubble waits for the mouse to rest; moving along a row of buttons, the next ones come at once
      if (t) timer = window.setTimeout(() => show(t), performance.now() - hidden < 350 ? 60 : 420);
    };
    const move = (e: PointerEvent) => { x = e.clientX; };
    const gone = () => { hide(); el = null; };
    const press = () => hide(); // el stays, so the bubble does not come back until the mouse leaves and returns
    const focus = (e: FocusEvent) => { const t = find(e.target); if (t && t.matches(':focus-visible')) { hide(); el = t; const r = t.getBoundingClientRect(); x = r.left + r.width / 2; show(t); } };
    const key = (e: KeyboardEvent) => { if (e.key !== 'Tab') hide(); };
    document.addEventListener('pointerover', over); document.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', gone); document.addEventListener('pointerdown', press, true);
    document.addEventListener('focusin', focus); document.addEventListener('focusout', gone); document.addEventListener('keydown', key, true);
    window.addEventListener('scroll', hide, true); window.addEventListener('resize', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', over); document.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', gone); document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('focusin', focus); document.removeEventListener('focusout', gone); document.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide);
    };
  }, []);

  useLayoutEffect(() => {
    const b = box.current; if (!tip || !b) return;
    const w = b.offsetWidth, h = b.offsetHeight; const { r } = tip;
    const at = r.width > 320 ? tip.x : r.left + r.width / 2; // a whole row is too wide to centre on: the bubble goes by the mouse
    const left = Math.max(EDGE, Math.min(window.innerWidth - w - EDGE, at - w / 2));
    const below = r.top - h - GAP < EDGE;
    b.style.left = `${left}px`; b.style.top = `${below ? r.bottom + GAP : r.top - h - GAP}px`;
    const tx = Math.max(16, Math.min(w - 16, at - left));
    b.style.transformOrigin = `${tx}px ${below ? -TAIL : h + TAIL}px`;
    b.dataset.below = String(below);
    line.current?.setAttribute('d', bubble(w, h, tx, below));
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={box} key={tip.text + tip.r.left} className="tip" aria-hidden>
      <svg focusable="false"><path ref={line} /></svg>
      <span>{tip.text}</span>
    </div>
  );
}
