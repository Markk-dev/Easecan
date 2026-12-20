'use client';
/* While a phone and a laptop are linked, leaving the page that holds the link cuts it. This asks first, wherever the
   leaving comes from: a link in the app (Records, Exams, the logo), the browser's Back, or closing or reloading the tab.
   Moving between the exam's own tabs (Key, Sheet, Scan, Results) is not leaving, and is never asked about.
   - links: a click on any link to another page is held back (in the capture phase, before the router sees it);
   - Back: one extra history entry for this same page is kept on top while the link is up, so Back lands on it and can
     be asked about; Leave then goes back for real;
   - closing or reloading: only the browser's own question can be asked there. */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Panel from './Panel';

const page = (u: string) => new URL(u, location.href).pathname.replace(/\/+$/, '');

export default function LeaveGuard({ active, title, body, leave, onLeave }: {
  active: boolean; title: string; body: string; leave: string;
  /** cut the link: called before the page is left */
  onLeave: () => void;
}) {
  const router = useRouter();
  const [ask, setAsk] = useState<null | (() => void)>(null);
  const onLeaveRef = useRef(onLeave); onLeaveRef.current = onLeave;
  const going = useRef(false);

  useEffect(() => {
    if (!active) return;
    going.current = false;
    const unload = (ev: BeforeUnloadEvent) => { if (!going.current) { ev.preventDefault(); ev.returnValue = ''; } };
    const click = (ev: MouseEvent) => {
      if (going.current || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const to = new URL(a.href, location.href);
      if (to.origin !== location.origin || page(to.href) === page(location.href)) return; // another site opens its own way; this page is not left
      ev.preventDefault(); ev.stopPropagation();
      setAsk(() => () => router.push(to.pathname + to.search + to.hash));
    };
    // the extra entry for Back
    const mark = () => history.pushState({ ...(history.state || {}), __stay: true }, '', location.href);
    if (!history.state?.__stay) mark();
    const back = () => {
      if (going.current || history.state?.__stay) return;
      mark(); // stay put while asking
      setAsk(() => () => history.go(-2)); // past the extra entry, to where Back was going
    };
    window.addEventListener('beforeunload', unload); document.addEventListener('click', click, true); window.addEventListener('popstate', back);
    return () => {
      window.removeEventListener('beforeunload', unload); document.removeEventListener('click', click, true); window.removeEventListener('popstate', back);
      // the link is down and the page stays: take the extra entry away again, so Back works as usual
      if (!going.current && history.state?.__stay) { going.current = true; history.back(); setTimeout(() => { going.current = false; }, 300); }
    };
  }, [active, router]);

  const go = () => { const then = ask; going.current = true; setAsk(null); onLeaveRef.current(); then?.(); };
  return (
    <Panel open={!!ask} onClose={() => setAsk(null)} title={title} width={420}
      footer={<><button type="button" className="btn ghost" onClick={() => setAsk(null)}>Stay</button><button type="button" className="btn primary" onClick={go}>{leave}</button></>}>
      <p className="g-leave">{body}</p>
    </Panel>
  );
}
