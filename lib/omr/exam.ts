/* Reads an exam paper (.docx and the rest of Word's zip family; the other formats in ./import.ts come here as
   paragraphs) into questions, choices and (when the teacher marked them) the answer key.
   Works with the layouts teachers actually use:
   - typed numbers and letters ("1. …" then "A. …" on separate lines, or all choices in one paragraph with line breaks)
   - Word auto-numbering (questions as a 1. 2. 3. list, choices as an a. b. c. list), including two choices on one line
     ("Protrusion    c. Lateral deviation")
   - True / False parts, and parts without choices (identification, essay), which are listed but not put on the sheet
   The key is read from what stands out among the choices of a question: highlight or shading, or bold / underline /
   colour / an asterisk that the other choices do not have; or from an "Answer: B" line, or an "Answer key" list at the end. */
import JSZip from 'jszip';

export type QKind = 'mc' | 'tf' | 'open';
export type KeySource = 'highlight' | 'bold' | 'underline' | 'color' | 'mark' | 'answer line' | 'answer key' | 'manual';
export interface Choice { l: string; text: string }
export interface Question { n: number; text: string; kind: QKind; choices: Choice[]; key: string[]; keySrc?: KeySource; part: number }
export interface Part { title: string; kind: QKind; note: string }
export interface Exam {
  title: string; subject: string; course: string; term: string; school: string;
  parts: Part[]; questions: Question[];
  /** questions that go on the answer sheet (multiple choice and true/false) */
  gradable: number; maxChoices: number; keyed: number;
  warnings: string[];
}

/** Windows-1252 bytes to text (old Word, RTF, PDF fonts), the same in every browser and in Node, whose decoder reads
    0x80-0x9F as control codes instead of dashes and curly quotes */
const HI = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ';
export function win1252(b: Uint8Array | number[]): string { let s = ''; for (const c of b) s += c >= 0x80 && c < 0xa0 ? HI[c - 0x80] : String.fromCharCode(c); return s; }

/** a run of text and how it looks; hl is a highlighter or shading behind it */
export interface Seg { text: string; hl: boolean; b: boolean; u: boolean; color: boolean; strike: boolean }
/** a paragraph; num is set when the program numbers it (a Word list), else any number is part of the text */
export interface Para { segs: Seg[]; text: string; num?: { label: string; fmt: string; level: number; abs: string }; table: boolean }

type El = Element;
const kids = (el: El, tag: string): El[] => { const o: El[] = []; for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeName === tag) o.push(c as El); return o; };
const kid = (el: El | undefined | null, tag: string) => (el ? kids(el, tag)[0] : undefined);
const val = (el: El | undefined, a = 'w:val') => el?.getAttribute(a) ?? null;
const isOn = (el: El | undefined) => !!el && !/^(0|false|off|none)$/i.test(val(el) || '');

/* ---------- numbering.xml: list formats and counters ---------- */
interface Lvl { fmt: string; text: string; start: number }
function readNumbering(doc: Document | null) {
  const abs = new Map<string, Map<number, Lvl>>(); const nums = new Map<string, { abs: string; starts: Map<number, number> }>();
  if (!doc) return { abs, nums };
  Array.from(doc.getElementsByTagName('w:abstractNum')).forEach(a => {
    const m = new Map<number, Lvl>();
    kids(a as El, 'w:lvl').forEach(l => m.set(+(l.getAttribute('w:ilvl') || 0), { fmt: val(kid(l, 'w:numFmt')) || 'decimal', text: val(kid(l, 'w:lvlText')) || '%1.', start: +(val(kid(l, 'w:start')) || 1) }));
    abs.set(a.getAttribute('w:abstractNumId') || '', m);
  });
  Array.from(doc.getElementsByTagName('w:num')).forEach(n => {
    const starts = new Map<number, number>();
    kids(n as El, 'w:lvlOverride').forEach(o => { const s = val(kid(o, 'w:startOverride')); if (s) starts.set(+(o.getAttribute('w:ilvl') || 0), +s); });
    nums.set(n.getAttribute('w:numId') || '', { abs: val(kid(n as El, 'w:abstractNumId')) || '', starts });
  });
  return { abs, nums };
}
const ROMAN = (n: number) => { const r: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; r.forEach(([v, t]) => { while (n >= v) { s += t; n -= v; } }); return s; };
export function fmtNum(n: number, fmt: string) {
  if (fmt === 'lowerLetter') return String.fromCharCode(96 + ((n - 1) % 26) + 1);
  if (fmt === 'upperLetter') return String.fromCharCode(64 + ((n - 1) % 26) + 1);
  if (fmt === 'lowerRoman') return ROMAN(n).toLowerCase();
  if (fmt === 'upperRoman') return ROMAN(n);
  if (fmt === 'bullet' || fmt === 'none') return '';
  return String(n);
}

/* ---------- document.xml → paragraphs with run marks ---------- */
function runMarks(r: El, styleMarks: Partial<Seg>): Omit<Seg, 'text'> {
  const p = kid(r, 'w:rPr');
  const hl = (() => { const h = val(kid(p, 'w:highlight')); if (h && h !== 'none') return true; const s = kid(p, 'w:shd'); const f = s?.getAttribute('w:fill'); return !!f && !/^(auto|ffffff|000000|)$/i.test(f) && s?.getAttribute('w:val') !== 'nil'; })();
  const color = (() => { const c = val(kid(p, 'w:color')); return !!c && !/^(auto|000000|0d0d0d|1a1a1a|262626|404040|595959|222222|333333)$/i.test(c); })();
  return {
    hl: hl || !!styleMarks.hl, b: (p ? isOn(kid(p, 'w:b')) : false) || !!styleMarks.b, u: (p ? (() => { const u = kid(p, 'w:u'); return !!u && val(u) !== 'none'; })() : false) || !!styleMarks.u,
    color: color || !!styleMarks.color, strike: p ? isOn(kid(p, 'w:strike')) : false,
  };
}
function paraSegs(p: El, styleMarks: Partial<Seg>): Seg[] {
  const segs: Seg[] = [];
  const walk = (el: El) => {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      const n = c.nodeName;
      if (n === 'w:del' || n === 'w:pPr' || n === 'w:moveFrom') continue;
      if (n === 'w:r') {
        const m = runMarks(c as El, styleMarks);
        for (let t = c.firstChild; t; t = t.nextSibling) {
          if (t.nodeName === 'w:t') segs.push({ text: t.textContent || '', ...m });
          else if (t.nodeName === 'w:tab') segs.push({ text: '\t', ...m });
          else if (t.nodeName === 'w:br' || t.nodeName === 'w:cr') segs.push({ text: '\n', ...m });
          else if (t.nodeName === 'w:sym') segs.push({ text: '•', ...m });
        }
      } else if (c.nodeType === 1) walk(c as El); // hyperlinks, insertions, smart tags, fields
    }
  };
  walk(p);
  return segs;
}

export async function readExamDocx(buf: ArrayBuffer | Uint8Array, parseXML: (s: string) => Document, name = 'Exam'): Promise<Exam> {
  const zip = await JSZip.loadAsync(buf);
  const docFile = zip.file('word/document.xml'); if (!docFile) throw new Error('This is not a Word document.');
  const doc = parseXML(await docFile.async('string'));
  const numF = zip.file('word/numbering.xml'); const numbering = readNumbering(numF ? parseXML(await numF.async('string')) : null);
  const stF = zip.file('word/styles.xml'); const styles = stF ? parseXML(await stF.async('string')) : null;
  // paragraph styles that carry numbering or a highlight (some teachers make a "Answer" style)
  const styleNum = new Map<string, { numId: string; ilvl: number }>(); const styleMk = new Map<string, Partial<Seg>>();
  if (styles) Array.from(styles.getElementsByTagName('w:style')).forEach(s => {
    const id = s.getAttribute('w:styleId') || ''; const np = kid(kid(s as El, 'w:pPr'), 'w:numPr');
    if (np) styleNum.set(id, { numId: val(kid(np, 'w:numId')) || '', ilvl: +(val(kid(np, 'w:ilvl')) || 0) });
    const rp = kid(s as El, 'w:rPr'); if (rp) { const h = val(kid(rp, 'w:highlight')); if (h && h !== 'none') styleMk.set(id, { hl: true }); }
  });

  const counters = new Map<string, number[]>(); // abstract id → counter per level
  const seenNums = new Set<string>();
  const paras: Para[] = [];
  const addPara = (p: El, table: boolean) => {
    const pPr = kid(p, 'w:pPr'); const sid = val(kid(pPr, 'w:pStyle')) || '';
    let np = kid(pPr, 'w:numPr'); let numId = val(kid(np, 'w:numId')); let ilvl = +(val(kid(np, 'w:ilvl')) || 0);
    if (!np && styleNum.has(sid)) { numId = styleNum.get(sid)!.numId; ilvl = styleNum.get(sid)!.ilvl; np = pPr; }
    const segs = paraSegs(p, styleMk.get(sid) || {});
    const text = segs.map(s => s.text).join('');
    let num: Para['num'];
    if (numId && numId !== '0') {
      const N = numbering.nums.get(numId); const A = N ? numbering.abs.get(N.abs) : undefined; const L = A?.get(ilvl);
      if (N && L) {
        // counters run per list definition; a list instance that restarts (startOverride) resets it on first use
        const c = counters.get(N.abs) || [];
        if (!seenNums.has(numId)) { seenNums.add(numId); if (N.starts.has(ilvl)) c[ilvl] = N.starts.get(ilvl)! - 1; }
        c[ilvl] = (c[ilvl] ?? (L.start - 1)) + 1; for (let k = ilvl + 1; k < 9; k++) delete c[k];
        counters.set(N.abs, c);
        num = { label: fmtNum(c[ilvl], L.fmt), fmt: L.fmt, level: ilvl, abs: N.abs };
      }
    }
    paras.push({ segs, text, num, table });
  };
  const walkBody = (el: El, table: boolean) => {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeName === 'w:p') addPara(c as El, table);
      else if (c.nodeName === 'w:tbl') kids(c as El, 'w:tr').forEach(tr => kids(tr, 'w:tc').forEach(tc => walkBody(tc, true)));
      else if (c.nodeName === 'w:sdt') { const s = kid(c as El, 'w:sdtContent'); if (s) walkBody(s, table); }
    }
  };
  walkBody(doc.getElementsByTagName('w:body')[0] as El, false);
  return examFromParas(paras, name);
}

/* ---------- paragraphs → questions ---------- */
interface Line { text: string; segs: Seg[]; num?: Para['num'] }
const Q_RE = /^\s*(?:_{2,}\s*)?(\d{1,3})\s*[.)]\s*(.*)$/s;
// a choice letter at the start of a line, or after a run of spaces / a tab (two choices on one line)
const OPT_SPLIT = /(?:^|\t|\s{2,}|(?<=\S)\s(?=\(?[A-Ha-h][.)]\s))\(?([A-Ha-h])[.)]\s+/g;
const PART_RE = /^\s*(?:(?:PART|TEST|SECTION)\s+(?:[IVXLC]+|\d+)\b|[IVX]{1,4}\s*[.)\-–]\s+\S)/i;
const TF_RE = /\btrue\s*(?:or|\/)\s*false\b|\bwrite\s+(?:T|TRUE)\b|\bT\s+if\b|\bmodified true or false\b/i;
const OPEN_RE = /\b(identification|essay|enumerat|fill in the blank|explain|discuss|short answer|matching)\b/i;
const KEY_HEAD = /^\s*(answer\s*key|key\s*(?:to|of)\s*(?:correction|answers)|answers?\s*:?\s*$)/i;

function splitLines(p: Para): Line[] {
  const out: Line[] = []; let cur: Seg[] = [];
  const flush = () => { const text = cur.map(s => s.text).join(''); if (text.trim()) out.push({ text, segs: cur, num: out.length ? undefined : p.num }); cur = []; };
  p.segs.forEach(s => {
    const parts = s.text.split('\n');
    parts.forEach((t, i) => { if (i > 0) flush(); if (t) cur.push({ ...s, text: t }); });
  });
  flush();
  if (!out.length && p.num) out.push({ text: '', segs: [], num: p.num });
  return out;
}
/** letters, dots and brackets as other programs write them: full-width (Ａ．), and marks that take no room on the page */
const plain = (s: string) => s.replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '').replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[\u2000-\u200a\u202f\u3000]/g, ' ');
/** Choice letters without the space after them, or with one before the dot ("A.13 g/dL", "(b)Iron", "C . Zinc"): typed
    that way, or read from a PDF whose gaps are too small to see. The space is put right, so the reader below meets one
    form only. A letter counts when it is the next one due in its question and, for an A, when a B follows it; so
    "E.coli" or "e.g." starting a line stays part of the text. */
const LOOSE_OPT = /^\s*\(?([A-Ha-h])\s?[.)]\s*/;
function tidyChoices(lines: Line[]) {
  let due = 0, close = false; // the next letter of the question we are in, and whether its choices are typed without a space
  const at = (l: Line | undefined) => { const m = l && !l.num ? LOOSE_OPT.exec(l.text) : null; return m ? m[1].toUpperCase().charCodeAt(0) - 65 : -1; };
  const put = (line: Line, a: number, b: number, s: string) => {
    let pos = 0; let done = false;
    line.segs = line.segs.map(sg => {
      const from = Math.max(0, a - pos), to = Math.min(sg.text.length, b - pos); pos += sg.text.length;
      if (to <= from && !(from === 0 && to === 0 && !done && a === b)) return sg;
      const ins = done ? '' : s; done = true;
      return { ...sg, text: sg.text.slice(0, from) + ins + sg.text.slice(Math.max(from, to)) };
    });
    line.text = line.segs.map(x => x.text).join('');
  };
  lines.forEach((line, i) => {
    if (line.num) { if (line.num.fmt === 'decimal') { due = 0; close = false; } return; }
    if (Q_RE.test(line.text)) { due = 0; close = false; return; }
    const m = LOOSE_OPT.exec(line.text); if (!m) return;
    const k = at(line); const right = /^\s*\(?[A-Ha-h][.)]\s/.test(line.text); const next = line.text[m[0].length] || '';
    if (!right) {
      if (/^\s*e\.\s?g\b/i.test(line.text) || k !== due) return;
      if (k === 0) { // an A: its B comes within a few lines, before another A or the next question
        let j = i + 1; while (j < lines.length && j <= i + 6 && at(lines[j]) !== 1 && at(lines[j]) !== 0 && !Q_RE.test(lines[j].text)) j++;
        if (at(lines[j]) !== 1 || j > i + 6) return;
        close = true;
      } else if (!close && /[a-z]/.test(next)) return;
      put(line, 0, m[0].length, `${m[1]}. `);
    }
    due = k + 1;
    // more choices on the same line, set apart by a tab or a run of spaces
    const more = /(\t|\s{2,})\(?([A-Ha-h])\s?[.)]\s*/g; more.lastIndex = 2; let n: RegExpExecArray | null;
    while ((n = more.exec(line.text))) {
      if (n[2].toUpperCase().charCodeAt(0) - 65 !== due) continue;
      const s = `${n[1]}${n[2]}. `; put(line, n.index, n.index + n[0].length, s); more.lastIndex = n.index + s.length; due++;
    }
  });
}
/** marks over [a, b) of a line, as fractions of the visible characters */
function marksIn(segs: Seg[], a: number, b: number) {
  let pos = 0, n = 0; const m = { hl: 0, b: 0, u: 0, color: 0, strike: 0 };
  segs.forEach(s => {
    for (const ch of s.text) {
      if (pos >= a && pos < b && /\S/.test(ch)) { n++; if (s.hl) m.hl++; if (s.b) m.b++; if (s.u) m.u++; if (s.color) m.color++; if (s.strike) m.strike++; }
      pos++;
    }
  });
  return n ? { hl: m.hl / n, b: m.b / n, u: m.u / n, color: m.color / n, strike: m.strike / n } : { hl: 0, b: 0, u: 0, color: 0, strike: 0 };
}
type Marked = Choice & { mk: ReturnType<typeof marksIn>; star: boolean };

export function examFromParas(paras: Para[], name: string): Exam {
  const ex: Exam = { title: '', subject: '', course: '', term: '', school: '', parts: [], questions: [], gradable: 0, maxChoices: 0, keyed: 0, warnings: [] };
  const all = paras.map(p => p.text).join('\n');
  const grab = (re: RegExp) => (all.match(re)?.[1] || '').replace(/[_\s]+$/g, '').replace(/\s{2,}.*$/, '').trim();
  ex.subject = grab(/Subject\s*:\s*\[?\s*([^\n\]]+?)\s*(?:\]|\s{3,}|$)/im) || grab(/Course\s*(?:Code|Title)\s*:\s*([^\n]+)/i);
  ex.course = grab(/Course\s*:\s*([A-Z][A-Za-z0-9 ]{1,20}?)\s{2,}/m) || grab(/Course\s*:\s*([^\n]+)/i);
  ex.term = (all.match(/\b(prelim(?:inary|s)?|midterm|semi[-\s]?final|final|quiz)\w*\s*(?:exam(?:ination)?)?/i)?.[0] || '').trim();
  ex.school = (paras.find(p => /school of|college|university|academy/i.test(p.text))?.text || '').trim().slice(0, 80);
  ex.title = [ex.subject, ex.term].filter(Boolean).join(' · ') || name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ');

  let part = -1; let q: (Omit<Question, 'choices'> & { choices: Marked[] }) | null = null;
  const qs: (Omit<Question, 'choices'> & { choices: Marked[] })[] = [];
  let qLevel: number | null = null; let inKey = false; const keyPairs = new Map<number, string[]>();
  let partKind: QKind = 'mc'; let lastNum = 0;

  const startPart = (title: string) => {
    partKind = TF_RE.test(title) ? 'tf' : OPEN_RE.test(title) && !/multiple choice/i.test(title) ? 'open' : 'mc';
    ex.parts.push({ title: title.trim().slice(0, 120), kind: partKind, note: '' }); part = ex.parts.length - 1;
  };
  const newQ = (n: number, text: string) => {
    if (part < 0) startPart('Questions');
    q = { n, text: text.trim(), kind: partKind, choices: [], key: [], part }; qs.push(q); lastNum = n;
  };
  const addChoices = (line: Line, first?: string) => {
    // split "A. foo    B. bar" into choices; a leading auto-letter names the first chunk
    const t = line.text; const hits: { l: string; at: number; body: number }[] = [];
    OPT_SPLIT.lastIndex = 0; let m: RegExpExecArray | null;
    while ((m = OPT_SPLIT.exec(t))) hits.push({ l: m[1].toUpperCase(), at: m.index, body: m.index + m[0].length });
    const chunks: { l: string; a: number; b: number }[] = [];
    if (first && (!hits.length || hits[0].at > 0)) chunks.push({ l: first.toUpperCase(), a: 0, b: hits.length ? hits[0].at : t.length });
    hits.forEach((h, i) => chunks.push({ l: h.l, a: h.body, b: i + 1 < hits.length ? hits[i + 1].at : t.length }));
    chunks.forEach(c => {
      const raw = t.slice(c.a, c.b); const star = /^\s*\*|\*\s*$|✓|✔/.test(raw);
      const text = raw.replace(/^\s*\*|\*\s*$|[✓✔]/g, '').replace(/\s+/g, ' ').trim();
      if (!q) return; if (q.choices.some(x => x.l === c.l)) return;
      q.choices.push({ l: c.l, text, mk: marksIn(line.segs, c.a, c.b), star });
    });
  };

  const lines = paras.flatMap(p => splitLines({ ...p, segs: p.segs.map(s => ({ ...s, text: plain(s.text) })) }));
  tidyChoices(lines);
  lines.forEach(line => {
    const t = line.text.replace(/ /g, ' ');
    const tt = t.trim();
    if (KEY_HEAD.test(tt)) { inKey = true; return; }
    if (inKey) { // "1. B   2. C", "1) b", "1-B", tables of numbers and letters
      const re = /(\d{1,3})\s*[.)\-:]?\s*(T(?:RUE)?|F(?:ALSE)?|[A-H])\b/gi; let m: RegExpExecArray | null; let any = false;
      while ((m = re.exec(tt))) { any = true; const v = m[2].toUpperCase(); keyPairs.set(+m[1], [v.startsWith('T') && v.length > 1 ? 'T' : v.startsWith('F') && v.length > 1 ? 'F' : v]); }
      if (any) return;
    }
    if (PART_RE.test(tt) && !Q_RE.test(tt) && !(line.num && line.num.fmt === 'decimal')) { startPart(tt); qLevel = null; return; }
    if (q && /^(?:answer|ans|key|correct answer)\s*[:\-]\s*([A-H]|T(?:rue)?|F(?:alse)?)\b/i.test(tt)) {
      const v = tt.match(/[:\-]\s*([A-H]|T(?:rue)?|F(?:alse)?)/i)![1].toUpperCase(); (q as Question).key = [v[0]]; (q as Question).keySrc = 'answer line'; return;
    }
    const num = line.num;
    // auto-numbered question: a decimal list item (the first decimal level seen is the question level)
    if (num && num.fmt === 'decimal' && (qLevel === null || num.level === qLevel)) {
      if (!tt) return; // an empty list item (Word still shows its number, but there is no question)
      qLevel = num.level; newQ(+num.label || lastNum + 1, t.replace(/^\s*\d{1,3}\s*[.)]\s+/, '')); return;
    }
    // auto-lettered choice
    if (num && /Letter$/.test(num.fmt) && q) { addChoices({ ...line, text: t }, num.label); return; }
    const mq = tt.match(Q_RE);
    if (mq && !(q && /^[A-H][.)]/.test(tt))) {
      // "1. question" (also "1. question  A. x  B. y" on one line)
      const body = mq[2]; const lead = t.indexOf(body);
      const firstOpt = (() => { OPT_SPLIT.lastIndex = 0; const m = OPT_SPLIT.exec(body); return m && m.index > 0 && /\s{2,}|\t/.test(body.slice(m.index - 1, m.index + 1)) ? m.index : -1; })();
      newQ(+mq[1], firstOpt > 0 ? body.slice(0, firstOpt) : body);
      if (firstOpt > 0) addChoices({ text: t.slice(lead + firstOpt), segs: sliceSegs(line.segs, lead + firstOpt) });
      return;
    }
    if (q && /^\(?[A-Ha-h][.)]\s+/.test(tt)) { addChoices({ ...line, text: tt, segs: sliceSegs(line.segs, t.indexOf(tt)) }); return; }
    // a numbered list of plain lines right after a question with no letters: choices written without letters
    if (q && num && num.level > (qLevel ?? 0) && !/Letter$/.test(num.fmt)) { addChoices({ ...line, text: t }, String.fromCharCode(65 + (q as Question).choices.length)); return; }
    // text that continues the question stem before any choice
    if (q && !(q as Question).choices.length && tt && !/^(name|date|score|section)\s*:/i.test(tt)) { (q as Question).text += ' ' + tt; return; }
    if (!q && part < 0 && /multiple choice|true or false|identification|direction/i.test(tt)) { startPart(tt); return; }
    if (part >= 0 && !q && TF_RE.test(tt)) { ex.parts[part].kind = 'tf'; partKind = 'tf'; }
  });

  // kinds, keys from marks, true/false
  qs.forEach(x => {
    if (x.choices.length >= 2) x.kind = 'mc';
    else if (ex.parts[x.part]?.kind === 'tf' || /\b(true|false)\b/i.test(ex.parts[x.part]?.title || '')) { x.kind = 'tf'; x.choices = [{ l: 'T', text: 'True', mk: marksIn([], 0, 0), star: false }, { l: 'F', text: 'False', mk: marksIn([], 0, 0), star: false }]; }
    else x.kind = 'open';
    if (x.kind === 'mc' && !x.key.length) {
      const pick = (f: (c: Marked) => boolean, src: KeySource) => {
        const hit = x.choices.filter(f);
        if (hit.length >= 1 && hit.length <= Math.max(1, Math.floor(x.choices.length / 2)) && hit.length < x.choices.length) { x.key = hit.map(c => c.l); x.keySrc = src; return true; }
        return false;
      };
      pick(c => c.mk.hl > 0.5, 'highlight') || pick(c => c.star, 'mark') || pick(c => c.mk.b > 0.6, 'bold') || pick(c => c.mk.u > 0.6, 'underline') || pick(c => c.mk.color > 0.6, 'color');
    }
    const k = keyPairs.get(x.n); if (k && x.kind !== 'open') { x.key = k; x.keySrc = 'answer key'; }
  });
  // the sheet numbers questions 1..N in paper order; a gap in the teacher's own numbers is reported
  const typed = qs.map(x => x.n);
  const gaps: number[] = []; for (let i = 1; i < typed.length; i++) if (typed[i] > typed[i - 1] + 1 && typed[i] - typed[i - 1] < 6) for (let k = typed[i - 1] + 1; k < typed[i]; k++) gaps.push(k);
  if (gaps.length && gaps.length < 8) ex.warnings.push(`No question ${gaps.join(', ')} was found. Check the numbering in Word.`);
  qs.forEach((x, i) => { x.n = i + 1; x.choices.sort((a, b) => a.l.localeCompare(b.l)); });
  qs.forEach(x => { if (x.kind === 'mc' && x.choices.length < 2) ex.warnings.push(`Question ${x.n} has fewer than two choices.`); });

  ex.questions = qs.filter(x => x.text.trim() || x.choices.length).map(x => ({ n: x.n, text: x.text.replace(/\s+/g, ' ').trim(), kind: x.kind, part: x.part, key: x.key, keySrc: x.keySrc, choices: x.choices.map(c => ({ l: c.l, text: c.text })) }));
  ex.parts.forEach((pt, i) => { const k = ex.questions.filter(x => x.part === i); if (k.length && k.every(x => x.kind === 'tf')) pt.kind = 'tf'; else if (k.length && k.every(x => x.kind === 'open')) pt.kind = 'open'; else pt.kind = 'mc'; });
  ex.gradable = ex.questions.filter(x => x.kind !== 'open').length;
  ex.maxChoices = Math.max(0, ...ex.questions.filter(x => x.kind === 'mc').map(x => x.choices.length));
  ex.keyed = ex.questions.filter(x => x.kind !== 'open' && x.key.length).length;
  const open = ex.questions.filter(x => x.kind === 'open').length;
  if (open) ex.warnings.push(`${open} question${open === 1 ? '' : 's'} without choices (identification or essay) will not be on the answer sheet.`);
  return ex;
}
function sliceSegs(segs: Seg[], from: number): Seg[] {
  const out: Seg[] = []; let pos = 0;
  segs.forEach(s => { const a = Math.max(0, from - pos); if (a < s.text.length) out.push({ ...s, text: s.text.slice(a) }); pos += s.text.length; });
  return out;
}

/** An exam typed into the app (no Word file): numbers of questions and choices per part. */
export function blankExam(title: string, parts: { title: string; kind: QKind; count: number; choices: number }[]): Exam {
  const ex: Exam = { title, subject: title, course: '', term: '', school: '', parts: [], questions: [], gradable: 0, maxChoices: 0, keyed: 0, warnings: [] };
  let n = 0;
  parts.forEach((p, pi) => {
    ex.parts.push({ title: p.title, kind: p.kind, note: '' });
    for (let i = 0; i < p.count; i++) {
      n++;
      const choices = p.kind === 'tf' ? [{ l: 'T', text: 'True' }, { l: 'F', text: 'False' }] : p.kind === 'mc' ? Array.from({ length: p.choices }, (_, k) => ({ l: String.fromCharCode(65 + k), text: '' })) : [];
      ex.questions.push({ n, text: '', kind: p.kind, choices, key: [], part: pi });
    }
  });
  ex.gradable = ex.questions.filter(x => x.kind !== 'open').length;
  ex.maxChoices = Math.max(0, ...ex.questions.filter(x => x.kind === 'mc').map(x => x.choices.length));
  return ex;
}
