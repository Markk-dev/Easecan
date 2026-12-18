'use client';
/* Exams: the teacher's exams, in folders they name (a school year, a term, a class). Add an exam from its Word file
   (drop it anywhere on the page) or set a blank one up by hand, then open it to key, print, scan and review. */
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Ico from '@/components/icons';
import { usePersistent } from '@/lib/store';
import { blankExam, QKind, readExamDocx } from '@/lib/omr/exam';
import { Folder, GKEYS, GradeExam, newExam, uid } from '@/lib/omr/store';
import { shortFile, toast } from '@/lib/toast';
import Panel from '@/components/grade/Panel';
import { ALL, FolderPicker, FolderRows, folderName, inFolder, LOOSE, NewFolder } from '@/components/grade/Folders';

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const VIEW = 'grade:view'; // the folder last open, kept on this device

export default function GradeHome() {
  const router = useRouter();
  const [exams, setExams, ready] = usePersistent<GradeExam[]>(GKEYS.exams, []);
  const [folders, setFolders] = usePersistent<Folder[]>(GKEYS.folders, []);
  const [view, setViewState] = useState<string>(ALL);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<{ count: number; choices: number; tf: number } | null>(null);
  const [picking, setPicking] = useState(false); // the folder drawer (phone)
  const [moving, setMoving] = useState<GradeExam | null>(null);
  const [renaming, setRenaming] = useState<Folder | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { const v = localStorage.getItem(VIEW); if (v !== null) setViewState(v); }, []);
  const setView = (v: string) => { setViewState(v); localStorage.setItem(VIEW, v); };
  const cur = view === ALL ? ALL : inFolder(folders, view) === view ? view : view === LOOSE ? LOOSE : ALL;
  const counts = useMemo(() => { const c: Record<string, number> = {}; exams.forEach(e => { const f = inFolder(folders, e.folder); c[f] = (c[f] || 0) + 1; }); return c; }, [exams, folders]);
  const shown = cur === ALL ? exams : exams.filter(e => inFolder(folders, e.folder) === cur);
  const target = cur === ALL || cur === LOOSE ? undefined : cur; // where a new exam goes

  const addFolder = (name: string) => {
    const f: Folder = { id: uid(), name, created: Date.now() };
    setFolders(l => [...l, f].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })));
    return f.id;
  };
  const deleteFolder = (f: Folder) => {
    const inIt = exams.filter(e => e.folder === f.id).map(e => e.id);
    setFolders(l => l.filter(x => x.id !== f.id));
    setExams(l => l.map(e => (e.folder === f.id ? { ...e, folder: undefined } : e)));
    setView(ALL); setRenaming(null);
    toast('Folder deleted', {
      body: inIt.length ? `Its ${inIt.length} exam${inIt.length > 1 ? 's are' : ' is'} now in no folder.` : f.name,
      action: { label: 'Undo', run: () => { setFolders(l => [...l, f]); setExams(l => l.map(e => (inIt.includes(e.id) ? { ...e, folder: f.id } : e))); } },
    });
  };
  const move = (e: GradeExam, folder: string) => {
    setExams(l => l.map(x => (x.id === e.id ? { ...x, folder: folder || undefined, updated: Date.now() } : x)));
    setMoving(null); toast.success(folder ? `Moved to ${folderName(folders, folder)}` : 'Taken out of its folder', shortFile(e.title, 40));
  };

  const open = (e: GradeExam) => { setExams(p => [e, ...p.filter(x => x.id !== e.id)]); router.push(`/grade/exam/?id=${e.id}`); };
  const importFile = async (f: File) => {
    if (!/\.docx$/i.test(f.name) && f.type !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      toast.warn(/\.doc$/i.test(f.name) ? 'Old .doc file' : 'Not a Word file', /\.doc$/i.test(f.name) ? 'Save it as .docx in Word, then add it.' : `${shortFile(f.name)} is not .docx`); return;
    }
    setBusy(true);
    try {
      const ex = await readExamDocx(await f.arrayBuffer(), xml, f.name);
      if (!ex.gradable) { toast.warn('No questions with choices', `${shortFile(f.name)} has no numbered multiple-choice items.`); return; }
      const e = newExam(ex, f.name, target);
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
    open(newExam(blankExam('Untitled exam', parts.filter(p => p.count > 0)), undefined, target));
  };
  const curFolder = folders.find(f => f.id === cur) || null;
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <div className="wrap g-page" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={e => { if (!e.relatedTarget || !(e.currentTarget as Node).contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) importFile(f); }}>
      <header className="g-top">
        <h1>Exams</h1>
        <div className="g-top-acts">
          <button className="btn ghost" onClick={() => setManual(m => (m ? null : { count: 50, choices: 4, tf: 0 }))} aria-expanded={!!manual}>Blank exam</button>
          <button className="btn primary" onClick={() => input.current?.click()} aria-busy={busy} disabled={busy}>{!busy && <Ico n="upload" s={18} />}{busy ? 'Reading…' : 'Add exam'}</button>
          <input ref={input} type="file" hidden accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
        </div>
      </header>
      <Link href="/grade/link/" className="g-linkphone"><Ico n="phone" s={19} /><span><b>Scanning for a laptop?</b> Link this phone with its code</span><Ico n="right" s={17} /></Link>

      <div className="g-lib">
        <aside className="g-folders" aria-label="Folders">
          <FolderRows folders={folders} counts={counts} value={cur} onPick={setView} all={exams.length} />
          <NewFolder onAdd={name => setView(addFolder(name))} />
        </aside>

        <section className="g-lib-main">
          <div className="g-lib-bar">
            <button className="g-folder-btn" onClick={() => setPicking(true)} aria-haspopup="dialog">
              <Ico n={cur === ALL ? 'stack' : 'folder'} s={18} /><span>{folderName(folders, cur)}</span><Ico n="chevronDown" s={16} />
            </button>
            <h2 className="g-lib-title">{folderName(folders, cur)}</h2>
            <span className="g-lib-count">{shown.length} exam{shown.length === 1 ? '' : 's'}</span>
            {curFolder && <button className="btn ghost sm g-rename" onClick={() => setRenaming(curFolder)}><Ico n="pencil" s={16} />Rename</button>}
          </div>

          {manual && (
            <div className="card g-panel g-manual">
              <label className="field">Questions<input className="input" type="number" min={1} max={200} value={manual.count} onChange={e => setManual({ ...manual, count: Math.max(0, Math.min(200, +e.target.value || 0)) })} /></label>
              <div className="field">Choices<div className="seg">{[3, 4, 5].map(n => <button key={n} aria-pressed={manual.choices === n} onClick={() => setManual({ ...manual, choices: n })}>A–{'ABCDE'[n - 1]}</button>)}</div></div>
              <label className="field">True or false<input className="input" type="number" min={0} max={100} value={manual.tf} onChange={e => setManual({ ...manual, tf: Math.max(0, Math.min(100, +e.target.value || 0)) })} /></label>
              <button className="btn primary" onClick={startManual} disabled={!manual.count && !manual.tf}>Create</button>
            </div>
          )}

          {ready && !shown.length && (
            <button type="button" className="g-drop" data-over={over} onClick={() => input.current?.click()}>
              <Ico n="doc" s={30} />
              <b>{cur === ALL ? 'Drop your exam here' : 'Nothing in this folder yet'}</b>
              <span>A Word file (.docx). Highlighted, bold or underlined choices become the key.</span>
            </button>
          )}
          <div className="g-list">
            {shown.map((e, i) => {
              const left = e.exam.gradable - Object.keys(e.key).length;
              const f = inFolder(folders, e.folder);
              return (
                <article key={e.id} className="g-card" style={{ animationDelay: `${i * 40}ms` }}>
                  <div className="g-card-head">
                    <h3><Link href={`/grade/exam/?id=${e.id}`}>{e.title}</Link></h3>
                    <div className="g-card-acts">
                      <button className="btn ghost icon sm" aria-label={`Move ${e.title} to a folder`} title="Move to a folder" onClick={() => setMoving(e)}><Ico n="folder" s={17} /></button>
                      <button className="btn ghost icon sm" aria-label={`Remove ${e.title}`} title="Remove" onClick={() => remove(e)}><Ico n="trash" s={17} /></button>
                    </div>
                  </div>
                  {e.subtitle && <p className="g-card-sub">{e.subtitle}</p>}
                  <div className="g-card-foot">
                    <span>{e.exam.gradable} items{left > 0 && <> · <b className="g-due">{left} not keyed</b></>}</span>
                    <span>{cur === ALL && f ? `${folderName(folders, f)} · ` : ''}{day(e.updated)}</span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
      {over && <div className="g-dropping" aria-hidden><span><Ico n="doc" s={28} />Drop to add this exam</span></div>}

      <FolderPicker open={picking} onClose={() => setPicking(false)} title="Folders"
        folders={folders} counts={counts} value={cur} all={exams.length} onAdd={addFolder}
        onPick={id => { setView(id); setPicking(false); }}
        footer={curFolder ? <button className="btn ghost" onClick={() => { setPicking(false); setRenaming(curFolder); }}><Ico n="pencil" s={17} />Rename {curFolder.name}</button> : undefined} />
      <FolderPicker open={!!moving} onClose={() => setMoving(null)} title="Move to a folder" description={moving ? shortFile(moving.title, 60) : ''}
        folders={folders} counts={counts} value={moving ? inFolder(folders, moving.folder) : LOOSE} onAdd={addFolder}
        onPick={id => moving && move(moving, id)} />
      <RenameFolder folder={renaming} onClose={() => setRenaming(null)} onDelete={deleteFolder}
        onRename={(f, name) => { setFolders(l => l.map(x => (x.id === f.id ? { ...x, name } : x))); setRenaming(null); }} />
    </div>
  );
}


function RenameFolder({ folder, onClose, onRename, onDelete }: { folder: Folder | null; onClose: () => void; onRename: (f: Folder, name: string) => void; onDelete: (f: Folder) => void }) {
  const [name, setName] = useState('');
  useEffect(() => { if (folder) setName(folder.name); }, [folder]);
  return (
    <Panel open={!!folder} onClose={onClose} title="Folder" description="Deleting it keeps its exams." width={400}
      footer={folder ? <button className="btn ghost danger" onClick={() => onDelete(folder)}><Ico n="trash" s={17} />Delete folder</button> : undefined}>
      {folder && (
        <form className="stack" style={{ gap: 12 }} onSubmit={ev => { ev.preventDefault(); const n = name.trim(); if (n) onRename(folder, n); }}>
          <label className="field">Name<input className="input" value={name} onChange={ev => setName(ev.target.value)} maxLength={60} /></label>
          <button className="btn primary" type="submit" disabled={!name.trim() || name.trim() === folder.name}>Save</button>
        </form>
      )}
    </Panel>
  );
}
