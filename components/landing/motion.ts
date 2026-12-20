/* Every movement on the landing page, written for the Anime.js editor: each call has a literal id, values are
   literals, and each timeline ends with init(). Run `npm run editor` beside `npm run dev`, open the home page with
   ?editor (http://localhost:3000/?editor), then tune and SAVE: the editor writes the new values back into this file.
   The loops start paused: page.tsx plays only the one on screen, and none while the page scrolls. Each loop ends
   where it began (hidden things hidden, the pen off the page), so it repeats without a jump.
   Pen and pencil stops are in em, and their em is the panel's --u unit (see mocks.tsx): on the exam a choice starts
   at 3.66 + 10 x column and its row's middle is 13.87 + 4.6 x row; on the answer sheet the bubbles sit at
   8.7, 12, 15.3 and 18.61 across and 16, 20.52, 25.04, 29.56 and 34.08 down. */
import { createTimeline, cubicBezier, onScroll, animate, splitText, stagger, svg } from 'animejs';

/** Plays once, on load, in order of reading: the headline settles first, then the copy under it, then the drawings
    beside it and the underline, and last the picture below. Nothing else on the page starts until this is done
    (page.tsx). */
export function heroIntro() {
  const title = splitText('.lp-title', { words: { wrap: 'clip' }, chars: false });
  const tl = createTimeline({ id: 'Hero intro' });
  tl.add(title.words, { id: 'Title words', y: { from: '135%', to: '0%' }, duration: 900, ease: cubicBezier(.3, 0, .3, 1), delay: stagger(45) }, 80);
  tl.add('.lp-fade', { id: 'Copy in', opacity: { from: 0, to: 1 }, y: { from: 14, to: 0 }, duration: 700, ease: 'out(3)', delay: stagger(90) }, 520);
  tl.add(svg.createDrawable('.ul-line'), { id: 'Underline draw', draw: ['0 0', '0 1'], duration: 600, ease: 'inOut(2)', delay: stagger(240) }, 950);
  tl.add('.dd-fill', { id: 'Drawing colour', opacity: { from: 0, to: 1 }, scale: { from: .86, to: 1 }, duration: 650, ease: 'out(3)', delay: stagger(60) }, 1050);
  tl.add(svg.createDrawable('.dd-l'), { id: 'Drawings draw', draw: ['0 0', '0 1'], duration: 650, ease: 'inOut(2)', delay: stagger(28) }, 1150);
  tl.add('.hp', { id: 'Picture rise', opacity: { from: 0, to: 1 }, y: { from: 32, to: 0 }, duration: 1000, ease: cubicBezier(.3, 0, .3, 1) }, 1100);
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

/** Hero film, about 30 s, on a loop, played in the app itself (film.tsx): a Word exam is dragged onto the exams page and
    read; its key fills in; a click on Answer sheet, a quarter sheet is picked and printed. The shot pans right, softened
    on its way, onto the printed sheet on a table, and pulls slowly back: it was the camera of a tablet held over it,
    running the app's scanner, its camera showing the very sheets on the table. The finder opens onto the paper's own
    edges, the paper is drawn up into the island, which opens into one slim row with the score; Next, and the tablet is slid away. The shot pans back to the laptop, where the
    results take the new paper in. A click on Exams goes back to the start, so the last frame is the first. The laptop's camera holds its transform-origin still and
    scales about it; the cursor's stops are in the app's px (1280 x 800). */
export function heroFilm() {
  const tl = createTimeline({ id: 'Hero film', loop: true, autoplay: false });

  // the camera's own ground shows only once the first pan has stopped
  tl.set(['.fm .fd-bg', '.fm .fd-dots'], { id: 'Camera ground hidden', opacity: 0 }, 0);

  // the camera over the laptop
  tl.add('.fm-cam', { id: 'Cam to page', scale: { from: 1, to: 1.12 }, transformOrigin: { from: '50% 0%', to: '50% 0%' }, duration: 2000, ease: 'inOut(3)' }, 300);
  tl.add('.fm-cam', { id: 'Cam to add exam', scale: { to: 1.35 }, transformOrigin: { to: '100% 0%' }, duration: 1100, ease: 'inOut(3)' }, 2450);
  tl.add('.fm-cam', { id: 'Cam to key', scale: { to: 1.1 }, transformOrigin: { to: '50% 0%' }, duration: 1100, ease: 'inOut(3)' }, 3700);
  tl.add('.fm-cam', { id: 'Cam to answer sheet', scale: { to: 1.3 }, transformOrigin: { to: '100% 0%' }, duration: 900, ease: 'inOut(3)' }, 7000);
  tl.add('.fm-cam', { id: 'Cam to size', transformOrigin: { to: '0% 0%' }, duration: 1000, ease: 'inOut(3)' }, 8350);
  tl.add('.fm-cam', { id: 'Cam to preview', scale: { to: 1.2 }, transformOrigin: { to: '100% 0%' }, duration: 1100, ease: 'inOut(3)' }, 10450);
  tl.add('.fm-cam', { id: 'Cam to print', scale: { to: 1.3 }, transformOrigin: { to: '0% 0%' }, duration: 900, ease: 'inOut(3)' }, 11800);
  tl.set('.fm-cam', { id: 'Cam over results', scale: 1.06, transformOrigin: '50% 0%' }, 15000);
  tl.add('.fm-cam', { id: 'Cam to stats', scale: { to: 1.2 }, transformOrigin: { to: '50% 0%' }, duration: 1000, ease: 'inOut(3)' }, 24800);
  tl.add('.fm-cam', { id: 'Cam to new paper', scale: { to: 1.15 }, transformOrigin: { to: '40% 0%' }, duration: 900, ease: 'inOut(3)' }, 25700);
  tl.add('.fm-cam', { id: 'Cam pulls back', scale: { to: 1 }, transformOrigin: { to: '50% 0%' }, duration: 1000, ease: 'inOut(3)' }, 27600);

  // the note written over the film, one for each part
  tl.add('.fm-note[data-n="1"]', { id: 'Note 1 in', opacity: { from: 0, to: 1 }, y: { from: '.3em', to: '0em' }, duration: 500, ease: 'out(3)' }, 400);
  tl.add('.fm-note[data-n="1"]', { id: 'Note 1 out', opacity: { to: 0 }, duration: 300, ease: 'in(2)' }, 3400);
  tl.add('.fm-note[data-n="2"]', { id: 'Note 2 in', opacity: { from: 0, to: 1 }, y: { from: '.3em', to: '0em' }, duration: 500, ease: 'out(3)' }, 4300);
  tl.add('.fm-note[data-n="2"]', { id: 'Note 2 out', opacity: { to: 0 }, duration: 300, ease: 'in(2)' }, 7900);
  tl.add('.fm-note[data-n="3"]', { id: 'Note 3 in', opacity: { from: 0, to: 1 }, y: { from: '.3em', to: '0em' }, duration: 500, ease: 'out(3)' }, 8700);
  tl.add('.fm-note[data-n="3"]', { id: 'Note 3 out', opacity: { to: 0 }, duration: 300, ease: 'in(2)' }, 12900);
  tl.add('.fm-note[data-n="4"]', { id: 'Note 4 in', opacity: { from: 0, to: 1 }, y: { from: '.3em', to: '0em' }, duration: 500, ease: 'out(3)' }, 16400);
  tl.add('.fm-note[data-n="4"]', { id: 'Note 4 out', opacity: { to: 0 }, duration: 300, ease: 'in(2)' }, 21900);
  tl.add('.fm-note[data-n="5"]', { id: 'Note 5 in', opacity: { from: 0, to: 1 }, y: { from: '.3em', to: '0em' }, duration: 500, ease: 'out(3)' }, 25000);
  tl.add('.fm-note[data-n="5"]', { id: 'Note 5 out', opacity: { to: 0 }, duration: 300, ease: 'in(2)' }, 28500);

  // 1. the exams page: a Word file is dragged over it, the app's drop cover shows, and the file is read
  tl.add(['.fm-cur', '.fm-file'], { id: 'File dragged in', x: { from: '1520px', to: '640px' }, y: { from: '760px', to: '372px' }, duration: 1450, ease: 'inOut(3)' }, 600);
  tl.add('.fm-drop', { id: 'Drop cover in', opacity: { from: 0, to: 1 }, duration: 260, ease: 'out(2)' }, 1500);
  tl.add('.fm-cur', { id: 'Drop press', scale: [1, .82, 1], duration: 300, ease: 'inOut(2)' }, 2150);
  tl.add('.fm-file', { id: 'File drops', opacity: { from: 1, to: 0 }, scale: { from: 1, to: .4 }, duration: 320, ease: 'in(2)' }, 2200);
  tl.add('.fm-drop', { id: 'Drop cover out', opacity: { to: 0 }, duration: 220 }, 2380);
  tl.add('.fm-add', { id: 'Add exam out', opacity: { from: 1, to: 0 }, duration: 150 }, 2450);
  tl.add('.fm-busy', { id: 'Reading in', opacity: { from: 0, to: 1 }, duration: 150 }, 2450);
  tl.add('.fm-cur', { id: 'Cursor waits', x: { to: '900px' }, y: { to: '330px' }, duration: 900, ease: 'inOut(3)' }, 2500);
  tl.add('.fs-lib', { id: 'Library out', opacity: { from: 1, to: 0 }, duration: 160 }, 3650);

  // 2. the exam opens on its key, and the answers marked in the file fill it in
  tl.add('.fs-key', { id: 'Key in', opacity: { from: 0, to: 1 }, duration: 160 }, 3650);
  tl.add('.fs-key .fs-sc', { id: 'Key scrolls', y: { from: '0px', to: '-170px' }, duration: 900, ease: 'inOut(3)' }, 3900);
  tl.add('.fm-k1 .k-opt[aria-pressed=true]', { id: 'Key fills', opacity: { from: 0, to: 1 }, scale: { from: .5, to: 1 }, duration: 340, ease: 'outBack(2.2)', delay: stagger(220) }, 4650);
  tl.add('.fm-k0 .k-bar', { id: 'Not keyed out', opacity: { from: 1, to: 0 }, duration: 200 }, 6950);
  tl.add('.fm-k1 .k-bar', { id: 'All keyed in', opacity: { from: 0, to: 1 }, duration: 260 }, 6950);
  tl.add('.fm-cur', { id: 'Cursor to answer sheet', x: { to: '1097px' }, y: { to: '88px' }, duration: 800, ease: 'inOut(3)' }, 7250);
  tl.add('.fm-cur', { id: 'Answer sheet press', scale: [1, .82, 1], duration: 260, ease: 'inOut(2)' }, 8100);
  tl.set('.fm-tap', { id: 'Ring on answer sheet', x: '1097px', y: '88px' }, 8050);
  tl.add('.fm-tap', { id: 'Answer sheet ring', opacity: [0, .9, 0], scale: { from: .4, to: 1.5 }, duration: 520, ease: 'out(2)' }, 8100);
  tl.add('.fs-key', { id: 'Key out', opacity: { to: 0 }, duration: 160 }, 8250);

  // 3. the answer sheet: a quarter sheet is picked, and printed
  tl.add('.fs-sheet', { id: 'Sheet in', opacity: { from: 0, to: 1 }, duration: 160 }, 8250);
  tl.add('.fs-sheet .fs-sc', { id: 'Sheet scrolls to size', y: { from: '0px', to: '-150px' }, duration: 800, ease: 'inOut(3)' }, 8500);
  tl.add('.fm-cur', { id: 'Cursor to quarter', x: { to: '356px' }, y: { to: '224px' }, duration: 1000, ease: 'inOut(3)' }, 8950);
  tl.add('.fm-cur', { id: 'Quarter press', scale: [1, .82, 1], duration: 260, ease: 'inOut(2)' }, 10050);
  tl.set('.fm-tap', { id: 'Ring on quarter', x: '356px', y: '224px' }, 10000);
  tl.add('.fm-tap', { id: 'Quarter ring', opacity: [0, .9, 0], scale: { from: .4, to: 1.5 }, duration: 520, ease: 'out(2)' }, 10050);
  tl.add('.fm-s0', { id: 'Whole sheet out', opacity: { from: 1, to: 0 }, duration: 160 }, 10150);
  tl.add('.fm-s1', { id: 'Quarter sheet in', opacity: { from: 0, to: 1 }, duration: 160 }, 10150);
  tl.add('.fs-sheet .fs-sc', { id: 'Sheet scrolls to print', y: { to: '-330px' }, duration: 900, ease: 'inOut(3)' }, 11750);
  tl.add('.fm-cur', { id: 'Cursor to print', x: { to: '297px' }, y: { to: '345px' }, duration: 800, ease: 'inOut(3)' }, 11900);
  tl.add('.fm-cur', { id: 'Print press', scale: [1, .82, 1], duration: 260, ease: 'inOut(2)' }, 12800);
  tl.set('.fm-tap', { id: 'Ring on print', x: '297px', y: '345px' }, 12750);
  tl.add('.fm-tap', { id: 'Print ring', opacity: [0, .9, 0], scale: { from: .4, to: 1.5 }, duration: 520, ease: 'out(2)' }, 12800);
  tl.add('.fm-s1 .s-print .btn', { id: 'Print pressed', scale: [1, .95, 1], duration: 280, ease: 'inOut(2)' }, 12800);

  // 4. a smooth pan to the right over the still ground, onto the printed sheet on the table: the tablet's camera, close
  // up. No blur on the pans: blurring two screen-wide layers every frame is what made them stutter.
  tl.add('.fm-slide', { id: 'Laptop pans away', x: { from: '0%', to: '-100%' }, duration: 1400, ease: 'inOut(2.6)' }, 13100);
  tl.add('.fm-tslide', { id: 'Table pans in', x: { from: '100%', to: '0%' }, duration: 1400, ease: 'inOut(2.6)' }, 13100);
  tl.set(['.fm .fd-bg', '.fm .fd-dots'], { id: 'Camera ground shows', opacity: 1 }, 14500);
  // the laptop gets ready for the way back while it is out of the shot
  tl.set('.fs-sheet', { id: 'Sheet section left', opacity: 0 }, 15000);
  tl.set('.fs-res', { id: 'Results waiting', opacity: 1 }, 15000);
  tl.set('.fm-cur', { id: 'Cursor off the window', x: '1520px', y: '760px' }, 15000);
  tl.set('.fm-k1 .k-opt[aria-pressed=true]', { id: 'Key empty again', opacity: 0, scale: .5 }, 15000);
  tl.set('.fm-k0 .k-bar', { id: 'Not keyed back', opacity: 1 }, 15000);
  tl.set('.fm-k1 .k-bar', { id: 'All keyed hidden', opacity: 0 }, 15000);
  tl.set('.fs-key .fs-sc', { id: 'Key at top', y: '0px' }, 15000);
  tl.set('.fm-s0', { id: 'Whole sheet back', opacity: 1 }, 15000);
  tl.set('.fm-s1', { id: 'Quarter sheet hidden', opacity: 0 }, 15000);
  tl.set('.fs-sheet .fs-sc', { id: 'Sheet at top', y: '0px' }, 15000);
  tl.set('.fm-add', { id: 'Add exam back', opacity: 1 }, 15000);
  tl.set('.fm-busy', { id: 'Reading hidden', opacity: 0 }, 15000);
  tl.set('.fm-file', { id: 'File back', x: '1520px', y: '760px', opacity: 1, scale: 1 }, 15000);

  // 5. the slow pull back: the tablet, held over the sheet, running the scanner
  tl.add('.fm-tlayer', { id: 'Tablet pulls back', scale: { from: 1.85, to: 1 }, duration: 3300, ease: 'inOut(2)' }, 14550);
  tl.add('.fm .fm-isl', { id: 'Scanner shows', opacity: { from: 0, to: 1 }, duration: 500, ease: 'out(2)' }, 16500);
  tl.add('.fm .fm-find', { id: 'Finder shows', opacity: { from: 0, to: 1 }, duration: 400, ease: 'out(2)' }, 16800);
  // held by hand: the tablet sways very slightly the whole time, steadies while the guides lock and the picture is
  // taken, and its camera's picture moves the other way (by --m as much)
  tl.add('.fm-tab', { id: 'Hand sways', x: [{ from: '0cqw', to: '.25cqw', duration: 1650 }, { to: '-.2cqw', duration: 1400 }, { to: '.05cqw', duration: 1100 }, { to: '0cqw', duration: 1100 }, { to: '.2cqw', duration: 1400 }, { to: '-.1cqw', duration: 1150 }],
    y: [{ from: '0cqh', to: '-.3cqh', duration: 1650 }, { to: '.2cqh', duration: 1400 }, { to: '-.05cqh', duration: 1100 }, { to: '0cqh', duration: 1100 }, { to: '.25cqh', duration: 1400 }, { to: '-.15cqh', duration: 1150 }],
    rotate: [{ from: 0, to: -.25, duration: 1650 }, { to: .2, duration: 1400 }, { to: -.05, duration: 1100 }, { to: 0, duration: 1100 }, { to: .18, duration: 1400 }, { to: -.1, duration: 1150 }], ease: 'inOut(2)' }, 14550);
  tl.add('.fd-move', { id: 'Camera picture sways back', x: [{ from: '0cqw', to: '-.135cqw', duration: 1650 }, { to: '.108cqw', duration: 1400 }, { to: '-.027cqw', duration: 1100 }, { to: '0cqw', duration: 1100 }, { to: '-.108cqw', duration: 1400 }, { to: '.054cqw', duration: 1150 }],
    y: [{ from: '0cqh', to: '.162cqh', duration: 1650 }, { to: '-.108cqh', duration: 1400 }, { to: '.027cqh', duration: 1100 }, { to: '0cqh', duration: 1100 }, { to: '-.135cqh', duration: 1400 }, { to: '.081cqh', duration: 1150 }],
    rotate: [{ from: 0, to: .25, duration: 1650 }, { to: -.2, duration: 1400 }, { to: .05, duration: 1100 }, { to: 0, duration: 1100 }, { to: -.18, duration: 1400 }, { to: .1, duration: 1150 }], ease: 'inOut(2)' }, 14550);
  tl.add('.fm .fm-find', { id: 'Finder opens', opacity: { to: 0 }, scale: { from: 1, to: 2.8 }, duration: 320, ease: 'in(2)' }, 18100);
  tl.add('.fm .fm-guides', { id: 'Outline opens onto the paper', opacity: { from: 0, to: 1, duration: 260, ease: 'out(2)' }, scale: { from: .62, to: 1, duration: 560, ease: 'out(4)' } }, 18240);
  tl.add('.fm-pill > i', { id: 'Dot steady', backgroundColor: { from: 'rgba(255, 255, 255, .55)', to: '#c96442' }, duration: 220 }, 18500);
  tl.add('.fm-h1', { id: 'Hint point out', opacity: { from: 1, to: 0 }, duration: 150 }, 18500);
  tl.add('.fm .fm-isl', { id: 'Pill fits hold still', width: { from: '146px', to: '103px' }, duration: 300, ease: 'inOut(3)' }, 18500);
  tl.add('.fm .fm-isl', { id: 'Pill fits got it', width: { to: '81px' }, duration: 260, ease: 'inOut(3)' }, 19420);
  tl.add('.fm-h2', { id: 'Hint hold in', opacity: [0, 1, 1, 0], duration: 900 }, 18560);
  tl.add('.fm-h3', { id: 'Hint got it', opacity: [0, 1, 1, 0], duration: 1000, ease: 'linear' }, 19450);
  tl.add('.fd-dim', { id: 'Feed dims', opacity: { from: 0, to: .56 }, duration: 350, ease: 'out(2)' }, 19450);
  tl.add('.fm-flash', { id: 'Freeze flash', opacity: [0, .55, 0], duration: 360, ease: 'out(2)' }, 19450);
  tl.set('.fm-shot', { id: 'Picture taken', opacity: 1 }, 19500);
  tl.add('.fm .fm-guides', { id: 'Guides go', opacity: { to: 0 }, duration: 220 }, 19550);
  tl.add('.fm-shot', { id: 'Paper flies to island', '--fly': { from: 0, to: 1 }, duration: 700, ease: 'inOut(3)' }, 19800);
  tl.add('.fm-shot', { id: 'Paper lands', opacity: { to: 0 }, duration: 150 }, 20380);
  tl.add('.fm-pill', { id: 'Pill makes room', opacity: { from: 1, to: 0 }, duration: 120 }, 20450);
  tl.add('.fm .fm-isl', { id: 'Island opens', width: { from: '81px', to: '350px' }, height: { from: '38px', to: '50px' }, borderRadius: { from: '19px', to: '25px' }, duration: 560, ease: 'outBack(1.5)' }, 20450);
  tl.add('.fm .fm-wave', { id: 'Light runs out of the island', scale: { from: .2, to: 2.1 }, opacity: [{ from: 0, to: .95, duration: 60 }, { to: 0, duration: 890 }], duration: 950, ease: 'out(2.4)', delay: stagger(130) }, 20480);
  tl.add('.fd-dim', { id: 'Feed back', opacity: { to: 0 }, duration: 400, ease: 'inOut(2)' }, 20500);
  tl.add('.fm .fm-got', { id: 'Score in', opacity: { from: 0, to: 1 }, y: { from: '-6px', to: '0px' }, duration: 320, ease: 'out(3)' }, 20650);
  tl.add('.fm-ring', { id: 'Score ring', '--p': { from: 0, to: 80 }, duration: 700, ease: 'out(3)' }, 20700);
  tl.add('.fm-ptap', { id: 'Next tapped', opacity: [0, .9, 0], scale: { from: .4, to: 1.6 }, duration: 560, ease: 'out(2)' }, 21500);
  tl.add('.fm-next', { id: 'Next pressed', scale: [1, .95, 1], duration: 260, ease: 'inOut(2)' }, 21500);
  tl.add('.fm .fm-got', { id: 'Score out', opacity: { to: 0 }, duration: 150 }, 21750);
  tl.add('.fm .fm-isl', { id: 'Island closes', width: { to: '117px' }, height: { to: '38px' }, borderRadius: { to: '19px' }, duration: 420, ease: 'inOut(3)' }, 21800);
  tl.add('.fm-pill', { id: 'Pill back', opacity: { to: 1 }, duration: 200 }, 22050);
  tl.add('.fm-h4', { id: 'Hint next sheet', opacity: { from: 0, to: 1 }, duration: 200 }, 22050);
  tl.add('.fm-pill > i', { id: 'Dot waits', backgroundColor: { to: 'rgba(255, 255, 255, .55)' }, duration: 200 }, 22050);
  tl.add('.fm-tab', { id: 'Tablet slides away', y: { from: '0%', to: '125%' }, duration: 950, ease: 'inOut(3)' }, 22350);

  // 6. back to the laptop: the results take the new paper in
  tl.add('.fm-slide', { id: 'Laptop pans back', x: { from: '-100%', to: '0%' }, duration: 1400, ease: 'inOut(2.6)' }, 23450);
  tl.add('.fm-tslide', { id: 'Table pans away', x: { from: '0%', to: '100%' }, duration: 1400, ease: 'inOut(2.6)' }, 23450);
  tl.add('.fm-r0', { id: 'Results before out', opacity: { from: 1, to: 0 }, duration: 160 }, 25050);
  tl.add('.fm-r1', { id: 'Results now in', opacity: { from: 0, to: 1 }, duration: 160 }, 25050);
  tl.add('.fm-r1 .r-stats dd', { id: 'Numbers take it in', scale: [1, 1.08, 1], duration: 420, ease: 'inOut(2)', delay: stagger(70) }, 25150);
  tl.add('.fs-res .fs-sc', { id: 'Results scroll', y: { from: '0px', to: '-420px' }, duration: 1000, ease: 'inOut(3)' }, 25700);
  tl.add('.fm-r1 .st-dot[aria-label^="codedbymarkk"]', { id: 'New dot', scale: { from: 0, to: 1 }, duration: 450, ease: 'outBack(2.4)' }, 26500);
  tl.add('.fm-r1 .r-row:first-child', { id: 'New paper row', height: { from: '0px', to: '54px' }, paddingTop: { from: '0px', to: '8px' }, paddingBottom: { from: '0px', to: '8px' }, opacity: { from: 0, to: 1 }, duration: 520, ease: 'inOut(3)' }, 26500);
  tl.add('.fm-r1 .r-row:first-child', { id: 'New paper glows', backgroundColor: ['rgba(201, 100, 66, 0)', 'rgba(201, 100, 66, .14)', 'rgba(201, 100, 66, 0)'], duration: 1400, ease: 'inOut(2)' }, 26900);
  tl.add('.fm-cur', { id: 'Cursor to exams', x: { to: '1150px' }, y: { to: '30px' }, duration: 1050, ease: 'inOut(3)' }, 27650);
  tl.add('.fm-cur', { id: 'Exams press', scale: [1, .82, 1], duration: 260, ease: 'inOut(2)' }, 28750);
  tl.set('.fm-tap', { id: 'Ring on exams', x: '1150px', y: '30px' }, 28700);
  tl.add('.fm-tap', { id: 'Exams ring', opacity: [0, .9, 0], scale: { from: .4, to: 1.5 }, duration: 520, ease: 'out(2)' }, 28750);
  tl.add('.fs-res', { id: 'Results out', opacity: { to: 0 }, duration: 160 }, 28900);
  tl.add('.fs-lib', { id: 'Library back', opacity: { to: 1 }, duration: 160 }, 28900);
  tl.add('.fm-cur', { id: 'Cursor goes for the next file', x: { to: '1520px' }, y: { to: '760px' }, duration: 1100, ease: 'inOut(2)' }, 29250);
  // the tablet, the table and the results go back while they are out of the shot
  tl.set('.fm-tab', { id: 'Tablet back', y: '0cqh', x: '0cqw', rotate: 0 }, 25000);
  tl.set('.fd-move', { id: 'Camera picture back', y: '0cqh', x: '0cqw', rotate: 0 }, 25000);
  tl.set('.fm-tlayer', { id: 'Tablet close again', scale: 1.85 }, 25000);
  tl.set(['.fm .fd-bg', '.fm .fd-dots'], { id: 'Camera ground hidden again', opacity: 0 }, 25000);
  tl.set('.fm .fm-isl', { id: 'Scanner hidden', opacity: 0, width: '146px' }, 25000);
  tl.set('.fm .fm-find', { id: 'Finder small again', scale: 1, opacity: 0 }, 25000);
  tl.set('.fm .fm-guides', { id: 'Outline hidden', scale: .62, opacity: 0 }, 25000);
  tl.set('.fm-shot', { id: 'Picture gone', opacity: 0, '--fly': 0 }, 25000);
  tl.set('.fm-h1', { id: 'Hint point back', opacity: 1 }, 25000);
  tl.set('.fm-h4', { id: 'Hint next hidden', opacity: 0 }, 25000);
  tl.set('.fm-ring', { id: 'Ring empty', '--p': 0 }, 25000);
  tl.set('.fm-r0', { id: 'Results before back', opacity: 1 }, 29400);
  tl.set('.fm-r1', { id: 'Results now hidden', opacity: 0 }, 29400);
  tl.set('.fm-r1 .st-dot[aria-label^="codedbymarkk"]', { id: 'New dot hidden', scale: 0 }, 29400);
  tl.set('.fm-r1 .r-row:first-child', { id: 'New row folded', height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 }, 29400);
  tl.set('.fs-res .fs-sc', { id: 'Results at top', y: '0px' }, 29400);
  tl.add({ id: 'Hero film rest', duration: 50 });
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

/** Card 3, about 7 s: the guides lock on the corners of the sheet under the tablet, the picture is taken, the eight right
    answers are ringed and then the two wrong ones, and the picture flies into the island, which opens on the score. On
    Next, one long move carries every sheet up a place: the scanned one slides off to the right, the waiting one glides
    under the camera, another comes in to wait. They end exactly where the loop begins, so it runs on without a cut.
    The sheets on the tablet's screen move with the ones on the desk, half as far. */
export function scanLoop() {
  const tl = createTimeline({ id: 'Scan and mark', loop: true, autoplay: false });
  tl.add('.tp-guides', { id: 'Outline opens onto the paper', opacity: { from: 0, to: 1 }, scale: { from: .62, to: 1 }, duration: 460, ease: 'out(4)' }, 240);
  tl.add('.tp-h1', { id: 'Hint point out', opacity: { from: 1, to: 0 }, duration: 140 }, 400);
  tl.add('.tp-h2', { id: 'Hint hold', opacity: [0, 1, 1, 0], duration: 620 }, 450);
  tl.add('.tp-flash', { id: 'Picture flash', opacity: [0, .7, 0], duration: 320, ease: 'out(2)' }, 1050);
  tl.set('.tp-shot', { id: 'Picture taken', opacity: 1 }, 1090);
  tl.add('.tp-dim', { id: 'Camera dims', opacity: { from: 0, to: .5 }, duration: 320, ease: 'out(2)' }, 1050);
  tl.add('.tp-guides', { id: 'Guides go', opacity: { to: 0 }, duration: 200 }, 1110);
  tl.add('.tp-h3', { id: 'Hint reading', opacity: [0, 1, 1, 0], duration: 1500, ease: 'linear' }, 1050);
  tl.add('.tp-shot .sc-ring[data-ok]', { id: 'Right answers ringed', scale: { from: 0, to: 1 }, opacity: { from: 0, to: 1 }, duration: 320, ease: 'outBack(1.8)', delay: stagger(55) }, 1230);
  tl.add('.tp-shot .sc-ring[data-bad]', { id: 'Wrong answers ringed', scale: { from: 0, to: 1 }, opacity: { from: 0, to: 1 }, duration: 340, ease: 'outBack(1.8)', delay: stagger(90) }, 1850);
  tl.add('.tp-shot', { id: 'Picture flies to island', y: { from: '0em', to: '-12.2em' }, scale: { from: 1, to: .08 }, duration: 600, ease: 'inOut(2.6)' }, 2370);
  tl.add('.tp-shot', { id: 'Picture lands', opacity: { to: 0 }, duration: 130 }, 2850);
  tl.add('.tp-dim', { id: 'Camera back', opacity: { to: 0 }, duration: 420, ease: 'inOut(2)' }, 2810);
  tl.add('.tp-wave', { id: 'Wave', opacity: [0, 1, 0], scale: { from: .12, to: 1.25 }, duration: 900, ease: 'out(2)' }, 2890);
  tl.add('.tp-isl', { id: 'Island opens', width: { from: '13em', to: '23em' }, height: { from: '2.9em', to: '3.8em' }, duration: 520, ease: 'outBack(1.5)' }, 2890);
  tl.add('.tp-got', { id: 'Score in', opacity: { from: 0, to: 1 }, duration: 260, ease: 'out(2)' }, 3030);
  tl.add('.tp-ring', { id: 'Score ring', '--p': { from: 0, to: 80 }, duration: 620, ease: 'out(3)' }, 3050);
  tl.add('.tp-next', { id: 'Next pressed', scale: [1, .9, 1], duration: 280, ease: 'inOut(2)' }, 4700);
  tl.add('.tp-got', { id: 'Score out', opacity: { to: 0 }, duration: 140 }, 4930);
  tl.add('.tp-isl', { id: 'Island closes', width: { to: '13em' }, height: { to: '2.9em' }, duration: 380, ease: 'inOut(3)' }, 4970);
  tl.add('.tp-h1', { id: 'Hint point back', opacity: { to: 1 }, duration: 200 }, 5210);
  tl.add('.tp-d1', { id: 'Scanned sheet leaves', x: { from: '0em', to: '60em' }, y: { from: '0em', to: '-6em' }, rotate: { from: 0, to: 7 }, duration: 1700, ease: 'inOut(2)' }, 4900);
  tl.add('.tp-s1', { id: 'Scanned sheet leaves on screen', x: { from: '0em', to: '30em' }, y: { from: '0em', to: '-3em' }, rotate: { from: 0, to: 7 }, duration: 1700, ease: 'inOut(2)' }, 4900);
  tl.add('.tp-d2', { id: 'Waiting sheet moves up', x: { from: '-24em', to: '0em' }, y: { from: '9em', to: '0em' }, rotate: { from: -9, to: 0 }, duration: 1500, ease: 'inOut(2)' }, 5160);
  tl.add('.tp-s2', { id: 'Waiting sheet moves up on screen', x: { from: '-12em', to: '0em' }, y: { from: '4.5em', to: '0em' }, rotate: { from: -9, to: 0 }, duration: 1500, ease: 'inOut(2)' }, 5160);
  tl.add('.tp-d3', { id: 'Next sheet comes in', x: { from: '-60em', to: '-24em' }, y: { from: '15em', to: '9em' }, rotate: { from: -15, to: -9 }, duration: 1500, ease: 'inOut(2)' }, 5340);
  tl.add('.tp-s3', { id: 'Next sheet comes in on screen', x: { from: '-30em', to: '-12em' }, y: { from: '7.5em', to: '4.5em' }, rotate: { from: -15, to: -9 }, duration: 1500, ease: 'inOut(2)' }, 5340);
  tl.set('.tp-shot', { id: 'Picture back', y: '0em', scale: 1 }, 6700);
  tl.set('.tp-shot .sc-ring', { id: 'Rings reset', opacity: 0, scale: 0 }, 6700);
  tl.set('.tp-ring', { id: 'Ring empty', '--p': 0 }, 6700);
  tl.init();
  return [tl];
}

/* Section reveals. Each plays once, as its section comes up the screen: the heading rises word by word, the copy
   follows, and the hand-drawn lines draw themselves in. page.tsx builds each one only when its section is close, and
   not at all when the section is already in view (a jump from a link) or the visitor asks for less motion. */

/** How it works: the heading and the loop under "scan it". */
export function howReveal() {
  const h = splitText('#how-h', { words: { wrap: 'clip' }, chars: false });
  const tl = createTimeline({ id: 'How reveal', autoplay: onScroll({ id: 'How reveal observer', target: '#how', enter: '85% start', leave: 'start end', sync: 'play none', repeat: false }) });
  tl.add(h.words, { id: 'How words', y: { from: '135%', to: '0%' }, duration: 800, ease: cubicBezier(.3, 0, .3, 1), delay: stagger(50) }, 0);
  tl.add('.how-in p', { id: 'How copy', opacity: { from: 0, to: 1 }, y: { from: 12, to: 0 }, duration: 600, ease: 'out(3)' }, 350);
  tl.add(svg.createDrawable('.wl-svg path'), { id: 'Scan it circled', draw: ['0 0', '0 1'], duration: 700, ease: 'inOut(2)' }, 650);
  tl.init();
  return () => h.revert();
}

/** Each step card: its outline is drawn round it, its number circled, as the card slides up. */
export function cardsReveal() {
  const t1 = createTimeline({ id: 'Card 1 reveal', autoplay: onScroll({ id: 'Card 1 reveal observer', target: '.st-card[data-i="0"]', enter: '90% start', leave: 'start end', sync: 'play none', repeat: false }) });
  t1.add(svg.createDrawable('.st-card[data-i="0"] > .sk path'), { id: 'Card 1 outline', draw: ['0 0', '0 1'], duration: 1100, ease: 'inOut(2)' }, 0);
  t1.add(svg.createDrawable('.st-card[data-i="0"] .nm path'), { id: 'Card 1 number', draw: ['0 0', '0 1'], duration: 650, ease: 'inOut(2)' }, 300);
  t1.init();
  const t2 = createTimeline({ id: 'Card 2 reveal', autoplay: onScroll({ id: 'Card 2 reveal observer', target: '.st-card[data-i="1"]', enter: '90% start', leave: 'start end', sync: 'play none', repeat: false }) });
  t2.add(svg.createDrawable('.st-card[data-i="1"] > .sk path'), { id: 'Card 2 outline', draw: ['0 0', '0 1'], duration: 1100, ease: 'inOut(2)' }, 0);
  t2.add(svg.createDrawable('.st-card[data-i="1"] .nm path'), { id: 'Card 2 number', draw: ['0 0', '0 1'], duration: 650, ease: 'inOut(2)' }, 300);
  t2.init();
  const t3 = createTimeline({ id: 'Card 3 reveal', autoplay: onScroll({ id: 'Card 3 reveal observer', target: '.st-card[data-i="2"]', enter: '90% start', leave: 'start end', sync: 'play none', repeat: false }) });
  t3.add(svg.createDrawable('.st-card[data-i="2"] > .sk path'), { id: 'Card 3 outline', draw: ['0 0', '0 1'], duration: 1100, ease: 'inOut(2)' }, 0);
  t3.add(svg.createDrawable('.st-card[data-i="2"] .nm path'), { id: 'Card 3 number', draw: ['0 0', '0 1'], duration: 650, ease: 'inOut(2)' }, 300);
  t3.init();
}

/** The Pricing page, once, on load: the heading, then the three plans pop up one by one; the popular one is outlined by hand, flagged, and
    its rule drawn. */
export function priceIntro() {
  const h = splitText('#price-h', { words: { wrap: 'clip' }, chars: false });
  const tl = createTimeline({ id: 'Price reveal' });
  tl.add(h.words, { id: 'Price words', y: { from: '135%', to: '0%' }, duration: 800, ease: cubicBezier(.3, 0, .3, 1), delay: stagger(45) }, 0);
  tl.add('.pr-head p', { id: 'Price copy', opacity: { from: 0, to: 1 }, y: { from: 12, to: 0 }, duration: 600, ease: 'out(3)' }, 300);
  tl.add('.pc', { id: 'Plans pop', opacity: { from: 0, to: 1 }, y: { from: 28, to: 0 }, scale: { from: .96, to: 1 }, duration: 700, ease: 'outBack(1.4)', delay: stagger(120) }, 450);
  tl.add(svg.createDrawable('.pc.feat > .sk path'), { id: 'Popular outlined', draw: ['0 0', '0 1'], duration: 1000, ease: 'inOut(2)' }, 800);
  tl.add('.pc-flag .hand', { id: 'Popular flag', opacity: { from: 0, to: 1 }, scale: { from: .6, to: 1 }, rotate: { from: -8, to: 0 }, duration: 500, ease: 'outBack(1.8)' }, 1250);
  tl.add(svg.createDrawable('.pc-arr path'), { id: 'Flag arrow', draw: ['0 0', '0 1'], duration: 500, ease: 'inOut(2)' }, 1450);
  tl.add(svg.createDrawable('.pc.feat .pc-rule path'), { id: 'Popular rule', draw: ['0 0', '0 1'], duration: 600, ease: 'inOut(2)' }, 1100);
  tl.init();
  return () => h.revert();
}

/** The Accuracy page, once, on load: the heading, the line under it, then the charts and the band under them, one after another. Each chart draws its own
    lines when it comes on screen (LineChart.tsx). */
export function compareIntro() {
  const h = splitText('#cmp-h', { words: { wrap: 'clip' }, chars: false });
  const tl = createTimeline({ id: 'Benchmark intro' });
  tl.add(h.words, { id: 'Benchmark words', y: { from: '135%', to: '0%' }, duration: 800, ease: cubicBezier(.3, 0, .3, 1), delay: stagger(45) }, 0);
  tl.add('.cmp-head p', { id: 'Benchmark copy', opacity: { from: 0, to: 1 }, y: { from: 12, to: 0 }, duration: 600, ease: 'out(3)' }, 300);
  tl.add('.fig, .did', { id: 'Benchmark parts', opacity: { from: 0, to: 1 }, y: { from: 24, to: 0 }, duration: 700, ease: 'out(3)', delay: stagger(90) }, 400);
  tl.init();
  return () => h.revert();
}

/** The Questions page, once, on load: the heading, then the hand-drawn rules between the questions, top to bottom. */
export function askIntro() {
  const h = splitText('#faq-h', { words: { wrap: 'clip' }, chars: false });
  const tl = createTimeline({ id: 'FAQ reveal' });
  tl.add(h.words, { id: 'FAQ words', y: { from: '135%', to: '0%' }, duration: 800, ease: cubicBezier(.3, 0, .3, 1), delay: stagger(50) }, 0);
  tl.add('.faq-side p', { id: 'FAQ copy', opacity: { from: 0, to: 1 }, y: { from: 12, to: 0 }, duration: 600, ease: 'out(3)' }, 300);
  tl.add(svg.createDrawable('.faq-list .sk-rule path'), { id: 'FAQ rules', draw: ['0 0', '0 1'], duration: 700, ease: 'inOut(2)', delay: stagger(70) }, 250);
  tl.add('.faq-row dt', { id: 'FAQ questions', opacity: { from: 0, to: 1 }, x: { from: -10, to: 0 }, duration: 500, ease: 'out(3)', delay: stagger(70) }, 350);
  tl.init();
  return () => h.revert();
}

/** The Privacy and terms page, once, on load: the heading, then the copy and the contents beside it, then the sections
    on the right, top to bottom. */
export function policyIntro() {
  const h = splitText('#pol-h', { words: { wrap: 'clip' }, chars: false });
  const tl = createTimeline({ id: 'Policy intro' });
  tl.add(h.words, { id: 'Policy words', y: { from: '135%', to: '0%' }, duration: 800, ease: cubicBezier(.3, 0, .3, 1), delay: stagger(50) }, 0);
  tl.add('.pol-side > :not(h1)', { id: 'Policy side', opacity: { from: 0, to: 1 }, y: { from: 12, to: 0 }, duration: 600, ease: 'out(3)', delay: stagger(80) }, 300);
  tl.add('.pol-sec', { id: 'Policy sections', opacity: { from: 0, to: 1 }, y: { from: 16, to: 0 }, duration: 650, ease: 'out(3)', delay: stagger(70) }, 380);
  tl.init();
  return () => h.revert();
}

/** The closing band: the last call rises, the doodles are drawn, the buttons pop. */
export function endReveal() {
  const h = splitText('#end-h', { words: { wrap: 'clip' }, chars: false });
  const tl = createTimeline({ id: 'End reveal', autoplay: onScroll({ id: 'End reveal observer', target: '.end-cta', enter: '90% start', leave: 'start end', sync: 'play none', repeat: false }) });
  tl.add(h.words, { id: 'End words', y: { from: '135%', to: '0%' }, duration: 850, ease: cubicBezier(.3, 0, .3, 1), delay: stagger(60) }, 0);
  tl.add('.end-cta p', { id: 'End copy', opacity: { from: 0, to: 1 }, y: { from: 12, to: 0 }, duration: 600, ease: 'out(3)' }, 350);
  tl.add('.end-btns', { id: 'End buttons', opacity: { from: 0, to: 1 }, y: { from: 14, to: 0 }, scale: { from: .92, to: 1 }, duration: 600, ease: 'outBack(1.6)' }, 500);
  tl.add(svg.createDrawable('.ed path'), { id: 'End doodles', draw: ['0 0', '0 1'], duration: 1100, ease: 'inOut(2)', delay: stagger(150) }, 300);
  tl.init();
  return () => h.revert();
}
