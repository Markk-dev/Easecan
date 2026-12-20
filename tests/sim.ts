/* A phone camera for the repeat tests (repeat.ts). The sheet is the real printed one: sheetSvg drawn at 12 pixels per
   mm, with its fonts, its letters inside the circles and its line widths. A student's marks go on a layer of their own
   (how dark, and how much it shines: pencil lead shines, ink does not). Then the paper is photographed as a phone does
   it, as often as wanted: held at some distance and angle, bowed, lit unevenly, a glare on the lead, the phone's own tone
   curve and sharpening, focus, shake, noise and compression. Everything comes from one seeded stream. */
import sharp from 'sharp';
import { sheetSvg, type SheetLayout } from '../lib/omr/sheet';
import { apply, homography, inv, type Pt } from '../lib/omr/geom';
import type { Gray } from '../lib/omr/scan';

let seed = 1;
export const reseed = (n: number) => { seed = (Math.abs(Math.floor(n)) % 2147483646) + 1; };
export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
export const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
export const between = (a: number, b: number) => a + (b - a) * rnd();
export const chance = (p: number) => rnd() < p;
const gauss = () => { let s = 0; for (let i = 0; i < 4; i++) s += rnd(); return (s - 2) * 1.732; };

export const PXMM = 12; // the paper's own resolution

/** a mark on one bubble. dark: how much light the lead or ink takes away where it lies (pen 0.9, a firm pencil 0.7, a
    light pencil 0.35); shine: how much of a glare it sends back (pencil 1, pen 0.25) */
export type Mark =
  | { kind: 'fill'; dark: number; shine: number; rad: number; dx: number; dy: number; ang: number; every: number; gap: number; wob: number }
  | { kind: 'crescent'; dark: number; shine: number; keep: number; ang: number }   // a circle shaded but for a moon on one side
  | { kind: 'ring'; dark: number; shine: number; inner: number }                  // traced round, the middle left paler
  | { kind: 'erased'; dark: number; shine: number; left: number }                 // rubbed out: `left` of the lead stays
  | { kind: 'x' | 'slash' | 'tick'; dark: number; shine: number; ang: number }
  | { kind: 'dot'; dark: number; shine: number; size: number };

export interface Paper { L: SheetLayout; w: number; h: number; print: Uint8Array; lead: Float32Array; shine: Float32Array }

const svgCache = new Map<string, { w: number; h: number; print: Uint8Array }>();
/** the printed sheet and the student's marks on it */
export async function paper(L: SheetLayout, marks: Map<string, Mark>): Promise<Paper> {
  const key = JSON.stringify(L.spec);
  let base = svgCache.get(key);
  if (!base) {
    // sized in pixels, not mm: sharp's density does not scale an SVG in mm the way a printer does
    const svg = sheetSvg(L).replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${Math.round(L.w * PXMM)}" height="${Math.round(L.h * PXMM)}"`);
    const { data, info } = await sharp(Buffer.from(svg), { density: 72 }).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== 1 || info.width !== Math.round(L.w * PXMM)) throw new Error(`paper: ${info.width}x${info.height}x${info.channels}`);
    base = { w: info.width, h: info.height, print: new Uint8Array(data.buffer, data.byteOffset, data.length) };
    if (svgCache.size > 6) svgCache.clear();
    svgCache.set(key, base);
  }
  const { w, h } = base; const lead = new Float32Array(w * h), shine = new Float32Array(w * h);
  const bubbles = new Map<string, { x: number; y: number; r: number }>();
  L.rows.forEach(r => r.bubbles.forEach(b => bubbles.set(`q${r.q}${b.l}`, b)));
  L.id.forEach(r => r.bubbles.forEach(b => bubbles.set(`d${r.digit}${b.l}`, b)));
  marks.forEach((m, k) => { const b = bubbles.get(k); if (b) drawMark(lead, shine, w, h, b, m); });
  return { L, w, h, print: base.print, lead, shine };
}

/** the grain of lead on paper: a little darker and lighter from one tenth of a mm to the next */
const grain = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s) - 0.5; };
const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const vx = bx - ax, vy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(px - ax - vx * t, py - ay - vy * t);
};
function drawMark(lead: Float32Array, shine: Float32Array, w: number, h: number, b: { x: number; y: number; r: number }, m: Mark) {
  const R = b.r * 1.5; const x0 = Math.max(0, Math.floor((b.x - R) * PXMM)), x1 = Math.min(w - 1, Math.ceil((b.x + R) * PXMM));
  const y0 = Math.max(0, Math.floor((b.y - R) * PXMM)), y1 = Math.min(h - 1, Math.ceil((b.y + R) * PXMM));
  const soft = 0.06; // mm: the edge of a stroke is not a cut
  const edge = (d: number) => Math.max(0, Math.min(1, 0.5 - d / soft)); // d < 0 inside
  for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
    const x = (px + 0.5) / PXMM, y = (py + 0.5) / PXMM; const ux = x - b.x, uy = y - b.y; const r = b.r;
    let a = 0; // how much of the mark's darkness lies here, 0..1
    const tex = 1 + grain(px * 0.9, py * 0.9) * 0.22;
    if (m.kind === 'fill') {
      const cx = ux - m.dx * r, cy = uy - m.dy * r; const th = Math.atan2(cy, cx);
      const rr = r * m.rad * (1 + m.wob * Math.sin(3 * th + m.ang) + m.wob * 0.6 * Math.sin(5 * th - m.ang));
      const inside = edge(Math.hypot(cx, cy) - rr);
      if (inside > 0) { const t = ((cx * Math.cos(m.ang) + cy * Math.sin(m.ang)) / m.every) % 1; a = inside * (1 - m.gap * Math.max(0, Math.cos(2 * Math.PI * t))) * tex; }
    } else if (m.kind === 'crescent') {
      // the circle less a moon: a second circle of the same size, moved off along `ang`, is left unshaded
      const off = m.keep * 2 * r * 0.98, ox = Math.cos(m.ang) * off, oy = Math.sin(m.ang) * off; // keep: about the share shaded
      const inC = edge(Math.hypot(ux, uy) - r * 1.02), outM = 1 - edge(Math.hypot(ux - ox, uy - oy) - r * 1.02);
      a = inC * outM * tex;
    } else if (m.kind === 'ring') {
      const d = Math.hypot(ux, uy); const band = edge(d - r * 1.02) * (1 - edge(d - r * m.inner));
      a = (band + edge(d - r * m.inner) * 0.35) * tex;
    } else if (m.kind === 'erased') {
      const d = Math.hypot(ux, uy); const blot = 0.6 + 0.8 * Math.max(0, grain(Math.floor(px / 5) * 3.1, Math.floor(py / 5) * 1.7) + 0.3);
      a = edge(d - r * 1.04) * m.left * blot * (1 + grain(px * 0.5, py * 0.5) * 0.4);
    } else if (m.kind === 'x' || m.kind === 'slash' || m.kind === 'tick') {
      const c = Math.cos(m.ang), s = Math.sin(m.ang); const L1 = r * 1.15; const sw = 0.18;
      let d = segDist(ux, uy, -c * L1, -s * L1, c * L1, s * L1);
      if (m.kind === 'x') d = Math.min(d, segDist(ux, uy, s * L1, -c * L1, -s * L1, c * L1));
      if (m.kind === 'tick') d = Math.min(segDist(ux, uy, -0.6 * r, 0, -0.1 * r, 0.55 * r), segDist(ux, uy, -0.1 * r, 0.55 * r, 0.75 * r, -0.8 * r));
      a = edge(d - sw) * tex;
    } else if (m.kind === 'dot') {
      a = edge(Math.hypot(ux, uy) - r * m.size) * tex;
    }
    if (a <= 0) continue;
    const i = py * w + px; const v = Math.min(0.97, m.dark * a);
    // marks over one another: the darker wins, and lead over lead shines a little more
    if (v > lead[i]) { lead[i] = v; shine[i] = m.shine; }
  }
}

/** how the phone is held and what it does to the picture */
export interface Shot {
  ppm: number; turn: number; tilt: number[]; margin: number; curl: number;
  white: number; desk: number; grad: [number, number]; shadow: { a: number; ang: number; at: number; soft: number } | null; vignette: number;
  glare: { x: number; y: number; r: number; a: number } | null;
  gamma: number; contrast: number; sharpen: number; blur: number; shake: { len: number; ang: number } | null; noise: number; jpeg: number;
}
/** a new hold of the phone over the sheet: anything from a good shot to a poor one */
export function hold(P: Paper, ppm = between(3.4, 6.5)): Shot {
  const L = P.L;
  return {
    ppm, turn: between(-12, 12) * Math.PI / 180, tilt: Array.from({ length: 8 }, () => between(-0.07, 0.07)), margin: Math.round(between(30, 90)), curl: between(0, 3),
    white: between(175, 252), desk: between(25, 120), grad: [between(-0.25, 0.25), between(-0.25, 0.25)], vignette: between(0, 0.25),
    shadow: chance(0.35) ? { a: between(0.12, 0.45), ang: between(0, Math.PI * 2), at: between(-0.4, 0.4), soft: between(4, 40) } : null,
    glare: chance(0.4) ? { x: between(0, L.w), y: between(0, L.h), r: between(10, 45), a: between(0.15, 0.7) } : null,
    gamma: between(0.75, 1.3), contrast: between(0.9, 1.25), sharpen: chance(0.7) ? between(0.4, 1.6) : 0,
    blur: between(0, 1.4), shake: chance(0.25) ? { len: between(1, 3.5), ang: between(0, Math.PI) } : null,
    noise: between(1, 8), jpeg: Math.round(between(55, 92)),
  };
}
/** the next frame of the same hold: the hand trembles a little, focus breathes, the glare slides a little */
export function tremble(s: Shot): Shot {
  return { ...s, tilt: s.tilt.map(t => t + between(-0.004, 0.004)), turn: s.turn + between(-0.004, 0.004), margin: s.margin + between(-2, 2),
    blur: Math.max(0, s.blur + between(-0.25, 0.25)), shake: chance(0.2) ? { len: between(1, 3), ang: between(0, Math.PI) } : null,
    glare: s.glare && { ...s.glare, x: s.glare.x + between(-3, 3), y: s.glare.y + between(-3, 3), a: Math.max(0, s.glare.a + between(-0.08, 0.08)) } };
}

/** the picture: the sheet as the phone's camera gives it to the page, grey */
export async function photograph(P: Paper, s: Shot): Promise<Gray> {
  const { L } = P; const cx = L.w / 2, cy = L.h / 2, c = Math.cos(s.turn), sn = Math.sin(s.turn);
  const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]];
  const placed = corners.map(([x, y], i): Pt => {
    const jx = (x - cx) * (1 + s.tilt[i * 2]), jy = (y - cy) * (1 + s.tilt[i * 2 + 1]);
    return [(jx * c - jy * sn) * s.ppm, (jx * sn + jy * c) * s.ppm];
  });
  const minX = Math.min(...placed.map(p => p[0])), minY = Math.min(...placed.map(p => p[1]));
  const dst = placed.map(([x, y]): Pt => [x - minX + s.margin, y - minY + s.margin]);
  const W = Math.ceil(Math.max(...dst.map(p => p[0])) + s.margin), H = Math.ceil(Math.max(...dst.map(p => p[1])) + s.margin);
  const Hi = inv(homography(corners, dst)!);
  const out = new Float32Array(W * H);
  const { print, lead, shine, w: pw, h: ph } = P;
  const sampleP = (mx: number, my: number): number => { // reflectance of the paper at (mm), with any glare on its lead
    const fx = mx * PXMM - 0.5, fy = my * PXMM - 0.5;
    if (fx < 0 || fy < 0 || fx > pw - 1 || fy > ph - 1) return -1;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(x0 + 1, pw - 1), y1 = Math.min(y0 + 1, ph - 1), ax = fx - x0, ay = fy - y0;
    const i00 = y0 * pw + x0, i10 = y0 * pw + x1, i01 = y1 * pw + x0, i11 = y1 * pw + x1;
    const w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
    const pr = (print[i00] * w00 + print[i10] * w10 + print[i01] * w01 + print[i11] * w11) / 255;
    const ld = lead[i00] * w00 + lead[i10] * w10 + lead[i01] * w01 + lead[i11] * w11;
    const sh = shine[i00] * w00 + shine[i10] * w10 + shine[i01] * w01 + shine[i11] * w11;
    let g = 0; if (s.glare) { const d2 = ((mx - s.glare.x) ** 2 + (my - s.glare.y) ** 2) / (s.glare.r * s.glare.r); g = s.glare.a * Math.exp(-d2); }
    // lead takes light away; where the glare falls on it, it sends some back (paper shines a little too)
    return pr * (1 - ld) + ld * sh * g * 0.9 + g * 0.06;
  };
  const sub = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    let sum = 0;
    for (const [ox, oy] of sub) {
      const p = apply(Hi, [px + ox, py + oy]);
      const my = p[1] - s.curl * Math.sin(Math.PI * Math.min(1, Math.max(0, p[0] / L.w)));
      const v = sampleP(p[0], my);
      sum += v < 0 ? s.desk / 255 : v;
    }
    // the light: a slope across the view, darker corners, a soft shadow
    const u = px / W - 0.5, v = py / H - 0.5;
    let light = 1 + s.grad[0] * u + s.grad[1] * v - s.vignette * (u * u + v * v) * 2;
    if (s.shadow) { const t = ((u * Math.cos(s.shadow.ang) + v * Math.sin(s.shadow.ang)) - s.shadow.at) * 100 / s.shadow.soft; light *= 1 - s.shadow.a / (1 + Math.exp(-t)); }
    out[py * W + px] = (sum / 4) * light * s.white;
  }
  // the phone's tone curve: a gamma and a little more contrast around the middle
  const d = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) {
    let x = Math.max(0, Math.min(1, out[i] / 255)); x = Math.pow(x, s.gamma); x = 0.5 + (x - 0.5) * s.contrast;
    d[i] = Math.max(0, Math.min(255, Math.round(x * 255)));
  }
  // sharp hands back three channels after an operation: each step takes the first one and goes on from there
  const raw1 = (b: Buffer | Uint8Array) => sharp(Buffer.from(b.buffer, b.byteOffset, b.byteLength), { raw: { width: W, height: H, channels: 1 } });
  const step = async (img: sharp.Sharp) => (await img.extractChannel(0).raw().toBuffer({ resolveWithObject: true })).data;
  let buf: Buffer = Buffer.from(d);
  if (s.blur >= 0.3) buf = await step(raw1(buf).blur(s.blur));
  if (s.shake) { // the hand moved while the picture was taken: a short streak
    const n = Math.max(2, Math.round(s.shake.len) * 2 + 1), k = new Array(n * n).fill(0); const m = (n - 1) / 2;
    for (let t = 0; t < 40; t++) { const f = t / 39 - 0.5; const x = Math.round(m + Math.cos(s.shake.ang) * f * s.shake.len * 2), y = Math.round(m + Math.sin(s.shake.ang) * f * s.shake.len * 2); k[y * n + x] += 1; }
    buf = await step(raw1(buf).convolve({ width: n, height: n, kernel: k, scale: k.reduce((a, b) => a + b, 0) }));
  }
  if (s.sharpen > 0) buf = await step(raw1(buf).sharpen({ sigma: 1, m1: 0, m2: s.sharpen * 2 }));
  const { data, info } = await sharp(await raw1(buf).jpeg({ quality: s.jpeg }).toBuffer()).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H || info.channels !== 1) throw new Error(`photograph: ${info.width}x${info.height}x${info.channels}`);
  const g = new Uint8Array(data.buffer, data.byteOffset, data.length).slice();
  for (let i = 0; i < g.length; i++) { const sd = s.noise * Math.sqrt(Math.max(0.05, g[i] / 255)); g[i] = Math.max(0, Math.min(255, Math.round(g[i] + gauss() * sd))); }
  return { w: W, h: H, d: g };
}
export { gauss };
