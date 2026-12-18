/* Old Word files (.doc and .dot, Word 97 to 2003, still what many schools' templates are): the text with the look of each
   run (bold, underline, highlight or shading, colour) and Word's own list numbering, read straight from the binary file
   (MS-CFB for the container, MS-DOC for the document in it). Only what an exam needs is read: no pictures, headers,
   footnotes or text boxes. */
import { fmtNum, win1252, type Para, type Seg } from './exam';

/* ---------- the container: a little FAT file system ---------- */
function streams(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u32 = (o: number) => v.getUint32(o, true);
  const ss = 1 << v.getUint16(0x1e, true), mss = 1 << v.getUint16(0x20, true);
  const sector = (s: number) => 512 + s * ss; // sector s starts after the 512-byte header (a 4096-byte sector file pads it)
  const difat: number[] = []; for (let i = 0; i < 109; i++) difat.push(u32(0x4c + i * 4));
  for (let s = u32(0x44), k = 0; s < 0xfffffffa && k < 1e5; k++) {
    const o = sector(s); for (let i = 0; i < ss / 4 - 1; i++) difat.push(u32(o + i * 4)); s = u32(o + ss - 4);
  }
  const fat: number[] = [];
  difat.filter(s => s < 0xfffffffa).forEach(s => { const o = sector(s); for (let i = 0; i < ss / 4 && o + i * 4 + 4 <= b.length; i++) fat.push(u32(o + i * 4)); });
  const chain = (start: number, table: number[]) => { const out: number[] = []; for (let s = start; s < 0xfffffffa && out.length < table.length + 1; s = table[s]) out.push(s); return out; };
  const read = (start: number, size: number) => {
    const out = new Uint8Array(size); let at = 0;
    for (const s of chain(start, fat)) { if (at >= size) break; const o = sector(s); const n = Math.min(ss, size - at); out.set(b.subarray(o, o + n), at); at += n; }
    return out;
  };
  // the directory: 128-byte entries
  const dirBytes = (() => { const c = chain(u32(0x30), fat); const out = new Uint8Array(c.length * ss); c.forEach((s, i) => out.set(b.subarray(sector(s), sector(s) + ss), i * ss)); return out; })();
  const dv = new DataView(dirBytes.buffer);
  const entries: { name: string; type: number; start: number; size: number }[] = [];
  for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
    const len = dv.getUint16(o + 64, true); let name = '';
    for (let i = 0; i < Math.max(0, len / 2 - 1); i++) name += String.fromCharCode(dv.getUint16(o + i * 2, true));
    entries.push({ name, type: dirBytes[o + 66], start: dv.getUint32(o + 116, true), size: dv.getUint32(o + 120, true) });
  }
  const root = entries.find(e => e.type === 5);
  const miniFat: number[] = []; { const mf = read(u32(0x3c), u32(0x40) * ss); const mv = new DataView(mf.buffer); for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(mv.getUint32(i, true)); }
  const ministream = root ? read(root.start, root.size) : new Uint8Array(0);
  const cutoff = u32(0x38) || 4096;
  return (name: string): Uint8Array | null => {
    const e = entries.find(x => x.type === 2 && x.name === name); if (!e) return null;
    if (e.size >= cutoff) return read(e.start, e.size);
    const out = new Uint8Array(e.size); let at = 0;
    for (const s of chain(e.start, miniFat)) { if (at >= e.size) break; const n = Math.min(mss, e.size - at); out.set(ministream.subarray(s * mss, s * mss + n), at); at += n; }
    return out;
  };
}

/* ---------- sprms: the formatting instructions in a run or paragraph ---------- */
function sprms(g: Uint8Array, from: number, to: number, f: (op: number, a: number, at: number) => void) {
  const v = new DataView(g.buffer, g.byteOffset, g.byteLength);
  let i = from;
  while (i + 2 <= to) {
    const op = v.getUint16(i, true); i += 2; const spra = op >> 13;
    let size = [1, 1, 2, 4, 2, 2, 0, 3][spra];
    if (spra === 6) { if (op === 0xd608) { size = v.getUint16(i, true) + 1; } else if (op === 0xc615 && g[i] === 255) { size = 1 + g[i + 1] * 4 + 1; size += g[i + size] * 3 + 1; } else size = g[i] + 1; }
    if (i + size > to) break;
    const a = spra === 6 ? 0 : size === 1 ? g[i] : size === 2 ? v.getUint16(i, true) : size === 3 ? v.getUint16(i, true) | (g[i + 2] << 16) : v.getUint32(i, true);
    f(op, a, i); i += size;
  }
}
const toggle = (a: number) => a === 1 || a === 0x81;
type Look = Omit<Seg, 'text'>;
const NONE: Look = { b: false, u: false, hl: false, color: false, strike: false };

export function docParas(file: Uint8Array): Para[] {
  const get = streams(file);
  const wd = get('WordDocument'); if (!wd) throw new Error('This is not a Word document.');
  const w = new DataView(wd.buffer, wd.byteOffset, wd.byteLength);
  if (w.getUint16(0, true) !== 0xa5ec) throw new Error('This is not a Word document.');
  const flags = w.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('This file is password-protected. Save a copy without the password first.');
  if (w.getUint16(2, true) < 0xc1) throw new Error('This file is from Word 6 or older. Save it as .docx in Word first.');
  const table = get(flags & 0x0200 ? '1Table' : '0Table'); if (!table) throw new Error('This Word file is damaged.');
  const t = new DataView(table.buffer, table.byteOffset, table.byteLength);

  // FIB: where things are
  const csw = w.getUint16(32, true); const lwAt = 34 + csw * 2; const cslw = w.getUint16(lwAt, true);
  const ccpText = w.getInt32(lwAt + 2 + 3 * 4, true);
  const fcAt = lwAt + 2 + cslw * 4 + 2;
  const fc = (k: number) => ({ fc: w.getUint32(fcAt + k * 8, true), lcb: w.getUint32(fcAt + k * 8 + 4, true) });

  // the text: a piece table maps character positions to bytes (8-bit cp1252 or UTF-16)
  const clx = fc(33); let p = clx.fc; const end = clx.fc + clx.lcb;
  while (p < end && table[p] === 1) p += 3 + t.getUint16(p + 1, true); // property runs before the piece table
  if (table[p] !== 2) throw new Error('This Word file is damaged.');
  const lcb = t.getUint32(p + 1, true); const n = (lcb - 4) / 12; const cps = p + 5, pcds = cps + (n + 1) * 4;
  const pieces: { cp: number; cpEnd: number; at: number; narrow: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const raw = t.getUint32(pcds + i * 8 + 2, true); const narrow = !!(raw & 0x40000000);
    pieces.push({ cp: t.getInt32(cps + i * 4, true), cpEnd: t.getInt32(cps + i * 4 + 4, true), at: narrow ? (raw & 0x3fffffff) / 2 : raw & 0x3fffffff, narrow });
  }

  // character runs (bold, underline, highlight, colour) by byte position in WordDocument
  const runs: { from: number; to: number; look: Look }[] = [];
  const chpx = fc(12);
  for (let k = 0, m = (chpx.lcb - 4) / 8; k < m; k++) {
    const pn = t.getUint32(chpx.fc + (m + 1) * 4 + k * 4, true) & 0x3fffff; const page = pn * 512; const crun = wd[page + 511];
    for (let r = 0; r < crun; r++) {
      const from = w.getUint32(page + r * 4, true), to = w.getUint32(page + r * 4 + 4, true); const off = wd[page + (crun + 1) * 4 + r] * 2;
      const look = { ...NONE };
      if (off) {
        const cb = wd[page + off];
        sprms(wd, page + off + 1, page + off + 1 + cb, (op, a, at) => {
          if (op === 0x0835) look.b = toggle(a);
          else if (op === 0x0837 || op === 0x2a53) look.strike = toggle(a);
          else if (op === 0x2a3e) look.u = a !== 0;
          else if (op === 0x2a0c) look.hl = a !== 0;
          else if (op === 0x2a42) look.color = a > 1 && a !== 8; // 0 auto, 1 black, 8 white
          else if (op === 0x6870) look.color = !(wd[at + 3] & 0xff) && Math.max(wd[at], wd[at + 1], wd[at + 2]) >= 90;
          else if (op === 0xca71) { const back = w.getUint32(at + 5, true); look.hl ||= back !== 0xff000000 && (back & 0xffffff) !== 0xffffff && (back & 0xffffff) !== 0; }
        });
      }
      runs.push({ from, to, look });
    }
  }
  runs.sort((a, b) => a.from - b.from);
  const lookAt = (pos: number) => { let lo = 0, hi = runs.length - 1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (runs[mid].to <= pos) lo = mid + 1; else if (runs[mid].from > pos) hi = mid - 1; else return runs[mid].look; } return NONE; };

  // paragraphs: list membership (ilfo, ilvl) and whether they are in a table, by byte position of their end mark
  const papx: { from: number; to: number; ilfo: number; ilvl: number; table: boolean }[] = [];
  const pap = fc(13);
  for (let k = 0, m = (pap.lcb - 4) / 8; k < m; k++) {
    const pn = t.getUint32(pap.fc + (m + 1) * 4 + k * 4, true) & 0x3fffff; const page = pn * 512; const cpara = wd[page + 511];
    for (let r = 0; r < cpara; r++) {
      const from = w.getUint32(page + r * 4, true), to = w.getUint32(page + r * 4 + 4, true);
      const off = wd[page + (cpara + 1) * 4 + r * 13] * 2; let ilfo = 0, ilvl = 0, inTable = false;
      if (off) {
        let cb = wd[page + off]; let at = page + off + 1; if (!cb) { cb = wd[at] * 2; at++; } else cb = cb * 2 - 1;
        sprms(wd, at + 2, at + cb, (op, a) => { if (op === 0x460b) ilfo = a; else if (op === 0x260a) ilvl = a; else if (op === 0x2416) inTable = a !== 0; });
      }
      papx.push({ from, to, ilfo, ilvl, table: inTable });
    }
  }
  papx.sort((a, b) => a.from - b.from);
  const papAt = (pos: number) => { let lo = 0, hi = papx.length - 1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (papx[mid].to <= pos) lo = mid + 1; else if (papx[mid].from > pos) hi = mid - 1; else return papx[mid]; } return null; };

  // lists: the number format and start of each level, and which list each list override (ilfo) points at
  const lvls = new Map<number, { fmt: string; start: number; restart: number }[]>();
  const lst = fc(73);
  if (lst.lcb) {
    const cLst = t.getUint16(lst.fc, true); let q = lst.fc + 2 + cLst * 28;
    for (let i = 0; i < cLst; i++) {
      const at = lst.fc + 2 + i * 28; const lsid = t.getInt32(at, true); const simple = table[at + 26] & 1;
      const levels: { fmt: string; start: number; restart: number }[] = [];
      for (let l = 0; l < (simple ? 1 : 9); l++) {
        const start = t.getInt32(q, true); const nfc = table[q + 4]; const cbChpx = table[q + 24], cbPapx = table[q + 25];
        const fmt = nfc === 0 || nfc === 22 ? 'decimal' : nfc === 1 ? 'upperRoman' : nfc === 2 ? 'lowerRoman' : nfc === 3 ? 'upperLetter' : nfc === 4 ? 'lowerLetter' : nfc === 23 ? 'bullet' : 'none';
        q += 28 + cbPapx + cbChpx; const cch = t.getUint16(q, true); q += 2 + cch * 2;
        levels.push({ fmt, start, restart: l });
      }
      lvls.set(lsid, levels);
    }
  }
  // list overrides: which list each points at, and the levels it restarts ("Restart at 1" makes a new override)
  const lfo = fc(74); const lfos: { lsid: number; starts: Map<number, number> }[] = [];
  if (lfo.lcb) {
    const m = t.getUint32(lfo.fc, true); let q = lfo.fc + 4 + m * 16;
    for (let i = 0; i < m; i++) lfos.push({ lsid: t.getInt32(lfo.fc + 4 + i * 16, true), starts: new Map() });
    for (let i = 0; i < m && q + 4 <= lfo.fc + lfo.lcb; i++) {
      const levels = table[lfo.fc + 4 + i * 16 + 12]; q += 4;
      for (let l = 0; l < levels; l++) {
        const start = t.getInt32(q, true); const bits = t.getUint32(q + 4, true); q += 8;
        if (bits & 0x10) lfos[i].starts.set(bits & 0xf, start);
        if (bits & 0x20) { const cbChpx = table[q + 24], cbPapx = table[q + 25]; q += 28 + cbPapx + cbChpx; q += 2 + t.getUint16(q, true) * 2; }
      }
    }
  }
  const counters = new Map<number, number[]>(); const seen = new Set<number>();

  // walk the main text, paragraph by paragraph
  const paras: Para[] = []; let segs: Seg[] = []; let field: number[] = []; // field nesting: 1 = in its code, 2 = in its result
  const add = (ch: string, look: Look) => {
    if (field.includes(1)) return;
    const last = segs[segs.length - 1];
    if (last && last.b === look.b && last.u === look.u && last.hl === look.hl && last.color === look.color && last.strike === look.strike) last.text += ch;
    else segs.push({ text: ch, ...look });
  };
  const endPara = (pos: number, cell: boolean) => {
    const pp = papAt(pos); let num: Para['num'];
    if (pp && pp.ilfo > 0 && pp.ilfo <= lfos.length) {
      const o = lfos[pp.ilfo - 1]; const lsid = o.lsid; const L = lvls.get(lsid)?.[pp.ilvl];
      if (L) {
        const c = counters.get(lsid) || []; counters.set(lsid, c);
        if (!seen.has(pp.ilfo)) { seen.add(pp.ilfo); if (o.starts.has(pp.ilvl)) c[pp.ilvl] = o.starts.get(pp.ilvl)! - 1; }
        c[pp.ilvl] = (c[pp.ilvl] ?? (L.start - 1)) + 1; c.length = pp.ilvl + 1;
        num = { label: fmtNum(c[pp.ilvl], L.fmt), fmt: L.fmt, level: pp.ilvl, abs: String(lsid) };
      }
    }
    paras.push({ segs, text: segs.map(s => s.text).join(''), table: cell || !!pp?.table, num }); segs = [];
  };
  for (const pc of pieces) {
    if (pc.cp >= ccpText) break;
    const last = Math.min(pc.cpEnd, ccpText);
    for (let cp = pc.cp; cp < last; cp++) {
      const pos = pc.narrow ? pc.at + (cp - pc.cp) : pc.at + (cp - pc.cp) * 2;
      const code = pc.narrow ? wd[pos] : w.getUint16(pos, true);
      const ch = pc.narrow ? win1252([code]) : String.fromCharCode(code);
      if (code === 0x13) { field.push(1); continue; }
      if (code === 0x14) { if (field.length) field[field.length - 1] = 2; continue; }
      if (code === 0x15) { field.pop(); continue; }
      if (code === 0x0d) { endPara(pos, false); continue; }
      if (code === 0x07) { endPara(pos, true); continue; }
      if (code === 0x0b) { add('\n', lookAt(pos)); continue; }
      if (code === 0x0c) { endPara(pos, false); continue; }
      if (code === 0x1e) { add('-', lookAt(pos)); continue; }
      if (code === 0x1f || code === 0x01 || code === 0x08 || code === 0x02 || code === 0x05) continue;
      add(code === 0xa0 ? ' ' : ch, lookAt(pos));
    }
  }
  if (segs.length) paras.push({ segs, text: segs.map(s => s.text).join(''), table: false });
  return paras;
}
