/* Optical mark reading for Easecan answer sheets. Pure TypeScript, no OpenCV: runs in the browser (main thread or a
   worker) and in Node for the accuracy tests.

   1. Multi-pass marker detection (adaptive threshold + connected components + low-contrast/shadow recovery) finds
      square fiducial markers and refines their four edges to sub-pixel lines, decoding the 3×3 rotation-aware code.
   2. Auto-layout resolution matches the detected markers against the exam's layout and, if paper size / ID-band
      geometry disagrees with the printed sheet, reads with both the exam's layout and the best other one and keeps the
      one whose printed circles sit where it says (the marks alone can pass a bowed sheet for another paper size).
   3. Fit a global homography sheet(mm) → image; on a bowed sheet, carry it along the bow with a thin-plate spline
      through every marker. Lock onto the printed bubble rows over two passes with outlier pruning, then build a smooth
      local displacement field so curved, bowed, or folded sheets track row by row. A column whose printed circles go
      on a row past its end is a row off, and is flagged rather than read.
   4. Measure each bubble's fill against its OWN local diagonal paper background (cancelling out shadows and pen
      overfill) and the ink black of the markers. Rows off the paper or missing printed circles are reported as
      unreadable, never guessed as blank. */
import { apply, Gray, H, homography, median, Pt, quantile, sample, scaleAt, solve } from './geom';
import { MARKER_CODES, PaperId, PAPERS, sheetLayout, SheetLayout } from './sheet';

export type { Gray } from './geom';
export type Status = 'ok' | 'blank' | 'multi' | 'faint' | 'erased' | 'stray' | 'unreadable' | 'unsure';
export interface Found { id: number; corners: Pt[]; size: number; dist: number; dark: number; light: number }
export interface Answer { q: number; marked: string[]; status: Status; fills: number[]; conf: number }
export interface ScanResult {
  ok: boolean; reason?: string;
  markers: Found[]; missing: number[]; h?: H;
  detectedPaper?: PaperId;
  answers: Answer[]; id: { value: string; status: Status[]; complete: boolean } | null;
  /** typical: how dark a typical answer on this sheet is (1: as dark as the corner marks). blur: how soft the picture
      is, against a bubble's radius (about 0.05 sharp; a hand that moved, 0.25 and more) */
  quality: { pxPerMm: number; readable: number; threshold: number; typical?: number; blur?: number; rowsLocked: number; ms: number;
    /** how far the sheet is bowed off flat, in rows, where it is enough to be followed (bendOf) */
    bent?: number };
  dots: { x: number; y: number; r: number; on: boolean; bad?: boolean }[];
  /** what was measured on each row, before judging: several frames of one sheet are judged together (mergeReads) */
  raws?: RowRaw[];
  /** the name line as written, straightened, in grey; s: its pixels per mm */
  strip?: Strip;
}
/** one printed row, as measured in one frame: per bubble how dark (fill), how much of it is dark (cover), in how many
    separate light gaps (gaps), and how crisp its printed circle is (edges) */
export type Strip = Gray & { s: number };
export interface RowRaw {
  key: string; fills: number[]; covers: number[]; gaps: number[]; rPx: number; ok: boolean; offPaper: boolean; edges: number[]; rowEdge: number;
  /** how much of the outer sampling ring the mark reaches (1 a fill, about half a moon, 0 a dot in the middle) */
  rings?: number[];
  /** several frames judged together: how far apart the frames measured each bubble */
  spread?: number[];
}

export function toGray(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Gray {
  const d = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < d.length; i++, j += 4) d[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  return { w, h, d };
}
export function shrink(g: Gray, f: number): Gray {
  f = Math.max(1, Math.floor(f)); if (f === 1) return g;
  const w = Math.floor(g.w / f), h = Math.floor(g.h / f), d = new Uint8Array(w * h), a = f * f;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0; for (let yy = 0; yy < f; yy++) { const o = (y * f + yy) * g.w + x * f; for (let xx = 0; xx < f; xx++) s += g.d[o + xx]; }
    d[y * w + x] = s / a;
  }
  return { w, h, d };
}

/* ---------- 1. blobs ---------- */
// scratch buffers, kept between calls: the live finder runs ten times a second and should not make garbage each time
let SI = new Int32Array(0), SB = new Uint8Array(0), SL = new Int32Array(0), SP = new Int32Array(4096);
function threshold(g: Gray, win: number, t: number, minDelta = 10) {
  const { w, h, d } = g; const W = w + 1;
  if (SI.length < W * (h + 1)) SI = new Int32Array(W * (h + 1));
  if (SB.length < w * h) SB = new Uint8Array(w * h);
  const I = SI, out = SB;
  for (let x = 0; x <= w; x++) I[x] = 0;
  for (let y = 0; y < h; y++) { let row = 0; const o = (y + 1) * W, p = y * W, r = y * w; I[o] = 0; for (let x = 0; x < w; x++) { row += d[r + x]; I[o + x + 1] = I[p + x + 1] + row; } }
  const rr = win >> 1;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - rr), y1 = Math.min(h, y + rr + 1), a0 = y0 * W, a1 = y1 * W, r = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - rr), x1 = Math.min(w, x + rr + 1);
      const mean = (I[a1 + x1] - I[a0 + x1] - I[a1 + x0] + I[a0 + x0]) / ((x1 - x0) * (y1 - y0));
      const v = d[r + x]; out[r + x] = v < mean * (1 - t) && v < mean - minDelta ? 1 : 0;
    }
  }
  return out;
}
interface Blob { n: number; x0: number; x1: number; y0: number; y1: number; sx: number; sy: number; label: number }
/** connected dark regions (8-neighbour), with typed arrays and no allocation per pixel */
function components(bin: Uint8Array, w: number, h: number) {
  const N = w * h; if (SL.length < N) SL = new Int32Array(N); const lab = SL; lab.fill(0, 0, N);
  let P = SP, next = 1;
  const find = (a: number) => { while (P[a] !== a) { P[a] = P[P[a]]; a = P[a]; } return a; };
  const unite = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) { if (a < b) P[b] = a; else P[a] = b; } };
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const i = r + x; if (!bin[i]) continue;
      const a = x > 0 ? lab[i - 1] : 0, b = y > 0 ? lab[i - w] : 0, c = y > 0 && x > 0 ? lab[i - w - 1] : 0, e = y > 0 && x < w - 1 ? lab[i - w + 1] : 0;
      let m = a; if (b && (!m || b < m)) m = b; if (c && (!m || c < m)) m = c; if (e && (!m || e < m)) m = e;
      if (!m) {
        if (next >= P.length) { const q = new Int32Array(P.length * 2); q.set(P); P = SP = q; }
        P[next] = next; lab[i] = next++; continue;
      }
      lab[i] = m;
      if (a && a !== m) unite(a, m); if (b && b !== m) unite(b, m); if (c && c !== m) unite(c, m); if (e && e !== m) unite(e, m);
    }
  }
  const cnt = new Int32Array(next), bx0 = new Int32Array(next).fill(w), bx1 = new Int32Array(next).fill(-1), by0 = new Int32Array(next).fill(h), by1 = new Int32Array(next).fill(-1);
  const bsx = new Float64Array(next), bsy = new Float64Array(next);
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const i = r + x; if (!lab[i]) continue; const l = find(lab[i]); lab[i] = l;
      cnt[l]++; bsx[l] += x; bsy[l] += y; if (x < bx0[l]) bx0[l] = x; if (x > bx1[l]) bx1[l] = x; if (y < by0[l]) by0[l] = y; if (y > by1[l]) by1[l] = y;
    }
  }
  const blobs: Blob[] = [];
  for (let l = 1; l < next; l++) if (cnt[l]) blobs.push({ n: cnt[l], x0: bx0[l], x1: bx1[l], y0: by0[l], y1: by1[l], sx: bsx[l], sy: bsy[l], label: l });
  return { lab, blobs };
}
const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function hull(pts: Pt[]): Pt[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
  const lo: Pt[] = [], up: Pt[] = [];
  p.forEach(q => { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); });
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const area = (q: Pt[]) => { let s = 0; q.forEach((p, i) => { const r = q[(i + 1) % q.length]; s += p[0] * r[1] - r[0] * p[1]; }); return s / 2; };
function quadOf(b: Blob, lab: Int32Array, w: number): Pt[] | null {
  const pts: Pt[] = [];
  for (let y = b.y0; y <= b.y1; y++) {
    let a = -1, z = -1; for (let x = b.x0; x <= b.x1; x++) if (lab[y * w + x] === b.label) { if (a < 0) a = x; z = x; }
    if (a >= 0) { pts.push([a - 0.5, y - 0.5], [a - 0.5, y + 0.5], [z + 0.5, y - 0.5], [z + 0.5, y + 0.5]); }
  }
  const H0 = hull(pts); if (H0.length < 4) return null;
  const c: Pt = [b.sx / b.n, b.sy / b.n];
  const far = (from: Pt, list: Pt[]) => list.reduce((m, p) => Math.hypot(p[0] - from[0], p[1] - from[1]) > Math.hypot(m[0] - from[0], m[1] - from[1]) ? p : m, list[0]);
  const A = far(c, H0), C = far(A, H0);
  let B: Pt | null = null, D: Pt | null = null, bm = 0, dm = 0;
  H0.forEach(p => { const v = cross(A, C, p); if (v > bm) { bm = v; B = p; } if (-v > dm) { dm = -v; D = p; } });
  if (!B || !D) return null;
  const q: Pt[] = [A, B, C, D]; const qa = Math.abs(area(q)), ha = Math.abs(area(H0));
  const side = Math.sqrt(ha); if (qa < ha * (side < 14 ? 0.72 : side < 24 ? 0.8 : 0.85)) return null;
  return area(q) < 0 ? [A, D, C, B] : q;
}

/* ---------- 2. edges and codes ---------- */
function intersect(a: [Pt, Pt], b: [Pt, Pt]): Pt | null {
  const [p, r] = a, [q, s] = b; const d = r[0] * s[1] - r[1] * s[0]; if (Math.abs(d) < 1e-9) return null;
  const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / d; return [p[0] + r[0] * t, p[1] + r[1] * t];
}
function refine(g: Gray, q: Pt[]): Pt[] {
  const c: Pt = [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
  const lines: ([Pt, Pt] | null)[] = q.map((a, i) => {
    const b = q[(i + 1) % 4]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 6) return null;
    const t: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]; let n: Pt = [t[1], -t[0]];
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if ((mid[0] - c[0]) * n[0] + (mid[1] - c[1]) * n[1] < 0) n = [-n[0], -n[1]];
    const R = Math.max(1.5, len / 5 * 0.55); const pts: Pt[] = [];
    for (let k = 1; k <= 11; k++) {
      const s = 0.12 + 0.76 * (k - 1) / 10; const p: Pt = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
      const prof: number[] = []; const step = Math.max(0.25, R / 12);
      for (let u = -R; u <= R + 1e-9; u += step) prof.push(sample(g, p[0] + n[0] * u, p[1] + n[1] * u));
      if (prof.some(Number.isNaN)) continue;
      const lo = Math.min(...prof), hi = Math.max(...prof); if (hi - lo < 14) continue; const mid2 = (lo + hi) / 2;
      let best = Infinity, at = NaN;
      for (let j = 1; j < prof.length; j++) if (prof[j - 1] < mid2 && prof[j] >= mid2) { const u = -R + step * (j - 1 + (mid2 - prof[j - 1]) / (prof[j] - prof[j - 1])); if (Math.abs(u) < Math.abs(best)) { best = u; at = u; } }
      if (!Number.isNaN(at)) pts.push([p[0] + n[0] * at, p[1] + n[1] * at]);
    }
    if (pts.length < 5) return null;
    const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    let sxx = 0, sxy = 0, syy = 0; pts.forEach(p => { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; });
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy); return [[mx, my], [Math.cos(ang), Math.sin(ang)]];
  });
  return q.map((p, i) => { const l1 = lines[(i + 3) % 4], l2 = lines[i]; if (!l1 || !l2) return p; const x = intersect(l1, l2); return x && Math.hypot(x[0] - p[0], x[1] - p[1]) < 4 + Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / 6 ? x : p; });
}
const ham = (a: number, b: number) => { let x = a ^ b, n = 0; while (x) { n += x & 1; x >>= 1; } return n; };
function decode(g: Gray, q: Pt[]): { id: number; corners: Pt[]; dist: number; dark: number; light: number } | null {
  let best: { id: number; corners: Pt[]; dist: number; dark: number; light: number } | null = null;
  for (let k = 0; k < 4; k++) {
    const cs = [q[k], q[(k + 1) % 4], q[(k + 2) % 4], q[(k + 3) % 4]];
    const h = homography([[0, 0], [5, 0], [5, 5], [0, 5]], cs); if (!h) continue;
    const at = (x: number, y: number) => { const p = apply(h, [x, y]); return sample(g, p[0], p[1]); };
    const cell = (r: number, c: number) => { let s = 0, n = 0; for (const [dx, dy] of [[0, 0], [-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) { const v = at(c + 0.5 + dx, r + 0.5 + dy); if (!Number.isNaN(v)) { s += v; n++; } } return n ? s / n : NaN; };
    const v: number[][] = []; for (let r = 0; r < 5; r++) { v.push([]); for (let c = 0; c < 5; c++) v[r].push(cell(r, c)); }
    const border: number[] = []; for (let i = 0; i < 5; i++) border.push(v[0][i], v[4][i], ...(i > 0 && i < 4 ? [v[i][0], v[i][4]] : []));
    const ring: number[] = []; for (let i = 0; i <= 10; i++) { const t = i / 2; ring.push(at(-0.65, t), at(5.65, t), at(t, -0.65), at(t, 5.65)); }
    const dark = median(border), light = quantile(ring, 0.72); if (!(light - dark > 16)) return null;
    const thr = (dark + light) / 2; if (border.filter(x => x < thr).length < 14) return null;
    let code = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (v[r + 1][c + 1] < thr) code |= 1 << (r * 3 + c);
    MARKER_CODES.forEach((m, id) => { const d = ham(m, code); if (d <= 1 && (!best || d < best.dist)) best = { id, corners: cs, dist: d, dark, light }; });
  }
  return best;
}

const markerCenter = (m: Found): Pt => [
  (m.corners[0][0] + m.corners[1][0] + m.corners[2][0] + m.corners[3][0]) / 4,
  (m.corners[0][1] + m.corners[1][1] + m.corners[2][1] + m.corners[3][1]) / 4,
];
function mergeFound(base: Found[], extra: Found[]): Found[] {
  const out = base.slice();
  for (const m of extra) {
    const mc = markerCenter(m);
    const idx = out.findIndex(o => {
      if (o.id !== m.id) return false;
      const oc = markerCenter(o);
      return Math.hypot(oc[0] - mc[0], oc[1] - mc[1]) < Math.max(o.size, m.size) * 0.65;
    });
    if (idx < 0) out.push(m);
    else if (m.dist < out[idx].dist || (m.dist === out[idx].dist && (m.light - m.dark) > (out[idx].light - out[idx].dark))) out[idx] = m;
  }
  return out;
}

export function findMarkers(full: Gray, maxSide = 1800, dbg?: Record<string, number>): Found[] {
  const f = Math.max(1, Math.ceil(Math.max(full.w, full.h) / maxSide));
  const g0 = shrink(full, f);
  let out = findOnGray(full, g0, f, Math.max(25, Math.round(Math.max(g0.w, g0.h) / 9)) | 1, 0.16, 10, dbg);
  const strongCount = (list: Found[]) => new Set(list.filter(m => m.dist === 0).map(m => m.id)).size;
  // Pass 2: low-contrast / deep-shadow recovery using a tighter local window and softer threshold
  if (strongCount(out) < 6) {
    const win2 = Math.max(17, Math.round(Math.max(g0.w, g0.h) / 18)) | 1;
    out = mergeFound(out, findOnGray(full, g0, f, win2, 0.09, 6, dbg));
  }
  // Pass 3: distant / small sheet recovery at finer scale
  if (strongCount(out) < 4 && f > 1) {
    const g1 = shrink(full, f - 1);
    const win3 = Math.max(25, Math.round(Math.max(g1.w, g1.h) / 9)) | 1;
    out = mergeFound(out, findOnGray(full, g1, f - 1, win3, 0.14, 8, dbg));
  }
  return out;
}
function findOnGray(full: Gray, g: Gray, f: number, win: number, t: number, minDelta: number, dbg?: Record<string, number>): Found[] {
  const tick = (k: string) => { if (dbg) dbg[k] = (dbg[k] || 0) + 1; };
  const bin = threshold(g, win, t, minDelta);
  const { lab, blobs } = components(bin, g.w, g.h);
  const out: Found[] = [];
  blobs.forEach(b => {
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
    if (Math.min(bw, bh) < 7 || Math.max(bw, bh) > Math.min(g.w, g.h) * 0.45 || Math.max(bw, bh) / Math.min(bw, bh) > 3.2) return;
    tick('size');
    const fill = b.n / (bw * bh); if (fill < 0.3 || fill > 0.99) return;
    tick('fill');
    const q = quadOf(b, lab, g.w); if (!q) return;
    tick('quad');
    const qa = area(q); if (b.n / qa < 0.55 || b.n / qa > 1.08) return;
    tick('density');
    const sides = q.map((p, i) => Math.hypot(q[(i + 1) % 4][0] - p[0], q[(i + 1) % 4][1] - p[1]));
    if (Math.max(...sides) / Math.min(...sides) > 2.6) return;
    tick('sides');
    const up = q.map(p => [p[0] * f + (f - 1) / 2, p[1] * f + (f - 1) / 2] as Pt);
    const dec = decode(full, refine(full, up)); if (!dec) return;
    tick('decoded');
    out.push({ ...dec, size: Math.sqrt(Math.abs(area(dec.corners))) });
  });
  return out;
}

/* ---------- 3. marker fitting + auto-layout detection ---------- */
const markerPts = (m: { x: number; y: number; s: number }): Pt[] => [[m.x, m.y], [m.x + m.s, m.y], [m.x + m.s, m.y + m.s], [m.x, m.y + m.s]];
interface FitResult { h: H; used: Found[]; meanErr: number; score: number }

function filterMarkerCandidates(found: Found[]) {
  const strong = found.filter(m => m.dist === 0);
  const ref = strong.length >= 2 ? strong : found;
  const mSize = median(ref.map(m => m.size)), mC = median(ref.map(m => m.light - m.dark));
  return found.filter(m => m.size > mSize * 0.55 && m.size < mSize * 1.8 && m.light - m.dark > mC * 0.42);
}

function fitMarkers(L: SheetLayout, found: Found[], centre?: Pt): FitResult | null {
  const cand = filterMarkerCandidates(found);
  const uniqueIds = new Set(cand.map(m => m.id)).size;
  if (uniqueIds < 2) return null;
  const fit = (ms: Found[]) => { const src: Pt[] = [], dst: Pt[] = []; ms.forEach(m => { markerPts(L.markers[m.id]).forEach((p, i) => { src.push(p); dst.push(m.corners[i]); }); }); return homography(src, dst); };
  const err = (h: H, m: Found) => markerPts(L.markers[m.id]).reduce((s, p, i) => { const a = apply(h, p); return s + Math.hypot(a[0] - m.corners[i][0], a[1] - m.corners[i][1]); }, 0) / 4;
  const agree = (h: H) => { const by = new Map<number, { m: Found; e: number }>(); cand.forEach(m => { const e = err(h, m); if (e < m.size * 0.35 && (!by.has(m.id) || e < by.get(m.id)!.e)) by.set(m.id, { m, e }); }); return [...by.values()]; };
  // two equally good sheets (an uncut page) are told apart by which is nearer the middle of the view, never by more
  // than a fraction of one marker
  const off = (set: { m: Found; e: number }[]) => {
    if (!centre || !set.length) return 0;
    const c = set.reduce((a, x) => { const p = markerCenter(x.m); return [a[0] + p[0] / set.length, a[1] + p[1] / set.length]; }, [0, 0]);
    return 0.4 * Math.min(1, Math.hypot(c[0] - centre[0], c[1] - centre[1]) / Math.hypot(centre[0], centre[1]));
  };
  const scoreOf = (set: { m: Found; e: number }[]) => set.length - set.reduce((s, x) => s + x.e / Math.max(1, x.m.size), 0) * 0.5 - off(set);
  const single = cand.length === uniqueIds;
  let best: { h: H; set: { m: Found; e: number }[] } | null = null;
  outer: for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
    if (cand[i].id === cand[j].id) continue;
    const h = fit([cand[i], cand[j]]); if (!h) continue;
    const set = agree(h);
    if (!best || scoreOf(set) > scoreOf(best.set)) best = { h, set };
    // when each marker id appears once and all of them agree, the refinement below fits the entire set identically
    if (single && set.length === uniqueIds) break outer;
  }
  if (!best || best.set.length < 2) return null;
  for (let it = 0; it < 2; it++) { const h = fit(best.set.map(x => x.m)); if (!h) break; const set = agree(h); if (set.length < best.set.length) break; best = { h, set }; }
  const meanErr = best.set.reduce((s, x) => s + x.e / Math.max(1, x.m.size), 0) / best.set.length;
  return { h: best.h, used: best.set.map(x => x.m), meanErr, score: best.set.length - meanErr * 3.5 };
}

type Fit = { layout: SheetLayout; fm: FitResult; switched: boolean; clean: boolean };
/** The layouts this sheet could be printed in, best first: the exam's own, when every mark sits where it says (clean),
    alone; otherwise every paper size and ID band whose marks fit, ranked by how many and how well. The marks alone can
    pass one sheet for another (half long and half letter differ only in height, which a camera's slant can make up, and
    a bowed sheet puts the exam's own marks off), so when another layout outranks the exam's own, scanSheet reads with
    both and keeps the one whose printed circles sit where it says. */
function layoutsOf(L: SheetLayout, found: Found[]): Fit[] {
  const fm0 = fitMarkers(L, found);
  const cand = filterMarkerCandidates(found);
  const strongIds = new Set(cand.filter(m => m.dist === 0).map(m => m.id)).size;
  if (fm0 && fm0.used.length >= Math.min(8, strongIds) && fm0.meanErr <= 0.05) return [{ layout: L, fm: fm0, switched: false, clean: true }];
  if (!L.spec) return fm0 ? [{ layout: L, fm: fm0, switched: false, clean: false }] : [];
  const out: (Fit & { rank: number })[] = fm0 ? [{ layout: L, fm: fm0, rank: fm0.score + 0.03, switched: false, clean: false }] : [];
  const papers = Object.keys(PAPERS) as PaperId[];
  const idOpts = [...new Set([L.spec.idDigits, 0, 2, 4, 6, 8, 10])];
  for (const paper of papers) {
    const seenMidY = new Set<number>();
    for (const idDigits of idOpts) {
      if (paper === L.spec.paper && idDigits === L.spec.idDigits) continue;
      const candL = sheetLayout({ ...L.spec, paper, idDigits });
      const midKey = Math.round(candL.markers[3].y * 10);
      if (seenMidY.has(midKey)) continue;
      seenMidY.add(midKey);
      const fm = fitMarkers(candL, found);
      if (!fm) continue;
      // Preserve the exam's preferred idDigits when the marker geometry is identical (e.g. A4/Letter id=2 vs id=5)
      out.push({ layout: candL, fm, rank: fm.score + (idDigits === L.spec.idDigits ? 0.01 : 0), switched: paper !== L.spec.paper || idDigits !== L.spec.idDigits, clean: false });
    }
  }
  return out.sort((x, y) => y.rank - x.rank).map(({ rank: _, ...f }) => f);
}
/** the best layout by its marks alone (the camera's guides, ten times a second) */
function resolveLayout(L: SheetLayout, found: Found[]): Fit | null { return layoutsOf(L, found)[0] ?? null; }

/* ---------- live tracking: the camera's guides, ten times a second ---------- */
export interface Track {
  /** a whole sheet is in view: four or more markers that agree, from the bottom band and from above it, and its outline
      inside the frame (a sheet running off the edge is framed but not read) */
  ok: boolean;
  /** the outline through the four corner markers' outer corners, in frame pixels, even where some are out of view */
  quad: Pt[] | null;
  /** the paper's own corners: where the fit puts them, moved onto the edge seen in the picture (a sheet is never cut
      quite true): what the scanner outlines */
  edge: Pt[] | null;
  /** the middle of every corner mark in sight, to show the scanner is on to something before it has the whole sheet */
  marks: Pt[];
  ids: number[]; seen: number; pxPerMm: number; paper: PaperId | null; ms: number;
}
let tracked: { key: string; L: SheetLayout } | null = null;
const keyOf = (L: SheetLayout) => L.spec ? `${L.spec.paper}|${L.spec.idDigits}|${L.spec.questions.length}|${L.spec.title}` : `${L.w}x${L.h}`;
const convex = (q: Pt[]) => { const s = q.map((p, i) => cross(p, q[(i + 1) % 4], q[(i + 2) % 4])); return s.every(v => v > 0) || s.every(v => v < 0); };
/** The paper's outline moved onto the edge the camera sees: along each side, the place where bright paper drops to a
    darker desk, within 4 mm of where the fit puts it. A side with no clear edge (an uncut page, a white desk) stays. */
function seenEdge(g: Gray, q: Pt[], ppm: number): Pt[] {
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4; const R = ppm * 4, st = 0.5;
  const sides = q.map((a, i): [Pt, Pt] => {
    const b = q[(i + 1) % 4]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const t: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let n: Pt = [t[1], -t[0]]; if (((a[0] + b[0]) / 2 - cx) * n[0] + ((a[1] + b[1]) / 2 - cy) * n[1] < 0) n = [-n[0], -n[1]];
    const hits: [number, number][] = [];
    for (let k = 0; k < 24; k++) {
      const s = len * (0.05 + 0.9 * k / 23); const prof: number[] = [];
      for (let u = -R; u <= R; u += st) prof.push(sample(g, a[0] + t[0] * s + n[0] * u, a[1] + t[1] * s + n[1] * u));
      let best = 0, at = 0;
      for (let j = 2; j < prof.length - 2; j++) { const d = (prof[j - 2] + prof[j - 1]) / 2 - (prof[j + 1] + prof[j + 2]) / 2; if (d > best) { best = d; at = j; } }
      const inside = prof.slice(0, 4).reduce((x, y) => x + y, 0) / 4;
      if (best > Math.max(12, inside * 0.09)) hits.push([s, -R + at * st]);
    }
    // a straight line through the hits, leaving out the ones that are off it
    let use = hits; let m = 0, c = 0;
    for (let it = 0; it < 3; it++) {
      if (use.length < 12) return [a, t];
      const ms = use.reduce((x, h) => x + h[0], 0) / use.length, mu = it ? use.reduce((x, h) => x + h[1], 0) / use.length : median(use.map(h => h[1]));
      const sxx = use.reduce((x, h) => x + (h[0] - ms) ** 2, 0); m = it ? use.reduce((x, h) => x + (h[0] - ms) * (h[1] - mu), 0) / (sxx || 1) : 0; c = mu - m * ms;
      const tol = ppm * (it ? 0.7 : 1.6); use = hits.filter(h => Math.abs(h[1] - (m * h[0] + c)) < tol);
    }
    if (use.length < 13 || Math.abs(m) > 0.04) return [a, t];
    return [[a[0] + n[0] * c, a[1] + n[1] * c], [t[0] + n[0] * m, t[1] + n[1] * m]];
  });
  return q.map((p, i) => { const x = intersect(sides[(i + 3) % 4], sides[i]); return x && Math.hypot(x[0] - p[0], x[1] - p[1]) < R * 1.8 ? x : p; });
}
/** the exam's sheet on each other paper, made once for the exam (the tracker tries them when a sheet leaves marks over) */
const onPapers = new WeakMap<SheetLayout, SheetLayout[]>();
function otherPapers(L: SheetLayout): SheetLayout[] {
  let ls = onPapers.get(L);
  if (!ls) { ls = L.spec ? (Object.keys(PAPERS) as PaperId[]).filter(p => p !== L.spec!.paper).map(paper => sheetLayout({ ...L.spec!, paper })) : []; onPapers.set(L, ls); }
  return ls;
}
/** the last time the other papers were tried and none placed more marks: not tried again for the same marks for a second */
let futile: { sig: string; at: number } | null = null;
/** One look at a small camera frame. One quick pass for markers (the next frame tries the low-contrast pass when this
    one finds no sheet), then only the markers that sit where one sheet's markers sit: a homography fitted to pairs of
    them has to agree with every marker it keeps, so a filled bubble that happens to decode as a marker, or the next
    sheet on an uncut page, never moves the guides. The paper the sheet was printed on is remembered between frames. */
export function trackSheet(g: Gray, L: SheetLayout, pass = 0): Track {
  const t0 = Date.now(); const side = Math.max(g.w, g.h);
  const found = pass % 2 === 0
    ? findOnGray(g, g, 1, Math.max(25, Math.round(side / 9)) | 1, 0.16, 10)
    : findOnGray(g, g, 1, Math.max(17, Math.round(side / 18)) | 1, 0.09, 6);
  const none = (): Track => ({ ok: false, quad: null, edge: null, marks: found.slice(0, 8).map(markerCenter), ids: [], seen: found.length, pxPerMm: 0, paper: null, ms: Date.now() - t0 });
  if (found.length < 2) return none();
  const key = keyOf(L); const centre: Pt = [g.w / 2, g.h / 2];
  let use = tracked && tracked.key === key ? tracked.L : L;
  let fm = fitMarkers(use, found, centre);
  const candIds = [...new Set(filterMarkerCandidates(found).map(m => m.id))].sort((a, b) => a - b);
  const rank = (f: FitResult, o: SheetLayout) => f.score + (o.spec?.paper === L.spec?.paper && o.spec?.idDigits === L.spec?.idDigits ? 0.03 : 0);
  const needSearch = !fm || fm.used.length < 4 || fm.used.length < candIds.length || fm.meanErr > 0.05;
  if (needSearch) {
    // marks left unplaced or fitting loosely: the sheet may be printed on another paper size. Every full-width paper
    // puts its top two bands alike, so a whole page passes for a half-page exam on its top five marks, leaving the
    // bottom band out. Try the cached layouts for all other paper sizes and keep the highest-scoring fit.
    const sig = `${key}|${use.spec?.paper}|${use.spec?.idDigits}|${candIds.join('')}`;
    if (!fm || fm.used.length < 4 || !(futile && futile.sig === sig && t0 - futile.at < 1000)) {
      let bestRank = fm ? rank(fm, use) : -Infinity, better = false;
      for (const other of [L, ...otherPapers(L)]) {
        if (other === use || (other.spec?.paper === use.spec?.paper && other.spec?.idDigits === use.spec?.idDigits)) continue;
        const f = fitMarkers(other, found, centre);
        if (!f) continue;
        const r = rank(f, other);
        if (r > bestRank + 0.01) { use = other; fm = f; bestRank = r; better = true; }
      }
      if (fm && fm.used.length >= 4) futile = better ? null : { sig, at: t0 };
    }
  }
  if (!fm) return none();
  if (fm.used.length >= 5 && fm.used.some(m => m.id >= 5) && fm.used.some(m => m.id <= 4)) tracked = { key, L: use };
  const M = use.markers, tl = M[0], tr = M[2], br = M[7], bl = M[5];
  const quad = ([[tl.x, tl.y], [tr.x + tr.s, tr.y], [br.x + br.s, br.y + br.s], [bl.x, bl.y + bl.s]] as Pt[]).map(p => apply(fm!.h, p));
  const ids = fm.used.map(m => m.id).sort((a, b) => a - b);
  const sane = convex(quad) && Math.abs(area(quad)) > side * side * 0.02 && fm.meanErr < 0.15;
  const m = side * 0.015, inside = quad.every(p => p[0] > -m && p[1] > -m && p[0] < g.w + m && p[1] < g.h + m);
  return {
    ok: sane && inside && ids.length >= 4 && ids.some(i => i >= 5) && ids.some(i => i <= 4), quad: sane ? quad : null,
    edge: sane ? seenEdge(g, ([[0, 0], [use.w, 0], [use.w, use.h], [0, use.h]] as Pt[]).map(p => apply(fm!.h, p)), scaleAt(fm.h, [use.w / 2, use.h / 2])) : null,
    marks: fm.used.map(markerCenter), ids, seen: found.length,
    pxPerMm: scaleAt(fm.h, [use.w / 2, use.h / 2]), paper: use.spec?.paper ?? null, ms: Date.now() - t0,
  };
}

/* ---------- 3b. a bowed sheet ---------- */
/** A sheet that is not flat (bowed, curled, held up in the middle) sits off the flat fit most in its middle, where the
    top and bottom centre markers are printed. Those markers say how far: a thin-plate spline through every marker's
    offset from the flat fit (sheet mm in, picture px out) is exact at the markers and smooth between them, so the rows
    between them are looked for where the page has carried them, not a row away (tests/compare.ts find, curled). */
function bendOf(at: Pt[], off: Pt[], scale: number): ((p: Pt) => Pt) | null {
  const n = at.length; if (n < 4) return null;
  const q = at.map((p): Pt => [p[0] / scale, p[1] / scale]);
  const U = (a: Pt, b: Pt) => { const r2 = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; return r2 > 1e-12 ? (r2 * Math.log(r2)) / 2 : 0; };
  const N = n + 3; const A: number[][] = Array.from({ length: N }, () => new Array(N).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i][j] = U(q[i], q[j]);
    A[i][n] = A[n][i] = 1; A[i][n + 1] = A[n + 1][i] = q[i][0]; A[i][n + 2] = A[n + 2][i] = q[i][1];
  }
  const wx = solve(A, [...off.map(o => o[0]), 0, 0, 0]), wy = solve(A, [...off.map(o => o[1]), 0, 0, 0]);
  if (!wx || !wy || [...wx, ...wy].some(v => !Number.isFinite(v))) return null;
  return (p: Pt): Pt => {
    const z: Pt = [p[0] / scale, p[1] / scale];
    let x = wx[n] + wx[n + 1] * z[0] + wx[n + 2] * z[1], y = wy[n] + wy[n + 1] * z[0] + wy[n + 2] * z[1];
    for (let i = 0; i < n; i++) { const u = U(z, q[i]); x += wx[i] * u; y += wy[i] * u; }
    return [x, y];
  };
}
/** off flat by more than this share of a row, the sheet is followed as bowed; under it, it is read flat as it always was */
const BENT = 0.25;
/** printed circles this plain a row beyond a column's end (and at least 0.6 as plain as the column's own) mean the column
    is a row off (see readWith) */
const PROBE = 0.12;

/* ---------- 4–5. row locking, curved-paper tracking & bubble reading ---------- */
interface RowGeo { pts: Pt[]; rPx: number; pitchPx: number }
// unit circles, computed once: the reader samples rings millions of times per frame
const circle = (n: number, phase = 0) => Array.from({ length: n }, (_, i) => { const a = ((i + phase) / n) * Math.PI * 2; return [Math.cos(a), Math.sin(a)] as Pt; });
const DIAG4 = [45, 135, 225, 315].map(a => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)] as Pt);
/** Where edgeScore looks round a bubble of radius r, as x, y offsets one after another: rings just inside the printed
    circle, on it and just outside it (0.86 r, r, 1.12 r), four points on the diagonals at 1.5 r, and a whole ring there
    for when the diagonals run off the picture. Made once for a radius: a row's search asks for the same one thousands of
    times. */
interface Rings { a: Float64Array; b: Float64Array; c: Float64Array; diag: Float64Array; out: Float64Array }
const ringsOf = (() => {
  const C10 = circle(10), C12 = circle(12);
  const offs = (u: Pt[], r: number) => { const o = new Float64Array(u.length * 2); u.forEach((p, i) => { o[2 * i] = p[0] * r; o[2 * i + 1] = p[1] * r; }); return o; };
  let at = NaN, last: Rings | null = null;
  return (r: number): Rings => {
    if (r !== at || !last) { at = r; last = { a: offs(C10, r * 0.86), b: offs(C12, r), c: offs(C12, r * 1.12), diag: offs(DIAG4, r * 1.5), out: offs(C12, r * 1.5) }; }
    return last;
  };
})();
/** The mean of the picture on the points o round (cx, cy), each read between pixels the way sample() reads it (the same
    sums in the same order, so the same numbers to the last bit); NaN when every point lies off the picture. */
function ringAt(g: Gray, cx: number, cy: number, o: Float64Array) {
  const d = g.d, w = g.w, xm = g.w - 1, ym = g.h - 1; let s = 0, k = 0;
  for (let i = 0; i < o.length; i += 2) {
    const x = cx + o[i], y = cy + o[i + 1];
    if (x < 0 || y < 0 || x > xm || y > ym) continue;
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, xm), y1 = Math.min(y0 + 1, ym);
    const fx = x - x0, fy = y - y0;
    const v = (d[y0 * w + x0] * (1 - fx) + d[y0 * w + x1] * fx) * (1 - fy) + (d[y1 * w + x0] * (1 - fx) + d[y1 * w + x1] * fx) * fy;
    if (v === v) { s += v; k++; }
  }
  return k ? s / k : NaN;
}
/** The paper round a circle: the brightest three of the four diagonal points (a neighbour's pencil or an X's leg in one
    quarter is left out), or the whole ring when fewer than three lie on the picture. */
function diagAt(g: Gray, cx: number, cy: number, t: Rings) {
  const d = g.d, w = g.w, xm = g.w - 1, ym = g.h - 1, o = t.diag; let q0 = 0, q1 = 0, q2 = 0, q3 = 0, k = 0;
  for (let i = 0; i < 8; i += 2) {
    const x = cx + o[i], y = cy + o[i + 1];
    if (x < 0 || y < 0 || x > xm || y > ym) continue;
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, xm), y1 = Math.min(y0 + 1, ym);
    const fx = x - x0, fy = y - y0;
    const v = (d[y0 * w + x0] * (1 - fx) + d[y0 * w + x1] * fx) * (1 - fy) + (d[y1 * w + x0] * (1 - fx) + d[y1 * w + x1] * fx) * fy;
    if (v !== v) continue;
    if (k === 0) q0 = v; else if (k === 1) q1 = v; else if (k === 2) q2 = v; else q3 = v;
    k++;
  }
  if (k < 3) return ringAt(g, cx, cy, t.out);
  // put in order, then added up low to high, as a sort would have left them
  let m: number;
  if (k === 3) {
    if (q0 > q1) { m = q0; q0 = q1; q1 = m; }
    if (q1 > q2) { m = q1; q1 = q2; q2 = m; }
    if (q0 > q1) { m = q0; q0 = q1; q1 = m; }
    return (q0 + q1 + q2) / 3;
  }
  if (q0 > q1) { m = q0; q0 = q1; q1 = m; }
  if (q2 > q3) { m = q2; q2 = q3; q3 = m; }
  if (q0 > q2) { m = q0; q0 = q2; q2 = m; }
  if (q1 > q3) { m = q1; q1 = q3; q3 = m; }
  if (q1 > q2) { m = q1; q1 = q2; q2 = m; }
  return (q1 + q2 + q3) / 3;
}
function edgeScore(g: Gray, pts: Pt[], r: number, dx: number, dy: number) {
  const t = ringsOf(r); let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const cx = pts[i][0] + dx, cy = pts[i][1] + dy;
    const inner = Math.min(ringAt(g, cx, cy, t.a), ringAt(g, cx, cy, t.b), ringAt(g, cx, cy, t.c));
    const outer = diagAt(g, cx, cy, t);
    if (Number.isNaN(inner) || Number.isNaN(outer)) return NaN;
    s += (outer - inner) / Math.max(24, outer);
  }
  return s / pts.length;
}
function lockRow(g: Gray, geo: RowGeo, range: number, cx = 0, cy = 0) {
  // coarse grid, then two finer grids around the best spot: same final step as one dense grid, a third of the work
  const fine = Math.max(0.5, geo.pitchPx * 0.06); let best = { s: -Infinity, dx: cx, dy: cy };
  const grid = (x0: number, y0: number, R: number, st: number) => {
    for (let dy = y0 - R; dy <= y0 + R + 1e-9; dy += st) for (let dx = x0 - R; dx <= x0 + R + 1e-9; dx += st) {
      const s = edgeScore(g, geo.pts, geo.rPx, dx, dy); if (s > best.s) best = { s, dx, dy };
    }
  };
  grid(cx, cy, range, fine * 1.5);
  grid(best.dx, best.dy, fine * 1.5, fine * 0.75);
  grid(best.dx, best.dy, fine * 0.75, fine * 0.375);
  return best;
}
/** Let a row turn or stretch a little to sit on its printed circles. Each bubble finds its best spot within a third of
    its radius; a straight-line fit along the row smooths those spots, so the row bends as a whole (a curled page, a
    slightly wrong tilt at one end) but one bubble never wanders onto a stray mark by itself. Returns per-bubble offsets. */
function alongRow(g: Gray, pts: Pt[], r: number): Pt[] {
  const zero = pts.map((): Pt => [0, 0]);
  if (pts.length < 3 || r < 1.5) return zero;
  const R = r * 0.34, st = Math.max(0.35, r * 0.085);
  const best = pts.map(p => {
    let b = { s: edgeScore(g, [p], r, 0, 0), dx: 0, dy: 0 };
    const grid = (x0: number, y0: number, RR: number, ss: number) => {
      for (let dy = y0 - RR; dy <= y0 + RR + 1e-9; dy += ss) for (let dx = x0 - RR; dx <= x0 + RR + 1e-9; dx += ss) {
        if (Math.abs(dx) > R + 1e-9 || Math.abs(dy) > R + 1e-9) continue;
        const s = edgeScore(g, [p], r, dx, dy); if (s > b.s) b = { s, dx, dy };
      }
    };
    grid(0, 0, R, st * 2); grid(b.dx, b.dy, st * 2, st);
    return b;
  });
  if (best.some(b => Number.isNaN(b.s))) return zero;
  const fit = (use: boolean[]) => {
    let W = 0, tm = 0, xm = 0, ym = 0;
    best.forEach((b, i) => { if (!use[i]) return; const w = Math.max(0.02, b.s); W += w; tm += w * i; xm += w * b.dx; ym += w * b.dy; });
    tm /= W; xm /= W; ym /= W; let stt = 0, stx = 0, sty = 0;
    best.forEach((b, i) => { if (!use[i]) return; const w = Math.max(0.02, b.s); stt += w * (i - tm) ** 2; stx += w * (i - tm) * (b.dx - xm); sty += w * (i - tm) * (b.dy - ym); });
    const bx = stt ? stx / stt : 0, by = stt ? sty / stt : 0;
    return best.map((_, i): Pt => [xm + bx * (i - tm), ym + by * (i - tm)]);
  };
  let use = best.map(() => true); let line = fit(use);
  use = best.map((b, i) => Math.abs(b.dx - line[i][0]) < r * 0.18 && Math.abs(b.dy - line[i][1]) < r * 0.18);
  if (use.filter(Boolean).length >= 3) line = fit(use);
  line = line.map(([x, y]): Pt => [Math.max(-R, Math.min(R, x)), Math.max(-R, Math.min(R, y))]);
  const sum = (o: Pt[]) => pts.reduce((a, p, i) => a + edgeScore(g, [p], r, o[i][0], o[i][1]), 0);
  return sum(line) > sum(zero) + 0.01 * pts.length ? line : zero;
}

/** Disk interior sampling: 25 points inside 0..0.56 r, clear of the printed outline. Returns the raw grey of each point;
    the caller turns them into how dark the bubble is (mean) and how much of it is dark (cover). */
const RING_IN: [number, number][] = [[0, 0],
  ...Array.from({ length: 6 }, (_, i) => [0.28, (i / 6) * Math.PI * 2] as [number, number]),
  ...Array.from({ length: 6 }, (_, i) => [0.42, ((i + 0.25) / 6) * Math.PI * 2] as [number, number]),
  ...Array.from({ length: 12 }, (_, i) => [0.56, ((i + 0.5) / 12) * Math.PI * 2] as [number, number])];
function diskSamples(g: Gray, c: Pt, r: number) {
  return RING_IN.map(([d, a]) => sample(g, c[0] + Math.cos(a) * r * d, c[1] + Math.sin(a) * r * d));
}
/** A real fill darkens the whole circle; a line, cross, slash or dot darkens a strip of it. cover is the share of the
    interior that is at least half as dark as the darkest part of the mark (1 for an even fill, light or dark); gaps is
    how many separate light gaps the outer sampling ring has (0 for a fill, 1 where a fill missed a side, 2 for a line
    or slash, 4 for a cross); ring is how much of that outer ring is dark (1 for a fill, about half for a circle shaded
    but for a moon on one side, 0 for a dot in the middle). */
function markOf(raw: number[], paper: number, den: number) {
  const vals = raw.filter(v => !Number.isNaN(v));
  if (!vals.length) return { fill: NaN, cover: 0, gaps: 0, ring: 0 };
  const f = vals.map(v => (paper - v) / den);
  const fill = Math.max(0, Math.min(1.2, f.reduce((a, b) => a + b, 0) / f.length));
  const top = quantile(f, 0.9); if (!(top > 0.12)) return { fill, cover: 0, gaps: 0, ring: 0 };
  const cover = f.filter(v => v >= top * 0.5).length / f.length;
  const ring = raw.slice(13).map(v => Number.isNaN(v) ? NaN : (paper - v) / den);
  const light = ring.map(v => !(v >= top * 0.5));
  let gaps = 0; for (let i = 0; i < light.length; i++) if (light[i] && !light[(i + light.length - 1) % light.length]) gaps++;
  if (gaps === 0 && light.every(Boolean)) gaps = 1;
  return { fill, cover, gaps, ring: light.filter(x => !x).length / light.length };
}

type ScanOpt = { found?: Found[]; debug?: Record<string, unknown>[] };
/** How well a read's printed circles sat where its layout put them: the share of question rows read, times how plain
    their circles were. A layout the sheet was not printed in, or one a row off, finds circles in few rows or none. */
const gridOf = (r: ScanResult) => {
  if (!r.ok || !r.raws) return -1;
  const q = r.raws.filter(x => x.key[0] === 'q'), ok = q.filter(x => x.ok);
  return ok.length ? (ok.length / q.length) * median(ok.map(x => x.rowEdge)) : 0;
};
export function scanSheet(input: Gray, inputLayout: SheetLayout, opt: ScanOpt = {}): ScanResult {
  const t0 = Date.now();
  const empty = (reason: string, markers: Found[] = []): ScanResult => ({
    ok: false, reason, markers,
    missing: inputLayout.markers.map(m => m.id).filter(id => !markers.some(f => f.id === id)),
    answers: [], id: null, quality: { pxPerMm: 0, readable: 0, threshold: 0, rowsLocked: 0, ms: Date.now() - t0 }, dots: [],
  });
  const found = opt.found || findMarkers(input);
  if (found.length < 2) return empty(found.length ? 'Only one corner mark is visible. Fit more of the sheet in the photo.' : 'No answer sheet found. Fill the frame with the sheet and keep it flat.', found);
  const fits = layoutsOf(inputLayout, found);
  if (!fits.length) return empty('The marks do not line up. Hold the camera straight over one sheet.', found);
  const top = fits[0], own = fits.find(f => !f.switched);
  if (top.clean || !top.switched || !own) return readWith(input, found, top, opt, empty, t0);
  // the marks fit another layout better than the exam's own: the sheet may be printed in it (or in an older version of
  // the exam's own that it matches better), or the exam's own marks may be off a bowed sheet. Both are read, and the one
  // whose printed circles sit where it says is kept
  const other = readWith(input, found, top, opt, empty, t0), mine = readWith(input, found, own, opt, empty, t0);
  return gridOf(other) >= gridOf(mine) ? other : mine;
}
function readWith(input: Gray, found: Found[], resolved: Fit, opt: ScanOpt, empty: (reason: string, markers?: Found[]) => ScanResult, t0: number): ScanResult {
  const L = resolved.layout;
  const fm = resolved.fm;

  // work at about 9 px per mm: enough for 3 mm bubbles, and fast on 12 MP photos
  const pxmm0 = median(fm.used.map(m => m.size / L.markers[m.id].s));
  // smaller than this a bubble is a few pixels wide and a wrong answer can pass for a sure one (tests/compare.ts distance)
  if (pxmm0 < 1.8) return empty('The sheet is too small in the photo. Take it from closer.', fm.used);
  const k = Math.max(1, Math.floor(pxmm0 / 9)); const g = shrink(input, k);
  const toG = (h: H): H => { const s = 1 / k, o = -(k - 1) / (2 * k); return [h[0] * s + h[6] * o, h[1] * s + h[7] * o, h[2] * s + h[8] * o, h[3] * s + h[6] * o, h[4] * s + h[7] * o, h[5] * s + h[8] * o, h[6], h[7], h[8]].map((v, _, a) => v / a[8]); };
  let h = toG(fm.h);
  // every whole marker of this sheet, at the working scale: those the flat fit used, and any other that sits off it by
  // less than two rows (the middle of a bowed page, left out of the fit for not being flat with the rest)
  const gOf = (c: Pt): Pt => [(c[0] - (k - 1) / 2) / k, (c[1] - (k - 1) / 2) / k];
  const centreOf = (id: number): Pt => { const m = L.markers[id]; return [m.x + m.s / 2, m.y + m.s / 2]; };
  const pitchG = (L.pitch * pxmm0) / k; const usedIds = new Set(fm.used.map(m => m.id)); const offIt = new Map<number, { m: Found; e: number }>();
  found.forEach(m => {
    if (m.dist !== 0 || usedIds.has(m.id) || !L.markers[m.id]) return;
    const a = gOf(markerCenter(m)), b = apply(h, centreOf(m.id)), e = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (e < 2 * pitchG && (!offIt.has(m.id) || e < offIt.get(m.id)!.e)) offIt.set(m.id, { m, e });
  });
  const all = [...fm.used, ...[...offIt.values()].map(x => x.m)];
  const marks = all.map(m => ({ at: centreOf(m.id), img: gOf(markerCenter(m)) }));
  const offsets = () => marks.map((m): Pt => { const p = apply(h, m.at); return [m.img[0] - p[0], m.img[1] - p[1]]; });
  const bentBy = marks.length >= 4 ? Math.max(...offsets().map(o => Math.hypot(o[0], o[1]))) / pitchG : 0;
  let bend: ((p: Pt) => Pt) | null = null;
  const reBend = () => { bend = bentBy > BENT ? bendOf(marks.map(m => m.at), offsets(), Math.max(L.w, L.h)) : null; };
  if (bentBy > BENT) {
    // a page bows between its edges: the four outer corners are the flat it bows from (a fit through all the marks
    // leans toward the bowed ones and skews the rest), and the spline takes every mark's offset from there
    const outer = [0, 2, 5, 7].map(id => all.find(m => m.id === id)).filter((m): m is Found => !!m);
    if (outer.length === 4) {
      const src: Pt[] = [], dst: Pt[] = [];
      outer.forEach(m => markerPts(L.markers[m.id]).forEach((p, i) => { src.push(p); dst.push(gOf(m.corners[i])); }));
      const ho = homography(src, dst); if (ho) h = ho;
    }
  }
  reBend();
  /** where a point of the sheet (mm) is in the picture: the flat fit, carried along the bow when there is one */
  const place = (hh: H, p: Pt): Pt => { const a = apply(hh, p); if (!bend) return a; const d = bend(p); return [a[0] + d[0], a[1] + d[1]]; };
  const mSrc: Pt[] = [], mDst: Pt[] = [];
  fm.used.forEach(m => markerPts(L.markers[m.id]).forEach((p, i) => { mSrc.push(p); mDst.push([(m.corners[i][0] - (k - 1) / 2) / k, (m.corners[i][1] - (k - 1) / 2) / k]); }));

  const allRows = [
    ...L.rows.map(r => ({ key: 'q' + r.q, col: r.col, bubbles: r.bubbles, pitch: L.pitch })),
    ...L.id.map(r => ({ key: 'd' + r.digit, col: -1, bubbles: r.bubbles, pitch: L.idPitch })),
  ];
  const locked = new Map<string, { imgMid: Pt; s: number; cx: number; cy: number; col: number }>();
  const geoOf = (hh: H, row: typeof allRows[number]): RowGeo | null => {
    const pts = row.bubbles.map(b => place(hh, [b.x, b.y])); const sc = scaleAt(hh, [row.bubbles[0].x, row.bubbles[0].y]);
    const rPx = row.bubbles[0].r * sc; const m = rPx * 1.65 + 2;
    if (pts.some(p => p[0] < m || p[1] < m || p[0] > g.w - 1 - m || p[1] > g.h - 1 - m)) return null;
    return { pts, rPx, pitchPx: row.pitch * sc };
  };

  // Pass 0 & Pass 1: global homography refinement using locked bubble rows (not on a bowed page: no flat fit is right
  // for its rows, and the marks and the spline already place them)
  for (let pass = 0; pass < (bend ? 0 : 2); pass++) {
    const src = mSrc.slice(), dst = mDst.slice();
    allRows.forEach(row => {
      const geo = geoOf(h, row); if (!geo || geo.rPx < 1.2) return;
      const r = lockRow(g, geo, geo.pitchPx * (pass ? 0.28 : 0.40));
      if (!(r.s > 0.05)) { locked.delete(row.key); return; }
      const mi = Math.floor(row.bubbles.length / 2);
      const mid = row.bubbles[mi];
      locked.set(row.key, { imgMid: [geo.pts[mi][0] + r.dx, geo.pts[mi][1] + r.dy], s: r.s, cx: mid.x, cy: mid.y, col: row.col });
      row.bubbles.forEach((b, i) => { src.push([b.x, b.y]); dst.push([geo.pts[i][0] + r.dx, geo.pts[i][1] + r.dy]); });
    });
    let h2 = src.length > mSrc.length + 8 ? homography(src, dst) : null;
    if (h2) {
      const res = src.map((p, i) => { const a = apply(h2!, p); return Math.hypot(a[0] - dst[i][0], a[1] - dst[i][1]); });
      const lim = Math.max(1.5, 3 * median(res)); const keep = res.map((e, i) => e <= lim || i < mSrc.length);
      const h3 = homography(src.filter((_, i) => keep[i]), dst.filter((_, i) => keep[i])); if (h3) h2 = h3;
      h = h2; reBend();
    }
  }

  // Bidirectional per-column sequential tracking: marches smoothly across curved, bowed, or folded paper
  // without ever jumping onto an adjacent row (max drift per row step is bounded well below half a pitch).
  const rowLock = new Map<string, { dx: number; dy: number; s: number }>();
  const cols = new Map<number, typeof allRows>();
  allRows.forEach(row => { const list = cols.get(row.col) || []; list.push(row); cols.set(row.col, list); });
  cols.forEach(list => {
    list.sort((a, b) => a.bubbles[0].y - b.bubbles[0].y);
    const trace = (ordered: typeof allRows) => {
      const m = new Map<string, { dx: number; dy: number; s: number }>();
      let cx = 0, cy = 0;
      for (const row of ordered) {
        const geo = geoOf(h, row); if (!geo || geo.rPx < 1.2) continue;
        const r = lockRow(g, geo, geo.pitchPx * 0.26, cx, cy);
        if (r.s > 0.06 && Math.hypot(r.dx - cx, r.dy - cy) <= geo.pitchPx * 0.34) {
          m.set(row.key, r);
          cx = r.dx; cy = r.dy;
        } else {
          m.set(row.key, { dx: cx, dy: cy, s: r.s });
        }
      }
      return m;
    };
    const fwd = trace(list);
    const bwd = trace(list.slice().reverse());
    list.forEach(row => {
      const a = fwd.get(row.key), b = bwd.get(row.key);
      if (a && b) {
        const geo = geoOf(h, row);
        const close = geo && Math.hypot(a.dx - b.dx, a.dy - b.dy) < geo.pitchPx * 0.25;
        rowLock.set(row.key, close ? { dx: (a.dx + b.dx) / 2, dy: (a.dy + b.dy) / 2, s: Math.max(a.s, b.s) } : (a.s >= b.s ? a : b));
      } else if (a || b) {
        rowLock.set(row.key, (a || b)!);
      }
    });
  });

  // A column read a row off (a sheet bowed more than its marks could say, a slip in the tracking) would take every
  // answer from its neighbour, each one plain. No circles are printed a row before a column's first question or after its
  // last, so circles found there mean the column is not where it is thought to be: its rows are flagged, never read.
  // The look a row beyond is taken only where no marker is printed near it (a marker's straight black edges pass for a
  // circle's), and against how plainly the column's own rows showed their circles.
  const offCols = new Set<number>(), probes: number[] = [];
  // a marker that was not seen is covered (a corner out of the picture, a finger, a deep shadow): nothing near it is
  // looked at, two rows round
  const seenIds = new Set(all.map(m => m.id));
  const nearMark = (x: number, y: number, r: number) => L.markers.some(m => { const R = seenIds.has(m.id) ? r : r + 2 * L.pitch; return x > m.x - R && x < m.x + m.s + R && y > m.y - R && y < m.y + m.s + R; });
  cols.forEach((list, col) => {
    if (col < 0 || !list.length) return;
    const own = median(list.map(row => rowLock.get(row.key)?.s ?? NaN).filter(v => !Number.isNaN(v)));
    for (const [row, dir] of [[list[0], -1], [list[list.length - 1], 1]] as const) {
      const tr = rowLock.get(row.key); if (!tr) continue;
      const ghost = row.bubbles.map(b => ({ ...b, y: b.y + dir * row.pitch })).filter(b => !nearMark(b.x, b.y, b.r * 1.8 + 1));
      if (ghost.length < 3) continue;
      const geo = geoOf(h, { ...row, bubbles: ghost }); if (!geo || geo.rPx < 1.2) continue;
      // only where there is paper: the edge of a corner out of the picture, or of the desk, passes for a circle's too
      const own0 = geoOf(h, row); if (!own0) continue;
      const between = (pts: Pt[]) => pts.slice(1).map((p, i) => sample(g, (p[0] + pts[i][0]) / 2 + tr.dx, (p[1] + pts[i][1]) / 2 + tr.dy));
      const paperHere = Math.min(...between(geo.pts)), paperRow = median(between(own0.pts));
      if (!(paperHere > paperRow * 0.8)) continue;
      const r = lockRow(g, geo, geo.pitchPx * 0.2, tr.dx, tr.dy); probes.push(+(r.s / own).toFixed(2));
      if (r.s > Math.max(PROBE, own * 0.6)) offCols.add(col);
    }
  });
  if (opt.debug) opt.debug.push({ key: 'probes', probes, offCols: [...offCols] });

  // marker ink and paper levels give the scale for "how filled" (allow up to 0.75 for low-contrast / dim photos)
  const kInk = Math.min(0.75, Math.max(0.04, median(fm.used.map(m => m.dark / Math.max(1, m.light)))));
  const mLight = fm.used.map(m => ({ x: L.markers[m.id].x + L.markers[m.id].s / 2, y: L.markers[m.id].y + L.markers[m.id].s / 2, v: m.light }));
  const paperAt = (x: number, y: number) => { let s = 0, w = 0; mLight.forEach(m => { const d2 = (m.x - x) ** 2 + (m.y - y) ** 2 + 25; s += m.v / d2; w += 1 / d2; }); return s / w; };
  const DIAG = [45, 135, 225, 315].flatMap(a => [a - 10, a, a + 10]).map(a => a * Math.PI / 180);

  type Raw = RowRaw & { pts: Pt[] };
  const raws: Raw[] = allRows.map(row => {
    const geo = geoOf(h, row); if (!geo) return { key: row.key, fills: [], covers: [], gaps: [], rings: [], pts: [], rPx: 0, ok: false, offPaper: true, edges: [], rowEdge: 0 };
    const tr = rowLock.get(row.key) || { dx: 0, dy: 0, s: 0 };
    const off = alongRow(g, geo.pts.map((p): Pt => [p[0] + tr.dx, p[1] + tr.dy]), geo.rPx).map((o): Pt => [o[0] + tr.dx, o[1] + tr.dy]);
    const pts = geo.pts.map((p, i): Pt => [p[0] + off[i][0], p[1] + off[i][1]]);
    // per-bubble diagonal paper sampling (sheet diagonals so rotated photos align properly)
    const diag = row.bubbles.map((b, bi) => [0, 1, 2, 3].map(qIdx => {
      let s = 0, n = 0;
      for (let j = 0; j < 3; j++) {
        const a = DIAG[qIdx * 3 + j];
        const q = place(h, [b.x + Math.cos(a) * b.r * 1.62, b.y + Math.sin(a) * b.r * 1.62]);
        const v = sample(g, q[0] + off[bi][0], q[1] + off[bi][1]);
        if (!Number.isNaN(v)) { s += v; n++; }
      }
      return n ? s / n : NaN;
    }));
    // per-bubble local paper brightness = mean of brightest 3 of 4 diagonals (immune to 1-side pen bleed/X-marks AND cross-row shadows!)
    const localPapers = diag.map(d => {
      const s = d.filter(v => !Number.isNaN(v)).sort((a, b) => a - b);
      if (s.length >= 4) return (s[1] + s[2] + s[3]) / 3;
      return s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN;
    });
    const rowPaper = median(localPapers);
    const marks = pts.map((p, i) => {
      const lp = Number.isNaN(localPapers[i]) ? rowPaper : localPapers[i];
      return markOf(diskSamples(g, p, geo.rPx), lp, Math.max(18, lp * (1 - kInk)));
    });
    const fills = marks.map(m => m.fill), covers = marks.map(m => m.cover), gaps = marks.map(m => m.gaps), rings = marks.map(m => m.ring);
    const edges = pts.map(p => edgeScore(g, [p], geo.rPx, 0, 0));
    const rowEdge = median(edges);

    // Off-paper / cut-edge check:
    // Require >= 2 dark diagonals on a bubble (d[1] << d[3]) OR whole bubble far darker than row paper
    const straddle = diag.some((d, i) => {
      const s = d.filter(v => !Number.isNaN(v)).sort((a, b) => a - b);
      if (s.length < 4) return true;
      const twoDark = s[1] < 0.58 * s[3];
      const oneEdgeCut = s[0] < 0.52 * s[3] && fills[i] < 0.25 && edges[i] < 0.14;
      const bubbleDark = localPapers[i] < 0.65 * rowPaper;
      return twoDark || oneEdgeCut || bubbleDark;
    });
    const c = row.bubbles[Math.floor(row.bubbles.length / 2)];
    const expectedPaper = paperAt(c.x, c.y);
    // Distinguish dark desk (dark + weak/no printed circles) from a real shadow over valid paper (dark but crisp circles!)
    const dim = rowPaper < 0.30 * expectedPaper || (rowPaper < 0.48 * expectedPaper && rowEdge < 0.16);
    const offPaper = straddle || dim;
    if (opt.debug) opt.debug.push({ key: row.key, straddle, dim, paper: Math.round(rowPaper), diag: diag.map(d => d.map(v => Math.round(v))), edges: edges.map(e => +e.toFixed(3)), fills: fills.map(v => +v.toFixed(2)), covers: covers.map(v => +v.toFixed(2)), gaps, lock: +tr.s.toFixed(3), off: [+tr.dx.toFixed(1), +tr.dy.toFixed(1)], bend: off.map(o => [+(o[0] - tr.dx).toFixed(1), +(o[1] - tr.dy).toFixed(1)]) });
    return { key: row.key, fills, covers, gaps, rings, pts, rPx: geo.rPx, ok: !offPaper && !offCols.has(row.col), offPaper, edges, rowEdge };
  });

  const { answers, id, T, okRows, typical } = judge(raws, L);
  const dots: ScanResult['dots'] = [];
  const toImg = (p: Pt): Pt => [p[0] * k + (k - 1) / 2, p[1] * k + (k - 1) / 2];
  const got = new Map(answers.map(a => ['q' + a.q, a.marked]));
  const label = new Map(allRows.map(r => [r.key, r.bubbles.map(b => b.l)]));
  raws.forEach(r => {
    if (!got.has(r.key)) return;
    r.pts.forEach((p, i) => { const q = toImg(p); dots.push({ x: q[0], y: q[1], r: r.rPx * k, on: okRows.has(r.key) && got.get(r.key)!.includes(label.get(r.key)![i]), ...(okRows.has(r.key) ? {} : { bad: true }) }); });
  });

  const readable = readableOf(answers);
  const rMed = median(raws.filter(r => r.ok).map(r => r.rPx)) * k;
  const blur = rMed > 0 ? softness(input, fm.used) / rMed : NaN;
  // most rows out of reach and not one mark in the rest: the grid is lying beside the answers, and those rows are not blanks
  const missed = readable < 0.5 && !answers.some(a => a.marked.length);
  return {
    ok: readable > 0 && !missed, reason: !readable ? 'The answer area is not in the photo.' : missed ? 'The answers could not be lined up. Take the photo again, closer and from straight above.' : undefined,
    markers: fm.used,
    missing: L.markers.map(m => m.id).filter(i => !fm.used.some(f => f.id === i)),
    h: fm.h,
    detectedPaper: resolved.switched ? L.spec.paper : undefined,
    answers, id, dots,
    raws: raws.map(({ key, fills, covers, gaps, rings, rPx, ok, offPaper, edges, rowEdge }) => ({ key, fills, covers, gaps, rings, rPx, ok, offPaper, edges, rowEdge })),
    strip: stripOf(g, h, L),
    quality: { pxPerMm: pxmm0, readable, threshold: +T.toFixed(3), typical: +typical.toFixed(3), ...(Number.isFinite(blur) ? { blur: +blur.toFixed(3) } : {}), rowsLocked: locked.size, ms: Date.now() - t0, ...(bend ? { bent: +bentBy.toFixed(2) } : {}) },
  };
}

const readableOf = (answers: Answer[]) => answers.filter(a => a.status !== 'unreadable').length / Math.max(1, answers.length);
/** How soft the picture is, in pixels: the corner marks are printed with sharp edges, so how far their edges spread
    in the photo is the blur of the lens, the focus and a hand that moved. Each side of each mark is crossed three times,
    from the black into the paper; where it rises from a tenth to nine tenths of the way is 2.56 sigma of a blur. */
function softness(g: Gray, marks: Found[]): number {
  const w: number[] = [];
  for (const m of marks) {
    const c = m.corners; const cx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, cy = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;
    for (let s = 0; s < 4; s++) {
      const a = c[s], b = c[(s + 1) % 4]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 16) continue;
      let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      if (((a[0] + b[0]) / 2 - cx) * nx + ((a[1] + b[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; } // outward
      const span = Math.max(5, len * 0.11), step = 0.5;
      for (const f of [0.3, 0.5, 0.7]) {
        const px = a[0] + (b[0] - a[0]) * f, py = a[1] + (b[1] - a[1]) * f; const v: number[] = [];
        for (let t = -span; t <= span; t += step) v.push(sample(g, px + nx * t, py + ny * t));
        if (v.some(Number.isNaN)) continue;
        const n = v.length, q = Math.max(2, Math.floor(n * 0.2));
        let lo = 0, hi = 0; for (let i = 0; i < q; i++) { lo += v[i]; hi += v[n - 1 - i]; } lo /= q; hi /= q;
        if (hi - lo < 25) continue;
        const cross = (frac: number, from: number) => { const y = lo + (hi - lo) * frac; for (let i = Math.max(1, from); i < n; i++) if (v[i] >= y && v[i - 1] < y) return i - 1 + (y - v[i - 1]) / (v[i] - v[i - 1]); return NaN; };
        const t10 = cross(0.1, 1), t90 = cross(0.9, Math.floor(t10));
        if (t90 > t10) w.push(((t90 - t10) * step) / 2.56);
      }
    }
  }
  return w.length >= 3 ? median(w) : NaN;
}
/** the name line cut out and straightened, at most 4 pixels per mm */
function stripOf(g: Gray, h: H, L: SheetLayout): Strip | undefined {
  const n = L.name; if (!n) return undefined;
  const s = Math.min(4, scaleAt(h, [n.x + n.w / 2, n.y + n.h / 2])); if (!(s > 1.5)) return undefined;
  const w = Math.round(n.w * s), hh = Math.round(n.h * s), d = new Uint8Array(w * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const p = apply(h, [n.x + (x + 0.5) / s, n.y + (y + 0.5) / s]); const v = sample(g, p[0], p[1]);
    d[y * w + x] = Number.isNaN(v) ? 255 : v;
  }
  return { w, h: hh, d, s };
}

/** What a sheet says about its own marks: how dark its empty circles are (lo) and its fills (hi), the line between them
    (T), how dark a typical answer is, and from how dark a circle has something in it (present). */
interface Sheet { T: number; lo: number; hi: number; typical: number; pale: boolean; present: number }
function twoMeans(all: number[]) {
  let lo = quantile(all, 0.2), hi = quantile(all, 0.98);
  for (let it = 0; it < 12; it++) {
    const t = (lo + hi) / 2;
    const a = all.filter(v => v < t), b = all.filter(v => v >= t);
    if (!a.length || !b.length) break;
    lo = a.reduce((s, v) => s + v, 0) / a.length;
    hi = b.reduce((s, v) => s + v, 0) / b.length;
  }
  // flat: the answers and the paper are not two clear groups (every answer is faint, or the picture is pale)
  const flat = hi - lo < 0.16;
  return { lo, hi, flat, T: flat ? 0.36 : Math.min(0.48, Math.max(lo + 0.16, lo + (hi - lo) * 0.36)) };
}
const limits = (T: number, lo: number, hi: number, typical: number, pale: boolean, present = PRESENT): Sheet => ({ T, lo, hi, typical, pale, present });
// An empty circle, its letter taken out, reads within a few hundredths of the paper (of 136,000 empty circles in the
// test photos, 999 in 1000 under 0.04). Anything from 0.05 up is something: a light answer the glare on the lead paled,
// what an eraser left, a smudge. A row whose darkest circle reaches it is never given as a plain blank. In a noisy
// picture the line moves up with the noise. On a flat sheet, where every answer is faint, the line comes down to just
// above the noise: there a faint answer reads only a few hundredths, and is flagged rather than given as a blank.
// (In 1,620 simulated photos, tests/bank.ts: on unseen papers 0.06 let 28 answers in 38,928 through as plain blanks;
// 0.05 with the flat-sheet line, 13, all but two of them marks under a fifth as dark as the printed ink.)
const PRESENT = 0.05, PRESENT_FLAT = 0.03;
function sheetOf(all: number[]): Sheet {
  const { lo, hi, T, flat } = twoMeans(all);
  const marked = all.filter(v => v >= T).sort((a, b) => a - b);
  // the noise is read off the light side: no mark makes a circle lighter than the paper, so how far the lightest
  // circles fall below it is the noise alone (empty circles scatter evenly either side)
  const noise = all.length >= 40 ? -quantile(all, 0.01) : 0;
  const present = flat ? Math.max(PRESENT_FLAT, noise * 1.8) : Math.max(PRESENT, noise * 2.5);
  // on a paper with next to no marks, "typical" is an ordinary pencil's
  return limits(T, lo, hi, marked.length >= 4 ? quantile(marked, 0.75) : Math.max(hi, 0.85), marked.length < 4, present);
}

// What each mark is, from how dark it is against the student's own answers (rel) and, while the circle is big enough
// in the photo to see it, its shape. Drawn from thousands of photographed marks (tests/bank.ts analyze) and the real
// photos in Sample/ (tests/samples.ts):
//   an answer shaded in is at least half as dark as the student's typical answer (99 in 100; a glare on the lead can
//   pale it to a third), covers the circle (cover 0.92 and up) and reaches its edge all round (one gap at most);
//   what an eraser leaves is about a third as dark; a cross, a slash, a line or a tick leaves light gaps round the edge
//   (2 to 4) however dark it is: a felt pen's cross can be three quarters as dark as its fills.
// Kinds: fill → an answer;  light → most likely an answer, counted and flagged (a pale or partly shaded circle, a
// circle traced round);  stray → flagged and never counted (a cross, a line, a dot, what an eraser left);  clean → empty.
const SHARP_R = 7.5;
type Kind = 'fill' | 'light' | 'stray' | 'clean';
type Feat = Pick<RowRaw, 'fills' | 'covers' | 'gaps' | 'rings' | 'rPx'>;
/** how dark a row's empty circles read: the lighter half of it (an ID row's printed digits are not taken out), but never
    more than a little over this sheet's empty circles. The lighter half is empty only while most of the row is: a question
    with three, four or five answers shaded would otherwise make its own fills the floor and read them as empty
    (tests/compare.ts pencil, a fifth of its questions with every circle shaded). */
const floorOf = (fills: number[], S: Sheet) => {
  const s = fills.filter(v => !Number.isNaN(v)).sort((a, b) => a - b); const h = s.slice(0, Math.ceil(s.length / 2));
  return h.length ? Math.max(0, Math.min(h.reduce((a, b) => a + b, 0) / h.length, Math.max(0.05, S.lo + 0.05))) : 0;
};
function kindOf(r: Feat, i: number, S: Sheet, floor = 0): Kind {
  const f = r.fills[i]; if (!(f - floor >= S.present)) return 'clean';
  const rel = f / S.typical, cover = r.covers[i], gaps = r.gaps[i];
  if (r.rPx >= SHARP_R) {
    // covered edge to edge: an answer from 0.6 of the typical darkness (what an eraser leaves, even smudged round, is
    // under half), lighter still it is looked at
    if (cover >= 0.75 && gaps <= 1) return rel >= 0.6 && f >= S.T ? 'fill' : rel >= 0.33 ? 'light' : 'stray';
    // gaps round the edge: a line, a cross, a tick, a dot, or a circle shaded in strokes with light between them, or
    // shaded but for a moon on one side. Only the last two are looked at as answers
    const moon = gaps <= 1 && cover >= 0.4 && (r.rings?.[i] ?? 0) >= 0.3 && rel >= 0.35;
    return moon || (rel >= 0.85 && cover >= 0.75) ? 'light' : 'stray';
  }
  // too small in the photo for its shape to count: darkness alone, with a wide band between that is looked at
  return rel >= 0.85 && f >= S.T ? 'fill' : rel >= 0.6 ? 'light' : 'stray';
}
function decide(r: Feat, labels: string[], S: Sheet): { marked: string[]; status: Status; conf: number } {
  const { fills } = r; const { T, lo } = S; const floor = floorOf(fills, S); const kind = fills.map((_, i) => kindOf(r, i, S, floor));
  const by = (k: Kind) => fills.map((_, i) => i).filter(i => kind[i] === k).sort((a, b) => fills[b] - fills[a]);
  const fill = by('fill'), light = by('light'), stray = by('stray');
  const rest = (i: number) => Math.max(0, ...fills.filter((_, j) => j !== i && kind[j] !== 'clean'), ...fills.filter((_, j) => j !== i && kind[j] === 'clean'));
  if (fill.length > 1) {
    const f1 = fills[fill[0]], f2 = fills[fill[1]];
    if (f1 - f2 >= 0.22 && f2 < Math.max(T + 0.05, f1 * 0.55)) return { marked: [labels[fill[0]]], status: 'erased', conf: Math.min(1, (f1 - f2) / 0.5) };
    // the lighter ones beside them belong to the answer too when they are in the same hand
    const also = light.filter(j => fills[j] >= Math.max(T, f1 * 0.55));
    return { marked: [...fill, ...also].sort((a, b) => a - b).map(i => labels[i]), status: 'multi', conf: also.length || light.length || stray.length ? 0.5 : 1 };
  }
  if (fill.length === 1) {
    const i = fill[0], conf = Math.min(1, (fills[i] - Math.max(T, rest(i))) / 0.3 + 0.3);
    const second = light.filter(j => fills[j] >= T);
    // two answers in one hand are about equally dark; a clearly lighter second mark is what is left of an erasure. A
    // student with a light pencil erases to more than half of what they shade, so half as dark is not enough
    const two = Math.max(T + 0.05, fills[i] * 0.68);
    if (second.length) return fills[second[0]] >= two
      ? { marked: [i, ...second.filter(j => fills[j] >= two)].sort((a, b) => a - b).map(j => labels[j]), status: 'multi', conf: 0.6 }
      : { marked: [labels[i]], status: 'erased', conf };
    if (stray.some(j => fills[j] >= T)) return { marked: [labels[i]], status: 'stray', conf };
    // another whole circle a third as dark: an erasure most likely, but a glare can pale the real answer to that, so look
    if (fills.some((v, j) => j !== i && v >= Math.max(0.1, lo + 0.08) && v >= fills[i] * 0.35 && r.covers[j] >= 0.75 && r.gaps[j] <= 1)) return { marked: [labels[i]], status: 'erased', conf };
    return { marked: [labels[i]], status: 'ok', conf };
  }
  // two pale circles about as dark as each other: two answers
  if (light.length > 1 && fills[light[1]] >= fills[light[0]] * 0.68) { const two = light.filter(j => fills[j] >= fills[light[0]] * 0.68); return { marked: two.sort((a, b) => a - b).map(j => labels[j]), status: 'multi', conf: 0.5 }; }
  // one pale circle standing clear of the rest of the row: the answer, looked at
  if (light.length && fills[light[0]] - rest(light[0]) >= Math.max(S.present, fills[light[0]] * 0.45)) return { marked: [labels[light[0]]], status: stray.length ? 'stray' : 'faint', conf: Math.min(0.5, (fills[light[0]] - rest(light[0])) / 0.4) };
  if (stray.length || light.length) return { marked: [], status: 'stray', conf: 0 };
  return { marked: [], status: 'blank', conf: Math.min(1, (T - Math.max(0, ...fills)) / 0.2) };
}

/** How far one look at a sheet can be from the next, for a bubble this dark: a little for any bubble (noise, focus,
    where the circle is found), more for a dark one (the phone's tone curve moves dark more than light). */
const wobble = (f: number) => 0.03 + 0.1 * Math.max(0, Math.min(1, f));
/** Would this row read the same from a slightly different picture of the sheet? Every way the next look could differ is
    tried: each bubble a little darker or lighter, the darkest ones traded against each other, the whole row lighter or
    darker, a mark's shape seen a little fuller or thinner, the sheet's own sense of a fill moved, and the bubbles a
    little bigger or smaller in the picture (on either side of where shape starts to count). An answer that any of them
    changes is not given without a look. Where several frames were read, a bubble they measured far apart moves as far. */
function steady(r: Feat, labels: string[], S: Sheet, want: string, spread?: number[]): boolean {
  const n = r.fills.length; if (!n || r.fills.some(Number.isNaN)) return true;
  const d = r.fills.map((f, i) => Math.max(wobble(f), spread ? spread[i] / 2 + 0.015 : 0));
  const same = (x: Feat, s = S) => decide(x, labels, s).marked.join() === want;
  const withFills = (f: number[]): Feat => ({ ...r, fills: f });
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) { const f = r.fills.slice(); f[i] += k * d[i]; if (!same(withFills(f))) return false; }
  const order = r.fills.map((_, i) => i).sort((a, b) => r.fills[b] - r.fills[a]);
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
    const i = order[a], j = order[b]; if (i === undefined || j === undefined) continue;
    for (const k of [-1, 1]) { const f = r.fills.slice(); f[i] += k * d[i]; f[j] -= k * d[j]; if (!same(withFills(f))) return false; }
  }
  for (const k of [-1, 1]) if (!same(withFills(r.fills.map((f, i) => f + k * d[i])))) return false;
  for (let i = 0; i < n; i++) {
    if (!(r.fills[i] + d[i] >= S.present)) continue; // a clean circle has no shape to doubt
    for (const k of [-1, 1]) {
      const c = r.covers.slice(); c[i] = Math.max(0, Math.min(1, c[i] + k * 0.12)); if (!same({ ...r, covers: c })) return false;
      const g = r.gaps.slice(); g[i] = Math.max(0, g[i] + k); if (!same({ ...r, gaps: g })) return false;
      if (r.rings) { const q = r.rings.slice(); q[i] = Math.max(0, Math.min(1, q[i] + k * 0.15)); if (!same({ ...r, rings: q })) return false; }
    }
  }
  for (const k of [0.85, 1.18]) if (!same({ ...r, rPx: r.rPx * k })) return false;
  const { T, lo, hi, typical, pale, present } = S;
  for (const s of [limits(T - 0.03, lo, hi, typical, pale, present), limits(T + 0.03, lo, hi, typical, pale, present), limits(T, lo, hi, typical * 0.88, pale, present), limits(T, lo, hi, typical * 1.12, pale, present)]) if (!same(r, s)) return false;
  return true;
}

/** From what was measured to answers: which rows can be trusted, how dark "filled" is on this sheet, and what each mark is. */
function judge(measured: RowRaw[], L: SheetLayout) {
  const raws = measured.map(r => ({ ...r }));
  // printed circles check (use question rows to establish sheet-wide printed circle contrast so unprinted ID rows don't skew medRow)
  const qOk = raws.filter(r => r.key.startsWith('q') && r.ok);
  const okPool = qOk.length >= 3 ? qOk : raws.filter(r => r.ok);
  const medRow = median(okPool.map(r => r.rowEdge));
  raws.forEach(r => { if (r.ok && !(r.rowEdge >= 0.28 * medRow)) r.ok = false; });
  const medB = median(raws.filter(r => r.ok).flatMap(r => r.edges));
  // one bubble completely missing its printed circle means part of the row is cut/clipped
  raws.forEach(r => {
    if (!r.ok) return;
    const badBubble = r.edges.some((e, i) => !(e >= (r.fills[i] >= 0.25 ? 0.10 : 0.16) * medB));
    if (badBubble) r.ok = false;
  });

  // Every empty circle has its letter printed in it, and some letters darken it more than others (a B more than a C).
  // How dark each letter leaves an empty circle is measured on this sheet, from its empty circles, and taken out: an
  // empty circle then reads as paper whatever its letter, and a light mark stands clear of it.
  const labels = new Map<string, string[]>([...L.rows.map(r => ['q' + r.q, r.bubbles.map(b => b.l)] as [string, string[]]), ...L.id.map(r => ['d' + r.digit, r.bubbles.map(b => b.l)] as [string, string[]])]);
  const T0 = twoMeans(raws.filter(r => r.ok).flatMap(r => r.fills)).T;
  const empty = new Map<string, number[]>();
  raws.forEach(r => { if (!r.ok) return; labels.get(r.key)?.forEach((l, i) => { const v = r.fills[i]; if (v < T0 * 0.8) { const k = r.key[0] + l; const a = empty.get(k); if (a) a.push(v); else empty.set(k, [v]); } }); });
  const print = new Map<string, number>(); empty.forEach((v, k) => { if (v.length >= 5) print.set(k, Math.max(0, Math.min(0.15, median(v)))); });
  raws.forEach(r => { const ls = labels.get(r.key); if (!ls) return; r.fills = r.fills.map((f, i) => { const b = print.get(r.key[0] + ls[i]) || 0; return (f - b) / (1 - b); }); });

  const S = sheetOf(raws.filter(r => r.ok).flatMap(r => r.fills));
  const read = (r: RowRaw, ls: string[]) => {
    const d = decide(r, ls, S);
    // a plain answer (or a plain blank) that a slightly different picture would read otherwise is flagged instead
    if ((d.status === 'ok' || d.status === 'blank') && !steady(r, ls, S, d.marked.join(), r.spread)) return { ...d, status: 'unsure' as Status, conf: Math.min(d.conf, 0.4) };
    return d;
  };

  const raw = new Map(raws.map(r => [r.key, r]));
  const answers: Answer[] = L.rows.map(row => {
    const r = raw.get('q' + row.q)!;
    if (!r.ok) return { q: row.q, marked: [], status: 'unreadable', fills: r.fills, conf: 0 };
    return { q: row.q, fills: r.fills.map(v => +v.toFixed(3)), ...read(r, row.bubbles.map(b => b.l)) };
  });

  let id: ScanResult['id'] = null;
  if (L.id.length) {
    // Trim trailing unprinted ID rows (bright paper with no printed circles — happens when sheet was printed with fewer ID digits)
    let idLen = L.id.length;
    while (idLen > 0) {
      const r = raw.get('d' + L.id[idLen - 1].digit)!;
      if (!r.ok && !r.offPaper && r.rowEdge < 0.25 * medRow) idLen--;
      else break;
    }
    if (idLen > 0) {
      const st: Status[] = []; let value = '';
      L.id.slice(0, idLen).forEach(row => {
        const r = raw.get('d' + row.digit)!;
        if (!r.ok) { st.push('unreadable'); value += '?'; return; }
        const d = read(r, row.bubbles.map(b => b.l)); st.push(d.status);
        value += d.marked.length === 1 ? d.marked[0] : d.status === 'blank' ? ' ' : '?';
      });
      value = value.replace(/\s+$/, '');
      id = { value, status: st, complete: !!value && !/[?\s]/.test(value) && !st.includes('unsure') };
    }
  }

  return { answers, id, T: S.T, typical: S.typical, okRows: new Set(raws.filter(r => r.ok).map(r => r.key)) };
}

/* ---------- several frames of one sheet ---------- */
const middle = (v: number[]) => { const s = v.filter(x => !Number.isNaN(x)).sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
/** Several frames of the same sheet, judged as one: every bubble takes the middle of what the frames measured, so a
    glint, a blur or a shadow in one of them cannot change an answer, and a bubble the frames measured far apart is
    doubted as far. A row one frame could not read is taken from the frames that could. A row the frames read
    differently is given without a look only when most of them agree with the reading. */
export function mergeReads(reads: ScanResult[], layout: SheetLayout): ScanResult {
  const rs = reads.filter(r => r.ok && r.raws?.length);
  if (rs.length < 2) return rs[0] || reads[0];
  const best = rs.reduce((a, b) => (b.quality.readable * 100 + b.quality.pxPerMm > a.quality.readable * 100 + a.quality.pxPerMm ? b : a));
  const by = rs.map(r => new Map(r.raws!.map(x => [x.key, x])));
  const raws = best.raws!.map((r): RowRaw => {
    const all = by.map(m => m.get(r.key)).filter((x): x is RowRaw => !!x && x.fills.length === r.fills.length); const ok = all.filter(x => x.ok); const use = ok.length ? ok : all;
    if (use.length < 2) return use[0] || r;
    const each = (f: (x: RowRaw) => number[] | undefined) => r.fills.map((_, i) => middle(use.map(x => f(x)?.[i] ?? NaN)));
    const spread = r.fills.map((_, i) => { const v = use.map(x => x.fills[i]).filter(x => !Number.isNaN(x)); return v.length > 1 ? Math.max(...v) - Math.min(...v) : 0; });
    return { key: r.key, fills: each(x => x.fills), covers: each(x => x.covers), gaps: each(x => x.gaps).map(Math.floor), rings: each(x => x.rings), edges: each(x => x.edges),
      rPx: middle(use.map(x => x.rPx)), rowEdge: middle(use.map(x => x.rowEdge)), ok: ok.length > 0, offPaper: !ok.length, spread };
  });
  const { answers, id, T, typical } = judge(raws, layout);
  const each = rs.map(r => new Map(r.answers.map(a => [a.q, a])));
  for (const a of answers) {
    if (a.status !== 'ok' && a.status !== 'blank') continue;
    const votes = each.map(m => m.get(a.q)).filter((x): x is Answer => !!x && x.status !== 'unreadable');
    const agree = votes.filter(x => x.marked.join() === a.marked.join()).length;
    if (votes.length && agree * 2 <= votes.length) { a.status = 'unsure'; a.conf = Math.min(a.conf, 0.4); }
  }
  const readable = readableOf(answers);
  return { ...best, ok: readable > 0, answers, id, raws, quality: { ...best.quality, readable, threshold: +T.toFixed(3), typical: +typical.toFixed(3) } };
}
/** One frame judged again from what it measured (the tests judge saved frames with the reader as it is now). */
export function rejudge(r: ScanResult, layout: SheetLayout): ScanResult {
  if (!r.raws?.length) return r;
  const { answers, id, T, typical } = judge(r.raws, layout);
  const readable = readableOf(answers), missed = readable < 0.5 && !answers.some(a => a.marked.length);
  return { ...r, ok: readable > 0 && !missed, answers, id, quality: { ...r.quality, readable, threshold: +T.toFixed(3), typical: +typical.toFixed(3) } };
}
/** the answers a frame leaves in doubt: a mark that is not plainly a fill, or a row that could not be read */
export const doubts = (r: ScanResult) => r.answers.filter(a => (a.status !== 'ok' && a.status !== 'blank') || a.conf < 0.6).length;
/** at most this many frames of one sheet */
export const MAX_FRAMES = 4;
/** The camera's rule for one sheet (the app and the tests use it alike). Two frames are always read and judged together,
    so one blurred or glinting frame cannot give an answer alone; while an answer is still in doubt (the frames disagree
    on it, or a slightly different picture would read it otherwise) another frame is read, up to MAX_FRAMES. What is
    still in doubt then is flagged for the teacher. */
export function settle(reads: ScanResult[], layout: SheetLayout): { done: boolean; result: ScanResult } {
  const ok = reads.filter(r => r.ok); const last = reads[reads.length - 1];
  if (!ok.length) return { done: reads.length >= MAX_FRAMES, result: last };
  const m = mergeReads(ok, layout);
  if (ok.length < 2) return { done: reads.length >= MAX_FRAMES, result: m };
  return { done: !m.answers.some(a => a.status === 'unsure') || reads.length >= MAX_FRAMES, result: m };
}

const sure = (a: Answer) => (a.status === 'ok' || a.status === 'blank') && a.conf >= 0.6;
/** Is this the paper just saved, or the next one? Answers alone cannot tell two perfect papers apart, so the name line
    is compared too. 'other': an answer both reads are sure of differs, or the names do. 'same': the answers agree and so
    does the handwriting. 'maybe': the answers agree and there is no name to go by. */
export function comparePapers(a: Pick<ScanResult, 'answers' | 'strip'>, b: Pick<ScanResult, 'answers' | 'strip'>): 'other' | 'same' | 'maybe' {
  const of = new Map(a.answers.map(x => [x.q, x]));
  if (b.answers.some(y => { const x = of.get(y.q); return x && sure(x) && sure(y) && x.marked.join() !== y.marked.join(); })) return 'other';
  const n = nameMatch(a.strip, b.strip); if (n === null) return 'maybe';
  return n >= 0.86 ? 'same' : n <= 0.72 ? 'other' : 'maybe';
}
/** How alike two name lines are, from about 0.4 (other handwriting) to 1; null when neither has writing on it, 0 when
    only one has. Both become a map of ink in cells of 0.7 mm, the printed line left out, and are compared at the best of
    a few small shifts. */
export function nameMatch(a?: Strip, b?: Strip): number | null {
  if (!a || !b) return null;
  const C = 0.7, W = Math.round(Math.min(a.w / a.s, b.w / b.s) / C), Hh = Math.round(Math.min(a.h / a.s, b.h / b.s) / C); if (W < 10 || Hh < 4) return null;
  const ink = (g: Strip) => {
    const m = new Float64Array(W * Hh), n = new Float64Array(W * Hh); const c = C * g.s;
    const paper = quantile([...g.d].filter((_, i) => i % 7 === 0), 0.8);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const i = Math.min(Hh - 1, Math.floor(y / c)) * W + Math.min(W - 1, Math.floor(x / c));
      m[i] += Math.max(0, paper - g.d[y * g.w + x]) / Math.max(40, paper); n[i]++;
    }
    for (let i = 0; i < m.length; i++) m[i] /= Math.max(1, n[i]);
    // the printed line, and any shade along a row: each row keeps only what stands out from its own middle
    for (let y = 0; y < Hh; y++) { const row = m.subarray(y * W, y * W + W); const q = median([...row]); for (let x = 0; x < W; x++) row[x] = Math.max(0, row[x] - q - 0.03); }
    return m;
  };
  const A = ink(a), B = ink(b); const amount = (m: Float64Array) => { let s = 0; for (const v of m) if (v > 0.08) s++; return s * C * C; }; // mm² of ink
  const ia = amount(A), ib = amount(B), wrote = 14;
  if (ia < wrote && ib < wrote) return null;
  if (Math.min(ia, ib) < wrote * 0.5 && Math.max(ia, ib) > wrote * 1.6) return 0;
  let best = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) {
    let ab = 0, aa = 0, bb = 0;
    for (let y = Math.max(0, dy); y < Math.min(Hh, Hh + dy); y++) for (let x = Math.max(0, dx); x < Math.min(W, W + dx); x++) { const p = A[y * W + x], q = B[(y - dy) * W + x - dx]; ab += p * q; aa += p * p; bb += q * q; }
    if (aa && bb) best = Math.max(best, ab / Math.sqrt(aa * bb));
  }
  return best;
}

/* ---------- scoring ---------- */
export interface Graded { score: number; total: number; items: { q: number; got: string[]; key: string[]; right: boolean; status: Status }[] }
export function gradeAnswers(answers: Answer[], key: Record<number, string[]>, overrides: Record<number, string[]> = {}): Graded {
  let score = 0, total = 0;
  const items = answers.map(a => {
    const k = key[a.q] || []; const got = overrides[a.q] ?? a.marked; const counted = k.length > 0;
    const right = counted && got.length === 1 && k.includes(got[0]);
    if (counted) { total++; if (right) score++; }
    return { q: a.q, got, key: k, right, status: overrides[a.q] ? 'ok' as Status : a.status };
  });
  return { score, total, items };
}
