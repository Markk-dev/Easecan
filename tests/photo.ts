/* Drawn photos of answer sheets for the accuracy tests (stress.ts and compare.ts): a sheet filled the way a student
   fills it, then photographed the way a phone does. Everything comes from one seeded stream, so a run can be repeated. */
import sharp from 'sharp';
import type { Gray } from '../lib/omr/scan';
import type { SheetLayout } from '../lib/omr/sheet';
import { apply, inv, type Pt } from '../lib/omr/geom';

let seed = 20261218;
export const reseed = (n: number) => { seed = n; };
export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
export const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
export const between = (a: number, b: number) => a + (b - a) * rnd();

export type Mark = { kind: 'fill'; ink: number; rad: number; dx: number; dy: number; strokes?: { a: number; every: number; gap: number } } | { kind: 'erased'; ink: number } | { kind: 'x' | 'line' };
export type Row = { truth: string; marks: Map<string, Mark>; kind: string };

/** a smooth per-pixel grain, so pencil and paper are not flat */
const grain = (x: number, y: number) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s) - 0.5; };

export interface Shot { w: number; h: number; Hm: number[]; curl: number; shadow: { a: number; dir: Pt; at: number; soft: number }; paper: number; desk: number; glint?: { x: number; y: number; r: number; a: number }; cut: ((x: number, y: number) => boolean) | null }
export function draw(L: SheetLayout, rows: Map<number, Row>, s: Shot): Gray {
  const Hi = inv(s.Hm); const d = new Uint8Array(s.w * s.h);
  type B = { x: number; y: number; r: number; m?: Mark };
  const grid = new Map<number, B[]>(); const cell = 4; const key = (x: number, y: number) => Math.floor(x / cell) * 4096 + Math.floor(y / cell);
  for (const r of L.rows) for (const b of r.bubbles) {
    const o: B = { x: b.x, y: b.y, r: b.r, m: rows.get(r.q)?.marks.get(b.l) };
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const k = key(b.x + dx * cell, b.y + dy * cell); const g = grid.get(k); if (g) g.push(o); else grid.set(k, [o]); }
  }
  const ink = 62; // printed lines
  const shade = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x > L.w || y > L.h || s.cut?.(x, y)) return -1; // desk
    for (const m of L.markers) if (x >= m.x && x < m.x + m.s && y >= m.y && y < m.y + m.s) {
      const c = Math.floor((x - m.x) / (m.s / 5)), r = Math.floor((y - m.y) / (m.s / 5));
      return r > 0 && r < 4 && c > 0 && c < 4 && !((m.code >> ((r - 1) * 3 + c - 1)) & 1) ? 255 : 22;
    }
    let v = 255;
    for (const o of grid.get(key(x, y)) || []) {
      const ux = x - o.x, uy = y - o.y, dd = Math.hypot(ux, uy);
      if (Math.abs(dd - o.r) < Math.max(0.11, o.r * 0.08)) v = Math.min(v, ink);
      const m = o.m; if (!m) continue;
      if (m.kind === 'fill' && Math.hypot(ux - m.dx * o.r, uy - m.dy * o.r) < o.r * m.rad) {
        const gl = s.glint ? s.glint.a * Math.exp(-((x - s.glint.x) ** 2 + (y - s.glint.y) ** 2) / s.glint.r ** 2) : 0; // pencil shines where the light hits it
        let ink = m.ink + (255 - m.ink) * gl;
        if (m.strokes) { const k = m.strokes, t = ((ux * Math.cos(k.a) + uy * Math.sin(k.a)) / k.every) % 1; ink += (255 - ink) * k.gap * Math.max(0, Math.cos(2 * Math.PI * t)); } // pencil strokes, paler between them
        v = Math.min(v, ink + grain(x * 9, y * 9) * 30);
      }
      else if (m.kind === 'erased' && dd < o.r * 1.05) v = Math.min(v, m.ink + grain(x * 5, y * 5) * 16);
      else if (m.kind === 'line' && dd < o.r * 1.25 && Math.abs(ux) < o.r * 0.2) v = Math.min(v, 70);
      else if (m.kind === 'x' && dd < o.r * 1.2 && (Math.abs(ux - uy) < o.r * 0.28 || Math.abs(ux + uy) < o.r * 0.28)) v = Math.min(v, 70);
    }
    return v;
  };
  const len = Math.hypot(s.shadow.dir[0], s.shadow.dir[1]);
  for (let py = 0; py < s.h; py++) for (let px = 0; px < s.w; px++) {
    let sum = 0;
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const p = apply(Hi, [px + ox, py + oy]);
      // the paper bows: its middle sits a little lower than its edges
      const q: Pt = [p[0], p[1] - s.curl * Math.sin(Math.PI * Math.min(1, Math.max(0, p[0] / L.w)))];
      const v = shade(q[0], q[1]);
      sum += v < 0 ? s.desk : (v / 255) * s.paper;
    }
    const t = ((px * s.shadow.dir[0] + py * s.shadow.dir[1]) / len - s.shadow.at) / s.shadow.soft;
    const light = 1 - s.shadow.a / (1 + Math.exp(-t));
    d[py * s.w + px] = Math.max(0, Math.min(255, (sum / 4) * light));
  }
  return { w: s.w, h: s.h, d };
}

export async function camera(g: Gray, blur: number, noise: number, jpeg: number): Promise<Gray> {
  let img = sharp(Buffer.from(g.d), { raw: { width: g.w, height: g.h, channels: 1 } });
  if (blur >= 0.3) img = img.blur(blur);
  const { data, info } = await sharp(await img.jpeg({ quality: jpeg }).toBuffer()).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== g.w || info.height !== g.h || info.channels !== 1) throw new Error(`camera: ${info.width}x${info.height}x${info.channels}`);
  const d = new Uint8Array(data.buffer, data.byteOffset, data.length);
  for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, d[i] + (rnd() + rnd() + rnd() - 1.5) * noise));
  return { w: g.w, h: g.h, d };
}
