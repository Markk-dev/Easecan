/* The three tests behind the /accuracy/ page. Two copy the design of a published study of another grader, so the two
   can stand on one chart; the third is Easecan's own. Papers are drawn (photo.ts), not real, and the page says so.
   repeat    180 exams of 100 questions, each scanned twice; how many whole papers come out exactly right. After
             "Evaluating ZipGrade for automated multiple-choice scoring" (J Adv Pharm Educ Res 2025;15(2):95-9).
   pencil    53 papers shaded with a pen, again with a heavy pencil and again with a light one: 100 questions of five
             choices, 20 each with one to five bubbles shaded. After Ruddle and Naqvi, "An Evaluation of AI-Based
             Grading of Multiple Choice Assessments" (2026), which tested Gradescope.
   distance  quarter sheets held 20 to 80 cm from a typical phone (a 26 mm lens, a 1920 x 1080 picture).
   A scan is what the app's camera does: up to three frames, judged together. Every paper has its own seed, so the
   work can be shared out: npx tsx tests/compare.ts repeat --shard 0/4. Adds up with: npx tsx tests/compare.ts sum a.json ... */
import { readFileSync, writeFileSync } from 'node:fs';
import { doubts, mergeReads, scanSheet, type Answer, type ScanResult } from '../lib/omr/scan';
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

/** one scan of a sheet by the app's camera: a new hold of the phone, then up to three frames until nothing is in doubt */
async function scan(L: SheetLayout, rows: Map<number, Row>, ppm: number): Promise<ScanResult | null> {
  const turn = between(-14, 14) * (Math.PI / 180), tilt = between(0, 0.09); const cx = L.w / 2, cy = L.h / 2, c = Math.cos(turn), s = Math.sin(turn);
  const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]];
  const placed = corners.map(([x, y]): Pt => {
    const jx = (x - cx) * (1 + between(-tilt, tilt)), jy = (y - cy) * (1 + between(-tilt, tilt));
    return [(jx * c - jy * s) * ppm, (jx * s + jy * c) * ppm];
  });
  const minX = Math.min(...placed.map(p => p[0])), minY = Math.min(...placed.map(p => p[1])), m = Math.round(between(24, 70));
  const dst = placed.map(([x, y]): Pt => [x - minX + m, y - minY + m]);
  const w = Math.ceil(Math.max(...dst.map(p => p[0])) + m), h = Math.ceil(Math.max(...dst.map(p => p[1])) + m);
  const shot: Omit<Shot, 'Hm'> = { w, h, curl: between(0, 3), cut: null, paper: between(190, 250), desk: between(30, 110),
    shadow: { a: rnd() < 0.5 ? between(0.15, 0.5) : 0, dir: [between(-1, 1), between(-1, 1)], at: between(0, Math.hypot(w, h) * 0.6), soft: between(6, 60) } };
  const shiny = rnd() < 0.5; const reads: ScanResult[] = [];
  for (let f = 0; f < 3; f++) {
    const at = dst.map(([x, y]): Pt => [x + between(-2, 2), y + between(-2, 2)]);
    const glint = shiny ? { x: between(0, L.w), y: between(0, L.h), r: between(6, 16), a: between(0.2, 0.75) } : undefined;
    const one = scanSheet(await camera(draw(L, rows, { ...shot, Hm: homography(corners, at)!, glint }), between(0, 1.6), between(0, 9), Math.round(between(45, 92))), L);
    if (one.ok) reads.push(one);
    if (reads.length && doubts(mergeReads(reads, L)) === 0) break;
  }
  return reads.length ? mergeReads(reads, L) : null;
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

(async () => {
  if (part === 'sum') {
    for (const f of process.argv.slice(3)) { const t = JSON.parse(readFileSync(f, 'utf8')) as Tally; for (const l in t) for (const k in t[l]) add(l, k, t[l][k]); }
    for (const l in tally) { const t = tally[l], all = t.answers || Object.values(t).reduce((a, b) => a + b, 0); console.log(l.padEnd(10), Object.entries(t).map(([k, v]) => `${k} ${v}${k === 'answers' || k === 'papers' || k === 'sheets' ? '' : ` (${((100 * v) / (k === 'exact' ? t.papers : k === 'found' ? t.sheets : all)).toFixed(2)}%)`}`).join(', ')); }
    return;
  }
  const job = { repeat, pencil, distance }[part as 'repeat']; if (!job) throw new Error('repeat, pencil, distance or sum');
  const N = +arg('--n', { repeat: '180', pencil: '53', distance: '60' }[part as 'repeat']!); const t0 = Date.now();
  for (let n = shard + +arg('--from', '0'); n < N; n += of) await job(n);
  const out = arg('--out', ''); if (out) writeFileSync(out, JSON.stringify(tally)); else console.log(JSON.stringify(tally, null, 1));
  console.log(`${part} ${shard}/${of}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
})();
