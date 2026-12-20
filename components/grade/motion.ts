/* The scanner's motion, written for the Anime.js editor the way the landing page's is (components/landing/motion.ts):
   each call has a literal id, values are literals, and the timeline ends with init(). To tune it, run `npm run editor`
   beside `npm run dev`, open an exam's scanner with ?editor in the address, scan a paper, and SAVE: the editor writes
   the new values back into this file. */
import { createTimeline } from 'animejs';

/** A paper lands in the island. The island dips under it a moment (the wait before it lands), rises a little past
    where it was and settles; the sparks (CSS: .isl-burst b) fly out as it rises. */
export function paperLands(island: HTMLElement) {
  const tl = createTimeline({ id: 'Paper lands' });
  tl.add(island, { id: 'Island dips', scale: { from: 1, to: .95 }, duration: 170, ease: 'in(2)' }, 0);
  tl.add(island, { id: 'Island rises', scale: [{ to: 1.035, duration: 300, ease: 'out(3)' }, { to: 1, duration: 450, ease: 'inOut(2)' }] }, 170);
  tl.init();
  return tl;
}
