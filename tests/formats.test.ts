/* Exam files of every kind the app opens read the same: the files in tests/formats were saved by Word (one exam as
   .docx, .doc, .odt, .rtf; a list-numbered one as .doc, .odt, .dotx, .pdf and plain text) and printed to PDF by Chrome,
   each with its key marked by highlight, bold, underline, colour, an asterisk or an answer list.
   Run: npx tsx tests/formats.test.ts */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { examKindOf, readExamFile } from '../lib/omr/import';

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml') as unknown as Document;
const dir = join(__dirname, 'formats');
const open = (f: string) => { const b = readFileSync(join(dir, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
let fails = 0, passes = 0;
const check = (name: string, ok: boolean, info = '') => { if (ok) passes++; else { fails++; console.log(`✗ ${name} ${info}`); } };

const cases: [string, string][] = [
  ...['keyed.docx', 'keyed.doc', 'keyed.odt', 'keyed.rtf'].map((f): [string, string] => [f, 'B C D A C T F']),
  ...['auto.doc', 'auto.odt', 'auto.pdf', 'auto.dotx'].map((f): [string, string] => [f, 'A B C D']),
  ['auto.txt', '- - - -'], // plain text has no highlight: questions and choices only
  ['web.pdf', 'C B B C C'],
];
(async () => {
  for (const [f, want] of cases) {
    try {
      const ex = await readExamFile(open(f), f, xml);
      const got = ex.questions.filter(q => q.kind !== 'open').map(q => q.key.join('') || '-').join(' ');
      check(`${f} key`, got === want, `got ${got}, want ${want}`);
      check(`${f} choices`, ex.questions.filter(q => q.kind === 'mc').every(q => q.choices.length === 4 && q.choices.every(c => c.text.length > 1)), JSON.stringify(ex.questions.map(q => q.choices.map(c => c.text))));
    } catch (e) { check(f, false, (e as Error).message); }
  }
  // the kind comes from the bytes, not the name
  check('kind: pdf named .docx', examKindOf(new Uint8Array(open('web.pdf')), 'x.docx') === 'pdf');
  check('kind: rtf named .doc', examKindOf(new Uint8Array(open('keyed.rtf')), 'x.doc') === 'rtf');
  // a file that is no document says so
  await readExamFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]).buffer, 'photo.docx', xml)
    .then(() => check('a photo is refused', false), e => check('a photo is refused', /Open a Word/.test((e as Error).message), (e as Error).message));
  console.log(fails ? `${fails} of ${fails + passes} format checks failed` : `✓ ${passes} format checks passed`);
  process.exit(fails ? 1 : 0);
})();
