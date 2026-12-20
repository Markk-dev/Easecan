/* The scanner's motion, written for the Anime.js editor the way the landing page's is (components/landing/motion.ts):
   each call has a literal id, values are literals, and the timeline ends with init(). To tune it, run `npm run editor`
   beside `npm run dev`, open an exam's scanner with ?editor in the address, scan a paper, and SAVE: the editor writes
   the new values back into this file. */
import { createTimeline, stagger, waapi } from 'animejs';

/** A paper lands in the island like a drop in water. The island dips under it a moment (the wait before the splash),
    rises a little past where it was and settles, while fine rings run out from under it on the browser's compositor
    (waapi.animate, off the main thread so a phone stays smooth while scoring and resuming video). The light waves and
    sparks (CSS: .cam-wave, .isl-burst b) follow on the compositor too. */
export function paperLands(island: HTMLElement, rings?: NodeListOf<HTMLElement> | HTMLElement[]) {
  const list = rings ? Array.from(rings) : [];
  list.forEach(el => { el.style.willChange = 'transform, opacity'; });
  const clearWillChange = () => list.forEach(el => { el.style.willChange = ''; });
  const ringAnim = list.length ? waapi.animate(list, {
    transform: { from: 'scale(.35)', to: 'scale(2.6)' },
    opacity: { to: [0, .55, .44, .34, .25, .17, .1, .04, 0], ease: 'linear' },
    duration: 1190,
    delay: stagger(170, { start: 150 }),
    ease: 'cubic-bezier(.33, .67, .67, 1)',
    onComplete: clearWillChange,
  }) : null;
  const tl = createTimeline({ id: 'Paper lands' });
  tl.add(island, { id: 'Island dips', scale: { from: 1, to: .95 }, duration: 170, ease: 'in(2)' }, 0);
  tl.add(island, { id: 'Island rises', scale: [{ to: 1.035, duration: 300, ease: 'out(3)' }, { to: 1, duration: 450, ease: 'inOut(2)' }] }, 170);
  tl.init();
  return {
    revert() {
      tl.revert();
      ringAnim?.revert();
      clearWillChange();
    },
  };
}
