/* Stress test of the reader on drawn photos. Each sheet is a random paper size, item count and choice count, filled
   the way students fill them (dark or light pencil, a little small or off centre, erased and shaded again, two marks,
   a cross or a line instead of a fill, left blank), then photographed the way a phone does (tilted and turned, near
   or far, the paper curled, a shadow across it, soft focus, noise, JPEG, now and then a corner cut off). Every row's
   reading is compared with what is on the paper. Seeded, so every run draws the same sheets.
   Run: npx tsx tests/stress.ts [--n 300] [--ppm 3.4,6.5] [-v]. The figures in the landing page's FAQ come from this run. */
import sharp from 'sharp';
import { scanSheet, type Gray } from '../lib/omr/scan';
import { sheetLayout, type PaperId, type SheetLayout } from '../lib/omr/sheet';
import { apply, homography, inv, type Pt } from '../lib/omr/geom';

const arg = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const N = +arg('--n', '300'); const verbose = process.argv.includes('-v');
const PPM = arg('--ppm', '3.4,6.5').split(',').map(Number); // camera pixels per mm on the paper: --ppm 2.8,3.4 tests the scanner's floor
let seed = 20261218; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const between = (a: number, b: number) => a + (b - a) * rnd();

type Mark = { kind: 'fill'; ink: number; rad: number; dx: number; dy: number } | { kind: 'erased'; ink: number } | { kind: 'x' | 'line' };
type Row = { truth: string; marks: Map<string, Mark>; kind: string };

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

/** a smooth per-pixel grain, so pencil and paper are not flat */
const grain = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s) - 0.5; };

interface Shot { w: number; h: number; Hm: number[]; curl: number; shadow: { a: number; dir: Pt; at: number; soft: number }; paper: number; desk: number; cut: ((x: number, y: number) => boolean) | null }
function draw(L: SheetLayout, rows: Map<number, Row>, s: Shot): Gray {
  const Hi = inv(s.Hm); const d = new Uint8Array(s.w * s.h);
  type B = { x: number; y: number; r: number; m?: Mark };
  const grid = new Map<number, B[]>(); const cell = 4; const key = (x: number, y: number) => Math.floor(x / cell) * 4096 + Math.floor(y / cell);
  for (const r of L.rows) for (const b of r.bubbles) {
    const o: B = { x: b.x, y: b.y, r: b.r, m: rows.get(r.q)?.marks.get(b.l) };
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const k = key(b.x + dx * cell, b.y + dy * cell); const g = grid.get(k); if (g) g.push(o); else grid.set(k, [o]); }
  }
  const ink = 62; // printed lines
  const shade = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x > L.w || y > L.h || s.cut?.(x, y)) return -1; // desk
    for (const m of L.markers) if (x >= m.x && x < m.x + m.s && y >= m.y && y < m.y + m.s) {
      const c = Math.floor((x - m.x) / (m.s / 5)), r = Math.floor((y - m.y) / (m.s / 5));
      return r > 0 && r < 4 && c > 0 && c < 4 && !((m.code >> ((r - 1) * 3 + c - 1)) & 1) ? 255 : 22;
    }
    let v = 255;
    for (const o of grid.get(key(x, y)) || []) {
      const ux = x - o.x, uy = y - o.y, dd = Math.hypot(ux, uy);
      if (Math.abs(dd - o.r) < Math.max(0.11, o.r * 0.08)) v = Math.min(v, ink);
      const m = o.m; if (!m) continue;
      if (m.kind === 'fill' && Math.hypot(ux - m.dx * o.r, uy - m.dy * o.r) < o.r * m.rad) v = Math.min(v, m.ink + grain(x * 9, y * 9) * 30);
      else if (m.kind === 'erased' && dd < o.r * 1.05) v = Math.min(v, m.ink + grain(x * 5, y * 5) * 16);
      else if (m.kind === 'line' && dd < o.r * 1.25 && Math.abs(ux) < o.r * 0.2) v = Math.min(v, 70);
      else if (m.kind === 'x' && dd < o.r * 1.2 && (Math.abs(ux - uy) < o.r * 0.28 || Math.abs(ux + uy) < o.r * 0.28)) v = Math.min(v, 70);
    }
    return v;
  };
  const len = Math.hypot(s.shadow.dir[0], s.shadow.dir[1]);
  for (let py = 0; py < s.h; py++) for (let px = 0; px < s.w; px++) {
    let sum = 0;
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const p = apply(Hi, [px + ox, py + oy]);
      // the paper bows: its middle sits a little lower than its edges
      const q: Pt = [p[0], p[1] - s.curl * Math.sin(Math.PI * Math.min(1, Math.max(0, p[0] / L.w)))];
      const v = shade(q[0], q[1]);
      sum += v < 0 ? s.desk : (v / 255) * s.paper;
    }
    const t = ((px * s.shadow.dir[0] + py * s.shadow.dir[1]) / len - s.shadow.at) / s.shadow.soft;
    const light = 1 - s.shadow.a / (1 + Math.exp(-t));
    d[py * s.w + px] = Math.max(0, Math.min(255, (sum / 4) * light));
  }
  return { w: s.w, h: s.h, d };
}

async function camera(g: Gray, blur: number, noise: number, jpeg: number): Promise<Gray> {
  let img = sharp(Buffer.from(g.d), { raw: { width: g.w, height: g.h, channels: 1 } });
  if (blur >= 0.3) img = img.blur(blur);
  const { data, info } = await sharp(await img.jpeg({ quality: jpeg }).toBuffer()).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== g.w || info.height !== g.h || info.channels !== 1) throw new Error(`camera: ${info.width}x${info.height}x${info.channels}`);
  const d = new Uint8Array(data.buffer, data.byteOffset, data.length);
  for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, d[i] + (rnd() + rnd() + rnd() - 1.5) * noise));
  return { w: g.w, h: g.h, d };
}

const PAPERS: { paper: PaperId; max: number }[] = [{ paper: 'q-folio', max: 60 }, { paper: 'a6', max: 50 }, { paper: 'h-folio', max: 80 }, { paper: 'a5', max: 60 }, { paper: 'a4', max: 100 }];

(async () => {
  const t0 = Date.now();
  const tot = { sheets: 0, found: 0, rows: 0, right: 0, flaggedRight: 0, flagged: 0, silent: 0, strays: 0, strayRead: 0 };
  const notes: string[] = []; const by = new Map<string, number>(); const probe = arg('--probe', ''); let probed = 0; // --probe fill:faint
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
  if (notes.length) console.log(notes.join('\n'));
  console.log(`${tot.sheets} sheets, ${tot.found} found (${pct(tot.found, tot.sheets)}); ${tot.rows} answer rows on the sheets found`);
  console.log(`read right: ${tot.right + tot.flaggedRight} (${pct(tot.right + tot.flaggedRight, tot.rows)}), ${tot.flaggedRight} of them flagged for a look`);
  console.log(`not read, flagged for a look: ${tot.flagged} (${pct(tot.flagged, tot.rows)})`);
  console.log(`wrong without a flag: ${tot.silent} (${pct(tot.silent, tot.rows)})`);
  console.log(`stray marks (a cross or a line, no fill): ${tot.strays}, read as an answer: ${tot.strayRead}`);
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
})();
