/* Hand-drawn lines, the way an illustrator draws them: black strokes that wobble a little, run on past the point where
   they close, and are never ruler-straight. Every shape comes from a fixed seed, so the server and the browser draw
   the same line and a border keeps its look between visits. sketch-ui.tsx puts them on the page. */
export type Pt = [number, number];

/** A small seeded random generator (mulberry32). */
export function rng(seed: number) {
  let a = Math.imul(seed + 1, 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n1 = (v: number) => Math.round(v * 10) / 10;
const TAU = Math.PI * 2;

/** A smooth path through the points (Catmull-Rom curves written as cubic Béziers). */
export function smooth(p: Pt[], closed = false): string {
  const q = closed ? [p[p.length - 1], ...p, p[0], p[1]] : [p[0], ...p, p[p.length - 1]];
  let d = `M${n1(q[1][0])} ${n1(q[1][1])}`;
  for (let i = 1; i < q.length - 2; i++) {
    const a = q[i - 1], b = q[i], c = q[i + 1], e = q[i + 2];
    d += `C${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`;
  }
  return closed ? `${d}Z` : d;
}

/** Points every `step` units along a polyline, each pushed sideways by a slow wobble of about `amp` units. */
export function roughen(p: Pt[], seed: number, amp = 1.2, step = 12): Pt[] {
  const r = rng(seed);
  const k1 = TAU / (110 + r() * 120), k2 = TAU / (26 + r() * 22), a1 = r() * 7, a2 = r() * 7;
  const w = (s: number) => amp * (0.85 * Math.sin(s * k1 + a1) + 0.35 * Math.sin(s * k2 + a2));
  const out: Pt[] = [];
  let s = 0, nx = 0, ny = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[i + 1], len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 0.01) continue;
    nx = -(y2 - y1) / len; ny = (x2 - x1) / len;
    const n = Math.max(1, Math.round(len / step));
    for (let j = 0; j < n; j++) {
      const t = j / n, o = w(s + t * len);
      out.push([x1 + (x2 - x1) * t + nx * o, y1 + (y2 - y1) * t + ny * o]);
    }
    s += len;
  }
  const [lx, ly] = p[p.length - 1], o = w(s);
  out.push([lx + nx * o, ly + ny * o]);
  return out;
}

/** A rounded box in one stroke: the pen lands on the top edge, goes round, and runs on a little past where it began. */
export function sketchBox(w: number, h: number, seed: number, { r = 18, amp = 1.3, over = 30, inset = 2 } = {}): string {
  const R = rng(seed + 11);
  const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset;
  const rr = Math.max(2, Math.min(r, (x1 - x0) / 2 - 1, (y1 - y0) / 2 - 1));
  const arc = (cx: number, cy: number, a0: number): Pt[] => [0, 1, 2, 3, 4].map((k) => {
    const a = a0 + (k / 4) * (Math.PI / 2);
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  });
  const span = Math.max(4, x1 - x0 - 2 * rr);
  const sx = x0 + rr + span * (0.1 + R() * 0.35);
  const ov = Math.min(over, span * 0.4);
  const p: Pt[] = [
    [sx, y0],
    ...arc(x1 - rr, y0 + rr, -Math.PI / 2), ...arc(x1 - rr, y1 - rr, 0),
    ...arc(x0 + rr, y1 - rr, Math.PI / 2), ...arc(x0 + rr, y0 + rr, Math.PI),
    [sx + ov, y0 - 1.2 - R() * 1.4],
  ];
  return smooth(roughen(p, seed, amp));
}

/** A line across `w` units, at mid height of an 8-unit strip, that sags and lifts a little. */
export function sketchLine(w: number, seed: number, amp = 1.1): string {
  const R = rng(seed + 3);
  return smooth(roughen([[2, 4 + (R() - 0.5) * 2], [w - 2, 4 + (R() - 0.5) * 2]], seed, amp, 16));
}

/** A loop drawn round something, starting high on the left and running past its start, slightly bigger each turn. */
export function sketchOval(cx: number, cy: number, rx: number, ry: number, seed: number, { turns = 1.15, tilt = -0.06 } = {}): string {
  const R = rng(seed);
  const a0 = -Math.PI * (0.55 + R() * 0.25), n = Math.max(12, Math.round(36 * turns)), ph = R() * 7;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const p: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, a = a0 + t * turns * TAU, g = 0.95 + 0.1 * t + 0.025 * Math.sin(a * 2 + ph);
    const x = Math.cos(a) * rx * g, y = Math.sin(a) * ry * g;
    p.push([cx + x * ct - y * st, cy + x * st + y * ct]);
  }
  return smooth(p);
}

/** A curved arrow through the points, its head two short strokes at the last one. */
export function sketchArrow(pts: Pt[], seed: number, head = 11): string {
  const R = rng(seed);
  const [ex, ey] = pts[pts.length - 1], [px, py] = pts[pts.length - 2];
  const a = Math.atan2(ey - py, ex - px);
  const b1 = a + Math.PI - 0.5 - R() * 0.12, b2 = a + Math.PI + 0.46 + R() * 0.12;
  return `${smooth(pts)}M${n1(ex + Math.cos(b1) * head)} ${n1(ey + Math.sin(b1) * head)}L${n1(ex)} ${n1(ey)}L${n1(ex + Math.cos(b2) * head * 0.9)} ${n1(ey + Math.sin(b2) * head * 0.9)}`;
}

/** A pencil filling of a circle: a zigzag from its top to its bottom. */
export function scribble(cx: number, cy: number, r: number, seed: number): string {
  const R = rng(seed), rows = 5, p: Pt[] = [];
  for (let k = 0; k <= rows; k++) {
    const y = cy - r * 0.78 + (k / rows) * r * 1.56, half = Math.sqrt(Math.max(0, r * r - (y - cy) ** 2)) * 0.92;
    p.push([k % 2 ? cx + half : cx - half, y + (R() - 0.5) * 0.8]);
  }
  return `M${p.map(q => `${n1(q[0])} ${n1(q[1])}`).join('L')}`;
}

/** A row of cursive loops, like a pen tested on the margin. */
export function loops(x: number, y: number, n: number, s: number): string {
  const p: Pt[] = [];
  for (let t = 0; t <= n * TAU + 0.01; t += 0.32) p.push([x + s * (t * 0.55 - 1.15 * Math.sin(t)), y - s * 1.1 * Math.cos(t)]);
  return smooth(p);
}

/** A soft, uneven round shape to lay colour under a drawing. */
export function blob(cx: number, cy: number, r: number, seed: number, k = 9): string {
  const R = rng(seed), p: Pt[] = [];
  for (let i = 0; i < k; i++) {
    const a = (i / k) * TAU + R() * 0.25, g = r * (0.86 + R() * 0.24);
    p.push([cx + Math.cos(a) * g, cy + Math.sin(a) * g * 0.94]);
  }
  return smooth(p, true);
}
