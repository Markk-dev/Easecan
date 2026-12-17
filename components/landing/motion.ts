/* Every movement on the landing page, written for the Anime.js editor: each call has a literal id, values are
   literals, and each timeline ends with init(). Run `npm run editor` beside `npm run dev`, open the home page with
   ?editor (http://localhost:3000/?editor), then tune and SAVE: the editor writes the new values back into this file.
   The loops start paused: page.tsx plays only the one on screen, and none while the page scrolls. Each loop ends
   where it began (hidden things hidden, the pen off the page), so it repeats without a jump.
   Pen and pencil stops are in em, and their em is the panel's --u unit (see mocks.tsx): on the exam a choice starts
   at 3.66 + 10 x column and its row's middle is 13.87 + 4.6 x row; on the answer sheet the bubbles sit at
   8.7, 12, 15.3 and 18.61 across and 16, 20.52, 25.04, 29.56 and 34.08 down. */
import { createTimeline, cubicBezier, onScroll, animate, splitText, stagger, svg } from 'animejs';

/** Headline, copy, the two drawings beside it and the picture below. Plays once, on load. */
export function heroIntro() {
  const title = splitText('.lp-title', { words: { wrap: 'clip' }, chars: false });
  const tl = createTimeline({ id: 'Hero intro' });
  tl.add(title.words, { id: 'Title words', y: { from: '110%', to: '0%' }, duration: 1000, ease: cubicBezier(.3, 0, .3, 1), delay: stagger(45) }, 100);
  tl.add('.dd-fill', { id: 'Drawing colour', opacity: { from: 0, to: 1 }, scale: { from: .86, to: 1 }, duration: 700, ease: 'out(3)', delay: stagger(60) }, 300);
  tl.add(svg.createDrawable('.dd-l'), { id: 'Drawings draw', draw: ['0 0', '0 1'], duration: 700, ease: 'inOut(2)', delay: stagger(28) }, 450);
  tl.add('.lp-fade', { id: 'Copy in', opacity: { from: 0, to: 1 }, y: { from: 16, to: 0 }, duration: 800, ease: 'out(3)', delay: stagger(90) }, 450);
  tl.add(svg.createDrawable('.ul-line'), { id: 'Underline draw', draw: ['0 0', '0 1'], duration: 650, ease: 'inOut(2)', delay: stagger(240) }, 900);
  tl.add('.hp', { id: 'Picture rise', opacity: { from: 0, to: 1 }, y: { from: 40, to: 0 }, duration: 1200, ease: cubicBezier(.3, 0, .3, 1) }, 550);
  tl.init();
  return () => title.revert();
}

/** The drawer: a card steps back and dims as the next one slides over it. */
export function pageMotion() {
  animate('.st-card[data-i="0"]', { id: 'Card 1 recede', scale: { from: 1, to: .94 }, y: { from: 0, to: -10 }, ease: 'linear', autoplay: onScroll({ id: 'Card 1 recede observer', target: '.st-card[data-i="1"]', enter: 'end start', leave: '20% start', sync: .9 }) });
  animate('.st-card[data-i="0"] .st-shade', { id: 'Card 1 dim', opacity: { from: 0, to: .55 }, ease: 'linear', autoplay: onScroll({ id: 'Card 1 dim observer', target: '.st-card[data-i="1"]', enter: 'end start', leave: '20% start', sync: .9 }) });
  animate('.st-card[data-i="1"]', { id: 'Card 2 recede', scale: { from: 1, to: .96 }, y: { from: 0, to: -6 }, ease: 'linear', autoplay: onScroll({ id: 'Card 2 recede observer', target: '.st-card[data-i="2"]', enter: 'end start', leave: '22% start', sync: .9 }) });
  animate('.st-card[data-i="1"] .st-shade', { id: 'Card 2 dim', opacity: { from: 0, to: .45 }, ease: 'linear', autoplay: onScroll({ id: 'Card 2 dim observer', target: '.st-card[data-i="2"]', enter: 'end start', leave: '22% start', sync: .9 }) });
}

/** Hero, about 6 s: the pretest bars rise, then this quiz's, the weakest topic is circled and noted by hand, and the
    newest paper joins the list. Then everything sinks back for the next round. */
export function heroLoop() {
  const oval = svg.createDrawable('.hc-oval path');
  const arrow = svg.createDrawable('.hc-arr path');
  const tl = createTimeline({ id: 'Hero results', loop: true, autoplay: false });
  tl.add('.hb-p', { id: 'Pretest bars rise', scaleY: { from: 0, to: 1 }, duration: 750, ease: 'out(3)', delay: stagger(90) }, 0);
  tl.add('.hv-p', { id: 'Pretest values', opacity: { from: 0, to: 1 }, y: { from: '.6em', to: '0em' }, duration: 380, ease: 'out(2)', delay: stagger(90) }, 450);
  tl.add('.hb-q', { id: 'Quiz bars rise', scaleY: { from: 0, to: 1 }, duration: 850, ease: 'out(3)', delay: stagger(110) }, 750);
  tl.add('.hv-q', { id: 'Quiz values', opacity: { from: 0, to: 1 }, y: { from: '.6em', to: '0em' }, scale: { from: .8, to: 1 }, duration: 420, ease: 'outBack(1.7)', delay: stagger(110) }, 1300);
  tl.add(oval, { id: 'Weak topic circled', draw: ['0 0', '0 1'], duration: 700, ease: 'inOut(2)' }, 2050);
  tl.add('.hc-cover', { id: 'Note written', scaleX: { from: 1, to: 0 }, duration: 750, ease: 'inOut(1.3)' }, 2450);
  tl.add('.hl-new', { id: 'New paper in', opacity: { from: 0, to: 1 }, x: { from: '-.8em', to: '0em' }, duration: 450, ease: 'out(3)' }, 2700);
  tl.add('.hl-new .hl-bar i', { id: 'New paper bar', scaleX: { from: 0, to: 1 }, duration: 650, ease: 'out(3)' }, 2850);
  tl.add(arrow, { id: 'Note arrow', draw: ['0 0', '0 1'], duration: 450, ease: 'inOut(2)' }, 3100);
  tl.add('.hb', { id: 'Bars sink', scaleY: { to: 0 }, duration: 450, ease: 'in(2)', delay: stagger(30) }, 5400);
  tl.add('.hv', { id: 'Values out', opacity: { to: 0 }, duration: 260 }, 5400);
  tl.add(oval, { id: 'Circle wipes', draw: { to: '1 1' }, duration: 320 }, 5400);
  tl.add(arrow, { id: 'Arrow wipes', draw: { to: '1 1' }, duration: 320 }, 5400);
  tl.add('.hc-note', { id: 'Note out', opacity: { from: 1, to: 0 }, duration: 260 }, 5400);
  tl.add('.hl-new', { id: 'New paper out', opacity: { to: 0 }, duration: 260 }, 5450);
  tl.set('.hc-cover', { id: 'Note cover reset', scaleX: 1 }, 5900);
  tl.set('.hc-note', { id: 'Note back', opacity: 1 }, 5900);
  tl.add({ id: 'Hero results rest', duration: 150 });
  tl.init();
  return [tl];
}

/** Card 1, about 8 s: the name is written in pen, then the highlighter marks the right choice of all five
    questions, one stroke each, and leaves the page. The marks fade and the page is clean again. */
export function keyLoop() {
  const tl = createTimeline({ id: 'Key marks', loop: true, autoplay: false });
  tl.add('.kd-cover', { id: 'Name written', scaleX: { from: 1, to: 0 }, duration: 900, ease: 'inOut(1.3)' }, 100);
  tl.add('.k-pen', { id: 'Pen to item 1', x: { from: '44em', to: '13.66em' }, y: { from: '40em', to: '13.87em' }, rotate: { from: 8, to: 0 }, duration: 650, ease: 'inOut(3)' }, 700);
  tl.add('.k-pen', { id: 'Pen marks item 1', x: { to: '22.49em' }, duration: 430, ease: 'inOut(2)' }, 1400);
  tl.add('.k-hl[data-n="0"]', { id: 'Item 1 highlighted', scaleX: { from: 0, to: 1 }, duration: 430, ease: 'inOut(2)' }, 1400);
  tl.add('.k-pen', { id: 'Pen to item 2', x: { to: '23.66em' }, y: { to: '18.47em' }, duration: 420, ease: 'inOut(3)' }, 1950);
  tl.add('.k-pen', { id: 'Pen marks item 2', x: { to: '32.49em' }, duration: 430, ease: 'inOut(2)' }, 2420);
  tl.add('.k-hl[data-n="1"]', { id: 'Item 2 highlighted', scaleX: { from: 0, to: 1 }, duration: 430, ease: 'inOut(2)' }, 2420);
  tl.add('.k-pen', { id: 'Pen to item 3', x: { to: '3.66em' }, y: { to: '23.07em' }, duration: 560, ease: 'inOut(3)' }, 2970);
  tl.add('.k-pen', { id: 'Pen marks item 3', x: { to: '12.49em' }, duration: 430, ease: 'inOut(2)' }, 3580);
  tl.add('.k-hl[data-n="2"]', { id: 'Item 3 highlighted', scaleX: { from: 0, to: 1 }, duration: 430, ease: 'inOut(2)' }, 3580);
  tl.add('.k-pen', { id: 'Pen to item 4', x: { to: '33.66em' }, y: { to: '27.67em' }, duration: 600, ease: 'inOut(3)' }, 4130);
  tl.add('.k-pen', { id: 'Pen marks item 4', x: { to: '42.49em' }, duration: 430, ease: 'inOut(2)' }, 4780);
  tl.add('.k-hl[data-n="3"]', { id: 'Item 4 highlighted', scaleX: { from: 0, to: 1 }, duration: 430, ease: 'inOut(2)' }, 4780);
  tl.add('.k-pen', { id: 'Pen to item 5', x: { to: '13.66em' }, y: { to: '32.27em' }, duration: 600, ease: 'inOut(3)' }, 5330);
  tl.add('.k-pen', { id: 'Pen marks item 5', x: { to: '22.49em' }, duration: 430, ease: 'inOut(2)' }, 5980);
  tl.add('.k-hl[data-n="4"]', { id: 'Item 5 highlighted', scaleX: { from: 0, to: 1 }, duration: 430, ease: 'inOut(2)' }, 5980);
  tl.add('.k-pen', { id: 'Pen away', x: { to: '44em' }, y: { to: '40em' }, rotate: { to: 8 }, duration: 700, ease: 'inOut(2)' }, 6600);
  tl.add('.k-hl', { id: 'Highlights fade', opacity: { from: 1, to: 0 }, duration: 450 }, 7600);
  tl.add('.kd-name', { id: 'Name fades', opacity: { from: 1, to: 0 }, duration: 450 }, 7600);
  tl.set('.k-hl', { id: 'Highlights reset', scaleX: 0, opacity: 1 }, 8100);
  tl.set('.kd-cover', { id: 'Cover reset', scaleX: 1 }, 8100);
  tl.set('.kd-name', { id: 'Name back', opacity: 1 }, 8100);
  tl.add({ id: 'Key marks rest', duration: 150 });
  tl.init();
  return [tl];
}

/** Card 2, about 12 s: the pencil works down the sheet. On item 1 it hovers on A before it settles on B; on item 2
    it weighs C, then picks D; item 3 it knows; on item 4 it tries B and C before D; item 5 it knows. Each pick is
    shaded in quick strokes, then the pencil leaves and the marks fade. */
export function shadeLoop() {
  const s1 = svg.createDrawable('.sh-scrib[data-q="1"]');
  const s2 = svg.createDrawable('.sh-scrib[data-q="2"]');
  const s3 = svg.createDrawable('.sh-scrib[data-q="3"]');
  const s4 = svg.createDrawable('.sh-scrib[data-q="4"]');
  const s5 = svg.createDrawable('.sh-scrib[data-q="5"]');
  const tl = createTimeline({ id: 'Shading', loop: true, autoplay: false });
  tl.set(s1, { id: 'Scribble 1 reset', draw: '0 0' }, 0);
  tl.set(s2, { id: 'Scribble 2 reset', draw: '0 0' }, 0);
  tl.set(s3, { id: 'Scribble 3 reset', draw: '0 0' }, 0);
  tl.set(s4, { id: 'Scribble 4 reset', draw: '0 0' }, 0);
  tl.set(s5, { id: 'Scribble 5 reset', draw: '0 0' }, 0);
  tl.set('.sh-fill', { id: 'Fills reset', opacity: 0 }, 0);
  tl.set('.sh-mk', { id: 'Marks back', opacity: 1 }, 0);
  tl.add('.sh-pen', { id: 'Pencil to item 1, A', x: { from: '42em', to: '8.7em' }, y: { from: '48em', to: '14.8em' }, rotate: { from: 10, to: 0 }, duration: 700, ease: 'inOut(3)' }, 150);
  tl.add('.sh-pen', { id: 'Thinking on item 1', rotate: [{ to: -6, duration: 220 }, { to: 4, duration: 220 }, { to: 0, duration: 160 }], ease: 'inOut(2)' }, 850);
  tl.add('.sh-pen', { id: 'Pencil to item 1, B', x: { to: '12em' }, duration: 280, ease: 'inOut(2)' }, 1450);
  tl.add('.sh-pen', { id: 'Pencil down on item 1', y: { to: '16em' }, duration: 160, ease: 'out(2)' }, 1800);
  tl.add('.sh-pen', { id: 'Shading item 1', x: [{ to: '11.4em', duration: 90 }, { to: '12.6em', duration: 90 }, { to: '11.5em', duration: 90 }, { to: '12.5em', duration: 90 }, { to: '11.6em', duration: 90 }, { to: '12em', duration: 90 }], ease: 'inOut(1.5)' }, 1960);
  tl.add(s1, { id: 'Item 1 scribbled', draw: ['0 0', '0 1'], duration: 540, ease: 'linear' }, 1960);
  tl.add('.sh-fill[data-q="1"]', { id: 'Item 1 filled', opacity: { from: 0, to: .9 }, duration: 300 }, 2350);
  tl.add('.sh-pen', { id: 'Pencil lifts from item 1', y: { to: '14.8em' }, duration: 160, ease: 'out(2)' }, 2520);
  tl.add('.sh-pen', { id: 'Pencil to item 2, C', x: { to: '15.3em' }, y: { to: '19.32em' }, duration: 420, ease: 'inOut(3)' }, 2700);
  tl.add('.sh-pen', { id: 'Thinking on item 2', rotate: [{ to: 5, duration: 200 }, { to: -4, duration: 220 }, { to: 3, duration: 180 }, { to: 0, duration: 140 }], ease: 'inOut(2)' }, 3120);
  tl.add('.sh-pen', { id: 'Pencil to item 2, D', x: { to: '18.61em' }, duration: 280, ease: 'inOut(2)' }, 3880);
  tl.add('.sh-pen', { id: 'Pencil down on item 2', y: { to: '20.52em' }, duration: 160, ease: 'out(2)' }, 4230);
  tl.add('.sh-pen', { id: 'Shading item 2', x: [{ to: '18em', duration: 90 }, { to: '19.2em', duration: 90 }, { to: '18.1em', duration: 90 }, { to: '19.1em', duration: 90 }, { to: '18.2em', duration: 90 }, { to: '18.61em', duration: 90 }], ease: 'inOut(1.5)' }, 4390);
  tl.add(s2, { id: 'Item 2 scribbled', draw: ['0 0', '0 1'], duration: 540, ease: 'linear' }, 4390);
  tl.add('.sh-fill[data-q="2"]', { id: 'Item 2 filled', opacity: { from: 0, to: .9 }, duration: 300 }, 4780);
  tl.add('.sh-pen', { id: 'Pencil lifts from item 2', y: { to: '19.32em' }, duration: 160, ease: 'out(2)' }, 4950);
  tl.add('.sh-pen', { id: 'Pencil to item 3, A', x: { to: '8.7em' }, y: { to: '23.84em' }, duration: 520, ease: 'inOut(3)' }, 5130);
  tl.add('.sh-pen', { id: 'Pencil down on item 3', y: { to: '25.04em' }, duration: 160, ease: 'out(2)' }, 5720);
  tl.add('.sh-pen', { id: 'Shading item 3', x: [{ to: '8.1em', duration: 90 }, { to: '9.3em', duration: 90 }, { to: '8.2em', duration: 90 }, { to: '9.2em', duration: 90 }, { to: '8.3em', duration: 90 }, { to: '8.7em', duration: 90 }], ease: 'inOut(1.5)' }, 5880);
  tl.add(s3, { id: 'Item 3 scribbled', draw: ['0 0', '0 1'], duration: 540, ease: 'linear' }, 5880);
  tl.add('.sh-fill[data-q="3"]', { id: 'Item 3 filled', opacity: { from: 0, to: .9 }, duration: 300 }, 6270);
  tl.add('.sh-pen', { id: 'Pencil lifts from item 3', y: { to: '23.84em' }, duration: 160, ease: 'out(2)' }, 6440);
  tl.add('.sh-pen', { id: 'Pencil to item 4, B', x: { to: '12em' }, y: { to: '28.36em' }, duration: 440, ease: 'inOut(3)' }, 6620);
  tl.add('.sh-pen', { id: 'Thinking on item 4', rotate: [{ to: -5, duration: 220 }, { to: 3, duration: 200 }, { to: 0, duration: 140 }], ease: 'inOut(2)' }, 7060);
  tl.add('.sh-pen', { id: 'Pencil to item 4, C', x: { to: '15.3em' }, duration: 260, ease: 'inOut(2)' }, 7620);
  tl.add('.sh-pen', { id: 'Pencil to item 4, D', x: { to: '18.61em' }, duration: 260, ease: 'inOut(2)' }, 8100);
  tl.add('.sh-pen', { id: 'Pencil down on item 4', y: { to: '29.56em' }, duration: 160, ease: 'out(2)' }, 8450);
  tl.add('.sh-pen', { id: 'Shading item 4', x: [{ to: '18em', duration: 90 }, { to: '19.2em', duration: 90 }, { to: '18.1em', duration: 90 }, { to: '19.1em', duration: 90 }, { to: '18.2em', duration: 90 }, { to: '18.61em', duration: 90 }], ease: 'inOut(1.5)' }, 8610);
  tl.add(s4, { id: 'Item 4 scribbled', draw: ['0 0', '0 1'], duration: 540, ease: 'linear' }, 8610);
  tl.add('.sh-fill[data-q="4"]', { id: 'Item 4 filled', opacity: { from: 0, to: .9 }, duration: 300 }, 9000);
  tl.add('.sh-pen', { id: 'Pencil lifts from item 4', y: { to: '28.36em' }, duration: 160, ease: 'out(2)' }, 9170);
  tl.add('.sh-pen', { id: 'Pencil to item 5, B', x: { to: '12em' }, y: { to: '32.88em' }, duration: 440, ease: 'inOut(3)' }, 9350);
  tl.add('.sh-pen', { id: 'Pencil down on item 5', y: { to: '34.08em' }, duration: 160, ease: 'out(2)' }, 9890);
  tl.add('.sh-pen', { id: 'Shading item 5', x: [{ to: '11.4em', duration: 90 }, { to: '12.6em', duration: 90 }, { to: '11.5em', duration: 90 }, { to: '12.5em', duration: 90 }, { to: '11.6em', duration: 90 }, { to: '12em', duration: 90 }], ease: 'inOut(1.5)' }, 10050);
  tl.add(s5, { id: 'Item 5 scribbled', draw: ['0 0', '0 1'], duration: 540, ease: 'linear' }, 10050);
  tl.add('.sh-fill[data-q="5"]', { id: 'Item 5 filled', opacity: { from: 0, to: .9 }, duration: 300 }, 10440);
  tl.add('.sh-pen', { id: 'Pencil away', x: { to: '42em' }, y: { to: '48em' }, rotate: { to: 10 }, duration: 750, ease: 'inOut(2)' }, 10650);
  tl.add('.sh-mk', { id: 'Marks fade', opacity: { from: 1, to: 0 }, duration: 500 }, 11600);
  tl.add({ id: 'Shading rest', duration: 200 });
  tl.init();
  return [tl];
}

/** Card 3, about 7 s: the shaded sheet zooms out into the phone's camera, the frame locks on its corners and the
    beam reads it. The eight right answers are ringed and listed first, the two wrong ones a beat later, then the
    score and "Saved". The sheet slides away for the next paper. */
export function scanLoop() {
  const arrow = svg.createDrawable('.sc-arr path');
  const tl = createTimeline({ id: 'Scan and mark', loop: true, autoplay: false });
  tl.add('.sc-sheet', { id: 'Sheet appears', opacity: { from: 0, to: 1 }, duration: 450, ease: 'out(2)' }, 0);
  tl.add('.sc-sheet', { id: 'Sheet zooms into the phone', x: { from: '-30em', to: '0em' }, y: { from: '-1.5em', to: '0em' }, scale: { from: 1.9, to: 1 }, duration: 1200, ease: cubicBezier(.65, 0, .35, 1) }, 150);
  tl.add('.sc-frame', { id: 'Frame locks', opacity: { from: 0, to: 1 }, scale: { from: 1.12, to: 1 }, duration: 380, ease: 'out(3)' }, 1250);
  tl.add('.sc-sweep', { id: 'Beam reads', y: { from: '-4%', to: '100%' }, duration: 1150, ease: 'linear' }, 1550);
  tl.add('.sc-sweep', { id: 'Beam fade', opacity: [{ from: 0, to: 1, duration: 150 }, { to: 1, duration: 850 }, { to: 0, duration: 150 }] }, 1550);
  tl.add('.sc-res', { id: 'Result card in', opacity: { from: 0, to: 1 }, x: { from: '1.5em', to: '0em' }, duration: 450, ease: 'out(3)' }, 2500);
  tl.add('.sc-ring[data-ok]', { id: 'Right answers ringed', scale: { from: 0, to: 1 }, opacity: { from: 0, to: 1 }, duration: 380, ease: 'outBack(1.8)', delay: stagger(70) }, 2750);
  tl.add('.sc-it[data-ok]', { id: 'Right answers listed', scale: { from: .4, to: 1 }, opacity: { from: 0, to: 1 }, duration: 380, ease: 'outBack(1.8)', delay: stagger(70) }, 2800);
  tl.add('.sc-ring[data-bad]', { id: 'Wrong answers ringed', scale: { from: 0, to: 1 }, opacity: { from: 0, to: 1 }, duration: 400, ease: 'outBack(1.8)', delay: stagger(110) }, 3650);
  tl.add('.sc-it[data-bad]', { id: 'Wrong answers listed', scale: { from: .4, to: 1 }, opacity: { from: 0, to: 1 }, duration: 400, ease: 'outBack(1.8)', delay: stagger(110) }, 3700);
  tl.add(arrow, { id: 'Result arrow', draw: ['0 0', '0 1'], duration: 450, ease: 'inOut(2)' }, 3900);
  tl.add('.sc-score', { id: 'Score shows', opacity: { from: 0, to: 1 }, scale: { from: .7, to: 1 }, duration: 420, ease: 'outBack(1.8)' }, 4150);
  tl.add('.sc-pill', { id: 'Pill turns green', backgroundColor: { from: 'rgba(20, 19, 18, .72)', to: 'rgba(46, 125, 79, .94)' }, duration: 220 }, 4150);
  tl.add('.sc-hold', { id: 'Hold hides', opacity: { from: 1, to: 0 }, duration: 160 }, 4150);
  tl.add('.sc-saved', { id: 'Saved shows', opacity: { from: 0, to: 1 }, duration: 220 }, 4200);
  tl.add('.sc-sheet', { id: 'Sheet leaves', x: { to: '-5em' }, opacity: { to: 0 }, duration: 550, ease: 'in(2)' }, 6000);
  tl.add('.sc-frame', { id: 'Frame lets go', opacity: { to: 0 }, scale: { to: 1.12 }, duration: 350, ease: 'in(2)' }, 6000);
  tl.add(arrow, { id: 'Arrow wipes', draw: { to: '1 1' }, duration: 300 }, 6000);
  tl.add('.sc-res', { id: 'Result card out', opacity: { to: 0 }, duration: 400 }, 6050);
  tl.add('.sc-pill', { id: 'Pill back', backgroundColor: { to: 'rgba(20, 19, 18, .72)' }, duration: 220 }, 6200);
  tl.add('.sc-saved', { id: 'Saved hides', opacity: { to: 0 }, duration: 180 }, 6200);
  tl.add('.sc-hold', { id: 'Hold back', opacity: { to: 1 }, duration: 200 }, 6300);
  tl.set('.sc-ring', { id: 'Rings reset', opacity: 0, scale: 0 }, 6600);
  tl.set('.sc-it', { id: 'List reset', opacity: 0 }, 6600);
  tl.set('.sc-score', { id: 'Score reset', opacity: 0 }, 6600);
  tl.add({ id: 'Scan and mark rest', duration: 150 });
  tl.init();
  return [tl];
}
