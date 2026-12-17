/* The landing page's product pictures, drawn as live HTML and SVG so they stay sharp: the app's results page in the
   hero, and one panel for each step of the drawer (the teacher highlighting the key in the exam, a student shading
   the answer sheet, the phone reading it). Every moving part has a class that motion.ts animates; nothing here moves
   by itself. Each panel sits like a sheet laid on a desk: its top-left corner inside the frame, its right and bottom
   edges running off it. Sizes inside a panel are in --u (the panel's own unit) and the pen and pencil stops in
   motion.ts are in the same unit, so they land on the same bubbles and words at every size. */
import type { ReactNode } from 'react';
import { LogoMark } from '@/components/Nav';
import { HIcon, Highlighter, Pencil } from './icons';
import { Arrow, SketchBox } from './sketch-ui';
import { scribble, sketchOval } from './sketch';

// ---- the answer sheet both students and the phone see ----

/** the right answer of each item (0 = A), and what the student shaded: items 2 and 8 are wrong */
const KEY = [1, 2, 0, 3, 1, 0, 3, 2, 1, 0];
const SHADED = [1, 3, 0, 3, 1, 0, 3, 1, 1, 0];
const bx = (q: number, j: number) => (q < 5 ? 50 : 142) + j * 19;
const by = (q: number) => 92 + (q % 5) * 26;
const CORNERS = [[8, 8], [212, 8], [8, 272], [212, 272]];

/** The printed sheet: corner squares the camera finds, the name written in pen, and ten items of four bubbles.
    "shade": items 1 to 5 carry a pencil scribble and fill that motion.ts draws in. "scan": every item is filled,
    with the rings the reader puts round right and wrong answers. */
function AnswerSheet({ mode }: { mode: 'shade' | 'scan' }) {
  return (
    <svg className="as" viewBox="0 0 230 290" aria-hidden focusable="false">
      <rect width="230" height="290" fill="#fff" />
      {CORNERS.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="10" height="10" fill="#1f1e1d" />)}
      <text className="as-t" x="26" y="32">Quiz 3 · Science 7</text>
      <text className="as-l" x="26" y="53">Name</text>
      <path className="as-rule" d="M50 55.5H200" />
      <text className="as-hand" x="56" y="52">codedbymarkk</text>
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
      {mode === 'scan' && SHADED.map((c, q) => <circle key={q} className="sc-fill" cx={bx(q, c)} cy={by(q)} r="5.7" />)}
      {mode === 'scan' && SHADED.map((c, q) => (
        <circle key={q} className="sc-ring" data-ok={c === KEY[q] || undefined} data-bad={c !== KEY[q] || undefined} cx={bx(q, c)} cy={by(q)} r="10" />
      ))}
      <text className="as-l as-f" x="115" y="283">Easecan</text>
    </svg>
  );
}

// ---- hero: the results page of the app ----

const TOPICS = [{ n: 'Cells', p: 48, q: 86 }, { n: 'Plants', p: 52, q: 91 }, { n: 'Heat', p: 41, q: 77 }, { n: 'Planets', p: 36, q: 58 }];
const PAPERS = [{ id: '2298', s: 19 }, { id: '2290', s: 15 }, { id: '2287', s: 12 }, { id: '2281', s: 17 }, { id: '2279', s: 20 }, { id: '2275', s: 16 }];
const OVAL = sketchOval(50, 50, 44, 40, 93, { turns: 1.14, tilt: -0.08 });

function Score({ id, s }: { id: string; s: number }) {
  return (
    <>
      <span className="hl-id">{id}</span>
      <span className="hl-s"><b>{s}</b>/20</span>
      <span className="hl-bar" data-low={s < 14 || undefined}><i style={{ width: `${s * 5}%` }} /></span>
    </>
  );
}

/** The results page: this quiz against the pretest by topic, the weakest topic circled, and the class's scores. */
function ResultsPage() {
  return (
    <div className="aw" data-ui aria-hidden>
      <div className="aw-bar-top">
        <span className="aw-brand"><LogoMark size={20} />Easecan</span>
        <span className="aw-nav">Exams</span>
        <span className="aw-off"><i />Works offline</span>
      </div>
      <div className="aw-head">
        <div className="aw-t"><span>Exams /</span><b>Quiz 3 · Science 7</b></div>
        <div className="aw-tabs"><span>Key</span><span>Sheets</span><span>Scan</span><span data-on>Results</span></div>
      </div>
      <div className="aw-body">
        <div className="hc">
          <div className="hc-h"><b>Right answers by topic</b><span className="hc-lg"><i className="p" />Pretest<i className="q" />Quiz 3</span></div>
          <div className="hc-plot">
            {TOPICS.map((t, i) => (
              <div key={t.n} className="hc-g">
                <div className="hc-bars">
                  <span className="hc-b"><i className="hb hb-p" style={{ height: `${t.p}%` }} /><em className="hv hv-p" style={{ bottom: `${t.p}%` }}>{t.p}%</em></span>
                  <span className="hc-b">
                    <i className="hb hb-q" style={{ height: `${t.q}%` }} /><em className="hv hv-q" style={{ bottom: `${t.q}%` }}>{t.q}%</em>
                    {i === TOPICS.length - 1 && (
                      <>
                        <svg className="hc-oval" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ bottom: `calc(${t.q}% - 1.4em)` }}><path d={OVAL} /></svg>
                        <span className="hc-note" style={{ bottom: `calc(${t.q}% + 4.6em)` }}><span className="hand">review this one</span><i className="hc-cover" /></span>
                        <Arrow className="hc-arr" w={60} h={50} seed={94} pts={[[6, 8], [30, 14], [46, 30], [50, 46]]} />
                      </>
                    )}
                  </span>
                </div>
                <span className="hc-x">{t.n}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="hl">
          <div className="hl-h"><b>Class 7-Rizal</b><span>32 papers</span></div>
          <div className="hl-st"><span><b>16.4</b>average</span><span><b>20</b>highest</span><span><b>2</b>to review</span></div>
          <ul>
            <li className="hl-row hl-new"><Score id="2301" s={18} /></li>
            {PAPERS.map(p => <li key={p.id} className="hl-row"><Score {...p} /></li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Hero picture: the results page laid in the frame, running off its right and bottom edges. */
export function HeroStage({ children }: { children?: ReactNode }) {
  return (
    <div className="hp">
      <div className="hp-in" role="img" aria-label="Easecan's results page: Quiz 3 against the pretest for four topics, with Planets circled to review, beside the class's scores">
        <ResultsPage />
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

// ---- drawer card 3: the sheet goes into the phone, which marks it ----

function Status() {
  return (
    <div className="ph-status">
      <span>9:41</span>
      <i className="ph-island" />
      <span className="ph-sys">
        <svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
        <svg viewBox="0 0 27 12"><rect x=".5" y=".5" width="23" height="11" rx="3.2" fill="none" stroke="currentColor" opacity=".4" /><rect x="2" y="2" width="18" height="8" rx="2" /><rect x="24.6" y="4" width="1.8" height="4" rx=".9" opacity=".4" /></svg>
      </span>
    </div>
  );
}

export function ScanPanel() {
  return (
    <div className="cp cp-scan" data-ui role="img" aria-label="The shaded answer sheet zooms into a phone's camera; the phone reads it, marks the eight right answers, then the two wrong ones, and saves the paper: 8 of 10">
      <div className="sc-res" aria-hidden>
        <div className="sc-rh"><span>Paper 12 · Quiz 3</span><b className="sc-score">8<small>/10</small></b></div>
        <ol className="sc-items">
          {SHADED.map((c, q) => {
            const ok = c === KEY[q];
            return <li key={q} className="sc-it" data-ok={ok || undefined} data-bad={!ok || undefined}><span>{q + 1}</span><HIcon name={ok ? 'check' : 'cross'} /></li>;
          })}
        </ol>
      </div>
      <Arrow className="sc-arr" w={80} h={60} seed={85} pts={[[6, 46], [30, 52], [56, 40], [74, 16]]} />
      <div className="ph" data-dark aria-hidden>
        <div className="ph-screen">
          <Status />
          <div className="ph-app">
            <div className="ps-top"><span className="ps-pill sc-pill"><i /><span className="sc-hold">Hold still…</span><span className="sc-saved">Saved · 8 of 10</span></span></div>
            <div className="ps-view" />
          </div>
        </div>
        <div className="sc-frame"><i /><i /><i /><i /></div>
        <div className="sc-sheet">
          <AnswerSheet mode="scan" />
          <div className="sweep sc-sweep"><i /></div>
        </div>
      </div>
    </div>
  );
}
