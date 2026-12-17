/* Plane geometry for the scanner: homographies (normalised DLT, least squares) and sampling. */
export type Pt = [number, number];
export type H = number[]; // 3×3 row major, h[8] = 1

export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length; const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function norm(pts: Pt[]) {
  const n = pts.length; let mx = 0, my = 0; pts.forEach(p => { mx += p[0]; my += p[1]; }); mx /= n; my /= n;
  let d = 0; pts.forEach(p => { d += Math.hypot(p[0] - mx, p[1] - my); }); d = d / n || 1; const s = Math.SQRT2 / d;
  return { T: [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1], f: (p: Pt): Pt => [(p[0] - mx) * s, (p[1] - my) * s] };
}
export function mul(a: H, b: H): H {
  const o = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return o;
}
export function inv(m: H): H {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const o = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map(v => v / det);
  return o.map(v => v / o[8]);
}
/** least-squares homography mapping src → dst (≥ 4 pairs) */
export function homography(src: Pt[], dst: Pt[]): H | null {
  if (src.length < 4) return null;
  const ns = norm(src), nd = norm(dst);
  const A: number[][] = Array.from({ length: 8 }, () => new Array(8).fill(0)); const bb = new Array(8).fill(0);
  src.forEach((p0, i) => {
    const [x, y] = ns.f(p0), [u, v] = nd.f(dst[i]);
    const rows: [number[], number][] = [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]];
    rows.forEach(([r, t]) => { for (let a = 0; a < 8; a++) { bb[a] += r[a] * t; for (let c = 0; c < 8; c++) A[a][c] += r[a] * r[c]; } });
  });
  const h = solve(A, bb); if (!h) return null;
  const Hn = [...h, 1];
  const r = mul(inv(nd.T), mul(Hn, ns.T));
  return r.map(v => v / r[8]);
}
export function apply(h: H, p: Pt): Pt {
  const w = h[6] * p[0] + h[7] * p[1] + h[8];
  return [(h[0] * p[0] + h[1] * p[1] + h[2]) / w, (h[3] * p[0] + h[4] * p[1] + h[5]) / w];
}
/** local scale (image px per source unit) of h at p */
export function scaleAt(h: H, p: Pt, d = 0.5): number {
  const a = apply(h, [p[0] - d, p[1]]), b = apply(h, [p[0] + d, p[1]]), c = apply(h, [p[0], p[1] - d]), e = apply(h, [p[0], p[1] + d]);
  return Math.sqrt(Math.abs((b[0] - a[0]) * (e[1] - c[1]) - (b[1] - a[1]) * (e[0] - c[0]))) / (2 * d);
}

export interface Gray { w: number; h: number; d: Uint8Array | Uint8ClampedArray | Float32Array }
export function sample(g: Gray, x: number, y: number): number {
  if (x < 0 || y < 0 || x > g.w - 1 || y > g.h - 1) return NaN;
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, g.w - 1), y1 = Math.min(y0 + 1, g.h - 1);
  const fx = x - x0, fy = y - y0, d = g.d, w = g.w;
  const a = d[y0 * w + x0], b = d[y0 * w + x1], c = d[y1 * w + x0], e = d[y1 * w + x1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy;
}
export function median(a: number[]) { const s = a.filter(v => !Number.isNaN(v)).sort((x, y) => x - y); if (!s.length) return NaN; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
export function quantile(a: number[], q: number) { const s = a.filter(v => !Number.isNaN(v)).sort((x, y) => x - y); if (!s.length) return NaN; return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; }
