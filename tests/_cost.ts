import { PAPERS, sheetLayout, type PaperId } from '../lib/omr/sheet';
const spec = { paper: 'letter' as PaperId, idDigits: 0, title: 'PATHOPHYSIOLOGY', subtitle: 'x', code: 'EX', questions: Array.from({ length: 65 }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'] })) };
for (let r = 0; r < 3; r++) {
  const t0 = performance.now(); let n = 0;
  for (const paper of Object.keys(PAPERS) as PaperId[]) for (const idDigits of [0, 2, 4, 6, 8, 10]) { sheetLayout({ ...spec, paper, idDigits }); n++; }
  console.log(`${n} layouts: ${(performance.now() - t0).toFixed(1)} ms`);
}
