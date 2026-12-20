import type { Metadata } from 'next';
import { LineChart } from '@/components/landing/LineChart';
import { SitePage } from '@/components/landing/Site';
import { SketchBox } from '@/components/landing/sketch-ui';
import { APPS, GRADESCOPE as G, PHOTOS, STUDY, ZIPGRADE as Z } from './figures';

export const metadata: Metadata = { title: 'Accuracy', description: 'Easecan run through the same tests as published studies of ZipGrade and Gradescope, with every count side by side.' };

/* Easecan's colour and the other app's, on every chart (checked for colour blindness against the cards' paper) */
const EASECAN = '#c96442', OTHER = '#2f5f9e';
const n = (v: number) => v.toLocaleString('en-US');
const pc = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`;
const per100 = (a: number, b: number) => +((100 * a) / b).toFixed(1);

/* Each study gets one block: what was tested, then the chart (how far apart the two are) beside the table (the exact counts).
   Nothing is folded away: what a reader needs to trust the numbers sits under them, a line each. */
export default function Accuracy() {
  const zMiss = (k: 'zipgrade' | 'easecan') => Z[k].right.map(r => Z.papers - r);
  const gMiss = (k: 'gradescope' | 'easecan') => G[k].right.map(r => per100(G.answers - r, G.answers));
  const photoAnswers = PHOTOS.reduce((a, p) => a + p.answers * p.reads, 0), photoWrong = PHOTOS.reduce((a, p) => a + p.wrong, 0);
  return (
    <SitePage intro="compareIntro">
      <div className="cmp wrap">
        <header className="cmp-head">
          <h1 id="cmp-h" className="lp-h2">Same test, side by side</h1>
          <p>We ran Easecan through the tests that published studies ran on other graders, and set the counts next to theirs.</p>
        </header>

        <div className="cmp-flex">
          <section className="fig wide" aria-labelledby="f1">
            <SketchBox seed={210} r={18} amp={1.2} over={30} />
            <div className="fig-top">
              <h2 id="f1">vs ZipGrade</h2>
              <p className="fig-what">{Z.papers} exams of {Z.questions} questions, each scanned twice. A paper counts only if every answer was read right.</p>
            </div>
            <div className="fig-body">
              <LineChart seed={211} label={`Papers with a mistake, out of ${Z.papers} (lower is better)`} xs={['First scan', 'Second scan']} max={10} step={5}
                series={[{ name: 'Easecan', color: EASECAN, values: zMiss('easecan') }, { name: 'ZipGrade', color: OTHER, values: zMiss('zipgrade') }]} />
              <table className="bt">
                <thead><tr><th scope="col">Papers fully right</th><th scope="col">ZipGrade</th><th scope="col" className="bt-me">Easecan</th></tr></thead>
                <tbody>
                  {['First scan', 'Second scan'].map((s, i) => (
                    <tr key={s}><th scope="row">{s}</th>
                      <td><b>{Z.zipgrade.right[i]}</b> / {Z.papers}<small>{pc(Z.zipgrade.right[i], Z.papers)}</small></td>
                      <td className="bt-me"><b>{Z.easecan.right[i]}</b> / {Z.papers}<small>{pc(Z.easecan.right[i], Z.papers)}</small></td></tr>
                  ))}
                  <tr><th scope="row">Wrong with no warning</th><td className="bt-na">not reported</td>
                    <td className="bt-me"><b>{Z.easecan.silent[0] + Z.easecan.silent[1]}</b> of {n(2 * Z.easecan.answers)}<small>answers</small></td></tr>
                </tbody>
              </table>
            </div>
            <p className="fig-src">ZipGrade: <a href={STUDY.zipgrade} target="_blank" rel="noreferrer">Vietnamese medical university study, 2025</a>, Table 1, real exams. Easecan: the same exam on drawn phone photos.</p>
          </section>

          <section className="fig wide" aria-labelledby="f2">
            <SketchBox seed={220} r={18} amp={1.2} over={30} />
            <div className="fig-top">
              <h2 id="f2">vs Gradescope</h2>
              <p className="fig-what">53 sheets of 100 questions in each shade, {n(G.answers)} answers each. One to five bubbles per question.</p>
            </div>
            <div className="fig-body">
              <LineChart seed={221} label="Answers not read by itself, per 100 (lower is better)" xs={G.shades} max={40} step={20}
                series={[{ name: 'Easecan', color: EASECAN, values: gMiss('easecan') }, { name: 'Gradescope', color: OTHER, values: gMiss('gradescope') }]} />
              <table className="bt bt-3">
                <thead>
                  <tr><td /><th scope="colgroup" colSpan={3}>Gradescope</th><th scope="colgroup" colSpan={3} className="bt-me">Easecan</th></tr>
                  <tr><td />{['Right', 'To check', 'Wrong'].map(h => <th key={'g' + h} scope="col">{h}</th>)}{['Right', 'To check', 'Wrong'].map(h => <th key={'e' + h} scope="col" className="bt-me">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {G.shades.map((s, i) => (
                    <tr key={s}><th scope="row">{s}</th>
                      <td><b>{pc(G.gradescope.right[i], G.answers)}</b></td><td>{n(G.gradescope.toCheck[i])}</td><td data-bad={G.gradescope.wrong[i] > 0 || undefined}>{n(G.gradescope.wrong[i])}</td>
                      <td className="bt-me"><b>{pc(G.easecan.right[i], G.answers)}</b></td><td className="bt-me">{n(G.easecan.toCheck[i])}</td><td className="bt-me" data-bad={G.easecan.wrong[i] > 0 || undefined}>{n(G.easecan.wrong[i])}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="fig-src">Gradescope: <a href={STUDY.gradescope} target="_blank" rel="noreferrer">Ruddle and Naqvi, 2026</a>, Table 1, real sheets on an office scanner. Easecan: the same sheets drawn, read through a phone camera.</p>
          </section>

          <section className="fig wide" aria-labelledby="f3">
            <SketchBox seed={230} r={18} amp={1.2} over={30} />
            <div className="fig-top">
              <h2 id="f3">Real photos</h2>
              <p className="fig-what">Four phone photos of real filled-in sheets, each read again shrunk, blurred and turned 12°: {n(photoAnswers)} answers, {photoWrong} wrong.</p>
            </div>
            <table className="bt bt-wide">
              <thead><tr><th scope="col">Photo</th><th scope="col">Sheet</th><th scope="col">Pictures read</th><th scope="col">Answers checked</th><th scope="col" className="bt-me">Wrong</th></tr></thead>
              <tbody>
                {PHOTOS.map(p => (
                  <tr key={p.name}><th scope="row">{p.name}</th><td>{p.paper}</td><td>{p.reads} of {p.tried}</td><td>{n(p.answers * p.reads)}</td><td className="bt-me"><b>{p.wrong}</b></td></tr>
                ))}
              </tbody>
            </table>
            <p className="fig-src">A picture not read was too small to find the sheet (under about 2 px per mm): no score comes out, and the app asks you to come closer.</p>
          </section>
        </div>

        <section className="did" aria-labelledby="did-h">
          <h2 id="did-h">How to read this</h2>
          <ul>
            <li><b>Real vs drawn</b><span>The studies used real paper. Easecan’s side of both is computer-drawn photos with shadows, tilt and blur, so treat the gap as a guide.</span></li>
            <li><b>Wrong vs to check</b><span>“To check” is flagged for you to look at. “Wrong” got through with no warning, the mistake that matters.</span></li>
            <li><b>Other apps</b><span>Four phone apps <a href={STUDY.apps} target="_blank" rel="noreferrer">averaged {APPS.neat}% on neat sheets, {APPS.messy}% on messy ones</a> (2019, no per-app figures). No published test found for EvalBee, GradeCam or Akindi.</span></li>
          </ul>
        </section>
      </div>
    </SitePage>
  );
}
