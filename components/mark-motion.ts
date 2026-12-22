/* The moods of the app's logo (components/LiveMark.tsx), written for the Anime.js editor: every call has a literal id,
   values are literals, and every timeline ends with init().
   The logo stays the logo: its face is two upright lines and nothing else. No mouth, no brows, and the lines never bend,
   lean or change thickness; they only move about, and get longer or shorter. What it feels is in where the lines look, how
   long they are and how fast they go, and in how the whole mark tips, squashes, stretches and hops.
   Each mood starts and ends with the logo at rest, so they can follow one another in any order, and markSettles() brings it
   back from the middle of any of them. The lines' units are 1/24 of the mark's height, from the point between them (at rest
   a line goes from -2.09 to 2.09); the pose's are px. A blink stops while a line is still as tall as it is wide. */
import { createTimeline, waapi } from 'animejs';

let breath: ReturnType<typeof waapi.animate> | null = null;
/** a light breath, for as long as it is up: on the compositor, so the page itself does nothing */
export function markBreathes() {
  breath = waapi.animate('.lm-breath', { id: 'Mark breath', scale: { from: '1 1', to: '1.012 1.035' }, duration: 1700, loop: true, alternate: true, ease: 'inOut(2)' });
}
/** the breath is let out from wherever it was */
export function markBreathesOut() {
  if (!breath) return;
  breath.commitStyles(); breath.cancel(); breath = null;
  waapi.animate('.lm-breath', { id: 'Mark breath let out', scale: '1 1', duration: 260, ease: 'out(2)' });
}

/** Nothing going on: a blink, a look to one side, a look to the other. */
export function markGlances(onComplete: () => void) {
  const tl = createTimeline({ id: 'Mark glances', onComplete });
  tl.add('.lm-blink', { id: 'Glance, blink', scaleY: [1, .2, 1], duration: 200, ease: 'inOut(2)' }, 0);
  tl.add('.lm-look', { id: 'Glance right', x: { from: 0, to: 2.2 }, duration: 420, ease: 'inOut(3)' }, 700);
  tl.add('.lm-pose', { id: 'Glance, head right', rotate: { from: 0, to: 4 }, duration: 620, ease: 'inOut(3)' }, 760);
  tl.add('.lm-look', { id: 'Glance left', x: { to: -2.6 }, y: { from: 0, to: .3 }, duration: 560, ease: 'inOut(3)' }, 2200);
  tl.add('.lm-blink', { id: 'Glance, blink on the way', scaleY: [1, .2, 1], duration: 220, ease: 'inOut(2)' }, 2340);
  tl.add('.lm-pose', { id: 'Glance, head left', rotate: { to: -5 }, duration: 760, ease: 'inOut(3)' }, 2260);
  tl.add('.lm-look', { id: 'Glance over', x: { to: 0 }, y: { to: 0 }, duration: 460, ease: 'inOut(3)' }, 3900);
  tl.add('.lm-pose', { id: 'Glance, head up', rotate: { to: 0 }, duration: 620, ease: 'inOut(3)' }, 3940);
  tl.add('.lm-blink', { id: 'Glance, last blink', scaleY: [1, .2, 1], duration: 200, ease: 'inOut(2)' }, 4500);
  tl.init();
  return tl;
}

/** A think: looking up into one corner, then across to the other, the head tipping with it. Then it has it: eyes tall, up
    it goes, and it rocks from side to side, pleased with itself. */
export function markThinks(onComplete: () => void) {
  const tl = createTimeline({ id: 'Mark thinks', onComplete });
  tl.add('.lm-look', { id: 'Think, eyes up', x: { from: 0, to: -2.4 }, y: { from: 0, to: -1.3 }, duration: 560, ease: 'inOut(3)' }, 0);
  tl.add('.lm-pose', { id: 'Think, head tips', rotate: { from: 0, to: -11 }, duration: 780, ease: 'inOut(3)' }, 40);
  tl.add('.lm-eye-l', { id: 'Think, left line in', y1: { from: -2.09, to: -1.5 }, y2: { from: 2.09, to: 1.5 }, duration: 420, ease: 'inOut(2)' }, 300);
  tl.add('.lm-eye-r', { id: 'Think, right line in', y1: { from: -2.09, to: -1.5 }, y2: { from: 2.09, to: 1.5 }, duration: 420, ease: 'inOut(2)' }, 300);
  tl.add('.lm-look', { id: 'Think, turns it over', y: [{ to: -.7, duration: 420, ease: 'inOut(2)' }, { to: -1.5, duration: 420, ease: 'inOut(2)' }] }, 1100);
  tl.add('.lm-blink', { id: 'Think, blink', scaleY: [1, .25, 1], duration: 220, ease: 'inOut(2)' }, 2080);
  tl.add('.lm-look', { id: 'Think, eyes across', x: { to: 1.5 }, y: { to: -1.7 }, duration: 1000, ease: 'inOut(3)' }, 2500);
  tl.add('.lm-pose', { id: 'Think, head across', rotate: { to: 8 }, duration: 1180, ease: 'inOut(3)' }, 2540);
  // there it is
  tl.add('.lm-look', { id: 'Idea, looks at you', x: { to: 0 }, y: { to: 0 }, duration: 260, ease: 'out(3)' }, 4300);
  tl.add('.lm-eye-l', { id: 'Idea, left line tall', y1: [{ to: -2.9, duration: 170, ease: 'out(3)' }, { to: -2.9, duration: 620, ease: 'linear' }, { to: -2.09, duration: 420, ease: 'inOut(2)' }], y2: [{ to: 2.5, duration: 170, ease: 'out(3)' }, { to: 2.5, duration: 620, ease: 'linear' }, { to: 2.09, duration: 420, ease: 'inOut(2)' }] }, 4300);
  tl.add('.lm-eye-r', { id: 'Idea, right line tall', y1: [{ to: -2.9, duration: 170, ease: 'out(3)' }, { to: -2.9, duration: 620, ease: 'linear' }, { to: -2.09, duration: 420, ease: 'inOut(2)' }], y2: [{ to: 2.5, duration: 170, ease: 'out(3)' }, { to: 2.5, duration: 620, ease: 'linear' }, { to: 2.09, duration: 420, ease: 'inOut(2)' }] }, 4300);
  tl.add('.lm-pose', { id: 'Idea, up it goes', y: [{ from: 0, to: -6, duration: 200, ease: 'out(2.2)' }, { to: 0, duration: 210, ease: 'in(2)' }, { to: -2.5, duration: 150, ease: 'out(2)' }, { to: 0, duration: 160, ease: 'in(2)' }] }, 4300);
  tl.add('.lm-pose', { id: 'Idea, rocks', rotate: [{ to: 0, duration: 200, ease: 'out(2)' }, { to: -7, duration: 280, ease: 'inOut(2)' }, { to: 7, duration: 340, ease: 'inOut(2)' }, { to: -5, duration: 340, ease: 'inOut(2)' }, { to: 3, duration: 320, ease: 'inOut(2)' }, { to: 0, duration: 340, ease: 'inOut(2)' }] }, 4300);
  tl.add('.lm-blink', { id: 'Idea, content blink', scaleY: [{ to: .22, duration: 140, ease: 'in(2)' }, { to: .22, duration: 90, ease: 'linear' }, { to: 1, duration: 220, ease: 'out(2)' }] }, 5700);
  tl.init();
  return tl;
}

/** Where is everyone: one line short and the other tall, head on one side; then the other way round. Nobody: a sigh. */
export function markWonders(onComplete: () => void) {
  const tl = createTimeline({ id: 'Mark wonders', onComplete });
  tl.add('.lm-look', { id: 'Wonder, looks left', x: { from: 0, to: -1.7 }, y: { from: 0, to: .3 }, duration: 480, ease: 'inOut(3)' }, 0);
  tl.add('.lm-pose', { id: 'Wonder, leans left', rotate: { from: 0, to: -12 }, duration: 700, ease: 'inOut(3)' }, 40);
  tl.add('.lm-eye-l', { id: 'Wonder, left line short', y1: { from: -2.09, to: -.5 }, y2: { from: 2.09, to: 1.5 }, duration: 320, ease: 'inOut(2)' }, 380);
  tl.add('.lm-eye-r', { id: 'Wonder, right line tall', y1: { from: -2.09, to: -2.9 }, y2: { from: 2.09, to: 2.3 }, duration: 320, ease: 'inOut(2)' }, 380);
  tl.add('.lm-blink', { id: 'Wonder, blink', scaleY: [1, .25, 1], duration: 200, ease: 'inOut(2)' }, 1500);
  tl.add('.lm-look', { id: 'Wonder, looks right', x: { to: 1.5 }, duration: 700, ease: 'inOut(3)' }, 2200);
  tl.add('.lm-pose', { id: 'Wonder, leans right', rotate: { to: 11 }, duration: 900, ease: 'inOut(3)' }, 2240);
  tl.add('.lm-eye-l', { id: 'Wonder, left line tall', y1: { to: -2.9 }, y2: { to: 2.3 }, duration: 420, ease: 'inOut(2)' }, 2480);
  tl.add('.lm-eye-r', { id: 'Wonder, right line short', y1: { to: -.5 }, y2: { to: 1.5 }, duration: 420, ease: 'inOut(2)' }, 2480);
  // nobody: up with the shoulders, and down with everything
  tl.add('.lm-pose', { id: 'Sigh', rotate: { to: 0, duration: 640, ease: 'inOut(3)' }, scaleX: [{ from: 1, to: .98, duration: 460, ease: 'inOut(2)' }, { to: 1.06, duration: 760, ease: 'inOut(2)' }, { to: 1, duration: 620, ease: 'inOut(2)' }], scaleY: [{ from: 1, to: 1.07, duration: 460, ease: 'inOut(2)' }, { to: .91, duration: 760, ease: 'inOut(2)' }, { to: 1, duration: 620, ease: 'inOut(2)' }] }, 4200);
  tl.add('.lm-look', { id: 'Sigh, looks down', x: { to: 0, duration: 460, ease: 'inOut(3)' }, y: [{ to: -.3, duration: 460, ease: 'inOut(2)' }, { to: 2, duration: 760, ease: 'inOut(2)' }, { to: 2, duration: 240, ease: 'linear' }, { to: 0, duration: 520, ease: 'inOut(3)' }] }, 4200);
  tl.add('.lm-eye-l', { id: 'Sigh, left line sinks', y1: [{ to: -2.09, duration: 460, ease: 'inOut(2)' }, { to: -.9, duration: 760, ease: 'inOut(2)' }, { to: -.9, duration: 240, ease: 'linear' }, { to: -2.09, duration: 460, ease: 'inOut(2)' }], y2: [{ to: 2.09, duration: 460, ease: 'inOut(2)' }, { to: 1.2, duration: 760, ease: 'inOut(2)' }, { to: 1.2, duration: 240, ease: 'linear' }, { to: 2.09, duration: 460, ease: 'inOut(2)' }] }, 4200);
  tl.add('.lm-eye-r', { id: 'Sigh, right line sinks', y1: [{ to: -2.09, duration: 460, ease: 'inOut(2)' }, { to: -.9, duration: 760, ease: 'inOut(2)' }, { to: -.9, duration: 240, ease: 'linear' }, { to: -2.09, duration: 460, ease: 'inOut(2)' }], y2: [{ to: 2.09, duration: 460, ease: 'inOut(2)' }, { to: 1.2, duration: 760, ease: 'inOut(2)' }, { to: 1.2, duration: 240, ease: 'linear' }, { to: 2.09, duration: 460, ease: 'inOut(2)' }] }, 4200);
  tl.init();
  return tl;
}

/** Nobody is watching, so it dares a jump. A glare from low in the crouch, wound up until it trembles; eyes tall in the air
    and shut on landing; then quick looks right and left, ducked down, in case someone saw. No one did: it lets go. */
export function markJumps(onComplete: () => void) {
  const tl = createTimeline({ id: 'Mark jumps', onComplete });
  tl.add('.lm-eye-l', { id: 'Dare, left line narrows', y1: { from: -2.09, to: -.75 }, y2: { from: 2.09, to: .95 }, duration: 260, ease: 'out(3)' }, 0);
  tl.add('.lm-eye-r', { id: 'Dare, right line narrows', y1: { from: -2.09, to: -.75 }, y2: { from: 2.09, to: .95 }, duration: 260, ease: 'out(3)' }, 0);
  tl.add('.lm-look', { id: 'Dare, glares', x: { from: 0, to: .8 }, y: { from: 0, to: -.6 }, duration: 420, ease: 'inOut(3)' }, 60);
  tl.add('.lm-pose', { id: 'Dare, crouches', scaleX: [{ from: 1, to: 1.11, duration: 560, ease: 'inOut(2)' }, { to: 1.08, duration: 180, ease: 'inOut(2)' }, { to: 1.17, duration: 420, ease: 'inOut(2)' }], scaleY: [{ from: 1, to: .81, duration: 560, ease: 'inOut(2)' }, { to: .86, duration: 180, ease: 'inOut(2)' }, { to: .71, duration: 420, ease: 'inOut(2)' }], rotate: { from: 0, to: -4, duration: 700, ease: 'inOut(2)' } }, 160);
  tl.add('.lm-pose', { id: 'Dare, trembles', x: [0, .5, -.5, .6, -.6, .6, -.5, 0], duration: 420, ease: 'linear' }, 920);
  // up, a moment in the air, down
  tl.add('.lm-pose', { id: 'Jump', y: [{ from: 0, to: -11, duration: 240, ease: 'out(2.4)' }, { to: -11.5, duration: 100, ease: 'linear' }, { to: 0, duration: 190, ease: 'in(2.4)' }], rotate: [{ to: 8, duration: 240, ease: 'out(2)' }, { to: 0, duration: 290, ease: 'inOut(2)' }] }, 1330);
  tl.add('.lm-pose', { id: 'Jump, stretch and squash', scaleX: [{ to: .91, duration: 110, ease: 'out(2)' }, { to: 1, duration: 210, ease: 'inOut(2)' }, { to: .95, duration: 210, ease: 'in(2)' }, { to: 1.19, duration: 80, ease: 'out(2)' }, { to: .97, duration: 170, ease: 'inOut(2)' }, { to: 1, duration: 180, ease: 'inOut(2)' }], scaleY: [{ to: 1.12, duration: 110, ease: 'out(2)' }, { to: 1, duration: 210, ease: 'inOut(2)' }, { to: 1.06, duration: 210, ease: 'in(2)' }, { to: .74, duration: 80, ease: 'out(2)' }, { to: 1.04, duration: 170, ease: 'inOut(2)' }, { to: 1, duration: 180, ease: 'inOut(2)' }] }, 1330);
  tl.add('.lm-look', { id: 'Jump, sees how high', x: { to: 0 }, y: { to: 0 }, duration: 160, ease: 'out(2)' }, 1330);
  tl.add('.lm-eye-l', { id: 'Jump, left line tall then shut', y1: [{ to: -2.9, duration: 170, ease: 'out(3)' }, { to: -2.9, duration: 270, ease: 'linear' }, { to: -.1, duration: 100, ease: 'out(2)' }], y2: [{ to: 2.5, duration: 170, ease: 'out(3)' }, { to: 2.5, duration: 270, ease: 'linear' }, { to: .6, duration: 100, ease: 'out(2)' }] }, 1340);
  tl.add('.lm-eye-r', { id: 'Jump, right line tall then shut', y1: [{ to: -2.9, duration: 170, ease: 'out(3)' }, { to: -2.9, duration: 270, ease: 'linear' }, { to: -.1, duration: 100, ease: 'out(2)' }], y2: [{ to: 2.5, duration: 170, ease: 'out(3)' }, { to: 2.5, duration: 270, ease: 'linear' }, { to: .6, duration: 100, ease: 'out(2)' }] }, 1340);
  // did anyone see that
  tl.add('.lm-eye-l', { id: 'Oops, left line up', y1: { to: -2.6 }, y2: { to: 2.2 }, duration: 160, ease: 'out(3)' }, 2420);
  tl.add('.lm-eye-r', { id: 'Oops, right line up', y1: { to: -2.6 }, y2: { to: 2.2 }, duration: 160, ease: 'out(3)' }, 2420);
  tl.add('.lm-pose', { id: 'Oops, ducks', scaleX: { to: 1.04 }, scaleY: { to: .92 }, duration: 240, ease: 'out(3)' }, 2440);
  tl.add('.lm-look', { id: 'Oops, darts about', x: [{ to: 2.3, duration: 130, ease: 'out(3)' }, { to: 2.3, duration: 360, ease: 'linear' }, { to: -2.7, duration: 170, ease: 'out(3)' }, { to: -2.7, duration: 420, ease: 'linear' }, { to: 1.6, duration: 160, ease: 'out(3)' }, { to: 1.6, duration: 260, ease: 'linear' }, { to: 0, duration: 260, ease: 'inOut(3)' }] }, 2620);
  tl.add('.lm-pose', { id: 'Oops, turns about', rotate: [{ to: 4, duration: 240, ease: 'out(3)' }, { to: 4, duration: 270, ease: 'linear' }, { to: -5, duration: 300, ease: 'out(3)' }, { to: -5, duration: 300, ease: 'linear' }, { to: 0, duration: 420, ease: 'inOut(3)' }] }, 2660);
  // no one did
  tl.add('.lm-pose', { id: 'Phew', scaleX: [{ to: .98, duration: 340, ease: 'inOut(2)' }, { to: 1.03, duration: 480, ease: 'inOut(2)' }, { to: 1, duration: 420, ease: 'inOut(2)' }], scaleY: [{ to: 1.06, duration: 340, ease: 'inOut(2)' }, { to: .96, duration: 480, ease: 'inOut(2)' }, { to: 1, duration: 420, ease: 'inOut(2)' }] }, 4500);
  tl.add('.lm-eye-l', { id: 'Phew, left line at ease', y1: { to: -2.09 }, y2: { to: 2.09 }, duration: 420, ease: 'inOut(2)' }, 4560);
  tl.add('.lm-eye-r', { id: 'Phew, right line at ease', y1: { to: -2.09 }, y2: { to: 2.09 }, duration: 420, ease: 'inOut(2)' }, 4560);
  tl.add('.lm-blink', { id: 'Phew, slow blink', scaleY: [{ from: 1, to: .22, duration: 220, ease: 'inOut(2)' }, { to: .22, duration: 200, ease: 'linear' }, { to: 1, duration: 320, ease: 'out(2)' }] }, 4900);
  tl.init();
  return tl;
}

/** Bored: the eyes go all the way round, the head after them; then it taps, looks up to see if anything has changed, and
    gives up on it. */
export function markBored(onComplete: () => void) {
  const tl = createTimeline({ id: 'Mark is bored', onComplete });
  tl.add('.lm-eye-l', { id: 'Bored, left lid', y1: { from: -2.09, to: -1 }, y2: { from: 2.09, to: 1.7 }, duration: 520, ease: 'inOut(2)' }, 0);
  tl.add('.lm-eye-r', { id: 'Bored, right lid', y1: { from: -2.09, to: -1 }, y2: { from: 2.09, to: 1.7 }, duration: 520, ease: 'inOut(2)' }, 0);
  tl.add('.lm-look', { id: 'Bored, eyes roll', x: [{ from: 0, to: -2.6, duration: 420, ease: 'inOut(2)' }, { to: 0, duration: 380, ease: 'in(1.6)' }, { to: 2.4, duration: 380, ease: 'out(1.6)' }, { to: 0, duration: 460, ease: 'inOut(2)' }], y: [{ from: 0, to: .2, duration: 420, ease: 'inOut(2)' }, { to: -2.6, duration: 380, ease: 'out(1.6)' }, { to: .2, duration: 380, ease: 'in(1.6)' }, { to: 1.2, duration: 460, ease: 'inOut(2)' }] }, 620);
  tl.add('.lm-pose', { id: 'Bored, head rolls', rotate: [{ from: 0, to: -6, duration: 520, ease: 'inOut(2)' }, { to: 6, duration: 760, ease: 'inOut(2)' }, { to: 0, duration: 520, ease: 'inOut(2)' }] }, 700);
  tl.add('.lm-pose', { id: 'Bored, taps', scaleY: [{ from: 1, to: .94, duration: 110, ease: 'out(2)' }, { to: 1, duration: 170, ease: 'inOut(2)' }, { to: .94, duration: 110, ease: 'out(2)' }, { to: 1, duration: 170, ease: 'inOut(2)' }, { to: .94, duration: 110, ease: 'out(2)' }, { to: 1, duration: 260, ease: 'inOut(2)' }] }, 2700);
  tl.add('.lm-look', { id: 'Bored, looks up', y: [{ to: -.8, duration: 260, ease: 'out(3)' }, { to: -.8, duration: 620, ease: 'linear' }, { to: 0, duration: 520, ease: 'inOut(3)' }] }, 3900);
  tl.add('.lm-eye-l', { id: 'Bored, left line back', y1: { to: -2.09 }, y2: { to: 2.09 }, duration: 260, ease: 'out(3)' }, 3900);
  tl.add('.lm-eye-r', { id: 'Bored, right line back', y1: { to: -2.09 }, y2: { to: 2.09 }, duration: 260, ease: 'out(3)' }, 3900);
  tl.add('.lm-blink', { id: 'Bored, blink', scaleY: [1, .2, 1], duration: 220, ease: 'inOut(2)' }, 4820);
  tl.init();
  return tl;
}

/** Still nobody: a long stretch with the eyes squeezed, then they grow heavy, catch themselves once, and sink; the head
    tips over and the breath goes slow. Asleep, the two lines are short and low. */
export function markSleeps(onComplete: () => void) {
  const tl = createTimeline({ id: 'Mark falls asleep', onComplete: () => {
    breath?.commitStyles(); breath?.cancel();
    breath = waapi.animate('.lm-breath', { id: 'Mark sleeping breath', scale: '1.035 1.085', duration: 2300, loop: true, alternate: true, ease: 'inOut(2)' });
    onComplete();
  } });
  tl.add('.lm-pose', { id: 'Yawn, stretches', rotate: [{ from: 0, to: 7, duration: 820, ease: 'inOut(2)' }, { to: 7, duration: 420, ease: 'linear' }, { to: 0, duration: 680, ease: 'inOut(2)' }], scaleX: [{ from: 1, to: .95, duration: 820, ease: 'inOut(2)' }, { to: .95, duration: 420, ease: 'linear' }, { to: 1.05, duration: 520, ease: 'inOut(2)' }, { to: 1, duration: 420, ease: 'inOut(2)' }], scaleY: [{ from: 1, to: 1.12, duration: 820, ease: 'inOut(2)' }, { to: 1.12, duration: 420, ease: 'linear' }, { to: .94, duration: 520, ease: 'inOut(2)' }, { to: 1, duration: 420, ease: 'inOut(2)' }] }, 0);
  tl.add('.lm-look', { id: 'Yawn, eyes up', y: [{ from: 0, to: -1.2, duration: 820, ease: 'inOut(2)' }, { to: -1.2, duration: 420, ease: 'linear' }, { to: .4, duration: 680, ease: 'inOut(2)' }] }, 0);
  tl.add('.lm-eye-l', { id: 'Yawn, left line squeezed', y1: [{ from: -2.09, to: -.3, duration: 560, ease: 'inOut(2)' }, { to: -.3, duration: 640, ease: 'linear' }, { to: -1.6, duration: 620, ease: 'inOut(2)' }], y2: [{ from: 2.09, to: .5, duration: 560, ease: 'inOut(2)' }, { to: .5, duration: 640, ease: 'linear' }, { to: 1.8, duration: 620, ease: 'inOut(2)' }] }, 160);
  tl.add('.lm-eye-r', { id: 'Yawn, right line squeezed', y1: [{ from: -2.09, to: -.3, duration: 560, ease: 'inOut(2)' }, { to: -.3, duration: 640, ease: 'linear' }, { to: -1.6, duration: 620, ease: 'inOut(2)' }], y2: [{ from: 2.09, to: .5, duration: 560, ease: 'inOut(2)' }, { to: .5, duration: 640, ease: 'linear' }, { to: 1.8, duration: 620, ease: 'inOut(2)' }] }, 160);
  // the eyes get heavy
  tl.add('.lm-eye-l', { id: 'Left line droops', y1: [{ to: .2, duration: 900, ease: 'inOut(2)' }, { to: -1.5, duration: 240, ease: 'out(2)' }, { to: -1.5, duration: 620, ease: 'linear' }, { to: .2, duration: 1000, ease: 'inOut(2)' }], y2: [{ to: 1.6, duration: 900, ease: 'inOut(2)' }, { to: 1.9, duration: 240, ease: 'out(2)' }, { to: 1.9, duration: 620, ease: 'linear' }, { to: 1.4, duration: 1000, ease: 'inOut(2)' }] }, 2600);
  tl.add('.lm-eye-r', { id: 'Right line droops', y1: [{ to: .2, duration: 900, ease: 'inOut(2)' }, { to: -1.5, duration: 240, ease: 'out(2)' }, { to: -1.5, duration: 620, ease: 'linear' }, { to: .2, duration: 1000, ease: 'inOut(2)' }], y2: [{ to: 1.6, duration: 900, ease: 'inOut(2)' }, { to: 1.9, duration: 240, ease: 'out(2)' }, { to: 1.9, duration: 620, ease: 'linear' }, { to: 1.4, duration: 1000, ease: 'inOut(2)' }] }, 2600);
  tl.add('.lm-look', { id: 'Eyes sink', y: [{ to: 1, duration: 900, ease: 'inOut(2)' }, { to: 0, duration: 240, ease: 'out(2)' }, { to: 0, duration: 620, ease: 'linear' }, { to: 1.1, duration: 1000, ease: 'inOut(2)' }] }, 2600);
  tl.add('.lm-pose', { id: 'Head nods and tips', rotate: [{ to: -6, duration: 1000, ease: 'inOut(2)' }, { to: 0, duration: 260, ease: 'out(2)' }, { to: 0, duration: 500, ease: 'linear' }, { to: -13, duration: 1400, ease: 'inOut(2)' }], y: [{ from: 0, to: 1, duration: 1000, ease: 'inOut(2)' }, { to: 0, duration: 260, ease: 'out(2)' }, { to: 0, duration: 500, ease: 'linear' }, { to: 1, duration: 1400, ease: 'inOut(2)' }] }, 2600);
  tl.init();
  return tl;
}

/** Something is going on: the logo at rest again, from the middle of any mood. */
export function markSettles() {
  const tl = createTimeline({ id: 'Mark settles' });
  tl.add('.lm-look', { id: 'Settle, eyes front', x: { to: 0 }, y: { to: 0 }, duration: 280, ease: 'out(3)' }, 0);
  tl.add('.lm-pose', { id: 'Settle, sits straight', x: { to: 0 }, y: { to: 0 }, rotate: { to: 0 }, scaleX: { to: 1 }, scaleY: { to: 1 }, duration: 320, ease: 'out(3)' }, 0);
  tl.add('.lm-blink', { id: 'Settle, eyes open', scaleY: { to: 1 }, duration: 200, ease: 'out(2)' }, 0);
  tl.add('.lm-eye-l', { id: 'Settle, left line', y1: { to: -2.09 }, y2: { to: 2.09 }, duration: 260, ease: 'out(2)' }, 0);
  tl.add('.lm-eye-r', { id: 'Settle, right line', y1: { to: -2.09 }, y2: { to: 2.09 }, duration: 260, ease: 'out(2)' }, 0);
  tl.init();
  return tl;
}

/** Woken from sleep: eyes as tall as they go, a jump and a shake of the head, two quick blinks; then glad to see you, it
    rocks from side to side. */
export function markWakes() {
  const tl = createTimeline({ id: 'Mark wakes' });
  tl.add('.lm-eye-l', { id: 'Wake, left line tall', y1: [{ to: -3, duration: 130, ease: 'out(3)' }, { to: -3, duration: 420, ease: 'linear' }, { to: -2.09, duration: 360, ease: 'inOut(2)' }], y2: [{ to: 2.5, duration: 130, ease: 'out(3)' }, { to: 2.5, duration: 420, ease: 'linear' }, { to: 2.09, duration: 360, ease: 'inOut(2)' }] }, 0);
  tl.add('.lm-eye-r', { id: 'Wake, right line tall', y1: [{ to: -3, duration: 130, ease: 'out(3)' }, { to: -3, duration: 420, ease: 'linear' }, { to: -2.09, duration: 360, ease: 'inOut(2)' }], y2: [{ to: 2.5, duration: 130, ease: 'out(3)' }, { to: 2.5, duration: 420, ease: 'linear' }, { to: 2.09, duration: 360, ease: 'inOut(2)' }] }, 0);
  tl.add('.lm-look', { id: 'Wake, stares', x: { to: 0 }, y: { to: 0 }, duration: 160, ease: 'out(2)' }, 0);
  tl.add('.lm-pose', { id: 'Wake, jumps', y: [{ to: -7, duration: 170, ease: 'out(2.4)' }, { to: 0, duration: 200, ease: 'in(2)' }, { to: -2, duration: 130, ease: 'out(2)' }, { to: 0, duration: 140, ease: 'in(2)' }] }, 0);
  tl.add('.lm-pose', { id: 'Wake, shakes and rocks', rotate: [{ to: 7, duration: 170, ease: 'out(2)' }, { to: -6, duration: 180, ease: 'inOut(2)' }, { to: 5, duration: 180, ease: 'inOut(2)' }, { to: 0, duration: 200, ease: 'inOut(2)' }, { to: -6, duration: 300, ease: 'inOut(2)' }, { to: 6, duration: 340, ease: 'inOut(2)' }, { to: 0, duration: 340, ease: 'inOut(2)' }] }, 0);
  tl.add('.lm-blink', { id: 'Wake, blinks twice', scaleY: [{ to: 1, duration: 60, ease: 'linear' }, { to: 1, duration: 500, ease: 'linear' }, { to: .2, duration: 80, ease: 'in(2)' }, { to: 1, duration: 100, ease: 'out(2)' }, { to: .2, duration: 80, ease: 'in(2)' }, { to: 1, duration: 120, ease: 'out(2)' }] }, 0);
  tl.init();
  return tl;
}
