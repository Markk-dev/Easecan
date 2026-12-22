'use client';
/* Answer sheet: pick the paper (long, short or A4) and how it is cut (whole, ½, ¼), then print. A cut too small for
   this many questions is not offered: its bubbles would be too small to fill neatly and read reliably. Several sheets
   go on one page with light cut lines; the preview shows one sheet, or the printed page, and zooms in place. */
import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Ico from '@/components/icons';
import { fitLine, GradeExam, HEAD_MAX, layoutOf, SUB_MAX } from '@/lib/omr/store';
import { pageCssSize, pageSvg, PaperId, PAPERS, sheetSvg, SheetLayout, stockOf, STOCKS } from '@/lib/omr/sheet';

const mm = (v: number) => v.toFixed(1).replace(/\.0$/, '');
const escHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const ZOOMS = [1, 1.5, 2, 3, 4];
/** The preview stage: the paper fitted to the panel, zoomed in place. + and − step the zoom (around the middle), a
    double click zooms to that spot and back, Ctrl + wheel or a trackpad pinch zooms smoothly. Zoomed in, the paper is
    dragged with the mouse, or scrolled with a finger. */
function Preview({ ratio, reset, bar, children }: { ratio: number; reset: string; bar: ReactNode; children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null); const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0); // the paper's width when it fits, in px
  const [z, setZ] = useState(1); const zr = useRef(1); zr.current = z;
  const drag = useRef<{ x: number; y: number; l: number; t: number } | null>(null);
  const win = useRef({ w: 0, h: 0 });
  useEffect(() => setZ(1), [reset]);
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return;
    // Nothing the paper does may change what it is measured against, or it chases its own size and shakes. So the width is
    // the stage's outer one, rounded down (its inner width shrinks when a scrollbar shows, and rounds up past the edge),
    // and on a touch screen the window's height counts again only once its width changes: the browser's address bar
    // sliding away under a scrolling finger is not a new size.
    const measure = () => {
      if (win.current.w !== window.innerWidth || !matchMedia('(pointer: coarse)').matches) win.current = { w: window.innerWidth, h: window.innerHeight };
      const { w, h } = win.current;
      const maxH = w <= 720 ? Math.min(h * 0.6, 560) : Math.max(320, Math.min(h - 250, 720));
      setFit(Math.floor(Math.max(120, Math.min(el.getBoundingClientRect().width - 24, (maxH - 24) * ratio))));
    };
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [ratio]);
  /** zoom to `to`, keeping the point under (cx, cy) on screen where it is */
  const zoomTo = (to: number, cx?: number, cy?: number) => {
    const el = stage.current; if (!el) return;
    const nz = Math.min(4, Math.max(1, Math.round(to * 100) / 100)); if (nz === zr.current) return;
    const r = el.getBoundingClientRect(); const px = (cx ?? r.left + r.width / 2), py = (cy ?? r.top + r.height / 2);
    const b = box.current; if (!b) return;
    b.getAnimations().forEach(a => a.cancel());
    const b0 = b.getBoundingClientRect(); const fx = (px - b0.left) / b0.width, fy = (py - b0.top) / b0.height; // the point, as a share of the paper
    const from = zr.current; zr.current = nz;
    // the new size is laid out at once and scrolled so the same spot of the paper is under the point; only the look of
    // the change is eased, as a scale about that spot
    flushSync(() => setZ(nz));
    const b1 = b.getBoundingClientRect();
    el.scrollLeft += b1.left + fx * b1.width - px; el.scrollTop += b1.top + fy * b1.height - py;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // the scale origin that makes the first frame exactly the old view, even where scrolling stopped at an edge
    const b2 = b.getBoundingClientRect(); const k = from / nz;
    const ox = (b0.left - b2.left) / (1 - k), oy = (b0.top - b2.top) / (1 - k);
    b.animate([{ transform: `scale(${from / nz})`, transformOrigin: `${ox}px ${oy}px` }, { transform: 'none', transformOrigin: `${ox}px ${oy}px` }], { duration: 260, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  };
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const wheel = (ev: WheelEvent) => { if (!ev.ctrlKey && !ev.metaKey) return; ev.preventDefault(); zoomTo(zr.current * Math.exp(-ev.deltaY * 0.01), ev.clientX, ev.clientY); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  const step = (d: 1 | -1) => zoomTo(d > 0 ? (ZOOMS.find(v => v > zr.current + 0.01) ?? 4) : ([...ZOOMS].reverse().find(v => v < zr.current - 0.01) ?? 1));
  return (
    <>
      <div className="s-preview-bar">
        {bar}
        <div className="s-zoom" role="group" aria-label="Zoom">
          <button className="btn ghost icon sm" onClick={() => step(-1)} disabled={z <= 1} aria-label="Zoom out"><Ico n="minus" s={17} /></button>
          <button className="s-zoom-v" onClick={() => zoomTo(1)} disabled={z <= 1} data-tip="Fit the page">{Math.round(z * 100)}%</button>
          <button className="btn ghost icon sm" onClick={() => step(1)} disabled={z >= 4} aria-label="Zoom in"><Ico n="plus" s={17} /></button>
        </div>
      </div>
      <div ref={stage} className="s-stage" data-zoomed={z > 1 || undefined} style={{ height: fit ? Math.ceil(fit / ratio) + 24 : undefined }}
        onDoubleClick={ev => zoomTo(zr.current > 1 ? 1 : 2.5, ev.clientX, ev.clientY)}
        onPointerDown={ev => { const el = stage.current; if (!el || zr.current <= 1 || ev.pointerType !== 'mouse' || ev.button) return; drag.current = { x: ev.clientX, y: ev.clientY, l: el.scrollLeft, t: el.scrollTop }; el.setPointerCapture(ev.pointerId); }}
        onPointerMove={ev => { const d = drag.current, el = stage.current; if (!d || !el) return; el.scrollLeft = d.l - (ev.clientX - d.x); el.scrollTop = d.t - (ev.clientY - d.y); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <div className="s-canvas"><div ref={box} className="s-fitbox" style={{ width: fit * z || undefined, visibility: fit ? undefined : 'hidden' }}>{children}</div></div>
      </div>
    </>
  );
}

/** a field with its character count; past the limit the count turns clay and offers to shorten the line */
function LimitField({ label, value, max, placeholder, onChange }: { label: string; value: string; max: number; placeholder?: string; onChange: (v: string) => void }) {
  const over = value.length > max;
  return (
    <label className="field">
      <span className="f-head">{label}<em className="f-count" data-over={over || undefined}>{value.length}/{max}</em></span>
      <input className="input" value={value} maxLength={Math.max(max, value.length)} placeholder={placeholder} aria-invalid={over || undefined} onChange={ev => onChange(ev.target.value)} />
      {over && <span className="f-over">Too long to print whole. <button type="button" className="link" onClick={ev => { ev.preventDefault(); onChange(fitLine(value, max)); }}>Shorten it</button></span>}
    </label>
  );
}

export default function SheetTab({ e, set }: { e: GradeExam; set: (f: (e: GradeExam) => GradeExam) => void }) {
  const L = useMemo(() => layoutOf(e), [e]);
  const svg = useMemo(() => sheetSvg(L), [L]);
  const pageMarkup = useMemo(() => pageSvg(L, e.paper), [L, e.paper]);
  // how this exam fits every paper, for the picker
  const fits = useMemo(() => Object.fromEntries((Object.keys(PAPERS) as PaperId[]).map(p => [p, layoutOf({ ...e, paper: p })])) as Record<PaperId, SheetLayout>, [e]);
  const P = PAPERS[e.paper] || PAPERS['q-folio'];
  const stock = stockOf(e.paper);
  const per = P.page.cols * P.page.rows;
  const [pages, setPages] = useState(1);
  const [view, setView] = useState<'sheet' | 'page'>('sheet');
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const patch = (p: Partial<GradeExam>) => set(x => ({ ...x, ...p, updated: Date.now() }));
  const pickStock = (id: string) => {
    const st = STOCKS.find(s => s.id === id)!;
    // the smallest cut with comfortable bubbles, else the smallest that still reads, else the whole sheet
    const best = [...st.cuts].reverse().find(c => fits[c.paper].fit === 'ok') || [...st.cuts].reverse().find(c => fits[c.paper].fit !== 'too-small') || st.cuts[0];
    patch({ paper: best.paper });
  };
  useEffect(() => () => { frameRef.current?.remove(); frameRef.current = null; }, []);
  const print = useCallback(() => {
    frameRef.current?.remove();
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
    document.body.appendChild(iframe);
    frameRef.current = iframe;
    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) { iframe.remove(); frameRef.current = null; return; }
    const title = `${e.title || 'Answer sheet'} — ${P.label}`;
    const body = Array.from({ length: pages }, () => `<div class="p">${pageMarkup}</div>`).join('');
    // Print from an isolated document so app styles never interfere and @page sits directly in <head>.
    // Sizing each page to calc(100vh - 0.5mm) with preserveAspectRatio="xMidYMid meet" prints full-size on matching
    // stock and avoids spilling onto an extra blank sheet if a printer driver defaults to a shorter paper size.
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>
@page { size: ${pageCssSize(e.paper)}; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; width: 100%; background: #fff; font-size: 0; line-height: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.p { width: 100%; height: calc(100vh - 0.5mm); overflow: hidden; display: block; break-after: page; page-break-after: always; break-inside: avoid; page-break-inside: avoid; }
.p:last-child { break-after: auto; page-break-after: auto; }
.p > svg { width: 100%; height: 100%; display: block; }
</style></head><body>${body}</body></html>`;
    const cleanup = () => {
      if (frameRef.current === iframe) frameRef.current = null;
      iframe.remove();
    };
    let started = false;
    const run = () => {
      if (started || frameRef.current !== iframe) return;
      started = true;
      win.addEventListener('afterprint', cleanup, { once: true });
      win.focus();
      win.print();
    };
    iframe.onload = () => requestAnimationFrame(() => setTimeout(run, 40));
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(run, 250);
  }, [e.paper, e.title, P.label, pageMarkup, pages]);
  const nQ = L.rows.length;
  const bubble = L.pitch * 0.72;
  const tooSmall = L.fit === 'too-small';

  const better = stock.cuts.find(c => fits[c.paper].fit === 'ok');
  return (
    <div className="g-panel s-grid">
      <div className="s-form">
        <div className="field">Paper
          <div className="seg s-seg">
            {STOCKS.map(st => <button key={st.id} aria-pressed={stock.id === st.id} onClick={() => pickStock(st.id)} data-tip={st.hint}>{st.label}</button>)}
          </div>
        </div>
        <div className="field">Size
          <div className="seg s-seg">
            {stock.cuts.map(c => {
              const f = fits[c.paper]; const off = f.fit === 'too-small';
              return (
                <button key={c.paper} aria-pressed={e.paper === c.paper} disabled={off && e.paper !== c.paper} onClick={() => patch({ paper: c.paper })}
                  data-tip={off ? `Too small for ${nQ} items` : `${PAPERS[c.paper].hint}; bubbles ${mm(f.pitch * 0.72)} mm`}>{c.label}</button>
              );
            })}
          </div>
        </div>
        <p className="s-fit" data-fit={L.fit}>
          <Ico n={L.fit === 'ok' ? 'check' : 'warn'} s={18} />
          <span>{L.fit === 'ok' ? `${mm(bubble)} mm bubbles, easy for a phone to read.`
            : L.fit === 'small' ? `${mm(bubble)} mm bubbles. Scan up close${better ? `, or print ${better.label === 'Whole' ? 'a whole sheet' : better.label}` : ''}.`
            : `Too small for ${nQ} items. Pick a bigger size.`}</span>
        </p>
        <LimitField label="Header" value={e.title} max={HEAD_MAX} onChange={title => patch({ title })} />
        <LimitField label="Subheader" value={e.subtitle} max={SUB_MAX} placeholder="Course · Section" onChange={subtitle => patch({ subtitle })} />
        <div className="s-print">
          <label className="field">Pages<input className="input" type="number" inputMode="numeric" min={1} max={100} value={pages} onChange={ev => setPages(Math.max(1, Math.min(100, +ev.target.value || 1)))} /></label>
          <button className="btn primary" onClick={print} disabled={tooSmall}><Ico n="printer" s={19} />Print {pages} page{pages > 1 ? 's' : ''}</button>
        </div>
        <p className="s-foot">
          {per > 1 ? `${pages * per} sheets (${per} per page, with cut lines). ` : ''}
          {stock.id === 'long' ? 'Choose Long / Folio (8.5 × 13 in) in the dialog if your printer defaults to Letter.' : 'Print at Default or 100% scale.'}
        </p>
      </div>

      <div className="s-preview">
        <Preview ratio={view === 'page' && per > 1 ? P.page.w / P.page.h : L.w / L.h} reset={`${e.paper}-${view}`} bar={<>
          <div className="seg" role="tablist" aria-label="Preview">
            <button role="tab" aria-pressed={view === 'sheet'} aria-selected={view === 'sheet'} onClick={() => setView('sheet')}>Sheet</button>
            <button role="tab" aria-pressed={view === 'page'} aria-selected={view === 'page'} onClick={() => setView('page')} disabled={per === 1}>Page</button>
          </div>
          <span className="s-size">{PAPERS[e.paper].label} · {nQ} items</span>
        </>}>
          {view === 'page' && per > 1
            ? <div key={`${e.paper}-page`} className="s-page" style={{ aspectRatio: `${P.page.w} / ${P.page.h}` }} dangerouslySetInnerHTML={{ __html: pageMarkup }} />
            : <div key={e.paper} className="s-paper" style={{ aspectRatio: `${L.w} / ${L.h}` }} dangerouslySetInnerHTML={{ __html: svg }} />}
        </Preview>
      </div>
    </div>
  );
}
