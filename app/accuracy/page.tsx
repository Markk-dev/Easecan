import type { Metadata } from 'next';
import { LineChart } from '@/components/landing/LineChart';
import { SitePage } from '@/components/landing/Site';
import { SketchBox } from '@/components/landing/sketch-ui';
import { DISTANCE, OTHERS, PENCIL, REPEAT, STUDY } from './figures';

export const metadata: Metadata = { title: 'Accuracy', description: 'How accurately Easecan reads answer sheets, next to the published results of ZipGrade, Gradescope and other graders.' };

/* every colour belongs to one app, on every chart (checked for colour blindness against the cards' paper) */
const EASECAN = '#c96442', OTHER = '#2f5f9e', HAND = '#6f8f3a';

export default function Accuracy() {
  return (
    <SitePage intro="compareIntro">
      <div className="cmp wrap">
        <header className="cmp-head">
          <h1 id="cmp-h" className="lp-h2">How Easecan compares with other graders</h1>
          <p>Two published studies measured how well ZipGrade and Gradescope read answer sheets. We put Easecan through the same two tests and drew the results side by side.</p>
          <p>One difference matters. The studies used real papers, and Easecan’s papers were drawn by computer, with a pencil, shadows and blur made to look real. Read the gap between the lines as a guide.</p>
        </header>

        <div className="cmp-figs">
          <section className="fig" aria-labelledby="f1">
            <SketchBox seed={210} r={18} amp={1.2} over={30} />
            <div className="fig-copy">
              <h2 id="f1">{REPEAT.title}</h2>
              {REPEAT.copy.map(p => <p key={p}>{p}</p>)}
              <p className="fig-how">180 exams of 100 questions, each scanned and marked twice. ZipGrade and marking by hand: <a href={STUDY.zipgrade} target="_blank" rel="noreferrer">2025 study at a medical university</a>, its two sheet designs together.</p>
            </div>
            <LineChart seed={211} label="Papers with every answer right" xs={['First scan', 'Second scan']}
              series={[{ name: 'Easecan', color: EASECAN, values: REPEAT.easecan }, { name: 'ZipGrade', color: OTHER, values: [97.2, 95] }, { name: 'By hand', color: HAND, values: [74.4, 87.8] }]} />
          </section>

          <section className="fig" aria-labelledby="f2">
            <SketchBox seed={220} r={18} amp={1.2} over={30} />
            <div className="fig-copy">
              <h2 id="f2">{PENCIL.title}</h2>
              {PENCIL.copy.map(p => <p key={p}>{p}</p>)}
              <p className="fig-how">53 papers of 100 questions, shaded three ways, one to five bubbles per question. Gradescope: <a href={STUDY.gradescope} target="_blank" rel="noreferrer">2026 study at the University of Leeds</a>, the better of its two office scanners. Easecan used a phone camera.</p>
            </div>
            <LineChart seed={221} label="Answers read right without anyone checking" xs={['Pen', 'Dark pencil', 'Light pencil']}
              series={[{ name: 'Easecan', color: EASECAN, values: PENCIL.easecan }, { name: 'Gradescope', color: OTHER, values: [99.2, 93.2, 61.1] }]} />
          </section>

          <section className="fig" aria-labelledby="f3">
            <SketchBox seed={230} r={18} amp={1.2} over={30} />
            <div className="fig-copy">
              <h2 id="f3">{DISTANCE.title}</h2>
              {DISTANCE.copy.map(p => <p key={p}>{p}</p>)}
              <p className="fig-how">60 quarter-page sheets at each distance, seen by a typical phone camera. We found no figure like this published for another app.</p>
            </div>
            <LineChart seed={231} label="Answers Easecan read right" xs={DISTANCE.cm.map(String)} xUnit=" cm" xTitle="Centimetres from the phone to the paper"
              series={[{ name: 'Easecan', color: EASECAN, values: DISTANCE.easecan }]} />
          </section>
        </div>

        <section className="pub" aria-labelledby="pub-h">
          <h2 id="pub-h">What other graders have published</h2>
          <table>
            <thead><tr><th scope="col">Grader</th><th scope="col">How it was tested</th><th scope="col">Result</th></tr></thead>
            <tbody>
              {OTHERS.map(o => (
                <tr key={o.name} className={o.mine ? 'mine' : undefined}>
                  <th scope="row">{o.name}</th><td>{o.test}</td>
                  <td>{o.result}{o.href && <> <a href={o.href} target="_blank" rel="noreferrer">{o.from}</a></>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="cmp-how" aria-labelledby="how-h">
          <h2 id="how-h">How we tested Easecan</h2>
          <div className="how-grid">
            <div><h3>The papers</h3><p>These papers were new to the reader, which we tuned on others. Each is in one student’s hand, light or firm, with streaks between the pencil strokes. A few answers on each exam were erased and changed, left blank or marked twice.</p></div>
            <div><h3>The photos</h3><p>Each photo is tilted and turned a little, and the paper bends. Many have a shadow or a glare, and all have the blur and grain of a phone camera. Easecan used up to three frames for each paper, as it does when you scan.</p></div>
            <div><h3>What counts as right</h3><p>We compared every reading with what was marked on the paper. Nobody corrected anything first. In the app, an uncertain answer is flagged so you can check it against the photo.</p></div>
          </div>
        </section>
      </div>
    </SitePage>
  );
}
