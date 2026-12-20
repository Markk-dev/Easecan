/* Answer sheet layout. One model (in millimetres) drives both the printed SVG and the scanner, so they always agree.

   Eight coded markers sit on three bands: top (left, centre, right), middle (left, right, between the ID area and the
   answers) and bottom (left, centre, right). Each marker is a black square with a 3×3 code inside, so every marker says
   which one it is and which way is up. Any two of them are enough to read the sheet, so a sheet with a corner, a side or
   the whole name/ID area cut off by the printer or the scissors still scans; what is missing is reported, not guessed.
   Markers stay 6 mm inside the paper edge, outside the 3–5 mm most printers cannot print. */

export const MARKER_CODES = [202, 266, 285, 119, 79, 483, 240, 19]; // 3×3 bits, row-major, bit = black; min distance 3 over all rotations
export const MARKER_NAMES = ['top left', 'top centre', 'top right', 'middle left', 'middle right', 'bottom left', 'bottom centre', 'bottom right'];

export type PaperId = 'q-folio' | 'h-folio' | 'folio' | 'a6' | 'a5' | 'a4' | 'letter' | 'h-letter';
export const PAPERS: Record<PaperId, { label: string; hint: string; w: number; h: number; page: { w: number; h: number; cols: number; rows: number } }> = {
  'q-folio': { label: '¼ long', hint: '4 per long (folio) page', w: 108, h: 165, page: { w: 216, h: 330, cols: 2, rows: 2 } },
  'h-folio': { label: '½ long', hint: '2 per long (folio) page', w: 216, h: 165, page: { w: 216, h: 330, cols: 1, rows: 2 } },
  folio: { label: 'Long', hint: '8.5 × 13 in', w: 216, h: 330, page: { w: 216, h: 330, cols: 1, rows: 1 } },
  a6: { label: '¼ A4', hint: '4 per A4 page', w: 105, h: 148.5, page: { w: 210, h: 297, cols: 2, rows: 2 } },
  a5: { label: '½ A4', hint: '2 per A4 page', w: 210, h: 148.5, page: { w: 210, h: 297, cols: 1, rows: 2 } },
  a4: { label: 'A4', hint: '210 × 297 mm', w: 210, h: 297, page: { w: 210, h: 297, cols: 1, rows: 1 } },
  letter: { label: 'Short', hint: '8.5 × 11 in', w: 216, h: 279, page: { w: 216, h: 279, cols: 1, rows: 1 } },
  'h-letter': { label: '½ short', hint: '2 per short (letter) page', w: 216, h: 139.5, page: { w: 216, h: 279, cols: 1, rows: 2 } },
};

export interface SheetQ { n: number; choices: string[] }
export interface SheetSpec { paper: PaperId; idDigits: number; title: string; subtitle?: string; code?: string; questions: SheetQ[] }
export interface Marker { id: number; code: number; x: number; y: number; s: number }
export interface Bubble { x: number; y: number; r: number; l: string }
export interface Row { q: number; col: number; bubbles: Bubble[]; label: { x: number; y: number } }
export interface IdRow { digit: number; bubbles: Bubble[]; label: { x: number; y: number }; box: { x: number; y: number; w: number; h: number } }
export interface Text { x: number; y: number; t: string; size: number; weight?: number; anchor?: 'start' | 'middle' | 'end'; fill?: string }
export interface Line { x1: number; y1: number; x2: number; y2: number; w?: number; fill?: string; dash?: string }
export interface SheetLayout {
  w: number; h: number; spec: SheetSpec; markers: Marker[]; rows: Row[]; id: IdRow[]; pitch: number; idPitch: number;
  texts: Text[]; lines: Line[]; areas: { header: [number, number]; answers: [number, number] }; small: boolean;
  /** the blank a student writes their name on, without the printed "Name" */
  name: { x: number; y: number; w: number; h: number };
  /** how well the questions fit this paper: 'ok'; 'small' (bubbles under 3.6 mm: they read, from closer up);
      'too-small' (under 3.2 mm: too small to fill neatly and read reliably, so the app does not offer it) */
  fit: Fit;
}
export type Fit = 'ok' | 'small' | 'too-small';
/** bubble pitch limits, in mm; a bubble is 0.72 of its pitch across */
export const PITCH_OK = 5, PITCH_MIN = 4.4;
/** the paper picker: each stock and the cuts it comes in */
export const STOCKS: { id: string; label: string; hint: string; cuts: { label: string; paper: PaperId }[] }[] = [
  { id: 'long', label: 'Long', hint: '8.5 × 13 in, folio', cuts: [{ label: 'Whole', paper: 'folio' }, { label: '½', paper: 'h-folio' }, { label: '¼', paper: 'q-folio' }] },
  { id: 'short', label: 'Short', hint: '8.5 × 11 in, letter', cuts: [{ label: 'Whole', paper: 'letter' }, { label: '½', paper: 'h-letter' }] },
  { id: 'a4', label: 'A4', hint: '210 × 297 mm', cuts: [{ label: 'Whole', paper: 'a4' }, { label: '½', paper: 'a5' }, { label: '¼', paper: 'a6' }] },
];
export const stockOf = (paper: PaperId) => STOCKS.find(st => st.cuts.some(c => c.paper === paper)) || STOCKS[0];

const M = 6; // marker inset from the paper edge
export function sheetLayout(spec: SheetSpec): SheetLayout {
  const P = PAPERS[spec.paper] || PAPERS['q-folio']; const w = P.w, h = P.h;
  const s = Math.max(7, Math.min(12, Math.min(w, h) * 0.07)); const k = Math.min(w, h) / 108; // type scale
  const markers: Marker[] = []; const mk = (id: number, x: number, y: number) => markers.push({ id, code: MARKER_CODES[id], x, y, s });
  const texts: Text[] = []; const lines: Line[] = [];
  // top band
  mk(0, M, M); mk(1, (w - s) / 2, M); mk(2, w - M - s, M);
  const fs = Math.min(3.2, 2.5 * k);
  const tl = M + s + 2.2, tr = (w - s) / 2 - 2;
  const title = spec.title || 'Answer sheet'; const ft = Math.max(1.9 * k, Math.min(fs, (tr - tl) / (title.length * 0.6)));
  texts.push({ x: tl, y: M + Math.max(ft, fs * 0.8) * 0.95, t: clip(title, (tr - tl) / (ft * 0.6)), size: ft, weight: 700 });
  if (spec.subtitle) texts.push({ x: tl, y: M + s - 0.4, t: clip(spec.subtitle, (tr - tl) / (fs * 0.42)), size: fs * 0.72, fill: '#555' });
  const sl = (w + s) / 2 + 2, sr = w - M - s - 2.2; const fl = fs * 0.72; const yS = M + s - 0.6;
  const total = `/ ${spec.questions.length}`;
  texts.push({ x: sl, y: yS, t: 'Score', size: fl, fill: '#555' });
  lines.push({ x1: sl + fl * 3.1, y1: yS + 0.3, x2: sr - fl * (total.length * 0.6 + 0.6), y2: yS + 0.3, w: 0.2, fill: '#888' });
  texts.push({ x: sr, y: yS, t: total, size: fl, anchor: 'end', fill: '#555' });

  // header: name lines left, ID grid right
  const y0 = M + s + 3; const L = M, R = w - M;
  const D = Math.max(0, Math.min(12, spec.idDigits | 0));
  const id: IdRow[] = [];
  const idPitch = Math.min(4.6, Math.max(3.4, 3.7 * k));
  let idW = 0, idH = 0;
  if (D) {
    idW = idPitch * 11.2; idH = idPitch * (D + 0.4) + 2.6 * k;
    const ix = R - idW, iy = y0;
    // the label and the hint share the width of the ID grid: size them so they never run into each other
    const hint = 'write it, then fill one per row';
    const ls = Math.min(1.9 * k, 3), lw = 'Student ID'.length * ls * 0.6;
    const hs = Math.max(1.2, Math.min(1.45 * k, (idW - lw - 2) / (hint.length * 0.52)));
    texts.push({ x: ix, y: iy + 1.9 * k, t: 'Student ID', size: ls, weight: 600 });
    texts.push({ x: R, y: iy + 1.9 * k, t: hint, size: hs, anchor: 'end', fill: '#777' });
    for (let dgt = 0; dgt < D; dgt++) {
      const cy = iy + 2.6 * k + idPitch * (dgt + 0.5) + 0.4;
      const box = { x: ix, y: cy - idPitch * 0.44, w: idPitch * 1.05, h: idPitch * 0.88 };
      id.push({ digit: dgt, label: { x: ix, y: cy }, box, bubbles: Array.from({ length: 10 }, (_, v) => ({ x: ix + idPitch * (1.7 + v), y: cy, r: idPitch * 0.36, l: String(v) })) });
    }
  }
  const nameR = D ? R - idW - 3.5 : R;
  const lh = Math.max(5.2, 5.8 * k); const fields = D ? ['Name', 'Section', 'Date'] : ['Name'];
  fields.forEach((f, i) => {
    const y = y0 + lh * (i + 1) - 0.6; texts.push({ x: L, y: y - 0.9, t: f, size: 1.9 * k, fill: '#555' });
    lines.push({ x1: L + 2.1 * k * f.length * 0.62 + 1.5, y1: y, x2: nameR, y2: y, w: 0.22, fill: '#777' });
  });
  const nameX = L + 2.1 * k * 4 * 0.62 + 1.5, name = { x: nameX, y: y0 - 2, w: nameR - nameX, h: lh + 2.4 };
  if (!D) {
    const y = y0 + lh * 2 - 0.6; const mid = (L + R) / 2;
    texts.push({ x: L, y: y - 0.9, t: 'Section', size: 1.9 * k, fill: '#555' }); lines.push({ x1: L + 11 * k, y1: y, x2: mid - 3, y2: y, w: 0.22, fill: '#777' });
    texts.push({ x: mid, y: y - 0.9, t: 'Date', size: 1.9 * k, fill: '#555' }); lines.push({ x1: mid + 8 * k, y1: y, x2: R, y2: y, w: 0.22, fill: '#777' });
  }
  const leftH = lh * (D ? 3 : 2) + 1;
  const headerEnd = y0 + Math.max(leftH, idH) + 2;

  // middle band: two markers and the instructions between them
  const yb = headerEnd + 1;
  mk(3, M, yb); mk(4, w - M - s, yb);
  const ins = 'Fill the circle completely with pencil or a dark pen. Erase cleanly.';
  texts.push({ x: w / 2, y: yb + s / 2 + 0.7 * k, t: clip(ins, (w - 2 * (M + s + 3)) / (1.75 * k * 0.5)), size: 1.75 * k, anchor: 'middle', fill: '#555' });

  // bottom band
  const yB = h - M - s; mk(5, M, yB); mk(6, (w - s) / 2, yB); mk(7, w - M - s, yB);
  texts.push({ x: M + s + 2.2, y: yB + s - 2.1 * k, t: 'EaseScan', size: 1.6 * k, weight: 600, fill: '#666' });
  texts.push({ x: M + s + 2.2, y: yB + s - 0.5 * k, t: 'codebymark', size: 1.25 * k, fill: '#888' });
  if (spec.code) texts.push({ x: w - M - s - 2.2, y: yB + s - 0.8, t: spec.code, size: 1.6 * k, anchor: 'end', fill: '#666' });

  // answers: pick the column count that gives the biggest bubbles
  const top = yb + s + 3.2, bot = yB - 3; const W = R - L, Hh = bot - top;
  const qs = spec.questions; const C = Math.max(2, ...qs.map(q => q.choices.length));
  let best = { p: 0, cols: 1, per: qs.length };
  for (let cols = 1; cols <= 6; cols++) {
    const per = Math.ceil(qs.length / cols); if (!per) continue;
    const pw = W / (cols * (C + 1.45) + 0.7 * (cols - 1));
    const ph = Hh / (per + 0.4 * Math.floor((per - 1) / 5));
    const p = Math.min(pw, ph, 7.5);
    if (p > best.p + 0.01) best = { p, cols, per };
  }
  const p = best.p; const colW = p * (C + 1.45); const gap = best.cols > 1 ? (W - best.cols * colW) / (best.cols - 1) : 0;
  const used = best.per * p + 0.4 * p * Math.floor((best.per - 1) / 5);
  const gy = top + Math.max(0, (Hh - used) / 2) * 0.35;
  const rows: Row[] = [];
  qs.forEach((q, i) => {
    const col = Math.floor(i / best.per), r = i % best.per;
    const x0 = L + (best.cols > 1 ? col * (colW + gap) : (W - colW) / 2);
    const cy = gy + p * (r + 0.5) + 0.4 * p * Math.floor(r / 5);
    rows.push({ q: q.n, col, label: { x: x0 + p * 1.15, y: cy }, bubbles: q.choices.map((l, c) => ({ x: x0 + p * (1.45 + c + 0.5), y: cy, r: p * 0.36, l })) });
  });
  return { w, h, spec, markers, rows, id, pitch: p, idPitch, texts, lines, name, areas: { header: [y0, headerEnd], answers: [top, bot] }, small: p < PITCH_OK, fit: p >= PITCH_OK ? 'ok' : p >= PITCH_MIN ? 'small' : 'too-small' };
}
function clip(t: string, n: number) { n = Math.max(4, Math.floor(n)); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; }
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const f = (n: number) => +n.toFixed(3);

export function markerSvg(m: Marker) {
  const c = m.s / 5; let o = `<rect x="${f(m.x)}" y="${f(m.y)}" width="${f(m.s)}" height="${f(m.s)}" fill="#000"/>`;
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) if (!((m.code >> (r * 3 + k)) & 1)) o += `<rect x="${f(m.x + c * (k + 1))}" y="${f(m.y + c * (r + 1))}" width="${f(c)}" height="${f(c)}" fill="#fff"/>`;
  return o;
}
/** the sheet as an SVG string (mm units); `fills` shades bubbles, for previews and tests */
export function sheetSvg(L: SheetLayout, opt: { fills?: Record<number, string[]>; idFill?: string; outline?: boolean } = {}) {
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.w} ${L.h}" width="${L.w}mm" height="${L.h}mm" font-family="Inter, Arial, Helvetica, sans-serif">`);
  out.push(`<rect width="${L.w}" height="${L.h}" fill="#fff"/>`);
  if (opt.outline) out.push(`<rect x="0.15" y="0.15" width="${L.w - 0.3}" height="${L.h - 0.3}" fill="none" stroke="#ccc" stroke-width="0.3" stroke-dasharray="2 1.5"/>`);
  L.markers.forEach(m => out.push(markerSvg(m)));
  L.lines.forEach(l => out.push(`<line x1="${f(l.x1)}" y1="${f(l.y1)}" x2="${f(l.x2)}" y2="${f(l.y2)}" stroke="${l.fill || '#000'}" stroke-width="${l.w || 0.2}"${l.dash ? ` stroke-dasharray="${l.dash}"` : ''}/>`));
  L.texts.forEach(t => out.push(`<text x="${f(t.x)}" y="${f(t.y)}" font-size="${f(t.size)}"${t.weight ? ` font-weight="${t.weight}"` : ''}${t.anchor && t.anchor !== 'start' ? ` text-anchor="${t.anchor}"` : ''} fill="${t.fill || '#111'}">${esc(t.t)}</text>`));
  const bub = (b: Bubble, filled: boolean, fs: number) => `<circle cx="${f(b.x)}" cy="${f(b.y)}" r="${f(b.r)}" fill="${filled ? '#1b1b1b' : '#fff'}" stroke="#3a3a3a" stroke-width="${f(Math.max(0.22, b.r * 0.16))}"/>` +
    (filled ? '' : `<text x="${f(b.x)}" y="${f(b.y + fs * 0.36)}" font-size="${f(fs)}" text-anchor="middle" fill="#a8a8a8">${b.l}</text>`);
  L.rows.forEach(r => {
    const fs = L.pitch * 0.42; const on = opt.fills?.[r.q] || [];
    out.push(`<text x="${f(r.label.x)}" y="${f(r.label.y + fs * 0.38)}" font-size="${f(L.pitch * 0.46)}" font-weight="600" text-anchor="end" fill="#222">${r.q}</text>`);
    r.bubbles.forEach(b => out.push(bub(b, on.includes(b.l), fs)));
  });
  L.id.forEach(r => {
    out.push(`<rect x="${f(r.box.x)}" y="${f(r.box.y)}" width="${f(r.box.w)}" height="${f(r.box.h)}" fill="none" stroke="#777" stroke-width="0.2" rx="0.4"/>`);
    r.bubbles.forEach(b => out.push(bub(b, opt.idFill?.[r.digit] === b.l, L.idPitch * 0.42)));
  });
  out.push('</svg>');
  return out.join('');
}

/** CSS @page size for a paper's stock so browsers select the matching PDF page or printer tray */
export function pageCssSize(paper: PaperId): string {
  const id = stockOf(paper).id;
  if (id === 'a4') return 'A4 portrait';
  if (id === 'short') return 'letter portrait';
  return '8.5in 13in';
}

/** One full printable page with all `cols × rows` copies of `L` inside a single SVG (mm viewBox) */
export function pageSvg(L: SheetLayout, paper: PaperId): string {
  const P = PAPERS[paper] || PAPERS['q-folio'];
  const per = P.page.cols * P.page.rows;
  const inner = sheetSvg(L, { outline: per > 1 }).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${P.page.w} ${P.page.h}" preserveAspectRatio="xMidYMid meet" font-family="Inter, Arial, Helvetica, sans-serif">`,
    `<rect width="${P.page.w}" height="${P.page.h}" fill="#fff"/>`,
  ];
  for (let i = 0; i < per; i++) {
    const c = i % P.page.cols, r = Math.floor(i / P.page.cols);
    const x = f(c * P.w), y = f(r * P.h);
    out.push(x || y ? `<g transform="translate(${x} ${y})">${inner}</g>` : inner);
  }
  out.push('</svg>');
  return out.join('');
}
