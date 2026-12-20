/* Grader data: folders, exams (questions, key, sheet settings) and the papers scanned for them. Kept in IndexedDB;
   nothing leaves the device unless the teacher downloads a backup or a CSV. */
import type { Exam } from './exam';
import type { Answer, Status } from './scan';
import { PaperId, PAPERS, SheetLayout, sheetLayout } from './sheet';

/** a folder of exams: a school year, a term, a class; whatever the teacher names it */
export interface Folder { id: string; name: string; created: number }

export interface GradeExam {
  id: string; created: number; updated: number;
  title: string; subtitle: string; fileName?: string;
  exam: Exam; key: Record<number, string[]>;
  paper: PaperId; idDigits: number; code: string; // idDigits: sheets no longer carry a student ID (always 0 now)
  roster: string; // the class list: one name a line (older lists may start with an ID)
  folder?: string; // Folder id; none = not in a folder
  passPct?: number; // passing score, percent of the items; 75 when unset
}
export interface Paper {
  id: string; at: number; studentId: string; name: string;
  answers: Answer[]; overrides: Record<number, string[]>;
  score: number; total: number; flags: number; source: 'camera' | 'photo';
}
export const GKEYS = { exams: 'grade:exams', folders: 'grade:folders', papers: (id: string) => `grade:papers:${id}` };

export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/** The sheet's two printed lines are kept short, so they print whole even on a quarter sheet: the header (the exam's
    title) at most HEAD_MAX characters, the subheader at most SUB_MAX. */
export const HEAD_MAX = 20, SUB_MAX = 25;
const SHORT: [RegExp, string][] = [[/\bexamination\b/gi, 'Exam'], [/\bpreliminary\b/gi, 'Prelim'], [/\bsemester\b/gi, 'Sem'], [/\bsection\b/gi, 'Sec.'], [/\bquarter\b/gi, 'Q.'], [/\bgrade\s+(\d+)/gi, 'G$1']];
/** a line cut to `max` characters the way a person would shorten it: common words abbreviated, then whole parts
    ("A · B · C") dropped from the end, then whole words; a hard cut only as a last resort */
export function fitLine(s: string, max: number): string {
  let t = s.replace(/\s+/g, ' ').trim(); if (t.length <= max) return t;
  for (const [re, to] of SHORT) t = t.replace(re, (m, d) => { const w = to.replace('$1', d ?? ''); return m === m.toUpperCase() ? w.toUpperCase() : m[0] === m[0].toUpperCase() ? w : w.toLowerCase(); });
  if (t.length <= max) return t;
  const parts = t.split(/\s+[·|–—-]\s+|:\s+/); let keep = '';
  for (const p of parts) { const next = keep ? `${keep} · ${p}` : p; if (next.length > max) break; keep = next; }
  if (keep) return keep;
  const cut = t.slice(0, max + 1).lastIndexOf(' ');
  return (cut > max * 0.5 ? t.slice(0, cut) : t.slice(0, max)).replace(/[\s·,:;–—-]+$/, '');
}

export function newExam(exam: Exam, fileName?: string, folder?: string): GradeExam {
  const key: Record<number, string[]> = {}; exam.questions.forEach(q => { if (q.key.length) key[q.n] = q.key; });
  const id = uid();
  const e: GradeExam = {
    id, created: Date.now(), updated: Date.now(), title: fitLine(exam.title, HEAD_MAX), subtitle: fitLine([exam.course, exam.term].filter(Boolean).join(' · '), SUB_MAX), fileName,
    exam, key, paper: 'q-folio', idDigits: 0, code: 'EX-' + id.slice(0, 4).toUpperCase(), roster: '', folder, passPct: 75,
  };
  // the smallest cut of long bond paper whose bubbles are a comfortable size, else the smallest one that still reads
  const cuts: PaperId[] = ['q-folio', 'h-folio', 'folio'];
  e.paper = cuts.find(p => layoutOf({ ...e, paper: p }).fit === 'ok') || cuts.find(p => layoutOf({ ...e, paper: p }).fit !== 'too-small') || 'folio';
  return e;
}
export function layoutOf(e: GradeExam): SheetLayout {
  return sheetLayout({
    paper: PAPERS[e.paper] ? e.paper : 'q-folio', idDigits: 0, title: e.title, subtitle: e.subtitle, code: e.code,
    questions: e.exam.questions.filter(q => q.kind !== 'open').map((q, i) => ({ n: i + 1, choices: q.choices.map(c => c.l) })),
  });
}
/** sheet number → the exam question it stands for (open questions are left off the sheet) */
export function sheetQuestions(e: GradeExam) { return e.exam.questions.filter(q => q.kind !== 'open'); }
/** key in sheet numbering */
export function sheetKey(e: GradeExam): Record<number, string[]> {
  const o: Record<number, string[]> = {}; sheetQuestions(e).forEach((q, i) => { if (e.key[q.n]?.length) o[i + 1] = e.key[q.n]; }); return o;
}
/** the class list's names, in order (an ID at the start of a line, from older lists, is left out) */
export function rosterNames(e: GradeExam) {
  return e.roster.split(/\r?\n/).map(l => l.trim().replace(/^[0-9][0-9\-]*\s*[,;\t ]\s*/, '')).filter(Boolean);
}
export const FLAG: Status[] = ['multi', 'faint', 'erased', 'stray', 'unreadable', 'unsure'];
export function scorePaper(e: GradeExam, answers: Answer[], overrides: Record<number, string[]>) {
  const key = sheetKey(e); let score = 0, total = 0, flags = 0;
  answers.forEach(a => {
    const k = key[a.q]; const got = overrides[a.q] ?? a.marked;
    if (!overrides[a.q] && FLAG.includes(a.status)) flags++;
    if (!k?.length) return; total++;
    if (got.length === 1 && k.includes(got[0])) score++;
  });
  return { score, total, flags };
}

/** passing score: at least passPct of the items, rounded up (75% of 65 items is 49) */
export const passPctOf = (e: GradeExam) => e.passPct ?? 75;
export const passMark = (e: GradeExam, total: number) => Math.ceil((passPctOf(e) / 100) * total - 1e-9);
/** Pass or fail, or not yet known: each flagged answer not yet looked at may be counted wrongly either way (one now
    counted right may be wrong, one not counted may be right), so while the flagged ones could still carry the score
    across the pass mark, the paper is "check" and not given a verdict. */
export function paperVerdict(e: GradeExam, answers: Answer[], overrides: Record<number, string[]>): 'pass' | 'fail' | 'check' | null {
  const key = sheetKey(e); let score = 0, total = 0, down = 0, up = 0;
  answers.forEach(a => {
    const k = key[a.q]; if (!k?.length) return; total++;
    const got = overrides[a.q] ?? a.marked; const right = got.length === 1 && k.includes(got[0]); if (right) score++;
    if (!overrides[a.q] && FLAG.includes(a.status)) { if (right) down++; else up++; }
  });
  if (!total) return null;
  const mark = passMark(e, total);
  return score - down >= mark ? 'pass' : score + up < mark ? 'fail' : 'check';
}

/** what a paper's answers come to, item by item, for the review and the class statistics */
export type Verdict = 'right' | 'wrong' | 'blank' | 'check' | 'nokey';
export function verdictOf(key: string[] | undefined, got: string[], flagged: boolean): Verdict {
  if (flagged) return 'check';
  if (!key?.length) return 'nokey';
  if (!got.length) return 'blank';
  return got.length === 1 && key.includes(got[0]) ? 'right' : 'wrong';
}

/** class results for one exam: the four headline numbers, pass and fail, and how each item went */
export function examStats(e: GradeExam, papers: Paper[]) {
  const key = sheetKey(e); const qs = sheetQuestions(e);
  // a paper whose flagged marks could still carry it across the pass mark is neither passed nor failed until they are looked at
  const scored = papers.map(p => ({ p, ...scorePaper(e, p.answers, p.overrides), verdict: paperVerdict(e, p.answers, p.overrides) }));
  const total = Object.keys(key).length; const mark = passMark(e, total);
  const scores = scored.map(s => s.score);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const passed = total ? scored.filter(s => s.verdict === 'pass').length : 0;
  const open = total ? scored.filter(s => s.verdict === 'check').length : 0;
  const items = qs.map((q, i) => {
    const n = i + 1; const k = key[n] || []; const counts: Record<string, number> = {}; let right = 0, seen = 0, blank = 0;
    papers.forEach(p => {
      const a = p.answers.find(x => x.q === n); if (!a || a.status === 'unreadable') return;
      const got = p.overrides[n] ?? a.marked; seen++;
      if (!got.length) { blank++; return; }
      const g = got.length === 1 ? got[0] : got.join('+'); counts[g] = (counts[g] || 0) + 1;
      if (k.length && got.length === 1 && k.includes(got[0])) right++;
    });
    const wrong = Object.entries(counts).filter(([l]) => !k.includes(l)).sort((a, b) => b[1] - a[1])[0];
    return { n, q, k, seen, right, blank, pct: seen ? right / seen : 0, common: wrong ? { l: wrong[0], count: wrong[1] } : null };
  });
  return {
    total, mark, avg, passed, failed: total ? scored.length - passed - open : 0, open,
    highest: scores.length ? Math.max(...scores) : 0, lowest: scores.length ? Math.min(...scores) : 0,
    checked: scored.filter(s => !s.flags).length, scored, items,
  };
}
