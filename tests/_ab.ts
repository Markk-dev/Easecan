/* temporary: the tracker's cost in the common case (the exam's own paper, held), before and after, on the same frames */
import sharp from 'sharp';
import { PAPERS, sheetLayout, type PaperId, type SheetLayout } from '../lib/omr/sheet';
import { trackSheet as now } from '../lib/omr/scan';
import { trackSheet as before } from '../lib/omr/_scan_old';
import { homography, type Gray, type Pt } from '../lib/omr/geom';
import { between, camera, draw, pick, reseed, type Mark, type Row } from './photo';
const W = 1080, H = 1920, SIDE = 720;
const lay = (paper: PaperId, title: string): SheetLayout => sheetLayout({ paper, idDigits: 0, title, questions: Array.from({ length: 65 }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'] })) });
async function small(g: Gray): Promise<Gray> {
  const k = SIDE / Math.max(g.w, g.h), w = Math.round(g.w * k), h = Math.round(g.h * k);
  const { data } = await sharp(Buffer.from(g.d), { raw: { width: g.w, height: g.h, channels: 1 } }).resize(w, h, { kernel: 'linear' }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  return { w, h, d: new Uint8Array(data.buffer, data.byteOffset, data.length) };
}
(async () => {
  reseed(5); const frames: { P: PaperId; g: Gray[] }[] = [];
  for (const P of Object.keys(PAPERS) as PaperId[]) {
    const L = lay(P, 'X'); const rows = new Map<number, Row>(L.rows.map(r => { const m = new Map<string, Mark>(); m.set(pick(r.bubbles.map(b => b.l)), { kind: 'fill', ink: between(40, 90), rad: 0.95, dx: 0, dy: 0 }); return [r.q, { truth: '', marks: m, kind: 'fill' }]; }));
    const g: Gray[] = [];
    for (let f = 0; f < 4; f++) {
      const ppm = Math.min(7, 0.84 * W / L.w, 0.84 * H / L.h) * between(0.8, 1); const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]]; const tilt = between(0.02, 0.1);
      const dst = corners.map(([x, y]): Pt => [W / 2 + (x - L.w / 2) * (1 - tilt * (0.5 - y / L.h)) * ppm + between(-3, 3), H / 2 + (y - L.h / 2) * ppm + between(-3, 3)]);
      g.push(await small(await camera(draw(L, rows, { w: W, h: H, Hm: homography(corners, dst)!, curl: between(0, 3), cut: null, paper: between(195, 240), desk: between(60, 175), shadow: { a: f % 2 ? between(0.15, 0.35) : 0, dir: [between(-1, 1), between(-1, 1)], at: between(0, 1500), soft: between(20, 80) } }), between(0.4, 1.1), between(2, 6), 80)));
    }
    frames.push({ P, g });
  }
  for (let round = 0; round < 2; round++) for (const [name, track] of [['before', before], ['now', now]] as const) {
    const ms: number[] = []; let ok = 0, n = 0;
    for (const { P, g } of frames) { const L = lay(P, `${name}-${P}-${round}`); for (let i = 0; i < 40; i++) { const t0 = performance.now(); const t = track(g[i % g.length], L, 0); ms.push(performance.now() - t0); n++; if (t.ok) ok++; } }
    ms.sort((a, b) => a - b); const q = (p: number) => ms[Math.floor(ms.length * p)].toFixed(1);
    if (round) console.log(`${name.padEnd(7)} ${n} looks: median ${q(0.5)} ms, 90th ${q(0.9)} ms, 99th ${q(0.99)} ms; taken whole ${ok}/${n}`);
  }
})();
