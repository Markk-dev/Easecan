'use client';
/* Answer key: click a choice (or type its letter on a focused row: the row moves on by itself). Keys found in the Word
   file are filled in and show where they came from. Ctrl/⌘-click, or holding a letter on a touch screen, accepts a second
   answer. */
import { useMemo, useRef, useState } from 'react';
import { ClipboardText, Eraser } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import Popover from '@/components/Popover';
import { GradeExam } from '@/lib/omr/store';
import { toast } from '@/lib/toast';

export default function KeyTab({ e, set }: { e: GradeExam; set: (f: (e: GradeExam) => GradeExam) => void }) {
  const [only, setOnly] = useState<'all' | 'missing'>('all');
  const [paste, setPaste] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const pasteBtn = useRef<HTMLButtonElement>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const gradable = e.exam.questions.filter(q => q.kind !== 'open');
  const keyed = gradable.filter(q => e.key[q.n]?.length).length;
  const setKey = (n: number, v: string[]) => set(x => { const key = { ...x.key }; if (v.length) key[n] = v; else delete key[n]; return { ...x, key, updated: Date.now() }; });
  const toggle = (n: number, l: string, add: boolean) => {
    const cur = e.key[n] || [];
    setKey(n, cur.includes(l) ? cur.filter(x => x !== l) : add ? [...cur, l].sort() : [l]);
  };
  // a long press on a touch screen adds a second right answer, as Ctrl-click does with a mouse
  const hold = useRef<{ t: number; fired: boolean } | null>(null);
  const endHold = () => { if (hold.current && !hold.current.fired) { clearTimeout(hold.current.t); hold.current = null; } };
  const press = (n: number, l: string) => ({
    onPointerDown: (ev: React.PointerEvent) => {
      if (ev.pointerType === 'mouse') return;
      const h = { t: 0, fired: false };
      h.t = window.setTimeout(() => { h.fired = true; toggle(n, l, true); navigator.vibrate?.(15); }, 450);
      hold.current = h;
    },
    onPointerUp: endHold, onPointerCancel: endHold, onPointerLeave: endHold,
    onContextMenu: (ev: React.MouseEvent) => { if (hold.current) ev.preventDefault(); },
    onClick: (ev: React.MouseEvent) => { if (hold.current?.fired) { hold.current = null; return; } toggle(n, l, ev.ctrlKey || ev.metaKey); },
  });
  const sheetNo = useMemo(() => { const m = new Map<number, number>(); gradable.forEach((q, i) => m.set(q.n, i + 1)); return m; }, [gradable]);
  const applyPaste = () => {
    // "1 B 2 C …", "1.b, 2.c", or just "BCADA…" in order
    const pairs = [...paste.matchAll(/(\d{1,3})\s*[.):\-]?\s*([A-Ha-h]|T(?:rue)?|F(?:alse)?)\b/g)];
    const key = { ...e.key }; let n = 0; const bad: number[] = [];
    const put = (i: number, c: string) => { const q = gradable[i]; if (!q) return; const l = c.toUpperCase(); if (q.choices.some(x => x.l === l)) { key[q.n] = [l]; n++; } else bad.push(i + 1); };
    if (pairs.length) pairs.forEach(m => put(+m[1] - 1, m[2][0]));
    else [...paste.replace(/[^A-Ha-hTtFf]/g, '')].forEach((c, i) => put(i, c));
    if (!n) { toast.warn('No answers found', 'Paste like "1 B 2 C" or "BCADA".'); return; }
    set(x => ({ ...x, key, updated: Date.now() })); setPaste(''); setPasteOpen(false);
    if (bad.length) toast.warn(`${n} set, ${bad.length} skipped`, `Not a choice on item ${bad.slice(0, 6).join(', ')}${bad.length > 6 ? '…' : ''}`);
    else toast.success(`${n} answers set`);
  };
  const onKey = (ev: React.KeyboardEvent, i: number) => {
    const q = gradable[i]; const L = ev.key.toUpperCase();
    if (q.choices.some(c => c.l === L)) { ev.preventDefault(); setKey(q.n, [L]); rows.current[i + 1]?.focus(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); rows.current[i + 1]?.focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); rows.current[i - 1]?.focus(); }
    else if (ev.key === 'Backspace' || ev.key === 'Delete') setKey(q.n, []);
  };
  let idx = -1;
  return (
    <div className="g-panel">
      <div className="row between k-bar" style={{ marginBottom: 8 }}>
        <div className="row" style={{ gap: 10 }}>
          <span className={`badge ${keyed === gradable.length ? 'teal' : 'yellow'}`}>{keyed} of {gradable.length} keyed</span>
          <span className="muted" style={{ fontSize: 12 }}>
            <span className="on-fine">Tip: click a row and type its letter. Ctrl-click for two right answers.</span>
            <span className="on-touch">Tap the right letter. Hold a letter to add a second right answer.</span>
          </span>
        </div>
        <div className="row k-tools">
          <div className="seg"><button aria-pressed={only === 'all'} onClick={() => setOnly('all')}>All</button><button aria-pressed={only === 'missing'} onClick={() => setOnly('missing')}>Not keyed</button></div>
          <button ref={pasteBtn} className="btn sm" onClick={() => setPasteOpen(o => !o)} aria-expanded={pasteOpen}><Icon i={ClipboardText} s={14} />Paste key</button>
          <Popover open={pasteOpen} anchor={pasteBtn} onClose={() => setPasteOpen(false)} align="right" width={300} style={{ padding: 10 }}>
            <div className="stack" style={{ gap: 8 }}>
              <textarea className="input" rows={4} style={{ height: 'auto', padding: 8 }} placeholder={'1 B  2 C  3 A …\nor  BCADA…'} value={paste} onChange={ev => setPaste(ev.target.value)} />
              <button className="btn teal sm" onClick={applyPaste} disabled={!paste.trim()}>Set answers</button>
            </div>
          </Popover>
          <button className="btn sm ghost" disabled={!keyed} onClick={() => { const old = e.key; set(x => ({ ...x, key: {} })); toast('Key cleared', { action: { label: 'Undo', run: () => set(x => ({ ...x, key: old })) } }); }}><Icon i={Eraser} s={14} />Clear</button>
        </div>
      </div>
      {e.exam.parts.map((p, pi) => {
        const qs = e.exam.questions.filter(q => q.part === pi);
        if (!qs.length) return null;
        return (
          <div key={pi}>
            {e.exam.parts.length > 1 && <div className="k-part">{p.title}</div>}
            {qs.map(q => {
              const open = q.kind === 'open'; const i = open ? -1 : ++idx; const k = e.key[q.n] || [];
              if (only === 'missing' && (open || k.length)) return null;
              return (
                <div key={q.n} className="k-row" data-open={open} tabIndex={open ? -1 : 0} ref={el => { if (i >= 0) rows.current[i] = el; }} onKeyDown={ev => !open && onKey(ev, i)}>
                  <span className="k-n">{open ? '–' : sheetNo.get(q.n)}</span>
                  <span className="k-q" title={q.text}>{q.text || <span className="faint">Question {q.n}</span>}</span>
                  {open ? <span className="badge grey">Not on sheet</span> : (
                    <div className="k-opts" role="group" aria-label={`Answer for ${sheetNo.get(q.n)}`}>
                      {q.choices.map(c => <button key={c.l} className="k-opt" aria-pressed={k.includes(c.l)} title={c.text} tabIndex={-1} {...press(q.n, c.l)}>{c.l}</button>)}
                    </div>
                  )}
                  <span className="k-src">{q.keySrc && k.join() === q.key.join() && <span className="badge cobalt">{q.keySrc}</span>}</span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
