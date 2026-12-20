'use client';
/* The Questions page's list. One answer is open at a time; the hand-drawn rules sit between the questions. */
import Link from 'next/link';
import { useState } from 'react';
import { SketchRule } from './sketch-ui';

/** a question, its answer and, where the answer is something to do, the steps */
const FAQ: { q: string; a: string; steps?: string[]; end?: string; more?: [string, string] }[] = [
  { q: 'How do I use my phone as a scanner for my laptop?', a: 'Link the two once, and every paper you scan on the phone appears in the laptop’s results with its score.',
    steps: ['On the laptop, open the exam and choose Scan. A QR code and a six-digit code appear.', 'On the phone, scan the QR code. You can also open the Easecan link page and type the six digits.', 'If you typed the code, choose Allow on the laptop.', 'Hold the phone over each paper. The score appears on both screens.'],
    end: 'Both devices need an internet connection while they are linked.' },
  { q: 'How accurate is the scanning?', a: 'We tested Easecan on 300 computer-drawn answer sheets with shadows, blur, light pencil and erasures. It found every sheet and read 98.2% of the 12,588 answers correctly. It flagged about one answer in five for a teacher to check, including every one it could not read.',
    more: ['See how Easecan compares', '/accuracy/'] },
  { q: 'What happens if the connection drops while I am scanning?', a: 'Continue scanning and keep the page open. The phone holds every paper it has read, reconnects by itself and sends the papers that are waiting. Each paper stays in the phone’s list until the laptop confirms that it was received.' },
  { q: 'Is the link between my phone and laptop private?', a: 'Yes. Papers travel directly from one device to the other over an encrypted connection, and no copy is kept on a server. A phone can link only with the code shown on your laptop, and you can disconnect it at any time.' },
  { q: 'Does Easecan work without an internet connection?', a: 'Yes. After you open it once, Easecan stays on your device. You can add exams, print answer sheets, scan and grade with no connection, and you can install it like any other app. Only linking a phone to a laptop requires one.' },
  { q: 'Where are papers and scores stored?', a: 'They are stored in your browser, on your own device. Easecan has no accounts and uploads nothing. From the Records page you can download a backup of every exam, key and paper, and restore it on another device.' },
  { q: 'What equipment do I need?', a: 'You need a printer for the answer sheets and any phone, tablet or laptop with a camera and a current browser. Hold the camera above one sheet at a time, in good light and at any angle.' },
  { q: 'Which exam files can I open?', a: 'Easecan opens Word (.docx and .doc), PDF, OpenDocument (.odt) and Rich Text (.rtf) files with numbered questions and lettered choices. A scanned PDF contains only a picture of the page, so open the original file or set up the exam by hand.' },
  { q: 'Which paper sizes can I print on?', a: 'Long bond and A4 print one, two or four answer sheets to a page. Short bond prints one or two.' },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <dl className="faq-list">
      <div className="faq-top"><SketchRule seed={49} /></div>
      {FAQ.map(({ q, a, steps, end, more }, i) => {
        const on = open === i;
        return (
          <div key={q} className="faq-row" data-on={on || undefined}>
            <dt><button type="button" aria-expanded={on} aria-controls={`faq-${i}`} onClick={() => setOpen(on ? null : i)}>{q}
              <svg className="faq-ico" viewBox="0 0 20 20" aria-hidden><path d="M3.6 10.3c4.3-.5 8.6-.4 12.9 0" /><path className="fi-v" d="M10.2 3.5c-.3 4.4-.2 8.7.1 13" /></svg>
            </button></dt>
            <dd className="faq-a" id={`faq-${i}`} aria-hidden={!on}><div><div className="faq-t"><p>{a}</p>{steps && <ol>{steps.map(s => <li key={s}>{s}</li>)}</ol>}{end && <p>{end}</p>}{more && <p><Link href={more[1]} className="faq-more" tabIndex={on ? undefined : -1}>{more[0]}</Link></p>}</div></div></dd>
            <div className="faq-rule"><SketchRule seed={50 + i} /></div>
          </div>
        );
      })}
    </dl>
  );
}
