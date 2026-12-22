/* PDF exams (Word's "Save as PDF", Google Docs, LibreOffice, a printer to PDF): the text of each page, in lines, with the
   look a key is marked with. A PDF has no paragraphs or highlight runs, only glyphs at places and shapes drawn on the
   page, so the look is read from the drawing: a coloured box behind a word is a highlighter or shading, a thin rule under
   it an underline, a bold font is bold, a coloured fill is a colour. Lines are rebuilt from where the glyphs stand (a wide
   gap is a tab, as between choices on one line); a line that runs to the margin and goes on below is one paragraph.
   No library: objects, compressed streams (inflate.ts), fonts and their Unicode maps are read here. A scanned PDF (only
   pictures) has no text to read, and says so. */
import { win1252, type Para, type Seg } from './exam';
import { inflateSync } from './inflate';

class Name { constructor(public n: string) {} }
class Ref { constructor(public num: number) {} }
class Op { constructor(public op: string) {} }
type Dict = Map<string, Obj>;
class Stream { constructor(public dict: Dict, public raw: Uint8Array) {} }
type Obj = null | boolean | number | Uint8Array | Name | Ref | Op | Dict | Stream | Obj[];

const WS = new Uint8Array(256); [0, 9, 10, 12, 13, 32].forEach(c => (WS[c] = 1));
const DL = new Uint8Array(256); [...'()<>[]{}/%'].forEach(c => (DL[c.charCodeAt(0)] = 1));
const hexv = (c: number) => (c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1);
const latin = (b: Uint8Array, from: number, to: number) => { let s = ''; for (let i = from; i < to; i++) s += String.fromCharCode(b[i]); return s; };

class Lex {
  constructor(public b: Uint8Array, public i = 0, public refs = true, public end = b.length) {}
  skip() {
    const b = this.b;
    while (this.i < this.end) {
      const c = b[this.i];
      if (WS[c]) this.i++;
      else if (c === 37) while (this.i < this.end && b[this.i] !== 10 && b[this.i] !== 13) this.i++;
      else break;
    }
  }
  /** an object, with "12 0 R" read as a reference */
  value(): Obj | undefined {
    const v = this.read();
    if (this.refs && typeof v === 'number' && Number.isInteger(v) && v >= 0) {
      const at = this.i; const g = this.read();
      if (typeof g === 'number' && Number.isInteger(g)) { const r = this.read(); if (r instanceof Op && r.op === 'R') return new Ref(v); }
      this.i = at;
    }
    return v;
  }
  read(): Obj | undefined {
    this.skip(); const b = this.b; if (this.i >= this.end) return undefined;
    const c = b[this.i];
    if (c === 47) { // /Name
      let j = ++this.i; let s = '';
      while (j < this.end && !WS[b[j]] && !DL[b[j]]) {
        if (b[j] === 35 && hexv(b[j + 1]) >= 0 && hexv(b[j + 2]) >= 0) { s += String.fromCharCode(hexv(b[j + 1]) * 16 + hexv(b[j + 2])); j += 3; } else s += String.fromCharCode(b[j++]);
      }
      this.i = j; return new Name(s);
    }
    if (c === 40) return this.lit();
    if (c === 60) { if (b[this.i + 1] === 60) { this.i += 2; return this.dict(); } return this.hex(); }
    if (c === 62 && b[this.i + 1] === 62) { this.i += 2; return new Op('>>'); }
    if (c === 91) { this.i++; const a: Obj[] = []; for (;;) { const v = this.value(); if (v === undefined || (v instanceof Op && v.op === ']')) return a; a.push(v); } }
    if (c === 93 || c === 123 || c === 125 || c === 41 || c === 62) { this.i++; return new Op(String.fromCharCode(c)); }
    let j = this.i; while (j < this.end && !WS[b[j]] && !DL[b[j]]) j++;
    const tok = latin(b, this.i, j); this.i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) return parseFloat(tok);
    if (tok === 'true') return true; if (tok === 'false') return false; if (tok === 'null') return null;
    return new Op(tok);
  }
  dict(): Dict {
    const d: Dict = new Map();
    for (;;) {
      const k = this.read(); if (k === undefined || (k instanceof Op && k.op === '>>')) return d;
      if (!(k instanceof Name)) continue;
      const v = this.value(); if (v === undefined) return d; if (v instanceof Op && v.op === '>>') return d;
      d.set(k.n, v);
    }
  }
  lit(): Uint8Array {
    const b = this.b; let i = this.i + 1, depth = 1; const out: number[] = [];
    while (i < this.end) {
      const c = b[i++];
      if (c === 92) {
        const d = b[i++];
        if (d === 110) out.push(10); else if (d === 114) out.push(13); else if (d === 116) out.push(9); else if (d === 98) out.push(8); else if (d === 102) out.push(12);
        else if (d === 13) { if (b[i] === 10) i++; } else if (d === 10) { /* a line that goes on */ }
        else if (d >= 48 && d <= 55) { let v = d - 48; for (let k = 0; k < 2 && b[i] >= 48 && b[i] <= 55; k++) v = v * 8 + b[i++] - 48; out.push(v & 255); }
        else out.push(d);
      } else if (c === 40) { depth++; out.push(c); } else if (c === 41) { if (--depth === 0) break; out.push(c); } else out.push(c);
    }
    this.i = i; return new Uint8Array(out);
  }
  hex(): Uint8Array {
    const b = this.b; let i = this.i + 1, hi = -1; const out: number[] = [];
    while (i < this.end && b[i] !== 62) { const h = hexv(b[i++]); if (h < 0) continue; if (hi < 0) hi = h; else { out.push(hi * 16 + h); hi = -1; } }
    if (hi >= 0) out.push(hi * 16);
    this.i = i + 1; return new Uint8Array(out);
  }
}

/* ---------- streams ---------- */
/** Compressed streams are read by inflate.ts, the same on every phone and computer. Only if that gets nothing out of
    one (a stream it cannot read) is the browser's own inflater tried, where there is one. */
async function inflate(d: Uint8Array): Promise<Uint8Array> {
  const out = inflateSync(d);
  if (out.length || typeof DecompressionStream === 'undefined') return out;
  try { return await inflateStream(d); } catch { return out; }
}
/** The browser's inflater gives back nothing at all when anything follows the end of the compressed data (a line break
    before "endstream" is enough), so the data is fed in pieces and read as it comes, and the last piece is small: only
    what comes out of it can be lost. If nothing came out, the line breaks at the end are left off and it is tried
    again, then as raw deflate (no zlib header). */
async function inflateStream(d: Uint8Array, raw = false, trimmed = false): Promise<Uint8Array> {
  const ds = new DecompressionStream(raw ? 'deflate-raw' : 'deflate');
  const w = ds.writable.getWriter();
  const feed = (async () => {
    const tail = Math.max(0, d.length - 64);
    for (let at = 0; at < tail; at += 32768) await w.write(d.slice(at, Math.min(tail, at + 32768)));
    await w.write(d.slice(tail)); await w.close();
  })().catch(() => {});
  const r = ds.readable.getReader(); const parts: Uint8Array[] = []; let n = 0;
  try { for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; } } catch { /* junk after the end, or a cut stream: keep what came out */ }
  await feed;
  if (!n) {
    let e = d.length; while (e > 0 && WS[d[e - 1]]) e--;
    if (!trimmed && e < d.length) return inflateStream(d.subarray(0, e), raw, true);
    if (!raw) return inflateStream(d, true);
  }
  const out = new Uint8Array(n); let at = 0; parts.forEach(p => { out.set(p, at); at += p.length; }); return out;
}
function unpredict(d: Uint8Array, p: Obj): Uint8Array {
  if (!(p instanceof Map)) return d;
  const pred = (p.get('Predictor') as number) || 1; if (pred < 10) return d;
  const colors = (p.get('Colors') as number) || 1, bpc = (p.get('BitsPerComponent') as number) || 8, cols = (p.get('Columns') as number) || 1;
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8)), row = Math.ceil((cols * colors * bpc) / 8);
  const out = new Uint8Array(Math.floor(d.length / (row + 1)) * row); const prev = new Uint8Array(row);
  for (let r = 0, i = 0; i + row < d.length + 1 && r * row < out.length; r++) {
    const t = d[i++]; const cur = out.subarray(r * row, r * row + row);
    for (let k = 0; k < row; k++) {
      const x = d[i++] ?? 0, a = k >= bpp ? cur[k - bpp] : 0, up = prev[k], c = k >= bpp ? prev[k - bpp] : 0;
      cur[k] = t === 1 ? x + a : t === 2 ? x + up : t === 3 ? x + ((a + up) >> 1) : t === 4 ? x + paeth(a, up, c) : x;
    }
    prev.set(cur);
  }
  return out;
}
function paeth(a: number, b: number, c: number) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
function a85(d: Uint8Array): Uint8Array {
  const out: number[] = []; let t = 0, n = 0;
  for (const c of d) {
    if (c === 126) break; if (WS[c]) continue;
    if (c === 122 && n === 0) { out.push(0, 0, 0, 0); continue; }
    t = t * 85 + (c - 33); if (++n === 5) { out.push((t >>> 24) & 255, (t >>> 16) & 255, (t >>> 8) & 255, t & 255); t = 0; n = 0; }
  }
  if (n) { for (let k = n; k < 5; k++) t = t * 85 + 84; for (let k = 0; k < n - 1; k++) out.push((t >>> (24 - 8 * k)) & 255); }
  return new Uint8Array(out);
}
function ahx(d: Uint8Array): Uint8Array { const l = new Lex(new Uint8Array([60, ...d, 62])); return l.hex(); }

/* ---------- fonts ---------- */
const GLYPH: Record<string, string> = {
  space: ' ', period: '.', comma: ',', colon: ':', semicolon: ';', hyphen: '-', minus: '-', parenleft: '(', parenright: ')', bracketleft: '[',
  bracketright: ']', slash: '/', question: '?', exclam: '!', quotesingle: "'", quotedbl: '"', quoteright: '’', quoteleft: '‘', quotedblleft: '“',
  quotedblright: '”', endash: '–', emdash: '—', bullet: '•', asterisk: '*', ampersand: '&', percent: '%', dollar: '$', numbersign: '#', at: '@', plus: '+',
  equal: '=', less: '<', greater: '>', underscore: '_', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
  eight: '8', nine: '9', ellipsis: '…', degree: '°', fi: 'fi', fl: 'fl', ff: 'ff', check: '✓', checkmark: '✓', nbspace: ' ', periodcentered: '·',
};
function glyphText(n: string): string {
  if (GLYPH[n] !== undefined) return GLYPH[n];
  if (n.length === 1) return n;
  let m = /^uni([0-9A-F]{4})/i.exec(n); if (m) return String.fromCharCode(parseInt(m[1], 16));
  m = /^u([0-9A-F]{4,6})$/i.exec(n); if (m) return String.fromCodePoint(parseInt(m[1], 16));
  const base = n.split(/[._]/)[0]; return base !== n ? glyphText(base) : '';
}
/** How wide a letter is in an ordinary print font (Helvetica's widths, in thousandths of its size), for a font that does
    not say, or says something the page itself contradicts. */
const STD = new Map<string, number>(); ([[222, "ijl'|‘’"], [278, ' .,:;!/\\[]ftI·'], [333, '-()r`"“”'], [500, 'cksvxyzJ'], [584, '+=<>~'], [611, 'FTZ'], [667, 'ABEKPSVXY&'], [722, 'CDHNRUw'], [778, 'GOQ'], [833, 'mM'], [889, '%'], [944, 'W'], [1000, '—…']] as [number, string][])
  .forEach(([w, l]) => { for (const c of l) STD.set(c, w); });
const stdWidth = (ch: string) => STD.get(ch[0]) ?? 556;
interface Font { two: boolean; map: Map<number, string> | null; enc: (string | undefined)[] | null; width: (c: number) => number; bold: boolean; scale: number }
function cmap(data: Uint8Array): Map<number, string> {
  const m = new Map<number, string>(); const l = new Lex(data, 0, false);
  const u16 = (b: Uint8Array) => { let s = ''; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]); return s; };
  const num = (b: Uint8Array) => b.reduce((v, x) => v * 256 + x, 0);
  let mode = ''; const args: Obj[] = [];
  for (;;) {
    const v = l.read(); if (v === undefined) break;
    if (v instanceof Op) {
      if (v.op === 'beginbfchar' || v.op === 'beginbfrange') mode = v.op;
      else if (v.op === 'endbfchar' || v.op === 'endbfrange') mode = '';
      args.length = 0; continue;
    }
    if (mode === 'beginbfchar') { args.push(v); if (args.length === 2) { const [s, d] = args as Uint8Array[]; if (s instanceof Uint8Array && d instanceof Uint8Array) m.set(num(s), u16(d)); args.length = 0; } }
    else if (mode === 'beginbfrange') {
      args.push(v);
      if (args.length === 3) {
        const [lo, hi, d] = args; args.length = 0;
        if (!(lo instanceof Uint8Array) || !(hi instanceof Uint8Array)) continue;
        const a = num(lo), z = Math.min(num(hi), a + 65535);
        if (d instanceof Uint8Array) { const s = u16(d); for (let c = a; c <= z; c++) m.set(c, s.slice(0, -1) + String.fromCharCode(s.charCodeAt(s.length - 1) + (c - a))); }
        else if (Array.isArray(d)) d.forEach((x, k) => { if (x instanceof Uint8Array) m.set(a + k, u16(x)); });
      }
    }
  }
  return m;
}

/* ---------- reading the file ---------- */
type Box = { x0: number; y0: number; x1: number; y1: number; c: number[]; stroke: boolean };
type Glyph = { ch: string; x0: number; x1: number; y: number; s: number; b: boolean; color: boolean; f: Font };
type M6 = [number, number, number, number, number, number];
const mul = (A: M6, B: M6): M6 => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[4] * B[0] + A[5] * B[2] + B[4], A[4] * B[1] + A[5] * B[3] + B[5]];
const at = (M: M6, x: number, y: number): [number, number] => [x * M[0] + y * M[2] + M[4], x * M[1] + y * M[3] + M[5]];
const ID: M6 = [1, 0, 0, 1, 0, 0];
const isDark = (c: number[]) => Math.max(...c) < 0.35 || (Math.max(...c) - Math.min(...c) < 0.12 && Math.max(...c) < 0.6); // black or a dark grey
const isWhite = (c: number[]) => Math.min(...c) > 0.92;

export async function pdfParas(b: Uint8Array): Promise<Para[]> {
  const text = latin(b, 0, b.length);
  const objs = new Map<number, Obj>();
  const re = /(\d+)\s+\d+\s+obj\b/g; let m: RegExpExecArray | null; let skipTo = 0;
  while ((m = re.exec(text))) {
    if (m.index < skipTo) continue;
    const l = new Lex(b, m.index + m[0].length);
    let v: Obj | undefined; try { v = l.value(); } catch { continue; }
    if (v instanceof Map) {
      l.skip();
      if (text.startsWith('stream', l.i)) {
        let s = l.i + 6; if (b[s] === 13) s++; if (b[s] === 10) s++;
        const len = v.get('Length'); let e = typeof len === 'number' ? s + len : -1;
        if (e < s || e > b.length || !/^\s*endstream/.test(text.slice(e, e + 24))) {
          e = text.indexOf('endstream', s); if (e < 0) e = b.length;
          if (b[e - 1] === 10) e--; if (b[e - 1] === 13) e--;
        }
        v = new Stream(v, b.subarray(s, e)); skipTo = e; re.lastIndex = e;
      }
    }
    objs.set(+m[1], v ?? null);
  }
  const R = (o: Obj | undefined): Obj => { let k = 0; while (o instanceof Ref && k++ < 32) o = objs.get(o.num); return o ?? null; };
  const D = (o: Obj | undefined): Dict => { const r = R(o); return r instanceof Map ? r : r instanceof Stream ? r.dict : new Map(); };
  const N = (o: Obj | undefined) => { const r = R(o); return r instanceof Name ? r.n : ''; };
  const decode = async (s: Stream): Promise<Uint8Array> => {
    let d = s.raw; const f = R(s.dict.get('Filter')); const fs = Array.isArray(f) ? f : f ? [f] : [];
    // a length given as a reference to another object is only known now: the stream was cut at "endstream", with the
    // line break before it, which an inflater takes for junk
    const len = R(s.dict.get('Length'));
    if (typeof len === 'number' && len > 0 && len < d.length && d.subarray(len).every(c => WS[c] === 1)) d = d.subarray(0, len);
    const p = R(s.dict.get('DecodeParms')); const ps = Array.isArray(p) ? p : [p];
    for (let k = 0; k < fs.length; k++) {
      const n = N(fs[k]);
      if (n === 'FlateDecode' || n === 'Fl') d = unpredict(await inflate(d), R(ps[k]));
      else if (n === 'ASCII85Decode' || n === 'A85') d = a85(d);
      else if (n === 'ASCIIHexDecode' || n === 'AHx') d = ahx(d);
      else return new Uint8Array(0); // pictures (and the rare LZW) carry no text an exam needs
    }
    return d;
  };
  // objects packed into object streams
  for (const v of [...objs.values()]) {
    if (!(v instanceof Stream) || N(v.dict.get('Type')) !== 'ObjStm') continue;
    const d = await decode(v); const l = new Lex(d); const n = (v.dict.get('N') as number) || 0, first = (v.dict.get('First') as number) || 0;
    const nums: [number, number][] = []; for (let k = 0; k < n; k++) nums.push([l.read() as number, l.read() as number]);
    for (const [num, off] of nums) { if (objs.has(num)) continue; const o = new Lex(d, first + off); try { objs.set(num, o.value() ?? null); } catch { /* a damaged object */ } }
  }
  const trailers = [...objs.values()].filter((v): v is Stream => v instanceof Stream && N(v.dict.get('Type')) === 'XRef').map(s => s.dict);
  const ti = text.lastIndexOf('trailer'); if (ti >= 0) { const l = new Lex(b, ti + 7); const t = l.value(); if (t instanceof Map) trailers.push(t); }
  if (trailers.some(t => t.has('Encrypt'))) throw new Error('This PDF is locked with a password. Open the Word file it was made from, or save the PDF again without the lock.');
  let root = trailers.map(t => D(t.get('Root'))).find(d => d.size) || [...objs.values()].map(D).find(d => N(d.get('Type')) === 'Catalog');
  if (!root) throw new Error('This PDF is damaged.');

  // pages, in order, with their inherited resources
  const pages: { d: Dict; res: Dict; w: number }[] = [];
  const walk = (node: Dict, res: Dict | null, box: Obj, depth: number) => {
    if (depth > 30) return;
    const r = node.has('Resources') ? D(node.get('Resources')) : res; const mb = node.has('MediaBox') ? R(node.get('MediaBox')) : box;
    const kids = R(node.get('Kids'));
    if (Array.isArray(kids)) kids.forEach(k => walk(D(k), r, mb, depth + 1));
    else if (N(node.get('Type')) === 'Page' || node.has('Contents')) pages.push({ d: node, res: r || new Map(), w: Array.isArray(mb) ? Math.abs((R(mb[2]) as number) - (R(mb[0]) as number)) : 612 });
  };
  walk(D(root.get('Pages')), null, null, 0);

  const fonts = new Map<Obj, Font>();
  const fontOf = async (ref: Obj): Promise<Font> => {
    const key = ref instanceof Ref ? ref.num : ref; if (fonts.has(key)) return fonts.get(key)!;
    const f = D(ref); const sub = N(f.get('Subtype')); const two = sub === 'Type0';
    const desc = two ? D((R(f.get('DescendantFonts')) as Obj[] | null)?.[0]) : f;
    const fd = D(desc.get('FontDescriptor'));
    const base = N(f.get('BaseFont')).replace(/^[A-Z]{6}\+/, '');
    const bold = /bold|black|heavy|semibold|demi/i.test(base) || ((R(fd.get('FontWeight')) as number) || 0) >= 600 || !!(((R(fd.get('Flags')) as number) || 0) & (1 << 18));
    const tu = R(f.get('ToUnicode')); const map = tu instanceof Stream ? cmap(await decode(tu)) : null;
    let enc: (string | undefined)[] | null = null;
    if (!two) {
      enc = []; for (let c = 0; c < 256; c++) enc[c] = win1252([c]);
      const e = R(f.get('Encoding'));
      if (e instanceof Map) { let c = 0; const diff = R(e.get('Differences')); if (Array.isArray(diff)) diff.forEach(x => { const v = R(x); if (typeof v === 'number') c = v; else if (v instanceof Name) enc![c++] = glyphText(v.n); }); }
    }
    let width: (c: number) => number;
    if (two) {
      const W = R(desc.get('W')); const dw = (R(desc.get('DW')) as number) || 1000; const wm = new Map<number, number>();
      if (Array.isArray(W)) for (let i = 0; i < W.length;) {
        const c = R(W[i]) as number; const nx = R(W[i + 1]);
        if (Array.isArray(nx)) { nx.forEach((w, k) => wm.set(c + k, R(w) as number)); i += 2; }
        else { const c2 = Math.min(nx as number, c + 65535), w = R(W[i + 2]) as number; for (let k = c; k <= c2; k++) wm.set(k, w); i += 3; }
      }
      width = c => wm.get(c) ?? dw;
    } else {
      const fc = (R(f.get('FirstChar')) as number) || 0; const ws = R(f.get('Widths')); const miss = (R(fd.get('MissingWidth')) as number) || 500;
      // the standard fonts (Helvetica, Times, Courier) may leave their widths out: every reader is to know them
      const own = /courier|mono/i.test(base) ? () => 600 : (c: number) => stdWidth(map?.get(c) ?? enc?.[c] ?? '');
      width = Array.isArray(ws) ? c => { const w = R(ws[c - fc]); return typeof w === 'number' ? w : miss; } : own;
    }
    const fm = R(f.get('FontMatrix')); const scale = sub === 'Type3' && Array.isArray(fm) ? (R(fm[0]) as number) * 1000 : 1;
    const font = { two, map, enc, width, bold, scale }; fonts.set(key, font); return font;
  };

  const paras: Para[] = [];
  let glyphCount = 0;
  for (const pg of pages) {
    const glyphs: Glyph[] = []; const boxes: Box[] = [];
    const run = async (data: Uint8Array, res: Dict, ctm0: M6, depth: number) => {
      const l = new Lex(data, 0, false); const args: Obj[] = [];
      type GS = { ctm: M6; fill: number[]; stroke: number[]; lw: number; font: Font | null; size: number; tc: number; tw: number; th: number; tl: number; rise: number; mode: number };
      let gs: GS = { ctm: ctm0, fill: [0, 0, 0], stroke: [0, 0, 0], lw: 1, font: null, size: 0, tc: 0, tw: 0, th: 1, tl: 0, rise: 0, mode: 0 };
      const stack: GS[] = []; let tm: M6 = ID, tlm: M6 = ID; let path: [number, number][][] = []; let rects: [number, number, number, number][] = [];
      const col = (a: Obj[]): number[] => { const v = a.filter((x): x is number => typeof x === 'number'); return v.length === 1 ? [v[0], v[0], v[0]] : v.length === 3 ? v : v.length === 4 ? [(1 - v[0]) * (1 - v[3]), (1 - v[1]) * (1 - v[3]), (1 - v[2]) * (1 - v[3])] : [0, 0, 0]; };
      const show = (s: Uint8Array) => {
        const f = gs.font; if (!f) return;
        for (let i = 0; i < s.length;) {
          const code = f.two ? (s[i] << 8) | (s[i + 1] ?? 0) : s[i]; i += f.two ? 2 : 1;
          const ch = f.map?.get(code) ?? (f.enc ? f.enc[code] : undefined) ?? '';
          const w = (f.width(code) * f.scale) / 1000;
          const M = mul(tm, gs.ctm); const sz = gs.size * Math.hypot(M[2], M[3]);
          if (ch && Math.abs(M[1]) <= Math.abs(M[0]) * 0.2) { // upright text only
            const [x0, y] = at(M, 0, gs.rise); const [x1] = at(M, w * gs.size * gs.th, gs.rise);
            glyphs.push({ ch, x0: Math.min(x0, x1), x1: Math.max(x0, x1), y, s: Math.abs(sz) || 1, b: f.bold || gs.mode === 2 || gs.mode === 1, color: !isDark(gs.fill) && !isWhite(gs.fill), f });
          }
          const tx = (w * gs.size + gs.tc + (!f.two && code === 32 ? gs.tw : 0)) * gs.th;
          tm = mul([1, 0, 0, 1, tx, 0], tm);
        }
      };
      const paint = (fill: boolean, stroke: boolean) => {
        const c = fill ? gs.fill : gs.stroke;
        const add = (pts: [number, number][]) => {
          if (pts.length < 2) return; const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
          boxes.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), c, stroke: !fill });
        };
        if (fill || stroke) {
          rects.forEach(([x, y, w, h]) => add([at(gs.ctm, x, y), at(gs.ctm, x + w, y), at(gs.ctm, x, y + h), at(gs.ctm, x + w, y + h)]));
          if (fill) path.forEach(sp => { if (sp.length >= 4 && sp.length <= 6) add(sp); });
          else path.forEach(sp => { for (let k = 1; k < sp.length; k++) if (Math.abs(sp[k][1] - sp[k - 1][1]) < 0.5) { const lw = gs.lw * Math.hypot(gs.ctm[2], gs.ctm[3]); add([[sp[k - 1][0], sp[k][1] - lw / 2], [sp[k][0], sp[k][1] + lw / 2]]); } });
        }
        path = []; rects = [];
      };
      for (;;) {
        const v = l.read(); if (v === undefined) break;
        if (!(v instanceof Op)) { args.push(v); continue; }
        const a = args; const n = (k: number) => (typeof a[k] === 'number' ? (a[k] as number) : 0);
        switch (v.op) {
          case 'q': stack.push({ ...gs }); break;
          case 'Q': gs = stack.pop() || gs; break;
          case 'cm': gs.ctm = mul([n(0), n(1), n(2), n(3), n(4), n(5)], gs.ctm); break;
          case 'w': gs.lw = n(0); break;
          case 'g': case 'rg': case 'k': case 'sc': case 'scn': gs.fill = col(a); break;
          case 'G': case 'RG': case 'K': case 'SC': case 'SCN': gs.stroke = col(a); break;
          case 'cs': gs.fill = [0, 0, 0]; break;
          case 'CS': gs.stroke = [0, 0, 0]; break;
          case 're': rects.push([n(0), n(1), n(2), n(3)]); break;
          case 'm': path.push([at(gs.ctm, n(0), n(1))]); break;
          case 'l': path[path.length - 1]?.push(at(gs.ctm, n(0), n(1))); break;
          case 'c': path[path.length - 1]?.push(at(gs.ctm, n(4), n(5))); break;
          case 'v': case 'y': path[path.length - 1]?.push(at(gs.ctm, n(2), n(3))); break;
          case 'f': case 'F': case 'f*': paint(true, false); break;
          case 'B': case 'B*': case 'b': case 'b*': paint(true, true); break;
          case 'S': case 's': paint(false, true); break;
          case 'n': path = []; rects = []; break;
          case 'BT': tm = ID; tlm = ID; break;
          case 'Tc': gs.tc = n(0); break;
          case 'Tw': gs.tw = n(0); break;
          case 'Tz': gs.th = n(0) / 100; break;
          case 'TL': gs.tl = n(0); break;
          case 'Ts': gs.rise = n(0); break;
          case 'Tr': gs.mode = n(0); break;
          case 'Tf': { const fr = D(res.get('Font')).get(a[0] instanceof Name ? a[0].n : ''); gs.font = fr ? await fontOf(fr) : null; gs.size = n(1); break; }
          case 'Td': tlm = mul([1, 0, 0, 1, n(0), n(1)], tlm); tm = tlm; break;
          case 'TD': gs.tl = -n(1); tlm = mul([1, 0, 0, 1, n(0), n(1)], tlm); tm = tlm; break;
          case 'Tm': tlm = [n(0), n(1), n(2), n(3), n(4), n(5)]; tm = tlm; break;
          case 'T*': tlm = mul([1, 0, 0, 1, 0, -gs.tl], tlm); tm = tlm; break;
          case 'Tj': if (a[0] instanceof Uint8Array) show(a[0]); break;
          case "'": tlm = mul([1, 0, 0, 1, 0, -gs.tl], tlm); tm = tlm; if (a[0] instanceof Uint8Array) show(a[0]); break;
          case '"': gs.tw = n(0); gs.tc = n(1); tlm = mul([1, 0, 0, 1, 0, -gs.tl], tlm); tm = tlm; if (a[2] instanceof Uint8Array) show(a[2]); break;
          case 'TJ': if (Array.isArray(a[0])) for (const x of a[0]) { if (x instanceof Uint8Array) show(x); else if (typeof x === 'number') tm = mul([1, 0, 0, 1, (-x / 1000) * gs.size * gs.th, 0], tm); } break;
          case 'Do': {
            const xo = R(D(res.get('XObject')).get(a[0] instanceof Name ? a[0].n : ''));
            if (xo instanceof Stream && N(xo.dict.get('Subtype')) === 'Form' && depth < 6) {
              const mx = R(xo.dict.get('Matrix')); const M: M6 = Array.isArray(mx) && mx.length === 6 ? (mx.map(x => R(x) as number) as M6) : ID;
              const saved = { ...gs }; await run(await decode(xo), xo.dict.has('Resources') ? D(xo.dict.get('Resources')) : res, mul(M, gs.ctm), depth + 1); gs = saved;
            }
            break;
          }
          case 'ID': { // an inline picture: its bytes run to EI
            let i = l.i + 1; while (i < data.length - 2 && !(WS[data[i]] && data[i + 1] === 69 && data[i + 2] === 73 && (i + 3 >= data.length || WS[data[i + 3]]))) i++;
            l.i = i + 3; break;
          }
        }
        args.length = 0;
      }
    };
    const c = R(pg.d.get('Contents')); const parts = Array.isArray(c) ? c.map(R) : [c];
    const chunks = await Promise.all(parts.filter((p): p is Stream => p instanceof Stream).map(decode));
    const all = new Uint8Array(chunks.reduce((s, x) => s + x.length + 1, 0)); let o = 0; chunks.forEach(x => { all.set(x, o); o += x.length; all[o++] = 10; });
    try { await run(all, pg.res, ID, 0); } catch { /* a damaged page: keep what was read */ }
    glyphCount += glyphs.length;
    paras.push(...linesOf(glyphs, boxes, pg.w));
  }
  if (!glyphCount) throw new Error('This PDF has no text in it, only pictures (a scan?). Open the Word file it was made from.');
  return paras;
}

/* ---------- glyphs → lines → paragraphs ---------- */
const NONE = { hl: false, b: false, u: false, color: false, strike: false };
const START = /^\s*(?:\(?\d{1,3}\s*[.)]|\(?[A-Ha-h]\s?[.)]\s|\(?[A-H][.)](?=[A-Z0-9(](?!\.))|(?:[Pp](?:ART|art)|[Tt](?:EST|est)|[Ss](?:ECTION|ection))\b|[IVXivx]{1,4}\s*[.)])/;
/** Letters as wide as the page shows them to be. Some programs place the letters of one font where a narrower one's would
    stand (an exam set in Arial Narrow, saved on a phone that has no Arial Narrow), and some state widths that are plain
    wrong. Taken at their word, the letters overlap, eat up the gaps between words, and miss the highlighter behind them.
    So each font's widths are held against the steps from letter to letter: when they agree but for a scale, that scale is
    used; when they do not agree at all, ordinary widths are tried the same way. A font that is right is left alone. */
function refit(lines: { gs: Glyph[] }[]) {
  const steps = new Map<Font, [Glyph, number][]>();
  for (const L of lines) for (let i = 1; i < L.gs.length; i++) {
    const a = L.gs[i - 1], b = L.gs[i], d = b.x0 - a.x0;
    if (a.f !== b.f || d <= 0 || a.x1 <= a.x0 || /\s/.test(a.ch + b.ch)) continue;
    const l = steps.get(a.f); if (l) l.push([a, d]); else steps.set(a.f, [[a, d]]);
  }
  const fit = (l: [Glyph, number][], w: (g: Glyph) => number) => {
    const r = l.map(([g, d]) => d / w(g)).sort((a, b) => a - b), q = (p: number) => r[Math.floor(p * (r.length - 1))];
    return { k: q(0.45), spread: (q(0.7) - q(0.15)) / q(0.45) }; // the steps over a gap between words are the top of the list
  };
  const std = (g: Glyph) => (stdWidth(g.ch) * g.s) / 1000;
  const right = new Map<Font, (g: Glyph) => number>();
  steps.forEach((l, f) => {
    if (l.length < 20) return;
    const own = fit(l, g => g.x1 - g.x0);
    if (own.spread < 0.12) { if (own.k < 0.97) right.set(f, g => (g.x1 - g.x0) * Math.max(0.4, own.k)); return; }
    const usual = fit(l, std);
    if (usual.spread < 0.6 * own.spread) right.set(f, g => std(g) * usual.k);
  });
  if (right.size) for (const L of lines) for (const g of L.gs) { const w = right.get(g.f); if (w) g.x1 = g.x0 + w(g); }
}
function linesOf(glyphs: Glyph[], boxes: Box[], pageW: number): Para[] {
  // lines in the order the page draws them (a two-column page keeps its columns apart), each read left to right
  const lines: { y: number; s: number; gs: Glyph[] }[] = [];
  for (const g of glyphs) {
    const L = lines[lines.length - 1];
    if (L && Math.abs(L.y - g.y) <= 0.3 * Math.max(L.s, g.s)) { L.gs.push(g); if (!/\s/.test(g.ch)) L.s = Math.max(L.s, g.s); }
    else lines.push({ y: g.y, s: g.s, gs: [g] });
  }
  refit(lines);
  const out: { para: Para; y: number; s: number; x1: number }[] = [];
  const right = Math.max(0, ...lines.filter(l => l.gs.length > 25).map(l => Math.max(...l.gs.map(g => g.x1))));
  for (const L of lines) {
    const gs = L.gs.slice().sort((a, b) => a.x0 - b.x0); const s = L.s;
    const looks = gs.map(g => {
      // just inside the letter's left edge: where it starts is always right, how wide it is may not be
      const cx = g.x0 + Math.min((g.x1 - g.x0) / 2, 0.15 * g.s), cy = g.y + 0.3 * g.s;
      let hl = false, u = false, strike = false;
      for (const bx of boxes) {
        if (cx < bx.x0 - 0.2 || cx > bx.x1 + 0.2) continue;
        const h = bx.y1 - bx.y0, mid = (bx.y0 + bx.y1) / 2;
        if (h <= 0.16 * g.s && bx.x1 - bx.x0 < 0.7 * pageW) {
          if (mid >= g.y - 0.3 * g.s && mid <= g.y - 0.01 * g.s) u = true;
          else if (mid >= g.y + 0.15 * g.s && mid <= g.y + 0.45 * g.s && !isWhite(bx.c)) strike = true;
        } else if (!bx.stroke && h < 3 * g.s && bx.x1 - bx.x0 < 0.9 * pageW && bx.y0 <= cy && cy <= bx.y1 && !isWhite(bx.c) && Math.max(...bx.c) > 0.35) hl = true;
      }
      return { hl, u, strike, b: g.b, color: g.color };
    });
    const segs: Seg[] = []; let prev: Glyph | null = null; let prevLook = NONE;
    const add = (text: string, look: typeof NONE) => {
      const last = segs[segs.length - 1];
      if (last && last.hl === look.hl && last.b === look.b && last.u === look.u && last.color === look.color && last.strike === look.strike) last.text += text;
      else segs.push({ text, ...look });
    };
    gs.forEach((g, i) => {
      if (prev && g.ch === prev.ch && Math.abs(g.x0 - prev.x0) < Math.min(0.15 * g.s, 0.5 * (prev.x1 - prev.x0))) return; // drawn twice (a fake bold, or a shadow)
      if (prev && !/\s$/.test(prev.ch) && !/^\s/.test(g.ch)) {
        const gap = g.x0 - prev.x1; const same = JSON.stringify(prevLook) === JSON.stringify(looks[i]);
        if (gap > 0.9 * s) add('\t', NONE); else if (gap > 0.15 * s) add(' ', same ? looks[i] : NONE);
      }
      add(g.ch, looks[i]); prev = g; prevLook = looks[i];
    });
    const text = segs.map(x => x.text).join('');
    if (!text.trim()) continue;
    const x1 = Math.max(...gs.map(g => g.x1));
    // a line that ran to the margin goes on in this one: the same paragraph (a long question or choice)
    const last = out[out.length - 1];
    if (last && right > 0 && last.x1 >= right - 4 * s && last.y - L.y > 0.5 * s && last.y - L.y < 1.9 * s && !START.test(text)) {
      last.para.segs.push({ text: ' ', ...NONE }, ...segs); last.para.text += ' ' + text; last.y = L.y; last.x1 = x1; continue;
    }
    out.push({ para: { segs, text, table: false }, y: L.y, s, x1 });
  }
  return out.map(o => o.para);
}
