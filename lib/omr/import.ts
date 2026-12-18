/* Opens an exam file of any kind a teacher has: Word (.docx, .docm, .dotx, .dotm and the old .doc / .dot), PDF,
   OpenDocument (.odt, .ott: LibreOffice, Google Docs downloads, WPS), Rich Text (.rtf: WordPad) and plain text.
   The kind is read from the file's first bytes, so a file saved under the wrong extension still opens. Every reader
   turns the file into paragraphs with the look of each run kept (highlight or shading, bold, underline, colour), and
   one parser (examFromParas in ./exam.ts) finds the questions, choices and key in them, the same for every format.
   The PDF and .doc readers are loaded only when such a file is opened. */
import JSZip from 'jszip';
import { examFromParas, fmtNum, readExamDocx, win1252, type Exam, type Para, type Seg } from './exam';

/** for <input accept>: extensions and the types phones and browsers report for them */
export const EXAM_ACCEPT = [
  '.docx', '.docm', '.dotx', '.dotm', '.doc', '.dot', '.pdf', '.odt', '.ott', '.rtf', '.txt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
  'application/vnd.ms-word.document.macroEnabled.12', 'application/vnd.ms-word.template.macroEnabled.12', 'application/msword',
  'application/pdf', 'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.text-template',
  'application/rtf', 'text/rtf', 'text/plain',
].join(',');
/** what the drop area and the help say */
export const EXAM_KINDS = 'Word (.docx or .doc), PDF, OpenDocument (.odt), Rich Text (.rtf) or plain text';

export type ExamFileKind = 'docx' | 'doc' | 'pdf' | 'odt' | 'rtf' | 'txt';
const startsWith = (b: Uint8Array, s: string, at = 0) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));

/** the kind of file, from its bytes (the name only for plain text); null when it is none of these */
export function examKindOf(b: Uint8Array, name = ''): ExamFileKind | 'zip' | null {
  if (startsWith(b, 'PK\x03\x04')) return 'zip'; // .docx or .odt: told apart by what the zip holds
  if (startsWith(b, '\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1')) return 'doc';
  for (let i = 0; i < Math.min(b.length - 4, 1024); i++) if (startsWith(b, '%PDF', i)) return 'pdf';
  if (startsWith(b, '{\\rtf') || startsWith(b, '\xEF\xBB\xBF{\\rtf')) return 'rtf';
  if (/\.(txt|text|md)$/i.test(name) || looksLikeText(b)) return 'txt';
  return null;
}
function looksLikeText(b: Uint8Array) {
  if (startsWith(b, '\xFF\xFE') || startsWith(b, '\xFE\xFF')) return true;
  const n = Math.min(b.length, 4096); let odd = 0;
  for (let i = 0; i < n; i++) { const c = b[i]; if (c === 0) return false; if (c < 9 || (c > 13 && c < 32)) odd++; }
  return n > 0 && odd / n < 0.01;
}

/** Reads an exam from a file's bytes. Throws an Error whose message is a sentence for the teacher. */
export async function readExamFile(buf: ArrayBuffer, name: string, parseXML: (s: string) => Document): Promise<Exam> {
  const b = new Uint8Array(buf);
  const kind = examKindOf(b, name);
  if (kind === 'zip') {
    const zip = await JSZip.loadAsync(b).catch(() => { throw new Error('The file is damaged or not finished downloading.'); });
    if (zip.file('word/document.xml')) return readExamDocx(b, parseXML, name);
    const mime = await zip.file('mimetype')?.async('string');
    if (zip.file('content.xml') && (!mime || /opendocument\.text/.test(mime))) return examFromParas(await odtParas(zip, parseXML), name);
    if (zip.file('xl/workbook.xml') || /spreadsheet/.test(mime || '')) throw new Error('This is a spreadsheet. Open the exam itself (a Word or PDF file).');
    if (zip.file('ppt/presentation.xml') || /presentation/.test(mime || '')) throw new Error('These are slides. Open the exam itself (a Word or PDF file).');
    throw new Error('This zip file is not a document.');
  }
  if (kind === 'doc') return examFromParas((await import('./doc')).docParas(b), name);
  if (kind === 'pdf') return examFromParas(await (await import('./pdf')).pdfParas(b), name);
  if (kind === 'rtf') return examFromParas(rtfParas(b), name);
  if (kind === 'txt') return examFromParas(txtParas(b), name);
  if (/\.(pages)$/i.test(name)) throw new Error('Export it from Pages as Word or PDF first.');
  if (/\.(hwp|hwpx|wps|wpd)$/i.test(name)) throw new Error('Save it as Word (.docx) or PDF first.');
  throw new Error(`Open a ${EXAM_KINDS} file.`);
}

const plain = (text: string): Seg => ({ text, hl: false, b: false, u: false, color: false, strike: false });
const para = (segs: Seg[], table = false, num?: Para['num']): Para => ({ segs, text: segs.map(s => s.text).join(''), table, num });

/* ---------- plain text ---------- */
export function txtParas(b: Uint8Array): Para[] {
  const enc = startsWith(b, '\xFF\xFE') ? 'utf-16le' : startsWith(b, '\xFE\xFF') ? 'utf-16be' : 'utf-8';
  let text = new TextDecoder(enc).decode(b).replace(/^\uFEFF/, '');
  if (enc === 'utf-8' && text.includes('\uFFFD')) text = win1252(b); // an old ANSI file
  return text.split(/\r\n|\r|\n/).map(l => para([plain(l)]));
}

/* ---------- Rich Text Format ---------- */
// groups whose text is not part of the page (fonts, styles, pictures, headers, field codes, document info, ...)
const RTF_SKIP = new Set(['fonttbl', 'stylesheet', 'info', 'pict', 'object', 'objdata', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl',
  'footerr', 'footerf', 'footnote', 'annotation', 'atnid', 'atnauthor', 'fldinst', 'themedata', 'colorschememapping', 'latentstyles', 'datastore',
  'xmlnstbl', 'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'pgdsctbl', 'mmathPr', 'revtbl', 'filetbl', 'protusertbl', 'wgrffmtfilter',
  'xmlopen', 'xmlclose', 'bkmkstart', 'bkmkend', 'nonshppict', 'shppict', 'shp', 'docvar', 'userprops', 'template', 'tc', 'xe', 'falt', 'panose',
  'leveltext', 'levelnumbers', 'listname', 'factoidname', 'blipuid', 'passwordhash', 'defchp', 'defpap']);
const RTF_CHARS: Record<string, string> = { emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', emspace: ' ', enspace: ' ', qmspace: ' ' };
const dark = (c: [number, number, number] | null | undefined) => !c || Math.max(...c) < 90; // black, or so near it that it is not a colour
const whiteish = (c: [number, number, number] | null | undefined) => !c || Math.min(...c) > 235;

export function rtfParas(b: Uint8Array): Para[] {
  type St = { b: boolean; u: boolean; hl: boolean; color: boolean; strike: boolean; hidden: boolean; skip: boolean; colors: boolean; uc: number };
  let st: St = { b: false, u: false, hl: false, color: false, strike: false, hidden: false, skip: false, colors: false, uc: 1 };
  const stack: St[] = [];
  const colors: ([number, number, number] | null)[] = []; let rgb: [number, number, number] | null = null;
  let dec: { decode: (b: Uint8Array) => string } = { decode: win1252 }; let bytes: number[] = []; let skipN = 0;
  const paras: Para[] = []; let segs: Seg[] = []; let inTable = false;
  const out = (text: string) => {
    if (st.skip || st.hidden || !text) return;
    const last = segs[segs.length - 1];
    if (last && last.b === st.b && last.u === st.u && last.hl === st.hl && last.color === st.color && last.strike === st.strike) last.text += text;
    else segs.push({ text, b: st.b, u: st.u, hl: st.hl, color: st.color, strike: st.strike });
  };
  const flush = () => { if (bytes.length) { out(dec.decode(new Uint8Array(bytes))); bytes = []; } };
  const endPara = (table = inTable) => { flush(); paras.push(para(segs, table)); segs = []; };
  const byte = (c: number) => {
    if (skipN > 0) { skipN--; return; }
    if (st.colors) { if (c === 59) { colors.push(rgb); rgb = null; } return; } // ';' ends a colour
    bytes.push(c);
  };

  let i = 0; const n = b.length;
  while (i < n) {
    const c = b[i];
    if (c === 123) { flush(); stack.push({ ...st }); skipN = 0; i++; continue; } // {
    if (c === 125) { flush(); st = stack.pop() || st; skipN = 0; i++; continue; } // }
    if (c === 13 || c === 10) { i++; continue; }
    if (c !== 92) { byte(c); i++; continue; } // not a backslash: text in the document's code page
    const d = b[i + 1];
    if ((d >= 97 && d <= 122) || (d >= 65 && d <= 90)) {
      let j = i + 1; while (j < n && ((b[j] >= 97 && b[j] <= 122) || (b[j] >= 65 && b[j] <= 90))) j++;
      const word = String.fromCharCode(...b.subarray(i + 1, j));
      let k = j; if (b[k] === 45) k++; while (k < n && b[k] >= 48 && b[k] <= 57) k++;
      const param = k > j ? +String.fromCharCode(...b.subarray(j, k)) : undefined;
      i = b[k] === 32 ? k + 1 : k;
      if (word !== 'u') flush();
      const on = param !== 0;
      switch (word) {
        case 'par': endPara(); break;
        case 'sect': endPara(); break;
        case 'cell': case 'nestcell': endPara(true); break;
        case 'line': out('\n'); break;
        case 'tab': out('\t'); break;
        case 'intbl': inTable = true; break;
        case 'pard': inTable = false; break;
        case 'plain': Object.assign(st, { b: false, u: false, hl: false, color: false, strike: false, hidden: false }); break;
        case 'b': st.b = on; break;
        case 'ulnone': st.u = false; break;
        case 'strike': case 'striked': st.strike = on; break;
        case 'v': st.hidden = on; break;
        case 'highlight': st.hl = (param || 0) > 0; break;
        case 'chcbpat': case 'cb': st.hl = (param || 0) > 0 && !whiteish(colors[param!]); break;
        case 'cf': st.color = (param || 0) > 0 && !dark(colors[param!]); break;
        case 'uc': st.uc = param ?? 1; break;
        case 'u': { const v = param ?? 0; flush(); out(String.fromCharCode(v < 0 ? v + 65536 : v)); skipN = st.uc; break; }
        case 'ansicpg': if (param === 1252) dec = { decode: win1252 }; else if (param && ((param >= 1250 && param <= 1258) || param === 874)) dec = new TextDecoder(`windows-${param}`); else if (param === 932) dec = new TextDecoder('shift_jis'); else if (param === 936) dec = new TextDecoder('gbk'); else if (param === 949) dec = new TextDecoder('euc-kr'); else if (param === 950) dec = new TextDecoder('big5'); break;
        case 'colortbl': st.colors = true; st.skip = true; break;
        case 'red': if (st.colors) (rgb ||= [0, 0, 0])[0] = param || 0; break;
        case 'green': if (st.colors) (rgb ||= [0, 0, 0])[1] = param || 0; break;
        case 'blue': if (st.colors) (rgb ||= [0, 0, 0])[2] = param || 0; break;
        default:
          if (/^ul(?!c$|none$)/.test(word)) st.u = on; // \ul, \uld, \uldb, \ulw, \ulwave, ... (not \ulc, the underline's colour)
          else if (RTF_SKIP.has(word)) st.skip = true;
          else if (RTF_CHARS[word]) out(RTF_CHARS[word]);
      }
      continue;
    }
    // a control symbol
    if (d === 39) { const h = parseInt(String.fromCharCode(b[i + 2], b[i + 3]), 16); if (!Number.isNaN(h)) byte(h); i += 4; continue; } // \'hh
    flush();
    if (d === 42) st.skip = true; // \* : a group a reader may skip
    else if (d === 92 || d === 123 || d === 125) { bytes.push(d); }
    else if (d === 126) out('\u00A0');
    else if (d === 95) out('-');
    else if (d === 13 || d === 10) endPara();
    i += 2;
  }
  flush(); if (segs.length) endPara();
  return paras;
}

/* ---------- OpenDocument text (.odt) ---------- */
type Look = Partial<Omit<Seg, 'text'>>;
async function odtParas(zip: JSZip, parseXML: (s: string) => Document): Promise<Para[]> {
  const content = parseXML(await zip.file('content.xml')!.async('string'));
  const stylesF = zip.file('styles.xml'); const styles = stylesF ? parseXML(await stylesF.async('string')) : null;
  const docs = [styles, content].filter(Boolean) as Document[];
  const els = (d: Document | Element, tag: string) => Array.from(d.getElementsByTagName(tag)) as Element[];

  // character looks of named styles (span and paragraph styles), with their parents
  const raw = new Map<string, { look: Look; parent: string | null; list: string | null }>();
  const color = (v: string | null) => !!v && /^#[0-9a-f]{6}$/i.test(v) && !dark(hex(v));
  docs.forEach(d => els(d, 'style:style').forEach(s => {
    const tp = els(s, 'style:text-properties')[0]; const look: Look = {};
    if (tp) {
      const w = tp.getAttribute('fo:font-weight'); if (w) look.b = w === 'bold' || +w >= 600;
      const u = tp.getAttribute('style:text-underline-style'); if (u) look.u = u !== 'none';
      const bg = tp.getAttribute('fo:background-color'); if (bg) look.hl = bg !== 'transparent' && !whiteish(hex(bg));
      const c = tp.getAttribute('fo:color'); if (c) look.color = color(c);
      const lt = tp.getAttribute('style:text-line-through-style'); if (lt) look.strike = lt !== 'none';
    }
    raw.set(s.getAttribute('style:name') || '', { look, parent: s.getAttribute('style:parent-style-name'), list: s.getAttribute('style:list-style-name') });
  }));
  const lookOf = (name: string | null, depth = 0): Look => {
    const r = name ? raw.get(name) : undefined; if (!r || depth > 8) return {};
    return { ...lookOf(r.parent, depth + 1), ...r.look };
  };
  const listOfStyle = (name: string | null, depth = 0): string | null => { const r = name ? raw.get(name) : undefined; return !r || depth > 8 ? null : r.list || listOfStyle(r.parent, depth + 1); };

  // list styles: the number format of each level
  const lists = new Map<string, Map<number, { fmt: string; start: number }>>();
  docs.forEach(d => els(d, 'text:list-style').forEach(ls => {
    const m = new Map<number, { fmt: string; start: number }>();
    for (let c = ls.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue; const e = c as Element; const lvl = +(e.getAttribute('text:level') || 1) - 1;
      if (e.nodeName === 'text:list-level-style-number') {
        const f = e.getAttribute('style:num-format') || '';
        m.set(lvl, { fmt: f === '1' ? 'decimal' : f === 'a' ? 'lowerLetter' : f === 'A' ? 'upperLetter' : f === 'i' ? 'lowerRoman' : f === 'I' ? 'upperRoman' : 'none', start: +(e.getAttribute('text:start-value') || 1) });
      } else if (e.nodeName === 'text:list-level-style-bullet' || e.nodeName === 'text:list-level-style-image') m.set(lvl, { fmt: 'bullet', start: 1 });
    }
    lists.set(ls.getAttribute('style:name') || '', m);
  }));

  const paras: Para[] = [];
  const counters = new Map<string, number[]>();
  const segsOf = (p: Element): Seg[] => {
    const segs: Seg[] = [];
    const base: Look = { b: false, u: false, hl: false, color: false, strike: false, ...lookOf(p.getAttribute('text:style-name')) };
    const add = (text: string, look: Look) => {
      const last = segs[segs.length - 1]; const s = { text, hl: !!look.hl, b: !!look.b, u: !!look.u, color: !!look.color, strike: !!look.strike };
      if (last && last.hl === s.hl && last.b === s.b && last.u === s.u && last.color === s.color && last.strike === s.strike) last.text += text; else segs.push(s);
    };
    const walk = (el: Element, look: Look) => {
      for (let c = el.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { add((c.nodeValue || '').replace(/\s+/g, ' '), look); continue; }
        if (c.nodeType !== 1) continue; const e = c as Element; const t = e.nodeName;
        if (t === 'text:s') add(' '.repeat(+(e.getAttribute('text:c') || 1)), look);
        else if (t === 'text:tab') add('\t', look);
        else if (t === 'text:line-break') add('\n', look);
        else if (t === 'text:span') walk(e, { ...look, ...lookOf(e.getAttribute('text:style-name')) });
        else if (t === 'office:annotation' || t === 'text:note' || t.startsWith('draw:') || t === 'text:bookmark-ref') continue;
        else walk(e, look); // links, fields, meta
      }
    };
    walk(p, base);
    return segs;
  };
  const list = (el: Element, level: number, style: string | null) => {
    const name = el.getAttribute('text:style-name') || style || '';
    const goesOn = el.getAttribute('text:continue-numbering') === 'true' || !!el.getAttribute('text:continue-list');
    if (level === 0 && !goesOn) counters.delete(name);
    for (let it = el.firstChild; it; it = it.nextSibling) {
      if (it.nodeType !== 1) continue; const item = it as Element;
      if (item.nodeName !== 'text:list-item' && item.nodeName !== 'text:list-header') continue;
      const L = lists.get(name)?.get(level) || { fmt: 'decimal', start: 1 };
      let first = item.nodeName === 'text:list-item';
      const sv = item.getAttribute('text:start-value');
      for (let c = item.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue; const e = c as Element;
        if (e.nodeName === 'text:p' || e.nodeName === 'text:h') {
          let num: Para['num'];
          if (first) {
            const cs = counters.get(name) || []; counters.set(name, cs);
            cs[level] = sv ? +sv : (cs[level] ?? (L.start - 1)) + 1; cs.length = level + 1;
            num = { label: fmtNum(cs[level], L.fmt), fmt: L.fmt, level, abs: name };
            first = false;
          }
          paras.push(para(segsOf(e), false, num));
        } else if (e.nodeName === 'text:list') list(e, level + 1, name);
        else body(e, false);
      }
    }
  };
  const body = (el: Element, table: boolean) => {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue; const e = c as Element; const t = e.nodeName;
      if (t === 'text:p' || t === 'text:h') {
        const ls = listOfStyle(e.getAttribute('text:style-name')); // a paragraph style that numbers itself
        if (ls && lists.get(ls)?.get(0)?.fmt === 'decimal') {
          const cs = counters.get(ls) || []; counters.set(ls, cs); cs[0] = (cs[0] ?? 0) + 1; cs.length = 1;
          paras.push(para(segsOf(e), table, { label: String(cs[0]), fmt: 'decimal', level: 0, abs: ls }));
        } else paras.push(para(segsOf(e), table));
      } else if (t === 'text:list') list(e, 0, null);
      else if (t === 'table:table' || t === 'table:table-row' || t === 'table:table-rows' || t === 'table:table-header-rows' || t === 'table:table-cell') body(e, true);
      else if (t === 'text:section' || t === 'office:text' || t === 'text:index-body') body(e, table);
    }
  };
  const root = els(content, 'office:text')[0]; if (!root) throw new Error('This OpenDocument file has no text.');
  body(root, false);
  return paras;
}
function hex(v: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v); return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}
