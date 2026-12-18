/* Optical mark reading for Easecan answer sheets. Pure TypeScript, no OpenCV: runs in the browser (main thread or a
   worker) and in Node for the accuracy tests.

   1. Multi-pass marker detection (adaptive threshold + connected components + low-contrast/shadow recovery) finds
      square fiducial markers and refines their four edges to sub-pixel lines, decoding the 3×3 rotation-aware code.
   2. Auto-layout resolution matches the detected markers against the exam's layout and, if paper size / ID-band
      geometry disagrees with the printed sheet, automatically locks onto the exact printed paper layout.
   3. Fit a global homography sheet(mm) → image, lock onto the printed bubble rows over two passes with outlier
      pruning, then build a smooth local displacement field so curved, bowed, or folded sheets track row by row.
   4. Measure each bubble's fill against its OWN local diagonal paper background (cancelling out shadows and pen
      overfill) and the ink black of the markers. Rows off the paper or missing printed circles are reported as
      unreadable, never guessed as blank. */
import { apply, Gray, H, homography, median, Pt, quantile, sample, scaleAt } from './geom';
import { MARKER_CODES, PaperId, PAPERS, sheetLayout, SheetLayout } from './sheet';

export type { Gray } from './geom';
export type Status = 'ok' | 'blank' | 'multi' | 'faint' | 'erased' | 'stray' | 'unreadable';
export interface Found { id: number; corners: Pt[]; size: number; dist: number; dark: number; light: number }
export interface Answer { q: number; marked: string[]; status: Status; fills: number[]; conf: number }
export interface ScanResult {
  ok: boolean; reason?: string;
  markers: Found[]; missing: number[]; h?: H;
  detectedPaper?: PaperId;
  answers: Answer[]; id: { value: string; status: Status[]; complete: boolean } | null;
  quality: { pxPerMm: number; readable: number; threshold: number; rowsLocked: number; ms: number };
  dots: { x: number; y: number; r: number; on: boolean; bad?: boolean }[];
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
  if (new Set(cand.map(m => m.id)).size < 2) return null;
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
  let best: { h: H; set: { m: Found; e: number }[] } | null = null;
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
    if (cand[i].id === cand[j].id) continue;
    const h = fit([cand[i], cand[j]]); if (!h) continue;
    const set = agree(h);
    if (!best || scoreOf(set) > scoreOf(best.set)) best = { h, set };
  }
  if (!best || best.set.length < 2) return null;
  for (let it = 0; it < 2; it++) { const h = fit(best.set.map(x => x.m)); if (!h) break; const set = agree(h); if (set.length < best.set.length) break; best = { h, set }; }
  const meanErr = best.set.reduce((s, x) => s + x.e / Math.max(1, x.m.size), 0) / best.set.length;
  return { h: best.h, used: best.set.map(x => x.m), meanErr, score: best.set.length - meanErr * 3.5 };
}

/** If the printed sheet's marker geometry disagrees with the exam's configured paper size / ID band,
    automatically identify the exact printed layout from the 8 markers (< 2 ms). */
function resolveLayout(L: SheetLayout, found: Found[]): { layout: SheetLayout; fm: FitResult; switched: boolean } | null {
  const fm0 = fitMarkers(L, found);
  const cand = filterMarkerCandidates(found);
  const strongIds = new Set(cand.filter(m => m.dist === 0).map(m => m.id)).size;
  if (fm0 && fm0.used.length >= Math.min(8, strongIds) && fm0.meanErr <= 0.05) {
    return { layout: L, fm: fm0, switched: false };
  }
  if (!L.spec) return fm0 ? { layout: L, fm: fm0, switched: false } : null;

  let best: { layout: SheetLayout; fm: FitResult; rank: number; switched: boolean } | null = fm0
    ? { layout: L, fm: fm0, rank: fm0.score + 0.03, switched: false }
    : null;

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
      const rank = fm.score + (idDigits === L.spec.idDigits ? 0.01 : 0);
      if (!best || rank > best.rank) {
        best = { layout: candL, fm, rank, switched: paper !== L.spec.paper || idDigits !== L.spec.idDigits };
      }
    }
  }
  return best ? { layout: best.layout, fm: best.fm, switched: best.switched } : null;
}

/* ---------- live tracking: the camera's guides, ten times a second ---------- */
export interface Track {
  /** a whole sheet is in view: four or more markers that agree, from the bottom band and from above it, and its outline
      inside the frame (a sheet running off the edge is framed but not read) */
  ok: boolean;
  /** the outline through the four corner markers' outer corners, in frame pixels, even where some are out of view */
  quad: Pt[] | null;
  /** the paper's own corners (the edges it was cut along), from the same fit: what the scanner outlines */
  edge: Pt[] | null;
  ids: number[]; seen: number; pxPerMm: number; paper: PaperId | null; ms: number;
}
let tracked: { key: string; L: SheetLayout } | null = null;
const keyOf = (L: SheetLayout) => L.spec ? `${L.spec.paper}|${L.spec.idDigits}|${L.spec.questions.length}|${L.spec.title}` : `${L.w}x${L.h}`;
const convex = (q: Pt[]) => { const s = q.map((p, i) => cross(p, q[(i + 1) % 4], q[(i + 2) % 4])); return s.every(v => v > 0) || s.every(v => v < 0); };
/** One look at a small camera frame. One quick pass for markers (the next frame tries the low-contrast pass when this
    one finds no sheet), then only the markers that sit where one sheet's markers sit: a homography fitted to pairs of
    them has to agree with every marker it keeps, so a filled bubble that happens to decode as a marker, or the next
    sheet on an uncut page, never moves the guides. The paper the sheet was printed on is remembered between frames. */
export function trackSheet(g: Gray, L: SheetLayout, pass = 0): Track {
  const t0 = Date.now(); const side = Math.max(g.w, g.h);
  const found = pass % 2 === 0
    ? findOnGray(g, g, 1, Math.max(25, Math.round(side / 9)) | 1, 0.16, 10)
    : findOnGray(g, g, 1, Math.max(17, Math.round(side / 18)) | 1, 0.09, 6);
  const none = (): Track => ({ ok: false, quad: null, edge: null, ids: [], seen: found.length, pxPerMm: 0, paper: null, ms: Date.now() - t0 });
  if (found.length < 2) return none();
  const key = keyOf(L); const centre: Pt = [g.w / 2, g.h / 2];
  let use = tracked && tracked.key === key ? tracked.L : L;
  let fm = fitMarkers(use, found, centre);
  if (!fm || fm.used.length < 4) {
    const r = resolveLayout(L, found);
    if (r && (!fm || r.fm.used.length > fm.used.length)) { use = r.layout; fm = r.fm; }
  }
  if (!fm) return none();
  if (fm.used.length >= 5) tracked = { key, L: use };
  const M = use.markers, tl = M[0], tr = M[2], br = M[7], bl = M[5];
  const quad = ([[tl.x, tl.y], [tr.x + tr.s, tr.y], [br.x + br.s, br.y + br.s], [bl.x, bl.y + bl.s]] as Pt[]).map(p => apply(fm!.h, p));
  const ids = fm.used.map(m => m.id).sort((a, b) => a - b);
  const sane = convex(quad) && Math.abs(area(quad)) > side * side * 0.02 && fm.meanErr < 0.15;
  const m = side * 0.015, inside = quad.every(p => p[0] > -m && p[1] > -m && p[0] < g.w + m && p[1] < g.h + m);
  return {
    ok: sane && inside && ids.length >= 4 && ids.some(i => i >= 5) && ids.some(i => i <= 4), quad: sane ? quad : null,
    edge: sane ? ([[0, 0], [use.w, 0], [use.w, use.h], [0, use.h]] as Pt[]).map(p => apply(fm!.h, p)) : null, ids, seen: found.length,
    pxPerMm: scaleAt(fm.h, [use.w / 2, use.h / 2]), paper: use.spec?.paper ?? null, ms: Date.now() - t0,
  };
}

/* ---------- 4–5. row locking, curved-paper tracking & bubble reading ---------- */
interface RowGeo { pts: Pt[]; rPx: number; pitchPx: number }
// unit circles, computed once: the reader samples rings millions of times per frame
const circle = (n: number, phase = 0) => Array.from({ length: n }, (_, i) => { const a = ((i + phase) / n) * Math.PI * 2; return [Math.cos(a), Math.sin(a)] as Pt; });
const RINGS: Record<number, Pt[]> = { 10: circle(10), 12: circle(12) };
function ringMean(g: Gray, c: Pt, r: number, n = 12) {
  const u = RINGS[n] || (RINGS[n] = circle(n)); let s = 0, k = 0;
  for (let i = 0; i < u.length; i++) {
    const v = sample(g, c[0] + u[i][0] * r, c[1] + u[i][1] * r);
    if (!Number.isNaN(v)) { s += v; k++; }
  }
  return k ? s / k : NaN;
}
const DIAG4 = [45, 135, 225, 315].map(a => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)] as Pt);
function diagOuter(g: Gray, c: Pt, r: number) {
  const q: number[] = [];
  for (let i = 0; i < 4; i++) {
    const v = sample(g, c[0] + DIAG4[i][0] * r, c[1] + DIAG4[i][1] * r);
    if (!Number.isNaN(v)) q.push(v);
  }
  if (q.length < 3) return ringMean(g, c, r, 12);
  q.sort((a, b) => a - b);
  // top-3 mean: ignores 1 quadrant if an adjacent filled bubble or X-mark leg intrudes
  return q.length === 4 ? (q[1] + q[2] + q[3]) / 3 : (q[0] + q[1] + q[2]) / 3;
}
function edgeScore(g: Gray, pts: Pt[], r: number, dx: number, dy: number) {
  let s = 0;
  for (const p of pts) {
    const c: Pt = [p[0] + dx, p[1] + dy];
    const inner = Math.min(ringMean(g, c, r * 0.86, 10), ringMean(g, c, r, 12), ringMean(g, c, r * 1.12, 12));
    const outer = diagOuter(g, c, r * 1.5);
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
    or slash, 4 for a cross). */
function markOf(raw: number[], paper: number, den: number) {
  const vals = raw.filter(v => !Number.isNaN(v));
  if (!vals.length) return { fill: NaN, cover: 0, gaps: 0 };
  const f = vals.map(v => (paper - v) / den);
  const fill = Math.max(0, Math.min(1.2, f.reduce((a, b) => a + b, 0) / f.length));
  const top = quantile(f, 0.9); if (!(top > 0.12)) return { fill, cover: 0, gaps: 0 };
  const cover = f.filter(v => v >= top * 0.5).length / f.length;
  const ring = raw.slice(13).map(v => Number.isNaN(v) ? NaN : (paper - v) / den);
  const light = ring.map(v => !(v >= top * 0.5));
  let gaps = 0; for (let i = 0; i < light.length; i++) if (light[i] && !light[(i + light.length - 1) % light.length]) gaps++;
  if (gaps === 0 && light.every(Boolean)) gaps = 1;
  return { fill, cover, gaps };
}

export function scanSheet(input: Gray, inputLayout: SheetLayout, opt: { found?: Found[]; debug?: Record<string, unknown>[] } = {}): ScanResult {
  const t0 = Date.now();
  const empty = (reason: string, markers: Found[] = []): ScanResult => ({
    ok: false, reason, markers,
    missing: inputLayout.markers.map(m => m.id).filter(id => !markers.some(f => f.id === id)),
    answers: [], id: null, quality: { pxPerMm: 0, readable: 0, threshold: 0, rowsLocked: 0, ms: Date.now() - t0 }, dots: [],
  });
  const found = opt.found || findMarkers(input);
  if (found.length < 2) return empty(found.length ? 'Only one corner mark is visible. Fit more of the sheet in the photo.' : 'No answer sheet found. Fill the frame with the sheet and keep it flat.', found);
  const resolved = resolveLayout(inputLayout, found);
  if (!resolved) return empty('The marks do not line up. Hold the camera straight over one sheet.', found);
  const L = resolved.layout;
  const fm = resolved.fm;

  // work at about 9 px per mm: enough for 3 mm bubbles, and fast on 12 MP photos
  const pxmm0 = median(fm.used.map(m => m.size / L.markers[m.id].s));
  const k = Math.max(1, Math.floor(pxmm0 / 9)); const g = shrink(input, k);
  const toG = (h: H): H => { const s = 1 / k, o = -(k - 1) / (2 * k); return [h[0] * s + h[6] * o, h[1] * s + h[7] * o, h[2] * s + h[8] * o, h[3] * s + h[6] * o, h[4] * s + h[7] * o, h[5] * s + h[8] * o, h[6], h[7], h[8]].map((v, _, a) => v / a[8]); };
  let h = toG(fm.h);
  const mSrc: Pt[] = [], mDst: Pt[] = [];
  fm.used.forEach(m => markerPts(L.markers[m.id]).forEach((p, i) => { mSrc.push(p); mDst.push([(m.corners[i][0] - (k - 1) / 2) / k, (m.corners[i][1] - (k - 1) / 2) / k]); }));

  const allRows = [
    ...L.rows.map(r => ({ key: 'q' + r.q, col: r.col, bubbles: r.bubbles, pitch: L.pitch })),
    ...L.id.map(r => ({ key: 'd' + r.digit, col: -1, bubbles: r.bubbles, pitch: L.idPitch })),
  ];
  const locked = new Map<string, { imgMid: Pt; s: number; cx: number; cy: number; col: number }>();
  const geoOf = (hh: H, row: typeof allRows[number]): RowGeo | null => {
    const pts = row.bubbles.map(b => apply(hh, [b.x, b.y])); const sc = scaleAt(hh, [row.bubbles[0].x, row.bubbles[0].y]);
    const rPx = row.bubbles[0].r * sc; const m = rPx * 1.65 + 2;
    if (pts.some(p => p[0] < m || p[1] < m || p[0] > g.w - 1 - m || p[1] > g.h - 1 - m)) return null;
    return { pts, rPx, pitchPx: row.pitch * sc };
  };

  // Pass 0 & Pass 1: global homography refinement using locked bubble rows
  for (let pass = 0; pass < 2; pass++) {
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
      h = h2;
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

  // marker ink and paper levels give the scale for "how filled" (allow up to 0.75 for low-contrast / dim photos)
  const kInk = Math.min(0.75, Math.max(0.04, median(fm.used.map(m => m.dark / Math.max(1, m.light)))));
  const mLight = fm.used.map(m => ({ x: L.markers[m.id].x + L.markers[m.id].s / 2, y: L.markers[m.id].y + L.markers[m.id].s / 2, v: m.light }));
  const paperAt = (x: number, y: number) => { let s = 0, w = 0; mLight.forEach(m => { const d2 = (m.x - x) ** 2 + (m.y - y) ** 2 + 25; s += m.v / d2; w += 1 / d2; }); return s / w; };
  const DIAG = [45, 135, 225, 315].flatMap(a => [a - 10, a, a + 10]).map(a => a * Math.PI / 180);

  type Raw = { key: string; fills: number[]; covers: number[]; gaps: number[]; pts: Pt[]; rPx: number; ok: boolean; offPaper: boolean; edges: number[]; rowEdge: number };
  const raws: Raw[] = allRows.map(row => {
    const geo = geoOf(h, row); if (!geo) return { key: row.key, fills: [], covers: [], gaps: [], pts: [], rPx: 0, ok: false, offPaper: true, edges: [], rowEdge: 0 };
    const tr = rowLock.get(row.key) || { dx: 0, dy: 0, s: 0 };
    const off = alongRow(g, geo.pts.map((p): Pt => [p[0] + tr.dx, p[1] + tr.dy]), geo.rPx).map((o): Pt => [o[0] + tr.dx, o[1] + tr.dy]);
    const pts = geo.pts.map((p, i): Pt => [p[0] + off[i][0], p[1] + off[i][1]]);
    // per-bubble diagonal paper sampling (sheet diagonals so rotated photos align properly)
    const diag = row.bubbles.map((b, bi) => [0, 1, 2, 3].map(qIdx => {
      let s = 0, n = 0;
      for (let j = 0; j < 3; j++) {
        const a = DIAG[qIdx * 3 + j];
        const q = apply(h, [b.x + Math.cos(a) * b.r * 1.62, b.y + Math.sin(a) * b.r * 1.62]);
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
    const fills = marks.map(m => m.fill), covers = marks.map(m => m.cover), gaps = marks.map(m => m.gaps);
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
    return { key: row.key, fills, covers, gaps, pts, rPx: geo.rPx, ok: !offPaper, offPaper, edges, rowEdge };
  });

  // printed circles check (use question rows to establish sheet-wide printed circle contrast so unprinted ID rows don't skew medRow)
  const qOk = raws.filter(r => r.key.startsWith('q') && r.ok);
  const okPool = qOk.length >= 3 ? qOk : raws.filter(r => r.ok);
  const medRow = median(okPool.map(r => r.rowEdge));
  raws.forEach(r => { if (r.ok && !(r.rowEdge >= 0.28 * medRow)) r.ok = false; });
  const medB = median(raws.filter(r => r.ok).flatMap(r => r.edges));

  // two-means sheet-wide threshold between empty and filled bubbles
  const all = raws.filter(r => r.ok).flatMap(r => r.fills);
  let lo = quantile(all, 0.2), hi = quantile(all, 0.98);
  for (let it = 0; it < 12; it++) {
    const t = (lo + hi) / 2;
    const a = all.filter(v => v < t), b = all.filter(v => v >= t);
    if (!a.length || !b.length) break;
    lo = a.reduce((s, v) => s + v, 0) / a.length;
    hi = b.reduce((s, v) => s + v, 0) / b.length;
  }
  const T = hi - lo < 0.16 ? 0.36 : Math.min(0.48, Math.max(lo + 0.16, lo + (hi - lo) * 0.36));

  // one bubble completely missing its printed circle means part of the row is cut/clipped
  raws.forEach(r => {
    if (!r.ok) return;
    const badBubble = r.edges.some((e, i) => !(e >= (r.fills[i] >= 0.25 ? 0.10 : 0.16) * medB));
    if (badBubble) r.ok = false;
  });

  // What each mark is. A real fill covers the circle and is about as dark as the sheet's other fills. A line, cross,
  // slash or dot covers a strip of it (its shape shows it while the bubble is big enough in the photo) and is about half
  // as dark (which survives blur and distance, because blur spreads ink without removing it). Kinds:
  //   fill  → an answer;  light → probably an answer but flagged (a light or partly filled circle, or a mark too small to
  //   judge by shape);  stray → flagged and never counted as an answer;  clean → nothing there.
  const FULL_COVER = 0.66, SHARP_R = 7.5;
  const marked = all.filter(v => v >= T).sort((a, b) => a - b);
  const typical = marked.length >= 4 ? quantile(marked, 0.75) : Math.max(hi, 0.85);
  const faintAt = Math.max(0.20, lo + 0.11);
  type Kind = 'fill' | 'light' | 'stray' | 'clean';
  const kindOf = (r: Pick<Raw, 'fills' | 'covers' | 'gaps' | 'rPx'>, i: number): Kind => {
    const f = r.fills[i]; if (!(f >= faintAt)) return 'clean';
    const rel = f / typical;
    // shape is only trusted while the bubble is big enough in the photo; darkness counts at every size, since a blurred
    // cross can look round but stays lighter than a fill
    if (r.rPx >= SHARP_R && !(r.covers[i] >= FULL_COVER && r.gaps[i] <= 1)) return rel >= 0.85 && r.covers[i] >= 0.75 ? 'light' : 'stray';
    // a whole, even circle of ink, seen sharp: a student with a lighter pencil than the darkest on the sheet. A cross or a
    // line never covers the circle without gaps, so it is still an answer at 70% of the typical darkness
    if (r.rPx >= SHARP_R && r.covers[i] >= 0.9 && r.gaps[i] === 0 && f >= T + 0.1 && rel >= 0.7) return 'fill';
    return f >= T && rel >= 0.85 ? 'fill' : rel >= 0.6 ? 'light' : 'stray';
  };
  const decide = (r: Pick<Raw, 'fills' | 'covers' | 'gaps' | 'rPx'>, labels: string[]): { marked: string[]; status: Status; conf: number } => {
    const { fills } = r; const kind = fills.map((_, i) => kindOf(r, i));
    const by = (k: Kind) => fills.map((_, i) => i).filter(i => kind[i] === k).sort((a, b) => fills[b] - fills[a]);
    const fill = by('fill'), light = by('light'), stray = by('stray');
    const rest = (i: number) => Math.max(0, ...fills.filter((_, j) => j !== i && kind[j] !== 'clean'), ...fills.filter((_, j) => j !== i && kind[j] === 'clean'));
    if (fill.length > 1) {
      const f1 = fills[fill[0]], f2 = fills[fill[1]];
      if (f1 - f2 >= 0.22 && f2 < Math.max(T + 0.05, f1 * 0.55)) return { marked: [labels[fill[0]]], status: 'erased', conf: Math.min(1, (f1 - f2) / 0.5) };
      return { marked: fill.slice().sort((a, b) => a - b).map(i => labels[i]), status: 'multi', conf: 1 };
    }
    if (fill.length === 1) {
      const i = fill[0], conf = Math.min(1, (fills[i] - Math.max(T, rest(i))) / 0.3 + 0.3);
      const second = light.filter(j => fills[j] >= T);
      // a second mark at least about half as dark is a second answer; a much lighter one is what is left of an erasure
      if (second.length) return fills[second[0]] >= Math.max(T + 0.05, fills[i] * 0.55)
        ? { marked: [i, ...second.filter(j => fills[j] >= Math.max(T + 0.05, fills[i] * 0.55))].sort((a, b) => a - b).map(j => labels[j]), status: 'multi', conf: 0.6 }
        : { marked: [labels[i]], status: 'erased', conf };
      if (stray.some(j => fills[j] >= T)) return { marked: [labels[i]], status: 'stray', conf };
      return { marked: [labels[i]], status: 'ok', conf };
    }
    if (light.length > 1 && fills[light[1]] >= T && fills[light[0]] - fills[light[1]] < 0.22) return { marked: light.filter(j => fills[j] >= T).sort((a, b) => a - b).map(j => labels[j]), status: 'multi', conf: 0.5 };
    if (light.length && fills[light[0]] - rest(light[0]) >= 0.13) return { marked: [labels[light[0]]], status: stray.length ? 'stray' : 'faint', conf: (fills[light[0]] - rest(light[0])) / 0.4 };
    if (stray.length || light.length) return { marked: [], status: 'stray', conf: 0 };
    return { marked: [], status: 'blank', conf: Math.min(1, (T - Math.max(0, ...fills)) / 0.2) };
  };

  const dots: ScanResult['dots'] = [];
  const raw = new Map(raws.map(r => [r.key, r]));
  const toImg = (p: Pt): Pt => [p[0] * k + (k - 1) / 2, p[1] * k + (k - 1) / 2];
  const answers: Answer[] = L.rows.map(row => {
    const r = raw.get('q' + row.q)!; const labels = row.bubbles.map(b => b.l);
    if (!r.ok) {
      r.pts.forEach(p => { const q = toImg(p); dots.push({ x: q[0], y: q[1], r: r.rPx * k, on: false, bad: true }); });
      return { q: row.q, marked: [], status: 'unreadable', fills: r.fills, conf: 0 };
    }
    const d = decide(r, labels);
    r.pts.forEach((p, i) => { const q = toImg(p); dots.push({ x: q[0], y: q[1], r: r.rPx * k, on: d.marked.includes(labels[i]) }); });
    return { q: row.q, fills: r.fills.map(v => +v.toFixed(3)), ...d };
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
        const d = decide(r, row.bubbles.map(b => b.l)); st.push(d.status);
        value += d.marked.length === 1 ? d.marked[0] : d.status === 'blank' ? ' ' : '?';
        r.pts.forEach((p, i) => { const q = toImg(p); dots.push({ x: q[0], y: q[1], r: r.rPx * k, on: d.marked.includes(row.bubbles[i].l) }); });
      });
      value = value.replace(/\s+$/, '');
      id = { value, status: st, complete: !!value && !/[?\s]/.test(value) };
    }
  }

  const readable = answers.filter(a => a.status !== 'unreadable').length / Math.max(1, answers.length);
  return {
    ok: readable > 0, reason: readable ? undefined : 'The answer area is not in the photo.',
    markers: fm.used,
    missing: L.markers.map(m => m.id).filter(i => !fm.used.some(f => f.id === i)),
    h: fm.h,
    detectedPaper: resolved.switched ? L.spec.paper : undefined,
    answers, id, dots,
    quality: { pxPerMm: pxmm0, readable, threshold: +T.toFixed(3), rowsLocked: locked.size, ms: Date.now() - t0 },
  };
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
