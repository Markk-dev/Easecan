/* Scanner benchmark on the real photos in Sample/. Each photo is read at its own size and shrunk to the sizes a phone
   camera gives (1080p video is 1920 px on the long side) and to what a sheet looks like from farther away, and every
   answer is compared with what is really on the paper. Run: npx tsx tests/samples.ts [--strict] [--photo far]

   Marks that are not fills (a cross, a slash, a dot, a line through a circle) have no single right reading: there the
   scanner may say blank or flag the row, but a confident letter is counted as a stray read. */
import path from 'node:path';
import sharp from 'sharp';
import { scanSheet, type Gray, type ScanResult } from '../lib/omr/scan';
import { sheetLayout, type PaperId } from '../lib/omr/sheet';

type Truth = Record<number, string>; // 'A' one answer, 'BE' a double mark, '' blank, '?' a stray mark
const range = (a: number, b: number, v: string, t: Truth) => { for (let q = a; q <= b; q++) t[q] = v; };
const four = new Set([48, 62, 65]); // these items have choices A–D, the rest A–E
const questions = Array.from({ length: 65 }, (_, i) => ({ n: i + 1, choices: four.has(i + 1) ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'] }));

function a4Truth(): Truth {
  const t: Truth = {}; range(1, 65, '', t);
  range(1, 10, 'A', t); range(11, 20, 'B', t); range(21, 30, 'C', t); range(33, 52, 'A', t);
  t[55] = '?'; t[57] = '?'; t[58] = '?'; t[60] = 'BE'; t[65] = 'AC';
  return t;
}
function longTruth(): Truth {
  const t: Truth = {}; range(1, 65, '', t);
  range(1, 20, 'A', t); range(21, 30, 'B', t); range(31, 40, '?', t);
  t[42] = 'AC'; t[43] = 'BD'; t[45] = '?'; t[47] = '?'; t[48] = '?'; t[49] = '?';
  return t;
}
function quarterTruth(): Truth {
  const t: Truth = {}; range(1, 65, '', t);
  range(1, 10, 'A', t); range(11, 15, 'B', t);
  Object.assign(t, { 17: 'BD', 18: 'BD', 19: 'BC', 20: 'CE', 21: 'AB', 22: 'AC', 23: 'AE', 24: 'AD', 25: 'AB' });
  return t;
}
export const PHOTOS: { file: string; paper: PaperId; idDigits: number; truth: Truth }[] = [
  { file: 'closeup.jpg', paper: 'a4', idDigits: 2, truth: a4Truth() },
  { file: 'far.jpg', paper: 'a4', idDigits: 2, truth: a4Truth() },
  { file: '1;2 LONG.jpg', paper: 'h-folio', idDigits: 1, truth: longTruth() },
  { file: '1;4 A4.jpg', paper: 'a6', idDigits: 1, truth: quarterTruth() },
];

/** Load a photo as grey, optionally as a phone camera would give it: shrunk (farther away, or 1080p video), softened,
    noisy, recompressed, turned. */
export interface Look { longSide?: number; blur?: number; jpeg?: number; noise?: number; turn?: number }
export async function load(file: string, look: Look = {}): Promise<Gray> {
  const meta = await sharp(file).rotate().metadata();
  let s = sharp(file).rotate();
  if (look.longSide && Math.max(meta.width!, meta.height!) > look.longSide) s = s.resize(meta.width! >= meta.height! ? { width: look.longSide } : { height: look.longSide });
  if (look.turn) s = sharp(await s.toBuffer()).rotate(look.turn, { background: '#5a4a3a' });
  if (look.blur) s = sharp(await s.toBuffer()).blur(look.blur);
  if (look.jpeg) s = sharp(await s.jpeg({ quality: look.jpeg }).toBuffer());
  const { data, info } = await s.greyscale().raw().toBuffer({ resolveWithObject: true });
  const d = new Uint8Array(data.buffer, data.byteOffset, data.length);
  if (look.noise) { let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, d[i] + (rnd() + rnd() + rnd() - 1.5) * look.noise)); }
  return { w: info.width, h: info.height, d };
}

export interface Score { right: number; flaggedRight: number; wrong: number; unread: number; falseMark: number; missed: number; stray: { blank: number; flagged: number; read: number }; total: number; detail: string[] }
export function score(r: ScanResult, truth: Truth): Score {
  const s: Score = { right: 0, flaggedRight: 0, wrong: 0, unread: 0, falseMark: 0, missed: 0, stray: { blank: 0, flagged: 0, read: 0 }, total: 0, detail: [] };
  for (const a of r.answers) {
    const e = truth[a.q]; if (e === undefined) continue; const got = a.marked.join('');
    const flagged = a.status !== "ok" && a.status !== "blank";
    if (e === '?') { if (a.status === 'blank') s.stray.blank++; else if (flagged) s.stray.flagged++; else { s.stray.read++; s.detail.push(`${a.q}:stray→${got}`); } continue; }
    s.total++;
    if (a.status === 'unreadable') { s.unread++; s.detail.push(`${a.q}:unread`); continue; }
    const want = e.length > 1 ? 'multi' : e ? 'ok' : 'blank';
    if (got === e && (a.status === want || (want === 'ok' && (a.status === 'faint' || a.status === 'erased' || a.status === 'unsure')))) { if (a.status === want) s.right++; else { s.flaggedRight++; s.detail.push(`${a.q}:${a.status}`); } continue; }
    s.wrong++; s.detail.push(`${a.q}:${e || '-'}→${got || '-'}/${a.status}[${a.fills.map(f => f.toFixed(2)).join(' ')}]`);
    if (!e && got) s.falseMark++; if (e && !got) s.missed++;
  }
  return s;
}

const SIZES = [0, 1920, 1440, 1080, 800, 640, 480];
const LOOKS: { name: string; look: Look }[] = [
  { name: 'clean', look: {} },
  { name: 'camera', look: { blur: 0.9, noise: 7, jpeg: 55 } },
  { name: 'tilted', look: { blur: 0.9, noise: 7, jpeg: 55, turn: 12 } },
];
if (process.argv[1] && /samples\.ts$/.test(process.argv[1])) (async () => {
  const arg = (k: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : '');
  const only = arg('--photo'), onlyLook = arg('--look'); const verbose = process.argv.includes('-v');
  const dir = path.join(__dirname, '..', 'Sample');
  let wrongTotal = 0, strayRead = 0; const notes: string[] = [];
  console.log('Each cell: ✓ every answer right · uN N rows not read (flagged) · wN N answers wrong · sN N stray marks read as answers · ✗ sheet not found');
  console.log('photo'.padEnd(14) + 'look'.padEnd(8) + SIZES.map(z => (z ? z + 'px' : 'full').padStart(9)).join(''));
  for (const p of PHOTOS) {
    if (only && !p.file.includes(only)) continue;
    const L = sheetLayout({ paper: p.paper, idDigits: p.idDigits, title: 'PATHOPHYSIOLOGY', questions });
    const native = await sharp(path.join(dir, p.file)).metadata(); const nativeLong = Math.max(native.width!, native.height!);
    for (const { name, look } of LOOKS) {
      if (onlyLook && name !== onlyLook) continue;
      const cells: string[] = [];
      for (const size of SIZES) {
        if (size >= nativeLong) { cells.push('·'); continue; }
        const img = await load(path.join(dir, p.file), { ...look, longSide: size || undefined });
        const r = scanSheet(img, L); const sc = score(r, p.truth);
        let cell = '✓';
        if (!r.ok) cell = '✗';
        else {
          const parts = [sc.unread ? `u${sc.unread}` : '', sc.wrong ? `w${sc.wrong}` : '', sc.stray.read ? `s${sc.stray.read}` : '', r.id && /\?/.test(r.id.value) ? 'id?' : ''].filter(Boolean);
          if (parts.length) cell = parts.join(' ');
        }
        wrongTotal += sc.wrong; strayRead += sc.stray.read;
        cells.push(`${cell} ${r.ok ? r.quality.pxPerMm.toFixed(1) : ''}`.trim());
        if (verbose && (sc.detail.length || !r.ok)) notes.push(`${p.file} ${name} ${size || 'full'}: ${r.ok ? sc.detail.join('  ') : r.reason}`);
      }
      console.log(p.file.padEnd(14) + name.padEnd(8) + cells.map(c => c.padStart(9)).join(''));
    }
  }
  if (notes.length) console.log(notes.join('\n'));
  console.log('(the number after each mark is pixels per millimetre on the paper)');
  if (process.argv.includes('--strict') && (wrongTotal || strayRead)) { console.log(`✗ ${wrongTotal} wrong answers, ${strayRead} stray marks read`); process.exit(1); }
})();
