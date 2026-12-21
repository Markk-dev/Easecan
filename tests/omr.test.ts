/* Grader checks: exam reading (keys from highlight / bold / answer-key list, true-false parts) and the scanner end to end
   on a sheet drawn here, photographed at an angle with three of its eight marks cut off, and with stray crosses and lines.
   Run: npx tsx tests/omr.test.ts. The real photos in Sample/ are checked by tests/samples.ts (npm run bench). */
import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { readExamDocx } from '../lib/omr/exam';
import { sheetLayout, SheetLayout } from '../lib/omr/sheet';
import { scanSheet, gradeAnswers, trackSheet } from '../lib/omr/scan';
import { apply, homography, inv, Pt } from '../lib/omr/geom';

let fails = 0, passes = 0;
const check = (name: string, ok: boolean, info = '') => { if (ok) passes++; else { fails++; console.log('✗ ' + name + (info ? ' — ' + info : '')); } };
const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml') as unknown as Document;

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const run = (t: string, rpr = '') => `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const para = (...runs: string[]) => `<w:p>${runs.join('')}</w:p>`;
async function examDocx() {
  const body = [
    para(run('Subject: [ BIO 101 ] General Biology')), para(run('Midterm Examination')),
    para(run('Name: ________________   Section: ______')),
    para(run('I. Multiple Choice. Choose the best answer.')),
    para(run('1. Which organelle makes ATP?')), para(run('A. Ribosome')), para(run('B. Mitochondrion', '<w:highlight w:val="yellow"/>')), para(run('C. Golgi body')), para(run('D. Nucleus')),
    para(run('2. The basic unit of life is the')), para(run('A. atom    B. tissue    '), run('C. cell', '<w:b/>'), run('    D. organ')),
    para(run('3. DNA is found in the')), para(run('A. cell wall')), para(run('B. vacuole')), para(run('C. membrane')), para(run('D. nucleus')),
    para(run('II. True or False. Write T if the statement is true, F if false.')),
    para(run('4. Plants make food by photosynthesis.')), para(run('5. All bacteria cause disease.')),
    para(run('III. Identification')), para(run('6. Give the powerhouse of the cell.')),
    para(run('Answer key')), para(run('3. D   4. T   5. F')),
  ].join('');
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}</w:body></w:document>`);
  return z.generateAsync({ type: 'uint8array' });
}

/** a photo of the sheet: drawn at 2×2 supersampling through a perspective map, with pencil-dark fills */
function photo(L: SheetLayout, fills: Record<number, string>, idDigits: string, opt: { w: number; h: number; Hm: number[]; cut?: (x: number, y: number) => boolean; strays?: Record<number, { l: string; kind: 'x' | 'line' }>;
  /** the next sheet of an uncut page, to the left */ left?: boolean; /** extra marker squares printed where no marker belongs: [id, x, y] in mm */ fakes?: [number, number, number][] }) {
  const Hi = inv(opt.Hm); const d = new Uint8Array(opt.w * opt.h);
  const bub = L.rows.flatMap(r => r.bubbles.map(b => ({ b, on: fills[r.q] === b.l, stray: opt.strays?.[r.q]?.l === b.l ? opt.strays[r.q].kind : undefined })))
    .concat(L.id.flatMap(r => r.bubbles.map(b => ({ b, on: idDigits[r.digit] === b.l, stray: undefined as 'x' | 'line' | undefined }))));
  const grid = new Map<string, typeof bub>(); const key = (x: number, y: number) => `${Math.floor(x / 4)},${Math.floor(y / 4)}`;
  bub.forEach(o => { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const k = key(o.b.x + dx * 4, o.b.y + dy * 4); grid.set(k, [...(grid.get(k) || []), o]); } });
  const fakes = (opt.fakes || []).map(([id, x, y]) => ({ ...L.markers[id], x, y }));
  const shade = (x: number, y: number): number => {
    if (opt.left && x < 0 && x >= -L.w - 0.5 && y >= 0 && y <= L.h) return x > -0.5 ? 150 : shade(x + L.w + 0.5, y); // the cut line, then the next sheet
    if (x < 0 || y < 0 || x > L.w || y > L.h || opt.cut?.(x, y)) return 60; // desk
    for (const m of [...L.markers, ...fakes]) if (x >= m.x && x < m.x + m.s && y >= m.y && y < m.y + m.s) {
      const c = Math.floor((x - m.x) / (m.s / 5)), r = Math.floor((y - m.y) / (m.s / 5));
      return r > 0 && r < 4 && c > 0 && c < 4 && !((m.code >> ((r - 1) * 3 + c - 1)) & 1) ? 235 : 25;
    }
    for (const o of grid.get(key(x, y)) || []) {
      const dd = Math.hypot(x - o.b.x, y - o.b.y);
      if (o.on && dd < o.b.r * 1.02) return 70;
      const ux = x - o.b.x, uy = y - o.b.y, pen = o.b.r * 0.2; // a pen stroke about a fifth of the bubble wide
      if (o.stray === 'line' && dd < o.b.r * 1.25 && Math.abs(ux) < pen) return 70;
      if (o.stray === 'x' && dd < o.b.r * 1.2 && (Math.abs(ux - uy) < pen * 1.41 || Math.abs(ux + uy) < pen * 1.41)) return 70;
      if (Math.abs(dd - o.b.r) < Math.max(0.11, o.b.r * 0.08)) return 70;
    }
    return 235;
  };
  for (let py = 0; py < opt.h; py++) for (let px = 0; px < opt.w; px++) {
    let s = 0; for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const p = apply(Hi, [px + ox, py + oy]); s += shade(p[0], p[1]); }
    d[py * opt.w + px] = s / 4;
  }
  return { w: opt.w, h: opt.h, d };
}

(async () => {
  const ex = await readExamDocx(await examDocx(), xml, 'bio.docx');
  check('reads 6 questions', ex.questions.length === 6, String(ex.questions.length));
  check('5 go on the sheet', ex.gradable === 5, String(ex.gradable));
  check('highlight key', ex.questions[0].key.join() === 'B' && ex.questions[0].keySrc === 'highlight', JSON.stringify(ex.questions[0]));
  check('bold key in a one-line set of choices', ex.questions[1].key.join() === 'C' && ex.questions[1].choices.length === 4, JSON.stringify(ex.questions[1]));
  check('answer key list', ex.questions[2].key.join() === 'D' && ex.questions[2].keySrc === 'answer key', JSON.stringify(ex.questions[2]));
  check('true or false part', ex.questions[3].kind === 'tf' && ex.questions[3].key.join() === 'T' && ex.questions[4].key.join() === 'F', JSON.stringify(ex.questions.slice(3, 5)));
  check('identification left off', ex.questions[5].kind === 'open');
  check('subject read', /BIO 101/.test(ex.subject), ex.subject);

  // 40 questions, 4 choices, 6-digit ID on a quarter of a long page
  const L = sheetLayout({ paper: 'q-folio', idDigits: 6, title: 'BIO 101', questions: Array.from({ length: 40 }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D'] })) });
  const fills: Record<number, string> = {}; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let q = 1; q <= 40; q++) if (q % 9) fills[q] = 'ABCD'[Math.floor(rnd() * 4)];
  const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]];
  const Hm = homography(corners, [[180, 90], [760, 150], [700, 1060], [120, 990]])!; // tilted and turned, ~5.5 px/mm
  // the top-left of the paper is cut away: three marks (top left, top centre, middle left) are gone
  const ml = L.markers[3]; const img = photo(L, fills, '230417', { w: 900, h: 1150, Hm, cut: (x, y) => y < ml.y + ml.s + 1 && x < 60 });
  const r = scanSheet(img, L);
  check('sheet found with 5 of 8 marks', r.ok && r.markers.length === 5, `${r.reason || ''} markers=${r.markers.map(m => m.id)}`);
  const wrong = r.answers.filter(a => (fills[a.q] ? a.marked.join() !== fills[a.q] : a.status !== 'blank'));
  check('every answer read', !wrong.length, wrong.map(a => `${a.q}:${a.marked}/${a.status}`).join(' '));
  check('student ID read', r.id?.value === '230417', r.id?.value);
  const key: Record<number, string[]> = {}; for (let q = 1; q <= 40; q++) key[q] = [q % 2 ? 'A' : fills[q] || 'B'];
  const g = gradeAnswers(r.answers, key);
  const expect = Object.keys(key).filter(q => fills[+q] && key[+q].includes(fills[+q])).length;
  check('score', g.score === expect && g.total === 40, `${g.score}/${g.total} expected ${expect}`);

  // the whole answer area gone: nothing may be read as blank
  const img2 = photo(L, fills, '230417', { w: 900, h: 1150, Hm, cut: (x, y) => y > 70 && y < 140 });
  const r2 = scanSheet(img2, L);
  // rows inside the gap must be unreadable; rows touching its edge may be read, but only correctly
  const lies = r2.answers.filter(a => {
    const b = L.rows.find(x => x.q === a.q)!.bubbles[0]; const right = fills[a.q] ? a.marked.join() === fills[a.q] : a.status === 'blank';
    if (b.y >= 70 && b.y <= 140) return a.status !== 'unreadable';
    if (b.y + b.r * 1.7 > 70 && b.y - b.r * 1.7 < 140) return a.status !== 'unreadable' && !right;
    return false;
  });
  check('cut rows are reported, not guessed', r2.ok && !lies.length, lies.map(a => `${a.q}:${a.status}`).join(' '));

  // auto-layout detection: printed as A4 (idDigits=2), scanned while exam is configured as q-folio (idDigits=6)
  const La4 = sheetLayout({ paper: 'a4', idDigits: 2, title: 'BIO 101', questions: Array.from({ length: 40 }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D'] })) });
  const Ha4 = homography([[0, 0], [La4.w, 0], [La4.w, La4.h], [0, La4.h]], [[80, 40], [720, 65], [705, 965], [65, 945]])!;
  const imgA4 = photo(La4, fills, '42', { w: 800, h: 1020, Hm: Ha4 });
  const rAuto = scanSheet(imgA4, L); // L is q-folio, idDigits=6!
  const wrongAuto = rAuto.answers.filter(a => (fills[a.q] ? a.marked.join() !== fills[a.q] : a.status !== 'blank'));
  check('auto-detects A4 when configured as q-folio', rAuto.ok && rAuto.detectedPaper === 'a4' && !wrongAuto.length && rAuto.id?.value === '42', `paper=${rAuto.detectedPaper} wrong=${wrongAuto.length} id=${rAuto.id?.value}`);

  // harsh shadow (-55% gradient across the sheet)
  const imgShadow = {
    w: imgA4.w, h: imgA4.h,
    d: Uint8Array.from(imgA4.d, (v, i) => {
      const x = i % imgA4.w;
      const t = 1 / (1 + Math.exp(-(x - imgA4.w * 0.5) * 0.05));
      return Math.round(v * (1 - 0.55 * t));
    }),
  };
  const rShadow = scanSheet(imgShadow, La4);
  const wrongShadow = rShadow.answers.filter(a => (fills[a.q] ? a.marked.join() !== fills[a.q] : a.status !== 'blank'));
  check('reads through harsh -55% shadow', rShadow.ok && !wrongShadow.length, `wrong=${wrongShadow.length}`);

  // a cross or a line through a bubble is a stray mark: flagged, never read as an answer; a real fill beside one still counts
  const strayFills: Record<number, string> = { 1: 'B', 2: 'C', 3: 'A', 4: 'D', 5: 'B', 6: 'A' };
  const imgStray = photo(La4, strayFills, '42', { w: 800, h: 1020, Hm: Ha4, strays: { 7: { l: 'C', kind: 'x' }, 8: { l: 'B', kind: 'line' }, 9: { l: 'D', kind: 'x' } } });
  // q9 also has a real fill on A, beside the crossed-out D
  const imgStray2 = photo(La4, { ...strayFills, 9: 'A' }, '42', { w: 800, h: 1020, Hm: Ha4, strays: { 7: { l: 'C', kind: 'x' }, 8: { l: 'B', kind: 'line' }, 9: { l: 'D', kind: 'x' } } });
  const rs = scanSheet(imgStray, La4), rs2 = scanSheet(imgStray2, La4);
  const st = (r: typeof rs, q: number) => { const a = r.answers.find(x => x.q === q)!; return `${a.marked.join('')}/${a.status}`; };
  check('a cross is a stray mark, not an answer', st(rs, 7) === '/stray' && st(rs, 9) === '/stray', `${st(rs, 7)} ${st(rs, 9)}`);
  check('a line through a bubble is a stray mark', st(rs, 8) === '/stray', st(rs, 8));
  check('a fill beside a crossed-out choice still counts, flagged', st(rs2, 9) === 'A/stray', st(rs2, 9));
  check('fills around the strays read', [1, 2, 3, 4, 5, 6].every(q => rs.answers.find(a => a.q === q)!.marked.join() === strayFills[q]), [1, 2, 3, 4, 5, 6].map(q => st(rs, q)).join(' '));

  // the live guides, on a small camera frame: a quarter sheet of 65 five-choice items, its neighbour from the uncut page
  // beside it, and a marker printed in the middle of the answers where no marker belongs (as a filled bubble that decodes
  // as one would be). The guides must frame the sheet itself.
  const Lq = sheetLayout({ paper: 'q-folio', idDigits: 0, title: 'PATHOPHYSIOLOGY', questions: Array.from({ length: 65 }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'] })) });
  const qf: Record<number, string> = {}; for (let q = 1; q <= 65; q++) qf[q] = 'ABCDE'[Math.floor(rnd() * 5)];
  const Hq = homography([[0, 0], [Lq.w, 0], [Lq.w, Lq.h], [0, Lq.h]], [[205, 70], [538, 92], [525, 880], [186, 860]])!; // a phone frame, 540 × 960
  const live = photo(Lq, qf, '', { w: 540, h: 960, Hm: Hq, left: true, fakes: [[5, 60, 110], [7, 30, 70]] });
  const t = trackSheet(live, Lq);
  const Mq = Lq.markers; const want = ([[Mq[0].x, Mq[0].y], [Mq[2].x + Mq[2].s, Mq[2].y], [Mq[7].x + Mq[7].s, Mq[7].y + Mq[7].s], [Mq[5].x, Mq[5].y + Mq[5].s]] as Pt[]).map(p => apply(Hq, p));
  const off = t.quad ? Math.max(...t.quad.map((p, i) => Math.hypot(p[0] - want[i][0], p[1] - want[i][1]))) : Infinity;
  check('live guides frame the sheet, not its neighbour or a stray marker', t.ok && off < 6, `ok=${t.ok} ids=${t.ids} off=${off.toFixed(1)}px`);
  // the sheet out of view and half of its neighbour in: framed, never read
  const away = photo(Lq, qf, '', { w: 540, h: 960, Hm: homography([[0, 0], [Lq.w, 0], [Lq.w, Lq.h], [0, Lq.h]], [[700, 70], [1033, 92], [1020, 880], [681, 860]])!, left: true });
  check('half a sheet running off the frame is not read', !trackSheet(away, Lq).ok);

  // large full-page sheets tracked when the exam is saved as a half or quarter sheet: even after seeing only the top 5
  // markers first (which match the half-sheet layout), the tracker must switch to the exact printed full-page paper
  const q65 = Array.from({ length: 65 }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'] }));
  const LhFolio = sheetLayout({ paper: 'h-folio', idDigits: 0, title: 'PATHOPHYSIOLOGY', questions: q65 });
  const LFolio = sheetLayout({ paper: 'folio', idDigits: 0, title: 'PATHOPHYSIOLOGY', questions: q65 });
  const HFolioTop = homography([[0, 0], [LFolio.w, 0], [LFolio.w, LFolio.h], [0, LFolio.h]], [[42, 40], [362, 44], [358, 534], [46, 530]])!;
  const folioPartial = photo(LFolio, qf, '', { w: 405, h: 720, Hm: HFolioTop, cut: (_, y) => y > 220 });
  const tPart = trackSheet(folioPartial, LhFolio);
  check('partial top half of full folio is not read yet', !tPart.ok && tPart.ids.length === 5, `ok=${tPart.ok} ids=${tPart.ids}`);
  const folioFull = photo(LFolio, qf, '', { w: 405, h: 720, Hm: HFolioTop });
  const tFull = trackSheet(folioFull, LhFolio);
  check('full folio sheet detected on half-folio exam after partial frame', tFull.ok && tFull.paper === 'folio' && tFull.ids.length === 8, `ok=${tFull.ok} paper=${tFull.paper} ids=${tFull.ids}`);

  const LhLetter = sheetLayout({ paper: 'h-letter', idDigits: 0, title: 'PATHOPHYSIOLOGY', questions: q65 });
  const LLetter = sheetLayout({ paper: 'letter', idDigits: 0, title: 'PATHOPHYSIOLOGY', questions: q65 });
  const HLetter = homography([[0, 0], [LLetter.w, 0], [LLetter.w, LLetter.h], [0, LLetter.h]], [[38, 130], [366, 136], [362, 560], [42, 554]])!;
  const tLetter = trackSheet(photo(LLetter, qf, '', { w: 405, h: 720, Hm: HLetter }), LhLetter);
  check('full letter sheet detected as exact letter on half-letter exam', tLetter.ok && tLetter.paper === 'letter' && tLetter.ids.length === 8, `ok=${tLetter.ok} paper=${tLetter.paper} ids=${tLetter.ids}`);

  const LA4 = sheetLayout({ paper: 'a4', idDigits: 0, title: 'PATHOPHYSIOLOGY', questions: q65 });
  const HA4Full = homography([[0, 0], [LA4.w, 0], [LA4.w, LA4.h], [0, LA4.h]], [[42, 115], [362, 120], [358, 574], [46, 568]])!;
  const tA4 = trackSheet(photo(LA4, qf, '', { w: 405, h: 720, Hm: HA4Full }), Lq);
  check('full A4 sheet detected as exact A4 on quarter-folio exam', tA4.ok && tA4.paper === 'a4' && tA4.ids.length === 8, `ok=${tA4.ok} paper=${tA4.paper} ids=${tA4.ids}`);

  console.log(fails ? `✗ ${fails} failed, ${passes} passed` : `✓ ${passes} grader checks passed`);
  if (fails) process.exit(1);
})();
