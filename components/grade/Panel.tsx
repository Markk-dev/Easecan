'use client';
/* The grader's side sections (a paper's review, folders, the class list, every item) open in one kind of drawer: it
   slides up from the bottom on a phone, where a thumb can swipe it away, and in from the right on a wider screen, so
   the list behind it stays in view. Built on reUI's drawer (Base UI), in Easecan's colours. */
import { useEffect, useState } from 'react';
import { X } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer';

/** true on a phone-sized screen (the grader's single breakpoint) */
export function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 720px)'); const on = () => setPhone(m.matches);
    on(); m.addEventListener('change', on); return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}

export default function Panel({ open, onClose, title, description, lead, footer, width = 440, children }: {
  open: boolean; onClose: () => void; title: React.ReactNode; description?: React.ReactNode;
  /** something before the title, such as a score */
  lead?: React.ReactNode; footer?: React.ReactNode; width?: number; children: React.ReactNode;
}) {
  const phone = usePhone();
  const size = (phone ? { '--drawer-content-max-height': 'calc(100dvh - 20px)' } : { '--drawer-content-width': `min(${width}px, 100vw)` }) as unknown as React.CSSProperties;
  return (
    <Drawer open={open} onOpenChange={o => { if (!o) onClose(); }} swipeDirection={phone ? 'down' : 'right'} showSwipeHandle={phone}>
      <DrawerContent style={size}>
        <div className="g-sheet">
          <div className="g-sheet-head">
            {lead}
            <div className="g-sheet-titles">
              <DrawerTitle className="g-sheet-title">{title}</DrawerTitle>
              {description && <DrawerDescription className="g-sheet-desc">{description}</DrawerDescription>}
            </div>
            <DrawerClose className="btn ghost icon" aria-label="Close"><Icon i={X} s={18} /></DrawerClose>
          </div>
          <div className="g-sheet-body">{children}</div>
          {footer && <div className="g-sheet-foot">{footer}</div>}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
