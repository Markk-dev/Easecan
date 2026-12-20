import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SitePage } from '@/components/landing/Site';
import { SketchRule } from '@/components/landing/sketch-ui';

export const metadata: Metadata = { title: 'Privacy and terms', description: 'What Easecan keeps on your device, the little that leaves it when you link a phone, and the terms of using it.' };

/** the day this page last changed: change it with the page */
const UPDATED = '20 December 2026';

/* Every statement here has to stay true of the code: storage is IndexedDB and localStorage only (lib/store.ts,
   lib/omr/store.ts), pictures are read and dropped (components/grade/Scanner.tsx), the phone link is PeerJS's public
   server with Google and Twilio STUN (lib/omr/sync.ts), and the site loads nothing from elsewhere (fonts in public/). */
const PARTS: { id: string; h: string; body: ReactNode }[] = [
  { id: 'device', h: 'What stays on your device', body: <>
    <p>Everything you add to Easecan is kept in this browser’s storage, on the device you use it on. That includes your exams and answer keys, the papers you scan with their answers and scores, the names you type and your class lists. A few settings are kept there too, such as whether the sound is on and which camera worked last.</p>
    <p>Easecan has no accounts and no server that holds your data. We cannot see what you add, and we cannot recover it for you.</p>
  </> },
  { id: 'camera', h: 'The camera', body: <>
    <p>The camera is on only while you scan. Each picture is read on your device, and only what was read is kept: the answers and the score. Pictures are never saved or sent anywhere, and neither are photos you add instead.</p>
  </> },
  { id: 'phone', h: 'Linking a phone', body: <>
    <p>When you link a phone to a laptop, the two find each other through PeerJS, a public connection service, with help from address services run by Google and Twilio. These services see your devices’ internet addresses and a random connection code. They do not see your exams or papers.</p>
    <p>The exam and the papers then travel directly between your two devices over an encrypted connection, and no copy is kept on a server. Disconnecting ends the link.</p>
  </> },
  { id: 'files', h: 'Backups and spreadsheets', body: <>
    <p>A backup, or a spreadsheet of results, that you download is an ordinary file on your device. Who sees it after that is up to you.</p>
  </> },
  { id: 'site', h: 'This website', body: <>
    <p>Easecan’s pages are delivered by Vercel, our web host. Like every web host, it handles your internet address and basic details of your browser to deliver the pages and keep the site secure.</p>
    <p>Easecan adds no analytics, no advertising and no tracking cookies, and it loads nothing from other sites.</p>
  </> },
  { id: 'students', h: 'Students’ information', body: <>
    <p>The names and scores you record are your school’s records about your students. Because they stay on your device, keep the device locked, and follow your school’s rules for student records, including when you share a backup or a spreadsheet.</p>
  </> },
  { id: 'delete', h: 'Deleting your data', body: <>
    <p>Removing an exam takes it off your list. Its scanned papers stay in the browser’s storage until you clear this site’s data in your browser’s settings, which deletes everything Easecan keeps on that device.</p>
    <p>What you delete is gone for good, unless you kept a backup.</p>
  </> },
  { id: 'terms', h: 'Using Easecan', body: <>
    <p>Easecan reads most marks on its own and flags the ones it cannot read with certainty. No reader is perfect, so check the flagged marks, and look over a paper yourself before its score decides a grade.</p>
    <p>You are responsible for the exams you make and the information you enter. Easecan is offered as it is, and we may change it and this page. The date beside the heading shows when this page last changed.</p>
  </> },
];

/* The Questions page's frame: the heading, a line about the page and its contents stay beside the sections as they
   scroll by; on a phone they come first, above them. */
export default function Policy() {
  return (
    <SitePage intro="policyIntro">
      <section className="wrap lp-faq" aria-labelledby="pol-h">
        <div className="faq-side pol-side">
          <h1 id="pol-h" className="lp-h2">Privacy and terms</h1>
          <p>Easecan keeps your exams, papers and scores on your own device. Here is what that means, and the little that leaves it.</p>
          <nav aria-label="On this page"><ol>{PARTS.map(p => <li key={p.id}><a href={`#${p.id}`}>{p.h}</a></li>)}</ol></nav>
          <p className="pol-date">Updated {UPDATED}</p>
        </div>
        <div className="pol-body">
          {PARTS.map((p, i) => (
            <section key={p.id} id={p.id} className="pol-sec" aria-labelledby={`${p.id}-h`}>
              {i > 0 && <div className="pol-rule"><SketchRule seed={300 + i} /></div>}
              <h2 id={`${p.id}-h`}>{p.h}</h2>
              {p.body}
            </section>
          ))}
        </div>
      </section>
    </SitePage>
  );
}
