'use client';
/* The camera scanner, in four beats.
   1. Find: about ten times a second a small copy of the frame (cut and shrunk on the GPU, its pixels read in the worker)
      is searched for the corner markers, and only markers that sit where one sheet's markers sit are kept, so a filled
      bubble or the next sheet on an uncut page never pulls the guides away. Once the sheet is found, only the part of
      the frame around it is searched, at a finer scale. One missed look does not drop the guides.
   2. Freeze: once the whole sheet has held still for about half a second, the picture freezes and that one frame is
      read at full size, once.
   3. Receive: the sheet lifts off the frozen picture and flies up into the island at the top, which opens with the
      score, the way a phone receives a file. A warning (the same marks as an earlier paper, part of the sheet unread)
      shows there too, never in a toast over the camera.
   4. Next: nothing is read again until Next is tapped, and then not the same sheet: the scanner waits for the view to
      change (or for different marks), so a sheet still in view is never saved twice. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Ico from '@/components/icons';
import { GradeExam, layoutOf, Paper, passMark, scorePaper } from '@/lib/omr/store';
import type { ScanResult, Track } from '@/lib/omr/scan';
import { toast } from '@/lib/toast';
import { beep, Frame, Reader, sigOf } from './reader';

type Pt = [number, number];
type Box = { q: [Pt, Pt, Pt, Pt]; cx: number; cy: number; size: number };
type Phase = 'start' | 'find' | 'read' | 'got' | 'fail' | 'partial';
export interface Saved { paper: Paper; dup: Paper | null }

const TRACK_SIDE = 720;   // the long side of the whole frame searched, while no sheet is held
const NEAR_SIDE = 800;    // the long side of the part of the frame around a held sheet
const TRACK_EVERY = 90;   // ms between looks, at most
const STEADY_MS = 450;    // the sheet holds still this long before it is read
const MIN_PX_MM = 3;      // camera pixels per millimetre the full read needs; farther away, the teacher is asked to come closer
const READ_SIDE = 3840;   // the long side of the frame read in full
const MIN_FREEZE = 600;   // ms the picture stays frozen, at least, so the moment reads as a capture
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const boxOf = (q: Pt[]): Box => {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  return { q: q as Box['q'], cx, cy, size: Math.hypot(q[2][0] - q[0][0], q[2][1] - q[0][1]) };
};
/** a piece of the video, shrunk to ow × oh: an ImageBitmap made on the GPU where the browser can (its pixels are read in
    the worker), else read here through a small canvas */
let bitmaps = typeof createImageBitmap === 'function' && typeof OffscreenCanvas !== 'undefined';
async function grab(v: HTMLVideoElement, c: HTMLCanvasElement, sx: number, sy: number, sw: number, sh: number, ow: number, oh: number): Promise<Frame> {
  if (bitmaps) {
    try { return { bitmap: await createImageBitmap(v, sx, sy, sw, sh, { resizeWidth: ow, resizeHeight: oh, resizeQuality: 'medium' }), w: ow, h: oh }; }
    catch { bitmaps = false; }
  }
  c.width = ow; c.height = oh; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(v, sx, sy, sw, sh, 0, 0, ow, oh);
  return { img: g.getImageData(0, 0, ow, oh) };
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
  const layout = useMemo(() => layoutOf(e), [e]); const LRef = useRef(layout); LRef.current = layout; // sent to the worker once, not every frame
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
  const placeGuides = useCallback((box: Box | null, found = !!box) => {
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
    g.dataset.found = found ? 'true' : 'false';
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
        // browsers give no camera to a page on plain http (other than localhost): say so, not a script error
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(''), { name: window.isSecureContext ? 'NoCameraApi' : 'NotSecure' });
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } } });
        if (!alive) { s.getTracks().forEach(t => t.stop()); return; }
        stream.current = s; const v = video.current!; v.srcObject = s; await v.play();
        const track = s.getVideoTracks()[0]; const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number }; torch?: boolean; focusMode?: string[] };
        // keep refocusing as the sheet comes closer: a soft picture is what makes marks hard to find
        if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
        if (caps.zoom && caps.zoom.max > caps.zoom.min) setZoom({ ...caps.zoom, v: (track.getSettings() as { zoom?: number }).zoom || caps.zoom.min });
        if (caps.torch) setTorch(false);
        setHint('Point at an answer sheet'); placeGuides(null); go('find');
      } catch (err) {
        onClose();
        const why: Record<string, string> = {
          NotAllowedError: 'Allow camera access, or add photos instead.',
          NotSecure: 'Browsers turn the camera on only for https links. Open the app’s https link, or add photos instead.',
          NoCameraApi: 'This browser cannot use the camera. Add photos instead.',
          NotFoundError: 'No camera was found. Add photos instead.',
          NotReadableError: 'Another app is using the camera. Close it and try again.',
        };
        toast.error('Camera unavailable', why[(err as Error).name] || (err as Error).message || 'Add photos instead.');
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
    // the full frame, read once (its pixels read in the worker where the browser allows)
    const W = v.videoWidth, H = v.videoHeight; const f = Math.min(1, READ_SIDE / Math.max(W, H));
    const c = document.createElement('canvas');
    let r0: ScanResult | null = null;
    try {
      const frame = await grab(v, c, 0, 0, W, H, Math.round(W * f), Math.round(H * f)); c.width = c.height = 0;
      [r0] = await Promise.all([reader.scan(frame, LRef.current), sleep(MIN_FREEZE)]);
    } catch { r0 = null; }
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

  // find: a small frame about ten times a second, one look in flight at a time; around the sheet once it is held
  useEffect(() => {
    let alive = true; let pass = 0; let miss = 0; let since = 0; let looks = 0; let prev: Box | null = null;
    const small = document.createElement('canvas');
    const drop = () => { since = 0; looks = 0; prev = null; setSteady(0); };
    (async () => {
      while (alive) {
        const t0 = performance.now();
        const v = video.current;
        if (phaseRef.current !== 'find' || document.hidden || !v || v.readyState < 2 || !v.videoWidth) { await sleep(150); continue; }
        const W = v.videoWidth, H = v.videoHeight; const held = miss === 0 ? lastBox.current : null;
        let sx = 0, sy = 0, sw = W, sh = H;
        if (held) {
          const xs = held.q.map(p => p[0]), ys = held.q.map(p => p[1]), pad = held.size * 0.14;
          sx = Math.max(0, Math.floor(Math.min(...xs) - pad)); sy = Math.max(0, Math.floor(Math.min(...ys) - pad));
          sw = Math.min(W, Math.ceil(Math.max(...xs) + pad)) - sx; sh = Math.min(H, Math.ceil(Math.max(...ys) + pad)) - sy;
          if (sw < 64 || sh < 64) { sx = 0; sy = 0; sw = W; sh = H; }
        }
        const k = Math.min(1, (held ? NEAR_SIDE : TRACK_SIDE) / Math.max(sw, sh));
        let t: Track | null = null;
        try { t = await reader.track(await grab(v, small, sx, sy, sw, sh, Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k))), LRef.current, pass); } catch { /* try the next frame */ }
        if (!alive) break;
        if (phaseRef.current !== 'find') continue;
        const box = t?.quad ? boxOf(t.quad.map((p): Pt => [sx + p[0] / k, sy + p[1] / k])) : null;
        if (!box) {
          // one look that misses keeps the guides where they were; the next searches the whole frame, the low-contrast way
          miss++; pass++;
          if (miss >= 3 || !lastBox.current) { if (miss >= 3) clear.current = null; lastBox.current = null; placeGuides(null); drop(); setHint(t?.seen ? 'Fit the whole sheet in view' : clear.current ? 'Show the next sheet' : 'Point at an answer sheet'); }
        } else {
          miss = 0; lastBox.current = box;
          const cl = clear.current;
          if (cl && (moved(cl.box, box, 0.25) || Date.now() > cl.until)) clear.current = null;
          const near = t!.pxPerMm / k >= MIN_PX_MM;
          placeGuides(box, t!.ok);
          if (clear.current) { drop(); setHint('Show the next sheet'); }
          else if (!t!.ok) { drop(); setHint('Fit the whole sheet in view'); }
          else if (!near) { drop(); setHint('Move a little closer'); }
          else {
            if (!prev || moved(prev, box, 0.02)) { since = performance.now(); looks = 0; }
            prev = box; looks++; setSteady(looks); setHint('Hold still…');
            if (looks >= 3 && performance.now() - since >= STEADY_MS) { drop(); capture(box); }
          }
        }
        const wait = TRACK_EVERY - (performance.now() - t0); if (wait > 0) await sleep(wait);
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
