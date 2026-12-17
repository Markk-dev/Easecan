'use client';
/* Grader home: bring in an exam (.docx), or set one up by hand, then open it to key, print, scan and review. */
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Exam as ExamIco, FileDoc, Plus, Trash, UploadSimple } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { usePersistent } from '@/lib/store';
import { blankExam, QKind, readExamDocx } from '@/lib/omr/exam';
import { GKEYS, GradeExam, newExam } from '@/lib/omr/store';
import { shortFile, toast } from '@/lib/toast';
import '@/components/grade/grade.css';

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');

export default function GradeHome() {
  const router = useRouter();
  const [exams, setExams, ready] = usePersistent<GradeExam[]>(GKEYS.exams, []);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<{ count: number; choices: number; tf: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const open = (e: GradeExam) => { setExams(p => [e, ...p.filter(x => x.id !== e.id)]); router.push(`/grade/exam/?id=${e.id}`); };
  const importFile = async (f: File) => {
    if (!/\.docx$/i.test(f.name) && f.type !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      toast.warn(/\.doc$/i.test(f.name) ? 'Old .doc file' : 'Not a Word file', /\.doc$/i.test(f.name) ? 'Save it as .docx in Word, then add it.' : `${shortFile(f.name)} is not .docx`); return;
    }
    setBusy(true);
    try {
      const ex = await readExamDocx(await f.arrayBuffer(), xml, f.name);
      if (!ex.gradable) { toast.warn('No questions with choices', `${shortFile(f.name)} has no numbered multiple-choice items.`); return; }
      const e = newExam(ex, f.name);
      const keyed = ex.keyed ? `, ${ex.keyed} answers found` : '';
      toast.success(`${ex.gradable} questions read`, `${ex.maxChoices} choices max${keyed}`);
      open(e);
    } catch (err) { toast.error('Could not open file', (err as Error).message); }
    finally { setBusy(false); }
  };
  const remove = (e: GradeExam) => {
    setExams(p => p.filter(x => x.id !== e.id));
    toast('Exam removed', { body: shortFile(e.title, 40), action: { label: 'Undo', run: () => setExams(p => [e, ...p]) } });
  };
  const startManual = () => {
    if (!manual) return;
    const parts: { title: string; kind: QKind; count: number; choices: number }[] = [{ title: 'Multiple choice', kind: 'mc', count: manual.count, choices: manual.choices }];
    if (manual.tf) parts.push({ title: 'True or false', kind: 'tf', count: manual.tf, choices: 2 });
    open(newExam(blankExam('Untitled exam', parts.filter(p => p.count > 0))));
  };

  return (
    <div className="wrap g-page">
      <div className="g-head">
        <div>
          <span className="g-kicker"><Icon i={ExamIco} s={14} w="bold" />Grader</span>
          <h1>Grade papers with your phone</h1>
          <p className="muted" style={{ margin: '6px 0 0', maxWidth: 620 }}>Add the exam you wrote. Easecan reads its questions and choices, makes an answer sheet that fits a ¼ long bond paper, then checks the papers through your camera.</p>
        </div>
      </div>

      <div className="g-drop" data-over={over} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) importFile(f); }}>
        <span className="ico"><Icon i={FileDoc} s={24} /></span>
        <div>
          <h3>Drop your exam here</h3>
          <p>A Word file (.docx). Highlighted, bold or underlined choices become the answer key.</p>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={() => setManual(m => (m ? null : { count: 50, choices: 4, tf: 0 }))}><Icon i={Plus} s={15} />Without a file</button>
          <button className="btn teal" onClick={() => input.current?.click()} aria-busy={busy} disabled={busy}><Icon i={UploadSimple} s={15} />{busy ? 'Reading…' : 'Choose file'}</button>
          <input ref={input} type="file" hidden accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
        </div>
      </div>

      {manual && (
        <div className="card g-panel row" style={{ marginTop: 12, gap: 18, alignItems: 'flex-end' }}>
          <label className="field">Multiple-choice questions<input className="input" type="number" min={1} max={200} value={manual.count} onChange={e => setManual({ ...manual, count: Math.max(0, Math.min(200, +e.target.value || 0)) })} style={{ width: 120 }} /></label>
          <div className="field">Choices<div className="seg">{[3, 4, 5].map(n => <button key={n} aria-pressed={manual.choices === n} onClick={() => setManual({ ...manual, choices: n })}>A–{'ABCDE'[n - 1]}</button>)}</div></div>
          <label className="field">True or false<input className="input" type="number" min={0} max={100} value={manual.tf} onChange={e => setManual({ ...manual, tf: Math.max(0, Math.min(100, +e.target.value || 0)) })} style={{ width: 100 }} /></label>
          <button className="btn teal" onClick={startManual} disabled={!manual.count && !manual.tf}>Create</button>
        </div>
      )}

      {ready && !exams.length && <p className="muted" style={{ marginTop: 26, textAlign: 'center', fontSize: 13 }}>Your exams will show here.</p>}
      <div className="g-list">
        {exams.map((e, i) => {
          const pct = e.exam.gradable ? Object.keys(e.key).length / e.exam.gradable : 0;
          return (
            <Link key={e.id} href={`/grade/exam/?id=${e.id}`} className="g-card" style={{ animationDelay: `${i * 40}ms` }}>
              <h3>{e.title}</h3>
              <div className="meta">
                <span className="badge">{e.exam.gradable} items</span>
                <span className="badge">A–{'ABCDEFGH'[Math.max(1, e.exam.maxChoices) - 1]}</span>
                <span className={`badge ${pct >= 1 ? 'teal' : pct > 0 ? 'yellow' : 'grey'}`}>{pct >= 1 ? 'Key ready' : `${Math.round(pct * 100)}% keyed`}</span>
              </div>
              <div className="g-mini" aria-hidden><i style={{ width: `${Math.round(pct * 100)}%` }} /></div>
              <span className="muted" style={{ fontSize: 12 }}>{e.subtitle || e.fileName || 'Made by hand'} · {new Date(e.updated).toLocaleDateString()}</span>
              <button className="btn ghost icon xs x" aria-label="Remove exam" onClick={ev => { ev.preventDefault(); remove(e); }}><Icon i={Trash} s={14} /></button>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
