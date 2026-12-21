import sharp from 'sharp';
import { sheetLayout } from '../lib/omr/sheet';
import { findMarkers, trackSheet } from '../lib/omr/scan';
import { homography, type Pt } from '../lib/omr/geom';
import { camera, draw, reseed } from './photo';
(async () => {
  reseed(3);
  const L = sheetLayout({ paper: 'letter', idDigits: 0, title: 'T', questions: Array.from({ length: 65 }, (_, i) => ({ n: i + 1, choices: ['A', 'B', 'C', 'D', 'E'] })) });
  const W = 1080, H = 1920, ppm = 4.1; const corners: Pt[] = [[0, 0], [L.w, 0], [L.w, L.h], [0, L.h]];
  const dst = corners.map(([x, y]): Pt => [W / 2 + (x - L.w / 2) * ppm, H / 2 + (y - L.h / 2) * ppm]);
  const g0 = draw(L, new Map(), { w: W, h: H, Hm: homography(corners, dst)!, curl: 1.5, cut: null, paper: 225, desk: 175, shadow: { a: 0, dir: [1, 0], at: 0, soft: 40 } });
  const g = await camera(g0, 0.7, 4, 85);
  let mn = 255, mx = 0; for (const v of g.d) { if (v < mn) mn = v; if (v > mx) mx = v; }
  console.log('full', g.w, g.h, 'range', mn, mx, 'markers(full)', findMarkers(g).map(m => m.id).join(','));
  await sharp(Buffer.from(g.d), { raw: { width: g.w, height: g.h, channels: 1 } }).png().toFile('C:/Users/mark vincent/AppData/Local/Temp/claude/s/594195993318/scratchpad/word/big.png');
  const k = 720 / H, w = Math.round(W * k), h = Math.round(H * k);
  const out = await sharp(Buffer.from(g.d), { raw: { width: g.w, height: g.h, channels: 1 } }).resize(w, h, { kernel: 'linear' }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  console.log('small', out.info);
  const s = { w, h, d: new Uint8Array(out.data.buffer, out.data.byteOffset, out.data.length) };
  const t = trackSheet(s, L, 0); console.log('track', t.ok, t.ids, t.seen, t.paper);
  const t1 = trackSheet(s, L, 1); console.log('track pass1', t1.ok, t1.ids, t1.seen, t1.paper);
})();
