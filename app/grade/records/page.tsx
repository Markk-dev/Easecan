'use client';
/* Records: the class record of a folder. One row a student, one column an exam, the student's average at the end and
   the class average at the foot, the way a teacher's record book is kept. Students are matched by the name on their
   papers, and everyone on an exam's class list shows, so a missing paper shows as a gap. It downloads as one
   spreadsheet. A backup file of everything (and, later, Google Drive) sits behind the Backup button. */
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { get, set as idbSet } from 'idb-keyval';
import Ico from '@/components/icons';
import { usePersistent } from '@/lib/store';
import { examStats, Folder, GKEYS, GradeExam, Paper, rosterNames } from '@/lib/omr/store';
import { toast } from '@/lib/toast';
import Panel from '@/components/grade/Panel';
import { ALL, FolderRows, folderName, inFolder, LOOSE } from '@/components/grade/Folders';

interface Backup { app: 'easecan'; version: 1; at: number; folders: Folder[]; exams: GradeExam[]; papers: Record<string, Paper[]> }
interface Cell { score: number; total: number; pass: boolean }
interface Student { key: string; name: string; cells: Record<string, Cell>; named: boolean }

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const pct = (v: number) => `${Math.round(v * 100)}%`;
function download(name: string, body: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Records() {
  const [exams, setExams, ready] = usePersistent<GradeExam[]>(GKEYS.exams, []);
  const [folders, setFolders] = usePersistent<Folder[]>(GKEYS.folders, []);
  const [papers, setPapers] = useState<Record<string, Paper[]>>({});
  const [view, setView] = useState<string>(ALL);
  const [reload, setReload] = useState(0);
  const [picking, setPicking] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // the exam names follow the page down: the header row is moved to sit just under the top bar while the table passes
  // under it, and stops before the class average (see .rec-table in grade.css)
  const table = useRef<HTMLTableElement>(null);
  useEffect(() => {
    let raf = 0;
    const place = () => {
      raf = 0; const t = table.current; if (!t) return;
      const head = t.tHead, foot = t.tFoot; if (!head) return;
      const bar = document.querySelector('.nav')?.getBoundingClientRect().bottom ?? 0;
      const box = t.getBoundingClientRect(); const room = box.height - head.offsetHeight - (foot?.offsetHeight ?? 0);
      const lift = Math.max(0, Math.min(room, bar - box.top));
      t.style.setProperty('--lift', `${lift}px`); t.toggleAttribute('data-lifted', lift > 0);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(place); };
    ask(); window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask);
    const ro = new ResizeObserver(ask); if (table.current) ro.observe(table.current);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask); ro.disconnect(); };
  });

  useEffect(() => { const v = localStorage.getItem('grade:view'); if (v !== null) setView(v); }, []);
  useEffect(() => {
    if (!ready) return; let alive = true;
    Promise.all(exams.map(e => get(GKEYS.papers(e.id)).then(v => [e.id, (v as Paper[]) || []] as const)))
      .then(list => { if (alive) setPapers(Object.fromEntries(list)); });
    return () => { alive = false; };
  }, [ready, exams, reload]);

  const cur = view === ALL || view === LOOSE || folders.some(f => f.id === view) ? view : ALL;
  const pick = (id: string) => { setView(id); localStorage.setItem('grade:view', id); setPicking(false); };
  const counts = useMemo(() => { const c: Record<string, number> = {}; exams.forEach(e => { const f = inFolder(folders, e.folder); c[f] = (c[f] || 0) + 1; }); return c; }, [exams, folders]);

  // the record: exams in the order they were made, students by name
  const rec = useMemo(() => {
    const cols = exams.filter(e => cur === ALL || inFolder(folders, e.folder) === cur).sort((a, b) => a.created - b.created)
      .map(e => ({ e, st: examStats(e, papers[e.id] || []) }));
    const people = new Map<string, Student>(); const loose: Student[] = [];
    const person = (name: string) => {
      const k = norm(name); let s = people.get(k);
      if (!s) { s = { key: k, name: name.trim(), cells: {}, named: true }; people.set(k, s); }
      return s;
    };
    cols.forEach(({ e, st }) => {
      rosterNames(e).forEach(person);
      st.scored.forEach(r => {
        const cell = { score: r.score, total: r.total, pass: r.total > 0 && r.verdict !== 'fail' }; // flagged marks that decide it: not marked failed yet
        if (norm(r.p.name)) person(r.p.name).cells[e.id] = cell;
        else loose.push({ key: r.p.id, name: 'No name', cells: { [e.id]: cell }, named: false });
      });
    });
    const rows = [...[...people.values()].sort((a, b) => a.name.localeCompare(b.name)), ...loose];
    const mean = (s: Student) => { const c = Object.values(s.cells).filter(x => x.total); return c.length ? c.reduce((t, x) => t + x.score / x.total, 0) / c.length : null; };
    const all = cols.flatMap(({ st }) => (st.total ? st.scored : []));
    return {
      cols, rows: rows.map(s => ({ ...s, avg: mean(s) })),
      papers: cols.reduce((t, c) => t + c.st.scored.length, 0),
      avg: all.length ? all.reduce((t, r) => t + r.score / r.total, 0) / all.length : null,
      passed: cols.reduce((t, c) => t + c.st.passed, 0), scored: all.length,
    };
  }, [exams, folders, papers, cur]);

  const csv = () => {
    if (!rec.papers) { toast.warn('Nothing to download yet', 'Scan some papers first.'); return; }
    const head = ['Student', ...rec.cols.map(c => `${c.e.title} (of ${c.st.total})`), 'Average %'];
    const body = rec.rows.map(s => [s.name, ...rec.cols.map(c => s.cells[c.e.id]?.score ?? ''), s.avg === null ? '' : (s.avg * 100).toFixed(1)]);
    const foot = ['Class average', ...rec.cols.map(c => (c.st.scored.length && c.st.total ? c.st.avg.toFixed(1) : '')), rec.avg === null ? '' : (rec.avg * 100).toFixed(1)];
    const text = [head, ...body, foot].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    download(`Class record - ${folderName(folders, cur).replace(/[^\w\- ]+/g, '').trim() || 'all'}.csv`, '﻿' + text, 'text/csv');
  };
  const backup = async () => {
    const all: Record<string, Paper[]> = {};
    for (const e of exams) all[e.id] = ((await get(GKEYS.papers(e.id))) as Paper[]) || [];
    const b: Backup = { app: 'easecan', version: 1, at: Date.now(), folders, exams, papers: all };
    download(`Easecan backup ${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b), 'application/json');
    toast.success('Backup downloaded', `${exams.length} exam${exams.length === 1 ? '' : 's'}, ${Object.values(all).reduce((s, l) => s + l.length, 0)} papers`);
  };
  const restore = async (f: File) => {
    try {
      const b = JSON.parse(await f.text()) as Backup;
      if (b?.app !== 'easecan' || !Array.isArray(b.exams)) throw new Error('This is not an Easecan backup file.');
      let newExams = 0, newPapers = 0;
      const byId = new Map(exams.map(e => [e.id, e]));
      for (const e of b.exams) {
        const have = byId.get(e.id);
        if (!have) { byId.set(e.id, e); newExams++; } else if ((e.updated || 0) > (have.updated || 0)) byId.set(e.id, e);
        const mine = ((await get(GKEYS.papers(e.id))) as Paper[]) || []; const ids = new Set(mine.map(p => p.id));
        const add = (b.papers?.[e.id] || []).filter(p => !ids.has(p.id)); newPapers += add.length;
        if (add.length) await idbSet(GKEYS.papers(e.id), [...mine, ...add]);
      }
      const fIds = new Set(folders.map(x => x.id));
      setFolders(l => [...l, ...(b.folders || []).filter(x => !fIds.has(x.id))]);
      setExams([...byId.values()]);
      setReload(n => n + 1); setKeeping(false);
      toast.success('Backup restored', `${newExams} new exam${newExams === 1 ? '' : 's'}, ${newPapers} new paper${newPapers === 1 ? '' : 's'}`);
    } catch (err) { toast.error('Could not restore', (err as Error).message); }
  };

  const fName = folderName(folders, cur);
  return (
    <div className="wrap g-page">
      <header className="g-top">
        <h1>Records</h1>
        <div className="g-top-acts">
          <button className="btn ghost" onClick={() => setKeeping(true)}><Ico n="stack" s={18} />Backup</button>
          <button className="btn" onClick={csv}><Ico n="download" s={18} />Download</button>
        </div>
      </header>

      <div className="g-lib">
        <aside className="g-folders" aria-label="Folders">
          <FolderRows folders={folders} counts={counts} value={cur} onPick={pick} all={exams.length} />
        </aside>

        <section className="g-lib-main" aria-label={fName}>
          <div className="g-lib-bar rec-bar">
            <button className="g-folder-btn" onClick={() => setPicking(true)} aria-haspopup="dialog">
              <Ico n={cur === ALL ? 'stack' : 'folder'} s={18} /><span>{fName}</span><Ico n="chevronDown" s={16} />
            </button>
            <h2 className="g-lib-title">{fName}</h2>
            {rec.rows.length > 0 && <span className="rec-key"><i aria-hidden />Below the pass mark</span>}
          </div>

          {rec.cols.length > 0 && (
            <dl className="rec-facts">
              <div><dt>Students</dt><dd>{rec.rows.length}</dd></div>
              <div><dt>Exams</dt><dd>{rec.cols.length}</dd></div>
              <div><dt>Class average</dt><dd>{rec.avg === null ? '–' : pct(rec.avg)}</dd></div>
              <div><dt>Passed</dt><dd>{rec.scored ? <>{rec.passed}<small> of {rec.scored}</small></> : '–'}</dd></div>
            </dl>
          )}

          {ready && !rec.cols.length ? (
            <div className="g-empty"><Ico n="records" s={30} /><p>No exams in {cur === ALL ? 'Easecan' : fName} yet.</p></div>
          ) : !rec.rows.length ? (
            <div className="g-empty"><Ico n="users" s={30} /><p>Students show here once papers are scanned.</p></div>
          ) : (
            <div className="rec-scroll">
              <table ref={table} className="rec-table" data-few={rec.cols.length < 4 || undefined}>
                <thead>
                  <tr>
                    <th scope="col" className="rec-who">Student</th>
                    {rec.cols.map(({ e, st }) => (
                      <th key={e.id} scope="col"><Link href={`/grade/exam/?id=${e.id}`} data-tip={e.title.length > 30 ? e.title : undefined}><span className="rec-ex">{e.title}</span><span className="rec-of">{st.total ? `of ${st.total}` : 'no key'}</span></Link></th>
                    ))}
                    <th scope="col" className="rec-avg">Average</th>
                  </tr>
                </thead>
                <tbody>
                  {rec.rows.map(s => (
                    <tr key={s.key} data-named={s.named}>
                      <th scope="row" className="rec-who">{s.name}</th>
                      {rec.cols.map(({ e }) => {
                        const c = s.cells[e.id];
                        return <td key={e.id} data-fail={c ? c.total > 0 && !c.pass : undefined}>{c ? (c.total ? c.score : '·') : <span className="rec-gap">–</span>}</td>;
                      })}
                      <td className="rec-avg">{s.avg === null ? <span className="rec-gap">–</span> : pct(s.avg)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" className="rec-who">Class average</th>
                    {rec.cols.map(({ e, st }) => <td key={e.id}>{st.scored.length && st.total ? st.avg.toFixed(1) : <span className="rec-gap">–</span>}</td>)}
                    <td className="rec-avg">{rec.avg === null ? '–' : pct(rec.avg)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      </div>

      <Panel open={picking} onClose={() => setPicking(false)} title="Folders" width={420}>
        <FolderRows folders={folders} counts={counts} value={cur} onPick={pick} all={exams.length} />
      </Panel>
      <Panel open={keeping} onClose={() => setKeeping(false)} title="Backup" description="Every folder, exam, key and paper on this device, in one file." width={420}>
        <div className="rec-keep">
          <button className="btn primary" onClick={backup}><Ico n="download" s={18} />Download backup</button>
          <button className="btn" onClick={() => file.current?.click()}><Ico n="undo" s={18} />Restore from a file</button>
          <input ref={file} type="file" hidden accept=".json,application/json" onChange={ev => { const f = ev.target.files?.[0]; if (f) restore(f); ev.target.value = ''; }} />
          <p className="rec-soon"><Ico n="cloud" s={18} />Saving to Google Drive is coming.</p>
        </div>
      </Panel>
    </div>
  );
}
