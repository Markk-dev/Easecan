'use client';
/* The hand-drawn parts of the landing page: outlines that measure the box they sit on, rules, the underline and loop
   in the headings, the arrows, the little cursor, the tags, and the two drawings beside the hero. Lines that motion.ts
   draws in carry the class dd-l (hero drawings), ul-line (underline) or sit in an .arr. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { blob, loops, roughen, scribble, sketchArrow, sketchBox, sketchLine, sketchOval, smooth, type Pt } from './sketch';

/** Width and height of the parent of the returned ref's element, kept up to date. */
function useParentSize<T extends Element>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const ro = new ResizeObserver(() => {
      const w = host.offsetWidth, h = host.offsetHeight;
      setSize(s => (s && s[0] === w && s[1] === h ? s : [w, h]));
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** A hand-drawn outline round its parent, which must be positioned. */
export function SketchBox({ seed, r = 18, amp, over, className }: { seed: number; r?: number; amp?: number; over?: number; className?: string }) {
  const [ref, s] = useParentSize<SVGSVGElement>();
  return (
    <svg ref={ref} className={`sk${className ? ` ${className}` : ''}`} viewBox={s ? `0 0 ${s[0]} ${s[1]}` : '0 0 1 1'} aria-hidden focusable="false">
      {s && <path d={sketchBox(s[0], s[1], seed, { r, amp, over })} />}
    </svg>
  );
}

/** A hand-drawn rule as wide as its parent. */
export function SketchRule({ seed, className }: { seed: number; className?: string }) {
  const [ref, s] = useParentSize<SVGSVGElement>();
  return (
    <svg ref={ref} className={`sk-rule${className ? ` ${className}` : ''}`} viewBox={s ? `0 0 ${s[0]} 8` : '0 0 1 8'} preserveAspectRatio="none" aria-hidden focusable="false">
      {s && <path d={sketchLine(s[0], seed)} />}
    </svg>
  );
}

const seg = (x1: number, y1: number, x2: number, y2: number, seed: number, amp = 0.7) => smooth(roughen([[x1, y1], [x2, y2]], seed, amp, 9));

/** The underline under "your phone": one long stroke and a shorter second pass. */
export function Underline() {
  return (
    <svg className="ul-svg" viewBox="0 0 320 30" preserveAspectRatio="none" aria-hidden focusable="false">
      <path className="ul-line" d={smooth(roughen([[6, 15], [160, 10], [314, 8]], 51, 1.6, 22))} />
      <path className="ul-line" d={smooth(roughen([[46, 23], [180, 18], [288, 18]], 52, 1.1, 22))} />
    </svg>
  );
}

/** A loop drawn round a word. */
export function WordLoop({ seed = 61 }: { seed?: number }) {
  return (
    <svg className="wl-svg" viewBox="0 0 200 90" preserveAspectRatio="none" aria-hidden focusable="false">
      <path d={sketchOval(100, 46, 92, 36, seed, { turns: 1.12, tilt: -0.04 })} />
    </svg>
  );
}

/** A step number with a loop drawn round it. */
export function NumberMark({ n, seed }: { n: number; seed: number }) {
  return (
    <span className="nm" aria-hidden>
      <svg viewBox="0 0 48 48"><path d={sketchOval(24, 24, 19, 18, seed, { turns: 1.1, tilt: 0.1 })} /></svg>
      <b>{n}</b>
    </span>
  );
}

/** A curved arrow in a box of w by h units, through the given points. */
export function Arrow({ pts, w, h, seed, className }: { pts: Pt[]; w: number; h: number; seed: number; className: string }) {
  return (
    <svg className={`arr ${className}`} viewBox={`0 0 ${w} ${h}`} aria-hidden focusable="false">
      <path d={sketchArrow(pts, seed)} />
    </svg>
  );
}

/** The pointer of someone at work in a screenshot, with their name. */
export function Cursor({ className, name = 'You' }: { className: string; name?: string }) {
  return (
    <span className={`cur ${className}`} aria-hidden>
      <svg viewBox="0 0 16 20"><path d="M1.5 1.4v15.3l4.2-4 2.8 6.1 2.9-1.3-2.8-6 5.8-.2Z" /></svg>
      <b>{name}</b>
    </span>
  );
}

/** A small note on a picture, outlined by hand. Tilt it with the wrapper (.tagw); motion.ts moves the tag itself. */
export function Tag({ seed, className, icon, children }: { seed: number; className: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`tag ${className}`}>
      <SketchBox seed={seed} r={12} amp={0.6} over={14} />
      {icon}
      <span>{children}</span>
    </span>
  );
}

// ---- the two drawings beside the hero headline ----

const ROWS = [1, 3, 0, 2, 1];
const LEFT = {
  blob: blob(120, 140, 92, 4),
  paper: sketchBox(112, 168, 5, { r: 6, amp: 0.9, over: 18, inset: 0 }),
  lines: [seg(84, 60, 150, 59, 21), seg(84, 72, 126, 72, 22)],
  bubbles: ROWS.flatMap((m, r) => [0, 1, 2, 3].map(c => {
    const cx = 92 + c * 20, cy = 98 + r * 22, s = 100 + r * 4 + c;
    return { k: `${r}-${c}`, ring: sketchOval(cx, cy, 5.8, 5.6, s, { turns: 1.08, tilt: 0 }), fill: c === m ? scribble(cx, cy, 5, s) : '' };
  })),
  pencil: sketchBox(70, 12.4, 9, { r: 2, amp: 0.4, over: 8, inset: 0 }),
};
/** An answer sheet with four bubbles a row, some shaded, and a pencil, on a clay round. */
export function DoodleSheet() {
  return (
    <svg className="dd dd-a" viewBox="0 0 240 260" aria-hidden focusable="false">
      <path className="dd-fill dd-blob" d={LEFT.blob} />
      <g transform="rotate(-7 120 124)">
        <rect className="dd-fill dd-paper" x="64" y="38" width="112" height="168" rx="6" />
        <g transform="translate(64 38)"><path className="dd-l" d={LEFT.paper} /></g>
        {LEFT.lines.map(d => <path key={d} className="dd-l" d={d} />)}
        {LEFT.bubbles.map(b => (
          <g key={b.k}>
            <path className="dd-l dd-thin" d={b.ring} />
            {b.fill && <path className="dd-l dd-shade" d={b.fill} />}
          </g>
        ))}
      </g>
      <g transform="translate(168 196) rotate(35)">
        <path className="dd-fill dd-paper" d="M0 0 15 -6.2H85V6.2H15Z" />
        <path className="dd-l" d="M15 -6.2 0 0 15 6.2" />
        <path className="dd-fill dd-lead" d="M0 0 5 -2.1V2.1Z" />
        <g transform="translate(15 -6.2)"><path className="dd-l" d={LEFT.pencil} /></g>
        <path className="dd-l dd-thin" d={seg(74, -5.6, 74, 5.6, 27, 0.3)} />
      </g>
    </svg>
  );
}

const RIGHT = {
  blob: blob(118, 136, 90, 9),
  phone: sketchBox(84, 154, 23, { r: 17, amp: 1, over: 22, inset: 0 }),
  notch: seg(108, 58, 132, 58, 31, 0.4),
  tick: smooth([[98, 122], [106, 131], [114, 140], [128, 121], [145, 103]]),
  text: [seg(98, 164, 142, 163, 32), seg(98, 176, 126, 176, 33)],
  sparks: [seg(182, 40, 193, 26, 41, 0.3), seg(188, 54, 205, 49, 42, 0.3), seg(172, 34, 171, 18, 43, 0.3)],
  loops: loops(30, 228, 3, 6.5),
};
/** A phone with a big tick on its screen, three strokes of "done" beside it and a row of loops, on a sage round. */
export function DoodlePhone() {
  return (
    <svg className="dd dd-b" viewBox="0 0 240 260" aria-hidden focusable="false">
      <path className="dd-fill dd-blob" d={RIGHT.blob} />
      <g transform="rotate(8 120 128)">
        <rect className="dd-fill dd-paper" x="78" y="46" width="84" height="154" rx="17" />
        <g transform="translate(78 46)"><path className="dd-l" d={RIGHT.phone} /></g>
        <path className="dd-l" d={RIGHT.notch} />
        <path className="dd-l dd-thick" d={RIGHT.tick} />
        {RIGHT.text.map(d => <path key={d} className="dd-l dd-thin" d={d} />)}
      </g>
      {RIGHT.sparks.map(d => <path key={d} className="dd-l" d={d} />)}
      <path className="dd-l" d={RIGHT.loops} />
    </svg>
  );
}

const END = {
  loops: loops(20, 60, 4, 9),
  ring: sketchOval(70, 70, 46, 44, 77, { turns: 1.12 }),
  tick: smooth([[48, 72], [62, 86], [94, 50]]),
  sparks: [seg(122, 26, 134, 12, 78, 0.3), seg(128, 44, 146, 40, 79, 0.3)],
};
/** White line drawings on the two sides of the closing band. */
export function EndDoodles() {
  return (
    <>
      <svg className="ed ed-l" viewBox="0 0 160 120" aria-hidden focusable="false"><path d={END.loops} /></svg>
      <svg className="ed ed-r" viewBox="0 0 160 140" aria-hidden focusable="false">
        <path d={END.ring} /><path d={END.tick} />{END.sparks.map(d => <path key={d} d={d} />)}
      </svg>
    </>
  );
}
