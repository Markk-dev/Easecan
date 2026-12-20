import type { Metadata } from 'next';
import { LineChart } from '@/components/landing/LineChart';
import { SitePage } from '@/components/landing/Site';
import { SketchRule } from '@/components/landing/sketch-ui';
import { DISTANCE, FOUND, GRADESCOPE as G, SPEED, STUDY, ZIPGRADE as Z } from './figures';

export const metadata: Metadata = { title: 'Accuracy', description: 'How well Easecan reads pen and pencil, finds the paper, how fast it reads and from how far, with every count from a test.' };

/* Easecan's colour and the other app's, on the chart (checked for colour blindness against the page's paper) */
const EASECAN = '#c96442', OTHER = '#2f5f9e';
const n = (v: number) => v.toLocaleString('en-US');
const pct = (a: number, b: number) => +((100 * a) / b).toFixed(1);

/* One column down the middle: the shading chart, then one short part each for finding the paper, speed, distance and
   scanning twice. A hand-drawn rule between parts; no boxes, nothing folded away. Every figure is in figures.ts with the
   test that gave it. */
export default function Accuracy() {
  const right = (k: 'gradescope' | 'easecan') => G[k].right.map(r => pct(r, G.answers));
  return (
    <SitePage intro="compareIntro">
      <div className="acc wrap">
        <header className="cmp-head acc-head">
          <h1 id="cmp-h" className="lp-h2">How accurate is Easecan?</h1>
          <p>Every figure here is counted from a test, and where a study tested another grader the same way, its count is beside ours.</p>
        </header>

        <section className="fig acc-part" aria-labelledby="a1">
          <h2 id="a1">Pen, pencil or light pencil</h2>
          <p className="acc-what">{n(G.answers)} answers in each, shaded on 53 sheets. Read right with nothing left to check:</p>
          <LineChart seed={211} label="Answers read right, % (higher is better)" xs={G.shades} max={100} step={25}
            series={[{ name: 'Easecan', color: EASECAN, values: right('easecan') }, { name: 'Gradescope', color: OTHER, values: right('gradescope') }]} />
          <p className="acc-src">Gradescope: <a href={STUDY.gradescope} target="_blank" rel="noreferrer">Ruddle and Naqvi, 2026</a>, real sheets on an office scanner. Easecan: the same sheets, drawn, through a phone camera. Neither app marked a pen answer wrong; in light pencil Gradescope got {G.gradescope.wrong[2]} wrong without a warning, Easecan {G.easecan.wrong[2]}.</p>
        </section>

        <div className="acc-rule"><SketchRule seed={240} /></div>
        <section className="fig acc-part acc-stat" aria-labelledby="a2">
          <div><h2 id="a2">Finding the paper</h2><p className="acc-what">Tilted, curled, in shadow, or with a corner out of the shot.</p></div>
          <p className="acc-num"><b>{FOUND.found} of {FOUND.sheets}</b><span>sheets found</span></p>
        </section>

        <div className="acc-rule"><SketchRule seed={241} /></div>
        <section className="fig acc-part acc-stat" aria-labelledby="a3">
          <div><h2 id="a3">Speed</h2><p className="acc-what">It looks for the sheet about {SPEED.looks} times a second and reads it the moment you hold still.</p></div>
          <p className="acc-num"><b>{(SPEED.read / 1000).toFixed(1)} s</b><span>to read a sheet, once held still</span></p>
        </section>

        <div className="acc-rule"><SketchRule seed={242} /></div>
        <section className="fig acc-part" aria-labelledby="a4">
          <div className="acc-stat"><div><h2 id="a4">Distance</h2><p className="acc-what">Quarter sheets, {DISTANCE.sheets} at each distance, on a typical phone camera.</p></div></div>
          <table className="acc-dist">
            <thead><tr><th scope="row">From the paper</th>{DISTANCE.cm.map(c => <th key={c} scope="col">{c} cm</th>)}</tr></thead>
            <tbody><tr><th scope="row">Answers read</th>{DISTANCE.read.map((r, i) => <td key={i} data-low={r < 99 || undefined}>{r}%</td>)}</tr></tbody>
          </table>
          <p className="acc-src">No answer was read wrong at any distance. Past 70 cm the sheet is too small to find, and the camera asks you to come closer.</p>
        </section>

        <div className="acc-rule"><SketchRule seed={243} /></div>
        <section className="fig acc-part" aria-labelledby="a5">
          <div className="acc-stat"><div><h2 id="a5">Scanned twice</h2><p className="acc-what">{Z.papers} exams of {Z.questions} questions. Papers with every answer read right:</p></div></div>
          <table className="acc-two">
            <thead><tr><td /><th scope="col">First scan</th><th scope="col">Second scan</th></tr></thead>
            <tbody>
              <tr className="me"><th scope="row">Easecan</th>{Z.easecan.right.map((r, i) => <td key={i}><b>{r}</b> of {Z.papers}</td>)}</tr>
              <tr><th scope="row">ZipGrade</th>{Z.zipgrade.right.map((r, i) => <td key={i}><b>{r}</b> of {Z.papers}</td>)}</tr>
            </tbody>
          </table>
          <p className="acc-src">ZipGrade: <a href={STUDY.zipgrade} target="_blank" rel="noreferrer">study at a Vietnamese medical university, 2025</a>, real exams. Easecan: the same exam, drawn, through a phone camera.</p>
        </section>
      </div>
    </SitePage>
  );
}
