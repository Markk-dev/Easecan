'use client';
/* Folders of exams: a school year, a term, a class, whatever the teacher names them. On a computer they sit in a column
   beside the exams; on a phone, and when moving an exam, they open in a drawer. */
import { useState } from 'react';
import Ico from '@/components/icons';
import Panel from './Panel';
import type { Folder } from '@/lib/omr/store';

/** list filters: every exam, or the exams in no folder */
export const ALL = '*', LOOSE = '';
export const folderName = (folders: Folder[], id: string) =>
  id === ALL ? 'All exams' : folders.find(f => f.id === id)?.name || 'No folder';
/** the folder an exam is really in (a deleted folder's exams count as in none) */
export const inFolder = (folders: Folder[], id?: string) => (id && folders.some(f => f.id === id) ? id : LOOSE);

/** the school year a date falls in, June to May: "2026–2027" */
export function schoolYear(d = new Date()) { const y = d.getFullYear(), s = d.getMonth() >= 5 ? y : y - 1; return `${s}–${s + 1}`; }

export function FolderRows({ folders, counts, value, onPick, all, loose = true }: {
  folders: Folder[]; counts: Record<string, number>; value: string; onPick: (id: string) => void;
  /** offer "All exams", with this count */ all?: number;
  /** offer "No folder" */ loose?: boolean;
}) {
  const row = (id: string, label: string, folder: boolean) => (
    <button key={id || 'loose'} type="button" role="option" aria-selected={value === id} className="f-row" onClick={() => onPick(id)}>
      <Ico n={folder ? 'folder' : 'stack'} s={18} /><span>{label}</span><b>{id === ALL ? all : counts[id] || 0}</b>
    </button>
  );
  return (
    <div className="f-rows" role="listbox" aria-label="Folders">
      {all !== undefined && row(ALL, 'All exams', false)}
      {folders.map(f => row(f.id, f.name, true))}
      {loose && (counts[LOOSE] || value === LOOSE || all === undefined) ? row(LOOSE, 'No folder', false) : null}
    </div>
  );
}

/** "New folder": a quiet button that turns into a name field */
export function NewFolder({ onAdd, open: start = false }: { onAdd: (name: string) => void; open?: boolean }) {
  const [open, setOpen] = useState(start);
  const [name, setName] = useState('');
  if (!open) return <button type="button" className="f-add" onClick={() => setOpen(true)}><Ico n="plus" s={18} />New folder</button>;
  return (
    <form className="f-new" onSubmit={ev => { ev.preventDefault(); const n = name.trim(); if (n) { onAdd(n); setName(''); setOpen(start); } }}>
      <input className="input" autoFocus value={name} onChange={ev => setName(ev.target.value)} onKeyDown={ev => { if (ev.key === 'Escape') { setName(''); setOpen(start); } }}
        placeholder={`S.Y. ${schoolYear()}`} maxLength={60} aria-label="New folder name" />
      <button className="btn sm" type="submit" disabled={!name.trim()}>Add</button>
    </form>
  );
}

/** a drawer to choose a folder: to filter the list, or to move an exam into one */
export function FolderPicker({ open, onClose, title, description, folders, counts, value, onPick, onAdd, all, footer }: {
  open: boolean; onClose: () => void; title: string; description?: string;
  folders: Folder[]; counts: Record<string, number>; value: string; onPick: (id: string) => void;
  /** makes a folder and returns its id */ onAdd: (name: string) => string;
  all?: number; footer?: React.ReactNode;
}) {
  return (
    <Panel open={open} onClose={onClose} title={title} description={description} width={400} footer={footer}>
      <FolderRows folders={folders} counts={counts} value={value} onPick={onPick} all={all} />
      <div className="f-sep" />
      <NewFolder onAdd={name => onPick(onAdd(name))} />
    </Panel>
  );
}
