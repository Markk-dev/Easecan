/* The same paper, scanned again and again, kept: a bank of frames to judge the reader on, now and after every change.
   sim.ts draws the real printed sheet with a student's marks on it and photographs it as a phone does. Every scan is a
   new hold of the phone (another distance and angle, other light, maybe a glare on the lead, the phone's own tone curve,
   focus and shake), and every scan keeps MAX_FRAMES frames of that hold, as the camera would give them. What the reader
   measured on each frame is saved (the slow part); judging it is fast, so the rules can be tried on thousands of scans.
   Students mark the way students do: firm or light pencil or a pen, answers changed and rubbed out, two marks, a choice
   crossed out, a circle shaded only partly or traced round, a timid pale fill, a stray dot or tick.

   make   npx tsx tests/bank.ts make --dir D [--from 0] [--n 150] [--k 6] [--shard 0/10]
   eval   npx tsx tests/bank.ts eval --dir D [--old] [-v]   judge every scan with the reader as it is now (or, --old, as it was at
          commit dfa9afc: tests/old-scan.ts, a copy kept to compare against)
   What is counted, over every scan of every paper:
     silent     an answer read wrong and not flagged for a look: must be 0
     unstable   an answer two scans of one paper both give without a flag, but differently: must be 0
     score      papers whose scans do not all give the same score
     verdict    a pass or fail shown as sure that is wrong: must be 0 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_FRAMES, rejudge, scanSheet, settle, type Answer, type ScanResult, type Status } from '../lib/omr/scan';
import { sheetLayout, type PaperId, type SheetLayout, type SheetSpec } from '../lib/omr/sheet';
import { between, chance, hold, paper, photograph, pick, reseed, rnd, tremble, type Mark } from './sim';
import * as old from './old-scan';

const part = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : 'eval';
const arg = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const verbose = process.argv.includes('-v');
const FLAG: Status[] = ['multi', 'faint', 'erased', 'stray', 'unreadable', 'unsure'];

/** a student: how dark, how shiny, how the strokes go */
type Hand = { name: string; dark: number; shine: number; gap: number; ang: number };
function anyHand(): Hand {
  const r = rnd();
  if (r < 0.15) return { name: 'pen', dark: between(0.85, 0.94), shine: 0.25, gap: between(0, 0.1), ang: between(0, Math.PI) };
  if (r < 0.70) return { name: 'pencil', dark: between(0.58, 0.8), shine: 1, gap: between(0, 0.3), ang: between(0, Math.PI) };
  if (r < 0.95) return { name: 'light pencil', dark: between(0.32, 0.52), shine: 1, gap: between(0.12, 0.42), ang: between(0, Math.PI) };
  return { name: 'faint pencil', dark: between(0.22, 0.32), shine: 1, gap: between(0.2, 0.5), ang: between(0, Math.PI) };
}
const fillOf = (h: Hand, k = 1): Mark => ({
  kind: 'fill', dark: Math.min(0.96, h.dark * k + between(-0.05, 0.05)), shine: h.shine, rad: chance(0.15) ? between(0.72, 0.85) : between(0.85, 1.08),
  dx: between(-0.12, 0.12), dy: between(-0.12, 0.12), ang: h.ang + between(-0.3, 0.3), every: between(0.22, 0.5), gap: h.gap * between(0.6, 1.2), wob: between(0, 0.06),
});

/** what is on one row and what it should read. strict: there is one right reading (anything else must be flagged);
    otherwise the mark is one a teacher would look at too, and a flag is as good as the reading. dark: how dark the
    answer's own mark is on the paper (0 when there is none) */
type RowTruth = { q: number; kind: string; truth: string; strict: boolean; dark: number };

function student(L: SheetLayout, key: Map<number, string>, h: Hand, skill: number) {
  const marks = new Map<string, Mark>(); const rows: RowTruth[] = [];
  for (const r of L.rows) {
    const letters = r.bubbles.map(b => b.l); const k = key.get(r.q)!;
    const mine = chance(skill) ? k : pick(letters.filter(l => l !== k)); const other = () => pick(letters.filter(l => l !== mine));
    const at = (l: string, m: Mark) => { marks.set(`q${r.q}${l}`, m); return m.dark; };
    const x = rnd(); let row: RowTruth;
    if (x < 0.77) row = { q: r.q, kind: 'fill', truth: mine, strict: true, dark: at(mine, fillOf(h)) };
    else if (x < 0.81) row = { q: r.q, kind: 'blank', truth: '', strict: true, dark: 0 };
    else if (x < 0.835) { const o = other(); const d = at(mine, fillOf(h)); at(o, fillOf(h)); row = { q: r.q, kind: 'two', truth: [mine, o].sort().join(''), strict: true, dark: d }; }
    else if (x < 0.885) { const d = at(mine, fillOf(h)); at(other(), { kind: 'erased', dark: h.dark, shine: h.shine, left: between(0.08, 0.3) }); row = { q: r.q, kind: 'changed', truth: mine, strict: true, dark: d }; }
    else if (x < 0.905) { const d = at(mine, fillOf(h)); at(other(), { kind: pick(['x', 'slash'] as const), dark: h.dark, shine: h.shine, ang: between(0.5, 1.1) }); row = { q: r.q, kind: 'crossed', truth: mine, strict: true, dark: d }; }
    else if (x < 0.935) row = { q: r.q, kind: 'crescent', truth: mine, strict: false, dark: at(mine, { kind: 'crescent', dark: h.dark, shine: h.shine, keep: between(0.5, 0.92), ang: between(0, Math.PI * 2) }) };
    else if (x < 0.945) row = { q: r.q, kind: 'ring', truth: mine, strict: false, dark: at(mine, { kind: 'ring', dark: h.dark, shine: h.shine, inner: between(0.4, 0.72) }) };
    else if (x < 0.96) row = { q: r.q, kind: 'pale', truth: mine, strict: false, dark: at(mine, fillOf(h, between(0.35, 0.6))) };
    else if (x < 0.98) { const kd = pick(['x', 'slash', 'tick', 'dot'] as const); at(mine, kd === 'dot' ? { kind: 'dot', dark: h.dark, shine: h.shine, size: between(0.15, 0.4) } : { kind: kd, dark: h.dark, shine: h.shine, ang: between(0.4, 1.2) }); row = { q: r.q, kind: 'stray ' + kd, truth: '', strict: false, dark: 0 }; }
    else { const left = between(0.08, 0.3); at(mine, { kind: 'erased', dark: h.dark, shine: h.shine, left }); row = { q: r.q, kind: 'rubbed', truth: '', strict: false, dark: 0 }; }
    rows.push(row);
  }
  return { marks, rows };
}

const PAPERS: { paper: PaperId; max: number }[] = [{ paper: 'q-folio', max: 60 }, { paper: 'a6', max: 50 }, { paper: 'h-folio', max: 80 }, { paper: 'a5', max: 60 }, { paper: 'a4', max: 100 }, { paper: 'letter', max: 100 }, { paper: 'folio', max: 100 }];
function exam(n: number): SheetLayout {
  for (;;) {
    const P = pick(PAPERS); const count = chance(0.3) ? Math.min(65, P.max) : Math.round(between(20, P.max)); const nc = chance(0.55) ? 5 : 4;
    try {
      const L = sheetLayout({ paper: P.paper, idDigits: pick([0, 0, 2, 4]), title: 'BANK ' + n, questions: Array.from({ length: count }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'].slice(0, nc) })) });
      if (L.rows.length === count && L.fit !== 'too-small') return L;
    } catch { /* another */ }
  }
}

/* ---------- the bank ---------- */
type Frame = Pick<ScanResult, 'ok' | 'reason' | 'raws' | 'quality' | 'answers' | 'id' | 'markers' | 'missing'>;
interface Banked {
  n: number; spec: SheetSpec; key: [number, string][]; hand: string; handDark: number; rows: RowTruth[];
  scans: { ppm: number; glare: number; gamma: number; blur: number; shake: boolean; frames: Frame[] }[];
}
const r4 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : v);
const slim = (r: ScanResult): Frame => ({
  ok: r.ok, reason: r.reason, quality: r.quality, answers: [], id: null, markers: [], missing: r.missing,
  raws: r.raws?.map(x => ({ ...x, fills: x.fills.map(r4), covers: x.covers.map(r4), rings: x.rings?.map(r4), edges: x.edges.map(r4), rPx: r4(x.rPx), rowEdge: r4(x.rowEdge) })),
});

async function make() {
  const dir = arg('--dir', ''); if (!dir) throw new Error('--dir'); mkdirSync(dir, { recursive: true });
  const [shard, of] = arg('--shard', '0/1').split('/').map(Number); const from = +arg('--from', '0'), N = +arg('--n', '150'), K = +arg('--k', '6'), F = +arg('--f', String(MAX_FRAMES));
  const t0 = Date.now(); let made = 0;
  for (let n = from + shard; n < from + N; n += of) {
    const file = join(dir, `p-${n}.json`); if (existsSync(file)) continue;
    reseed(424242 + n * 7919);
    const L = exam(n); const key = new Map(L.rows.map(r => [r.q, pick(r.bubbles.map(b => b.l))]));
    const h = anyHand(); const skill = between(0.45, 0.98);
    const { marks, rows } = student(L, key, h, skill);
    const P = await paper(L, marks);
    const scans: Banked['scans'] = [];
    for (let s = 0; s < K; s++) {
      reseed(9000001 + n * 104729 + s * 15485863);
      const shot = hold(P, between(3.4, 6.5)); const frames: Frame[] = [];
      for (let f = 0; f < F; f++) frames.push(slim(scanSheet(await photograph(P, f ? tremble(shot) : shot), L)));
      scans.push({ ppm: r4(shot.ppm), glare: shot.glare ? r4(shot.glare.a) : 0, gamma: r4(shot.gamma), blur: r4(shot.blur), shake: !!shot.shake, frames });
    }
    const b: Banked = { n, spec: L.spec, key: [...key], hand: h.name, handDark: r4(h.dark), rows: rows.map(r => ({ ...r, dark: r4(r.dark) })), scans };
    writeFileSync(file, JSON.stringify(b)); made++;
    console.log(`p-${n} ${L.spec.paper} ${L.rows.length}q ${h.name}: ${((Date.now() - t0) / 1000 / made).toFixed(1)} s a paper`);
  }
}

/* ---------- judging the bank ---------- */
type Tally = Record<string, number>;
const isFlag = (a: Answer) => FLAG.includes(a.status);

/** how the reader as committed took a paper: frames until nothing was in doubt, at most 3 (components/grade/Scanner.tsx) */
function oldScan(frames: Frame[], L: SheetLayout): { res: ScanResult; used: number } {
  const reads: ScanResult[] = []; let used = 0; let m: ScanResult | null = null;
  for (const f of frames) {
    used++; if (!f.ok || !f.raws?.length) continue;
    const j = old.judge(f.raws, L as never) as { answers: Answer[]; id: ScanResult['id']; T: number };
    const readable = j.answers.filter(a => a.status !== 'unreadable').length / Math.max(1, j.answers.length);
    const r = { ...f, dots: [], answers: j.answers, id: j.id, ok: f.ok && readable > 0, quality: { ...f.quality, readable, threshold: j.T } } as ScanResult;
    if (!r.ok) continue;
    reads.push(r); m = old.mergeReads(reads as never, L as never) as ScanResult;
    if (old.doubts(m as never) > 0 && reads.length < 3) continue;
    break;
  }
  return { res: m || ({ ...frames[frames.length - 1], ok: false } as ScanResult), used };
}
function newScan(frames: Frame[], L: SheetLayout): { res: ScanResult; used: number } {
  const reads: ScanResult[] = []; let st: ReturnType<typeof settle> | null = null; let used = 0;
  for (const f of frames) {
    used++; reads.push(rejudge({ ...f, dots: [] } as ScanResult, L));
    st = settle(reads, L); if (st.done) break;
  }
  return { res: st!.result, used };
}

function judgeBank(dir: string, useOld: boolean) {
  const T: Tally = {}; const add = (k: string, n = 1) => { T[k] = (T[k] || 0) + n; };
  const files = readdirSync(dir).filter(f => /^p-\d+\.json$/.test(f)).sort((a, b) => +a.slice(2, -5) - +b.slice(2, -5));
  const lines: string[] = [];
  for (const file of files) {
    const b = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Banked;
    const L = sheetLayout(b.spec); const key = new Map(b.key); const rows = new Map(b.rows.map(r => [r.q, r]));
    const total = L.rows.length, mark = Math.ceil(0.75 * total - 1e-9);
    const trueScore = b.rows.filter(r => r.truth.length === 1 && r.truth === key.get(r.q)).length;
    add('papers'); const scores = new Set<number>(); const seen = new Map<number, Set<string>>();
    b.scans.forEach((sc, s) => {
      const { res, used } = (useOld ? oldScan : newScan)(sc.frames, L); add('scans'); add('frames', used);
      if (!res.ok) { add('not read'); return; }
      add('read');
      let score = 0, flags = 0, flaggedRight = 0, flaggedOther = 0; const bad: string[] = [];
      for (const a of res.answers) {
        const t = rows.get(a.q)!; const got = a.marked.join(''); const f = isFlag(a); const k = key.get(a.q)!;
        add('answers'); add(`k ${t.kind}`); if (f) { flags++; add('flagged'); add(`k ${t.kind} flagged`); add(`why ${t.kind} ${a.status}`); if (t.kind === 'fill') add(`fillflag ${b.hand}${sc.glare ? ' glare' : ''} ${a.status}`); }
        if (t.kind === 'fill') add(`fills ${b.hand}${sc.glare ? ' glare' : ''}`);
        if (t.kind === 'fill' && f && process.argv.includes('-vf')) lines.push(`#${b.n}.${s} q${a.q} ${b.hand} ${t.dark.toFixed(2)} glare ${sc.glare || '-'} blur ${sc.blur.toFixed(1)} ppm ${sc.ppm.toFixed(1)} ${a.status} [${a.fills.map(v => v.toFixed(2)).join(' ')}] T ${res.quality.threshold}`);
        const right = a.marked.length === 1 && a.marked[0] === k; if (right) score++;
        if (f) { if (right) flaggedRight++; else flaggedOther++; }
        if (got === t.truth) add(f ? 'right but flagged' : 'right');
        else if (f) add('wrong but flagged');
        else {
          add('silent'); add(`silent ${t.kind}`); if (t.dark > 0 && t.dark < 0.2) add('silent, mark under 0.2');
          bad.push(`q${a.q} ${t.kind} ${t.dark ? t.dark.toFixed(2) : ''} ${t.truth || '-'}→${got || '-'} ${a.status} ${a.conf.toFixed(2)} [${a.fills.map(v => v.toFixed(2)).join(' ')}]`);
        }
        if (!f) { const set = seen.get(a.q) || new Set<string>(); set.add(got); seen.set(a.q, set); }
      }
      scores.add(score);
      const lo = score - flaggedRight, hi = score + flaggedOther; const unsure = lo < mark && hi >= mark;
      const pass = score >= mark, truePass = trueScore >= mark;
      if (score !== trueScore) { add('score off'); if (!flags) { add('score off, nothing flagged'); bad.push(`score ${score} not ${trueScore}, no flag`); } }
      if (pass !== truePass) { add('verdict off'); if (!unsure) { add('verdict off, sure'); bad.push(`verdict ${pass ? 'pass' : 'fail'} not ${truePass ? 'pass' : 'fail'} (score ${score}, ${trueScore} true, ${flags} flags, mark ${mark})`); } }
      if (unsure) add('verdict unsure');
      if (verbose && bad.length) lines.push(`#${b.n}.${s} ${b.spec.paper} ${total}q ${b.hand} ${b.handDark.toFixed(2)} ppm ${sc.ppm.toFixed(2)} glare ${sc.glare || '-'} gamma ${sc.gamma.toFixed(2)} blur ${sc.blur.toFixed(1)}${sc.shake ? ' shake' : ''} frames ${used} T ${res.quality.threshold}:\n   ${bad.join('\n   ')}`);
    });
    if (scores.size > 1) add('papers with scores apart');
    for (const [q, set] of seen) if (set.size > 1) { add('unstable'); if (verbose) lines.push(`#${b.n} q${q} ${rows.get(q)!.kind}: unflagged reads ${[...set].map(v => v || '-').join(' / ')}`); }
  }
  return { T, lines };
}

function report(T: Tally, title: string) {
  const pct = (a: number, b: number) => `${a} (${((100 * a) / Math.max(1, b)).toFixed(2)}%)`;
  const A = T.answers || 0;
  console.log(`== ${title}`);
  console.log(`${T.papers || 0} papers, ${T.scans || 0} scans (${pct(T['not read'] || 0, T.scans)} not read), ${((T.frames || 0) / Math.max(1, T.scans)).toFixed(2)} frames a scan, ${A} answers read`);
  console.log(`right ${pct(T.right || 0, A)}, right but flagged ${pct(T['right but flagged'] || 0, A)}, wrong but flagged ${pct(T['wrong but flagged'] || 0, A)}, silent ${pct(T.silent || 0, A)} (marks under 0.2 dark: ${T['silent, mark under 0.2'] || 0})`);
  console.log(`unstable answers ${T.unstable || 0}; papers whose scores differ between scans ${pct(T['papers with scores apart'] || 0, T.papers)}`);
  console.log(`score off ${pct(T['score off'] || 0, T.read)} (nothing flagged ${T['score off, nothing flagged'] || 0}); verdict off ${T['verdict off'] || 0} (shown as sure ${T['verdict off, sure'] || 0}); verdict shown as unsure ${pct(T['verdict unsure'] || 0, T.read)}`);
  const hands = Object.keys(T).filter(k => k.startsWith('fills ')).map(k => k.slice(6)).sort();
  console.log('plain fills flagged, by hand: ' + hands.map(hd => `${hd} ${pct(['faint', 'stray', 'unsure', 'erased', 'multi'].reduce((n, st) => n + (T[`fillflag ${hd} ${st}`] || 0), 0), T['fills ' + hd])}`).join('; '));
  const kinds = Object.keys(T).filter(k => k.startsWith('k ') && !k.endsWith(' flagged')).map(k => k.slice(2)).sort();
  console.log(kinds.map(k => `  ${k.padEnd(13)} ${String(T['k ' + k]).padStart(6)}  flagged ${pct(T[`k ${k} flagged`] || 0, T['k ' + k]).padEnd(17)} silent ${String(T[`silent ${k}`] || 0).padEnd(4)} ${FLAG.filter(st => T[`why ${k} ${st}`]).map(st => `${st} ${T[`why ${k} ${st}`]}`).join(', ')}`).join('\n'));
}

/** what the sheet's bubbles measure, by what is really in them (a look at the numbers the rules are drawn from) */
function analyze(dir: string) {
  const files = readdirSync(dir).filter(f => /^p-\d+\.json$/.test(f));
  const by = new Map<string, number[]>(); const put = (k: string, v: number) => { if (!Number.isFinite(v)) return; const a = by.get(k); if (a) a.push(v); else by.set(k, [v]); };
  for (const file of files) {
    const b = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Banked;
    reseed(424242 + b.n * 7919);
    const L0 = exam(b.n); const key = new Map(L0.rows.map(r => [r.q, pick(r.bubbles.map(x => x.l))]));
    const h = anyHand(); const skill = between(0.45, 0.98); const { marks } = student(L0, key, h, skill);
    const L = sheetLayout(b.spec);
    for (const sc of b.scans) for (const fr of sc.frames) {
      const r = rejudge({ ...fr, dots: [] } as ScanResult, L); if (!r.ok) continue;
      const raw = new Map((fr.raws || []).map(x => [x.key, x]));
      for (const a of r.answers) {
        const rr = raw.get('q' + a.q); if (!rr || !rr.ok) continue; const row = L.rows.find(x => x.q === a.q)!;
        const med = [...a.fills].sort((x, y) => x - y)[Math.floor(a.fills.length / 2)];
        let rowMarked = false;
        row.bubbles.forEach((bb, i) => {
          const m = marks.get(`q${a.q}${bb.l}`); const kind = m ? m.kind : 'none'; if (m) rowMarked = true;
          const f = a.fills[i];
          if (kind !== 'none' || f >= 0.07) {
            const sh = rr.rPx >= 7.5 ? 'sharp' : 'small'; const rel = f / (r.quality.typical || 1);
            const k2 = `${kind === 'fill' ? (sc.glare ? 'fill glare' : 'fill') : kind} ${sh}`;
            put(`rel ${k2}`, rel); put(`cover ${k2}`, rr.covers[i]); put(`gaps ${k2}`, rr.gaps[i]); put(`ring ${k2}`, rr.rings?.[i] ?? NaN);
          }
          const grp = kind === 'none' ? 'none' : kind === 'fill' ? (m!.dark < 0.2 ? 'fill<0.2' : m!.dark < 0.3 ? 'fill.2-.3' : m!.dark < 0.45 ? 'fill.3-.45' : 'fill>.45') + (sc.glare ? ' glare' : '') : kind;
          put(grp, f); put(grp + ' -med', f - med);
          if (kind === 'none') put(rr.rPx >= 7.5 ? 'none sharp' : 'none small', f);
        });
        if (!rowMarked) put('blank row max', Math.max(...a.fills));
      }
    }
  }
  const qs = [0, 0.001, 0.01, 0.05, 0.5, 0.95, 0.99, 0.999, 1];
  const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  console.log('kind'.padEnd(22), 'n'.padStart(7), qs.map(p => String(p).padStart(7)).join(''));
  [...by.keys()].sort().forEach(k => { const a = by.get(k)!.sort((x, y) => x - y); console.log(k.padEnd(22), String(a.length).padStart(7), qs.map(p => q(a, p).toFixed(3).padStart(7)).join('')); });
}

(async () => {
  if (part === 'make') return make();
  if (part === 'analyze') return analyze(arg('--dir', ''));
  const dir = arg('--dir', ''); if (!dir) throw new Error('--dir');
  const t0 = Date.now();
  const { T, lines } = judgeBank(dir, process.argv.includes('--old'));
  if (verbose) console.log(lines.join('\n'));
  report(T, process.argv.includes('--old') ? 'the reader as committed' : 'the reader now');
  console.log(`judged in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const out = arg('--out', ''); if (out) writeFileSync(out, JSON.stringify(T));
})();
