import type { Metadata } from 'next';
import Link from 'next/link';
import { HIcon } from '@/components/landing/icons';
import { SitePage } from '@/components/landing/Site';
import { Arrow, SketchBox, SketchRule } from '@/components/landing/sketch-ui';

export const metadata: Metadata = { title: 'Pricing', description: 'Easecan plans for one class, a full teaching load or a whole school.' };

/* Tier names and features are a first draft for the owner to settle; prices are not set yet. */
const PLANS = [
  { n: 'Classroom', d: 'For trying Easecan with one class.', f: ['Answer sheets from your Word exam', 'Phone scanning that works offline', 'A score for every paper', 'Export to a spreadsheet'] },
  { n: 'Teacher', d: 'For a full load of classes and sections.', f: ['Everything in Classroom', 'All your classes and sections', 'Results by item and by topic', 'Printable packs of sheets'], pop: true },
  { n: 'School', d: 'For a department that shares its exams.', f: ['Everything in Teacher', 'Shared exams and answer keys', 'Results across sections', 'Help setting it up'] },
];

export default function Pricing() {
  return (
    <SitePage intro="priceIntro">
      <section className="lp-price" aria-labelledby="price-h">
        <div className="wrap">
          <div className="pr-head">
            <h1 id="price-h" className="lp-h2">Plans for one class or a whole school</h1>
            <p>Prices are coming soon. The grader is open to use while we set them.</p>
          </div>
          <div className="pr-grid">
            {PLANS.map(p => (
              <article key={p.n} className={`pc${p.pop ? ' feat' : ''}`}>
                {p.pop && <SketchBox seed={120} r={14} amp={1.2} over={30} />}
                {p.pop && <p className="pc-flag"><span className="hand">Most popular</span><Arrow className="pc-arr" w={70} h={46} seed={122} pts={[[4, 10], [30, 6], [54, 16], [62, 40]]} /></p>}
                <h2>{p.n}</h2>
                <p className="pc-d">{p.d}</p>
                <p className="pc-price">Coming soon</p>
                <Link href="/grade/" className={`lb ${p.pop ? 'clay' : 'paper'}`}>Open the grader</Link>
                {p.pop ? <SketchRule seed={121} className="pc-rule" /> : <hr className="pc-rule" />}
                <ul>{p.f.map(x => <li key={x}><HIcon name="check" size={17} />{x}</li>)}</ul>
              </article>
            ))}
          </div>
        </div>
      </section>
    </SitePage>
  );
}
