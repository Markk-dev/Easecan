'use client';
/* One exam: Key → Sheet → Scan → Results. The id comes from the address (?id=…) so the page works as a static export. */
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ChartBar, Key, Printer, Scan } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { usePersistent } from '@/lib/store';
import { GKEYS, GradeExam, Paper } from '@/lib/omr/store';
import { toast } from '@/lib/toast';
import KeyTab from '@/components/grade/KeyTab';
import SheetTab from '@/components/grade/SheetTab';
import ScanTab from '@/components/grade/ScanTab';
import ResultsTab from '@/components/grade/ResultsTab';
import PaperView from '@/components/grade/PaperView';
import '@/components/grade/grade.css';

type Tab = 'key' | 'sheet' | 'scan' | 'results';
const TABS: { id: Tab; label: string; icon: typeof Key }[] = [
  { id: 'key', label: 'Answer key', icon: Key }, { id: 'sheet', label: 'Answer sheet', icon: Printer },
  { id: 'scan', label: 'Scan', icon: Scan }, { id: 'results', label: 'Results', icon: ChartBar },
];

function ExamPage() {
  const id = useSearchParams().get('id') || '';
  const [exams, setExams, ready] = usePersistent<GradeExam[]>(GKEYS.exams, []);
  const [papers, setPapers] = usePersistent<Paper[]>(GKEYS.papers(id), []);
  const e = exams.find(x => x.id === id);
  const [tab, setTab] = useState<Tab | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const set = useCallback((f: (e: GradeExam) => GradeExam) => setExams(list => list.map(x => (x.id === id ? f(x) : x))), [id, setExams]);
  const keyed = e ? e.exam.questions.filter(q => q.kind !== 'open' && e.key[q.n]?.length).length : 0;
  // open on the key while it is unfinished, otherwise on scanning; decided once, so finishing the key does not jump tabs
  useEffect(() => { if (ready && e && !tab) setTab(keyed < e.exam.gradable ? 'key' : 'scan'); }, [ready, e, tab, keyed]);
  const cur: Tab = tab || 'key';
  const paper = useMemo(() => papers.find(p => p.id === viewing) || null, [papers, viewing]);

  if (!ready) return null;
  if (!e) return (
    <div className="wrap g-page" style={{ textAlign: 'center' }}>
      <p className="muted">This exam is not on this device.</p>
      <Link className="btn" href="/grade/"><Icon i={ArrowLeft} s={15} />All exams</Link>
    </div>
  );
  return (
    <div className="wrap g-page">
      <Link href="/grade/" className="btn ghost sm" style={{ marginLeft: -10 }}><Icon i={ArrowLeft} s={14} />All exams</Link>
      <div style={{ margin: '6px 0 2px' }}>
        <input className="g-title" value={e.title} onChange={ev => set(x => ({ ...x, title: ev.target.value, updated: Date.now() }))} aria-label="Exam title" />
      </div>
      <div className="row" style={{ gap: 6, marginBottom: 6 }}>
        <span className="badge">{e.exam.gradable} on the sheet</span>
        {e.exam.questions.length > e.exam.gradable && <span className="badge grey">{e.exam.questions.length - e.exam.gradable} written (not on sheet)</span>}
        <span className={`badge ${keyed === e.exam.gradable ? 'teal' : 'yellow'}`}>{keyed} keyed</span>
        <span className="badge">{papers.length} papers</span>
        {e.fileName && <span className="faint" style={{ fontSize: 12 }}>from {e.fileName}</span>}
      </div>
      {e.exam.warnings.length > 0 && cur === 'key' && <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>{e.exam.warnings.join(' ')}</p>}
      <div className="g-tabs">
        <div className="seg" role="tablist">
          {TABS.map(t => <button key={t.id} role="tab" aria-selected={cur === t.id} aria-pressed={cur === t.id} onClick={() => setTab(t.id)}><Icon i={t.icon} s={14} />{t.label}</button>)}
        </div>
      </div>
      <div key={cur}>
        {cur === 'key' && <KeyTab e={e} set={set} />}
        {cur === 'sheet' && <SheetTab e={e} set={set} />}
        {cur === 'scan' && <ScanTab e={e} papers={papers} setPapers={setPapers} review={pid => { setViewing(pid); }} />}
        {cur === 'results' && <ResultsTab e={e} set={set} papers={papers} open={setViewing} />}
      </div>
      {paper && (
        <PaperView e={e} p={paper} onClose={() => setViewing(null)}
          onChange={p => setPapers(list => list.map(x => (x.id === p.id ? p : x)))}
          onDelete={() => { const old = paper; setPapers(list => list.filter(x => x.id !== old.id)); setViewing(null); toast('Paper deleted', { action: { label: 'Undo', run: () => setPapers(l => [old, ...l]) } }); }} />
      )}
    </div>
  );
}
export default function Page() { return <Suspense fallback={null}><ExamPage /></Suspense>; }
