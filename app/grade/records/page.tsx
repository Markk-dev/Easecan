'use client';
/* Records: every exam's results in one place, folder by folder. Download them as one spreadsheet (CSV), or keep a backup
   file of everything (folders, exams, keys and papers) and restore it on this or another device. Everything stays in
   this browser until the teacher downloads it. */
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { get, set as idbSet } from 'idb-keyval';
import { ArrowCounterClockwise, CaretRight, CloudArrowUp, DownloadSimple, FileArrowDown, Folders as FoldersIco } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { usePersistent } from '@/lib/store';
import { examStats, Folder, GKEYS, GradeExam, Paper, passPctOf } from '@/lib/omr/store';
import { toast } from '@/lib/toast';
import { ALL, folderName, inFolder, LOOSE } from '@/components/grade/Folders';

interface Backup { app: 'easecan'; version: 1; at: number; folders: Folder[]; exams: GradeExam[]; papers: Record<string, Paper[]> }
const pct = (v: number) => `${Math.round(v * 100)}%`;
const day = (t: number) => new Date(t).toLocaleDateString();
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
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { const v = localStorage.getItem('grade:view'); if (v !== null) setView(v); }, []);
  useEffect(() => {
    if (!ready) return; let alive = true;
    Promise.all(exams.map(e => get(GKEYS.papers(e.id)).then(v => [e.id, (v as Paper[]) || []] as const)))
      .then(list => { if (alive) setPapers(Object.fromEntries(list)); });
    return () => { alive = false; };
  }, [ready, exams, reload]);

  const cur = view === ALL || view === LOOSE || folders.some(f => f.id === view) ? view : ALL;
  const counts = useMemo(() => { const c: Record<string, number> = {}; exams.forEach(e => { const f = inFolder(folders, e.folder); c[f] = (c[f] || 0) + 1; }); return c; }, [exams, folders]);
  const list = useMemo(() => exams.filter(e => cur === ALL || inFolder(folders, e.folder) === cur)
    .map(e => { const ps = papers[e.id] || []; return { e, ps, st: examStats(e, ps), last: ps.reduce((m, p) => Math.max(m, p.at), 0) }; })
    .sort((a, b) => (b.last || b.e.updated) - (a.last || a.e.updated)), [exams, folders, papers, cur]);
  const scored = list.filter(r => r.st.total && r.ps.length);
  const nPapers = list.reduce((s, r) => s + r.ps.length, 0);
  const nScored = scored.reduce((s, r) => s + r.ps.length, 0);
  const avg = nScored ? scored.reduce((s, r) => s + (r.st.avg / r.st.total) * r.ps.length, 0) / nScored : 0;
  const passed = scored.reduce((s, r) => s + r.st.passed, 0);

  const csv = () => {
    const head = ['Folder', 'Exam', 'Student', 'Score', 'Out of', 'Percent', 'Result', 'Pass mark', 'Scanned'];
    const rows = list.flatMap(r => r.st.scored.map(s => [
      folderName(folders, inFolder(folders, r.e.folder)), r.e.title, s.p.name, s.score, s.total,
      s.total ? (100 * s.score / s.total).toFixed(1) : '', s.total ? (s.score >= r.st.mark ? 'Passed' : 'Failed') : '', s.total ? `${r.st.mark} (${passPctOf(r.e)}%)` : '', day(s.p.at),
    ]));
    if (!rows.length) { toast.warn('No papers to put in it', 'Scan some papers first.'); return; }
    const body = [head, ...rows].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    download(`Easecan records - ${folderName(folders, cur).replace(/[^\w\- ]+/g, '').trim() || 'all'}.csv`, '﻿' + body, 'text/csv');
  };
  const backup = async () => {
    const all: Record<string, Paper[]> = {};
    for (const e of exams) all[e.id] = ((await get(GKEYS.papers(e.id))) as Paper[]) || [];
    const b: Backup = { app: 'easecan', version: 1, at: Date.now(), folders, exams, papers: all };
    download(`Easecan backup ${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b), 'application/json');
    toast.success('Backup downloaded', `${exams.length} exam${exams.length === 1 ? '' : 's'} and ${Object.values(all).reduce((s, l) => s + l.length, 0)} papers. Keep the file somewhere safe, such as your Drive.`);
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
      setReload(n => n + 1);
      toast.success('Backup restored', `${newExams} new exam${newExams === 1 ? '' : 's'} and ${newPapers} new paper${newPapers === 1 ? '' : 's'}. Nothing already here was removed.`);
    } catch (err) { toast.error('Could not restore', (err as Error).message); }
  };

  return (
    <div className="wrap g-page">
      <div className="g-head">
        <div>
          <span className="g-kicker"><Icon i={FoldersIco} s={14} w="bold" />Records</span>
          <h1>Class records</h1>
          <p className="muted" style={{ margin: '6px 0 0', maxWidth: 640 }}>Every exam&apos;s results in one place. Pick a folder, then download its records as one spreadsheet, or keep a backup file of everything.</p>
        </div>
      </div>

      <div className="rec-chips" role="tablist" aria-label="Folder">
        {[ALL, ...folders.map(f => f.id), ...(counts[LOOSE] ? [LOOSE] : [])].map(id => (
          <button key={id || 'loose'} role="tab" className="chip" aria-selected={cur === id} aria-pressed={cur === id} onClick={() => { setView(id); localStorage.setItem('grade:view', id); }}>
            {folderName(folders, id)} <span className="faint">{id === ALL ? exams.length : counts[id] || 0}</span>
          </button>
        ))}
      </div>

      <div className="r-stats">
        <div className="r-stat"><span className="r-k">Exams</span><b>{list.length}</b><span className="r-sub">in {folderName(folders, cur).toLowerCase() === 'all exams' ? 'all folders' : folderName(folders, cur)}</span></div>
        <div className="r-stat"><span className="r-k">Papers</span><b>{nPapers}</b><span className="r-sub">scanned</span></div>
        <div className="r-stat"><span className="r-k">Average</span><b>{nScored ? pct(avg) : '–'}</b><span className="r-sub">of the items, across exams</span></div>
        <div className="r-stat"><span className="r-k">Passed</span><b>{nScored ? passed : '–'}<small>{nScored ? ` / ${nScored}` : ''}</small></b><span className="r-sub">{nScored ? `${pct(passed / nScored)} of the papers` : 'no scored papers yet'}</span></div>
      </div>

      <div className="r-bar">
        <h3>Exams</h3>
        <div className="row" style={{ marginLeft: 'auto' }}>
          <button className="btn sm" onClick={csv}><Icon i={DownloadSimple} s={14} />Records (CSV)</button>
        </div>
      </div>
      {ready && !list.length ? (
        <div className="g-empty card"><Icon i={FoldersIco} s={28} /><p>No exams here yet.</p></div>
      ) : (
        <div className="r-list card rec-list" role="list">
          <div className="r-row r-head" aria-hidden><span>Exam</span><span>Papers</span><span>Average</span><span>Passed</span></div>
          {list.map(({ e, ps, st, last }) => (
            <Link key={e.id} href={`/grade/exam/?id=${e.id}`} className="r-row" role="listitem">
              <span className="r-name"><b>{e.title}</b><span className="faint">{cur === ALL && inFolder(folders, e.folder) ? `${folderName(folders, inFolder(folders, e.folder))} · ` : ''}{last ? `last scan ${day(last)}` : 'no papers yet'}</span></span>
              <span className="r-score"><b>{ps.length}</b><span className="r-unit"> paper{ps.length === 1 ? '' : 's'}</span></span>
              <span className="r-score">{st.total && ps.length ? <><b>{st.avg.toFixed(1)}</b><span className="faint"> / {st.total}</span></> : <span className="faint">–</span>}</span>
              <span className="r-res">{st.total && ps.length ? <><i data-pass={st.passed >= st.failed} />{st.passed} of {ps.length}<span className="r-unit"> passed</span></> : <span className="faint">–</span>}</span>
              <Icon i={CaretRight} s={14} className="r-go" />
            </Link>
          ))}
        </div>
      )}

      <div className="rec-keep">
        <div className="card rec-card">
          <h3><Icon i={FileArrowDown} s={18} />Backup file</h3>
          <p className="muted">Everything on this device in one file: folders, exams, keys and every scanned paper. Restore it here or on another device; nothing already here is removed.</p>
          <div className="row">
            <button className="btn teal" onClick={backup}><Icon i={DownloadSimple} s={15} />Download backup</button>
            <button className="btn ghost" onClick={() => file.current?.click()}><Icon i={ArrowCounterClockwise} s={15} />Restore a backup</button>
            <input ref={file} type="file" hidden accept=".json,application/json" onChange={ev => { const f = ev.target.files?.[0]; if (f) restore(f); ev.target.value = ''; }} />
          </div>
        </div>
        <div className="card rec-card rec-soon">
          <h3><Icon i={CloudArrowUp} s={18} />Google Drive <span className="badge grey">Planned</span></h3>
          <p className="muted">Saving records and backups straight to a Drive folder is planned. Until then, download a backup and put it in your Drive.</p>
        </div>
      </div>
    </div>
  );
}
