/* temporary: how the live tracker (trackSheet) does with whole-page sheets, the way the app looks at them: a 1080 x 1920
   portrait camera frame, shrunk to 720 on its long side. Deleted after use. Run: npx tsx tests/_big.ts */
import sharp from 'sharp';
import { sheetLayout, type PaperId, type SheetLayout } from '../lib/omr/sheet';
import { trackSheet } from '../lib/omr/scan';
import { homography, type Gray, type Pt } from '../lib/omr/geom';
import { between, camera, draw, pick, reseed, rnd, type Mark, type Row } from './photo';

const W = 1080, H = 1920, SIDE = 720;
const arg = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const PAPER = arg('--paper', 'letter') as PaperId, EXAM = arg('--exam', PAPER) as PaperId, N = +arg('--n', '65'), SEED = +arg('--seed', '7');

function layout(paper: PaperId, title: string): SheetLayout {
  return sheetLayout({ paper, idDigits: 0, title, subtitle: 'BSMT · Midterm Exam', code: 'EX-DC90', questions: Array.from({ length: N }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'] })) });
}
function rowsOf(L: SheetLayout): Map<number, Row> {
  const fill = (): Mark => ({ kind: 'fill', ink: between(40, 90), rad: between(0.86, 1.05), dx: between(-0.1, 0.1), dy: between(-0.1, 0.1) });
  return new Map(L.rows.map(r => { const m = new Map<string, Mark>(); const one = pick(r.bubbles.map(b => b.l)); m.set(one, fill()); return [r.q, { truth: one, marks: m, kind: 'fill' }]; }));
}
/** the sheet at ppm px/mm, its middle at (cx, cy) in the frame, turned and slanted a little */
async function shot(L: SheetLayout, rows: Map<number, Row>, ppm: number, cx: number, cy: number, turnDeg: number, tilt: number): Promise<Gray> {
  const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]]; const a = turnDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  // tilt: the top edge farther away than the bottom (a phone held over a desk, leaning back)
  const dst = corners.map(([x, y]): Pt => { const jx = (x - L.w / 2) * (1 - tilt * (0.5 - y / L.h)), jy = (y - L.h / 2); return [cx + (jx * c - jy * s) * ppm, cy + (jx * s + jy * c) * ppm]; });
  const g = draw(L, rows, { w: W, h: H, Hm: homography(corners, dst)!, curl: 1.5, cut: null, paper: 225, desk: 175, shadow: { a: 0, dir: [1, 0], at: 0, soft: 40 } });
  return camera(g, 0.7, 4, 85);
}
async function small(g: Gray): Promise<Gray> {
  const k = SIDE / Math.max(g.w, g.h), w = Math.round(g.w * k), h = Math.round(g.h * k);
  const { data } = await sharp(Buffer.from(g.d), { raw: { width: g.w, height: g.h, channels: 1 } }).resize(w, h, { kernel: 'linear' }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  return { w, h, d: new Uint8Array(data.buffer, data.byteOffset, data.length) };
}
const fmt = (t: ReturnType<typeof trackSheet>, k: number) => {
  const q = t.quad; const hgt = q ? Math.round((Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) + Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])) / 2 / k) : 0;
  return `ok=${t.ok ? 'Y' : 'n'} ids=[${t.ids.join('')}] seen=${t.seen} paper=${t.paper} ppm=${(t.pxPerMm / k).toFixed(2)} quadH=${hgt}px`;
};

(async () => {
  reseed(SEED);
  const k = SIDE / H;
  for (const [name, plan] of [
    ['still, whole sheet in view', [{ dy: 0, n: 6 }]],
    ['coming in from below: bottom band out of view first', [{ dy: 700, n: 3 }, { dy: 420, n: 3 }, { dy: 0, n: 6 }]],
    ['coming in from above: top band out of view first', [{ dy: -700, n: 3 }, { dy: -420, n: 3 }, { dy: 0, n: 6 }]],
  ] as const) {
    const L = layout(PAPER, `${name}`); const LE = layout(EXAM, `${name}`); const rows = rowsOf(L);
    const ppm = 4.1, expectH = L.h * ppm; let pass = 0;
    console.log(`\nexam ${EXAM}, printed ${PAPER} ${L.w}x${L.h}mm, ${N} items, markers ${L.markers[0].s.toFixed(1)}mm: ${name} (true outline ${Math.round(expectH)}px)`);
    for (const step of plan) for (let i = 0; i < step.n; i++) {
      const g = await shot(L, rows, ppm * between(0.97, 1.03), W / 2 + between(-20, 20), H / 2 + step.dy + between(-15, 15), between(-4, 4), between(0.02, 0.1));
      const t = trackSheet(await small(g), LE, pass);
      if (!t.quad) pass++;
      console.log(`  dy=${String(step.dy).padStart(4)}  ${fmt(t, k)}`);
    }
  }
})();
