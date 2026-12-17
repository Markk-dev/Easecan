'use client';
/* One exam: Key → Sheet → Scan → Results. The id comes from the address (?id=…) so the page works as a static export. */
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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

/** The exam's title, editable in place. It wraps and grows instead of cutting a long title off on a phone. */
function TitleField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [value]);
  return (
    <textarea ref={ref} className="g-title" rows={1} value={value} aria-label="Exam title" spellCheck={false}
      onChange={ev => onChange(ev.target.value.replace(/\s*\n\s*/g, ' '))}
      onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } }} />
  );
}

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
        <TitleField value={e.title} onChange={title => set(x => ({ ...x, title, updated: Date.now() }))} />
      </div>
      <div className="row" style={{ gap: 6, marginBottom: 6 }}>
        <span className="badge">{e.exam.gradable} on the sheet</span>
        {e.exam.questions.length > e.exam.gradable && <span className="badge grey">{e.exam.questions.length - e.exam.gradable} written (not on sheet)</span>}
        <span className={`badge ${keyed === e.exam.gradable ? 'teal' : 'yellow'}`}>{keyed} keyed</span>
        <span className="badge">{papers.length} paper{papers.length === 1 ? '' : 's'}</span>
        {e.fileName && <span className="faint" style={{ fontSize: 12 }}>from {e.fileName}</span>}
      </div>
      {e.exam.warnings.length > 0 && cur === 'key' && <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>{e.exam.warnings.join(' ')}</p>}
      <div className="g-tabs">
        <div className="seg" role="tablist">
          {TABS.map(t => <button key={t.id} role="tab" aria-selected={cur === t.id} aria-pressed={cur === t.id} onClick={() => { setTab(t.id); if (window.scrollY > 0) window.scrollTo({ top: 0 }); }}><Icon i={t.icon} s={14} w={cur === t.id ? 'fill' : 'regular'} />{t.label}</button>)}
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
