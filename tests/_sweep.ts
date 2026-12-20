// TEMP (delete after): every paper size, ID length and question count, drawn flat and clean. A column flagged by the
// end probe, an unread row or a wrong answer on any of them is a false alarm of the new check.
import { scanSheet } from '../lib/omr/scan';
import { PAPERS, sheetLayout, type PaperId } from '../lib/omr/sheet';
import { homography, type Pt } from '../lib/omr/geom';
import { between, camera, draw, pick, reseed, type Mark, type Row } from './photo';
(async () => {
  let sheets = 0, bad = 0;
  for (const paper of Object.keys(PAPERS) as PaperId[]) for (const idDigits of [0, 1, 2, 4, 6, 8, 10]) for (const count of [3, 8, 15, 26, 40, 65, 100, 150]) for (const choices of [4, 5]) {
    let L; try { L = sheetLayout({ paper, idDigits, title: 'SWEEP', questions: Array.from({ length: count }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'].slice(0, choices) })) }); } catch { continue; }
    if (L.rows.filter(r => r.q > 0 || r.key?.startsWith('q')).length === 0) continue;
    reseed(9001 + sheets * 31);
    const rows = new Map<number, Row>(L.rows.map(r => { const one = pick(r.bubbles.map(b => b.l)); return [r.q, { truth: one, marks: new Map<string, Mark>([[one, { kind: 'fill', ink: 60, rad: 0.95, dx: 0, dy: 0 }]]), kind: 'fill' }]; }));
    const ppm = 5, m = 40; const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]]; const at = corners.map(([x, y]): Pt => [x * ppm + m, y * ppm + m]);
    const img = await camera(draw(L, rows, { w: Math.ceil(L.w * ppm + 2 * m), h: Math.ceil(L.h * ppm + 2 * m), Hm: homography(corners, at)!, curl: 0, shadow: { a: 0, dir: [0, 1], at: 0, soft: 10 }, paper: 225, desk: 70 }), 0.5, 3, 88);
    const dbg: Record<string, unknown>[] = []; const r = scanSheet(img, L, { debug: dbg }); sheets++;
    const pr = dbg.filter(d => d.key === 'probes') as { probes: number[]; offCols: number[] }[];
    const unread = r.answers.filter(a => a.status === 'unreadable').length, wrong = r.answers.filter(a => a.marked.join('') !== rows.get(a.q)!.truth && a.status === 'ok').length;
    const flagged = pr.some(p => p.offCols.length);
    if (!r.ok || flagged || unread || wrong) { bad++; console.log(`${paper} id ${idDigits} q ${count}×${choices}: ok ${r.ok} ${r.reason ?? ''} offCols ${JSON.stringify(pr.map(p => p.offCols))} probes ${JSON.stringify(pr.map(p => p.probes))} unread ${unread} wrong ${wrong}`); }
  }
  console.log(`${sheets} layouts, ${bad} with a false flag, an unread row or a wrong answer`);
})();
