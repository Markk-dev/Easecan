'use client';
/* Swipe-to-reveal delete for scanned papers on medium and small screens (<= 900px), plus a shared responsive delete
   confirmation (bottom drawer on phones, centered modal dialog on tablets and desktops via Panel). */
import { ReactNode, useEffect, useRef, useState } from 'react';
import Ico from '@/components/icons';
import Panel from './Panel';

const ACTION_W = 76;

/** true on medium and small viewports where rows support slide-left to reveal delete */
export function useCompact() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 900px)'); const on = () => setCompact(m.matches);
    on(); m.addEventListener('change', on); return () => m.removeEventListener('change', on);
  }, []);
  return compact;
}

export function SwipeDeleteRow({
  id,
  openId,
  onOpenChange,
  onDelete,
  as = 'div',
  role,
  bg,
  children,
}: {
  id: string;
  openId: string | null;
  onOpenChange: (id: string | null) => void;
  onDelete: () => void;
  as?: 'div' | 'li';
  role?: string;
  /** foreground surface colour so the delete tray stays hidden until swiped */
  bg?: string;
  children: ReactNode;
}) {
  const compact = useCompact();
  const isOpen = compact && openId === id;
  const fgRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    x0: number;
    y0: number;
    base: number;
    cur: number;
    at: number;
    vel: number;
    axis: 'none' | 'x' | 'y';
  } | null>(null);
  const movedRef = useRef(false);

  // Sync visual position whenever openId or viewport size changes
  useEffect(() => {
    const el = fgRef.current; if (!el) return;
    el.style.transition = '';
    el.style.transform = isOpen ? `translate3d(-${ACTION_W}px, 0, 0)` : '';
  }, [isOpen]);

  const onPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!compact || ev.button > 0) return;
    const base = isOpen ? -ACTION_W : 0;
    drag.current = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, base, cur: base, at: performance.now(), vel: 0, axis: 'none' };
    movedRef.current = false;
  };

  const onPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = fgRef.current;
    if (!d || !el || d.id !== ev.pointerId || d.axis === 'y') return;
    const dx = ev.clientX - d.x0, dy = ev.clientY - d.y0;
    if (d.axis === 'none') {
      if (Math.hypot(dx, dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { d.axis = 'y'; return; }
      // Ignore rightward pull when already closed so browser edge-back gestures stay untouched
      if (d.base === 0 && dx > 0) { d.axis = 'y'; return; }
      d.axis = 'x';
      movedRef.current = true;
      el.setPointerCapture(ev.pointerId);
      el.style.transition = 'none';
      if (openId && openId !== id) onOpenChange(null);
    }
    const raw = d.base + dx;
    const clamped = raw > 0 ? 0 : raw < -ACTION_W ? -ACTION_W + (raw + ACTION_W) * 0.22 : raw;
    const now = performance.now();
    const dt = Math.max(1, now - d.at);
    d.vel = (clamped - d.cur) / dt;
    d.cur = clamped;
    d.at = now;
    el.style.transform = `translate3d(${clamped}px, 0, 0)`;
  };

  const finish = (ev: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = fgRef.current;
    if (!d || d.id !== ev.pointerId) return;
    drag.current = null;
    if (d.axis !== 'x' || !el) return;
    try { if (el.hasPointerCapture(ev.pointerId)) el.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
    el.style.transition = '';
    const shouldOpen = d.vel < -0.35 || (d.vel <= 0.35 && d.cur < -ACTION_W * 0.45);
    if (shouldOpen) {
      el.style.transform = `translate3d(-${ACTION_W}px, 0, 0)`;
      onOpenChange(id);
    } else {
      el.style.transform = '';
      if (isOpen) onOpenChange(null);
    }
    window.setTimeout(() => { movedRef.current = false; }, 240);
  };

  const onClickCapture = (ev: React.MouseEvent<HTMLDivElement>) => {
    if (movedRef.current) { ev.preventDefault(); ev.stopPropagation(); return; }
    if (isOpen) { ev.preventDefault(); ev.stopPropagation(); onOpenChange(null); }
  };

  const Tag = as;
  return (
    <Tag className="sw-row" role={role} data-open={isOpen || undefined} data-swipe={compact || undefined}>
      {compact && (
        <button
          type="button"
          className="sw-act"
          tabIndex={isOpen ? 0 : -1}
          aria-hidden={!isOpen}
          aria-label="Delete graded paper"
          onClick={() => { onOpenChange(null); onDelete(); }}
        >
          <Ico n="trash" s={20} />
        </button>
      )}
      <div
        ref={fgRef}
        className="sw-fg"
        style={bg ? { background: bg } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClickCapture={onClickCapture}
      >
        {children}
      </div>
    </Tag>
  );
}

/** Responsive delete confirmation: bottom drawer on phones, centered modal dialog on tablets and desktops. */
export function DeletePaperConfirm({
  open,
  title = 'Delete graded paper?',
  summary,
  body,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title?: string;
  summary?: string;
  body: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Panel
      open={open}
      onClose={onCancel}
      title={title}
      description={summary}
      width={420}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn primary" onClick={onConfirm}><Ico n="trash" s={16} />Delete paper</button>
        </>
      }
    >
      <p className="g-leave">{body}</p>
    </Panel>
  );
}
