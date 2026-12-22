'use client';
/* What the bar's Scan button opens: two ways to make this phone a laptop's scanner. The laptop's Scan tab shows a QR
   code and six digits; the phone reads the first with its camera here in the app, or the digits are typed. Either way it
   goes on to the link page (app/grade/link), which does the linking. */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Ico from '@/components/icons';
import { linkInQr } from '@/lib/omr/sync';
import { qrReader } from '@/lib/qr';
import { cameraTrouble, openCamera } from './camera';
import CodeSlots from './CodeSlots';
import Panel from './Panel';

export type ScanWay = 'pick' | 'qr' | 'code';
const TITLE: Record<ScanWay, string> = { pick: 'Scan for your laptop', qr: 'Scan the QR code', code: 'Type the code' };
const LOOK_EVERY = 110; // ms between two looks for the code

export default function ScanMenu({ open, onClose, start = 'pick' }: { open: boolean; onClose: () => void; start?: ScanWay }) {
  const router = useRouter();
  const [way, setWay] = useState<ScanWay>(start);
  const [code, setCode] = useState('');
  const [was, setWas] = useState(open);
  if (was !== open) { setWas(open); if (open) { setWay(start); setCode(''); } } // each time from the start
  /** on to the link page; there already, only its hash changes */
  const link = (hash: string) => {
    onClose();
    if (location.pathname.startsWith('/grade/link')) location.hash = hash; else router.push(`/grade/link/#${hash}`);
  };
  const type = (c: string) => { setCode(c); if (c.length === 6) link(`ec-${c}`); };

  return (
    <Panel open={open} onClose={onClose} title={TITLE[way]} width={420} step={way}
      description={way === 'pick' ? 'Open an exam’s Scan tab on the laptop.' : way === 'qr' ? 'Point the camera at the laptop’s code.' : 'The six digits on the laptop.'}>
      {way === 'pick' && (
        <div className="sm-ways">
          <button type="button" className="sm-way" onClick={() => setWay('qr')}>
            <Ico n="qr" s={30} className="sm-ico" /><span><b>Scan the QR code</b>Links at once, nothing to type</span><Ico n="right" s={18} />
          </button>
          <button type="button" className="sm-way" onClick={() => setWay('code')}>
            <Ico n="code" s={30} className="sm-ico" /><span><b>Type the code</b>Six digits, then Allow on the laptop</span><Ico n="right" s={18} />
          </button>
          <p className="sm-note">Grading on this device alone? Open an exam and use its own Scan tab.</p>
        </div>
      )}
      {way === 'code' && (
        <form className="sm-code" onSubmit={ev => { ev.preventDefault(); if (code.length === 6) link(`ec-${code}`); }}>
          <CodeSlots value={code} autoFocus onChange={type} />
          <button type="button" className="btn ghost" onClick={() => setWay('qr')}><Ico n="qr" s={18} />Scan the QR code instead</button>
        </form>
      )}
      {way === 'qr' && (
        <div className="sm-qr">
          <QrCamera onFound={link} />
          <button type="button" className="btn ghost" onClick={() => setWay('code')}>Type the code instead</button>
        </div>
      )}
    </Panel>
  );
}

/** the camera, looking for the laptop's code until it finds it */
function QrCamera({ onFound }: { onFound: (hash: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onFound); found.current = onFound;
  const [state, setState] = useState<'start' | 'look' | 'got'>('start');
  const [say, setSay] = useState('Starting the camera…');
  const [trouble, setTrouble] = useState('');
  useEffect(() => {
    const v = video.current!; let alive = true; let stream: MediaStream | null = null;
    (async () => {
      try {
        const reader = qrReader(); reader.catch(() => { /* reported below, once the camera is open */ });
        if (!(await openCamera(v, () => alive, s => { stream = s; }, () => setSay('Trying another camera…')))) return;
        if (!alive) return;
        setState('look'); setSay('Looking for the code…');
        const read = await reader;
        while (alive) {
          const text = document.hidden ? null : await read(v); if (!alive) return;
          const hash = text ? linkInQr(text) : null;
          if (hash) { setState('got'); setSay('Found it'); navigator.vibrate?.(30); v.pause(); await new Promise(r => setTimeout(r, 260)); if (alive) found.current(hash); return; }
          if (text) setSay('That is not the code from Easecan’s Scan tab');
          await new Promise(r => setTimeout(r, LOOK_EVERY));
        }
      } catch (err) { if (alive) setTrouble(cameraTrouble(err, 'type the code')); }
    })();
    return () => { alive = false; stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  if (trouble) return <div className="sm-cam" data-state="off"><p role="alert"><Ico n="warn" s={26} />{trouble}</p></div>;
  return (
    <div className="sm-cam" data-state={state}>
      <video ref={video} playsInline muted autoPlay />
      <i className="sm-frame" aria-hidden />
      <span className="sm-say" role="status">{say}</span>
    </div>
  );
}
