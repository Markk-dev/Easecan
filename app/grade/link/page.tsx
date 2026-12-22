'use client';
/* Companion phone scanner, opened from the QR code on the laptop's Scan tab or by typing the laptop's six-digit code.
   The link lives in the URL hash (#ec-482913.<token>, or #ec-482913 for a typed code) so the page works as a static
   export and never sends the token in an HTTP request. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Ico from '@/components/icons';
import CodeSlots from '@/components/grade/CodeSlots';
import ScanMenu from '@/components/grade/ScanMenu';
import ScanTab from '@/components/grade/ScanTab';
import LeaveGuard from '@/components/grade/LeaveGuard';
import { DeletePaperConfirm, SwipeDeleteRow, useCompact } from '@/components/grade/SwipeDelete';
import { Paper } from '@/lib/omr/store';
import { parseLinkHash, PhonePaper, showCode, usePhoneSync } from '@/lib/omr/sync';

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function LinkedScanner({ peerId, token }: { peerId: string; token: string }) {
  const sync = usePhoneSync(peerId, token);
  const compact = useCompact();
  const [papers, setPapers] = useState<Paper[]>([]);
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PhonePaper | null>(null);
  // the laptop's list is the truth: a paper deleted there leaves this phone too
  // (only a paper that was on the list and has left it: one still on its way, or held while its name is typed, stays)
  const ids = sync.papers.map(p => p.id).join(',');
  const listed = useRef(new Set<string>());
  useEffect(() => {
    const now = new Set(ids ? ids.split(',') : []); const gone = [...listed.current].filter(id => !now.has(id)); listed.current = now;
    if (gone.length) setPapers(l => l.filter(p => !gone.includes(p.id)));
  }, [ids]);
  const onLaptop = sync.papers.filter(p => p.synced).length;

  const pillState = sync.state === 'linked' ? 'connected'
    : sync.state === 'error' ? 'error'
    : sync.state === 'closed' ? 'idle'
    : 'waiting';
  const pillLabel = sync.state === 'linked' ? 'Linked to laptop'
    : sync.state === 'asking' ? 'Waiting for the laptop'
    : sync.state === 'reconnecting' ? 'Reconnecting…'
    : sync.state === 'connecting' ? 'Linking to laptop…'
    : sync.state === 'error' ? 'Connection lost'
    : 'Disconnected';

  return (
    <div className="wrap g-page lnk-page">
      <Link href="/grade/" className="g-back"><Ico n="left" s={18} />Exams</Link>
      <header className="lnk-head">
        <div className="lnk-bar">
          <span className="sc-status" data-state={pillState} aria-live="polite"><i aria-hidden />{pillLabel}</span>
          {sync.state === 'linked' || sync.state === 'reconnecting' ? (
            <button type="button" className="btn ghost sm" onClick={sync.disconnect}>Disconnect</button>
          ) : sync.state === 'error' ? (
            <button type="button" className="btn sm" onClick={sync.retry}><Ico n="refresh" s={16} />Try again</button>
          ) : null}
        </div>
        {sync.exam && (
          <>
            <h1>{sync.exam.title || 'Untitled exam'}</h1>
            <p className="lnk-sub">
              {sync.exam.subtitle ? `${sync.exam.subtitle} · ` : ''}
              {sync.exam.exam.gradable} items
            </p>
          </>
        )}
      </header>

      {sync.exam && sync.state !== 'closed' ? (
        <>
          <ScanTab
            e={sync.exam}
            papers={papers}
            setPapers={setPapers}
            onSaved={sync.sendPaper}
            onRemoved={sync.removePaper}
            hidePair
            mode="link"
          />
          <section className="lnk-sync" aria-live="polite">
            <div className="lnk-sync-head">
              <b>{onLaptop} paper{onLaptop === 1 ? '' : 's'} on the laptop</b>
              {sync.pendingCount > 0 && <span className="sc-note">{sync.pendingCount} sending…</span>}
            </div>
            {sync.error && <p className="sc-link-warn"><Ico n="warn" s={15} />{sync.error}</p>}
            {sync.papers.length > 0 && (
              <ul className="lnk-list">
                {sync.papers.map(p => (
                  <SwipeDeleteRow key={p.id} id={p.id} as="li" bg="#fffdf8" openId={swipedId} onOpenChange={setSwipedId} onDelete={() => setDeleting(p)}>
                    <div className="lnk-row-in">
                      <span className="lnk-item-score">{p.total ? `${p.score} / ${p.total}` : 'Saved'}</span>
                      <span className="lnk-item-meta">{p.name || clock(p.at)}{p.flags ? ` · ${p.flags} to check` : ''}</span>
                      <span className="lnk-item-state" data-acked={p.synced || undefined}>{p.synced ? <><Ico n="check" s={14} />On laptop</> : 'Sending…'}</span>
                      {compact ? (
                        <Ico n="chevron" s={16} className="r-go" />
                      ) : (
                        <button type="button" className="lnk-del" aria-label="Delete paper" onClick={() => setDeleting(p)}>
                          <Ico n="trash" s={16} />
                        </button>
                      )}
                    </div>
                  </SwipeDeleteRow>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <div className="g-empty lnk-card">
          <Ico n={sync.state === 'error' ? 'warn' : 'phone'} s={30} />
          <b>
            {sync.state === 'asking'
              ? 'Tap Allow on your laptop'
              : sync.state === 'connecting' || sync.state === 'reconnecting'
              ? 'Connecting to your laptop…'
              : sync.state === 'closed'
              ? 'Disconnected'
              : 'Could not reach your laptop'}
          </b>
          <p>
            {sync.state === 'asking'
              ? `Your laptop is asking whether to let this phone in (code ${showCode(peerId.slice(3))}).`
              : sync.error || (sync.state === 'closed'
              ? 'Scan the QR code in your laptop’s Scan tab, or type its code, to link again.'
              : 'Keep the Scan tab open on your laptop.')}
          </p>
          <div className="lnk-acts">
            {(sync.state === 'error' || sync.state === 'closed') && (
              <button type="button" className="btn primary" onClick={sync.retry}><Ico n="refresh" s={17} />Try again</button>
            )}
            {(sync.state === 'error' || sync.state === 'closed' || sync.state === 'asking') && (
              <button type="button" className="btn" onClick={() => { history.replaceState(null, '', location.pathname); dispatchEvent(new HashChangeEvent('hashchange')); }}>Enter code</button>
            )}
          </div>
        </div>
      )}
      <DeletePaperConfirm
        open={!!deleting}
        summary={deleting ? `${deleting.name || `Scanned at ${clock(deleting.at)}`}${deleting.total ? ` · ${deleting.score} of ${deleting.total}` : ''}` : undefined}
        body="This removes the graded paper from your laptop. You can scan the sheet again if you need it back."
        onCancel={() => setDeleting(null)}
        onConfirm={() => { if (deleting) { sync.removePaper(deleting.id); setDeleting(null); } }}
      />
      <LeaveGuard active={sync.state === 'linked'} title="Disconnect from the laptop?" leave="Disconnect and leave"
        body="Leaving the scanner cuts the link to your laptop. Papers already sent stay on the laptop." onLeave={sync.disconnect} />
    </div>
  );
}

/** no link in the address: type the six digits the laptop shows */
function CodeEntry() {
  const [code, setCode] = useState('');
  const [camera, setCamera] = useState(false);
  const go = (c: string) => { if (/^\d{6}$/.test(c)) location.hash = `ec-${c}`; };
  return (
    <div className="wrap g-page lnk-page">
      <Link href="/grade/" className="g-back"><Ico n="left" s={18} />Exams</Link>
      <form className="g-empty lnk-card lnk-code" onSubmit={ev => { ev.preventDefault(); go(code); }}>
        <Ico n="phone" s={30} />
        <b>Link this phone to your laptop</b>
        <p>Type the six-digit code from the Scan tab on your laptop, or scan its QR code.</p>
        <CodeSlots value={code} autoFocus onChange={c => { setCode(c); if (c.length === 6) go(c); }} />
        <div className="lnk-acts">
          <button type="submit" className="btn primary" disabled={code.length !== 6}>Link</button>
          <button type="button" className="btn" onClick={() => setCamera(true)}><Ico n="qr" s={18} />Scan QR code</button>
        </div>
      </form>
      <ScanMenu open={camera} onClose={() => setCamera(false)} start="qr" />
    </div>
  );
}

export default function LinkPage() {
  const [target, setTarget] = useState<{ peerId: string; token: string } | null | undefined>(undefined);

  useEffect(() => {
    const read = () => setTarget(parseLinkHash(window.location.hash));
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  if (target === undefined) return null;
  if (!target) return <CodeEntry />;
  return <LinkedScanner key={`${target.peerId}.${target.token}`} peerId={target.peerId} token={target.token} />;
}
