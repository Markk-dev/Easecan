'use client';
/* Portal popover anchored to a trigger element so it is never clipped by overflow-x:auto toolbars or sidebars. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  open: boolean;
  anchor: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  align?: 'left' | 'right';
  width?: number;
  offset?: number;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export default function Popover({ open, anchor, onClose, align = 'left', width, offset = 6, className = '', style, children }: Props) {
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const place = () => {
      const a = anchor.current;
      if (!a) return;
      const r = a.getBoundingClientRect();
      const pw = popRef.current?.offsetWidth || width || 220;
      const ph = popRef.current?.offsetHeight || 200;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = align === 'right' ? r.right - pw : r.left;
      left = Math.max(8, Math.min(vw - pw - 8, left));
      let top = r.bottom + offset;
      if (top + ph > vh - 8 && r.top - ph - offset > 8) {
        top = r.top - ph - offset;
      }
      setPos({ top, left });
    };
    place();
    const raf = requestAnimationFrame(place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchor, align, width, offset]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (popRef.current?.contains(t) || anchor.current?.contains(t) || t.closest?.('.glide-select__portal')) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, anchor, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={popRef}
      className={`pop ${className}`}
      style={{
        position: 'fixed',
        top: pos ? pos.top : -9999,
        left: pos ? pos.left : -9999,
        width,
        visibility: pos ? 'visible' : 'hidden',
        zIndex: 120,
        ...style,
      }}
    >
      {children}
    </div>,
    document.body
  );
}
