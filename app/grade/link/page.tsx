'use client';
/* Companion phone scanner opened from the QR code on the laptop's Scan tab. Credentials live in the URL hash
   (#<peerId>.<token>) so the page works as a static export and never sends the token in an HTTP request. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Ico from '@/components/icons';
import ScanTab from '@/components/grade/ScanTab';
import { Paper, scorePaper } from '@/lib/omr/store';
import { parseLinkHash, usePhoneSync } from '@/lib/omr/sync';

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function LinkedScanner({ peerId, token }: { peerId: string; token: string }) {
  const sync = usePhoneSync(peerId, token);
  const [papers, setPapers] = useState<Paper[]>([]);

  const pillState = sync.state === 'linked' ? 'connected'
    : sync.state === 'error' ? 'error'
    : sync.state === 'closed' ? 'idle'
    : 'waiting';
  const pillLabel = sync.state === 'linked' ? 'Linked to laptop · live'
    : sync.state === 'reconnecting' ? 'Reconnecting…'
    : sync.state === 'connecting' ? 'Linking to laptop…'
    : sync.state === 'error' ? 'Connection lost'
    : 'Disconnected';

  return (
    <div className="wrap g-page lnk-page">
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
              <b>{sync.sentCount} paper{sync.sentCount === 1 ? '' : 's'} sent to laptop</b>
              {sync.pendingCount > 0 && <span className="sc-note">{sync.pendingCount} waiting to sync…</span>}
            </div>
            {sync.error && <p className="sc-link-warn"><Ico n="warn" s={15} />{sync.error}</p>}
            {sync.recent.length > 0 && (
              <ul className="lnk-list">
                {sync.recent.map(({ paper, acked }) => {
                  const s = scorePaper(sync.exam!, paper.answers, paper.overrides);
                  return (
                    <li key={paper.id}>
                      <span className="lnk-item-score">{s.total ? `${s.score} / ${s.total}` : 'Saved'}</span>
                      <span className="lnk-item-meta">{clock(paper.at)}{s.flags ? ` · ${s.flags} to check` : ''}</span>
                      <span className="lnk-item-state" data-acked={acked || undefined}>
                        {acked ? <><Ico n="check" s={14} />Synced</> : 'Sending…'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      ) : (
        <div className="g-empty lnk-card">
          <Ico n={sync.state === 'error' ? 'warn' : 'phone'} s={30} />
          <b>
            {sync.state === 'connecting' || sync.state === 'reconnecting'
              ? 'Connecting to your laptop…'
              : sync.state === 'closed'
              ? 'Disconnected'
              : 'Could not reach your laptop'}
          </b>
          <p>
            {sync.error || (sync.state === 'closed'
              ? 'Scan the QR code in your laptop’s Scan tab to pair again.'
              : 'Keep the Scan tab open on your laptop while the handshake completes.')}
          </p>
          <div className="lnk-acts">
            {(sync.state === 'error' || sync.state === 'closed') && (
              <button type="button" className="btn primary" onClick={sync.retry}><Ico n="refresh" s={17} />Try again</button>
            )}
            <Link href="/grade/" className="btn ghost">Open Easecan</Link>
          </div>
        </div>
      )}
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
  if (!target) {
    return (
      <div className="wrap g-page lnk-page">
        <div className="g-empty lnk-card">
          <Ico n="qr" s={32} />
          <b>No link code found</b>
          <p>Open the Scan tab on your laptop and scan the QR code with your phone’s camera.</p>
          <Link href="/grade/" className="btn">Open Easecan</Link>
        </div>
      </div>
    );
  }
  return <LinkedScanner key={`${target.peerId}.${target.token}`} peerId={target.peerId} token={target.token} />;
}
