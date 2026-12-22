'use client';
/* Everything the grader opens on top of a page (a paper's review, folders, the class list, every item) opens in one kind
   of panel: a dialog in the middle of a tablet's or computer's screen, and on a phone a drawer that slides up from the
   bottom, where a thumb can swipe it away. Built on Base UI (the drawer is reUI's), in Easecan's colours.
   A panel with several steps (ScanMenu.tsx) names the one it is on in `step`: its edge then glides to the next step's
   height, and the words and the content cross over (Swap below). */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import Ico from '@/components/icons';
import { Drawer as BaseDrawer } from '@base-ui/react/drawer';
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

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const GLIDE = { duration: 420, easing: 'cubic-bezier(.32, .72, 0, 1)' };

/** What is in the panel. When the step changes, the panel's edge moves from where it was to where the new step puts it.
    A drawer stands on the bottom of the screen, so it only has to slide, with paper under it if it gets shorter; a
    dialog in the middle of the screen changes height. */
function Sheet({ step, children }: { step?: string; children: React.ReactNode }) {
  const el = useRef<HTMLDivElement>(null); const h = useRef(0); const run = useRef<Animation | null>(null); const at = useRef(step);
  useLayoutEffect(() => {
    const box = el.current!.closest<HTMLElement>('[data-slot=drawer-popup], .g-dlg')!;
    const ro = new ResizeObserver(() => { h.current = box.offsetHeight; });
    ro.observe(box); return () => { ro.disconnect(); run.current?.cancel(); };
  }, []);
  useLayoutEffect(() => {
    if (at.current === step) return; at.current = step;
    const box = el.current!.closest<HTMLElement>('[data-slot=drawer-popup], .g-dlg')!; const drawer = !box.classList.contains('g-dlg');
    // where its edge is now, in the middle of an earlier glide too
    let from = h.current; const t = run.current?.effect?.getComputedTiming().progress;
    if (drawer && run.current && t != null) from -= Number(box.dataset.glide) * (1 - t);
    run.current?.cancel(); run.current = null;
    const by = box.offsetHeight - from; if (!from || Math.abs(by) < 1 || calm()) return;
    const a = drawer ? box.animate([{ translate: `0 ${by}px` }, { translate: '0 0' }], GLIDE) : box.animate([{ height: `${from}px` }, { height: `${from + by}px` }], GLIDE);
    box.dataset.glide = String(by); box.style.setProperty('--bleed', `${Math.ceil(48 + Math.max(0, -by))}px`);
    a.onfinish = () => { run.current = null; delete box.dataset.glide; box.style.removeProperty('--bleed'); };
    run.current = a;
  }, [step]);
  return <div ref={el} className="g-sheet">{children}</div>;
}

const CROSS = 260; // ms: the same as .g-swap in grade.css
/** Its content for the step `k`. When the step changes, the one before stays a moment, going out as the new one comes in. */
export function Swap({ k, className = '', children }: { k?: string; className?: string; children: React.ReactNode }) {
  const last = useRef<{ k?: string; node: React.ReactNode }>({ k, node: children });
  const [now, setNow] = useState(k); const [out, setOut] = useState<{ k?: string; node: React.ReactNode } | null>(null);
  if (now !== k) { setNow(k); setOut(last.current); }
  useLayoutEffect(() => { last.current = { k, node: children }; });
  useEffect(() => { if (!out) return; const t = setTimeout(() => setOut(null), CROSS); return () => clearTimeout(t); }, [out]);
  return (
    <span className={`g-swap ${className}`} data-moving={out ? '' : undefined}>
      {out && out.k !== k && <span key={out.k ?? ''} className="g-swap-out" aria-hidden inert>{out.node}</span>}
      <span key={k ?? ''} className="g-swap-in">{children}</span>
    </span>
  );
}

export default function Panel({ open, onClose, title, description, lead, footer, width = 440, step, children }: {
  open: boolean; onClose: () => void; title: React.ReactNode; description?: React.ReactNode;
  /** something before the title, such as a score */
  lead?: React.ReactNode; footer?: React.ReactNode; width?: number;
  /** which of its steps it is on, for a panel that has more than one */
  step?: string; children: React.ReactNode;
}) {
  const phone = usePhone();
  const change = (o: boolean) => { if (!o) onClose(); };
  const close = <Ico n="x" s={18} />;
  const cross = (x: React.ReactNode) => (step === undefined ? x : <Swap k={step}>{x}</Swap>);
  const body = (
    <>
      <div className="g-sheet-body">{cross(children)}</div>
      {footer && <div className="g-sheet-foot">{footer}</div>}
    </>
  );
  if (!phone) return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Portal>
        <Dialog.Backdrop className="g-dlg-back" />
        <Dialog.Popup className="g-dlg" style={{ width: `min(${width}px, calc(100vw - 48px))` }}>
          <Sheet step={step}>
            <div className="g-sheet-head">
              {lead}
              <div className="g-sheet-titles">
                <Dialog.Title className="g-sheet-title">{cross(title)}</Dialog.Title>
                {description && <Dialog.Description className="g-sheet-desc">{cross(description)}</Dialog.Description>}
              </div>
              <Dialog.Close className="btn ghost icon" aria-label="Close">{close}</Dialog.Close>
            </div>
            {body}
          </Sheet>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
  // the keyboard: the drawer moves up to stand on it (grade.css)
  return (
    <Drawer open={open} onOpenChange={change} swipeDirection="down" showSwipeHandle>
      <BaseDrawer.VirtualKeyboardProvider>
        <DrawerContent style={{ '--drawer-content-max-height': 'calc(100dvh - 20px - var(--drawer-keyboard-inset, 0px))' } as unknown as React.CSSProperties}>
          <Sheet step={step}>
            <div className="g-sheet-head">
              {lead}
              <div className="g-sheet-titles">
                <DrawerTitle className="g-sheet-title">{cross(title)}</DrawerTitle>
                {description && <DrawerDescription className="g-sheet-desc">{cross(description)}</DrawerDescription>}
              </div>
              <DrawerClose className="btn ghost icon" aria-label="Close">{close}</DrawerClose>
            </div>
            {body}
          </Sheet>
        </DrawerContent>
      </BaseDrawer.VirtualKeyboardProvider>
    </Drawer>
  );
}
