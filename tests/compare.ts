/* The tests behind the /benchmark/ page. pencil copies the design of a published study of Gradescope, so the two can
   stand on one chart; repeat copies a ZipGrade study (no longer on the page); distance and find are Easecan's own.
   Papers are drawn (photo.ts), not real, and the page says so.
   repeat    180 exams of 100 questions, each scanned twice; how many whole papers come out exactly right. After
             "Evaluating ZipGrade for automated multiple-choice scoring" (J Adv Pharm Educ Res 2025;15(2):95-9).
   pencil    53 papers shaded with a pen, again with a heavy pencil and again with a light one: 100 questions of five
             choices, 20 each with one to five bubbles shaded. After Ruddle and Naqvi, "An Evaluation of AI-Based
             Grading of Multiple Choice Assessments" (2026), which tested Gradescope.
   distance  quarter sheets held 20 to 80 cm from a typical phone (a 26 mm lens, a 1920 x 1080 picture).
   find      half sheets under one hard condition each (turned any way, shot at a slant, curled, half in shadow, out of
             focus, in dim light, a corner out of the picture), everything else as usual: is the sheet found and read?
   A scan is what the app's camera does (Scanner.tsx): frames read one by one, a blurred one left out while there is
   time, judged together until settle (lib/omr/scan.ts) is done. Every paper has its own seed, so the work can be shared
   out: npx tsx tests/compare.ts repeat --shard 0/4. Adds up with: npx tsx tests/compare.ts sum a.json ... */
import { readFileSync, writeFileSync } from 'node:fs';
import { doubts, scanSheet, settle, type Answer, type ScanResult } from '../lib/omr/scan';
import { sheetLayout, type PaperId, type SheetLayout } from '../lib/omr/sheet';
import { homography, type Pt } from '../lib/omr/geom';
import { between, camera, draw, pick, reseed, rnd, type Mark, type Row, type Shot } from './photo';

const part = process.argv[2];
const arg = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const [shard, of] = arg('--shard', '0/1').split('/').map(Number);
type Tally = Record<string, Record<string, number>>;
const tally: Tally = {};
const add = (line: string, k: string, n = 1) => { (tally[line] ||= {})[k] = (tally[line][k] || 0) + n; };

/** one student's hand: how dark it shades (0 black to 255 white), which way the strokes run and how much paper shows
    between them. The whole paper is in the same hand, so a light paper is light all over. */
type Hand = { ink: number; a: number; gap: number };
const hand = (dark: number, pale: number, gap: number): Hand => ({ ink: between(dark, pale), a: between(0, Math.PI), gap: between(0, gap) });
/** most students shade firmly; about one in seven shades lightly */
const anyHand = () => (rnd() < 0.15 ? hand(110, 160, 0.4) : hand(40, 100, 0.3));
const fill = (h: Hand): Mark => ({ kind: 'fill', ink: h.ink + between(-9, 9), rad: rnd() < 0.15 ? between(0.75, 0.86) : between(0.86, 1.05), dx: between(-0.1, 0.1), dy: between(-0.1, 0.1),
  strokes: { a: h.a + between(-0.2, 0.2), every: between(0.35, 0.7), gap: h.gap * between(0.6, 1.2) } });

/** the last scan's draw, for -v */
let lastShot = { curl: 0, slant: 0, turn: 0 };
/** How the picture is taken; anything left out is drawn the usual way (in brackets: from, to). */
type How = { turn?: [number, number]; tilt?: number; slant?: [number, number]; curl?: [number, number]; shadow?: [number, number] | null;
  blur?: [number, number]; noise?: [number, number]; jpeg?: [number, number]; paper?: [number, number]; cut?: boolean };
const SHAKY = 0.24, TRIES = 8; // as Scanner.tsx: a frame softer than this is left out while there is time (here, six frames)
/** one scan of a sheet by the app's camera: a new hold of the phone, then frames until settle is done, as the app reads
    them. null when no frame found the sheet. */
async function scan(L: SheetLayout, rows: Map<number, Row>, ppm: number, h: How = {}): Promise<ScanResult | null> {
  const turn = between(...(h.turn || [-14, 14])) * (Math.PI / 180), tilt = between(0, h.tilt ?? 0.09); const cx = L.w / 2, cy = L.h / 2, c = Math.cos(turn), s = Math.sin(turn);
  // a slant: the phone held at an angle, so one edge of the sheet is farther off than the other, and smaller
  const slant = h.slant ? between(...h.slant) : 0, far = Math.floor(rnd() * 4);
  const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]];
  const placed = corners.map(([x, y]): Pt => {
    let jx = (x - cx) * (1 + between(-tilt, tilt)), jy = (y - cy) * (1 + between(-tilt, tilt));
    if (slant && [y < cy, x > cx, y > cy, x < cx][far]) { if (far % 2) { jy *= 1 - slant; jx *= 1 - slant / 2; } else { jx *= 1 - slant; jy *= 1 - slant / 2; } }
    return [(jx * c - jy * s) * ppm, (jx * s + jy * c) * ppm];
  });
  const minX = Math.min(...placed.map(p => p[0])), minY = Math.min(...placed.map(p => p[1])), m = Math.round(between(24, 70));
  const dst = placed.map(([x, y]): Pt => [x - minX + m, y - minY + m]);
  const w = Math.ceil(Math.max(...dst.map(p => p[0])) + m), hh = Math.ceil(Math.max(...dst.map(p => p[1])) + m);
  const ml = L.markers[3]; const cut = h.cut ? (x: number, y: number) => y < ml.y + ml.s + 1 && x < L.w * 0.3 : null; // a corner torn or out of the shot
  const shade = h.shadow === null ? 0 : h.shadow ? between(...h.shadow) : rnd() < 0.5 ? between(0.15, 0.5) : 0;
  const shot: Omit<Shot, 'Hm'> = { w, h: hh, curl: between(...(h.curl || [0, 3])), cut, paper: between(...(h.paper || [190, 250])), desk: between(30, 110),
    shadow: { a: shade, dir: [between(-1, 1), between(-1, 1)], at: between(0, Math.hypot(w, hh) * 0.6), soft: between(6, 60) } };
  lastShot = { curl: shot.curl, slant, turn: turn * 180 / Math.PI };
  const shiny = rnd() < 0.5; const reads: ScanResult[] = [];
  for (let f = 0; f < TRIES; f++) {
    const at = dst.map(([x, y]): Pt => [x + between(-2, 2), y + between(-2, 2)]);
    const glint = shiny ? { x: between(0, L.w), y: between(0, L.h), r: between(6, 16), a: between(0.2, 0.75) } : undefined;
    const img = await camera(draw(L, rows, { ...shot, Hm: homography(corners, at)!, glint }), between(...(h.blur || [0, 1.6])), between(...(h.noise || [0, 9])), Math.round(between(...(h.jpeg || [45, 92]))));
    const one = scanSheet(img, L);
    if (!one.ok || ((one.quality.blur ?? 0) > SHAKY && f < 6)) continue;
    reads.push(one); if (settle(reads, L).done) break;
  }
  return reads.length ? settle(reads, L).result : null;
}

const layout = (paper: PaperId, count: number, choices: number) => sheetLayout({ paper, idDigits: 0, title: 'TEST', questions: Array.from({ length: count }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'].slice(0, choices) })) });
/** Easecan is sure of this reading: nothing for the teacher to look at (two or more clear fills count as clear here) */
const certain = (a: Answer) => (a.status === 'multi' ? a.conf === 1 : (a.status === 'ok' || a.status === 'blank') && a.conf >= 0.6);

async function repeat(n: number) {
  reseed(700001 + n * 7919); const L = layout('a4', 100, 4);
  // an exam paper in one student's hand, a few answers rubbed out and changed, left blank or marked twice
  const me = anyHand();
  const rows = new Map<number, Row>(L.rows.map(r => {
    const letters = r.bubbles.map(b => b.l), one = pick(letters), other = pick(letters.filter(l => l !== one)), k = rnd(); const marks = new Map<string, Mark>();
    if (k < 0.01) return [r.q, { truth: '', marks, kind: 'blank' }];
    marks.set(one, fill(me));
    if (k < 0.03) { marks.set(other, { kind: 'erased', ink: between(185, 212) }); return [r.q, { truth: one, marks, kind: 'changed' }]; }
    if (k < 0.035) { marks.set(other, fill(me)); return [r.q, { truth: [one, other].sort().join(''), marks, kind: 'two marks' }]; }
    return [r.q, { truth: one, marks, kind: 'fill' }];
  }));
  for (const go of ['first', 'second']) {
    const r = await scan(L, rows, between(4.2, 5.1)); add(go, 'papers');
    const off = r ? r.answers.filter(a => a.marked.join('') !== rows.get(a.q)!.truth) : null;
    add(go, 'exact', off && !off.length ? 1 : 0); add(go, 'answers', L.rows.length); add(go, 'wrong', off ? off.length : L.rows.length);
    add(go, 'silent', off ? off.filter(a => a.status === 'ok' || a.status === 'blank').length : 0); add(go, 'toCheck', r ? doubts(r) : 0);
    if (process.argv.includes('-v')) for (const a of off || []) { const t = rows.get(a.q)!; console.log(`#${n} ${go} q${a.q} ${t.kind}: ${t.truth || '-'} read ${a.marked.join('') || '-'} ${a.status} ${a.conf.toFixed(2)}, hand ${me.ink.toFixed(0)} gap ${me.gap.toFixed(2)}, marks ${[...t.marks].map(([l, m]) => l + ':' + m.kind + ('ink' in m ? ' ' + m.ink.toFixed(0) : '') + ('rad' in m ? ' r' + m.rad.toFixed(2) : '')).join(' ')}, fills ${a.fills.join(' ')} T ${r!.quality.threshold}`); }
  }
}

async function pencil(n: number) {
  // black ink; pencil that hides the letter in the bubble; pencil so light that the letter still shows
  for (const [i, [name, a, b, gap]] of ([['pen', 25, 50, 0.15], ['heavy', 60, 100, 0.35], ['light', 140, 195, 0.5]] as [string, number, number, number][]).entries()) {
    reseed(900001 + n * 7919 + i * 104729); const L = layout('a4', 100, 5), me = hand(a, b, gap);
    const rows = new Map<number, Row>(L.rows.map((r, q) => {
      const letters = r.bubbles.map(x => x.l), want = 1 + (q % 5); const left = [...letters]; const on: string[] = [];
      while (on.length < want) on.push(left.splice(Math.floor(rnd() * left.length), 1)[0]);
      return [r.q, { truth: on.sort().join(''), marks: new Map(on.map(l => [l, fill(me)])), kind: String(want) }];
    }));
    const r = await scan(L, rows, between(4.2, 5.1)); add(name, 'answers', L.rows.length);
    if (!r) { add(name, 'unsure', L.rows.length); continue; }
    for (const x of r.answers) {
      const row = rows.get(x.q)!; const same = x.marked.join('') === row.truth, sure = certain(x);
      const k = sure ? (same ? 'right' : 'wrong') : 'unsure'; add(name, k); add(name + ' ' + row.kind, k);
    }
  }
}

const CM = [20, 30, 40, 50, 60, 70, 80];
async function distance(n: number) {
  for (const [i, cm] of CM.entries()) {
    reseed(500001 + n * 7919 + i * 104729); const L = layout('q-folio', Math.round(between(20, 60)), rnd() < 0.6 ? 4 : 5), me = anyHand();
    const rows = new Map<number, Row>(L.rows.map(r => { const one = pick(r.bubbles.map(b => b.l)); return [r.q, rnd() < 0.04 ? { truth: '', marks: new Map<string, Mark>(), kind: 'blank' } : { truth: one, marks: new Map([[one, fill(me)]]), kind: 'fill' }]; }));
    const r = await scan(L, rows, 138.6 / cm); const line = cm + ' cm'; add(line, 'answers', L.rows.length); add(line, 'sheets'); add(line, 'found', r ? 1 : 0);
    if (!r) continue;
    for (const a of r.answers) { const same = a.marked.join('') === rows.get(a.q)!.truth, sure = certain(a); add(line, same ? 'right' : sure ? 'wrong' : 'unread'); if (same && !sure) add(line, 'rightToCheck'); }
    if (process.argv.includes('-v') && r.answers.some(a => certain(a) && a.marked.join('') !== rows.get(a.q)!.truth)) console.log(`#${n} ${line}, ${L.rows.length} items, hand ${me.ink.toFixed(0)}, ${r.quality.pxPerMm.toFixed(2)} px/mm, marks ${r.markers.map(m => m.id).join(' ')}, T ${r.quality.threshold}: ${r.answers.map(a => `${a.q}${rows.get(a.q)!.truth || '-'}${a.marked.join('') || '-'}${a.status[0]}`).join(' ')}`);
  }
}

/** One hard condition at a time, everything else drawn the usual way. */
const HARD: [string, How][] = [
  ['Flat and square on', { turn: [-4, 4], tilt: 0.02, curl: [0, 0.5], shadow: null, blur: [0.3, 0.6], noise: [2, 4], jpeg: [80, 92] }],
  ['Turned any way', { turn: [-180, 180] }],
  ['Shot at a slant', { slant: [0.12, 0.25] }],
  ['Curled', { curl: [4, 8] }],
  ['Half in shadow', { shadow: [0.45, 0.65] }],
  ['Out of focus', { blur: [1.6, 2.4] }],
  ['Dim light', { paper: [110, 150], noise: [10, 16], jpeg: [45, 65] }],
  ['A corner cut off', { cut: true }],
];
async function find(n: number) {
  const only = arg('--only', '').toLowerCase();
  for (const [i, [name, how]] of HARD.entries()) {
    if (only && !name.toLowerCase().includes(only)) continue;
    reseed(300001 + n * 7919 + i * 104729); const L = layout('h-folio', Math.round(between(20, 50)), rnd() < 0.6 ? 4 : 5), me = anyHand();
    const rows = new Map<number, Row>(L.rows.map(r => { const one = pick(r.bubbles.map(b => b.l)); return [r.q, rnd() < 0.04 ? { truth: '', marks: new Map<string, Mark>(), kind: 'blank' } : { truth: one, marks: new Map([[one, fill(me)]]), kind: 'fill' }]; }));
    const r = await scan(L, rows, between(4.2, 5.6), how); add(name, 'sheets'); add(name, 'found', r ? 1 : 0);
    if (!r) { if (process.argv.includes('-v')) console.log(`#${n} ${name}: not found`); continue; }
    for (const a of r.answers) { const same = a.marked.join('') === rows.get(a.q)!.truth, sure = certain(a); add(name, 'answers'); add(name, same ? (sure ? 'right' : 'rightToCheck') : sure ? 'wrong' : 'unread'); }
    if (process.argv.includes('-v')) { const bad = r.answers.filter(a => certain(a) && a.marked.join('') !== rows.get(a.q)!.truth); if (bad.length) console.log(`#${n} ${name}: ${L.rows.length} items in ${new Set(L.rows.map(x => x.col)).size} columns, pitch ${L.pitch.toFixed(2)} mm, curl ${lastShot.curl.toFixed(1)} mm, ${r.quality.pxPerMm.toFixed(2)} px/mm, bent ${r.quality.bent ?? '-'}, marks ${r.markers.map(m => m.id).join('')}: ${bad.map(a => `q${a.q}(col ${L.rows.find(x => x.q === a.q)!.col}) ${rows.get(a.q)!.truth || '-'}→${a.marked.join('') || '-'} ${a.status}`).join(', ')}`); }
  }
}

(async () => {
  if (part === 'sum') {
    for (const f of process.argv.slice(3)) { const t = JSON.parse(readFileSync(f, 'utf8')) as Tally; for (const l in t) for (const k in t[l]) add(l, k, t[l][k]); }
    for (const l in tally) { const t = tally[l], all = t.answers || Object.values(t).reduce((a, b) => a + b, 0); console.log(l.padEnd(10), Object.entries(t).map(([k, v]) => `${k} ${v}${k === 'answers' || k === 'papers' || k === 'sheets' ? '' : ` (${((100 * v) / (k === 'exact' ? t.papers : k === 'found' ? t.sheets : all)).toFixed(2)}%)`}`).join(', ')); }
    return;
  }
  const job = { repeat, pencil, distance, find }[part as 'repeat']; if (!job) throw new Error('repeat, pencil, distance, find or sum');
  const N = +arg('--n', { repeat: '180', pencil: '53', distance: '60', find: '100' }[part as 'repeat']!); const t0 = Date.now();
  for (let n = shard + +arg('--from', '0'); n < N; n += of) await job(n);
  const out = arg('--out', ''); if (out) writeFileSync(out, JSON.stringify(tally)); else console.log(JSON.stringify(tally, null, 1));
  console.log(`${part} ${shard}/${of}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
})();
