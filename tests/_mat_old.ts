/* temporary: every exam paper against every printed paper, a few still frames each, through the live tracker as the app
   runs it (720 px long side). Prints whether the sheet is taken whole and on what paper. Deleted after use. */
import sharp from 'sharp';
import { PAPERS, sheetLayout, type PaperId, type SheetLayout } from '../lib/omr/sheet';
import { trackSheet } from '../lib/omr/_scan_old';
import { homography, type Gray, type Pt } from '../lib/omr/geom';
import { between, camera, draw, pick, reseed, type Mark, type Row } from './photo';
const W = 1080, H = 1920, SIDE = 720, N = +(process.argv[2] || 65), FR = 3;
const papers = Object.keys(PAPERS) as PaperId[];
const lay = (paper: PaperId, title: string): SheetLayout => sheetLayout({ paper, idDigits: 0, title, subtitle: 'BSMT · Midterm Exam', code: 'EX-DC90', questions: Array.from({ length: N }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'] })) });
async function small(g: Gray): Promise<Gray> {
  const k = SIDE / Math.max(g.w, g.h), w = Math.round(g.w * k), h = Math.round(g.h * k);
  const { data } = await sharp(Buffer.from(g.d), { raw: { width: g.w, height: g.h, channels: 1 } }).resize(w, h, { kernel: 'linear' }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  return { w, h, d: new Uint8Array(data.buffer, data.byteOffset, data.length) };
}
(async () => {
  reseed(11); const shots = new Map<PaperId, Gray[]>();
  for (const P of papers) {
    const L = lay(P, 'X'); const rows = new Map<number, Row>(L.rows.map(r => { const m = new Map<string, Mark>(); m.set(pick(r.bubbles.map(b => b.l)), { kind: 'fill', ink: between(40, 90), rad: between(0.9, 1.02), dx: 0, dy: 0 }); return [r.q, { truth: '', marks: m, kind: 'fill' }]; }));
    const ppm = Math.min(7, 0.84 * W / L.w, 0.84 * H / L.h); const out: Gray[] = [];
    for (let f = 0; f < FR; f++) {
      const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]]; const a = between(-4, 4) * Math.PI / 180, tilt = between(0.02, 0.08), c = Math.cos(a), s = Math.sin(a);
      const dst = corners.map(([x, y]): Pt => { const jx = (x - L.w / 2) * (1 - tilt * (0.5 - y / L.h)), jy = y - L.h / 2; return [W / 2 + (jx * c - jy * s) * ppm, H / 2 + (jx * s + jy * c) * ppm]; });
      out.push(await small(await camera(draw(L, rows, { w: W, h: H, Hm: homography(corners, dst)!, curl: 1.5, cut: null, paper: 225, desk: 175, shadow: { a: 0, dir: [1, 0], at: 0, soft: 40 } }), 0.7, 4, 85)));
    }
    shots.set(P, out);
  }
  console.log(`rows: exam paper; columns: printed paper. Y = taken whole on the paper printed (frame it happened), n = never in ${FR} frames, ? = whole on another paper`);
  console.log('exam\\print'.padEnd(11) + papers.map(p => p.padStart(9)).join(''));
  let worst = 0; const all: number[] = [];
  for (const E of papers) {
    let line = E.padEnd(11);
    for (const P of papers) {
      const LE = lay(E, `${E}>${P}`); let cell = 'n'; let pass = 0;
      for (let f = 0; f < FR; f++) { const t = trackSheet(shots.get(P)![f], LE, pass); worst = Math.max(worst, t.ms); all.push(t.ms); if (!t.quad) pass++; if (t.ok) { cell = t.paper === P ? `Y${f + 1}` : `?${t.paper}`; break; } }
      line += cell.padStart(9);
    }
    console.log(line);
  }
  all.sort((a, b) => a - b); console.log(`looks: ${all.length}, median ${all[all.length >> 1]} ms, 90th ${all[Math.floor(all.length * 0.9)]} ms, slowest ${worst} ms`);
})();
