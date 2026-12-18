'use client';
/* The camera scanner, in four beats. It works the way a document scanner does: a light preview (1080p, so the camera
   opens at once and the phone stays cool), the paper's own edges outlined as it moves, and the sharp picture taken
   only when it is time to read.
   1. Find: about ten times a second a small copy of the frame (cut and shrunk on the GPU, its pixels read in the worker)
      is searched for the corner markers, and only markers that sit where one sheet's markers sit are kept, so a filled
      bubble or the next sheet on an uncut page never pulls the guides away. Once the sheet is found, only the part of
      the frame around it is searched, at a finer scale. One missed look does not drop the guides.
   2. Freeze: once the whole sheet has held still for about half a second, the picture freezes and that one frame is
      read at full size, once. A sheet held far off is read from the camera's full-resolution photo instead, where the
      browser can take one (Android).
   3. Receive: the sheet lifts off the frozen picture and flies up into the island at the top, which opens with the
      score, the way a phone receives a file. A warning (the same marks as an earlier paper, part of the sheet unread)
      shows there too, never in a toast over the camera.
   4. Next: nothing is read again until Next is tapped, and then not the same sheet. While the sheet just saved is in
      view, nothing freezes or reads on screen: it is read quietly in the background when it moves, leaves and comes
      back, or every couple of seconds while it stays, and only a sheet with other marks is taken. So a sheet still in
      view is never read twice on screen, and a new sheet laid on the same spot is still taken.
   Closing the scanner cancels a reading under way: nothing is saved after it is gone. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Ico from '@/components/icons';
import { GradeExam, layoutOf, Paper, passMark, scorePaper } from '@/lib/omr/store';
import type { ScanResult, Track } from '@/lib/omr/scan';
import { toast } from '@/lib/toast';
import { beep, Frame, Reader, sigOf } from './reader';

type Pt = [number, number];
/** a sheet in view, in video pixels: q through the corner markers, edge the paper's own corners, ppm pixels per mm */
type Box = { q: [Pt, Pt, Pt, Pt]; edge: [Pt, Pt, Pt, Pt]; cx: number; cy: number; size: number; ppm: number };
/** the camera's still photo (ImageCapture: Chrome on Android); not in TypeScript's DOM types */
type Shooter = { takePhoto: (s?: Record<string, unknown>) => Promise<Blob>; getPhotoCapabilities: () => Promise<{ imageWidth?: { max: number }; imageHeight?: { max: number }; fillLightMode?: string[] }> };
type Phase = 'start' | 'find' | 'read' | 'got' | 'fail' | 'partial';
export interface Saved { paper: Paper; dup: Paper | null }

const TRACK_SIDE = 720;   // the long side of the whole frame searched, while no sheet is held
const NEAR_SIDE = 800;    // the long side of the part of the frame around a held sheet
const TRACK_EVERY = 90;   // ms between looks, at most
const STEADY_MS = 450;    // the sheet holds still this long before it is read
const MIN_PX_MM = 3;      // camera pixels per millimetre the full read needs; farther away, the teacher is asked to come closer
const GOOD_PX_MM = 4.5;   // below this, a full-resolution photo is taken as well, in case the preview frame reads poorly
const PHOTO_WAIT = 3000;  // ms the photo may take before the preview frame's reading is kept (only waited for when that reading is weak)
const QUIET_EVERY = 1800; // ms between quiet reads while the sheet just saved stays in view
const READ_SIDE = 3840;   // the long side of the frame read in full
const MIN_FREEZE = 600;   // ms the picture stays frozen, at least, so the moment reads as a capture
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const boxOf = (q: Pt[], edge: Pt[], ppm: number): Box => {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  return { q: q as Box['q'], edge: edge as Box['edge'], cx, cy, size: Math.hypot(q[2][0] - q[0][0], q[2][1] - q[0][1]), ppm };
};
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p.catch(() => null), sleep(ms).then(() => null)]);
/** how well a reading went, to choose between the preview frame's and the photo's */
const unread = (r: ScanResult) => r.answers.filter(a => a.status === 'unreadable').length;
const weak = (r: ScanResult | null) => !r || !r.ok || r.quality.pxPerMm < MIN_PX_MM + 0.5 || r.quality.readable < 0.95 || unread(r) > 0;
const worth = (r: ScanResult) => (r.ok ? 1000 : 0) + r.quality.readable * 100 - unread(r) * 5 + Math.min(r.quality.pxPerMm, 8);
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
/* ---------- opening the camera ---------- */
const CAM_KEY = 'easecan.camera'; // the camera that last gave a picture, so it opens at once next time
// a 1080p preview: 4K is slow to open, stays black on some phones, and every look at it costs four times as much.
// Sharpness for the read comes from the photo taken at capture.
const SIZE = { width: { ideal: 1920 }, height: { ideal: 1080 } };
/** true once the video shows a picture, false if none comes within `ms` */
const firstPicture = (v: HTMLVideoElement, ms: number) => new Promise<boolean>(res => {
  const t0 = performance.now();
  const look = () => { if (v.readyState >= 2 && v.videoWidth > 0) res(true); else if (performance.now() - t0 > ms) res(false); else setTimeout(look, 120); };
  look();
});
/** The back camera, playing in `v`. Some phones list a back camera (a depth or macro lens) that opens but never sends
    the browser a picture, and choose it for "the back camera": a camera that stays dark is closed and the next one is
    tried, by name once the phone has given the names. The one that works is remembered. Returns null if the scanner
    closed meanwhile; throws NotAllowedError when camera access is refused, NoPicture (with the cameras tried) when none
    gave a picture. */
async function openCamera(v: HTMLVideoElement, live: () => boolean, hold: (s: MediaStream | null) => void, retrying: () => void): Promise<MediaStream | null> {
  const md = navigator.mediaDevices; const done = new Set<string>(); const dark: string[] = []; let named = false;
  let saved = ''; try { saved = localStorage.getItem(CAM_KEY) || ''; } catch { /* private mode */ }
  const plan: MediaTrackConstraints[] = [];
  if (saved) plan.push({ deviceId: { exact: saved }, ...SIZE });
  plan.push({ facingMode: { ideal: 'environment' }, ...SIZE }, { facingMode: { ideal: 'environment' } });
  // every back camera by its id, the main one ("camera2 0") first, then any camera at all
  const name = async () => {
    if (named) return; named = true;
    try {
      const all = (await md.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId);
      const back = all.filter(d => /back|rear|environment/i.test(d.label)); const num = (d: MediaDeviceInfo) => +(d.label.match(/\d+/)?.[0] ?? 99);
      (back.length ? back : all).sort((a, b) => num(a) - num(b)).forEach(d => plan.push({ deviceId: { exact: d.deviceId }, ...SIZE }));
    } catch { /* no list: the last try below */ }
    plan.push({ ...SIZE });
  };
  for (let i = 0; i < plan.length; i++) {
    const c = plan[i]; const want = (c.deviceId as { exact?: string } | undefined)?.exact;
    if (want && done.has(want)) continue; // a camera already tried, listed again by name
    if (i > 0) retrying();
    let s: MediaStream;
    try { s = await md.getUserMedia({ audio: false, video: c }); }
    catch (err) {
      const n = (err as Error).name; if (n === 'NotAllowedError' || n === 'SecurityError') throw err;
      if (want === saved) try { localStorage.removeItem(CAM_KEY); } catch { /* */ }
      await name(); continue;
    }
    if (!live()) { s.getTracks().forEach(t => t.stop()); return null; }
    hold(s);
    const track = s.getVideoTracks()[0]; const id = track?.getSettings().deviceId || want || '';
    if (id) done.add(id);
    v.srcObject = s; v.play().catch(() => { /* the picture is watched for below */ });
    if (await firstPicture(v, i === 0 ? 4000 : 3500)) { try { if (id) localStorage.setItem(CAM_KEY, id); } catch { /* */ } return s; }
    if (!live()) return null;
    dark.push((track?.label || '').replace(/,?\s*facing (back|front)/i, '').trim().slice(0, 24) || `camera ${dark.length + 1}`); // "camera2 0"
    s.getTracks().forEach(t => t.stop()); hold(null); v.srcObject = null;
    if (want === saved) try { localStorage.removeItem(CAM_KEY); } catch { /* */ }
    await name(); await sleep(250); // the phone lets go of a camera before the next one opens
  }
  throw Object.assign(new Error(''), { name: 'NoPicture', tried: [...new Set(dark)] });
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
  const photo = useRef<{ ic: Shooter; scale: number; off: boolean } | null>(null); const torchOn = useRef(false);
  const edgePath = useRef<SVGPathElement>(null);
  const shown = useRef<{ cur: Pt[] | null; to: Pt[] | null; raf: number; at: number }>({ cur: null, to: null, raf: 0, at: 0 });
  const phaseRef = useRef<Phase>('start');
  const go = useCallback((p: Phase) => { phaseRef.current = p; setPhase(p); }, []);
  const eRef = useRef(e); eRef.current = e;
  const layout = useMemo(() => layoutOf(e), [e]); const LRef = useRef(layout); LRef.current = layout; // sent to the worker once, not every frame
  const saveRef = useRef(save); saveRef.current = save;
  const closeRef = useRef(onClose); closeRef.current = onClose; // the camera never restarts because the parent re-rendered
  // the scanner is gone: a reading still under way is dropped, and its timers with it
  const gone = useRef(false); const timers = useRef(new Set<number>());
  const later = useCallback((f: () => void, ms: number) => { const id = window.setTimeout(() => { timers.current.delete(id); if (!gone.current) f(); }, ms); timers.current.add(id); }, []);
  useEffect(() => { const ts = timers.current; gone.current = false; return () => { gone.current = true; ts.forEach(clearTimeout); ts.clear(); }; }, []);
  const lastSig = useRef(''); const lastBox = useRef<Box | null>(null);
  /** after Next: the sheet just saved, by its marks (sig) and where it was last seen (box: null once it left the view or
      moved); checked: when it was last read quietly */
  const clear = useRef<{ sig: string; box: Box | null; checked: number } | null>(null);
  const reduce = useRef(false);

  // the camera's picture is shown whole (object-fit: contain); this maps a video pixel to the stage
  const toStage = useCallback((p: Pt): Pt => {
    const v = video.current, el = stage.current; if (!v || !el || !v.videoWidth) return p;
    const s = Math.min(el.clientWidth / v.videoWidth, el.clientHeight / v.videoHeight);
    return [(el.clientWidth - v.videoWidth * s) / 2 + p[0] * s, (el.clientHeight - v.videoHeight * s) / 2 + p[1] * s];
  }, []);

  /** the paper's outline and its four corners, drawn at `pts` (stage pixels) */
  const drawGuides = useCallback((pts: Pt[]) => {
    edgePath.current?.setAttribute('d', `M${pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`);
    guides.current?.querySelectorAll('i').forEach((c, i) => {
      const [x, y] = pts[i]; const a = pts[(i + 1) % 4], b = pts[(i + 3) % 4];
      const ang = Math.atan2(a[1] - y, a[0] - x) * 180 / Math.PI;
      // the bracket's second leg follows the sheet's other edge, however the sheet is tilted
      let skew = ang + 90 - Math.atan2(b[1] - y, b[0] - x) * 180 / Math.PI; skew = ((skew + 540) % 360) - 180; skew = Math.max(-50, Math.min(50, skew));
      c.style.transform = `translate(${x}px, ${y}px) rotate(${ang}deg) skewX(${skew}deg)`;
    });
  }, []);
  /** move the outline toward `pts`: the tracker looks a few times a second, and in between the outline glides there a
      little every frame, so it follows the paper instead of jumping */
  const aim = useCallback((pts: Pt[], snap = false) => {
    const s = shown.current; s.to = pts;
    if (!s.cur || snap) { cancelAnimationFrame(s.raf); s.raf = 0; s.cur = pts.map(p => [p[0], p[1]] as Pt); drawGuides(s.cur); return; }
    if (s.raf) return;
    const tick = (now: number) => {
      const k = 1 - Math.exp(-Math.max(1, now - s.at) / 65); s.at = now; let moving = false;
      s.cur = s.cur!.map((p, i) => {
        const t = s.to![i]; const x = p[0] + (t[0] - p[0]) * k, y = p[1] + (t[1] - p[1]) * k;
        if (Math.abs(t[0] - x) + Math.abs(t[1] - y) > 0.4) moving = true;
        return [x, y] as Pt;
      });
      if (!moving) s.cur = s.to!.map(p => [p[0], p[1]] as Pt);
      drawGuides(s.cur); s.raf = moving ? requestAnimationFrame(tick) : 0;
    };
    s.at = performance.now(); s.raf = requestAnimationFrame(tick);
  }, [drawGuides]);

  /** the outline: on the paper's edges when the sheet is found, else a resting frame the sheet's shape */
  const placeGuides = useCallback((box: Box | null, found = !!box) => {
    const g = guides.current, el = stage.current; if (!g || !el) return;
    let pts: Pt[];
    if (box) pts = box.edge.map(toStage);
    else {
      const L = layoutOf(eRef.current); const W = el.clientWidth, H = el.clientHeight;
      const h = Math.min(H * 0.72, (W * 0.78) * (L.h / L.w)), w = h * (L.w / L.h);
      pts = [[(W - w) / 2, (H - h) / 2], [(W + w) / 2, (H - h) / 2], [(W + w) / 2, (H + h) / 2], [(W - w) / 2, (H + h) / 2]];
    }
    g.dataset.found = found ? 'true' : 'false';
    aim(pts, reduce.current);
  }, [toStage, aim]);

  // camera
  useEffect(() => {
    let alive = true;
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.body.dataset.cam = '';
    (async () => {
      try {
        // browsers give no camera to a page on plain http (other than localhost): say so, not a script error
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(''), { name: window.isSecureContext ? 'NoCameraApi' : 'NotSecure' });
        // the first picture, or a clear message: never a black screen that says it is starting for ever
        const v = video.current!;
        const s = await openCamera(v, () => alive, x => { stream.current = x; }, () => setHint('Trying another camera…'));
        if (!s || !alive) return;
        const track = s.getVideoTracks()[0]; const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number }; torch?: boolean; focusMode?: string[] };
        // keep refocusing as the sheet comes closer: a soft picture is what makes marks hard to find
        if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
        if (caps.zoom && caps.zoom.max > caps.zoom.min) setZoom({ ...caps.zoom, v: (track.getSettings() as { zoom?: number }).zoom || caps.zoom.min });
        if (caps.torch) setTorch(false);
        setHint('Point at an answer sheet'); placeGuides(null); go('find');
        // Chrome on Android: the camera's full-resolution photo, for a sheet too far off for the preview to read well
        const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => Shooter }).ImageCapture;
        if (IC) {
          try {
            const ic = new IC(track); const pc = await ic.getPhotoCapabilities();
            const long = Math.max(pc.imageWidth?.max || 0, pc.imageHeight?.max || 0), vlong = Math.max(v.videoWidth, v.videoHeight);
            if (alive && vlong && long > vlong * 1.3) photo.current = { ic, scale: long / vlong, off: !!pc.fillLightMode?.includes('off') };
          } catch { /* the preview alone */ }
        }
      } catch (err) {
        if (!alive) return;
        closeRef.current();
        const why: Record<string, string> = {
          NotAllowedError: 'Allow camera access, or add photos instead.',
          NotSecure: 'Browsers turn the camera on only for https links. Open the app’s https link, or add photos instead.',
          NoCameraApi: 'This browser cannot use the camera. Add photos instead.',
          NotFoundError: 'No camera was found. Add photos instead.',
          NotReadableError: 'Another app is using the camera. Close it and try again.',
          NoPicture: 'No camera on this phone gave a picture. Restart the browser and try again, or add photos instead.',
        };
        const tried = (err as { tried?: string[] }).tried; // the cameras that stayed dark, named, to tell what went wrong on a phone
        toast.error('Camera unavailable', tried?.length ? `No picture from ${tried.join(', ')}. Restart the browser, or add photos instead.` : why[(err as Error).name] || (err as Error).message || 'Add photos instead.');
      }
    })();
    const onResize = () => placeGuides(lastBox.current);
    window.addEventListener('resize', onResize);
    return () => { alive = false; cancelAnimationFrame(shown.current.raf); photo.current = null; delete document.body.dataset.cam; window.removeEventListener('resize', onResize); stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; };
  }, [go, placeGuides]);

  /** freeze, read the frame once at full size, then receive it, or say what went wrong */
  const capture = useCallback(async (box: Box) => {
    const v = video.current, t = thumb.current; if (!v || !t) return;
    go('read'); setHint('Reading…'); navigator.vibrate?.(12);
    v.pause();
    // a far sheet: the camera's full-resolution photo, taken now, while the sheet is still where it was
    const ph = photo.current;
    const shot = ph && box.ppm < GOOD_PX_MM ? within(ph.ic.takePhoto(ph.off && !torchOn.current ? { fillLightMode: 'off' } : undefined), PHOTO_WAIT) : null;
    // the paper, cut out of the frozen frame along its own edges and laid exactly over it: this is what flies to the island
    const xs = box.edge.map(p => p[0]), ys = box.edge.map(p => p[1]);
    const sx = Math.max(0, Math.min(...xs)), sy = Math.max(0, Math.min(...ys));
    const sw = Math.max(1, Math.min(v.videoWidth, Math.max(...xs)) - sx), sh = Math.max(1, Math.min(v.videoHeight, Math.max(...ys)) - sy);
    const k = Math.min(1, 420 / Math.max(sw, sh)); t.width = Math.round(sw * k); t.height = Math.round(sh * k);
    t.getContext('2d')!.drawImage(v, sx, sy, sw, sh, 0, 0, t.width, t.height);
    const [l, tp] = toStage([sx, sy]); const [r, b] = toStage([sx + sw, sy + sh]);
    const clip = `polygon(${box.edge.map(p => `${(((p[0] - sx) / sw) * 100).toFixed(2)}% ${(((p[1] - sy) / sh) * 100).toFixed(2)}%`).join(', ')})`;
    Object.assign(t.style, { left: `${l}px`, top: `${tp}px`, width: `${r - l}px`, height: `${b - tp}px`, opacity: '1', transform: 'none', clipPath: clip });
    // the full frame, read once (its pixels read in the worker where the browser allows)
    const W = v.videoWidth, H = v.videoHeight; const f = Math.min(1, READ_SIDE / Math.max(W, H));
    const c = document.createElement('canvas');
    let r0: ScanResult | null = null;
    try {
      const frame = await grab(v, c, 0, 0, W, H, Math.round(W * f), Math.round(H * f)); c.width = c.height = 0;
      [r0] = await Promise.all([reader.scan(frame, LRef.current), sleep(MIN_FREEZE)]);
    } catch { r0 = null; }
    if (shot && weak(r0) && phaseRef.current === 'read') {
      try {
        const blob = await shot;
        if (blob && phaseRef.current === 'read') {
          const bmp = await createImageBitmap(blob); const q = Math.min(1, READ_SIDE / Math.max(bmp.width, bmp.height));
          const w = Math.round(bmp.width * q), h = Math.round(bmp.height * q);
          let img: Frame | ImageData;
          if (bitmaps) img = { bitmap: bmp, w, h };
          else { c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0, w, h); bmp.close(); img = g.getImageData(0, 0, w, h); c.width = c.height = 0; }
          const r1 = await reader.scan(img, LRef.current);
          if (!r0 || worth(r1) > worth(r0)) r0 = r1;
        }
      } catch { /* keep the preview frame's reading */ }
    }
    if (gone.current || phaseRef.current !== 'read') return;
    const res = r0;
    if (!res || !res.ok) return fail(res?.reason ? 'Could not read it. Hold the sheet flat, in good light.' : 'Could not read it. Try again a little closer.');
    if (sigOf(res) === lastSig.current) { // the sheet just saved, still in view: from now on it is only read quietly
      clear.current = { sig: lastSig.current, box, checked: performance.now() };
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
    if (gone.current) return;
    const out = saveRef.current(res);
    lastSig.current = sigOf(res); setPartial(null);
    beep(true); fly();
    later(() => {
      if (phaseRef.current !== 'read' && phaseRef.current !== 'partial') return;
      setGot(out); go('got'); video.current?.play().catch(() => {});
    }, reduce.current ? 120 : 640);
  };

  const fail = (msg: string) => {
    setHint(msg); go('fail'); beep(false);
    thumb.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
    video.current?.play().catch(() => {});
    later(() => { if (phaseRef.current === 'fail') { setHint('Point at an answer sheet'); go('find'); } }, 1500);
  };

  const next = () => {
    setGot(null); setPartial(null); setSteady(0);
    clear.current = { sig: lastSig.current, box: lastBox.current, checked: performance.now() };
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
        const back = (q: Pt[]) => q.map((p): Pt => [sx + p[0] / k, sy + p[1] / k]);
        const box = t?.quad && t.edge ? boxOf(back(t.quad), back(t.edge), t.pxPerMm / k) : null;
        if (!box) {
          // one look that misses keeps the guides where they were; the next searches the whole frame, the low-contrast way
          miss++; pass++;
          if (miss >= 3 && clear.current) clear.current.box = null; // it left the view: when a sheet comes back, read it quietly first
          if (miss >= 3 || !lastBox.current) { lastBox.current = null; placeGuides(null); drop(); setHint(t?.seen ? 'Fit the whole sheet in view' : clear.current ? 'Show the next sheet' : 'Point at an answer sheet'); }
        } else {
          miss = 0; lastBox.current = box;
          // close enough for the preview to read, or for the photo taken at capture
          const near = box.ppm >= MIN_PX_MM || (!!photo.current && box.ppm * photo.current.scale >= MIN_PX_MM + 1);
          placeGuides(box, t!.ok);
          const cl = clear.current;
          if (cl) setHint('Show the next sheet');
          if (!t!.ok) { drop(); if (!cl) setHint('Fit the whole sheet in view'); }
          else if (!near) { drop(); if (!cl) setHint('Move a little closer'); }
          else {
            if (!prev || moved(prev, box, 0.02)) { since = performance.now(); looks = 0; }
            prev = box; looks++;
            const still = looks >= 3 && performance.now() - since >= STEADY_MS;
            if (!cl) { setSteady(1); setHint('Hold still…'); if (still) { drop(); capture(box); } }
            else {
              // the sheet just saved is in view, or one like it. Moved far, or back after leaving: read it quietly as
              // soon as it is still; staying put: every QUIET_EVERY ms. Only other marks end the wait, and that sheet
              // is taken at once.
              if (cl.box && moved(cl.box, box, 0.25)) cl.box = null;
              if (still && performance.now() - cl.checked >= (cl.box ? QUIET_EVERY : 0)) {
                let other = false;
                try {
                  const W2 = v.videoWidth, H2 = v.videoHeight, f = Math.min(1, READ_SIDE / Math.max(W2, H2));
                  const r = await reader.scan(await grab(v, small, 0, 0, W2, H2, Math.round(W2 * f), Math.round(H2 * f)), LRef.current);
                  other = r.ok && r.quality.readable >= 0.85 && sigOf(r) !== cl.sig;
                } catch { /* look again next time */ }
                if (!alive) break;
                if (phaseRef.current === 'find' && clear.current === cl) {
                  if (other) { clear.current = null; drop(); capture(box); }
                  else { cl.box = box; cl.checked = performance.now(); }
                }
              }
            }
          }
        }
        // a slow phone gets breathing room: never more than two thirds of the time spent looking
        const cost = performance.now() - t0; const wait = Math.max(TRACK_EVERY - cost, cost * 0.5); if (wait > 0) await sleep(wait);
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
        {torch !== null && <button className="btn ghost icon" aria-pressed={torch} aria-label="Light" onClick={() => { setTrack({ torch: !torch }); setTorch(!torch); torchOn.current = !torch; }}><Ico n="bolt" s={20} /></button>}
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
        <video ref={video} playsInline muted autoPlay />
        <div ref={guides} className="cam-guides" data-found="false" data-steady={steady > 0 || undefined} aria-hidden>
          <svg><path ref={edgePath} /></svg><i /><i /><i /><i />
        </div>
        <canvas ref={thumb} className="cam-thumb" aria-hidden />
      </div>

      <div className="cam-bot">
        <span className="cam-count">{count} {linked ? 'sent' : 'scanned'}</span>
        {zoom ? <label className="zoom">Zoom<input type="range" min={zoom.min} max={zoom.max} step={zoom.step || 0.1} value={zoom.v} onChange={ev => { const v = +ev.target.value; setZoom({ ...zoom, v }); setTrack({ zoom: v }); }} /></label> : <span />}
      </div>
    </div>
  );
}
