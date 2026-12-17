'use client';
/* Scanning. The camera reads continuously in a worker; a paper is saved when two reads in a row agree (so a moving or
   blurred frame never counts), then the scanner waits for the next paper. Photos can be added instead of the camera. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Images, Lightning, X } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { GradeExam, layoutOf, Paper, rosterMap, scorePaper, uid } from '@/lib/omr/store';
import type { ScanResult } from '@/lib/omr/scan';
import { PAPERS, SheetLayout } from '@/lib/omr/sheet';
import { toast } from '@/lib/toast';

type Job = { kind: 'scan'; frame: ArrayBuffer; w: number; h: number; layout: SheetLayout; seq: number };
type Reader = { run: (img: ImageData, layout: SheetLayout) => Promise<ScanResult>; close: () => void };

/** a worker when the browser allows one, otherwise the same code on the page */
function makeReader(): Reader {
  try {
    const w = new Worker(new URL('../../lib/omr/worker.ts', import.meta.url));
    let seq = 0; const wait = new Map<number, (r: ScanResult) => void>(); const fail = new Map<number, (e: Error) => void>();
    w.onmessage = (ev) => { const m = ev.data; if (m.kind === 'scan') { wait.get(m.seq)?.(m.res); } else if (m.kind === 'error') fail.get(m.seq)?.(new Error(m.message)); wait.delete(m.seq); fail.delete(m.seq); };
    return {
      run: (img, layout) => new Promise((res, rej) => { const s = ++seq; wait.set(s, res); fail.set(s, rej); const job: Job = { kind: 'scan', frame: img.data.buffer as ArrayBuffer, w: img.width, h: img.height, layout, seq: s }; w.postMessage(job, [job.frame]); }),
      close: () => w.terminate(),
    };
  } catch {
    return {
      run: async (img, layout) => { const S = await import('@/lib/omr/scan'); return S.scanSheet(S.toGray(img.data, img.width, img.height), layout); },
      close: () => {},
    };
  }
}
let actx: AudioContext | null = null;
function beep(ok = true) {
  try {
    actx ||= new AudioContext(); const a = actx; const o = a.createOscillator(); const g = a.createGain();
    o.frequency.value = ok ? 1046 : 330; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(0.18, a.currentTime + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.16);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.18);
    navigator.vibrate?.(ok ? 30 : [20, 40, 20]);
  } catch { /* sound is optional */ }
}
// Compare marked choices (ignoring harmless ok/faint flicker on borderline marks) so live camera locks smoothly
const sig = (r: ScanResult) => r.answers.map(a => a.marked.join('') + (a.status === 'unreadable' ? '!' : '')).join('|') + '#' + (r.id?.value || '');

async function decodeBitmap(f: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(f, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  } catch {
    return await createImageBitmap(f);
  }
}

export default function ScanTab({ e, papers, setPapers, review }: { e: GradeExam; papers: Paper[]; setPapers: (f: (p: Paper[]) => Paper[]) => void; review: (id: string) => void }) {
  const [on, setOn] = useState(false);
  const [status, setStatus] = useState<{ state: 'look' | 'near' | 'lock' | 'done'; text: string }>({ state: 'look', text: 'Starting camera…' });
  const [last, setLast] = useState<Paper | null>(null);
  const [partial, setPartial] = useState<ScanResult | null>(null);
  const [zoom, setZoom] = useState<{ min: number; max: number; step: number; v: number } | null>(null);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [busyFiles, setBusyFiles] = useState(0);
  const video = useRef<HTMLVideoElement>(null); const overlay = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null); const reader = useRef<Reader | null>(null);
  const layout = useRef(layoutOf(e)); layout.current = layoutOf(e);
  const prev = useRef(''); const saved = useRef(''); const pausedUntil = useRef(0);

  useEffect(() => { reader.current = makeReader(); return () => reader.current?.close(); }, []);

  const save = useCallback((r: ScanResult, source: Paper['source']) => {
    const roster = rosterMap(e); const id = r.id?.complete ? r.id.value : (r.id?.value || '').replace(/\s/g, '');
    const p: Paper = { id: uid(), at: Date.now(), studentId: id, name: roster.get(id.replace(/\D/g, '')) || '', answers: r.answers, overrides: {}, source, ...scorePaper(e, r.answers, {}) };
    let replaced: Paper | undefined;
    setPapers(list => { replaced = id && r.id?.complete ? list.find(x => x.studentId === id) : undefined; return [p, ...list.filter(x => x !== replaced)]; });
    if (replaced) { const old = replaced; toast.info('Paper replaced', `ID ${id} was scanned before; kept the new one.`); setTimeout(() => toast('Kept the newer scan', { action: { label: 'Undo', run: () => setPapers(l => [old, ...l.filter(x => x.id !== p.id)]) } }), 0); }
    else if (r.detectedPaper && r.detectedPaper !== e.paper) { toast.info(`Matched ${PAPERS[r.detectedPaper].label} sheet`, 'Auto-adjusted layout to match the printed paper.'); }
    return p;
  }, [e, setPapers]);

  const draw = (r: ScanResult | null) => {
    const c = overlay.current, v = video.current; if (!c || !v) return;
    if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
    const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height); if (!r) return;
    const lw = Math.max(2, c.width / 500);
    r.markers.forEach(m => { g.beginPath(); m.corners.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.lineWidth = lw * 1.5; g.strokeStyle = '#3fd1bd'; g.stroke(); });
    r.dots.forEach(d => { g.beginPath(); g.arc(d.x, d.y, d.r * 1.15, 0, Math.PI * 2); g.lineWidth = lw * 0.6; g.strokeStyle = d.bad ? 'rgba(255,99,80,.9)' : d.on ? '#3fd1bd' : 'rgba(255,255,255,.35)'; if (d.on) { g.fillStyle = 'rgba(63,209,189,.45)'; g.fill(); } g.stroke(); });
  };

  // camera loop: one frame in flight at a time
  useEffect(() => {
    if (!on) return;
    let alive = true; const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
        if (!alive) { s.getTracks().forEach(t => t.stop()); return; }
        stream.current = s; const v = video.current!; v.srcObject = s; await v.play();
        const track = s.getVideoTracks()[0]; const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number }; torch?: boolean };
        if (caps.zoom && caps.zoom.max > caps.zoom.min) setZoom({ ...caps.zoom, v: (track.getSettings() as { zoom?: number }).zoom || caps.zoom.min });
        if (caps.torch) setTorch(false);
        setStatus({ state: 'look', text: 'Point at an answer sheet' });
      } catch (err) {
        setOn(false); toast.error('Camera unavailable', (err as Error).name === 'NotAllowedError' ? 'Allow camera access, or add photos instead.' : (err as Error).message); return;
      }
      while (alive) {
        const v = video.current; if (!v || v.readyState < 2) { await new Promise(r => setTimeout(r, 120)); continue; }
        const W = v.videoWidth, H = v.videoHeight; const k = Math.min(1, 3840 / Math.max(W, H));
        canvas.width = Math.round(W * k); canvas.height = Math.round(H * k); ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let r: ScanResult; try { r = await reader.current!.run(img, layout.current); } catch { continue; }
        if (!alive) break;
        if (k !== 1) { const f = 1 / k; r.markers.forEach(m => m.corners.forEach(p => { p[0] *= f; p[1] *= f; })); r.dots.forEach(d => { d.x *= f; d.y *= f; d.r *= f; }); }
        draw(r);
        if (Date.now() < pausedUntil.current) continue;
        if (!r.ok) { prev.current = ''; setPartial(null); setStatus(r.markers.length ? { state: 'near', text: 'Fit more of the sheet in view' } : { state: 'look', text: 'Point at an answer sheet' }); continue; }
        // Require >= 85% of questions readable before auto-saving in live camera (prevents premature half-in-frame captures)
        if (r.quality.readable < 0.85) {
          prev.current = '';
          setPartial(r);
          setStatus({ state: 'near', text: `Hold steady — ${Math.round(r.quality.readable * 100)}% in view` });
          continue;
        }
        setPartial(null);
        const s = sig(r);
        if (s === saved.current) { setStatus({ state: 'done', text: 'Saved. Next paper' }); continue; }
        if (s !== prev.current) { prev.current = s; setStatus({ state: 'lock', text: 'Hold still…' }); continue; }
        // two reads agree: keep it
        saved.current = s; prev.current = ''; beep(true);
        const p = save(r, 'camera'); setLast(p); pausedUntil.current = Date.now() + 900;
        setStatus({ state: 'done', text: 'Saved. Next paper' });
      }
    })();
    return () => { alive = false; stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; setZoom(null); setTorch(null); };
  }, [on, save]);

  const setTrack = (c: Record<string, unknown>) => { const t = stream.current?.getVideoTracks()[0]; t?.applyConstraints({ advanced: [c as MediaTrackConstraintSet] }).catch(() => {}); };
  const addPhotos = async (files: FileList) => {
    const list = [...files].filter(f => /^image\//.test(f.type)); if (!list.length) return;
    setBusyFiles(list.length); let ok = 0; const bad: string[] = [];
    for (const f of list) {
      try {
        const bmp = await decodeBitmap(f);
        const k = Math.min(1, 4032 / Math.max(bmp.width, bmp.height)); const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close?.();
        const r = await reader.current!.run(g.getImageData(0, 0, c.width, c.height), layout.current);
        if (r.ok) { save(r, 'photo'); ok++; } else bad.push(`${f.name}${r.reason ? ` (${r.reason})` : ''}`);
      } catch { bad.push(f.name); }
      setBusyFiles(n => n - 1);
    }
    if (ok) toast.success(`${ok} paper${ok > 1 ? 's' : ''} graded`);
    if (bad.length) toast.warn(`${bad.length} photo${bad.length > 1 ? 's' : ''} not read`, 'Keep the sheet flat and in view.', bad.slice(0, 3));
  };
  const lastScore = last ? scorePaper(e, last.answers, last.overrides) : null;
  const keyed = Object.keys(e.key).length;

  return (
    <div className="g-panel">
      <div className="g-drop" style={{ gridTemplateColumns: 'auto 1fr auto' }}>
        <span className="ico"><Icon i={Camera} s={24} /></span>
        <div>
          <h3>Scan with the camera</h3>
          <p>Hold the phone over one sheet at a time; it saves by itself and beeps. Works from about 50 cm with good light.{!keyed && ' Set the answer key first to see scores.'}</p>
        </div>
        <div className="row">
          <label className="btn ghost" aria-busy={busyFiles > 0}><Icon i={Images} s={15} />{busyFiles ? `Reading ${busyFiles}…` : 'Add photos'}<input type="file" accept="image/*" multiple hidden onChange={ev => { if (ev.target.files) addPhotos(ev.target.files); ev.target.value = ''; }} /></label>
          <button className="btn teal" onClick={() => { setLast(null); saved.current = ''; setOn(true); }}><Icon i={Camera} s={15} />Open camera</button>
        </div>
      </div>
      {papers.length > 0 && <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>{papers.length} paper{papers.length > 1 ? 's' : ''} so far. See them in Results.</p>}

      {on && (
        <div className="cam" role="dialog" aria-label="Scanner">
          <div className="cam-top">
            <span className="cam-pill" data-state={status.state} aria-live="polite"><i />{status.text}</span>
            <div className="row">
              {torch !== null && <button className="btn ghost icon" aria-pressed={torch} aria-label="Light" onClick={() => { setTrack({ torch: !torch }); setTorch(!torch); }}><Icon i={Lightning} s={18} w={torch ? 'fill' : 'regular'} /></button>}
              <button className="btn ghost icon" onClick={() => setOn(false)} aria-label="Close scanner"><Icon i={X} s={20} /></button>
            </div>
          </div>
          <div className="cam-stage">
            <video ref={video} playsInline muted />
            <canvas ref={overlay} />
            {last && lastScore && (
              <div className="cam-result" key={last.id}>
                <div className="score-ring" style={{ '--p': lastScore.total ? Math.round(100 * lastScore.score / lastScore.total) : 0 } as React.CSSProperties}>{lastScore.total ? lastScore.score : '✓'}</div>
                <div className="stack" style={{ gap: 2, minWidth: 0 }}>
                  <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{last.name || (last.studentId ? `ID ${last.studentId}` : 'No ID read')}</b>
                  <span className="muted" style={{ fontSize: 12 }}>{lastScore.total ? `${lastScore.score} of ${lastScore.total}` : 'Saved'}{lastScore.flags ? ` · ${lastScore.flags} to check` : ''}</span>
                </div>
                <button className="btn sm" onClick={() => { setOn(false); review(last.id); }}>Review</button>
              </div>
            )}
          </div>
          <div className="cam-bot">
            <span style={{ fontSize: 12, opacity: .7 }}>{papers.length} scanned</span>
            {partial && (
              <button className="btn sm" onClick={() => { saved.current = sig(partial); beep(true); const p = save(partial, 'camera'); setLast(p); setPartial(null); pausedUntil.current = Date.now() + 900; setStatus({ state: 'done', text: 'Saved. Next paper' }); }}>
                Capture partial ({Math.round(partial.quality.readable * 100)}%)
              </button>
            )}
            {zoom ? <label className="zoom">Zoom<input type="range" min={zoom.min} max={zoom.max} step={zoom.step || 0.1} value={zoom.v} onChange={ev => { const v = +ev.target.value; setZoom({ ...zoom, v }); setTrack({ zoom: v }); }} /></label> : <span />}
          </div>
        </div>
      )}
    </div>
  );
}
