'use client';
/* One exam: Key → Sheet → Scan → Results. The id comes from the address (?id=…) so the page works as a static export.
   Its four sections sit in the top bar on a tablet or computer and in the bottom dock on a phone. */
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ChartBar, FolderSimple, Key, Printer, Scan } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { usePersistent } from '@/lib/store';
import { Folder, GKEYS, GradeExam, Paper, uid } from '@/lib/omr/store';
import { shortFile, toast } from '@/lib/toast';
import KeyTab from '@/components/grade/KeyTab';
import SheetTab from '@/components/grade/SheetTab';
import ScanTab from '@/components/grade/ScanTab';
import ResultsTab from '@/components/grade/ResultsTab';
import PaperView from '@/components/grade/PaperView';
import { FolderPicker, folderName, inFolder } from '@/components/grade/Folders';

type Tab = 'key' | 'sheet' | 'scan' | 'results';
const TABS: { id: Tab; label: string; short: string; icon: typeof Key }[] = [
  { id: 'key', label: 'Answer key', short: 'Key', icon: Key }, { id: 'sheet', label: 'Answer sheet', short: 'Sheet', icon: Printer },
  { id: 'scan', label: 'Scan', short: 'Scan', icon: Scan }, { id: 'results', label: 'Results', short: 'Results', icon: ChartBar },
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
  const [folders, setFolders] = usePersistent<Folder[]>(GKEYS.folders, []);
  const [papers, setPapers] = usePersistent<Paper[]>(GKEYS.papers(id), []);
  const e = exams.find(x => x.id === id);
  const [tab, setTab] = useState<Tab | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById('nav-sections')), []);
  const set = useCallback((f: (e: GradeExam) => GradeExam) => setExams(list => list.map(x => (x.id === id ? f(x) : x))), [id, setExams]);
  const keyed = e ? e.exam.questions.filter(q => q.kind !== 'open' && e.key[q.n]?.length).length : 0;
  // open on the key while it is unfinished, otherwise on scanning; decided once, so finishing the key does not jump tabs
  useEffect(() => { if (ready && e && !tab) setTab(keyed < e.exam.gradable ? 'key' : 'scan'); }, [ready, e, tab, keyed]);
  const cur: Tab = tab || 'key';
  const paper = useMemo(() => papers.find(p => p.id === viewing) || null, [papers, viewing]);
  const counts = useMemo(() => { const c: Record<string, number> = {}; exams.forEach(x => { const f = inFolder(folders, x.folder); c[f] = (c[f] || 0) + 1; }); return c; }, [exams, folders]);
  const go = (t: Tab) => { setTab(t); if (window.scrollY > 0) window.scrollTo({ top: 0 }); };

  if (!ready) return null;
  if (!e) return (
    <div className="wrap g-page" style={{ textAlign: 'center' }}>
      <p className="muted">This exam is not on this device.</p>
      <Link className="btn" href="/grade/"><Icon i={ArrowLeft} s={15} />All exams</Link>
    </div>
  );
  const f = inFolder(folders, e.folder);
  const tabs = (cls: string, small: boolean) => TABS.map(t => (
    <button key={t.id} role="tab" className={cls} aria-selected={cur === t.id} aria-pressed={cur === t.id} onClick={() => go(t.id)}>
      <Icon i={t.icon} s={small ? 20 : 15} w={cur === t.id ? 'fill' : 'regular'} /><span>{small ? t.short : t.label}</span>
    </button>
  ));
  return (
    <div className="wrap g-page g-exam">
      {slot && createPortal(<div className="nav-seg" role="tablist" aria-label="Exam sections">{tabs('nav-seg-btn', false)}</div>, slot)}
      <nav className="dock exam-dock" role="tablist" aria-label="Exam sections">{tabs('dock-link', true)}</nav>

      <Link href="/grade/" className="btn ghost sm" style={{ marginLeft: -10 }}><Icon i={ArrowLeft} s={14} />All exams</Link>
      <div style={{ margin: '6px 0 4px' }}>
        <TitleField value={e.title} onChange={title => set(x => ({ ...x, title, updated: Date.now() }))} />
      </div>
      <div className="g-meta">
        <button className="g-meta-folder" onClick={() => setMoving(true)} title="Move to a folder"><Icon i={FolderSimple} s={14} w={f ? 'fill' : 'regular'} />{f ? folderName(folders, f) : 'No folder'}</button>
        <span className="g-meta-facts">
          <span>{e.exam.gradable} on the sheet</span>
          {e.exam.questions.length > e.exam.gradable && <span>{e.exam.questions.length - e.exam.gradable} written, not on the sheet</span>}
          <span className={keyed < e.exam.gradable ? 'g-meta-warn' : ''}>{keyed} of {e.exam.gradable} keyed</span>
          <span>{papers.length} paper{papers.length === 1 ? '' : 's'}</span>
          {e.fileName && <span className="faint g-meta-file">from {shortFile(e.fileName, 40)}</span>}
        </span>
      </div>
      {e.exam.warnings.length > 0 && cur === 'key' && <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>{e.exam.warnings.join(' ')}</p>}

      <div key={cur} className="g-section">
        {cur === 'key' && <KeyTab e={e} set={set} />}
        {cur === 'sheet' && <SheetTab e={e} set={set} />}
        {cur === 'scan' && <ScanTab e={e} papers={papers} setPapers={setPapers} review={pid => { setViewing(pid); }} />}
        {cur === 'results' && <ResultsTab e={e} set={set} papers={papers} open={setViewing} />}
      </div>
      <PaperView e={e} p={paper} onClose={() => setViewing(null)}
        onChange={p => setPapers(list => list.map(x => (x.id === p.id ? p : x)))}
        onDelete={() => { if (!paper) return; const old = paper; setPapers(list => list.filter(x => x.id !== old.id)); setViewing(null); toast('Paper deleted', { action: { label: 'Undo', run: () => setPapers(l => [old, ...l]) } }); }} />
      <FolderPicker open={moving} onClose={() => setMoving(false)} title="Move to a folder" description={shortFile(e.title, 60)}
        folders={folders} counts={counts} value={f}
        onAdd={name => { const nf: Folder = { id: uid(), name, created: Date.now() }; setFolders(l => [...l, nf].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))); return nf.id; }}
        onPick={fid => { set(x => ({ ...x, folder: fid || undefined, updated: Date.now() })); setMoving(false); }} />
    </div>
  );
}
export default function Page() { return <Suspense fallback={null}><ExamPage /></Suspense>; }
