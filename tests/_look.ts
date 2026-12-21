/* How long Easecan takes per paper, end to end, the way a teacher sees it: the real app (the dev server, npm run dev,
   on port 3123) in headless Chrome, with a phone's screen and touch, eight cores, and the processor slowed --rate times
   (CDP Emulation.setCPUThrottlingRate). Its camera is a canvas that shows drawn photos of filled-in sheets (photo.ts):
   one paper after another, each a few frames with the hand moving a little and now and then a glint on the pencil;
   between two papers, a second of desk while the teacher swaps them. Timed per paper, from the moment it is in the
   picture: to the buzz (read and saved) and to the score in the island. The teacher's own part (laying the paper down,
   tapping Next) is not in it.
   Run: npx tsx tests/pace.ts [--rate 4] [--n 12] [--items 30] [--choices 5] [--ppm 5.5,7.2] [--chrome <path to chrome.exe>] */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import type { Exam, Question } from '../lib/omr/exam';
import { layoutOf, newExam } from '../lib/omr/store';
import { homography, type Pt } from '../lib/omr/geom';
import { between, camera, draw, pick, reseed, rnd, type Mark, type Row, type Shot } from './photo';
import { sheetLayout } from '../lib/omr/sheet';
const SHOTS = 'C:/Users/mark vincent/AppData/Local/Temp/claude/s/594195993318/scratchpad/look';

const arg = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const RATE = +arg('--rate', '4'), N = +arg('--n', '12'), ITEMS = +arg('--items', '30'), CHOICES = +arg('--choices', '5');
// how close the sheet is held, in camera pixels per millimetre on the paper (5.5 to 7.2: close; 3.2 to 4.4: an arm's
// length, the way a teacher usually holds the phone over a 1080p preview)
const [PPM0, PPM1] = arg('--ppm', '5.5,7.2').split(',').map(Number);
const APP = arg('--app', 'http://localhost:3123'), DBG = 9339, IMG = 3191;
const CHROME = arg('--chrome', ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].find(p => existsSync(p)) || 'chrome');
const W = 1080, H = 1920; // a phone's back camera in portrait, 1080p
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/* ---------- the exam and its papers ---------- */
reseed(424242);
const letters = ['A', 'B', 'C', 'D', 'E'].slice(0, CHOICES);
const questions: Question[] = Array.from({ length: ITEMS }, (_, i) => ({ n: i + 1, text: `Question ${i + 1}`, kind: 'mc', choices: letters.map(l => ({ l, text: l })), key: [pick(letters)], part: 0 }));
const exam: Exam = { title: 'Speed test', subject: 'Speed test', course: '', term: '', school: '', parts: [{ title: '', kind: 'mc', note: '' }], questions, gradable: ITEMS, maxChoices: CHOICES, keyed: ITEMS, warnings: [] };
const E = { ...newExam(exam), id: 'looktest01', paper: 'h-letter' as const }; const L = layoutOf(E); const LP = sheetLayout({ ...L.spec!, paper: 'letter' }); // saved as half a short page, printed on whole short pages

/** one student: most shade firmly, about one in seven lightly; a few answers changed or left blank */
function student(): Map<number, Row> {
  const light = rnd() < 0.15; const ink = light ? between(110, 150) : between(40, 100), a = between(0, Math.PI), gap = between(0, light ? 0.4 : 0.3);
  const fill = (): Mark => ({ kind: 'fill', ink: ink + between(-9, 9), rad: rnd() < 0.15 ? between(0.75, 0.86) : between(0.86, 1.05), dx: between(-0.1, 0.1), dy: between(-0.1, 0.1), strokes: { a: a + between(-0.2, 0.2), every: between(0.35, 0.7), gap: gap * between(0.6, 1.2) } });
  return new Map(L.rows.map(r => {
    const ls = r.bubbles.map(b => b.l), one = pick(ls), k = rnd(); const marks = new Map<string, Mark>();
    if (k < 0.02) return [r.q, { truth: '', marks, kind: 'blank' }];
    marks.set(one, fill());
    if (k < 0.05) marks.set(pick(ls.filter(l => l !== one)), { kind: 'erased', ink: between(185, 212) });
    return [r.q, { truth: one, marks, kind: 'fill' }];
  }));
}

/** a few frames of one paper on the desk, the phone held over it: the sheet at a slant, a little curled, maybe in a shadow */
async function photos(dir: string, p: number, frames: number, rows: Map<number, Row>, dy: number): Promise<string[]> {
  const ppm = between(PPM0, PPM1), turn = between(-4, 4) * (Math.PI / 180), tilt = between(0, 0.05);
  const corners: Pt[] = [[0, 0], [LP.w, 0], [LP.w, LP.h], [0, LP.h]]; const c = Math.cos(turn), s = Math.sin(turn);
  const placed = corners.map(([x, y]): Pt => { const jx = (x - LP.w / 2) * (1 + between(-tilt, tilt)), jy = (y - LP.h / 2) * (1 + between(-tilt, tilt)); return [(jx * c - jy * s) * ppm, (jx * s + jy * c) * ppm]; });
  const ox = W / 2 + between(-20, 20), oy = H / 2 + dy + between(-30, 30); const dst = placed.map(([x, y]): Pt => [x + ox, y + oy]);
  const shot: Omit<Shot, 'Hm'> = { w: W, h: H, curl: between(0, 3), cut: null, paper: between(195, 245), desk: between(40, 100), shadow: { a: rnd() < 0.4 ? between(0.15, 0.4) : 0, dir: [between(-1, 1), between(-1, 1)], at: between(0, Math.hypot(W, H) * 0.6), soft: between(20, 80) } };
  const shiny = rnd() < 0.5; const out: string[] = [];
  for (let f = 0; f < frames; f++) {
    const at = dst.map(([x, y]): Pt => [x + between(-2, 2), y + between(-2, 2)]);
    const glint = shiny ? { x: between(0, LP.w), y: between(0, LP.h), r: between(6, 16), a: between(0.2, 0.6) } : undefined;
    const g = await camera(draw(LP, rows, { ...shot, Hm: homography(corners, at)!, glint }), between(0.3, 1.1), between(2, 7), Math.round(between(60, 90)));
    const name = `p${p}-${f}.jpg`; await sharp(Buffer.from(g.d), { raw: { width: g.w, height: g.h, channels: 1 } }).jpeg({ quality: 92 }).toFile(path.join(dir, name)); out.push(name);
  }
  return out;
}

/* ---------- Chrome, spoken to over the DevTools protocol ---------- */
type Msg = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };
class Cdp {
  private n = 0; private wait = new Map<number, { res: (v: Record<string, unknown>) => void; rej: (e: Error) => void }>(); private subs: ((m: Msg) => void)[] = [];
  constructor(private ws: WebSocket) { ws.onmessage = ev => { const m = JSON.parse(String(ev.data)) as Msg; if (m.id && this.wait.has(m.id)) { const w = this.wait.get(m.id)!; this.wait.delete(m.id); if (m.error) w.rej(new Error(m.error.message)); else w.res(m.result || {}); } else if (m.method) for (const f of this.subs) f(m); }; }
  on(f: (m: Msg) => void) { this.subs.push(f); }
  static open(url: string) { return new Promise<Cdp>((res, rej) => { const ws = new WebSocket(url); ws.onopen = () => res(new Cdp(ws)); ws.onerror = () => rej(new Error('no DevTools connection')); }); }
  send(method: string, params: Record<string, unknown> = {}, sessionId?: string) { return new Promise<Record<string, unknown>>((res, rej) => { const id = ++this.n; this.wait.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params, sessionId })); }); }
  close() { this.ws.close(); }
}

/** The page's camera: a worker that writes the papers' frames into a video track, 30 a second, so the camera costs the
    page's own (slowed) thread nothing, as a phone's camera does. Times are ms since 1970, the same in the page and the
    worker. The buzz (the paper read, with the sound off) and the island's phases are logged. */
const FAKE_CAMERA = `(() => {
  if (!location.href.startsWith(${JSON.stringify(APP)})) return;
  try { localStorage.setItem('easecan.sound', 'off'); } catch {}
  HTMLMediaElement.prototype.pause = function () {}; // headless shows a paused camera track as black: keep it moving
  const clock = () => performance.timeOrigin + performance.now();
  const RealWorker = window.Worker;
  const cam = window.__cam = { cur: -1, shownAt: 0, log: [], ready: false };
  let gen = null, feeder = null;
  const FEED = 'let frames = [], cur = -1, v = 0, w = null, pending = false, desk = null; const clock = () => performance.timeOrigin + performance.now();' +
    'onmessage = async e => { const m = e.data; if (m.writable) w = m.writable.getWriter(); if (m.urls) { frames = await Promise.all(m.urls.map(fr => Promise.all(fr.map(async u => createImageBitmap(await (await fetch(u)).blob()))))); postMessage({ loaded: frames.length }); } if ("show" in m) { cur = m.show; pending = cur >= 0; } };' +
    'const c = new OffscreenCanvas(${W}, ${H}), g = c.getContext("2d"); g.fillStyle = "rgb(70,58,48)"; g.fillRect(0, 0, ${W}, ${H}); desk = c.transferToImageBitmap(); let t = 0;' +
    'setInterval(async () => { if (!w) return; const s = frames[cur]; const b = s ? s[Math.floor(v++ / 3) % s.length] : desk; const f = new VideoFrame(b, { timestamp: (t += 33333) }); try { await w.write(f); } catch {} if (pending && s) { pending = false; postMessage({ shownAt: clock() }); } }, 33);';
  const make = () => {
    gen = new MediaStreamTrackGenerator({ kind: 'video' });
    feeder = new RealWorker(URL.createObjectURL(new Blob([FEED])));
    feeder.onmessage = e => { if (e.data.shownAt) cam.shownAt = e.data.shownAt; if (e.data.loaded) cam.ready = true; };
    feeder.postMessage({ writable: gen.writable }, [gen.writable]);
  };
  cam.load = urls => { if (!gen) make(); feeder.postMessage({ urls }); return true; };
  cam.show = i => { cam.cur = i; if (i >= 0) cam.shownAt = 0; feeder && feeder.postMessage({ show: i }); };
  const md = navigator.mediaDevices;
  md.getUserMedia = async c => { if (!c || !c.video) throw new DOMException('no camera', 'NotFoundError'); if (!gen) make(); return new MediaStream([gen.clone()]); };
  md.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'back', groupId: 'g', label: 'camera2 0, facing back', toJSON() { return this; } }];
  navigator.vibrate = () => { cam.log.push(['read', clock()]); return true; };
  // DevTools slows only the page, not its workers, where the sheet is found and read. So each worker's answers are held
  // back: every job takes SLOW times as long as it took here, one after another the way a busy worker takes them.
  const SLOW = ${RATE};
  if (SLOW > 1) {
    window.Worker = function (url, opts) {
      const w = new RealWorker(url, opts), sent = [], through = new WeakSet(); let realFree = 0, slowFree = 0; const post = w.postMessage.bind(w);
      w.postMessage = (m, t) => { sent.push(performance.now()); return post(m, t); };
      w.addEventListener('message', ev => {
        if (through.has(ev)) return; ev.stopImmediatePropagation();
        const now = performance.now(), at = sent.length ? sent.shift() : now, work = now - Math.max(at, realFree); realFree = now;
        const done = Math.max(at, slowFree) + work * SLOW; slowFree = done;
        setTimeout(() => { const e = new MessageEvent('message', { data: ev.data }); through.add(e); w.dispatchEvent(e); }, Math.max(0, done - now));
      });
      return w;
    };
    window.Worker.prototype = RealWorker.prototype;
  }
  const watch = () => new MutationObserver(ms => { for (const m of ms) { const el = m.target; if (el.classList && el.classList.contains('isl')) cam.log.push(['phase', el.getAttribute('data-phase'), clock()]); } })
    .observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-phase'] });
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
})();`;

(async () => {
  const dir = path.join(os.tmpdir(), 'easecan-look'); mkdirSync(dir, { recursive: true });
  const t0 = Date.now(); const urls: string[][] = [];
  for (let p = 0; p < N; p++) { const rows = student(); for (const dy of [620, 0]) urls.push((await photos(dir, urls.length, 3, rows, dy)).map(f => `http://localhost:${IMG}/${f}`)); } // the top of the page first, its bottom band below the frame; then all of it
  console.log(`${N} papers of ${ITEMS} questions (${E.paper}), drawn in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  const server = createServer((q, r) => { const f = path.join(dir, path.basename(q.url || '')); if (!existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': '*' }); r.end(readFileSync(f)); }).listen(IMG);

  const prof = path.join(os.tmpdir(), `easecan-pace-chrome-${Date.now()}`);
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--window-size=412,915', 'about:blank'], { stdio: 'ignore' });
  let ver: { webSocketDebuggerUrl: string } | null = null;
  for (let i = 0; i < 60 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${DBG}/json/version`)).json(); } catch { await sleep(250); } }
  if (!ver) throw new Error('Chrome did not start: ' + CHROME);
  const cdp = await Cdp.open(ver.webSocketDebuggerUrl);
  const { targetInfos } = await cdp.send('Target.getTargets') as { targetInfos: { targetId: string; type: string }[] };
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: targetInfos.find(t => t.type === 'page')!.targetId, flatten: true }) as { sessionId: string };
  const page = (m: string, p: Record<string, unknown> = {}) => cdp.send(m, p, sessionId);
  const js = async <T,>(expr: string): Promise<T> => { const r = await page('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }) as { result: { value: T }; exceptionDetails?: { text: string; exception?: { description?: string } } }; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const until = async <T,>(expr: string, ms: number, what: string): Promise<T> => { const end = Date.now() + ms; for (;;) { const v = await js<T>(expr).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(100); } };
  const open = async (url: string) => { await page('Page.navigate', { url }); await until<boolean>(`document.readyState === 'complete'`, 30000, 'page load ' + url); };
  try {
    await page('Page.enable'); await page('Runtime.enable');
    await page('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 2.625, mobile: true });
    await page('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await page('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36', platform: 'Linux armv8l' });
    await page('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 8 }).catch(() => console.log('(no core-count override in this Chrome)'));
    await page('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_CAMERA });

    // the processor, slowed: the page by DevTools, its workers by the camera script above (their answers held back)
    await open(`${APP}/grade/`);
    // a check that the page is slowed: the same sum before and after
    const busy = `(() => { const t = performance.now(); let s = 0; for (let i = 0; i < 3e7; i++) s += Math.sqrt(i); return performance.now() - t; })()`;
    const p1 = await js<number>(busy); await page('Emulation.setCPUThrottlingRate', { rate: RATE }); const p2 = await js<number>(busy);
    console.log(`the page's thread: a sum took ${p1.toFixed(0)} ms, then ${p2.toFixed(0)} ms (${(p2 / p1).toFixed(1)}x); workers held back ${RATE}x; cores seen: ${await js<number>('navigator.hardwareConcurrency')}`);

    // the exam, put where the app keeps its exams (idb-keyval), then the camera opened on its Scan tab
    await js(`new Promise((res, rej) => { const q = indexedDB.open('keyval-store'); q.onupgradeneeded = () => q.result.createObjectStore('keyval'); q.onerror = () => rej(q.error);
      q.onsuccess = () => { const t = q.result.transaction('keyval', 'readwrite'); t.objectStore('keyval').put(${JSON.stringify([E])}, 'grade:exams'); t.oncomplete = () => res(true); t.onerror = () => rej(t.error); }; })`);
    await open(`${APP}/grade/exam/?id=${E.id}`);
    const click = (label: string) => js<boolean>(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(label)} || b.getAttribute('aria-label') === ${JSON.stringify(label)}); if (b) b.click(); return !!b; })()`);
    await until<boolean>(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Scan')`, 30000, 'the Scan tab');
    await click('Scan');
    await until<boolean>(`[...document.querySelectorAll('button')].some(b => /Open camera|Use this camera/.test(b.textContent))`, 15000, 'the camera button');
    await js(`[...document.querySelectorAll('button')].find(b => /Open camera|Use this camera/.test(b.textContent)).click()`);
    await js(`window.__cam.load(${JSON.stringify(urls)})`); await until<boolean>(`window.__cam.ready`, 60000, 'the photos');
    await until<boolean>(`document.querySelector('.isl')?.dataset.phase === 'find'`, 20000, 'the camera');
    await sleep(1500); // the reader's workers start

    const rows: { read: number; score: number; flags: string }[] = [];
    const shot = async (name: string) => { const r = await page('Page.captureScreenshot', { format: 'png' }) as { data: string }; writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.data, 'base64')); };
    const text = `document.querySelector('.isl')?.textContent?.replace(/\\s+/g, ' ').trim().slice(0, 50) || ''`;
    for (let i = 0; i < N; i++) {
      await js(`(window.__cam.show(-1), 0)`); await sleep(1000); // the teacher swaps the papers: a second of desk
      await js(`(window.__cam.log = [], window.__cam.show(${2 * i}), 0)`); await sleep(1800); // the top of the page comes in first
      const before = await js<string>(text); const early = await js<boolean>(`window.__cam.log.some(x => x[0] === 'phase' && (x[1] === 'read' || x[1] === 'got'))`);
      if (i === 0) await shot('1-top-only');
      await js(`(window.__cam.log = [], window.__cam.show(${2 * i + 1}), 0)`);
      const hints: string[] = []; let t: { shown: number; read: number; got: number; phase: string } | null = null; const end = Date.now() + 30000; let framed = false;
      while (!t) {
        const v = await js<{ done: typeof t; hint: string }>(`(() => { const c = window.__cam, r = c.log.find(x => x[0] === 'read'), g = c.log.find(x => x[0] === 'phase' && (x[1] === 'got' || x[1] === 'partial')); return { done: g && c.shownAt ? { shown: c.shownAt, read: r ? r[1] : 0, got: g[2], phase: g[1] } : null, hint: ${text} }; })()`);
        if (v.hint && hints[hints.length - 1] !== v.hint) hints.push(v.hint);
        if (i === 0 && !framed && /Hold still|Closer reads better/.test(v.hint)) { framed = true; await shot('2-whole-page'); await sleep(350); await shot('2b-whole-page-later'); }
        t = v.done; if (!t) { if (Date.now() > end) throw new Error(`paper ${i + 1}: not read in 30 s; hints: ${hints.join(' → ')}`); await sleep(80); }
      }
      if (i === 0) {
        // the splash: the wave held at 0.5 s and 1 s into its run for a still; and nothing of the old still-picture disc
        const w = await js<{ warp: number; waves: number }>(`({ warp: document.querySelectorAll('.cam-warp').length, waves: document.querySelectorAll('.cam-burst .cam-wave').length })`);
        for (const ms of [500, 1000]) {
          await js(`(document.querySelectorAll('.cam-wave').forEach(el => el.getAnimations().forEach(a => { a.pause(); a.currentTime = ${ms}; })), 0)`); await sleep(150);
          await shot(`3-wave-${ms}ms`);
        }
        await js(`(document.querySelectorAll('.cam-wave').forEach(el => el.getAnimations().forEach(a => a.play())), 0)`);
        console.log(`splash: ${w.waves} clay wave, ${w.warp} still-picture discs`);
      }
      const said = await js<string>(text);
      rows.push({ read: (t.read - t.shown) / 1000, score: (t.got - t.shown) / 1000, flags: said });
      console.log(`paper ${i + 1}: top only → "${before}"${early ? ' (READ EARLY)' : ''}; whole → read in ${((t.read - t.shown) / 1000).toFixed(2)} s, score at ${((t.got - t.shown) / 1000).toFixed(2)} s; hints: ${hints.join(' → ')}`);
      await click('Next');
    }
    const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
    const sum = { rate: RATE, papers: N, items: ITEMS, read: +med(rows.map(r => r.read)).toFixed(2), score: +med(rows.map(r => r.score)).toFixed(2), slowest: +Math.max(...rows.map(r => r.score)).toFixed(2) };
    console.log(`processor slowed ${RATE}x: median ${sum.read} s to read a paper, ${sum.score} s to its score on screen; slowest ${sum.slowest} s`);
    const out = arg('--out', ''); if (out) writeFileSync(out, JSON.stringify({ ...sum, rows }, null, 1));
  } finally {
    await cdp.send('Browser.close').catch(() => {}); cdp.close(); server.close(); chrome.kill();
    await sleep(800); try { rmSync(prof, { recursive: true, force: true }); } catch { /* Chrome still letting go */ }
  }
})().catch(e => { console.error(e); process.exit(1); });
