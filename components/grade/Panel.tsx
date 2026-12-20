'use client';
/* Everything the grader opens on top of a page (a paper's review, folders, the class list, every item) opens in one kind
   of panel: a dialog in the middle of a tablet's or computer's screen, and on a phone a drawer that slides up from the
   bottom, where a thumb can swipe it away. Built on Base UI (the drawer is reUI's), in Easecan's colours. */
import { useEffect, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import Ico from '@/components/icons';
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
  const change = (o: boolean) => { if (!o) onClose(); };
  const close = <Ico n="x" s={18} />;
  const body = (
    <>
      <div className="g-sheet-body">{children}</div>
      {footer && <div className="g-sheet-foot">{footer}</div>}
    </>
  );
  if (!phone) return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Portal>
        <Dialog.Backdrop className="g-dlg-back" />
        <Dialog.Popup className="g-dlg" style={{ width: `min(${width}px, calc(100vw - 48px))` }}>
          <div className="g-sheet">
            <div className="g-sheet-head">
              {lead}
              <div className="g-sheet-titles">
                <Dialog.Title className="g-sheet-title">{title}</Dialog.Title>
                {description && <Dialog.Description className="g-sheet-desc">{description}</Dialog.Description>}
              </div>
              <Dialog.Close className="btn ghost icon" aria-label="Close">{close}</Dialog.Close>
            </div>
            {body}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
  return (
    <Drawer open={open} onOpenChange={change} swipeDirection="down" showSwipeHandle>
      <DrawerContent style={{ '--drawer-content-max-height': 'calc(100dvh - 20px)' } as unknown as React.CSSProperties}>
        <div className="g-sheet">
          <div className="g-sheet-head">
            {lead}
            <div className="g-sheet-titles">
              <DrawerTitle className="g-sheet-title">{title}</DrawerTitle>
              {description && <DrawerDescription className="g-sheet-desc">{description}</DrawerDescription>}
            </div>
            <DrawerClose className="btn ghost icon" aria-label="Close">{close}</DrawerClose>
          </div>
          {body}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
