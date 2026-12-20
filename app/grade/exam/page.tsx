'use client';
/* One exam: Key → Sheet → Scan → Results. The id comes from the address (?id=…) so the page works as a static export.
   Its four sections sit in the top bar on a tablet or computer and in the bottom dock on a phone. */
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Ico, { IcoName } from '@/components/icons';
import { usePersistent } from '@/lib/store';
import { Folder, GKEYS, GradeExam, HEAD_MAX, Paper, scorePaper, uid } from '@/lib/omr/store';
import { useHostSync } from '@/lib/omr/sync';
import { shortFile, toast } from '@/lib/toast';
import KeyTab from '@/components/grade/KeyTab';
import SheetTab from '@/components/grade/SheetTab';
import ScanTab from '@/components/grade/ScanTab';
import ResultsTab from '@/components/grade/ResultsTab';
import PaperView from '@/components/grade/PaperView';
import { FolderPicker, folderName, inFolder } from '@/components/grade/Folders';
import LeaveGuard from '@/components/grade/LeaveGuard';
import { DeletePaperConfirm } from '@/components/grade/SwipeDelete';

type Tab = 'key' | 'sheet' | 'scan' | 'results';
const TABS: { id: Tab; label: string; short: string; icon: IcoName }[] = [
  { id: 'key', label: 'Answer key', short: 'Key', icon: 'key' }, { id: 'sheet', label: 'Answer sheet', short: 'Sheet', icon: 'sheet' },
  { id: 'scan', label: 'Scan', short: 'Scan', icon: 'scan' }, { id: 'results', label: 'Results', short: 'Results', icon: 'chart' },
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
    <textarea ref={ref} className="g-title" rows={1} value={value} aria-label="Exam title" spellCheck={false} maxLength={Math.max(HEAD_MAX, value.length)}
      onChange={ev => onChange(ev.target.value.replace(/\s*\n\s*/g, ' '))}
      onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } }} />
  );
}

function ExamPage() {
  const id = useSearchParams().get('id') || '';
  const [exams, setExams, ready] = usePersistent<GradeExam[]>(GKEYS.exams, []);
  const [folders, setFolders] = usePersistent<Folder[]>(GKEYS.folders, []);
  const [papers, setPapers, papersReady] = usePersistent<Paper[]>(GKEYS.papers(id), []);
  const e = exams.find(x => x.id === id);
  const eRef = useRef(e); eRef.current = e;
  const [tab, setTab] = useState<Tab | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Paper | null>(null);
  const [moving, setMoving] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById('nav-sections')), []);
  const set = useCallback((f: (e: GradeExam) => GradeExam) => setExams(list => list.map(x => (x.id === id ? f(x) : x))), [id, setExams]);
  const onSyncedPaper = useCallback((incoming: Paper) => {
    const curExam = eRef.current;
    const overrides = incoming.overrides || {};
    const scored = curExam ? scorePaper(curExam, incoming.answers, overrides) : { score: incoming.score, total: incoming.total, flags: incoming.flags };
    const next: Paper = { ...incoming, overrides, ...scored };
    let added = false;
    setPapers(list => {
      if (list.some(x => x.id === next.id)) return list;
      added = true;
      return [next, ...list];
    });
    if (added) {
      toast(scored.total ? `Synced · ${scored.score} of ${scored.total}` : 'Paper synced', {
        body: scored.flags ? `${scored.flags} to check` : 'Received from linked phone',
        action: { label: 'Review', run: () => setViewing(next.id) },
      });
    }
  }, [setPapers]);
  const onSyncedRemove = useCallback((paperId: string) => {
    setPapers(list => list.filter(x => x.id !== paperId));
    setViewing(v => (v === paperId ? null : v));
  }, [setPapers]);
  const onSyncedName = useCallback((paperId: string, name: string) => setPapers(list => list.map(x => (x.id === paperId ? { ...x, name } : x))), [setPapers]);
  const sync = useHostSync(e, papers, onSyncedPaper, onSyncedRemove, onSyncedName);
  // a phone that typed the code waits for the teacher, wherever on the exam they are
  const asking = sync.asking; const allowRef = useRef(sync.allow); allowRef.current = sync.allow;
  useEffect(() => {
    if (asking) toast(`${asking} wants to link`, { body: 'It typed this laptop’s code.', action: { label: 'Allow', run: () => allowRef.current() } });
  }, [asking]);
  const keyed = e ? e.exam.questions.filter(q => q.kind !== 'open' && e.key[q.n]?.length).length : 0;
  // open on the key, to check it (a key read from a file included), until papers are scanned and every item is keyed;
  // then on Scan. Decided once
  useEffect(() => {
    if (ready && papersReady && e && !tab) setTab(keyed === e.exam.gradable && papers.length > 0 ? 'scan' : 'key');
  }, [ready, papersReady, e, tab, keyed, papers.length]);
  const cur: Tab = tab || 'key';
  const paper = useMemo(() => papers.find(p => p.id === viewing) || null, [papers, viewing]);
  const counts = useMemo(() => { const c: Record<string, number> = {}; exams.forEach(x => { const f = inFolder(folders, x.folder); c[f] = (c[f] || 0) + 1; }); return c; }, [exams, folders]);
  const go = useCallback((t: Tab) => { setTab(t); if (window.scrollY > 0) window.scrollTo({ top: 0 }); }, []);

  if (!ready || !papersReady) return null;
  if (!e) return (
    <div className="wrap g-page" style={{ textAlign: 'center' }}>
      <p className="muted">This exam is not on this device.</p>
      <Link className="btn" href="/grade/"><Ico n="left" s={18} />Exams</Link>
    </div>
  );
  const f = inFolder(folders, e.folder);
  const tabs = (cls: string, dock: boolean) => TABS.map(t => (
    <button key={t.id} role="tab" className={cls} aria-selected={cur === t.id} onClick={() => go(t.id)}>
      {dock ? <><Ico n={t.icon} s={22} /><span>{t.short}</span></> : <><span className="l-long">{t.label}</span><span className="l-short">{t.short}</span></>}
    </button>
  ));
  const left = e.exam.gradable - keyed;
  return (
    <div className="wrap g-page g-exam">
      {slot && createPortal(<div className="nav-seg" role="tablist" aria-label="Exam sections">{tabs('nav-seg-btn', false)}</div>, slot)}
      <nav className="dock exam-dock" role="tablist" aria-label="Exam sections">{tabs('dock-link', true)}</nav>

      <header className="g-exam-head">
        <Link href="/grade/" className="g-back"><Ico n="left" s={18} />Exams</Link>
        <TitleField value={e.title} onChange={title => set(x => ({ ...x, title, updated: Date.now() }))} />
        <div className="g-meta">
          <button className="g-meta-folder" onClick={() => setMoving(true)} data-tip="Move to a folder"><Ico n="folder" s={17} />{f ? folderName(folders, f) : 'No folder'}</button>
          <span className="g-meta-facts">
            <span>{e.exam.gradable} items</span>
            <span>{papers.length} paper{papers.length === 1 ? '' : 's'}</span>
            {left > 0 && cur !== 'key' && <button className="g-due" onClick={() => go('key')}>{left} not keyed</button>}
          </span>
          {/* the Scan tab says it itself, over its card: one badge, never two */}
          {sync.state === 'connected' && cur !== 'scan' && (
            <button type="button" className="g-live" onClick={() => go('scan')} data-tip="Manage the linked phone">
              <i aria-hidden />{sync.device} linked
            </button>
          )}
        </div>
      </header>
      {e.exam.warnings.length > 0 && cur === 'key' && <p className="g-warn">{e.exam.warnings.join(' ')}</p>}

      <div key={cur} className="g-section">
        {cur === 'key' && <KeyTab e={e} set={set} onDone={() => go('sheet')} />}
        {cur === 'sheet' && <SheetTab e={e} set={set} />}
        {cur === 'scan' && <ScanTab e={e} papers={papers} setPapers={setPapers} review={pid => { setViewing(pid); }} onDelete={setDeleting} toResults={() => go('results')} sync={sync} />}
        {cur === 'results' && <ResultsTab e={e} set={set} papers={papers} open={setViewing} onDelete={setDeleting} />}
      </div>
      <PaperView e={e} p={paper} onClose={() => setViewing(null)}
        onChange={p => setPapers(list => list.map(x => (x.id === p.id ? p : x)))}
        onDelete={() => { if (paper) setDeleting(paper); }} />
      <DeletePaperConfirm
        open={!!deleting}
        summary={deleting ? (() => {
          const s = scorePaper(e, deleting.answers, deleting.overrides);
          return `${deleting.name || 'Unnamed paper'}${s.total ? ` · ${s.score} of ${s.total}` : ''}`;
        })() : undefined}
        body="This removes the graded paper from this exam’s results. You can still tap Undo right after deleting."
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          const old = deleting;
          setDeleting(null);
          setPapers(list => list.filter(x => x.id !== old.id));
          setViewing(v => (v === old.id ? null : v));
          toast('Paper deleted', { action: { label: 'Undo', run: () => setPapers(l => [old, ...l]) } });
        }}
      />
      <FolderPicker open={moving} onClose={() => setMoving(false)} title="Move to a folder" description={shortFile(e.title, 60)}
        folders={folders} counts={counts} value={f}
        onAdd={name => { const nf: Folder = { id: uid(), name, created: Date.now() }; setFolders(l => [...l, nf].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))); return nf.id; }}
        onPick={fid => { set(x => ({ ...x, folder: fid || undefined, updated: Date.now() })); setMoving(false); }} />
      {/* the phone link lives on this page: leaving it (not moving between its tabs) cuts the link, so it asks first */}
      <LeaveGuard active={sync.state === 'connected'} title="Disconnect the phone?" leave="Disconnect and leave"
        body={`Leaving this exam cuts the link with ${sync.device || 'the phone'}. Papers already scanned stay saved here.`} onLeave={sync.stop} />
    </div>
  );
}
export default function Page() { return <Suspense fallback={null}><ExamPage /></Suspense>; }
