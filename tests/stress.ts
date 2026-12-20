/* Stress test of the reader on drawn photos. Each sheet is a random paper size, item count and choice count, filled
   the way students fill them (dark or light pencil, a little small or off centre, erased and shaded again, two marks,
   a cross or a line instead of a fill, left blank), then photographed the way a phone does (tilted and turned, near
   or far, the paper curled, a shadow across it, soft focus, noise, JPEG, now and then a corner cut off). Every row's
   reading is compared with what is on the paper. Seeded, so every run draws the same sheets.
   With --frames 4 every sheet is seen the way the live camera sees it: frames with the hand moved a little and a glint
   of light sliding over the pencil, read one by one and judged together until settle (lib/omr/scan.ts) is done, at
   most --frames, next to what the first frame alone would have said.
   Run: npx tsx tests/stress.ts [--n 300] [--ppm 3.4,6.5] [--frames 3] [-v]. The figures in the landing page's FAQ come from this run. */
import sharp from 'sharp';
import { scanSheet, settle, type ScanResult } from '../lib/omr/scan';
import { sheetLayout, type PaperId, type SheetLayout } from '../lib/omr/sheet';
import { homography, type Pt } from '../lib/omr/geom';
import { between, camera, draw, pick, rnd, type Mark, type Row, type Shot } from './photo';

const arg = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const N = +arg('--n', '300'); const verbose = process.argv.includes('-v');
const FRAMES = +arg('--frames', '1');
const PPM = arg('--ppm', '3.4,6.5').split(',').map(Number); // camera pixels per mm on the paper: --ppm 2.8,3.4 tests the scanner's floor

/** what a student does on one row; truth is 'A', 'AC' (two marks), '' (blank) or '?' (a stray mark, no fill) */
function student(choices: string[]): Row {
  const marks = new Map<string, Mark>(); const r = rnd();
  const fill = (): Mark => {
    const light = rnd() < 0.18;
    return { kind: 'fill', ink: light ? between(105, 150) : between(35, 100), rad: rnd() < 0.15 ? between(0.75, 0.86) : between(0.86, 1.05), dx: between(-0.1, 0.1), dy: between(-0.1, 0.1) }; // one in seven shaded small
  };
  const one = pick(choices); const other = () => pick(choices.filter(c => c !== one));
  if (r < 0.66) { const f = fill(); marks.set(one, f); return { truth: one, marks, kind: f.kind === 'fill' && f.ink > 104 ? 'light fill' : 'fill' }; }
  if (r < 0.74) return { truth: '', marks, kind: 'blank' };
  if (r < 0.80) { const b = other(); marks.set(one, fill()); marks.set(b, fill()); return { truth: [one, b].sort().join(''), marks, kind: 'two marks' }; }
  if (r < 0.88) { marks.set(one, fill()); marks.set(other(), { kind: 'erased', ink: between(185, 212) }); return { truth: one, marks, kind: 'fill + erased' }; }
  if (r < 0.94) { marks.set(one, { kind: rnd() < 0.5 ? 'x' : 'line' }); return { truth: '?', marks, kind: 'stray' }; }
  marks.set(one, fill()); marks.set(other(), { kind: rnd() < 0.5 ? 'x' : 'line' }); return { truth: one, marks, kind: 'fill + cross' }; // a crossed-out choice beside the real one
}

const PAPERS: { paper: PaperId; max: number }[] = [{ paper: 'q-folio', max: 60 }, { paper: 'a6', max: 50 }, { paper: 'h-folio', max: 80 }, { paper: 'a5', max: 60 }, { paper: 'a4', max: 100 }];

(async () => {
  const t0 = Date.now();
  const tot = { sheets: 0, found: 0, rows: 0, right: 0, flaggedRight: 0, flagged: 0, silent: 0, strays: 0, strayRead: 0 };
  const notes: string[] = []; const by = new Map<string, number>(); const probe = arg('--probe', ''); let probed = 0; // --probe fill:faint
  // one frame against several: plain fills and blanks read right, flagged, or wrong without a flag; papers with a slip
  const c1 = { rows: 0, right: 0, flagged: 0, silent: 0, slips: 0 }, c3 = { ...c1 }; let took = 0;
  const tally = (c: typeof c1) => (r: ScanResult, rows: Map<number, Row>) => {
    let slip = 0;
    for (const a of r.answers) {
      const row = rows.get(a.q)!; if (!/^(fill|light fill|blank)$/.test(row.kind)) continue;
      c.rows++; const got = a.marked.join(''); const flagged = a.status !== 'ok' && a.status !== 'blank';
      if (got !== row.truth) { slip = 1; if (flagged) c.flagged++; else c.silent++; } else if (flagged) c.flagged++; else c.right++;
    }
    c.slips += slip;
  };
  const count1 = tally(c1), count3 = tally(c3);
  for (let n = 0; n < N; n++) {
    const P = pick(PAPERS); const count = Math.round(between(20, P.max)); const nc = rnd() < 0.6 ? 4 : 5;
    const questions = Array.from({ length: count }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'].slice(0, nc) }));
    let L: SheetLayout;
    try { L = sheetLayout({ paper: P.paper, idDigits: 0, title: 'STRESS TEST', questions }); } catch { continue; }
    if (L.rows.length < count) continue; // more items than the paper holds
    const rows = new Map<number, Row>(L.rows.map(r => [r.q, student(r.bubbles.map(b => b.l))]));
    // the phone: px per mm, a turn, a tilt (the four corners pulled about), margins of desk around the sheet
    const ppm = between(PPM[0], PPM[1]); const turn = between(-14, 14) * (Math.PI / 180); const tilt = between(0, 0.09);
    const cx = L.w / 2, cy = L.h / 2; const c = Math.cos(turn), s = Math.sin(turn);
    const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]];
    const placed = corners.map(([x, y]): Pt => {
      const jx = (x - cx) * (1 + between(-tilt, tilt)), jy = (y - cy) * (1 + between(-tilt, tilt));
      return [(jx * c - jy * s) * ppm, (jx * s + jy * c) * ppm];
    });
    const minX = Math.min(...placed.map(p => p[0])), minY = Math.min(...placed.map(p => p[1]));
    const m = Math.round(between(24, 90));
    const dst = placed.map(([x, y]): Pt => [x - minX + m, y - minY + m]);
    const w = Math.ceil(Math.max(...dst.map(p => p[0])) + m), h = Math.ceil(Math.max(...dst.map(p => p[1])) + m);
    const Hm = homography(corners, dst)!;
    const ml = L.markers[3];
    const cut = rnd() < 0.08 ? (x: number, y: number) => y < ml.y + ml.s + 1 && x < L.w * 0.3 : null; // a corner torn or out of the shot: three marks gone
    const shot: Shot = { w, h, Hm, curl: between(0, 3), cut, paper: between(190, 250), desk: between(30, 110),
      shadow: { a: rnd() < 0.5 ? between(0.15, 0.5) : 0, dir: [between(-1, 1), between(-1, 1)], at: between(0, Math.hypot(w, h) * 0.6), soft: between(6, 60) } };
    if (FRAMES > 1) { // the live camera: the same sheet, frame after frame
      const reads: ScanResult[] = []; const at = between(0, 1);
      for (let f = 0; f < FRAMES; f++) {
        const dst2 = dst.map(([x, y]): Pt => [x + between(-2, 2), y + between(-2, 2)]);
        const gl = at < 0.5 ? { x: between(0, L.w), y: between(0, L.h), r: between(6, 16), a: between(0.2, 0.75) } : undefined;
        const im = await camera(draw(L, rows, { ...shot, Hm: homography(corners, dst2)!, glint: gl }), between(0, 1.6), between(0, 9), Math.round(between(45, 92)));
        const one = scanSheet(im, L); if (one.ok) reads.push(one);
        if (!f) count1(one, rows);
        if (reads.length && settle(reads, L).done) break;
      }
      took += reads.length; if (reads.length) count3(settle(reads, L).result, rows); tot.sheets++; tot.found += reads.length ? 1 : 0; continue;
    }
    const img = await camera(draw(L, rows, shot), between(0, 1.3), between(0, 9), Math.round(between(45, 92)));
    const dbg: Record<string, unknown>[] = []; const r = scanSheet(img, L, probe ? { debug: dbg } : {});
    tot.sheets++;
    if (!r.ok) {
      notes.push(`#${n} ${P.paper} ${count} items: not found (${r.reason})`);
      const dump = arg('--dump', ''); if (dump) await sharp(Buffer.from(img.d), { raw: { width: img.w, height: img.h, channels: 1 } }).png().toFile(`${dump}/stress-${n}.png`);
      continue;
    }
    tot.found++;
    const wrongs: string[] = [];
    for (const a of r.answers) {
      const row = rows.get(a.q)!; const e = row.truth; const got = a.marked.join(''); const flagged = a.status !== 'ok' && a.status !== 'blank';
      const k = `${row.kind} → ${got === e || (e === '?' && !got) ? 'right' : 'other'}, ${a.status}`; by.set(k, (by.get(k) || 0) + 1);
      if (probe && row.kind === probe.split(':')[0] && a.status === probe.split(':')[1] && probed++ < 60) {
        const d = dbg.find(x => x.key === 'q' + a.q) as { fills: number[]; covers: number[]; gaps: number[] } | undefined; const i = 'ABCDE'.indexOf(e); const mk = row.marks.get(e) as { ink: number; rad: number } | undefined;
        void i; void mk;
        console.log(`probe ${ppm.toFixed(1)}px/mm ${[...row.marks].map(([l, m]) => { const j = 'ABCDE'.indexOf(l); return `${l}:${m.kind}${'ink' in m ? ' ink ' + m.ink.toFixed(0) : ''} f ${d?.fills[j]} c ${d?.covers[j]} g ${d?.gaps[j]}`; }).join(' | ')}  → ${got || '-'} ${a.status}`);
      }
      if (e === '?') { tot.strays++; if (!flagged && got) { tot.strayRead++; wrongs.push(`${a.q}:stray→${got}`); } continue; }
      tot.rows++;
      const want = e.length > 1 ? 'multi' : e ? 'ok' : 'blank';
      if (got === e && a.status === want) tot.right++;
      else if (got === e && want === 'ok' && (a.status === 'faint' || a.status === 'erased' || a.status === 'stray')) tot.flaggedRight++;
      else if (flagged) tot.flagged++;
      else { tot.silent++; wrongs.push(`${a.q}:${e || '-'}→${got || '-'}`); }
    }
    if (verbose && wrongs.length) notes.push(`#${n} ${P.paper} ${count} items ${ppm.toFixed(1)} px/mm: ${wrongs.join(' ')}`);
  }
  if (verbose) console.log([...by].sort().map(([k, v]) => `  ${k}: ${v}`).join('\n'));
  const pct = (a: number, b: number) => ((100 * a) / Math.max(1, b)).toFixed(2) + '%';
  if (FRAMES > 1) {
    const say = (k: string, c: typeof c1) => console.log(`${k}: ${c.rows} plain answers, ${pct(c.right, c.rows)} read outright, ${c.flagged} flagged, ${c.silent} wrong without a flag; ${c.slips} papers with a wrong score`);
    console.log(`${tot.sheets} sheets, ${tot.found} found, ${(took / Math.max(1, tot.found)).toFixed(2)} frames each`); say('first frame', c1); say('judged together', c3); return;
  }
  if (notes.length) console.log(notes.join('\n'));
  console.log(`${tot.sheets} sheets, ${tot.found} found (${pct(tot.found, tot.sheets)}); ${tot.rows} answer rows on the sheets found`);
  console.log(`read right: ${tot.right + tot.flaggedRight} (${pct(tot.right + tot.flaggedRight, tot.rows)}), ${tot.flaggedRight} of them flagged for a look`);
  console.log(`not read, flagged for a look: ${tot.flagged} (${pct(tot.flagged, tot.rows)})`);
  console.log(`wrong without a flag: ${tot.silent} (${pct(tot.silent, tot.rows)})`);
  console.log(`stray marks (a cross or a line, no fill): ${tot.strays}, read as an answer: ${tot.strayRead}`);
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
})();
