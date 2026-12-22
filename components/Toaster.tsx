'use client';
/* Toasts: paper cards that slide in from the side, stay while hovered or focused, and can be swiped away. Titles are
   one line; the body is clamped to two, a warning's or an error's to six. */
import { useEffect, useRef, useState } from 'react';
import { dismiss, subscribe, ToastItem } from '@/lib/toast';
import Ico, { IcoName } from '@/components/icons';

const ICON: Record<ToastItem['kind'], IcoName> = { success: 'check', info: 'more', warn: 'warn', error: 'x' };

function Toast({ t, index, count }: { t: ToastItem; index: number; count: number }) {
  const [paused, setPaused] = useState(false);
  const left = useRef(t.ttl); const started = useRef(0);
  const [drag, setDrag] = useState(0); const start = useRef<number | null>(null);
  useEffect(() => {
    if (t.ttl <= 0 || paused || t.leaving) return;
    started.current = performance.now();
    const h = window.setTimeout(() => dismiss(t.id), left.current);
    return () => { clearTimeout(h); left.current -= performance.now() - started.current; };
  }, [paused, t.id, t.ttl, t.leaving]);
  const depth = count - 1 - index; // 0 = newest
  const list = t.list?.slice(0, 2) || [];
  return (
    <div
      className={`toast ${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'} data-leaving={t.leaving || undefined} data-depth={depth}
      style={{ ['--drag' as string]: `${drag}px`, ['--ttl' as string]: `${t.ttl}ms`, opacity: drag > 0 ? Math.max(0, 1 - drag / 220) : undefined }}
      onPointerEnter={() => setPaused(true)} onPointerLeave={() => { setPaused(false); if (start.current == null) setDrag(0); }}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onPointerDown={e => { if ((e.target as HTMLElement).closest('button')) return; start.current = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={e => { if (start.current != null) setDrag(Math.max(-20, e.clientX - start.current)); }}
      onPointerUp={() => { const d = drag; start.current = null; if (d > 80) dismiss(t.id); else setDrag(0); }}
    >
      <span className="t-ico"><Ico n={ICON[t.kind]} s={18} /></span>
      <p className="t-text" title={[t.title, t.body].filter(Boolean).join('. ')}>
        <b>{t.title}</b>
        {t.body && <span>{t.body}</span>}
        {list.length > 0 && <span>{list.join(' · ')}{(t.list?.length || 0) > 2 ? ` +${t.list!.length - 2}` : ''}</span>}
      </p>
      {t.action && <button type="button" className="t-act" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
      <button type="button" className="t-x" onClick={() => dismiss(t.id)} aria-label="Dismiss"><Ico n="x" s={15} /></button>
    </div>
  );
}

export default function Toaster() {
  const [list, setList] = useState<ToastItem[]>([]);
  useEffect(() => subscribe(setList), []);
  return (
    <div className="toasts" aria-live="polite">
      {list.map((t, i) => <Toast key={t.id} t={t} index={i} count={list.length} />)}
    </div>
  );
}
