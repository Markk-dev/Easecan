import type { Metadata } from 'next';
import { BarList, DotList } from '@/components/landing/BarCharts';
import { LineChart } from '@/components/landing/LineChart';
import { SitePage } from '@/components/landing/Site';
import { SketchRule } from '@/components/landing/sketch-ui';
import { DISTANCE, FIND, GRADESCOPE as G, OTHERS, SPEED, STUDY } from './figures';

export const metadata: Metadata = { title: 'Benchmark', description: 'How well Easecan reads pen and pencil, finds the paper, how fast and from how far, counted in tests and set beside other graders’ published studies.' };

/* Easecan's colour and Gradescope's on the line chart (checked for colour blindness against the page's paper with the
   dataviz validator); the grey is for the other bars beside Easecan's, which carry their figures as text */
const EASECAN = '#c96442', OTHER = '#2f5f9e', CONTEXT = '#b9b2a6';
const n = (v: number) => v.toLocaleString('en-US');
const pct = (a: number, b: number) => +((100 * a) / b).toFixed(1);
const secs = (s: number) => (s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
/** the speed chart's scale, in seconds: room for the apps; grading by hand runs off it */
const CAP = 8;

/* One column down the middle: the shading chart and the other graders' studies, then finding the paper, speed and
   distance, each a chart with a line under it saying where its figures come from. A hand-drawn rule between parts;
   nothing folded away. Every figure is in figures.ts with the test or the study that gave it. */
export default function Benchmark() {
  const right = (k: 'gradescope' | 'easecan') => G[k].right.map(r => pct(r, G.answers));
  const [me, gs] = [right('easecan')[2], right('gradescope')[2]];
  const far = DISTANCE.cm.length - 1;
  const wrongNear = DISTANCE.wrong.slice(0, far).reduce((a, b) => a + b, 0), readNear = DISTANCE.answers.slice(0, far).reduce((a, b) => a + b, 0);
  return (
    <SitePage intro="compareIntro">
      <div className="acc wrap">
        <header className="cmp-head acc-head">
          <h1 id="cmp-h" className="lp-h2">Benchmark</h1>
          <p>Every figure is counted in a test, and set beside what other graders’ own studies found.</p>
        </header>

        <section className="fig acc-part" aria-labelledby="a1">
          <h2 id="a1">Light pencil, read right</h2>
          <p className="acc-what">{n(G.answers)} answers in each shade. In light pencil, Gradescope read {Math.round(gs)}% with nothing left to check; Easecan read {Math.round(me)}%.</p>
          <LineChart seed={211} label="Answers read right, with nothing left to check, %" xs={G.shades} max={100} step={25} unit="%"
            series={[{ name: 'Easecan', color: EASECAN, values: right('easecan') }, { name: 'Gradescope', color: OTHER, values: right('gradescope') }]} />
          <p className="acc-src">Gradescope: <a href={STUDY.gradescope} target="_blank" rel="noreferrer">Ruddle and Naqvi, 2026</a>, 53 people’s sheets on an office scanner. Easecan: the same sheets, drawn, through a phone camera. In light pencil Gradescope read {G.gradescope.wrong[2]} answers wrong without a warning, Easecan {G.easecan.wrong[2]}.</p>
        </section>

        <div className="acc-rule"><SketchRule seed={240} /></div>
        <section className="fig acc-part" aria-labelledby="a2">
          <h2 id="a2">Other graders</h2>
          <p className="acc-what">Only Gradescope has been tested shade by shade, so only it is on the chart. Here is what the other graders’ published studies found.</p>
          <table className="acc-others">
            <thead><tr><th scope="col">Grader and study</th><th scope="col">What it found</th></tr></thead>
            <tbody>{OTHERS.map(o => (
              <tr key={o.name}><th scope="row"><b>{o.name}</b>{o.href ? <a href={o.href} target="_blank" rel="noreferrer">{o.test}</a> : o.test}</th><td>{o.found}</td></tr>
            ))}</tbody>
          </table>
        </section>

        <div className="acc-rule"><SketchRule seed={241} /></div>
        <section className="fig acc-part" aria-labelledby="a3">
          <h2 id="a3">Finding the paper</h2>
          <p className="acc-what">{FIND.sheets} half sheets for each condition, on top of the usual slant, shadow and blur. {FIND.rows.every(r => r.found === FIND.sheets) ? 'Every sheet was found in every condition, and ' : ''}{FIND.rows.every(r => !r.wrong) ? 'no answer was read wrong without a flag.' : 'some answers were read wrong without a flag.'}</p>
          <DotList label="Answers read right with nothing to check, %" color={EASECAN} min={99} ticks={[99, 99.5, 100]}
            rows={FIND.rows.map(r => ({ name: r.name, value: r.right, text: `${r.right}%`,
              note: `${r.what} Sheets found: ${r.found} of ${FIND.sheets}. ${r.wrong ? `${n(r.wrong)} answers were read wrong without a flag; the` : 'None were read wrong without a flag; the'} rest were flagged for a look.` }))} />
        </section>

        <div className="acc-rule"><SketchRule seed={242} /></div>
        <section className="fig acc-part" aria-labelledby="a4">
          <h2 id="a4">Seconds a paper, not minutes</h2>
          <p className="acc-what">From the paper in view to its score. Easecan was timed at a phone’s speed; the others are from published studies.</p>
          <BarList label="Time to grade one paper" color={EASECAN} other={CONTEXT} cap={CAP}
            rows={SPEED.map(r => ({ name: r.name, value: r.s, text: secs(r.s), me: r.me,
              note: r.s > CAP ? `${r.note} Drawn to scale, this bar would run ${Math.round(r.s / CAP)} times the chart’s width.` : r.note }))} />
          <p className="acc-src">By hand and office scanner: <a href={STUDY.hand} target="_blank" rel="noreferrer">Ghazy and Ata, 2020</a>. ZipGrade: <a href={STUDY.zipgradeSpeed} target="_blank" rel="noreferrer">Paton, 2018</a>, one teacher’s records.</p>
        </section>

        <div className="acc-rule"><SketchRule seed={243} /></div>
        <section className="fig acc-part" aria-labelledby="a5">
          <h2 id="a5">From {DISTANCE.cm[0]} to {DISTANCE.cm[far - 1]} cm</h2>
          <p className="acc-what">Quarter sheets, {DISTANCE.sheets} at each distance, on a typical phone camera. Farther off, more marks are flagged for a look.</p>
          <LineChart seed={244} label="Answers read right, with nothing left to check, %" xs={DISTANCE.cm.map(c => `${c} cm`)} min={90} max={100} step={5} unit="%" low="Too far"
            series={[{ name: 'Easecan', color: EASECAN, values: DISTANCE.right.map((r, i) => pct(r, DISTANCE.answers[i])) }]}
            notes={DISTANCE.cm.map((_, i) => (i === far ? `Found ${DISTANCE.found[far]} of ${DISTANCE.sheets} sheets` : undefined))} />
          <p className="acc-src">Past {DISTANCE.cm[far - 1]} cm the sheet is too small in the picture to read, so the camera asks you to move closer. {wrongNear ? `${n(wrongNear)} of ${n(readNear)} answers up to ${DISTANCE.cm[far - 1]} cm were read wrong without a flag.` : 'No answer was read wrong without a flag at any distance.'}</p>
        </section>
      </div>
    </SitePage>
  );
}
