/* How fast the reader is, on the real photos in Sample/, at the sizes the app's camera uses: the sheet is looked for in a
   720 px copy of the preview (trackSheet, about fifteen times a second) and read from the 1920 px frame (scanSheet).
   Run: npx tsx tests/speed.ts. Prints the median of 25 runs of each, per photo. On a phone each takes longer than here. */
import path from 'node:path';
import { scanSheet, trackSheet } from '../lib/omr/scan';
import { sheetLayout } from '../lib/omr/sheet';
import { load, PHOTOS } from './samples';

const four = new Set([48, 62, 65]);
const questions = Array.from({ length: 65 }, (_, i) => ({ n: i + 1, choices: four.has(i + 1) ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'] }));
const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const time = (f: () => unknown, n = 25) => { f(); const t: number[] = []; for (let i = 0; i < n; i++) { const a = performance.now(); f(); t.push(performance.now() - a); } return median(t); };

(async () => {
  const dir = path.join(__dirname, '..', 'Sample'); const all: { find: number; read: number }[] = [];
  for (const p of PHOTOS) {
    const L = sheetLayout({ paper: p.paper, idDigits: p.idDigits, title: 'PATHOPHYSIOLOGY', questions });
    const small = await load(path.join(dir, p.file), { longSide: 720 }), frame = await load(path.join(dir, p.file), { longSide: 1920 });
    const find = time(() => trackSheet(small, L, 0)), read = time(() => scanSheet(frame, L), 15);
    all.push({ find, read }); console.log(`${p.file.padEnd(14)} find ${find.toFixed(1)} ms   read ${read.toFixed(0)} ms`);
  }
  console.log(`median of the four: find ${median(all.map(a => a.find)).toFixed(1)} ms, read ${median(all.map(a => a.read)).toFixed(0)} ms`);
})();
