'use client';
/* Answer key: click a choice (or type its letter on a focused row: the row moves on by itself). Keys found in the Word
   file are filled in. Ctrl/⌘-click, or holding a letter on a touch screen, accepts a second answer. The choices sit in
   fixed columns, so A is always under A whatever an item's number of choices. */
import { useEffect, useMemo, useRef, useState } from 'react';
import Ico from '@/components/icons';
import Panel from './Panel';
import { GradeExam } from '@/lib/omr/store';
import { toast } from '@/lib/toast';

export default function KeyTab({ e, set, onDone }: { e: GradeExam; set: (f: (e: GradeExam) => GradeExam) => void; onDone?: () => void }) {
  const [only, setOnly] = useState<'all' | 'missing'>('all');
  const [paste, setPaste] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const gradable = e.exam.questions.filter(q => q.kind !== 'open');
  const keyed = gradable.filter(q => e.key[q.n]?.length).length;
  const left = gradable.length - keyed;
  // only auto-advance to Answer sheet when completing a key that had missing items (not while tweaking one already-set answer)
  const hadMissing = useRef(left > 0);
  const advanceTimer = useRef<number | null>(null);
  useEffect(() => () => { if (advanceTimer.current !== null) clearTimeout(advanceTimer.current); }, []);
  const setKey = (n: number, v: string[]) => {
    const finishes = hadMissing.current && left === 1 && !e.key[n]?.length && v.length > 0;
    set(x => { const key = { ...x.key }; if (v.length) key[n] = v; else delete key[n]; return { ...x, key, updated: Date.now() }; });
    if (finishes && onDone) {
      hadMissing.current = false;
      toast.success('Answer key complete', 'Pick a paper size for the answer sheet.');
      if (advanceTimer.current !== null) clearTimeout(advanceTimer.current);
      advanceTimer.current = window.setTimeout(() => { advanceTimer.current = null; onDone(); }, 220);
    }
  };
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
    const complete = gradable.length > 0 && gradable.every(q => key[q.n]?.length);
    const shouldAdvance = left > 0 && complete && !bad.length && !!onDone;
    set(x => ({ ...x, key, updated: Date.now() })); setPaste(''); setPasteOpen(false);
    if (bad.length) toast.warn(`${n} set, ${bad.length} skipped`, `Not a choice on item ${bad.slice(0, 6).join(', ')}${bad.length > 6 ? '…' : ''}`);
    else if (shouldAdvance) { hadMissing.current = false; toast.success(`${n} answers set`, 'Pick a paper size for the answer sheet.'); onDone!(); }
    else toast.success(`${n} answers set`);
  };
  const onKey = (ev: React.KeyboardEvent, i: number) => {
    const q = gradable[i]; const L = ev.key.toUpperCase();
    if (q.choices.some(c => c.l === L)) { ev.preventDefault(); setKey(q.n, [L]); rows.current[i + 1]?.focus(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); rows.current[i + 1]?.focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); rows.current[i - 1]?.focus(); }
    else if (ev.key === 'Backspace' || ev.key === 'Delete') setKey(q.n, []);
  };
  // on a phone or a tablet the bar stays under the top bar as the questions scroll; the exam's title, gone by then, shows
  // in it small. A mark just above the bar tells when: it changes nothing's size, so the page never jumps
  const mark = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = mark.current; if (!el) return;
    const nav = document.querySelector<HTMLElement>('.app-nav')?.offsetHeight ?? 57;
    const io = new IntersectionObserver(([x]) => setStuck(!x.isIntersecting && x.boundingClientRect.top < nav + 1), { rootMargin: `-${nav}px 0px 0px 0px` });
    io.observe(el); return () => io.disconnect();
  }, []);
  let idx = -1;
  const most = Math.max(2, ...gradable.map(q => q.choices.length));
  return (
    <div className="g-panel">
      <div ref={mark} aria-hidden />
      <div className="k-bar" data-stuck={stuck || undefined}>
        <div className="k-head">
          <p className="k-status">{left ? <><b className="g-due">{left} not keyed</b> of {gradable.length}</> : <>All {gradable.length} keyed</>}</p>
          <p className="k-mini" aria-hidden><b>{e.title}</b>{left ? <span className="g-due">{left} not keyed</span> : <span>All {gradable.length} keyed</span>}</p>
        </div>
        <div className="k-tools">
          <div className="seg"><button aria-pressed={only === 'all'} onClick={() => setOnly('all')}>All</button><button aria-pressed={only === 'missing'} onClick={() => setOnly('missing')} disabled={!left && only === 'all'}>Not keyed</button></div>
          <button className="btn sm" onClick={() => setPasteOpen(true)} aria-haspopup="dialog"><Ico n="clipboard" s={17} />Paste key</button>
          {!left && onDone && <button className="btn sm primary" onClick={onDone}>Answer sheet<Ico n="right" s={16} /></button>}
          <button className="btn sm ghost icon" disabled={!keyed} aria-label="Clear the key" onClick={() => { const old = e.key; hadMissing.current = true; set(x => ({ ...x, key: {} })); toast('Key cleared', { action: { label: 'Undo', run: () => { hadMissing.current = gradable.some(q => !old[q.n]?.length); set(x => ({ ...x, key: old })); } } }); }}><Ico n="eraser" s={18} /></button>
        </div>
      </div>
      <Panel open={pasteOpen} onClose={() => setPasteOpen(false)} title="Paste the key" description={'Like "1 B 2 C", or the letters in order.'} width={420}
        footer={<button className="btn primary" onClick={applyPaste} disabled={!paste.trim()}>Set answers</button>}>
        <textarea className="input" rows={8} style={{ height: 'auto', padding: 12, lineHeight: 1.55 }} placeholder={'1 B  2 C  3 A …\nor  BCADA…'} value={paste} onChange={ev => setPaste(ev.target.value)} />
      </Panel>
      <div className="k-list" style={{ '--n': most } as React.CSSProperties}>
        {e.exam.parts.map((p, pi) => {
          const qs = e.exam.questions.filter(q => q.part === pi);
          if (!qs.length) return null;
          return (
            <div key={pi}>
              {e.exam.parts.length > 1 && <h4 className="k-part">{p.title}</h4>}
              {qs.map(q => {
                const open = q.kind === 'open'; const i = open ? -1 : ++idx; const k = e.key[q.n] || [];
                if (only === 'missing' && (open || k.length)) return null;
                return (
                  <div key={q.n} className="k-row" data-open={open} tabIndex={open ? -1 : 0} ref={el => { if (i >= 0) rows.current[i] = el; }} onKeyDown={ev => !open && onKey(ev, i)}>
                    <span className="k-n">{open ? '' : sheetNo.get(q.n)}</span>
                    <span className="k-q" data-tip={q.text.length > 90 ? q.text : undefined}>{q.text || <span className="faint">Item {q.n}</span>}</span>
                    {open ? <span className="k-off">Written</span> : (
                      <div className="k-opts" role="group" aria-label={`Answer for ${sheetNo.get(q.n)}`} data-tip="Ctrl-click or hold for a second right answer">
                        {q.choices.map(c => <button key={c.l} className="k-opt" aria-pressed={k.includes(c.l)} data-tip={c.text || undefined} tabIndex={-1} {...press(q.n, c.l)}>{c.l}</button>)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
