/* temporary: every exam paper against every printed paper through the full reader (scanSheet) on a whole 1080 x 1920
   frame: how many of the 65 answers come out right, wrong, or flagged. Deleted after use. */
import { PAPERS, sheetLayout, type PaperId, type SheetLayout } from '../lib/omr/sheet';
import { scanSheet } from '../lib/omr/scan';
import { homography, type Gray, type Pt } from '../lib/omr/geom';
import { between, camera, draw, pick, reseed, type Mark, type Row } from './photo';
const W = 1080, H = 1920, N = 65;
const papers = Object.keys(PAPERS) as PaperId[];
const lay = (paper: PaperId, title: string): SheetLayout => sheetLayout({ paper, idDigits: 0, title, subtitle: 'BSMT · Midterm Exam', code: 'EX-DC90', questions: Array.from({ length: N }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'] })) });
(async () => {
  reseed(23); const shots = new Map<PaperId, { g: Gray; truth: Map<number, string> }>();
  for (const P of papers) {
    const L = lay(P, 'X'); const truth = new Map<number, string>();
    const rows = new Map<number, Row>(L.rows.map(r => { const m = new Map<string, Mark>(); const one = pick(r.bubbles.map(b => b.l)); truth.set(r.q, one); m.set(one, { kind: 'fill', ink: between(40, 100), rad: between(0.88, 1.02), dx: between(-0.08, 0.08), dy: between(-0.08, 0.08) }); return [r.q, { truth: one, marks: m, kind: 'fill' }]; }));
    const ppm = Math.min(7, 0.84 * W / L.w, 0.84 * H / L.h);
    const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]]; const a = between(-4, 4) * Math.PI / 180, tilt = between(0.02, 0.08), c = Math.cos(a), s = Math.sin(a);
    const dst = corners.map(([x, y]): Pt => { const jx = (x - L.w / 2) * (1 - tilt * (0.5 - y / L.h)), jy = y - L.h / 2; return [W / 2 + (jx * c - jy * s) * ppm, H / 2 + (jx * s + jy * c) * ppm]; });
    shots.set(P, { g: await camera(draw(L, rows, { w: W, h: H, Hm: homography(corners, dst)!, curl: 1.5, cut: null, paper: 225, desk: 175, shadow: { a: 0, dir: [1, 0], at: 0, soft: 40 } }), 0.7, 4, 85), truth });
  }
  console.log('cells: right/wrong/flagged of the 65 answers (wrong = read as another answer and not flagged)');
  console.log('exam\\print'.padEnd(11) + papers.map(p => p.padStart(10)).join(''));
  let bad = 0; const ms: number[] = [];
  for (const E of papers) {
    let line = E.padEnd(11);
    for (const P of papers) {
      const { g, truth } = shots.get(P)!; const t0 = performance.now(); const r = scanSheet(g, lay(E, `${E}>${P}`)); ms.push(performance.now() - t0);
      let right = 0, wrong = 0, flag = 0;
      for (const a of r.answers) { const ok = a.status === 'ok' && a.conf >= 0.6; if (!ok) flag++; else if (a.marked.join('') === truth.get(a.q)) right++; else wrong++; }
      if (!r.ok) { line += 'NOT READ'.padStart(10); bad++; continue; }
      if (wrong || right < N - 2) bad++;
      line += `${right}/${wrong}/${flag}`.padStart(10);
    }
    console.log(line);
  }
  ms.sort((a, b) => a - b);
  console.log(`${bad ? `✗ ${bad} cells need a look` : '✓ every pairing read'}; read time median ${Math.round(ms[ms.length >> 1])} ms, slowest ${Math.round(ms[ms.length - 1])} ms`);
})();
