/* Grader data: exams (questions, key, sheet settings) and the papers scanned for them. Kept in IndexedDB; nothing leaves
   the device. */
import type { Exam } from './exam';
import type { Answer, Status } from './scan';
import { PaperId, SheetLayout, sheetLayout } from './sheet';

export interface GradeExam {
  id: string; created: number; updated: number;
  title: string; subtitle: string; fileName?: string;
  exam: Exam; key: Record<number, string[]>;
  paper: PaperId; idDigits: number; code: string;
  roster: string; // "id name" lines, optional
}
export interface Paper {
  id: string; at: number; studentId: string; name: string;
  answers: Answer[]; overrides: Record<number, string[]>;
  score: number; total: number; flags: number; source: 'camera' | 'photo';
}
export const GKEYS = { exams: 'grade:exams', papers: (id: string) => `grade:papers:${id}` };

export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export function newExam(exam: Exam, fileName?: string): GradeExam {
  const key: Record<number, string[]> = {}; exam.questions.forEach(q => { if (q.key.length) key[q.n] = q.key; });
  const id = uid();
  return {
    id, created: Date.now(), updated: Date.now(), title: exam.title, subtitle: [exam.course, exam.term].filter(Boolean).join(' · '), fileName,
    exam, key, paper: exam.gradable > 80 ? 'h-folio' : 'q-folio', idDigits: 6, code: 'EX-' + id.slice(0, 4).toUpperCase(), roster: '',
  };
}
export function layoutOf(e: GradeExam): SheetLayout {
  return sheetLayout({
    paper: e.paper, idDigits: e.idDigits, title: e.title, subtitle: e.subtitle, code: e.code,
    questions: e.exam.questions.filter(q => q.kind !== 'open').map((q, i) => ({ n: i + 1, choices: q.choices.map(c => c.l) })),
  });
}
/** sheet number → the exam question it stands for (open questions are left off the sheet) */
export function sheetQuestions(e: GradeExam) { return e.exam.questions.filter(q => q.kind !== 'open'); }
/** key in sheet numbering */
export function sheetKey(e: GradeExam): Record<number, string[]> {
  const o: Record<number, string[]> = {}; sheetQuestions(e).forEach((q, i) => { if (e.key[q.n]?.length) o[i + 1] = e.key[q.n]; }); return o;
}
export function rosterMap(e: GradeExam) {
  const m = new Map<string, string>();
  e.roster.split(/\r?\n/).forEach(l => { const x = l.trim().match(/^([0-9][0-9\-]*)\s*[,;\t ]\s*(.+)$/); if (x) m.set(x[1].replace(/\D/g, ''), x[2].trim()); });
  return m;
}
export const FLAG: Status[] = ['multi', 'faint', 'erased', 'stray', 'unreadable'];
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
