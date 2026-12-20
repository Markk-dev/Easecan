'use client';
/* Scanning: the camera (Scanner.tsx) or photos, and on a laptop the card that links a phone. */
import { useCallback, useEffect, useRef, useState } from 'react';
import Ico from '@/components/icons';
import { GradeExam, layoutOf, Paper, paperVerdict, scorePaper, uid } from '@/lib/omr/store';
import type { ScanResult } from '@/lib/omr/scan';
import { PAPERS } from '@/lib/omr/sheet';
import type { HostSync } from '@/lib/omr/sync';
import { toast } from '@/lib/toast';
import CodeSlots from './CodeSlots';
import { usePhone } from './Panel';
import QrCode from './QrCode';
import { makeReader, Reader } from './reader';
import Scanner, { Saved } from './Scanner';
import { SwipeDeleteRow } from './SwipeDelete';

async function decodeBitmap(f: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(f, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  } catch {
    return await createImageBitmap(f);
  }
}

const linkHost = () => (typeof window === 'undefined' ? '' : window.location.host);
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function ScanTab({
  e, papers, setPapers, review, onDelete, toResults, sync, onSaved, onRemoved, hidePair, mode = 'local',
}: {
  e: GradeExam;
  papers: Paper[];
  setPapers: (f: (p: Paper[]) => Paper[]) => void;
  review?: (id: string) => void;
  onDelete?: (p: Paper) => void;
  toResults?: () => void;
  sync?: HostSync;
  onSaved?: (p: Paper) => void;
  onRemoved?: (paperId: string) => void;
  hidePair?: boolean;
  mode?: 'local' | 'link';
}) {
  const linkedMode = mode === 'link';
  const phone = usePhone();
  const [showPhonePair, setShowPhonePair] = useState(false);
  const [how, setHow] = useState<'qr' | 'code'>('qr'); // the phone link: its QR code or the code to type
  const [copied, setCopied] = useState(false);
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  const [busyFiles, setBusyFiles] = useState(0);
  const [reader, setReader] = useState<Reader | null>(null);
  const eRef = useRef(e); eRef.current = e;
  const layout = useRef(layoutOf(e)); layout.current = layoutOf(e);
  const onSavedRef = useRef(onSaved); onSavedRef.current = onSaved;
  const onRemovedRef = useRef(onRemoved); onRemovedRef.current = onRemoved;
  const copyTimer = useRef<number | null>(null);
  const autoStarted = useRef(false);

  useEffect(() => { const r = makeReader(); setReader(r); return () => r.close(); }, []);
  useEffect(() => () => { if (copyTimer.current !== null) clearTimeout(copyTimer.current); }, []);
  // Auto-generate the pairing QR when opening Scan on a laptop/tablet (kept collapsed on phones unless tapped)
  useEffect(() => {
    if (hidePair || !sync || autoStarted.current) return;
    if (window.matchMedia('(max-width: 720px)').matches) return;
    autoStarted.current = true;
    sync.start();
  }, [hidePair, sync]);

  const papersNow = useRef(papers); papersNow.current = papers;
  /** On a linked phone a paper from the camera is held here until the teacher moves on (Next, or closing the camera), and
      only then sent, with the name typed for it: the laptop never gets a paper whose name is still being typed. */
  const held = useRef(new Map<string, Paper>());
  /** keep a read: saved here (and sent to the laptop from a linked phone). From the camera the warnings go back to the
      scanner's island; from photos they are toasts. */
  const save = useCallback((r: ScanResult, source: Paper['source'], hold = false): Saved => {
    const curExam = eRef.current;
    const p: Paper = { id: uid(), at: Date.now(), studentId: '', name: '', answers: r.answers, overrides: {}, source, ...scorePaper(curExam, r.answers, {}) };
    // sheets carry no student ID, so a sheet scanned twice shows up as the very same answers
    const marks = (a: ScanResult['answers']) => a.map(x => x.marked.join('')).join('|');
    const same = papersNow.current.find(x => marks(x.answers) === marks(r.answers) && r.answers.some(a => a.marked.length)) || null;
    setPapers(list => [p, ...list]);
    if (hold) held.current.set(p.id, p); else onSavedRef.current?.(p);
    if (source === 'photo') {
      if (same) toast('Same answers as a paper already scanned', { kind: 'warn', body: `${same.name || 'An earlier paper'} has the very same marks.`, action: { label: 'Undo', run: () => remove(p.id) } });
      else if (r.detectedPaper && r.detectedPaper !== curExam.paper) toast.info(`Matched ${PAPERS[r.detectedPaper].label} sheet`, 'Read with the layout it was printed on.');
    }
    return { paper: p, dup: same };
  }, [setPapers]); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = useCallback((id: string) => {
    setPapers(l => l.filter(x => x.id !== id));
    if (held.current.delete(id)) return; // never sent: nothing to take back on the laptop
    onRemovedRef.current?.(id);
  }, [setPapers]);
  const camSave = useCallback((r: ScanResult) => save(r, 'camera', linkedMode), [save, linkedMode]);
  /** The teacher is done with a paper (Next): the name typed for it is kept, and a paper held on a linked phone is sent
      now, with that name. A paper already sent (a photo) is sent again with its name. */
  const finish = useCallback((id: string, name: string) => {
    const was = held.current.get(id); held.current.delete(id);
    const p = was || papersNow.current.find(x => x.id === id); if (!p) return;
    const named = name ? { ...p, name } : p;
    if (name) setPapers(list => list.map(x => (x.id === id ? { ...x, name } : x)));
    if (was || name) onSavedRef.current?.(named);
  }, [setPapers]);
  /** anything still held goes out as it is: closing the camera, or leaving the page, never loses a paper */
  const sendHeld = useCallback(() => { for (const id of [...held.current.keys()]) finish(id, ''); }, [finish]);
  useEffect(() => sendHeld, [sendHeld]);
  const closeCam = useCallback(() => { sendHeld(); setOn(false); }, [sendHeld]);

  const addPhotos = async (files: FileList) => {
    const list = [...files].filter(f => /^image\//.test(f.type)); if (!list.length || !reader) return;
    setBusyFiles(list.length); let ok = 0; const bad: string[] = [];
    for (const f of list) {
      try {
        const bmp = await decodeBitmap(f);
        const k = Math.min(1, 4032 / Math.max(bmp.width, bmp.height)); const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
        let r: ScanResult;
        if (typeof OffscreenCanvas !== 'undefined') r = await reader!.scan({ bitmap: bmp, w, h }, layout.current); // its pixels are read in the worker
        else {
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0, w, h); bmp.close?.();
          r = await reader!.scan(g.getImageData(0, 0, w, h), layout.current); c.width = c.height = 0;
        }
        if (r.ok) { save(r, 'photo'); ok++; } else bad.push(`${f.name}${r.reason ? ` (${r.reason})` : ''}`);
      } catch { bad.push(f.name); }
      setBusyFiles(n => n - 1);
    }
    if (ok) toast.success(`${ok} paper${ok > 1 ? 's' : ''} ${linkedMode ? 'sent' : 'graded'}`);
    if (bad.length) toast.warn(`${bad.length} photo${bad.length > 1 ? 's' : ''} not read`, 'Keep the sheet flat and in view.', bad.slice(0, 3));
  };
  const copyUrl = () => {
    if (!sync?.url) return;
    navigator.clipboard?.writeText(sync.url).then(() => {
      setCopied(true);
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    }).catch(() => toast.warn('Could not copy link'));
  };
  const keyed = Object.keys(e.key).length;
  const showPairCard = !hidePair && !!sync && (!phone || showPhonePair || sync.state === 'connected' || sync.recent.length > 0);
  const recentLive = sync ? sync.recent.map(p => papers.find(x => x.id === p.id)).filter((p): p is Paper => !!p).slice(0, 8) : [];

  const local = (quiet: boolean) => (
    <div className="sc-bar" data-quiet={quiet || undefined}>
      {!quiet && <div className="sc-art" aria-hidden><Ico n="scan" s={26} /></div>}
      <div className="sc-text">
        <h2>{quiet ? 'No phone at hand?' : linkedMode ? 'Scan to laptop' : 'Scan papers'}</h2>
        {!quiet && <p>{linkedMode ? 'Each sheet goes straight to your laptop.' : 'One sheet at a time, filling most of the screen.'}</p>}
      </div>
      <div className="sc-acts">
        <button className={quiet ? 'btn sm' : 'btn primary'} onClick={() => setOn(true)}><Ico n="camera" s={quiet ? 17 : 19} />{quiet ? 'Use this camera' : 'Open camera'}</button>
        <label className={quiet ? 'btn ghost sm' : 'btn'} aria-busy={busyFiles > 0} aria-disabled={!reader}>{!busyFiles && <Ico n="photos" s={quiet ? 17 : 19} />}{busyFiles ? `Reading ${busyFiles}…` : 'Add photos'}<input type="file" accept="image/*" multiple hidden onChange={ev => { if (ev.target.files) addPhotos(ev.target.files); ev.target.value = ''; }} /></label>
      </div>
    </div>
  );

  return (
    <div className="g-panel">
      {/* on a laptop the phone is the scanner: its link comes first, this computer's own camera after it, quietly */}
      {showPairCard && sync && (() => {
        const ready = sync.state === 'waiting' && !!sync.url && !!sync.code && !sync.asking;
        return (
          <>
            {/* how the link stands, on its own line above the card */}
            <div className="sc-link-top">
              <span className="sc-status" data-state={sync.state === 'starting' ? 'waiting' : sync.state} aria-live="polite">
                <i aria-hidden />
                {sync.state === 'connected' ? `${sync.device} linked`
                  : sync.state === 'waiting' ? 'Waiting for phone'
                  : sync.state === 'starting' ? 'Creating link code…'
                  : sync.state === 'error' ? 'Could not connect'
                  : 'Not linked'}
              </span>
            </div>
            <section className="sc-link" aria-label="Link a phone">
              <div className="sc-qr" data-state={sync.state} data-how={ready ? how : undefined}>
                {ready ? (
                  // the QR code or the typed code, one at a time: the switch slides one out and the other in. The code
                  // is not boxed in the QR square: the frame widens and fades, and the digits stand in their own slots.
                  <div className="sc-swap">
                    <div className="sc-face sc-face-qr" data-on={how === 'qr'} aria-hidden={how !== 'qr'}><QrCode value={sync.url!} /></div>
                    <div className="sc-face sc-face-code" data-on={how === 'code'} aria-hidden={how !== 'code'}>
                      <CodeSlots value={sync.code!} />
                      <span className="sc-host">{linkHost()}/grade/link</span>
                    </div>
                  </div>
                ) : sync.state === 'connected' ? (
                  <div className="sc-qr-ph" aria-hidden><Ico n="phone" s={46} /></div>
                ) : sync.state === 'starting' || sync.state === 'waiting' ? (
                  <div className="sc-qr-ph"><Ico n="qr" s={28} /><span>Preparing…</span></div>
                ) : (
                  <div className="sc-qr-ph"><Ico n={sync.state === 'error' ? 'warn' : 'qr'} s={28} /><span>{sync.state === 'error' ? 'Offline' : 'Paused'}</span></div>
                )}
              </div>
              <div className="sc-link-body">
                <h2>{sync.state === 'connected' ? 'Scanning from your phone' : 'Scan with your phone'}</h2>
                {sync.asking ? (
                  <div className="sc-ask" role="alert">
                    <b>{sync.asking} wants to link</b>
                    <span>Allow it only if it is your phone.</span>
                    <div className="sc-link-acts">
                      <button type="button" className="btn primary sm" onClick={sync.allow}><Ico n="check" s={16} />Allow</button>
                      <button type="button" className="btn ghost sm" onClick={sync.deny}>Deny</button>
                    </div>
                  </div>
                ) : ready ? (
                  <>
                    <div className="seg sc-switch" role="group" aria-label="Link with" data-how={how}>
                      <button type="button" aria-pressed={how === 'qr'} onClick={() => setHow('qr')}><Ico n="qr" s={15} />QR code</button>
                      <button type="button" aria-pressed={how === 'code'} onClick={() => setHow('code')}><Ico n="key" s={15} />Code</button>
                    </div>
                    <p className="sc-how">
                      <span data-on={how === 'qr'} aria-hidden={how !== 'qr'}>Point your phone’s camera at the code.</span>
                      <span data-on={how === 'code'} aria-hidden={how !== 'code'}>Open the link on your phone and type the code.</span>
                    </p>
                  </>
                ) : (
                  <p>{sync.state === 'connected' ? 'Papers show here as you scan.' : 'Each paper you scan comes straight here.'}</p>
                )}
                {sync.isLocalhost && sync.state !== 'connected' && (
                  <p className="sc-link-warn"><Ico n="warn" s={15} />Phones can’t open localhost. Open the app’s https link on your phone.</p>
                )}
                {sync.plainHttp && !sync.isLocalhost && sync.state !== 'connected' && (
                  <p className="sc-link-warn"><Ico n="warn" s={15} />Phone cameras need an https link. On this one, phones can only add photos.</p>
                )}
                {sync.state === 'error' && sync.error && (
                  <p className="sc-link-warn"><Ico n="warn" s={15} />{sync.error}</p>
                )}
                <div className="sc-link-acts">
                  {sync.state === 'waiting' && (
                    <>
                      <button type="button" className="btn ghost sm" onClick={copyUrl}><Ico n={copied ? 'check' : 'copy'} s={16} />{copied ? 'Copied' : 'Copy link'}</button>
                      <button type="button" className="btn ghost sm" onClick={sync.refresh}><Ico n="refresh" s={16} />New code</button>
                    </>
                  )}
                  {sync.state === 'connected' && (
                    <>
                      <button type="button" className="btn sm" onClick={sync.refresh}><Ico n="qr" s={16} />Switch phone</button>
                      <button type="button" className="btn ghost sm" onClick={sync.stop}>Disconnect</button>
                    </>
                  )}
                  {(sync.state === 'idle' || sync.state === 'error') && (
                    <button type="button" className="btn sm" onClick={sync.start}>
                      <Ico n={sync.state === 'error' ? 'refresh' : 'qr'} s={16} />{sync.state === 'error' ? 'Try again' : 'Show QR code'}
                    </button>
                  )}
                </div>
              </div>
            </section>
          </>
        );
      })()}

      {local(showPairCard)}
      {(!keyed || (toResults && papers.length > 0)) && (
        <div className="sc-under">
          {!keyed && <span className="sc-note"><Ico n="warn" s={16} />{linkedMode ? 'No answer key on the laptop yet.' : 'Set the key first to see scores.'}</span>}
          {toResults && papers.length > 0 && <button className="link" onClick={toResults}>{papers.length} paper{papers.length > 1 ? 's' : ''} scanned</button>}
        </div>
      )}

      {!hidePair && sync && !showPairCard && (
        <button type="button" className="btn ghost sm sc-pair-toggle" onClick={() => { setShowPhonePair(true); sync.start(); }}>
          <Ico n="qr" s={17} />Link another phone
        </button>
      )}

      {!hidePair && sync && recentLive.length > 0 && (
        <section className="sc-recent" aria-label="Synced papers">
          <div className="sc-recent-head">
            <h3>Synced this session</h3>
            <span>{recentLive.length}{sync.syncedCount > recentLive.length ? ` of ${sync.syncedCount}` : ''} paper{recentLive.length === 1 ? '' : 's'}</span>
            {toResults && <button type="button" className="link" onClick={toResults}>Open results</button>}
          </div>
          <div className="r-list">
            {recentLive.map(p => {
              const s = scorePaper(e, p.answers, p.overrides);
              const pass = paperVerdict(e, p.answers, p.overrides) !== 'fail';
              const pct = s.total ? Math.round((100 * s.score) / s.total) : 0;
              const row = (
                <button type="button" className="sc-rec-row" onClick={() => review?.(p.id)}>
                  <div className="score-ring sm" data-pass={pass} style={{ '--p': pct } as React.CSSProperties}>{s.total ? s.score : <Ico n="check" s={16} />}</div>
                  <div className="sc-rec-info">
                    <b>{p.name || 'Scanned paper'}</b>
                    <span>{clock(p.at)}{s.flags ? ` · ${s.flags} to check` : ''}</span>
                  </div>
                  <span className="sc-rec-score">{s.total ? `${s.score} / ${s.total}` : 'Saved'}</span>
                  <Ico n="chevron" s={16} className="r-go" />
                </button>
              );
              return onDelete ? (
                <SwipeDeleteRow key={p.id} id={p.id} bg="var(--surface-page)" openId={swipedId} onOpenChange={setSwipedId} onDelete={() => onDelete(p)}>
                  {row}
                </SwipeDeleteRow>
              ) : <div key={p.id}>{row}</div>;
            })}
          </div>
        </section>
      )}

      {on && reader && (
        <Scanner e={e} reader={reader} linked={linkedMode} count={papers.length}
          save={camSave} finish={finish} undo={remove} review={review} onClose={closeCam} />
      )}
    </div>
  );
}
