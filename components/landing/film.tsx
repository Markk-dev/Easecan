'use client';
/* The hero film's stage. Everything on its screens is Easecan itself: the app's own nav, exams page, Key, Answer sheet
   and Results sections (the real components, given a sample class), its scanner's layout and its printed answer sheet
   (lib/omr/sheet). The app is laid out at this device's own size, so its media queries pick the same layout the app
   shows here, and then scaled into the film's window; the tablet's screen is laid out the same way. The film is
   played by heroFilm() in motion.ts and is inert: nothing in it can be focused or clicked. */
import type { CSSProperties } from 'react';
import Ico from '@/components/icons';
import { Ink, Logo } from '@/components/Nav';
import KeyTab from '@/components/grade/KeyTab';
import SheetTab from '@/components/grade/SheetTab';
import ResultsTab from '@/components/grade/ResultsTab';
import { ALL, FolderRows, NewFolder } from '@/components/grade/Folders';
import { layoutOf, type Folder, type GradeExam, type Paper } from '@/lib/omr/store';
import { sheetSvg, type PaperId } from '@/lib/omr/sheet';

// ---- the sample class: a ten-item science quiz, thirty-one papers already in and one more to scan ----

const TITLE = 'Quiz 3 · Science 7';
const QS: [string, string[], string][] = [
  ['Which organelle makes food in plant cells?', ['Mitochondrion', 'Chloroplast', 'Nucleus', 'Vacuole'], 'B'],
  ['The basic unit of life is the', ['tissue', 'organ', 'cell', 'organism'], 'C'],
  ['Which part controls the activities of the cell?', ['Nucleus', 'Cell wall', 'Ribosome', 'Cytoplasm'], 'A'],
  ['Which is found only in plant cells?', ['Cell membrane', 'Ribosome', 'Cell wall', 'Mitochondrion'], 'C'],
  ['Organisms that make their own food are', ['consumers', 'producers', 'decomposers', 'predators'], 'B'],
  ['Which instrument magnifies very small objects?', ['Telescope', 'Microscope', 'Periscope', 'Barometer'], 'B'],
  ['A group of similar cells working together forms a', ['tissue', 'system', 'organ', 'population'], 'A'],
  ['Which organelle releases energy from food?', ['Golgi body', 'Vacuole', 'Mitochondrion', 'Chloroplast'], 'C'],
  ['Fungi and bacteria that break down dead matter are', ['producers', 'consumers', 'decomposers', 'herbivores'], 'C'],
  ['The jelly-like substance inside the cell is the', ['nucleus', 'cytoplasm', 'membrane', 'chromosome'], 'B'],
];
const LETTERS = ['A', 'B', 'C', 'D'];
const T0 = Date.UTC(2026, 11, 17, 1);
const FOLDERS: Folder[] = [{ id: 'sci7', name: 'Science 7', created: T0 }, { id: 'sci8', name: 'Science 8', created: T0 }];

function sample(keyed: boolean, paper: PaperId): GradeExam {
  return {
    id: 'film', created: T0, updated: T0, title: TITLE, subtitle: 'Grade 7 · Rizal', fileName: 'Quiz 3 - Science 7.docx',
    exam: {
      title: TITLE, subject: 'Science 7', course: '', term: '', school: '', parts: [{ title: 'Multiple choice', kind: 'mc', note: '' }],
      questions: QS.map(([text, cs, k], i) => ({ n: i + 1, text, kind: 'mc', choices: cs.map((c, j) => ({ l: LETTERS[j], text: c })), key: [k], part: 0 })),
      gradable: QS.length, maxChoices: 4, keyed: QS.length, warnings: [],
    },
    key: keyed ? Object.fromEntries(QS.map(([, , k], i) => [i + 1, [k]])) : {},
    paper, idDigits: 0, code: 'EX-FILM', roster: '', folder: 'sci7', passPct: 75,
  };
}
const BLANK = sample(false, 'folio'), KEYED = sample(true, 'folio'), QUARTER = sample(true, 'q-folio');

/** the paper the tablet scans: items 6 and 9 wrong, 8 of 10 */
const MARKS = ['B', 'C', 'A', 'C', 'B', 'A', 'A', 'C', 'B', 'B'];
const NAMES = ['Abad, Mia', 'Aquino, Paolo', 'Bautista, Carlo', 'Castillo, Ana', 'Cruz, Jose', 'Dela Cruz, Bea', 'Del Rosario, Ken', 'Domingo, Lea',
  'Flores, Marco', 'Garcia, Rina', 'Gomez, Leo', 'Hernandez, Ivy', 'Lopez, Gab', 'Manalo, Trisha', 'Marquez, Jun', 'Mendoza, Kyla', 'Navarro, Enzo',
  'Ocampo, Joy', 'Pascual, Nico', 'Perez, Sam', 'Ramos, Lia', 'Reyes, Miguel', 'Rivera, Dani', 'Santos, Ella', 'Santiago, Kim', 'Soriano, Raf',
  'Tan, Chloe', 'Torres, Ivan', 'Valdez, Faye', 'Villanueva, Jao', 'Yap, Clara', 'Zamora, Luis'];
const SCORES = [8, 10, 9, 8, 9, 8, 10, 7, 8, 9, 8, 6, 9, 8, 10, 8, 9, 8, 7, 8, 9, 6, 8, 10, 9, 8, 8, 9, 7, 8, 9, 8];
const PAPERS: Paper[] = (() => {
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  return NAMES.map((name, i) => {
    const wrong = new Set<number>(); while (wrong.size < 10 - SCORES[i]) wrong.add(Math.floor(rnd() * 10));
    const answers = QS.map(([, , k], q) => {
      const m = i === 0 ? MARKS[q] : wrong.has(q) ? LETTERS.filter(x => x !== k)[Math.floor(rnd() * 3)] : k;
      return { q: q + 1, marked: [m], status: 'ok' as const, fills: LETTERS.map(x => (x === m ? 0.82 : 0.03)), conf: 1 };
    });
    return { id: `p${i}`, at: T0 + i * 60000, studentId: '', name, answers, overrides: {}, score: SCORES[i], total: 10, flags: 0, source: 'camera' as const };
  });
})();
const BEFORE = PAPERS.slice(1);

// ---- the printed sheets: the app's own quarter-page answer sheet, shaded and named in pen ----

const QL = layoutOf(QUARTER);
function pen(svg: string, name: string) {
  const at = QL.texts.find(t => t.t === 'Name');
  if (!at) return svg;
  return svg.replace('</svg>', `<text class="fm-pen" x="${at.x + 15}" y="${at.y - 0.6}" font-size="${(QL.pitch * 1.05).toFixed(2)}">${name}</text></svg>`);
}
const SHEET = pen(sheetSvg(QL, { fills: Object.fromEntries(MARKS.map((m, i) => [i + 1, [m]])) }), 'Mia Abad');
const SHEET_B = pen(sheetSvg(QL, { fills: { 1: ['B'], 2: ['C'], 3: ['A'], 4: ['C'], 5: ['B'], 6: ['B'], 7: ['A'] } }), 'Paolo A.');
const SHEET_BLANK = sheetSvg(QL);

const noop = () => {};
const noset: (f: (e: GradeExam) => GradeExam) => void = noop;

// ---- the laptop: the app's screens ----

const TABS: [string, string, 'key' | 'sheet' | 'scan' | 'chart'][] = [['Answer key', 'Key', 'key'], ['Answer sheet', 'Sheet', 'sheet'], ['Scan', 'Scan', 'scan'], ['Results', 'Results', 'chart']];

/** the app's top bar (components/Nav.tsx), on the exams page or an open exam's section */
function AppNav({ tab }: { tab?: number }) {
  return (
    <>
      <nav className="nav app-nav">
        <div className="nav-in">
          <div className="nav-left">
            <a className="brand"><Logo h={24} /></a>
            <div className="nav-links">
              <a className="nav-link fm-exams" aria-current="page"><span>Exams<Ink i={1} /></span></a>
              <a className="nav-link"><span>Records<Ink i={2} /></span></a>
            </div>
          </div>
          <div className="nav-sections">
            {tab !== undefined && (
              <div className="nav-seg" role="tablist">
                {TABS.map(([l, s], i) => <button key={l} type="button" role="tab" className="nav-seg-btn" aria-selected={i === tab} tabIndex={-1}><span className="l-long">{l}</span><span className="l-short">{s}</span></button>)}
              </div>
            )}
          </div>
        </div>
      </nav>
      {tab === undefined ? (
        <nav className="dock main-dock">
          <a className="dock-link" aria-current="page"><Ico n="exams" s={22} /><span>Exams</span></a>
          <a className="dock-link"><Ico n="records" s={22} /><span>Records</span></a>
        </nav>
      ) : (
        <nav className="dock exam-dock">
          {TABS.map(([l, s, icon], i) => <button key={l} type="button" className="dock-link" aria-selected={i === tab} tabIndex={-1}><Ico n={icon} s={22} /><span>{s}</span></button>)}
        </nav>
      )}
    </>
  );
}

/** an open exam's heading (app/grade/exam/page.tsx) */
function ExamHead({ papers, live }: { papers: number; live?: boolean }) {
  return (
    <header className="g-exam-head">
      <a className="g-back"><Ico n="left" s={18} />Exams</a>
      <textarea className="g-title" rows={1} readOnly tabIndex={-1} value={TITLE} />
      <div className="g-meta">
        <button type="button" className="g-meta-folder" tabIndex={-1}><Ico n="folder" s={17} />Science 7</button>
        <span className="g-meta-facts"><span>10 items</span><span>{papers} paper{papers === 1 ? '' : 's'}</span></span>
        {live && <button type="button" className="g-live" tabIndex={-1}><i aria-hidden />Tablet linked · live</button>}
      </div>
    </header>
  );
}

const CARDS = [
  { t: TITLE, s: 'Grade 7 · Rizal', n: 10, f: 'Science 7', d: 'Dec 17' },
  { t: 'Quiz 2 · Science 7', s: 'Grade 7 · Rizal', n: 15, f: 'Science 7', d: 'Dec 8' },
  { t: 'Pretest · Science 7', s: 'Grade 7 · Rizal', n: 20, f: 'Science 7', d: 'Nov 26' },
  { t: 'Quiz 1 · Science 8', s: 'Grade 8 · Mabini', n: 10, f: 'Science 8', d: 'Dec 5' },
];

/** the exams page (app/grade/page.tsx); a Word file dragged over it shows the app's drop cover */
function LibraryScreen() {
  return (
    <>
      <AppNav />
      <div className="fs-sc"><div className="wrap g-page">
        <header className="g-top">
          <h1>Exams</h1>
          <div className="g-top-acts">
            <button type="button" className="btn ghost" tabIndex={-1}>Blank exam</button>
            <span className="fm-swap">
              <span className="fm-add"><button type="button" className="btn primary" tabIndex={-1}><Ico n="upload" s={18} />Add exam</button></span>
              <span className="fm-busy"><button type="button" className="btn primary" aria-busy disabled>Reading…</button></span>
            </span>
          </div>
        </header>
        <a className="g-linkphone"><Ico n="phone" s={19} /><span><b>Scanning for a laptop?</b> Link this phone with its code</span><Ico n="right" s={17} /></a>
        <div className="g-lib">
          <aside className="g-folders">
            <FolderRows folders={FOLDERS} counts={{ sci7: 3, sci8: 1 }} value={ALL} onPick={noop} all={4} />
            <NewFolder onAdd={noop} />
          </aside>
          <section className="g-lib-main">
            <div className="g-lib-bar">
              <button type="button" className="g-folder-btn" tabIndex={-1}><Ico n="stack" s={18} /><span>All exams</span><Ico n="chevronDown" s={16} /></button>
              <h2 className="g-lib-title">All exams</h2>
              <span className="g-lib-count">4 exams</span>
            </div>
            <div className="g-list">
              {CARDS.map(c => (
                <article key={c.t} className="g-card">
                  <div className="g-card-head">
                    <h3><a>{c.t}</a></h3>
                    <div className="g-card-acts">
                      <button type="button" className="btn ghost icon sm" tabIndex={-1}><Ico n="folder" s={17} /></button>
                      <button type="button" className="btn ghost icon sm" tabIndex={-1}><Ico n="trash" s={17} /></button>
                    </div>
                  </div>
                  <p className="g-card-sub">{c.s}</p>
                  <div className="g-card-foot"><span>{c.n} items</span><span>{c.f} · {c.d}</span></div>
                </article>
              ))}
            </div>
          </section>
        </div>
      </div></div>
      <div className="g-dropping fm-drop"><span><Ico n="doc" s={28} />Drop to add this exam</span></div>
    </>
  );
}

/** the Key section as the file is read: the empty key, and the full one on top of it that the film fills in */
function KeyScreen() {
  return (
    <>
      <AppNav tab={0} />
      <div className="fs-sc"><div className="wrap g-page g-exam">
        <ExamHead papers={0} />
        <div className="g-section fm-stack">
          <div className="fm-k0"><KeyTab e={BLANK} set={noset} /></div>
          <div className="fm-k1"><KeyTab e={KEYED} set={noset} onDone={noop} /></div>
        </div>
      </div></div>
    </>
  );
}

/** the Answer sheet section on a whole long sheet, and on a quarter one */
function SheetScreen() {
  return (
    <>
      <AppNav tab={1} />
      <div className="fs-sc"><div className="wrap g-page g-exam">
        <ExamHead papers={0} />
        <div className="g-section fm-stack">
          <div className="fm-s0"><SheetTab e={KEYED} set={noset} /></div>
          <div className="fm-s1"><SheetTab e={QUARTER} set={noset} /></div>
        </div>
      </div></div>
    </>
  );
}

/** the Results section before and after the scanned paper comes in */
function ResultsScreen() {
  return (
    <>
      <AppNav tab={3} />
      <div className="fs-sc fm-stack">
        <div className="fm-r0"><div className="wrap g-page g-exam"><ExamHead papers={31} live /><div className="g-section"><ResultsTab e={QUARTER} set={noset} papers={BEFORE} open={noop} /></div></div></div>
        <div className="fm-r1"><div className="wrap g-page g-exam"><ExamHead papers={32} live /><div className="g-section"><ResultsTab e={QUARTER} set={noset} papers={PAPERS} open={noop} /></div></div></div>
      </div>
    </>
  );
}

// ---- the table: wood in the sun, the leaves of a plant by the window, the printed sheets, a pencil ----

/** fronds of a palm by the window, as their shadow; drawn once, in a 1000 × 600 box */
const FRONDS = (() => {
  const out: { cx: number; cy: number; rx: number; ry: number; a: number }[] = [];
  const stems: { d: string }[] = [];
  const frond = (x0: number, y0: number, a0: number, len: number, bend: number, n: number) => {
    const pt = (t: number) => { const a = a0 + bend * t; return [x0 + Math.cos(a) * len * t, y0 + Math.sin(a) * len * t, a] as const; };
    const [x1, y1] = pt(0.5), [x2, y2] = pt(1);
    stems.push({ d: `M${x0} ${y0}Q${x1.toFixed(1)} ${y1.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}` });
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1); const [x, y, a] = pt(t); const l = len * (0.17 + 0.16 * Math.sin(Math.PI * t));
      for (const s of [-1, 1]) {
        const la = a + s * (0.95 - 0.35 * t);
        out.push({ cx: x + Math.cos(la) * l * 0.5, cy: y + Math.sin(la) * l * 0.5, rx: l * 0.5, ry: l * 0.085 + 3, a: (la * 180) / Math.PI });
      }
    }
  };
  frond(1060, -40, 2.35, 520, 0.5, 13);
  frond(1040, 120, 2.75, 470, -0.35, 12);
  frond(900, -80, 1.95, 430, 0.6, 11);
  frond(-60, 520, -0.55, 420, -0.3, 11);
  return { out, stems };
})();
function Leaves({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
      {FRONDS.stems.map((s, i) => <path key={i} d={s.d} />)}
      {FRONDS.out.map((l, i) => <ellipse key={i} cx={l.cx.toFixed(1)} cy={l.cy.toFixed(1)} rx={l.rx.toFixed(1)} ry={l.ry.toFixed(1)} transform={`rotate(${l.a.toFixed(1)} ${l.cx.toFixed(1)} ${l.cy.toFixed(1)})`} />)}
    </svg>
  );
}
function PencilArt({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 300 22" aria-hidden focusable="false">
      <path d="M38 2h222v18H38z" fill="#e9b53c" /><path d="M38 2h222v6H38z" fill="#f3c95a" /><path d="M38 14h222v6H38z" fill="#d29a2a" />
      <path d="M260 1.5h18v19h-18z" fill="#b8b1a6" /><path d="M264 1.5h2v19h-2zM270 1.5h2v19h-2z" fill="#8d877d" />
      <path d="M278 1.5h14c4 0 6 4 6 9.5s-2 9.5-6 9.5h-14z" fill="#e7928a" />
      <path d="M38 2 4 11l34 9z" fill="#ecd2a8" /><path d="M14 8.3 4 11l10 2.7z" fill="#2c2a28" />
    </svg>
  );
}
const sheet = (html: string) => ({ __html: html });

/** the table the tablet is held over */
function Table() {
  return (
    <div className="fm-wood tb-scene">
      <div className="tb-p tb-p1" dangerouslySetInnerHTML={sheet(SHEET_BLANK)} />
      <div className="tb-p tb-p2" dangerouslySetInnerHTML={sheet(SHEET_B)} />
      <div className="tb-p tb-main" dangerouslySetInnerHTML={sheet(SHEET)} />
      <PencilArt className="tb-pencil" />
      <i className="tb-sun" />
      <Leaves className="tb-leaves" />
    </div>
  );
}

/** what the tablet's camera sees: the sheet close up on the same table */
function Feed() {
  return (
    <div className="fm-wood fm-feed">
      <div className="tb-p fd-p2" dangerouslySetInnerHTML={sheet(SHEET_B)} />
      <div className="tb-p fm-fsheet" dangerouslySetInnerHTML={sheet(SHEET)} />
      <i className="tb-sun" />
      <Leaves className="fd-leaves" />
    </div>
  );
}

/** the tablet, running the app's scanner (components/grade/Scanner.tsx) on the link page */
function Tablet() {
  return (
    <div className="fm-tab">
      <div className="tb-screen">
        <div className="tb-app">
          <div className="cam fm-camui" data-phase="find">
            <div className="cam-top">
              <button type="button" className="btn ghost icon" aria-pressed="false" tabIndex={-1}><Ico n="bolt" s={20} /></button>
              <button type="button" className="btn ghost icon" tabIndex={-1}><Ico n="x" s={20} /></button>
            </div>
            <div className="isl fm-isl" data-phase="find">
              <div className="isl-pill fm-pill"><i /><span className="fm-hints"><span className="fm-h1">Point at an answer sheet</span><span className="fm-h2">Hold still…</span><span className="fm-h3">Reading…</span><span className="fm-h4">Show the next sheet</span></span></div>
              <div className="isl-got fm-got">
                <div className="isl-row">
                  <div className="score-ring sm fm-ring" data-pass="true" style={{ '--p': 0 } as CSSProperties}>8</div>
                  <div className="isl-txt"><b>8 of 10</b><span>Sending to your laptop</span></div>
                </div>
                <div className="isl-two"><button type="button" className="isl-next fm-next" tabIndex={-1}>Next<Ico n="right" s={18} /><i className="fm-ptap" /></button></div>
              </div>
            </div>
            <div className="cam-stage">
              <Feed />
              <i className="fm-flash" />
              <div className="cam-guides fm-guides" data-found="false"><i /><i /><i /><i /></div>
              <div className="tb-p fm-shot" dangerouslySetInnerHTML={sheet(SHEET)} />
            </div>
            <div className="cam-bot"><span className="cam-count fm-count"><span className="fm-c1">31 sent</span><span className="fm-c2">32 sent</span></span><span /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

const NOTES = ['drop in your Word exam', 'the key is read for you', 'pick a size and print', 'scan with a tablet', 'see who passed'];

/** the film: the laptop's shot, the table's shot beside it (a pan apart), and the notes written over both */
export function HeroFilm() {
  return (
    <div className="fm" aria-hidden inert>
      <svg className="fm-defs" focusable="false"><filter id="fm-pan" x="-15%" y="0%" width="130%" height="100%"><feGaussianBlur stdDeviation="0 0" /></filter></svg>
      <div className="fm-slide">
        <div className="fm-cam">
          <div className="fm-desk">
            <div className="fw">
              <div className="fm-app">
                <div className="fs fs-lib"><LibraryScreen /></div>
                <div className="fs fs-key"><KeyScreen /></div>
                <div className="fs fs-sheet"><SheetScreen /></div>
                <div className="fs fs-res"><ResultsScreen /></div>
              </div>
            </div>
            <div className="fm-app fm-over">
              <span className="fm-file"><Ico n="doc" s={22} />Quiz 3 - Science 7.docx</span>
              <span className="fm-cur"><svg viewBox="-1.5 -1.5 17 23"><path d="M0 0v17.2l4.6-4.3 3 6.8 2.9-1.3-3-6.6h6.1z" /></svg></span>
              <i className="fm-tap" />
            </div>
          </div>
        </div>
      </div>
      <div className="fm-tslide">
        <div className="fm-table"><Table /></div>
        <div className="fm-tlayer"><Tablet /></div>
      </div>
      <div className="fm-notes hand">{NOTES.map((n, i) => <span key={n} className="fm-note" data-n={i + 1}>{n}</span>)}</div>
    </div>
  );
}
