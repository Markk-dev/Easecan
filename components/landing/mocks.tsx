/* The landing page's product pictures, drawn as live HTML and SVG so they stay sharp: the hero's film (film.tsx,
   which plays the app itself), and one panel for each step of the drawer (the teacher highlighting the key in the exam, a student shading
   the answer sheet, a tablet scanning it). Every moving part has a class that motion.ts animates; nothing here moves
   by itself. Each panel sits like a sheet laid on a desk: its top-left corner inside the frame, its right and bottom
   edges running off it. Sizes inside a panel are in --u (the panel's own unit) and the pen and pencil stops in
   motion.ts are in the same unit, so they land on the same bubbles and words at every size. */
import type { ReactNode } from 'react';
import { Highlighter, Pencil } from './icons';
import { SketchBox } from './sketch-ui';
import { HeroFilm } from './film';
import { scribble } from './sketch';

// ---- the answer sheet both students and the phone see ----

/** the right answer of each item (0 = A), and what the student shaded: items 2 and 8 are wrong */
const KEY = [1, 2, 0, 3, 1, 0, 3, 2, 1, 0];
const SHADED = [1, 3, 0, 3, 1, 0, 3, 1, 1, 0];
const bx = (q: number, j: number) => (q < 5 ? 50 : 142) + j * 19;
const by = (q: number) => 92 + (q % 5) * 26;
const CORNERS = [[8, 8], [212, 8], [8, 272], [212, 272]];

/** The printed sheet: corner squares the camera finds, the name written in pen, and ten items of four bubbles.
    "shade": items 1 to 5 carry a pencil scribble and fill that motion.ts draws in. "scan": every item is filled,
    with the rings the reader puts round right and wrong answers; "filled": the same without them. "blank": as printed. */
function AnswerSheet({ mode }: { mode: 'shade' | 'scan' | 'filled' | 'blank' }) {
  return (
    <svg className="as" viewBox="0 0 230 290" aria-hidden focusable="false">
      <rect width="230" height="290" fill="#fff" />
      {CORNERS.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="10" height="10" fill="#1f1e1d" />)}
      <text className="as-t" x="26" y="32">Quiz 3 · Science 7</text>
      <text className="as-l" x="26" y="53">Name</text>
      <path className="as-rule" d="M50 55.5H200" />
      {mode !== 'blank' && <text className="as-hand" x="56" y="52">codedbymarkk</text>}
      <text className="as-l as-s" x="26" y="72">Shade one bubble for each item.</text>
      {KEY.map((_, q) => (
        <g key={q}>
          <text className="as-n" x={q < 5 ? 37 : 130} y={by(q)}>{q + 1}</text>
          {[0, 1, 2, 3].map(j => (
            <g key={j}>
              <circle className="as-b" cx={bx(q, j)} cy={by(q)} r="6.4" />
              <text className="as-bl" x={bx(q, j)} y={by(q)}>{'ABCD'[j]}</text>
            </g>
          ))}
        </g>
      ))}
      {mode === 'shade' && SHADED.slice(0, 5).map((c, q) => (
        <g key={q} className="sh-mk">
          <circle className="sh-fill" data-q={q + 1} cx={bx(q, c)} cy={by(q)} r="5.7" />
          <path className="sh-scrib" data-q={q + 1} d={scribble(bx(q, c), by(q), 5.6, 300 + q)} />
        </g>
      ))}
      {(mode === 'scan' || mode === 'filled') && SHADED.map((c, q) => <circle key={q} className="sc-fill" cx={bx(q, c)} cy={by(q)} r="5.7" />)}
      {mode === 'scan' && SHADED.map((c, q) => (
        <circle key={q} className="sc-ring" data-ok={c === KEY[q] || undefined} data-bad={c !== KEY[q] || undefined} cx={bx(q, c)} cy={by(q)} r="10" />
      ))}
      <text className="as-l as-f" x="115" y="283">Easecan</text>
    </svg>
  );
}

// ---- hero: a film of the app in use, about 30 s ----
// One timeline in motion.ts plays it: an exam is dropped in, its key is read, the sheets are printed, a tablet scans
// one and the laptop shows who passed. A camera layer pans and zooms over the laptop window; the tablet stands in
// front of it, outside the camera. The screens are stacked and switch when the cursor clicks, the way the app does.
// Sizes are in em of the window (--e), so the cursor's stops in motion.ts land on the same buttons at every width; on
// phones the window narrows and the cursor is left out.

/** Hero picture: the film (film.tsx), in a frame drawn by hand. */
export function HeroStage({ children }: { children?: ReactNode }) {
  return (
    <div className="hp">
      <div className="hp-in" role="img" aria-label="A short film of Easecan in use: a Word exam is dropped in and its answer key read, a quarter-page sheet picked and printed, a tablet scans a sheet on the table and the laptop's results update">
        <HeroFilm />
      </div>
      <SketchBox seed={2} r={28} amp={1.6} over={40} />
      {children}
    </div>
  );
}

// ---- drawer card 1: the questionnaire, the key highlighted ----

const KQ = [
  { q: 'Which part of the cell holds the DNA?', c: ['Cell wall', 'Nucleus', 'Ribosome', 'Vacuole'] },
  { q: 'Plants make their own food by…', c: ['Digestion', 'Breathing', 'Photosynthesis', 'Osmosis'] },
  { q: 'At sea level, water boils at…', c: ['100 °C', '90 °C', '80 °C', '120 °C'] },
  { q: 'Which planet is closest to the Sun?', c: ['Venus', 'Earth', 'Mars', 'Mercury'] },
  { q: 'The force that pulls things toward Earth is…', c: ['Friction', 'Gravity', 'Magnetism', 'Tension'] },
];
export function KeyPanel() {
  return (
    <div className="cp cp-key" data-ui role="img" aria-label="The Word exam for Quiz 3 with a name written in pen; a highlighter marks the right choice of each of five questions">
      <div className="kd" aria-hidden>
        <span className="kd-file">Quiz 3.docx</span>
        <b className="kd-t">Quiz 3 · Science 7</b>
        <span className="kd-nl">Name</span>
        <i className="kd-line" />
        <span className="hand kd-name">codedbymarkk</span>
        <i className="kd-cover" />
        <span className="kd-s">Choose the best answer.</span>
        <ol className="kd-list">
          {KQ.map((x, i) => (
            <li key={x.q} className="kd-q">
              <span className="kd-qt">{i + 1}. {x.q}</span>
              <span className="kd-cs">
                {x.c.map((c, j) => <span key={c} className="kd-c">{j === KEY[i] && <i className="k-hl" data-n={i} />}{'abcd'[j]}. {c}</span>)}
              </span>
            </li>
          ))}
        </ol>
        <Highlighter className="k-pen" />
      </div>
    </div>
  );
}

// ---- drawer card 2: the questionnaire behind, the answer sheet in front, the pencil choosing ----

export function ShadePanel() {
  return (
    <div className="cp cp-shade" data-ui role="img" aria-label="A student's answer sheet with the name codedbymarkk, on top of the questionnaire; a pencil hovers over the choices, then shades one bubble for each item">
      <div className="sp-q" aria-hidden>
        <b>Quiz 3 · Science 7</b>
        <ol>{KQ.map(x => <li key={x.q}><span>{x.q}</span><span className="sp-c">{x.c.map((c, j) => `${'abcd'[j]}. ${c}`).join('   ')}</span></li>)}</ol>
      </div>
      <div className="sp-s" aria-hidden>
        <AnswerSheet mode="shade" />
        <Pencil className="sh-pen" />
      </div>
    </div>
  );
}

// ---- drawer card 3: a tablet held over the sheet takes its picture and marks it ----

/** The paper lies on the desk, its top edge showing above the tablet, and again on the tablet's screen, as the camera
    sees it. The scanner's own island (components/grade/Scanner.tsx) takes the picture in and shows the score. */
export function ScanPanel() {
  return (
    <div className="cp cp-scan" data-ui role="img" aria-label="A tablet held over a shaded answer sheet: its camera finds the four corners and takes the picture, the eight right answers are ringed, then the two wrong ones, and the paper is saved as 8 of 10">
      {/* the next sheet, the one waiting beside the tablet, and the one being scanned: each moves up one place */}
      <div className="tp-desk tp-d3" aria-hidden><AnswerSheet mode="filled" /></div>
      <div className="tp-desk tp-d2" aria-hidden><AnswerSheet mode="filled" /></div>
      <div className="tp-desk tp-d1" aria-hidden><AnswerSheet mode="filled" /></div>
      <div className="tp-tab" aria-hidden>
        <div className="tp-screen">
          <div className="tp-seen tp-s3"><AnswerSheet mode="filled" /></div>
          <div className="tp-seen tp-s2"><AnswerSheet mode="filled" /></div>
          <div className="tp-seen tp-s1"><AnswerSheet mode="filled" /></div>
          <i className="tp-dim" />
          <div className="tp-guides"><i /><i /><i /><i /></div>
          <div className="tp-shot"><AnswerSheet mode="scan" /></div>
          <i className="tp-flash" />
          <i className="tp-wave" />
          <div className="tp-isl">
            <div className="tp-hint tp-h1"><i /><span>Point at a sheet</span></div>
            <div className="tp-hint tp-h2"><i /><span>Hold still</span></div>
            <div className="tp-hint tp-h3"><i /><span>Got it</span></div>
            <div className="tp-got">
              <span className="tp-ring"><b>8</b></span>
              <span className="tp-txt"><b>8 of 10</b><span>Sent to laptop</span></span>
              <span className="tp-btn"><b>Add name</b></span>
              <span className="tp-btn go tp-next"><b>Next</b></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
