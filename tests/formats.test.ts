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

/** A PDF as some apps save an exam: the letters are Arial's, each placed where a narrower font's would stand (`pitch` of
    its own width), so they overlap; the spaces are not drawn at all, only left as gaps; and the widths of the letters may
    be left out of the file (`stated`), or all be wrong. */
const ARIAL: Record<string, number> = { ' ': 278, '.': 278, ',': 278, ':': 278, '-': 333, '(': 333, ')': 333, '/': 278, i: 222, j: 222, l: 222, f: 278, t: 278, r: 333, c: 500, k: 500, s: 500, v: 500, x: 500, y: 500, z: 500, m: 833, w: 722, I: 278, J: 500, L: 556, F: 611, T: 611, Z: 611, A: 667, B: 667, E: 667, K: 667, P: 667, S: 667, V: 667, X: 667, Y: 667, C: 722, D: 722, H: 722, N: 722, R: 722, U: 722, G: 778, O: 778, Q: 778, M: 833, W: 944 };
const wide = (ch: string) => ARIAL[ch] ?? 556;
function phonePdf(lines: string[], pitch = 0.82, stated: 'right' | 'no' | 'wrong' = 'right'): ArrayBuffer {
  const s = 10.5, esc = (c: string) => (/[()\\]/.test(c) ? '\\' + c : c); let y = 760; const out: string[] = [];
  for (const raw of lines) {
    const lit = raw.startsWith('='); const line = lit ? raw.slice(1) : raw; let x = 50; const at: string[] = [];
    for (const ch of line) { if (ch !== ' ') at.push(`1 0 0 1 ${x.toFixed(2)} ${y} Tm (${esc(ch)}) Tj`); x += pitch * wide(ch) * s / 1000; }
    if (lit) out.push(`1 1 0 rg 50 ${y - 2} ${(x - 50).toFixed(2)} 12 re f 0 g`);
    out.push(`BT /F1 ${s} Tf ${at.join(' ')} ET`); y -= 13;
  }
  const body = out.join('\n'); const W = Array.from({ length: 95 }, (_, i) => (stated === 'wrong' ? 1000 : wide(String.fromCharCode(32 + i)))).join(' ');
  return new Uint8Array(Buffer.from(`%PDF-1.4
1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj
2 0 obj <</Type/Pages/Kids[3 0 R]/Count 1>> endobj
3 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>> endobj
4 0 obj <</Length ${body.length}>> stream
${body}
endstream endobj
5 0 obj <</Type/Font/Subtype/TrueType/BaseFont/ArialMT${stated === 'no' ? '' : `/FirstChar 32/LastChar 126/Widths[${W}]`}/Encoding/WinAnsiEncoding>> endobj
trailer <</Root 1 0 R>>
`, 'latin1')).buffer;
}
const textFile = (s: string) => new Uint8Array(Buffer.from(s, 'utf8')).buffer;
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
  // a phone's PDF, its letters wider than the places they stand in: the spaces come back, and with them the choices
  const stems = ['Warm hemagglutination was seen with which immunoglobulin', 'Which organism commonly makes a swarming film', 'The mean corpuscular volume of a woman is low in'];
  const opts = [['Immunoglobulin M', 'Immunoglobulin G', 'Warm autoimmune anemia', 'None of them'], ['E. coli', 'Proteus mirabilis', 'H. pylori', 'A and B'], ['Iron deficiency', 'Thalassemia minor', 'Megaloblastic anemia', '13-16 g/dL']];
  const page = ['PART I - MULTIPLE CHOICE', ...stems.flatMap((t, i) => [`${i + 1}. ${t}:`, ...opts[i].map((o, k) => `${k === i ? '=' : ''}${'ABCD'[k]}. ${o}`)])];
  for (const [pitch, stated] of [[1, 'right'], [0.82, 'right'], [0.75, 'right'], [0.65, 'right'], [1, 'no'], [0.82, 'no'], [1, 'wrong'], [0.82, 'wrong']] as [number, 'right' | 'no' | 'wrong'][]) {
    const n = `phone pdf (letters at ${pitch}, widths ${stated})`; const phone = await readExamFile(phonePdf(page, pitch, stated), 'phone.pdf', xml);
    check(`${n} questions`, phone.questions.map(q => q.text).join('|') === stems.map(t => t + ':').join('|'), JSON.stringify(phone.questions.map(q => q.text)));
    check(`${n} choices`, JSON.stringify(phone.questions.map(q => q.choices.map(c => c.text))) === JSON.stringify(opts), JSON.stringify(phone.questions.map(q => q.choices.map(c => c.text))));
    check(`${n} key`, phone.questions.map(q => q.key.join('')).join(' ') === 'A B C', phone.questions.map(q => q.key.join('') || '-').join(' '));
  }
  // choice letters typed (or read) without a space, with one before the dot, or in full-width letters
  const typed: [string, (l: string, t: string) => string][] = [['A.x', (l, t) => `${l}.${t}`], ['A)x', (l, t) => `${l})${t}`], ['(a)x', (l, t) => `(${l.toLowerCase()})${t}`], ['A . x', (l, t) => `${l} . ${t}`],
    ['Ａ．x', (l, t) => `${String.fromCharCode(l.charCodeAt(0) + 0xfee0)}．${t}`], ['A.​x', (l, t) => `${l}.\u200b${t}`], ['only C tight', (l, t) => (l === 'C' ? `${l}.${t}` : `${l}. ${t}`)]];
  for (const [n, f] of typed) {
    const ex = await readExamFile(textFile(stems.flatMap((t, i) => [`${i + 1}.${t}:`, ...opts[i].map((o, k) => f('ABCD'[k], o))]).join('\n')), 'typed.txt', xml);
    check(`choices typed ${n}`, JSON.stringify(ex.questions.map(q => q.choices.map(c => c.text))) === JSON.stringify(opts), JSON.stringify(ex.questions.map(q => q.choices.map(c => c.l + ':' + c.text))));
  }
  // a line that only looks like a choice is not one
  const looks = await readExamFile(textFile('1. A stool culture grew\nE.coli and nothing else. The patient has\nA. Gastroenteritis\nB. An infection caused by\nC.difficile toxin\nC. Cholera\nD. Food poisoning from\nE.coli in meat\n2. Identify the organism, e.g.\na.k.a. the pinworm:'), 'looks.txt', xml);
  check('look-alikes', looks.questions.length === 2 && looks.questions[0].choices.map(c => c.l + c.text[0]).join() === 'AG,BA,CC,DF' && looks.questions[1].choices.length === 0, JSON.stringify(looks.questions));
  // the kind comes from the bytes, not the name
  check('kind: pdf named .docx', examKindOf(new Uint8Array(open('web.pdf')), 'x.docx') === 'pdf');
  check('kind: rtf named .doc', examKindOf(new Uint8Array(open('keyed.rtf')), 'x.doc') === 'rtf');
  // a file that is no document says so
  await readExamFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]).buffer, 'photo.docx', xml)
    .then(() => check('a photo is refused', false), e => check('a photo is refused', /Open a Word/.test((e as Error).message), (e as Error).message));
  console.log(fails ? `${fails} of ${fails + passes} format checks failed` : `✓ ${passes} format checks passed`);
  process.exit(fails ? 1 : 0);
})();
