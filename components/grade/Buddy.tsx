'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { MARK_BAND, MARK_BOX, MARK_EYES, MARK_FACE, MARK_VIEW } from '@/components/mark';

/* The scanner's notch keeps Easecan's mark (components/mark.ts) beside what it says, and the mark keeps up with the
   scanning. With nothing in view it is idle: it breathes, blinks and looks about, and after a while it falls asleep. A
   sheet coming into view wakes it with a start and turns it into a spark that flickers and spins, faster while the
   frames are read; the score turns the spark into the score's ring, which stays until Next or Retake. A sheet that
   looks scanned already gets a long look, head tipping (or, once scored, a ring that tilts as if in doubt).

   It is pieces, each with one transform of its own (the morph, the pose, the breath, the eyes, each eye, each lid), so
   a blink, a glance and a breath never fight over one property, and every motion is transform or opacity: the
   compositor plays it however busy the reading keeps the page. Each piece has one animation at a time, and a new one
   starts from where the piece is that moment, so nothing jumps when the scanner changes its mind mid-way. */

export type Mood =
  | 'idle'   // nothing in view
  | 'hold'   // a sheet in view: the spark, slow
  | 'read'   // its frames being read: the spark, quick
  | 'score'  // scored: the ring
  | 'doubt'  // scored, but it looks like a paper scanned already: the ring, tilting
  | 'unsure' // the sheet just saved is still in view
  | 'squint';// part of the sheet could not be read
type Layer = 'me' | 'spark' | 'ring';
const LAYER: Record<Mood, Layer> = { idle: 'me', unsure: 'me', squint: 'me', hold: 'spark', read: 'spark', score: 'ring', doubt: 'ring' };

/** the notch's own ease: quick to move, long to settle */
const EASE = 'cubic-bezier(.32, .72, 0, 1)';
/** in and out, for the idle */
const SOFT = 'cubic-bezier(.45, 0, .55, 1)';
const IN = 'cubic-bezier(.55, 0, 1, .45)';
const OUT = 'cubic-bezier(.25, .8, .3, 1)';
/** the mark sits small in the one-line pill and full size in the score's row (grade.css, .isl-bud) */
const PILL = 'translate(-3px, -6px) scale(.66)';
const SLEEP_AFTER = 13000;
/** a sheet lost from view for a moment (a hand in the way, the edge of the frame) keeps the spark this long */
const LOST_FOR = 650;
const RAYS = 8;

type Parts = {
  root: HTMLElement; me: HTMLElement; pose: HTMLElement; breath: HTMLElement; eyes: HTMLElement; eye: HTMLElement[]; lid: HTMLElement[];
  spark: HTMLElement; spin: HTMLElement; rays: HTMLElement[]; ring: HTMLElement; ringPose: HTMLElement;
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** the mark's director: told the mood, it moves the pieces there and keeps them alive while it lasts */
function director(p: Parts, reduce: boolean) {
  const now = new Map<Element, Animation>();
  let timers: number[] = [];
  let mood: Mood | null = null, big: boolean | null = null, asleep = false, gen = 0, lost = 0;

  /** the piece stops where it is this moment, its animation written into its style */
  const take = (el: Element) => {
    const a = now.get(el); if (!a) return;
    try { a.commitStyles(); } catch { /* not rendered: nothing to keep */ }
    a.cancel(); now.delete(el);
  };
  /** one animation per piece; the last keyframe stays once it ends */
  const play = (el: HTMLElement, frames: Keyframe[], o: KeyframeAnimationOptions): Animation => {
    take(el);
    const a = el.animate(frames, { fill: 'both', ...o });
    now.set(el, a);
    if (o.iterations !== Infinity) a.finished.then(() => { if (now.get(el) === a) take(el); }, () => {});
    return a;
  };
  /** straight to a pose, unseen */
  const put = (el: HTMLElement, transform: string, opacity?: number) => { take(el); el.style.transform = transform; if (opacity !== undefined) el.style.opacity = String(opacity); };
  const later = (ms: number, f: () => void) => { const t = window.setTimeout(() => { timers = timers.filter(x => x !== t); f(); }, ms); timers.push(t); };
  const quiet = () => { timers.forEach(t => clearTimeout(t)); timers = []; };

  // ---- the mark's ways ----
  const breathe = (deep = false) => play(p.breath, [{ transform: deep ? 'scale(1.025, 1.065)' : 'scale(.985, 1.035)' }], { duration: deep ? 2600 : 1700, easing: SOFT, direction: 'alternate', iterations: Infinity });
  const blink = () => {
    p.lid.forEach(l => play(l, [{ transform: 'none' }, { transform: 'scaleY(.22)', offset: .45 }, { transform: 'none' }], { duration: 190, easing: SOFT }));
  };
  const blinking = (from: number, to: number) => {
    const g = gen;
    const next = () => later(rand(from, to), () => { if (g !== gen) return; if (!document.hidden) { blink(); if (Math.random() < .2) later(270, blink); } next(); });
    next();
  };
  /** a look to one side and back, the head leaning a little with it */
  const glancing = () => {
    const g = gen;
    const next = () => later(rand(2600, 6400), () => {
      if (g !== gen) return; if (document.hidden) return next();
      const side = Math.random() < .5 ? -1 : 1, up = [-.7, 0, 0, .6][Math.floor(Math.random() * 4)], hold = rand(550, 1500), ms = 230 + hold + 280;
      const at = `translate(${side * 2.3}px, ${up}px)`, a = 230 / ms, b = (230 + hold) / ms;
      play(p.eyes, [{ transform: 'none' }, { transform: at, offset: a }, { transform: at, offset: b }, { transform: 'none' }], { duration: ms, easing: SOFT });
      const lean = `rotate(${side * 3.5}deg)`;
      play(p.pose, [{ transform: 'none' }, { transform: lean, offset: a }, { transform: lean, offset: b }, { transform: 'none' }], { duration: ms, easing: SOFT });
      next();
    });
    next();
  };
  const settle = (ms = 380) => {
    play(p.pose, [{ transform: 'none' }], { duration: ms, easing: OUT });
    play(p.eyes, [{ transform: 'none' }], { duration: ms, easing: OUT });
    p.eye.forEach(e => play(e, [{ transform: 'none' }], { duration: ms, easing: OUT }));
  };
  const sleep = () => {
    asleep = true; quiet(); gen++;
    // the lids droop, wait, and close; the head drops and tips; the breath slows and deepens
    // (an eye is an upright line in every mood, the logo's own: shut, it is a short one)
    p.eye.forEach(e => play(e, [{ transform: 'scaleY(.55)', offset: .35 }, { transform: 'scaleY(.55)', offset: .62 }, { transform: 'scaleY(.32)' }], { duration: 1500, easing: SOFT }));
    play(p.eyes, [{ transform: 'translateY(2.4px)' }], { duration: 1500, easing: SOFT });
    play(p.pose, [{ transform: 'translateY(1.6px) rotate(-7deg)' }], { duration: 1700, easing: SOFT });
    breathe(true);
    later(1750, () => play(p.pose, [{ transform: 'translateY(1.2px) rotate(-4deg)' }], { duration: 3300, easing: SOFT, direction: 'alternate', iterations: Infinity }));
  };
  /** woken by a sheet: eyes wide, a jump and a shake */
  const startle = () => {
    asleep = false;
    p.eye.forEach(e => play(e, [{ transform: 'scaleY(1.38)', offset: .3 }, { transform: 'none' }], { duration: 470, easing: OUT }));
    p.lid.forEach(l => put(l, 'none'));
    play(p.eyes, [{ transform: 'translateY(-.6px)', offset: .3 }, { transform: 'none' }], { duration: 470, easing: OUT });
    play(p.pose, [{ transform: 'translateY(-3.6px) rotate(5deg)', offset: .22 }, { transform: 'translateY(-1px) rotate(-6deg)', offset: .45 },
      { transform: 'rotate(3deg)', offset: .68 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
    breathe();
  };

  // ---- the three things it can be ----
  const shown: Record<Layer, HTMLElement> = { me: p.me, spark: p.spark, ring: p.ring };
  /** what is in sight or on its way in */
  const vis: Record<Layer, boolean> = { me: false, spark: false, ring: false };
  const hide = (l: Layer) => {
    vis[l] = false; const el = shown[l];
    const out = l === 'me' ? 'scale(.3) rotate(50deg)' : l === 'spark' ? 'scale(.25) rotate(140deg)' : 'scale(.55)';
    if (reduce) { play(el, [{ opacity: 0 }], { duration: 150 }); return; }
    // gone from sight before it is all the way small, so the two shapes cross only for a moment
    play(el, [{ opacity: 0, offset: .75 }, { transform: out, opacity: 0 }], { duration: 220, easing: IN }).finished.then(() => { if (!vis[l]) rest(l); }, () => {});
  };
  const show = (l: Layer, delay: number) => {
    vis[l] = true; const el = shown[l];
    // caught on its way out, it turns back from where it is; out of sight, it comes in from small
    take(el); const seen = parseFloat(el.style.opacity || '0') > .05;
    if (reduce) { play(el, [{ transform: 'none', opacity: 1 }], { duration: 150, delay }); return; }
    const from = l === 'me' ? 'scale(.45) rotate(-35deg)' : l === 'spark' ? 'scale(.2) rotate(-140deg)' : 'scale(.5)';
    const over = l === 'me' ? 'scale(1.07) rotate(4deg)' : l === 'spark' ? 'scale(1.1) rotate(8deg)' : 'scale(1.07)';
    play(el, [...(seen ? [] : [{ transform: from, opacity: 0, offset: 0 }]), { transform: over, opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }], { duration: seen ? 380 : 500, easing: OUT, delay });
  };
  /** a layer out of sight stops its motion and waits at rest */
  const rest = (l: Layer) => {
    if (l === 'me') { [p.pose, p.breath, p.eyes, ...p.eye, ...p.lid].forEach(el => put(el, 'none')); }
    else if (l === 'spark') { [p.spin, ...p.rays].forEach(el => put(el, 'none')); }
    else put(p.ringPose, 'none');
  };

  const spinning = (quick: boolean) => {
    const spin = now.get(p.spin);
    if (spin && spin.effect && (spin.effect as KeyframeEffect).getTiming().iterations === Infinity) {
      // already spinning: only its speed changes, smoothly, from where it is
      spin.updatePlaybackRate(quick ? 2.3 : 1);
      p.rays.forEach(r => now.get(r)?.updatePlaybackRate(quick ? 1.9 : 1));
      return;
    }
    if (reduce) return;
    play(p.spin, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 5600, iterations: Infinity }).updatePlaybackRate(quick ? 2.3 : 1);
    // each ray grows and shrinks on its own beat: together they flicker like a spark being struck
    p.rays.forEach((r, k) => {
      const main = k % 2 === 0, base = main ? [1, .5, .88, .62] : [.62, .98, .4, .8];
      const vals = base.map((_, i) => base[(i + k) % base.length]);
      play(r, vals.map(v => ({ transform: `scaleX(${v})` })), { duration: 760 + ((k * 137) % 520), delay: -((k * 211) % 900), easing: SOFT, direction: 'alternate', iterations: Infinity })
        .updatePlaybackRate(quick ? 1.9 : 1);
    });
  };

  /** the mood's own behaviour, once its layer shows */
  const enter = (m: Mood) => {
    gen++;
    if (reduce) return;
    if (m === 'idle') { settle(); breathe(); blinking(2200, 5600); glancing(); later(SLEEP_AFTER, sleep); }
    else if (m === 'unsure') {
      // a long look out at you, one eye narrowed, the head tipping slowly one way and the other
      play(p.eyes, [{ transform: 'translateY(-.5px)' }], { duration: 400, easing: OUT });
      play(p.eye[0], [{ transform: 'scaleY(.5)' }], { duration: 400, easing: OUT });
      play(p.eye[1], [{ transform: 'scaleY(1.25)' }], { duration: 400, easing: OUT });
      play(p.pose, [{ transform: 'scale(1.05) rotate(-9deg)' }], { duration: 480, easing: OUT }).finished.then(() => {
        if (mood === 'unsure') play(p.pose, [{ transform: 'scale(1.05) rotate(-9deg)' }, { transform: 'scale(1.05) rotate(6deg)' }], { duration: 1500, easing: SOFT, direction: 'alternate', iterations: Infinity });
      }, () => {});
      breathe(); blinking(3800, 7000);
    } else if (m === 'squint') {
      play(p.eyes, [{ transform: 'none' }], { duration: 320, easing: OUT });
      p.eye.forEach(e => play(e, [{ transform: 'scaleY(.42)' }], { duration: 320, easing: OUT }));
      play(p.pose, [{ transform: 'translateY(.4px) scale(1.06)' }], { duration: 380, easing: OUT });
      breathe(); blinking(3500, 6500);
    } else if (m === 'hold' || m === 'read') spinning(m === 'read');
    else if (m === 'score') play(p.ringPose, [{ transform: 'scale(1.035)' }], { duration: 1700, easing: SOFT, direction: 'alternate', iterations: Infinity });
    else if (m === 'doubt') {
      play(p.ringPose, [{ transform: 'rotate(-10deg)' }], { duration: 480, easing: OUT }).finished.then(() => {
        if (mood === 'doubt') play(p.ringPose, [{ transform: 'rotate(-10deg)' }, { transform: 'rotate(7deg) translateY(-.5px)' }], { duration: 1500, easing: SOFT, direction: 'alternate', iterations: Infinity });
      }, () => {});
    }
  };

  const become = (m: Mood) => {
    const was = mood; mood = m; quiet();
    const layer = LAYER[m], all = Object.keys(shown) as Layer[];
    if (was === null) {
      // the first mood: straight there
      all.forEach(l => { vis[l] = l === layer; put(shown[l], l === layer ? 'none' : 'scale(.3)', l === layer ? 1 : 0); });
      enter(m); return;
    }
    const woke = asleep && m !== 'idle';
    if (woke) startle();
    // whatever else is in sight goes, even one whose going was still waiting when the scanner changed its mind again
    const away = all.filter(l => l !== layer && vis[l]);
    if (away.length || !vis[layer]) {
      // a startled mark is seen startled for a moment before it turns into anything else
      const wait = woke ? 260 : 0;
      if (wait) later(wait, () => away.forEach(hide)); else away.forEach(hide);
      if (!vis[layer]) { show(layer, wait + 120); if (layer === 'me' && !reduce) later(620, blink); } // back as itself: a blink
      enter(m);
    } else if (woke) later(560, () => { if (mood === m) enter(m); });
    else enter(m);
  };

  return {
    set(m: Mood, b: boolean) {
      if (b !== big) {
        const first = big === null; big = b; const to = b ? 'none' : PILL;
        if (first || reduce) put(p.root, to); else play(p.root, [{ transform: to }], { duration: 520, easing: EASE });
      }
      clearTimeout(lost); lost = 0;
      if (m === mood) return;
      // the sheet gone from view: the spark waits a moment before it turns back, so a flicker of the finder is not a morph
      if (m === 'idle' && mood && LAYER[mood] === 'spark' && !reduce) { lost = window.setTimeout(() => { lost = 0; become(m); }, LOST_FOR); return; }
      become(m);
    },
    stop() { clearTimeout(lost); quiet(); gen++; now.forEach(a => a.cancel()); now.clear(); },
  };
}

/** the mark's two lines, in the notch's 28 x 34 px body: each a line drawn exactly where it belongs inside a box on whole
    pixels. As boxes of their own, under 2px wide, they were rounded to the screen's pixels, one thinner than the other. */
const K = 34 / MARK_BOX.h;
const EYES = MARK_EYES.map(([x, y, w, h]) => {
  const cx = (28 - MARK_BOX.w * K) / 2 + (x + w / 2 - MARK_BOX.x) * K, cy = (y + h / 2 - MARK_BOX.y) * K;
  const left = Math.round(cx) - 4, top = Math.round(cy) - 7;
  return { left, top, x: cx - left, y: cy - top, half: ((h - w) / 2) * K, w: w * K, mid: `${cx - left}px ${cy - top}px` };
});

/** Easecan's mark in the notch, alive. ring: the score's ring, shown while the mood is score or doubt. */
export default function Buddy({ mood, big, ring }: { mood: Mood; big: boolean; ring: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const run = useRef<ReturnType<typeof director> | null>(null);
  const lastRing = useRef<ReactNode>(null); if (ring) lastRing.current = ring;

  useLayoutEffect(() => {
    const r = root.current; if (!r) return;
    const q = (s: string) => r.querySelector<HTMLElement>(s)!, all = (s: string) => Array.from(r.querySelectorAll<HTMLElement>(s));
    const d = director({
      root: r, me: q('.bud-me'), pose: q('.bud-pose'), breath: q('.bud-breath'), eyes: q('.bud-eyes'), eye: all('.bud-eye'), lid: all('.bud-eye > b'),
      spark: q('.bud-spark'), spin: q('.bud-spin'), rays: all('.bud-spin b'), ring: q('.bud-ring'), ringPose: q('.bud-ring-pose'),
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    run.current = d;
    return () => { d.stop(); run.current = null; };
  }, []);
  useLayoutEffect(() => { run.current?.set(mood, big); }, [mood, big]);

  return (
    <div className="isl-bud" aria-hidden>
      <div ref={root} className="bud">
        <div className="bud-me"><div className="bud-pose"><div className="bud-breath">
          <div className="bud-body">
            <svg viewBox={MARK_VIEW} focusable="false"><path d={MARK_BAND} fillRule="evenodd" /><path d={MARK_FACE} /></svg>
            <div className="bud-eyes">
              {EYES.map((e, i) => (
                <i key={i} className="bud-eye" style={{ left: e.left, top: e.top, transformOrigin: e.mid }}>
                  <b style={{ transformOrigin: e.mid }}><svg viewBox="0 0 8 14" focusable="false"><line x1={e.x} x2={e.x} y1={e.y - e.half} y2={e.y + e.half} strokeWidth={e.w} /></svg></b>
                </i>
              ))}
            </div>
          </div>
        </div></div></div>
        <div className="bud-spark"><div className="bud-spin">
          {Array.from({ length: RAYS }, (_, k) => <i key={k} style={{ transform: `rotate(${(360 / RAYS) * k - 90}deg)` }}><b /></i>)}
        </div></div>
        <div className="bud-ring"><div className="bud-ring-pose">{ring ?? lastRing.current}</div></div>
      </div>
    </div>
  );
}
