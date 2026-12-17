'use client';
/* Toasts: compact cards that slide in from the right, count down with a thin bar, pause while hovered or focused,
   and can be swiped away. Titles are one line; the body is clamped to two. */
import { useEffect, useRef, useState } from 'react';
import { dismiss, subscribe, ToastItem } from '@/lib/toast';

const ICON = { success: '✓', info: 'i', warn: '!', error: '×' } as const;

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
      <span className="t-ico" aria-hidden>{ICON[t.kind]}</span>
      <div className="t-text">
        <div className="t-title" title={t.title}>{t.title}</div>
        {t.body && <div className="t-body" title={t.body}>{t.body}</div>}
        {list.length > 0 && <div className="t-body t-list">{list.join(' · ')}{(t.list?.length || 0) > 2 ? ` +${t.list!.length - 2}` : ''}</div>}
      </div>
      {t.action && <button type="button" className="t-act" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
      <button type="button" className="t-x" onClick={() => dismiss(t.id)} aria-label="Dismiss">×</button>
      {t.ttl > 0 && <i className="t-bar" data-paused={paused || undefined} aria-hidden />}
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
