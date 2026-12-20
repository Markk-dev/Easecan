/* The scanner's motion, written for the Anime.js editor the way the landing page's is (components/landing/motion.ts):
   each call has a literal id, values are literals, and the timeline ends with init(). To tune it, run `npm run editor`
   beside `npm run dev`, open an exam's scanner with ?editor in the address, scan a paper, and SAVE: the editor writes
   the new values back into this file. */
import { createTimeline, stagger } from 'animejs';

/** A paper lands in the island like a drop in water. The island dips under it a moment (the wait before the splash),
    rises a little past where it was and settles, and fine rings run out from under it over the picture, one after
    another, fading as they go. The light and the sparks (CSS: .isl-wave, .isl-burst b) follow the first ring. */
export function paperLands(island: HTMLElement, rings: NodeListOf<HTMLElement> | HTMLElement[]) {
  const tl = createTimeline({ id: 'Paper lands' });
  tl.add(island, { id: 'Island dips', scale: { from: 1, to: .95 }, duration: 170, ease: 'in(2)' }, 0);
  tl.add(island, { id: 'Island rises', scale: [{ to: 1.035, duration: 300, ease: 'out(3)' }, { to: 1, duration: 450, ease: 'inOut(2)' }] }, 170);
  tl.add(rings, { id: 'Rings run out', scale: { from: .35, to: 2.6 }, opacity: [{ from: 0, to: .55, duration: 140 }, { to: 0, duration: 1050 }], duration: 1190, ease: 'out(2)', delay: stagger(170) }, 150);
  tl.init();
  return tl;
}
