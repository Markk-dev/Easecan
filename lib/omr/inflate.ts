/* Inflate (zlib, RFC 1950 / 1951) in plain code, for the compressed streams of a PDF. The browser's own
   DecompressionStream is missing on older phones (Safari before iOS 16.4, some in-app browsers) and, where it exists,
   gives back nothing at all when anything follows the end of the data, which PDFs often have. This one reads the same
   on every phone and computer: it stops at the last block, and keeps what it read when a stream is cut short or
   damaged. After Mark Adler's puff.c, the reference decoder. */
const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** a canonical Huffman code: how many codes of each length, and the symbols in code order; and, for the short codes
    (nearly all of them), a table read with the next FAST bits at once: symbol × 16 + length */
interface Huff { count: Uint16Array; symbol: Uint16Array; fast: Int32Array }
const FAST = 9;
function huff(lengths: ArrayLike<number>, n: number): Huff {
  const count = new Uint16Array(16), symbol = new Uint16Array(n), offs = new Uint16Array(16), next = new Uint16Array(16), fast = new Int32Array(1 << FAST);
  for (let i = 0; i < n; i++) count[lengths[i]]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  for (let i = 0; i < n; i++) if (lengths[i]) symbol[offs[lengths[i]]++] = i;
  for (let len = 1, code = 0; len < 16; len++) { code = (code + count[len - 1]) << 1; next[len] = code; }
  for (let i = 0; i < n; i++) {
    const len = lengths[i]; if (!len) continue; const c = next[len]++; if (len > FAST) continue;
    let r = 0; for (let b = 0; b < len; b++) r |= ((c >> b) & 1) << (len - 1 - b); // codes come high bit first, bits low first
    for (let k = r; k < 1 << FAST; k += 1 << len) fast[k] = (i << 4) | len;
  }
  return { count, symbol, fast };
}
let FIXED: [Huff, Huff] | null = null;
const fixed = (): [Huff, Huff] => {
  if (!FIXED) {
    const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288);
    FIXED = [huff(l, 288), huff(new Uint8Array(30).fill(5), 30)];
  }
  return FIXED;
};

class Cut extends Error {}

/** the data inflated; a zlib header is read when there is one, else the data is taken as raw deflate */
export function inflateSync(d: Uint8Array): Uint8Array {
  let pos = 0, buf = 0, cnt = 0;
  let out = new Uint8Array(Math.max(1024, d.length * 4)), o = 0;
  const room = (n: number) => {
    if (o + n <= out.length) return;
    let m = out.length * 2; while (m < o + n) m *= 2;
    const x = new Uint8Array(m); x.set(out.subarray(0, o)); out = x;
  };
  const bits = (n: number) => {
    let v = buf;
    while (cnt < n) { if (pos >= d.length) throw new Cut(); v |= d[pos++] << cnt; cnt += 8; }
    buf = v >>> n; cnt -= n; return v & ((1 << n) - 1);
  };
  const decode = (h: Huff) => {
    while (cnt < FAST && pos < d.length) { buf |= d[pos++] << cnt; cnt += 8; }
    const e = h.fast[buf & ((1 << FAST) - 1)];
    if (e && (e & 15) <= cnt) { buf >>>= e & 15; cnt -= e & 15; return e >> 4; }
    let code = 0, first = 0, index = 0;
    for (let len = 1; len < 16; len++) {
      if (!cnt) { if (pos >= d.length) throw new Cut(); buf = d[pos++]; cnt = 8; }
      code |= buf & 1; buf >>>= 1; cnt--;
      const c = h.count[len];
      if (code - c < first) return h.symbol[index + (code - first)];
      index += c; first += c; first <<= 1; code <<= 1;
    }
    throw new Error('bad code');
  };
  const codes = (lc: Huff, dc: Huff) => {
    for (;;) {
      const sym = decode(lc);
      if (sym < 256) { room(1); out[o++] = sym; continue; }
      if (sym === 256) return;
      const s = sym - 257; if (s >= 29) throw new Error('bad length');
      const len = LBASE[s] + bits(LEXT[s]);
      const ds = decode(dc); if (ds >= 30) throw new Error('bad distance');
      const dist = DBASE[ds] + bits(DEXT[ds]); if (dist > o) throw new Error('too far back');
      room(len); for (let k = 0; k < len; k++, o++) out[o] = out[o - dist];
    }
  };
  const stored = () => {
    pos -= cnt >> 3; buf = 0; cnt = 0; // to the next whole byte (bytes read ahead go back)
    if (pos + 4 > d.length) throw new Cut();
    const len = d[pos] | (d[pos + 1] << 8), nlen = d[pos + 2] | (d[pos + 3] << 8); pos += 4;
    if (len !== (~nlen & 0xffff)) throw new Error('bad stored block');
    const take = Math.min(len, d.length - pos); room(take); out.set(d.subarray(pos, pos + take), o); o += take; pos += take;
    if (take < len) throw new Cut();
  };
  const dynamic = () => {
    const nlen = bits(5) + 257, ndist = bits(5) + 1, ncode = bits(4) + 4;
    if (nlen > 286 || ndist > 30) throw new Error('bad counts');
    const cl = new Uint8Array(19); for (let i = 0; i < ncode; i++) cl[ORDER[i]] = bits(3);
    const lencode = huff(cl, 19); const ll = new Uint8Array(nlen + ndist);
    for (let i = 0; i < nlen + ndist;) {
      const sym = decode(lencode);
      if (sym < 16) { ll[i++] = sym; continue; }
      let len = 0, rep: number;
      if (sym === 16) { if (!i) throw new Error('repeat with nothing before'); len = ll[i - 1]; rep = 3 + bits(2); }
      else if (sym === 17) rep = 3 + bits(3);
      else rep = 11 + bits(7);
      if (i + rep > nlen + ndist) throw new Error('too many lengths');
      while (rep--) ll[i++] = len;
    }
    if (!ll[256]) throw new Error('no end code');
    codes(huff(ll, nlen), huff(ll.subarray(nlen), ndist));
  };
  // a zlib header: the method is deflate and the two bytes are a multiple of 31; a preset dictionary is never used in a PDF
  if (d.length >= 2 && (d[0] & 15) === 8 && (d[0] >> 4) <= 7 && ((d[0] << 8) | d[1]) % 31 === 0) pos = d[1] & 32 ? 6 : 2;
  try {
    let last = 0;
    do {
      last = bits(1); const type = bits(2);
      if (type === 0) stored(); else if (type === 1) codes(...fixed()); else if (type === 2) dynamic(); else throw new Error('bad block');
    } while (!last);
  } catch { /* cut short or damaged: what came out before it is kept */ }
  return out.slice(0, o);
}
