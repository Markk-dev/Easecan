'use client';
/* The camera scanner, in four beats. It works the way a document scanner does: a light preview (1080p, so the camera
   opens at once and the phone stays cool), the paper's own edges outlined wherever it lies and however it is turned, and
   no button to press.
   1. Follow: about fifteen times a second a small copy of the frame (cut and shrunk on the GPU, its pixels read in a
      worker) is searched for the corner markers, and only markers that sit where one sheet's markers sit are kept, so a
      filled bubble or the next sheet on an uncut page never pulls the outline away. Once the sheet is found, only the
      part of the frame around it is searched, at a finer scale. A few missed looks do not drop the outline.
   2. Read: as soon as the sheet is held still, full frames are read in a second worker while the outline keeps
      following. A frame that leaves a doubt is followed by another, up to three, and they are judged together. A sheet
      held far off is read from the camera's full-resolution photo instead, where the browser can take one (Android).
   3. Receive: only now, with the answers in hand, the picture freezes for a fifth of a second and the sheet is drawn up
      into the island at the top, which opens with the score, the way a phone receives a file. The name can be typed
      there. A warning (the same paper again, part of the sheet unread) shows there too, never in a toast over the camera.
   4. Next: the paper just saved is not taken again while it stays in view. The next one is told apart by its answers
      and, when those agree, by the handwriting on its name line, so two students with the same score, or two perfect
      papers, are both taken.
   Closing the scanner cancels a reading under way: nothing is saved after it is gone. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import Ico from '@/components/icons';
import { GradeExam, layoutOf, Paper, paperVerdict, rosterNames, scorePaper } from '@/lib/omr/store';
import { comparePapers, MAX_FRAMES, settle, type ScanResult } from '@/lib/omr/scan';
import { toast } from '@/lib/toast';
import { beep, Frame, Reader } from './reader';
import { useNotch } from './notch';
import Buddy, { type Mood } from './Buddy';

type Pt = [number, number];
/** a sheet in view, in video pixels: q through the corner markers, edge the paper's own corners, ppm pixels per mm */
type Box = { q: [Pt, Pt, Pt, Pt]; edge: [Pt, Pt, Pt, Pt]; cx: number; cy: number; size: number; ppm: number };
/** the camera's still photo (ImageCapture: Chrome on Android); not in TypeScript's DOM types */
type Shooter = { takePhoto: (s?: Record<string, unknown>) => Promise<Blob>; getPhotoCapabilities: () => Promise<{ imageWidth?: { max: number }; imageHeight?: { max: number }; fillLightMode?: string[] }> };
type Phase = 'start' | 'find' | 'read' | 'got' | 'partial';
export interface Saved { paper: Paper; dup: Paper | null }

const TRACK_SIDE = 720;   // the long side of the whole frame searched, while no sheet is held
const NEAR_SIDE = 800;    // the long side of the part of the frame around a held sheet
const TRACK_EVERY = 60;   // ms between looks, at most
const STILL_SPEED = 0.14; // the sheet counts as still below this much of its own size a second
const STILL_MS = 180;     // and is read once it has been still this long
const FAR_WAIT = 900;     // a sheet too small for the preview to read (only the camera's photo reads it, slowly) waits this long first, with a word about it
const READ_FOR = 2600;    // ms spent reading one sheet at most (two frames at least, more while an answer is in doubt)
const PAIR_GAP = 90;      // ms between the two frames read at once, so they are two pictures and not one, where the browser
                          // cannot say when the camera's next picture comes (it can almost everywhere: then that one is read)
const SHAKY = 0.24;       // a frame softer than this (its blur against a bubble's radius) is left out while there is time
const FOCUS_EVERY = 1200; // ms between telling the camera where the sheet is, at most
const FOCUS_SETTLE = 300; // ms a camera takes to focus where it was told: no frame is read in that time, it would be soft
const MIN_PX_MM = 3;      // camera pixels per millimetre the full read needs; farther away, the teacher is asked to come closer
const GOOD_PX_MM = 4.5;   // under this, a word that closer reads better (it still reads at once from MIN_PX_MM)
const PHOTO_WAIT = 3000;  // ms the photo may take before the preview frame's reading is kept (only waited for when that reading is weak)
const QUIET_EVERY = 1000; // ms between quiet reads while the sheet just saved stays in view
const READ_SIDE = 3840;   // the long side of the frame read in full
const GLIDE_MS = 45;      // how softly the outline glides to where the paper is
const CAMERA_MS = 50;     // a picture is about this old when the page gets it
const AHEAD_MS = 240;     // the outline leads a moving paper by this much at most
const FREEZE_MS = 320;    // the picture stands still this long before the sheet flies
const FLY_MS = 980;       // slow enough to follow the paper into the island
const SOUND_KEY = 'easecan.sound';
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
/** what the island says while it waits */
const FIND = 'Point at a sheet', FIT = 'Fit the whole sheet in', NEXT = 'Show the next sheet', AGAIN = 'Show that sheet again';
/** what the notch says while a sheet is in view but not yet read: the mark in the notch is a spark by then */
const SEEN = new Set([FIT, 'Move closer', 'Closer reads better', 'Hold still', 'Hold it flat, in good light']);

/** the paper just saved, and what became of it since: where it lies (box; null once it moved) and whether it left the view */
type Last = { read: ScanResult; box: Box | null; left: boolean };

export default function Scanner({ e, reader, linked, save, finish, undo, review, onClose }: {
  e: GradeExam; reader: Reader; linked: boolean;
  /** save: keep a read (a linked phone holds it, unsent); finish: the teacher moved on, with the name typed for it (or '') */
  save: (r: ScanResult) => Saved; finish: (id: string, name: string) => void; undo: (id: string) => void; review?: (id: string) => void; onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('start');
  const [hint, setHint] = useState('Starting the camera');
  const [got, setGot] = useState<(Saved & { note: 'same' | 'maybe' | null }) | null>(null);
  const [partial, setPartial] = useState<ScanResult | null>(null);
  const [steady, setSteady] = useState(false);
  const [again, setAgain] = useState(false); // the sheet in view is the one just saved: offer to scan it once more
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [torch, setTorch] = useState<boolean | null>(null);
  const [sound, setSound] = useState(true);
  const video = useRef<HTMLVideoElement>(null); const stage = useRef<HTMLDivElement>(null); const flash = useRef<HTMLElement>(null);
  const guides = useRef<HTMLDivElement>(null); const island = useRef<HTMLDivElement>(null); const thumb = useRef<HTMLCanvasElement>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const photo = useRef<{ ic: Shooter; scale: number; off: boolean } | null>(null); const torchOn = useRef(false); const soundOn = useRef(true);
  const edgePath = useRef<SVGPathElement>(null); const markPath = useRef<SVGPathElement>(null);
  /** the outline as drawn (cur), where the last look saw the paper (to) and when (seen), and how fast it was moving */
  const shown = useRef<{ cur: Pt[] | null; to: Pt[] | null; vel: Pt[] | null; seen: number; raf: number; at: number }>({ cur: null, to: null, vel: null, seen: 0, raf: 0, at: 0 });
  const phaseRef = useRef<Phase>('start');
  const go = useCallback((p: Phase) => { phaseRef.current = p; setPhase(p); }, []);
  const layout = useMemo(() => layoutOf(e), [e]); const LRef = useRef(layout); LRef.current = layout; // sent to the worker once, not every frame
  const saveRef = useRef(save); saveRef.current = save;
  const closeRef = useRef(onClose); closeRef.current = onClose; // the camera never restarts because the parent re-rendered
  // the scanner is gone: a reading still under way is dropped, and its timers with it
  const gone = useRef(false); const timers = useRef(new Set<number>());
  const later = useCallback((f: () => void, ms: number) => { const id = window.setTimeout(() => { timers.current.delete(id); if (!gone.current) f(); }, ms); timers.current.add(id); }, []);
  useEffect(() => { const ts = timers.current; gone.current = false; return () => { gone.current = true; ts.forEach(clearTimeout); ts.clear(); }; }, []);
  const lastBox = useRef<Box | null>(null); const last = useRef<Last | null>(null);
  /** after Next: the saved paper is not taken twice. checked: when the sheet in view was last compared with it */
  const waiting = useRef<(Last & { checked: number }) | null>(null);
  /** the papers of this sitting, to tell a paper scanned twice from two papers with the same answers */
  const sitting = useRef<Pick<ScanResult, 'answers' | 'strip'>[]>([]);
  /** the last paper this camera took, while it can still be taken again (Retake), and its place in the sitting */
  const [retakeId, setRetakeId] = useState<string | null>(null); const lastSeat = useRef<(typeof sitting.current)[number] | null>(null);
  const reduce = useRef(false);
  useNotch(island);

  // the camera's picture fills the frame (object-fit: cover, a little cut off at two sides); this maps a video pixel to
  // the stage
  const toStage = useCallback((p: Pt): Pt => {
    const v = video.current, el = stage.current; if (!v || !el || !v.videoWidth) return p;
    const s = Math.max(el.clientWidth / v.videoWidth, el.clientHeight / v.videoHeight);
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
  /** Move the outline toward `pts`: the tracker looks several times a second, and in between the outline glides there a
      little every frame, so it follows the paper instead of jumping. A look is already old when its answer comes, so a
      paper on the move is drawn where it must be by now (`vel`: pixels a ms, `seen`: when the picture was taken) and not
      where it was. The corners are matched to the nearest ones drawn, so a sheet lying sideways or upside down does not
      make the outline spin. */
  const aim = useCallback((pts: Pt[], snap = false, vel: Pt[] | null = null, seen = 0) => {
    const s = shown.current;
    if (s.cur) {
      let best = 0, bd = Infinity;
      for (let k = 0; k < 4; k++) { const d = s.cur.reduce((t, p, i) => t + (p[0] - pts[(i + k) % 4][0]) ** 2 + (p[1] - pts[(i + k) % 4][1]) ** 2, 0); if (d < bd) { bd = d; best = k; } }
      pts = pts.map((_, i) => pts[(i + best) % 4]); vel = vel && vel.map((_, i) => vel![(i + best) % 4]);
    }
    s.to = pts; s.vel = vel; s.seen = seen;
    if (!s.cur || snap) { cancelAnimationFrame(s.raf); s.raf = 0; s.cur = pts.map(p => [p[0], p[1]] as Pt); drawGuides(s.cur); return; }
    if (s.raf) return;
    const tick = (now: number) => {
      const k = 1 - Math.exp(-Math.max(1, now - s.at) / GLIDE_MS); s.at = now; let moving = false;
      const ahead = s.vel ? Math.max(0, Math.min(AHEAD_MS, now - s.seen + CAMERA_MS + GLIDE_MS)) : 0; if (s.vel && ahead < AHEAD_MS) moving = true;
      const to = s.vel ? s.to!.map((p, i): Pt => [p[0] + s.vel![i][0] * ahead, p[1] + s.vel![i][1] * ahead]) : s.to!;
      s.cur = s.cur!.map((p, i) => {
        const t = to[i]; const x = p[0] + (t[0] - p[0]) * k, y = p[1] + (t[1] - p[1]) * k;
        if (Math.abs(t[0] - x) + Math.abs(t[1] - y) > 0.4) moving = true;
        return [x, y] as Pt;
      });
      if (!moving) s.cur = to.map(p => [p[0], p[1]] as Pt);
      drawGuides(s.cur); s.raf = moving ? requestAnimationFrame(tick) : 0;
    };
    s.at = performance.now(); s.raf = requestAnimationFrame(tick);
  }, [drawGuides]);

  /** The outline: on the paper's own edges once the sheet is found. Before that there is no frame to fit the paper into,
      only a small finder that waits in the middle, goes to the corner marks as they come into sight, and opens onto the
      sheet wherever it lies. */
  const placeGuides = useCallback((box: Box | null, whole: boolean, marks: Pt[] = [], vel: Pt[] | null = null, at = 0) => {
    const g = guides.current, el = stage.current; if (!g || !el) return;
    let pts: Pt[];
    const seen = marks.map(toStage);
    if (box) pts = box.edge.map(toStage);
    else {
      const c: Pt = seen.length ? [seen.reduce((s, p) => s + p[0], 0) / seen.length, seen.reduce((s, p) => s + p[1], 0) / seen.length] : [el.clientWidth / 2, el.clientHeight / 2]; const r = 26;
      pts = [[c[0] - r, c[1] - r], [c[0] + r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] + r]];
    }
    g.dataset.found = box ? (whole ? 'true' : 'part') : 'false';
    markPath.current?.setAttribute('d', whole ? '' : seen.map(p => `M${(p[0] - 5).toFixed(1)} ${p[1].toFixed(1)}a5 5 0 1 0 10 0a5 5 0 1 0 -10 0`).join(''));
    const o = toStage([0, 0]); aim(pts, reduce.current, box && vel && vel.map(v => { const p = toStage(v); return [p[0] - o[0], p[1] - o[1]] as Pt; }), at);
  }, [toStage, aim]);

  // camera
  useEffect(() => {
    let alive = true;
    reduce.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { const on = localStorage.getItem(SOUND_KEY) !== 'off'; soundOn.current = on; setSound(on); } catch { /* private mode */ }
    document.body.dataset.cam = '';
    const v = video.current!;
    (async () => {
      try {
        // browsers give no camera to a page on plain http (other than localhost): say so, not a script error
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(''), { name: window.isSecureContext ? 'NoCameraApi' : 'NotSecure' });
        // the first picture, or a clear message: never a black screen that says it is starting for ever
        const s = await openCamera(v, () => alive, x => { stream.current = x; }, () => setHint('Trying another camera'));
        if (!s || !alive) return;
        const track = s.getVideoTracks()[0]; const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] };
        // keep refocusing as the sheet comes closer: a soft picture is what makes marks hard to find
        if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
        if (caps.torch) setTorch(false);
        setHint(FIND); placeGuides(null, false); go('find');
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
    // the phone was turned: the picture has another shape, so the outline starts again from the next look
    const turned = () => { lastBox.current = null; if (phaseRef.current !== 'start') placeGuides(null, false); };
    window.addEventListener('resize', turned); v.addEventListener('resize', turned);
    const sh = shown.current;
    return () => { alive = false; cancelAnimationFrame(sh.raf); photo.current = null; delete document.body.dataset.cam; window.removeEventListener('resize', turned); v.removeEventListener('resize', turned); stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; };
  }, [go, placeGuides]);

  /** one look at the picture: the whole of it, or only around a sheet already held, at a finer scale */
  const look = useCallback(async (c: HTMLCanvasElement, held: Box | null, pass: number) => {
    const v = video.current!; const W = v.videoWidth, H = v.videoHeight;
    let sx = 0, sy = 0, sw = W, sh = H;
    if (held) {
      const xs = held.q.map(p => p[0]), ys = held.q.map(p => p[1]), pad = held.size * 0.2; // room for a sheet on the move
      sx = Math.max(0, Math.floor(Math.min(...xs) - pad)); sy = Math.max(0, Math.floor(Math.min(...ys) - pad));
      sw = Math.min(W, Math.ceil(Math.max(...xs) + pad)) - sx; sh = Math.min(H, Math.ceil(Math.max(...ys) + pad)) - sy;
      if (sw < 64 || sh < 64) { sx = 0; sy = 0; sw = W; sh = H; }
    }
    const k = Math.min(1, (held ? NEAR_SIDE : TRACK_SIDE) / Math.max(sw, sh)); const at = performance.now();
    const t = await reader.track(await grab(v, c, sx, sy, sw, sh, Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k))), LRef.current, pass);
    const back = (q: Pt[]) => q.map((p): Pt => [sx + p[0] / k, sy + p[1] / k]);
    return { t, box: t.quad && t.edge ? boxOf(back(t.quad), back(t.edge), t.pxPerMm / k) : null, marks: back(t.marks), at };
  }, [reader]);

  /** The paper is read: the picture freezes for a moment, the sheet lifts off it and is drawn into the island, and the
      island opens on the score. The reading is already done by then, so nothing is waited for here. */
  const receive = useCallback(async (res: ScanResult, box: Box | null) => {
    const v = video.current, t = thumb.current; if (gone.current || !v || !t) return;
    go('read'); setHint('Got it'); setPartial(null); setAgain(false); setSteady(false); waiting.current = null;
    v.pause(); const at = performance.now();
    const out = saveRef.current(res); const s = scorePaper(e, out.paper.answers, out.paper.overrides);
    // the same answers as another paper: the same paper again, or only two students who agree?
    const alike = sitting.current.map(x => comparePapers(x, res));
    const maybe = alike.includes('maybe') || (!!out.dup && !alike.length);
    const note = alike.includes('same') ? 'same' : maybe && s.score < s.total ? 'maybe' : null; // two perfect papers are nothing to remark on
    const seat = { answers: res.answers, strip: res.strip }; sitting.current = [seat, ...sitting.current].slice(0, 150);
    lastSeat.current = seat; setRetakeId(out.paper.id);
    const held = last.current = { read: res, box, left: false };
    // the beep and the flash the moment the paper is read; the look below only places the paper that flies
    if (soundOn.current) beep(true); else navigator.vibrate?.(30);
    flash.current?.animate([{ opacity: 0 }, { opacity: 0.45 }, { opacity: 0 }], { duration: 260, easing: 'ease-out' });
    const open = () => {
      if (phaseRef.current !== 'read') return;
      setName(''); setNaming(false); setGot({ ...out, note }); go('got'); video.current?.play().catch(() => {});
    };
    if (!box || reduce.current) { later(open, 160); return; }
    // once more on the frozen frame itself, so the cut-out lies exactly on the paper; if that takes long, the last
    // outline will do. It is done while the picture stands still, so it costs no time.
    const c = document.createElement('canvas');
    const seen = await within(look(c, box, 0), 220); if (seen?.box && seen.t.ok) { box = seen.box; held.box = box; } c.width = c.height = 0;
    if (gone.current || phaseRef.current !== 'read') return;
    // the paper, cut out of the frozen frame along its own edges and laid exactly over it: this is what flies to the island
    const xs = box.edge.map(p => p[0]), ys = box.edge.map(p => p[1]);
    const sx = Math.max(0, Math.min(...xs)), sy = Math.max(0, Math.min(...ys));
    const sw = Math.max(1, Math.min(v.videoWidth, Math.max(...xs)) - sx), sh = Math.max(1, Math.min(v.videoHeight, Math.max(...ys)) - sy);
    const k = Math.min(1, 420 / Math.max(sw, sh)); t.width = Math.round(sw * k); t.height = Math.round(sh * k);
    t.getContext('2d')!.drawImage(v, sx, sy, sw, sh, 0, 0, t.width, t.height);
    const [l, tp] = toStage([sx, sy]); const [r, b] = toStage([sx + sw, sy + sh]);
    const clip = `polygon(${box.edge.map(p => `${(((p[0] - sx) / sw) * 100).toFixed(2)}% ${(((p[1] - sy) / sh) * 100).toFixed(2)}%`).join(', ')})`;
    t.getAnimations().forEach(a => a.cancel());
    Object.assign(t.style, { left: `${l}px`, top: `${tp}px`, width: `${r - l}px`, height: `${b - tp}px`, opacity: '1', transform: 'none', clipPath: clip });
    later(() => {
      const isl = island.current; if (!isl) return;
      const a = t.getBoundingClientRect(), z = isl.getBoundingClientRect();
      const dx = z.left + z.width / 2 - (a.left + a.width / 2), dy = z.top + z.height / 2 - (a.top + a.height / 2); const m = Math.max(0.05, 30 / a.width);
      // drawn in from the top, the way a phone takes in a file: it stretches toward the island, then shrinks into it
      t.animate([
        { transform: 'translate(0, 0) scale(1, 1)', opacity: 1, offset: 0 },
        { transform: `translate(${dx * 0.12}px, ${dy * 0.1}px) scale(.9, 1.05)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${dx * 0.7}px, ${dy * 0.66}px) scale(${0.3 + m}, ${0.46 + m})`, opacity: 1, offset: 0.72 },
        { transform: `translate(${dx}px, ${dy}px) scale(${m}, ${m})`, opacity: 0, offset: 1 },
      ], { duration: FLY_MS, easing: 'cubic-bezier(.6, 0, .4, 1)', fill: 'forwards' });
      later(open, FLY_MS * 0.8);
    }, Math.max(0, FREEZE_MS - (performance.now() - at)));
  }, [e, go, later, look, toStage]);
  const receiveRef = useRef(receive); receiveRef.current = receive;

  const next = (keepName = true) => {
    if (keepName && got) finish(got.paper.id, name.trim()); // a linked phone sends the paper now, with its name
    const l = last.current; waiting.current = l && { ...l, checked: l.left || !l.box ? 0 : performance.now() };
    const t = thumb.current; if (t) { t.getAnimations().forEach(a => a.cancel()); t.style.opacity = '0'; }
    nameBox.current?.blur(); setGot(null); setPartial(null); setNaming(false); setName(''); setSteady(false); setAgain(false);
    setHint(NEXT); go('find');
  };

  /** Retake: the last paper is taken back (a linked phone that still holds it never sends it) and the same sheet may be
      read again at once. While a paper is only partly read, it is Retry. */
  const retake = () => {
    if (phaseRef.current === 'partial') { setPartial(null); setHint(FIND); go('find'); return; }
    if (!retakeId || phaseRef.current === 'read') return;
    undo(retakeId); setRetakeId(null);
    const seat = lastSeat.current; lastSeat.current = null; if (seat) sitting.current = sitting.current.filter(x => x !== seat);
    last.current = null; waiting.current = null;
    const t = thumb.current; if (t) { t.getAnimations().forEach(a => a.cancel()); t.style.opacity = '0'; }
    nameBox.current?.blur(); setGot(null); setPartial(null); setNaming(false); setName(''); setSteady(false); setAgain(false);
    setHint(AGAIN); go('find');
  };
  const canRetake = phase === 'partial' || (!!retakeId && (phase === 'find' || phase === 'got'));

  /** closing with a paper still open keeps the name typed so far (and sends a held paper) */
  const close = () => { if (got) finish(got.paper.id, name.trim()); onClose(); };

  // Look for a sheet, follow it, and read it as soon as it is held still. Looking and reading happen side by side, in two
  // workers, so the outline keeps following the paper while a frame is being read.
  useEffect(() => {
    let alive = true; let pass = 0, miss = 0, since = 0, looks = 0; let prev: { box: Box; at: number } | null = null;
    let was: { box: Box; at: number; vel: Pt[] } | null = null; // the last look that saw the sheet, and how its corners moved
    const small = document.createElement('canvas'), full = document.createElement('canvas');
    /** the frames read of the sheet now held; a new one starts whenever the sheet moves off or is lost */
    type Run = { reads: ScanResult[]; busy: boolean; from: number; fails: number; photo: boolean };
    const fresh = (): Run => ({ reads: [], busy: false, from: 0, fails: 0, photo: false }); let run = fresh();
    const drop = () => { since = 0; looks = 0; prev = null; setSteady(false); run = fresh(); };
    /** Focus and light the picture for the sheet: once the corner marks have found it, the camera is told where it lies,
        so it focuses and sets its exposure on the paper and not on the desk round it; when the sheet is lost, on the
        middle again. Chrome on Android (pointsOfInterest); elsewhere nothing happens. */
    let focused: { x: number; y: number; at: number } | null = null; let canFocus: boolean | null = null; let focusAt = 0;
    const focusOn = (box: Box | null) => {
      const t = stream.current?.getVideoTracks()[0]; const v = video.current; if (!t || !v?.videoWidth) return;
      if (canFocus === null) canFocus = 'pointsOfInterest' in ((t.getSettings?.() || {}) as object);
      if (!canFocus) return;
      const x = box ? box.cx / v.videoWidth : 0.5, y = box ? box.cy / v.videoHeight : 0.5; const now = performance.now();
      if (!box && !focused) return;
      if (focused && (now - focused.at < FOCUS_EVERY || Math.hypot(focused.x - x, focused.y - y) < 0.08)) return;
      focused = box ? { x, y, at: now } : null; focusAt = now;
      t.applyConstraints({ advanced: [{ pointsOfInterest: [{ x, y }] } as MediaTrackConstraintSet] }).catch(() => { canFocus = false; });
    };

    /** the camera's next picture, so the second of two frames read at once is another picture and not the same one twice */
    const nextPicture = () => new Promise<void>(res => {
      const v = video.current as (HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }) | null;
      if (!v?.requestVideoFrameCallback) { setTimeout(res, PAIR_GAP); return; }
      const t = setTimeout(res, PAIR_GAP * 3); v.requestVideoFrameCallback(() => { clearTimeout(t); res(); });
    });
    const frame = async () => {
      const v = video.current!; const W = v.videoWidth, H = v.videoHeight, f = Math.min(1, READ_SIDE / Math.max(W, H));
      return reader.scan(await grab(v, full, 0, 0, W, H, Math.round(W * f), Math.round(H * f)), LRef.current);
    };
    /** the camera's full-resolution photo, where the browser can take one */
    const still = async (): Promise<ScanResult | null> => {
      const ph = photo.current; if (!ph) return null;
      const blob = await within(ph.ic.takePhoto(ph.off && !torchOn.current ? { fillLightMode: 'off' } : undefined), PHOTO_WAIT); if (!blob) return null;
      const bmp = await createImageBitmap(blob); const q = Math.min(1, READ_SIDE / Math.max(bmp.width, bmp.height)); const w = Math.round(bmp.width * q), h = Math.round(bmp.height * q);
      if (bitmaps) return reader.scan({ bitmap: bmp, w, h }, LRef.current);
      full.width = w; full.height = h; const g = full.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0, w, h); bmp.close();
      const img = g.getImageData(0, 0, w, h); full.width = full.height = 0;
      return reader.scan(img, LRef.current);
    };
    /** Read frames of the held sheet and judge them together (settle, in lib/omr/scan.ts): never fewer than two, more
        while an answer is still in doubt, at most four. A phone with two readers reads them two at a time. A frame a
        moving hand blurred is left out while there is time for a sharper one. One frame can be blurred or catch the
        light on the pencil; what several frames agree on is what the paper says. */
    const readOnce = async () => {
      const mine = run; if (mine.busy) return; mine.busy = true; if (!mine.from) mine.from = performance.now();
      const stale = () => !alive || mine !== run || phaseRef.current !== 'find';
      const time = () => performance.now() - mine.from < READ_FOR;
      try {
        // two frames at once on a phone with two readers: the first two, and the next two when those leave a doubt
        const pair = reader.desks > 1 && MAX_FRAMES - mine.reads.length >= 2;
        const got = await Promise.all(pair ? [within(frame(), 5000), nextPicture().then(() => within(frame(), 5000))] : [within(frame(), 5000)]);
        if (stale()) return;
        let had = mine.reads.length; // frames judged already, in an earlier round
        for (let r of got) {
          if (!r) continue;
          // the photo only where the preview is too coarse for the sheet: on a phone it takes seconds (the photo itself,
          // then a picture several times the size to read), and the preview reads every sheet nearer than that well
          // (tests/compare.ts distance: no answer wrong without a flag down to 2.3 px/mm)
          if (weak(r) && photo.current && !mine.photo && (r.ok ? r.quality.pxPerMm : lastBox.current?.ppm ?? 0) < MIN_PX_MM) {
            mine.photo = true;
            try { const p = await still(); if (p && (!r.ok || worth(p) > worth(r))) r = p; } catch { /* keep the preview's reading */ }
            if (stale()) return;
          }
          if (!r.ok) { if (++mine.fails % 3 === 0) setHint('Hold it flat, in good light'); continue; }
          if ((r.quality.blur ?? 0) > SHAKY && time()) { setHint('Hold still'); continue; }
          if (mine.reads.length && comparePapers(mine.reads[mine.reads.length - 1], r) === 'other') { mine.reads = []; had = 0; mine.from = performance.now(); } // another sheet was laid on top meanwhile
          mine.reads.push(r);
        }
        if (!mine.reads.length) return;
        // judged a frame at a time, in the order read, as if they had come one after another: the frame read alongside
        // only saves waiting for it, and never changes what the one before would have settled
        let st = settle(mine.reads, LRef.current);
        for (let n = Math.max(2, had + 1); n < mine.reads.length; n++) { const one = settle(mine.reads.slice(0, n), LRef.current); if (one.done) { st = one; break; } }
        const m = st.result;
        if (!st.done && time()) return; // one more frame
        const wt = waiting.current;
        if (wt) {
          const c = comparePapers(wt.read, m);
          if (c === 'same' || (c === 'maybe' && !wt.left)) {
            wt.box = lastBox.current; wt.left = false; wt.checked = performance.now(); run = fresh(); setAgain(true); setHint('Already saved'); return;
          }
        }
        if (m.quality.readable < 0.85) { run = fresh(); setPartial(m); setHint(`${Math.round(m.quality.readable * 100)}% read`); go('partial'); return; }
        const box = lastBox.current; drop(); receiveRef.current(m, box);
      } catch { /* the next frame */ } finally { mine.busy = false; }
    };

    (async () => {
      while (alive) {
        const t0 = performance.now(); const v = video.current; const ph = phaseRef.current;
        if ((ph !== 'find' && ph !== 'got') || document.hidden || !v || v.readyState < 2 || !v.videoWidth) { await sleep(120); continue; }
        if (ph === 'got') {
          // while the score shows, only a glance now and then: has the paper been taken away?
          const l = last.current;
          if (l && !l.left && !v.paused) {
            try {
              const { t, box } = await look(small, null, miss); if (!alive) break;
              if (box && t.ok) { miss = 0; if (l.box && moved(l.box, box, 0.25)) l.box = null; } else if (++miss >= 3) { l.left = true; l.box = null; miss = 0; }
            } catch { /* look again */ }
          }
          if (phaseRef.current === 'got') await sleep(220); else { miss = 0; lastBox.current = null; }
          continue;
        }
        let seen: Awaited<ReturnType<typeof look>> | null = null;
        seen = await within(look(small, miss === 0 ? lastBox.current : null, pass), 1500); // a picture that never comes does not stop the next look
        if (!alive) break;
        if (phaseRef.current !== 'find') continue;
        const now = performance.now(); const wt = waiting.current; const box = seen?.box || null;
        if (!box) {
          // a look that misses keeps the outline where it was; the next searches the whole picture, the low-contrast way
          miss++; pass++; was = null;
          if (miss >= 4 || !lastBox.current) {
            if (wt && miss >= 4) { wt.box = null; wt.left = true; wt.checked = 0; setAgain(false); }
            lastBox.current = null; placeGuides(null, false, seen?.marks); drop(); focusOn(null);
            setHint(seen && seen.marks.length > 1 ? FIT : wt ? NEXT : FIND);
          }
        } else {
          miss = 0; lastBox.current = box; const whole = seen!.t.ok;
          const gap = was ? seen!.at - was.at : 0; let vel: Pt[] = box.edge.map(() => [0, 0]);
          if (was && gap > 0 && gap < 500 && !moved(was.box, box, 0.4)) {
            const w = was; vel = box.edge.map((p, i): Pt => { const x = (p[0] - w.box.edge[i][0]) / gap, y = (p[1] - w.box.edge[i][1]) / gap; return [x * 0.7 + w.vel[i][0] * 0.3, y * 0.7 + w.vel[i][1] * 0.3]; });
          }
          was = { box, at: seen!.at, vel };
          const quick = vel.reduce((s, v) => s + Math.hypot(v[0], v[1]), 0) / 4 * 1000 > box.size * STILL_SPEED * 0.5; // a still sheet is not led: the outline rests on it
          placeGuides(box, whole, seen!.marks, quick ? vel : null, seen!.at);
          // the camera is told where the sheet is as soon as it is seen whole, not as reading starts: it has focused by
          // the time the sheet is held still, and the frames read are sharp
          if (whole && !run.from) focusOn(box);
          // close enough for the preview to read, or for the photo
          const near = box.ppm >= MIN_PX_MM || (!!photo.current && box.ppm * photo.current.scale >= MIN_PX_MM + 1);
          const far = box.ppm < GOOD_PX_MM && box.size < Math.hypot(v.videoWidth, v.videoHeight) * 0.62; // it reads, but there is room to come closer
          if (wt?.box && moved(wt.box, box, 0.25)) { wt.box = null; wt.checked = 0; setAgain(false); }
          const newer = !wt || wt.left || !wt.box;
          if (!whole) { drop(); setHint(FIT); }
          else if (!near) { drop(); setHint('Move closer'); }
          else {
            const dt = prev ? Math.max(0.016, (seen!.at - prev.at) / 1000) : 1;
            const speed = prev ? (Math.hypot(box.cx - prev.box.cx, box.cy - prev.box.cy) + Math.abs(box.size - prev.box.size)) / box.size / dt : Infinity; // of its own size, a second
            if (speed > STILL_SPEED) { since = now; looks = 0; if (speed > STILL_SPEED * 5) run = fresh(); }
            prev = { box, at: seen!.at }; looks++;
            const held = looks >= 2 && now - since >= (box.ppm < MIN_PX_MM ? FAR_WAIT : STILL_MS) && now - focusAt >= FOCUS_SETTLE; const due = !wt || now - wt.checked >= (wt.box ? QUIET_EVERY : 0);
            setSteady(looks >= 2 && newer);
            if (newer && run.fails < 3) setHint(far ? 'Closer reads better' : 'Hold still');
            if (held && due) void readOnce();
          }
        }
        // a slow phone gets breathing room: never more than two thirds of the time spent looking
        const cost = performance.now() - t0; const wait = Math.max(TRACK_EVERY - cost, cost * 0.5); if (wait > 0) await sleep(wait);
      }
    })();
    return () => { alive = false; small.width = small.height = 0; full.width = full.height = 0; };
  }, [go, look, placeGuides, reader]);

  useEffect(() => { if (naming) nameBox.current?.focus({ preventScroll: true }); }, [naming]);

  const light = () => { const on = !torch; stream.current?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => {}); setTorch(on); torchOn.current = on; };
  const mute = () => { const on = !sound; setSound(on); soundOn.current = on; try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* private mode */ } if (on) beep(true); };
  const s = got ? scorePaper(e, got.paper.answers, got.paper.overrides) : null;
  // pass or fail only when no flagged mark could still change it; otherwise the marks that decide it are named
  const verdict = got ? paperVerdict(e, got.paper.answers, got.paper.overrides) : null; const pass = verdict !== 'fail';
  const names = useMemo(() => rosterNames(e), [e]);
  const typed = name.trim().toLowerCase(); const picks = naming && typed ? names.filter(n => n.toLowerCase().includes(typed) && n.toLowerCase() !== typed).slice(0, 3) : [];
  // the score is in the ring; beside it, the verdict, then what Next does with the paper (on a linked phone, only how
  // many marks are left to check: Next sending it on goes without saying)
  const check = verdict === 'check' && !!s?.flags;
  const under = !s ? '' : [check ? 'Before pass or fail' : !s.total ? 'No answer key yet' : linked ? '' : 'Saved', !check && s.flags ? `${s.flags} to check` : !check && got?.note === 'maybe' ? 'same answers as another' : ''].filter(Boolean).join(' · ');
  // the mark in the notch (components/grade/Buddy.tsx): looking about or asleep with nothing in view, a spark once a
  // sheet is, quicker while it is read, the score's ring once it is scored, unsure of a sheet that looks scanned already
  const mood: Mood = phase === 'got' ? (got?.note === 'same' ? 'doubt' : 'score') : phase === 'partial' ? 'squint' : phase === 'read' ? 'read'
    : again ? 'unsure' : steady || (phase === 'find' && SEEN.has(hint)) ? 'hold' : 'idle';
  const ring = phase === 'got' && s
    ? <div className="score-ring" data-pass={pass} style={{ '--p': s.total ? Math.round((100 * s.score) / s.total) : 100 } as React.CSSProperties}>{s.total ? s.score : <Ico n="check" s={15} />}</div>
    : null;
  const said = s && <><b>{!s.total ? 'Saved' : check ? `Check ${s.flags} mark${s.flags > 1 ? 's' : ''}` : pass ? 'Passed' : 'Failed'}</b><span>{under}</span></>;

  return (
    <div className="cam" role="dialog" aria-label="Scanner" data-phase={phase}>
      {/* the frame's fine edge round the picture; the island sits inside it, the buttons in the bar below */}
      <i className="cam-frame" data-steady={steady || undefined} aria-hidden />
      <div ref={stage} className="cam-stage">
        <video ref={video} playsInline muted autoPlay />
        <div ref={guides} className="cam-guides" data-found="false" data-steady={steady || undefined} aria-hidden>
          <svg><path ref={edgePath} className="cam-edge" /><path ref={markPath} className="cam-marks" /></svg><i /><i /><i /><i />
        </div>
        <i ref={flash} className="cam-flash" aria-hidden />
        <canvas ref={thumb} className="cam-thumb" aria-hidden />
        {phase === 'got' && got && <Burst key={got.paper.id} video={video} stage={stage} />}
      </div>

      <div ref={island} className="isl" data-phase={phase} data-naming={naming || undefined} data-steady={steady || undefined} aria-live="polite">
        <i className="isl-shape" aria-hidden><i data-p="b" /><i data-p="bm" /><i data-p="bl" /><i data-p="br" /><i data-p="l" /><i data-p="r" /><i data-p="tl" /><i data-p="tr" /></i>
        <Buddy mood={mood} big={phase === 'got' || phase === 'partial'} ring={ring} />
        {phase === 'got' && got && s ? (
          <form className="isl-got" onSubmit={ev => { ev.preventDefault(); next(); }}>
            <div className="isl-row">
              <span className="isl-gap" />
              {review && !linked
                ? <button type="button" className="isl-txt" aria-label={`${s.score} of ${s.total}. Review this paper`} onClick={() => { close(); review(got.paper.id); }}>{said}</button>
                : <div className="isl-txt">{said}</div>}
              {!naming && <button type="button" className="isl-btn" aria-expanded={false} onClick={() => setNaming(true)}>Add name</button>}
              <button type="submit" className="isl-btn go" autoFocus>Next</button>
            </div>
            <div className="isl-more" data-open={naming || undefined}><div>
              {naming && (
                <div className="isl-name">
                  <input ref={nameBox} value={name} onChange={ev => setName(ev.target.value)} placeholder="Student’s name" aria-label="Student’s name" maxLength={60} autoComplete="off" autoCapitalize="words" enterKeyHint="next" />
                  {picks.length > 0 && <div className="isl-picks">{picks.map(n => <button key={n} type="button" onClick={() => { setName(n); nameBox.current?.focus(); }}>{n}</button>)}</div>}
                </div>
              )}
            </div></div>
            {got.note === 'same' && !naming && (
              <p className="isl-warn"><Ico n="warn" s={15} /><span>This paper looks scanned already.</span>
                <button type="button" className="isl-link" onClick={() => { undo(got.paper.id); setRetakeId(null); next(false); }}>Undo</button></p>
            )}
          </form>
        ) : phase === 'partial' && partial ? (
          <div className="isl-got">
            <div className="isl-row isl-part">
              <span className="isl-gap" />
              <div className="isl-txt"><b>{hint}</b><span>Some of it is hidden or dark</span></div>
              <button type="button" className="isl-btn" onClick={() => { setPartial(null); setHint(FIND); go('find'); }}>Retry</button>
              <button type="button" className="isl-btn go" onClick={() => receive(partial, lastBox.current)}>Keep</button>
            </div>
          </div>
        ) : (
          <div className="isl-pill"><span className="isl-gap" /><span key={hint} className="isl-hint">{hint}</span>{again && <button type="button" className="isl-link" onClick={() => { waiting.current = null; setAgain(false); }}>Scan again</button>}</div>
        )}
      </div>

      <div className="cam-bot">
        <button type="button" className="cam-btn cam-back" onClick={close} aria-label="Back"><Ico n="left" s={22} /></button>
        <button type="button" className="cam-retake" onClick={retake} disabled={!canRetake}><Ico n="refresh" s={17} />Retake</button>
        <div className="cam-tools">
          <button type="button" className="cam-btn" aria-pressed={sound} aria-label={sound ? 'Turn the sound off' : 'Turn the sound on'} onClick={mute}><Ico n={sound ? 'sound' : 'soundOff'} s={21} /></button>
          {torch !== null && <button type="button" className="cam-btn cam-light" aria-pressed={torch} aria-label={torch ? 'Turn the light off' : 'Turn the light on'} onClick={light}><Ico n={torch ? 'flash' : 'flashOff'} s={21} /></button>}
        </div>
      </div>
    </div>
  );
}

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of time, for keyframes that must follow a CSS ease exactly */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const f = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => { let lo = 0, hi = 1; for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (f(x1, x2, m) < x) lo = m; else hi = m; } return f(y1, y2, (lo + hi) / 2); };
}
/** the wave's growth (grade.css, camWaveGrow): its length, its ease, its sizes; the bend under it keeps step */
const WAVE_MS = 2400, WAVE_EASE = bezier(0.16, 1, 0.3, 1), WAVE_FROM = 0.28, WAVE_TO = 3;
/** how far the bend moves the picture at the wave, how far down the picture it can reach, and the disc's radius at
    scale 1 (grade.css, .cam-warp: 146px across, the wave's brightest band) */
const WARP_PX = 4, WARP_H = 330, WARP_STEPS = 28, WARP_R = 73;
/** shares of the wave: the bend lets go from the first and is gone by the second; the disc fades from the third to the
    last, so by the time it shows through it matches the picture and nothing shows twice */
const WARP_LET = 0.28, WARP_GONE = 0.46, WARP_FADE = 0.42, WARP_END = 0.6;

/** a paper lands in the notch like a drop in water: one clay wave runs out from under it, quick at first and slow to
    fade, and under it the picture bends, as water bends what lies under it (grade.css, .cam-warp). Transform and
    opacity only, so the compositor plays them however busy the page is; inside the picture, so nothing spills past its
    edge. The bend costs one still of the picture's top, drawn once at its size on screen. */
function Burst({ video, stage }: { video: RefObject<HTMLVideoElement | null>; stage: RefObject<HTMLDivElement | null> }) {
  const warp = useRef<HTMLDivElement>(null); const still = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const w = warp.current, c = still.current, v = video.current, st = stage.current;
    if (!w || !c || !v || !st || !v.videoWidth || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // the top of the picture as it shows (object-fit: cover): the bend never reaches lower
    const W = st.clientWidth, SH = st.clientHeight, H = Math.min(SH, WARP_H);
    const sc = Math.max(W / v.videoWidth, SH / v.videoHeight), sx = (v.videoWidth - W / sc) / 2, sy = (v.videoHeight - SH / sc) / 2;
    c.width = Math.round(W); c.height = Math.round(H);
    try { c.getContext('2d')?.drawImage(v, sx, sy, W / sc, H / sc, 0, 0, c.width, c.height); } catch { return; }
    // laid where the picture is (the disc's middle is the burst's, 36px down the picture's middle)
    Object.assign(c.style, { left: `${WARP_R - W / 2}px`, top: `${WARP_R - 36}px`, width: `${W}px`, height: `${H}px`, transformOrigin: `${W / 2}px 36px` });
    // the disc grows as the wave does while the still inside it shrinks back almost as much: what is left magnifies
    // the still about the notch just enough to move it WARP_PX outward at the disc's edge, however far out that is.
    // Then the bend lets go and the picture settles back, and only then does the disc fade. Sampled closely
    // where the wave is quickest, so between two samples the two scales still multiply to that.
    const grow: Keyframe[] = [], keep: Keyframe[] = [];
    for (let i = 0; i <= WARP_STEPS; i++) {
      const t = (i / WARP_STEPS) ** 1.8, k = WAVE_FROM + (WAVE_TO - WAVE_FROM) * WAVE_EASE(t);
      const u = Math.min(1, Math.max(0, (t - WARP_LET) / (WARP_GONE - WARP_LET))), m = 1 + Math.min(0.1, (WARP_PX * (1 - u * u * (3 - 2 * u))) / (WARP_R * k));
      grow.push({ transform: `scale(${k.toFixed(4)})`, offset: t }); keep.push({ transform: `scale(${(m / k).toFixed(4)})`, offset: t });
    }
    const o: KeyframeAnimationOptions = { duration: WAVE_MS, delay: 80, fill: 'both' };
    const all = [w.animate(grow, o), c.animate(keep, o), w.animate([{ opacity: 0 }, { opacity: 1, offset: 0.04 }, { opacity: 1, offset: WARP_FADE }, { opacity: 0, offset: WARP_END }, { opacity: 0 }], o)];
    return () => all.forEach(a => a.cancel());
  }, [video, stage]);
  return (
    <>
      <div ref={warp} className="cam-warp" aria-hidden><canvas ref={still} /></div>
      <div className="cam-burst" aria-hidden><i className="cam-wave" /></div>
    </>
  );
}
