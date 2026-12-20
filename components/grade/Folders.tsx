'use client';
/* Folders of exams: a school year, a term, a class, whatever the teacher names them. On a computer they sit in a column
   beside the exams; on a phone, and when moving an exam, they open in a panel. A folder is renamed or deleted from its own
   row. An exam goes into a folder by dragging the folder button on its card onto the folder, or by pressing the button
   and picking one. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Ico from '@/components/icons';
import Panel from './Panel';
import type { Folder, GradeExam } from '@/lib/omr/store';

/** list filters: every exam, or the exams in no folder */
export const ALL = '*', LOOSE = '';
/** where a dragged exam can be dropped, besides a folder: on "No folder", or on "New folder", which asks for its name */
export const DROP_LOOSE = 'loose', DROP_NEW = 'new';
export const folderName = (folders: Folder[], id: string) =>
  id === ALL ? 'All exams' : folders.find(f => f.id === id)?.name || 'No folder';
/** the folder an exam is really in (a deleted folder's exams count as in none) */
export const inFolder = (folders: Folder[], id?: string) => (id && folders.some(f => f.id === id) ? id : LOOSE);

/** the school year a date falls in, June to May: "2026–2027" */
export function schoolYear(d = new Date()) { const y = d.getFullYear(), s = d.getMonth() >= 5 ? y : y - 1; return `${s}–${s + 1}`; }

export function FolderRows({ folders, counts, value, onPick, all, loose = true, onRename, onDelete }: {
  folders: Folder[]; counts: Record<string, number>; value: string; onPick: (id: string) => void;
  /** offer "All exams", with this count */ all?: number;
  /** offer "No folder" */ loose?: boolean;
  /** a pencil and a bin on each folder's row */ onRename?: (f: Folder) => void; onDelete?: (f: Folder) => void;
}) {
  const row = (id: string, label: string, f?: Folder) => {
    const acts = f && (onRename || onDelete);
    return (
      <div key={id || 'loose'} className="f-item" data-acts={acts ? '' : undefined} data-drop={id === ALL ? undefined : id || DROP_LOOSE}>
        <button type="button" role="option" aria-selected={value === id} className="f-row" onClick={() => onPick(id)}>
          <Ico n={f ? 'folder' : 'stack'} s={18} /><span>{label}</span><b>{id === ALL ? all : counts[id] || 0}</b>
        </button>
        {acts && (
          <span className="f-acts">
            {onRename && <button type="button" className="btn ghost icon" aria-label={`Rename ${label}`} data-tip="Rename" onClick={() => onRename(f)}><Ico n="pencil" s={15} /></button>}
            {onDelete && <button type="button" className="btn ghost icon" aria-label={`Delete ${label}`} data-tip="Delete folder" onClick={() => onDelete(f)}><Ico n="trash" s={15} /></button>}
          </span>
        )}
      </div>
    );
  };
  return (
    <div className="f-rows" role="listbox" aria-label="Folders">
      {all !== undefined && row(ALL, 'All exams')}
      {folders.map(f => row(f.id, f.name, f))}
      {loose && (counts[LOOSE] || value === LOOSE || all === undefined) ? row(LOOSE, 'No folder') : null}
    </div>
  );
}

/** "New folder": a quiet row that becomes a name field in the same place. Enter adds the folder, Esc or a click away
    with nothing typed puts the row back; the school year is one tap away, the most common name. */
export function NewFolder({ onAdd, open: start = false }: { onAdd: (name: string) => void; open?: boolean }) {
  const [open, setOpen] = useState(start);
  const [name, setName] = useState('');
  const close = () => { setName(''); setOpen(start); };
  const add = (n: string) => { n = n.trim(); if (!n) return; onAdd(n); close(); };
  if (!open) return <button type="button" className="f-add" data-drop={DROP_NEW} onClick={() => setOpen(true)}><Ico n="plus" s={18} />New folder</button>;
  const sy = `S.Y. ${schoolYear()}`;
  return (
    <form className="f-new" onSubmit={ev => { ev.preventDefault(); add(name); }}
      onBlur={ev => { if (!name.trim() && !ev.currentTarget.contains(ev.relatedTarget as Node | null)) close(); }}>
      <div className="f-new-row">
        <Ico n="folder" s={18} />
        <input autoFocus value={name} onChange={ev => setName(ev.target.value)} onKeyDown={ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } }}
          placeholder="Folder name" maxLength={60} aria-label="New folder name" />
        <span className="f-new-acts">
          {name.trim()
            ? <button className="btn ghost icon sm" type="submit" aria-label="Add folder"><Ico n="check" s={17} /></button>
            : <button className="btn ghost icon sm" type="button" onClick={close} aria-label="Cancel"><Ico n="x" s={16} /></button>}
        </span>
      </div>
      {!name.trim() && <p className="f-new-hint">Like <button type="button" onClick={() => add(sy)}>{sy}</button></p>}
    </form>
  );
}

/** a panel to choose a folder: to filter the list, or to move an exam into one */
export function FolderPicker({ open, onClose, title, description, folders, counts, value, onPick, onAdd, all, onRename, onDelete }: {
  open: boolean; onClose: () => void; title: string; description?: string;
  folders: Folder[]; counts: Record<string, number>; value: string; onPick: (id: string) => void;
  /** makes a folder and returns its id */ onAdd: (name: string) => string;
  all?: number; onRename?: (f: Folder) => void; onDelete?: (f: Folder) => void;
}) {
  return (
    <Panel open={open} onClose={onClose} title={title} description={description} width={420}>
      <FolderRows folders={folders} counts={counts} value={value} onPick={onPick} all={all} onRename={onRename} onDelete={onDelete} />
      <div className="f-sep" />
      <NewFolder onAdd={name => onPick(onAdd(name))} />
    </Panel>
  );
}

const SLOP = 6; // px the pointer may stray and still be a press, not a drag

/** Drags an exam by the folder button on its card. `handle(e)` goes on the button; a press without a drag calls
    `onPress`. The exam follows the pointer as a small paper slip; the folder under it lights up (data-over) and takes it.
    Let go anywhere else, or press Esc, and the slip goes back. `layer` is the slip and, where the folder column is not
    on the screen (tablets and phones), a tray of folders to drop on. */
export function useFolderDrag({ folders, onDrop, onPress }: { folders: Folder[]; onDrop: (e: GradeExam, to: string) => void; onPress: (e: GradeExam) => void }) {
  const [drag, setDrag] = useState<GradeExam | null>(null);
  const slip = useRef<HTMLDivElement>(null);
  const cb = useRef({ onDrop, onPress }); cb.current = { onDrop, onPress };
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const down = useCallback((e: GradeExam, ev: React.PointerEvent<HTMLButtonElement>) => {
    if (ev.button !== 0 || !ev.isPrimary) return;
    const btn = ev.currentTarget, id = ev.pointerId; const x0 = ev.clientX, y0 = ev.clientY;
    let x = x0, y = y0, on = false, raf = 0, over: HTMLElement | null = null;
    const place = () => { raf = 0; const s = slip.current; if (s) s.style.transform = `translate(${x}px, ${y}px)`; };
    const aim = (t: HTMLElement | null) => { if (t === over) return; if (over) delete over.dataset.over; over = t; if (t) t.dataset.over = ''; };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== id) return; x = m.clientX; y = m.clientY;
      if (!on) {
        if (Math.hypot(x - x0, y - y0) < SLOP) return;
        on = true; setDrag(e); document.documentElement.dataset.dragging = '';
      }
      if (!raf) raf = requestAnimationFrame(place);
      aim(document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]') || null);
    };
    const off = () => {
      stop.current = null; if (raf) cancelAnimationFrame(raf);
      btn.removeEventListener('pointermove', move); btn.removeEventListener('pointerup', up); btn.removeEventListener('pointercancel', cancel);
      document.removeEventListener('keydown', key, true); delete document.documentElement.dataset.dragging;
      try { btn.releasePointerCapture(id); } catch { /* already gone */ }
    };
    /** the slip goes to a place, shrinks into it, and is gone */
    const settle = (tx: number, ty: number, small: boolean) => {
      const s = slip.current; const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const end = () => setDrag(null);
      if (!s || still || !s.animate) { end(); return; }
      s.animate([{ transform: `translate(${x}px, ${y}px)`, opacity: 1 }, { transform: `translate(${tx}px, ${ty}px) scale(${small ? .4 : .9})`, opacity: small ? .1 : 0 }],
        { duration: small ? 220 : 260, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'forwards' }).finished.then(end, end);
    };
    const up = () => {
      const to = over; aim(null); const was = on; off(); if (!was) return;
      // the press that ends a drag is not a click on the button
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; btn.addEventListener('click', eat, { capture: true, once: true }); window.setTimeout(() => btn.removeEventListener('click', eat, true), 60);
      if (!to) { settle(x0, y0, false); return; }
      const r = to.getBoundingClientRect(); settle(r.left + 24, r.top + r.height / 2, true);
      const d = to.dataset.drop!;
      if (d === DROP_NEW) cb.current.onPress(e); else cb.current.onDrop(e, d === DROP_LOOSE ? LOOSE : d);
    };
    const cancel = () => { aim(null); const was = on; off(); if (was) settle(x0, y0, false); };
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape' && on) { k.stopPropagation(); cancel(); } };
    btn.setPointerCapture(id);
    btn.addEventListener('pointermove', move); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key, true);
    stop.current = () => { aim(null); off(); };
  }, []);

  const handle = (e: GradeExam) => ({
    onPointerDown: (ev: React.PointerEvent<HTMLButtonElement>) => down(e, ev),
    onClick: () => cb.current.onPress(e), onDragStart: (ev: React.DragEvent) => ev.preventDefault(),
  });
  const at = drag ? inFolder(folders, drag.folder) : LOOSE;
  const layer = drag && createPortal(
    <>
      <div className="g-tray" aria-hidden>
        <b>Drop it in a folder</b>
        <div>
          {folders.filter(f => f.id !== at).map(f => <span key={f.id} data-drop={f.id}><Ico n="folder" s={18} /><i>{f.name}</i></span>)}
          {at !== LOOSE && <span data-drop={DROP_LOOSE}><Ico n="stack" s={18} /><i>No folder</i></span>}
          <span data-drop={DROP_NEW}><Ico n="plus" s={18} /><i>New folder</i></span>
        </div>
      </div>
      <div ref={slip} className="g-slip" aria-hidden><span><Ico n="doc" s={17} /><i>{drag.title}</i></span></div>
    </>, document.body);
  return { handle, layer, dragging: drag?.id };
}
