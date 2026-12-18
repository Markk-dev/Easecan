'use client';
/* The camera scanner, in four beats.
   1. Find: a small copy of the frame, about six times a second, is searched for the corner markers only. Nothing else
      runs, so the phone stays cool and the preview smooth while the teacher lines the sheet up. The corner guides snap
      to the sheet as it is found.
   2. Freeze: once the whole sheet has held still over four searches (about half a second), the picture freezes and that one frame is
      read at full size, once.
   3. Receive: the sheet lifts off the frozen picture and flies up into the island at the top, which opens with the
      score, the way a phone receives a file. A warning (the same marks as an earlier paper, part of the sheet unread)
      shows there too, never in a toast over the camera.
   4. Next: nothing is read again until Next is tapped, and then not the same sheet: the scanner waits for the view to
      change (or for different marks), so a sheet still in view is never saved twice. */
import { useCallback, useEffect, useRef, useState } from 'react';
import Ico from '@/components/icons';
import { GradeExam, layoutOf, Paper, passMark, scorePaper } from '@/lib/omr/store';
import type { Found, ScanResult } from '@/lib/omr/scan';
import { toast } from '@/lib/toast';
import { beep, Reader, sigOf } from './reader';

type Pt = [number, number];
type Box = { q: [Pt, Pt, Pt, Pt]; cx: number; cy: number; size: number };
type Phase = 'start' | 'find' | 'read' | 'got' | 'fail' | 'partial';
export interface Saved { paper: Paper; dup: Paper | null }

const FIND_SIDE = 1024;  // the long side of the small frame searched for markers
const FIND_EVERY = 160;  // ms between searches, at most
const READ_SIDE = 3840;  // the long side of the frame read in full
const MIN_FREEZE = 600;  // ms the picture stays frozen, at least, so the moment reads as a capture
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** The sheet's outline from the markers found, in video pixels, once enough of it is in view: a top marker, a bottom
    marker and four in all. Its corners come from the four corner markers when all four are seen, else from the box
    around every marker found. */
function sheetBox(found: Found[], f: number): Box | null {
  const by = new Map<number, Found>(); found.filter(m => m.dist <= 1).forEach(m => { if (!by.has(m.id) || m.dist < by.get(m.id)!.dist) by.set(m.id, m); });
  const ids = [...by.keys()];
  if (ids.length < 4 || !ids.some(i => i <= 2) || !ids.some(i => i >= 5)) return null;
  const sc = (p: Pt): Pt => [p[0] * f, p[1] * f];
  let q: [Pt, Pt, Pt, Pt];
  if (by.has(0) && by.has(2) && by.has(5) && by.has(7)) q = [sc(by.get(0)!.corners[0] as Pt), sc(by.get(2)!.corners[1] as Pt), sc(by.get(7)!.corners[2] as Pt), sc(by.get(5)!.corners[3] as Pt)];
  else {
    const all = [...by.values()].flatMap(m => m.corners as Pt[]).map(sc);
    const x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1]));
    q = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  }
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  const size = Math.hypot(q[2][0] - q[0][0], q[2][1] - q[0][1]);
  return { q, cx, cy, size };
}
const moved = (a: Box, b: Box, k: number) => Math.hypot(a.cx - b.cx, a.cy - b.cy) > a.size * k || Math.abs(a.size - b.size) > a.size * k;

export default function Scanner({ e, reader, linked, count, save, undo, review, onClose }: {
  e: GradeExam; reader: Reader; linked: boolean; count: number;
  save: (r: ScanResult) => Saved; undo: (id: string) => void; review?: (id: string) => void; onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('start');
  const [hint, setHint] = useState('Starting the camera…');
  const [got, setGot] = useState<Saved | null>(null);
  const [partial, setPartial] = useState<ScanResult | null>(null);
  const [steady, setSteady] = useState(0);
  const [zoom, setZoom] = useState<{ min: number; max: number; step: number; v: number } | null>(null);
  const [torch, setTorch] = useState<boolean | null>(null);
  const video = useRef<HTMLVideoElement>(null); const stage = useRef<HTMLDivElement>(null);
  const guides = useRef<HTMLDivElement>(null); const island = useRef<HTMLDivElement>(null); const thumb = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const phaseRef = useRef<Phase>('start');
  const go = useCallback((p: Phase) => { phaseRef.current = p; setPhase(p); }, []);
  const eRef = useRef(e); eRef.current = e;
  const saveRef = useRef(save); saveRef.current = save;
  const lastSig = useRef(''); const lastBox = useRef<Box | null>(null);
  const clear = useRef<{ box: Box; until: number } | null>(null); // after Next: wait for the view to change
  const reduce = useRef(false);

  // the camera's picture is shown whole (object-fit: contain); this maps a video pixel to the stage
  const toStage = useCallback((p: Pt): Pt => {
    const v = video.current, el = stage.current; if (!v || !el || !v.videoWidth) return p;
    const s = Math.min(el.clientWidth / v.videoWidth, el.clientHeight / v.videoHeight);
    return [(el.clientWidth - v.videoWidth * s) / 2 + p[0] * s, (el.clientHeight - v.videoHeight * s) / 2 + p[1] * s];
  }, []);

  /** the four corner guides: on the sheet when it is found, else on a resting frame the sheet's shape */
  const placeGuides = useCallback((box: Box | null) => {
    const g = guides.current, el = stage.current; if (!g || !el) return;
    let pts: Pt[];
    if (box) { // a little outside the markers, so the guides frame them rather than cover them
      const c = toStage([box.cx, box.cy]); pts = box.q.map(toStage).map(([x, y]) => [c[0] + (x - c[0]) * 1.05, c[1] + (y - c[1]) * 1.05] as Pt);
    }
    else {
      const L = layoutOf(eRef.current); const W = el.clientWidth, H = el.clientHeight;
      const h = Math.min(H * 0.72, (W * 0.78) * (L.h / L.w)), w = h * (L.w / L.h);
      pts = [[(W - w) / 2, (H - h) / 2], [(W + w) / 2, (H - h) / 2], [(W + w) / 2, (H + h) / 2], [(W - w) / 2, (H + h) / 2]];
    }
    g.dataset.found = box ? 'true' : 'false';
    [...g.children].forEach((c, i) => {
      const [x, y] = pts[i]; const a = pts[(i + 1) % 4], b = pts[(i + 3) % 4];
      const ang = Math.atan2(a[1] - y, a[0] - x) * 180 / Math.PI;
      // the bracket's second leg follows the sheet's other edge, however the sheet is tilted
      let skew = ang + 90 - Math.atan2(b[1] - y, b[0] - x) * 180 / Math.PI; skew = ((skew + 540) % 360) - 180; skew = Math.max(-50, Math.min(50, skew));
      (c as HTMLElement).style.transform = `translate(${x}px, ${y}px) rotate(${ang}deg) skewX(${skew}deg)`;
    });
  }, [toStage]);

  // camera
  useEffect(() => {
    let alive = true;
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.body.dataset.cam = '';
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
        if (!alive) { s.getTracks().forEach(t => t.stop()); return; }
        stream.current = s; const v = video.current!; v.srcObject = s; await v.play();
        const track = s.getVideoTracks()[0]; const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number }; torch?: boolean };
        if (caps.zoom && caps.zoom.max > caps.zoom.min) setZoom({ ...caps.zoom, v: (track.getSettings() as { zoom?: number }).zoom || caps.zoom.min });
        if (caps.torch) setTorch(false);
        setHint('Point at an answer sheet'); placeGuides(null); go('find');
      } catch (err) {
        onClose();
        toast.error('Camera unavailable', (err as Error).name === 'NotAllowedError' ? 'Allow camera access, or add photos instead.' : (err as Error).message);
      }
    })();
    const onResize = () => placeGuides(lastBox.current);
    window.addEventListener('resize', onResize);
    return () => { alive = false; delete document.body.dataset.cam; window.removeEventListener('resize', onResize); stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; };
  }, [go, onClose, placeGuides]);

  /** freeze, read the frame once at full size, then receive it, or say what went wrong */
  const capture = useCallback(async (box: Box) => {
    const v = video.current, t = thumb.current; if (!v || !t) return;
    go('read'); setHint('Reading…'); navigator.vibrate?.(12);
    v.pause();
    // the sheet, cut out of the frozen frame, laid exactly over it: this is what flies to the island
    const xs = box.q.map(p => p[0]), ys = box.q.map(p => p[1]); const pad = box.size * 0.03;
    const sx = Math.max(0, Math.min(...xs) - pad), sy = Math.max(0, Math.min(...ys) - pad);
    const sw = Math.min(v.videoWidth, Math.max(...xs) + pad) - sx, sh = Math.min(v.videoHeight, Math.max(...ys) + pad) - sy;
    const k = Math.min(1, 420 / Math.max(sw, sh)); t.width = Math.round(sw * k); t.height = Math.round(sh * k);
    t.getContext('2d')!.drawImage(v, sx, sy, sw, sh, 0, 0, t.width, t.height);
    const [l, tp] = toStage([sx, sy]); const [r, b] = toStage([sx + sw, sy + sh]);
    Object.assign(t.style, { left: `${l}px`, top: `${tp}px`, width: `${r - l}px`, height: `${b - tp}px`, opacity: '1', transform: 'none' });
    // the full frame, read once
    const W = v.videoWidth, H = v.videoHeight; const f = Math.min(1, READ_SIDE / Math.max(W, H));
    const c = document.createElement('canvas'); c.width = Math.round(W * f); c.height = Math.round(H * f);
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(v, 0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 0;
    let r0: ScanResult | null = null;
    try { [r0] = await Promise.all([reader.scan(img, layoutOf(eRef.current)), sleep(MIN_FREEZE)]); } catch { r0 = null; }
    if (phaseRef.current !== 'read') return;
    const res = r0;
    if (!res || !res.ok) return fail(res?.reason ? 'Could not read it. Hold the sheet flat, in good light.' : 'Could not read it. Try again a little closer.');
    if (sigOf(res) === lastSig.current) { // the sheet just saved, still in view: look again in a few seconds, quietly
      clear.current = { box, until: Date.now() + 3000 };
      thumb.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
      video.current?.play().catch(() => {}); setHint('Already saved. Show the next sheet'); go('find'); return;
    }
    if (res.quality.readable < 0.85) { setPartial(res); go('partial'); setHint(`Read ${Math.round(res.quality.readable * 100)}% of the bubbles`); return; }
    receive(res);
  }, [go, reader, toStage]); // eslint-disable-line react-hooks/exhaustive-deps

  const fly = () => {
    const t = thumb.current, isl = island.current; if (!t || !isl) return;
    if (reduce.current) { t.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }); return; }
    const a = t.getBoundingClientRect(), z = isl.getBoundingClientRect();
    const dx = z.left + z.width / 2 - (a.left + a.width / 2), dy = z.top + z.height / 2 - (a.top + a.height / 2);
    const s = Math.max(0.06, 34 / a.width);
    t.animate([
      { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1, offset: 0 },
      { transform: 'translate(0, -6px) scale(1.03) rotate(0deg)', opacity: 1, offset: 0.16 },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.5}px) scale(${(1 + s) / 2.4}) rotate(-3deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(0deg)`, opacity: 0, offset: 1 },
    ], { duration: 760, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'forwards' });
  };

  const receive = (res: ScanResult) => {
    const out = saveRef.current(res);
    lastSig.current = sigOf(res); setPartial(null);
    beep(true); fly();
    window.setTimeout(() => {
      if (phaseRef.current !== 'read' && phaseRef.current !== 'partial') return;
      setGot(out); go('got'); video.current?.play().catch(() => {});
    }, reduce.current ? 120 : 640);
  };

  const fail = (msg: string) => {
    setHint(msg); go('fail'); beep(false);
    thumb.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
    video.current?.play().catch(() => {});
    window.setTimeout(() => { if (phaseRef.current === 'fail') { setHint('Point at an answer sheet'); go('find'); } }, 1500);
  };

  const next = () => {
    setGot(null); setPartial(null); setSteady(0);
    if (lastBox.current) clear.current = { box: lastBox.current, until: Date.now() + 2500 };
    thumb.current?.getAnimations().forEach(a => a.cancel()); if (thumb.current) thumb.current.style.opacity = '0';
    setHint('Show the next sheet'); go('find');
  };

  // find: a small frame, a few times a second, markers only; one search in flight at a time
  useEffect(() => {
    let alive = true; let still = 0; let prev: Box | null = null;
    const small = document.createElement('canvas'); const ctx = small.getContext('2d', { willReadFrequently: true })!;
    (async () => {
      while (alive) {
        const t0 = performance.now();
        const v = video.current;
        if (phaseRef.current !== 'find' || document.hidden || !v || v.readyState < 2 || !v.videoWidth) { await sleep(150); continue; }
        const W = v.videoWidth, H = v.videoHeight; const k = Math.min(1, FIND_SIDE / Math.max(W, H));
        small.width = Math.round(W * k); small.height = Math.round(H * k); ctx.drawImage(v, 0, 0, small.width, small.height);
        let found: Found[] = [];
        try { found = await reader.find(ctx.getImageData(0, 0, small.width, small.height)); } catch { /* try the next frame */ }
        if (!alive) break;
        if (phaseRef.current !== 'find') continue;
        const box = sheetBox(found, 1 / k);
        lastBox.current = box; placeGuides(box);
        const cl = clear.current;
        if (cl && (!box || moved(cl.box, box, 0.25) || Date.now() > cl.until)) clear.current = null;
        if (!box) { still = 0; prev = null; setSteady(0); setHint(found.length ? 'Fit the whole sheet in view' : clear.current ? 'Show the next sheet' : 'Point at an answer sheet'); }
        else if (clear.current) { still = 0; setSteady(0); setHint('Show the next sheet'); }
        else {
          still = prev && !moved(prev, box, 0.02) ? still + 1 : 0; prev = box; setSteady(still);
          setHint('Hold still…');
          if (still >= 3) { still = 0; prev = null; setSteady(0); capture(box); }
        }
        const wait = FIND_EVERY - (performance.now() - t0); if (wait > 0) await sleep(wait);
      }
    })();
    return () => { alive = false; small.width = small.height = 0; };
  }, [capture, placeGuides, reader]);

  const setTrack = (c: Record<string, unknown>) => { const t = stream.current?.getVideoTracks()[0]; t?.applyConstraints({ advanced: [c as MediaTrackConstraintSet] }).catch(() => {}); };
  const s = got ? scorePaper(e, got.paper.answers, got.paper.overrides) : null;
  const pass = s ? !s.total || s.score >= passMark(e, s.total) : true;

  return (
    <div className="cam" role="dialog" aria-label="Scanner" data-phase={phase}>
      <div className="cam-top">
        {torch !== null && <button className="btn ghost icon" aria-pressed={torch} aria-label="Light" onClick={() => { setTrack({ torch: !torch }); setTorch(!torch); }}><Ico n="bolt" s={20} /></button>}
        <button className="btn ghost icon" onClick={onClose} aria-label="Close scanner"><Ico n="x" s={20} /></button>
      </div>

      <div ref={island} className="isl" data-phase={phase} data-pass={pass} aria-live="polite">
        {phase === 'got' && got && s ? (
          <div className="isl-got">
            <div className="isl-row">
              <div className="score-ring sm" data-pass={pass} style={{ '--p': s.total ? Math.round((100 * s.score) / s.total) : 100 } as React.CSSProperties}>{s.total ? s.score : <Ico n="check" s={16} />}</div>
              <div className="isl-txt">
                <b>{s.total ? `${s.score} of ${s.total}` : linked ? 'Sending to your laptop' : 'Paper saved'}</b>
                <span>{s.total ? (linked ? 'Sending to your laptop' : 'Saved') : 'No answer key yet'}{s.flags ? ` · ${s.flags} to check` : ''}</span>
              </div>
            </div>
            {got.dup && (
              <p className="isl-warn"><Ico n="warn" s={15} /><span>Same marks as an earlier paper.</span>
                <button className="isl-link" onClick={() => { undo(got.paper.id); next(); }}>Undo</button></p>
            )}
            <div className="isl-two">
              {review && !linked && <button className="isl-next ghost" onClick={() => { onClose(); review(got.paper.id); }}>Review</button>}
              <button className="isl-next" onClick={next} autoFocus>Next<Ico n="right" s={18} /></button>
            </div>
          </div>
        ) : phase === 'partial' && partial ? (
          <div className="isl-got">
            <p className="isl-msg"><Ico n="warn" s={16} />{hint}. Keep it?</p>
            <div className="isl-two">
              <button className="isl-next ghost" onClick={() => { setPartial(null); thumb.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }); video.current?.play().catch(() => {}); setHint('Point at an answer sheet'); go('find'); }}>Try again</button>
              <button className="isl-next" onClick={() => receive(partial)}>Keep it</button>
            </div>
          </div>
        ) : (
          <div className="isl-pill"><i data-steady={steady > 0 || undefined} />{hint}</div>
        )}
      </div>

      <div ref={stage} className="cam-stage">
        <video ref={video} playsInline muted />
        <div ref={guides} className="cam-guides" data-found="false" data-steady={steady > 0 || undefined} aria-hidden><i /><i /><i /><i /></div>
        <canvas ref={thumb} className="cam-thumb" aria-hidden />
      </div>

      <div className="cam-bot">
        <span className="cam-count">{count} {linked ? 'sent' : 'scanned'}</span>
        {zoom ? <label className="zoom">Zoom<input type="range" min={zoom.min} max={zoom.max} step={zoom.step || 0.1} value={zoom.v} onChange={ev => { const v = +ev.target.value; setZoom({ ...zoom, v }); setTrack({ zoom: v }); }} /></label> : <span />}
      </div>
    </div>
  );
}
