'use client';
/* Answer sheet: pick the paper (long, short or A4) and how it is cut (whole, ½, ¼), then print. A cut too small for
   this many questions is not offered: its bubbles would be too small to fill neatly and read reliably. Several sheets
   go on one page with light cut lines; the preview shows one sheet, or the printed page, and zooms in place. */
import { ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Ico from '@/components/icons';
import { fitLine, GradeExam, HEAD_MAX, layoutOf, SUB_MAX } from '@/lib/omr/store';
import { PaperId, PAPERS, sheetSvg, SheetLayout, stockOf, STOCKS } from '@/lib/omr/sheet';

const mm = (v: number) => v.toFixed(1).replace(/\.0$/, '');

/** one printed page: the sheets in their places, with cut lines */
function PageView({ L, paper }: { L: SheetLayout; paper: PaperId }) {
  const P = PAPERS[paper]; const svg = useMemo(() => sheetSvg(L, { outline: P.page.cols * P.page.rows > 1 }), [L, P]);
  return (
    <div className="s-page" style={{ aspectRatio: `${P.page.w} / ${P.page.h}` }}>
      {Array.from({ length: P.page.cols * P.page.rows }, (_, i) => {
        const c = i % P.page.cols, r = Math.floor(i / P.page.cols);
        return <div key={i} style={{ left: `${(100 * c * P.w) / P.page.w}%`, top: `${(100 * r * P.h) / P.page.h}%`, width: `${(100 * P.w) / P.page.w}%`, height: `${(100 * P.h) / P.page.h}%` }} dangerouslySetInnerHTML={{ __html: svg }} />;
      })}
    </div>
  );
}

const ZOOMS = [1, 1.5, 2, 3, 4];
/** The preview stage: the paper fitted to the panel, zoomed in place. + and − step the zoom (around the middle), a
    double click zooms to that spot and back, Ctrl + wheel or a trackpad pinch zooms smoothly. Zoomed in, the paper is
    dragged with the mouse, or scrolled with a finger. */
function Preview({ ratio, reset, bar, children }: { ratio: number; reset: string; bar: ReactNode; children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0); // the paper's width when it fits, in px
  const [z, setZ] = useState(1); const zr = useRef(1); zr.current = z;
  const drag = useRef<{ x: number; y: number; l: number; t: number } | null>(null);
  useEffect(() => setZ(1), [reset]);
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return;
    const measure = () => {
      const phone = window.innerWidth <= 720;
      const maxH = phone ? Math.min(window.innerHeight * 0.6, 560) : Math.max(320, Math.min(window.innerHeight - 250, 720));
      setFit(Math.round(Math.max(120, Math.min(el.clientWidth - 24, (maxH - 24) * ratio))));
    };
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [ratio]);
  /** zoom to `to`, keeping the point under (cx, cy) on screen where it is */
  const zoomTo = (to: number, cx?: number, cy?: number) => {
    const el = stage.current; if (!el) return;
    const nz = Math.min(4, Math.max(1, Math.round(to * 100) / 100)); if (nz === zr.current) return;
    const r = el.getBoundingClientRect(); const px = (cx ?? r.left + r.width / 2) - r.left, py = (cy ?? r.top + r.height / 2) - r.top;
    const fx = (el.scrollLeft + px) / el.scrollWidth, fy = (el.scrollTop + py) / el.scrollHeight;
    zr.current = nz; setZ(nz);
    requestAnimationFrame(() => { el.scrollLeft = fx * el.scrollWidth - px; el.scrollTop = fy * el.scrollHeight - py; });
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
          <button className="s-zoom-v" onClick={() => zoomTo(1)} disabled={z <= 1} title="Fit">{Math.round(z * 100)}%</button>
          <button className="btn ghost icon sm" onClick={() => step(1)} disabled={z >= 4} aria-label="Zoom in"><Ico n="plus" s={17} /></button>
        </div>
      </div>
      <div ref={stage} className="s-stage" data-zoomed={z > 1 || undefined} style={{ height: fit ? Math.round(fit / ratio) + 24 : undefined }}
        onDoubleClick={ev => zoomTo(zr.current > 1 ? 1 : 2.5, ev.clientX, ev.clientY)}
        onPointerDown={ev => { const el = stage.current; if (!el || zr.current <= 1 || ev.pointerType !== 'mouse' || ev.button) return; drag.current = { x: ev.clientX, y: ev.clientY, l: el.scrollLeft, t: el.scrollTop }; el.setPointerCapture(ev.pointerId); }}
        onPointerMove={ev => { const d = drag.current, el = stage.current; if (!d || !el) return; el.scrollLeft = d.l - (ev.clientX - d.x); el.scrollTop = d.t - (ev.clientY - d.y); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <div className="s-canvas"><div className="s-fitbox" style={{ width: fit * z || undefined }}>{children}</div></div>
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
  // how this exam fits every paper, for the picker
  const fits = useMemo(() => Object.fromEntries((Object.keys(PAPERS) as PaperId[]).map(p => [p, layoutOf({ ...e, paper: p })])) as Record<PaperId, SheetLayout>, [e]);
  const P = PAPERS[e.paper] || PAPERS['q-folio'];
  const stock = stockOf(e.paper);
  const per = P.page.cols * P.page.rows;
  const [copies, setCopies] = useState(per * 10);
  const [printing, setPrinting] = useState(false);
  const [view, setView] = useState<'sheet' | 'page'>('sheet');
  const patch = (p: Partial<GradeExam>) => set(x => ({ ...x, ...p, updated: Date.now() }));
  const pickStock = (id: string) => {
    const st = STOCKS.find(s => s.id === id)!;
    // the smallest cut with comfortable bubbles, else the smallest that still reads, else the whole sheet
    const best = [...st.cuts].reverse().find(c => fits[c.paper].fit === 'ok') || [...st.cuts].reverse().find(c => fits[c.paper].fit !== 'too-small') || st.cuts[0];
    patch({ paper: best.paper });
  };
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 80);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);
  const pages = Math.max(1, Math.ceil(copies / per));
  const nQ = L.rows.length;
  const bubble = L.pitch * 0.72;
  const tooSmall = L.fit === 'too-small';

  const better = stock.cuts.find(c => fits[c.paper].fit === 'ok');
  return (
    <div className="g-panel s-grid">
      <div className="s-form">
        <div className="field">Paper
          <div className="seg s-seg">
            {STOCKS.map(st => <button key={st.id} aria-pressed={stock.id === st.id} onClick={() => pickStock(st.id)} title={st.hint}>{st.label}</button>)}
          </div>
        </div>
        <div className="field">Size
          <div className="seg s-seg">
            {stock.cuts.map(c => {
              const f = fits[c.paper]; const off = f.fit === 'too-small';
              return (
                <button key={c.paper} aria-pressed={e.paper === c.paper} disabled={off && e.paper !== c.paper} onClick={() => patch({ paper: c.paper })}
                  title={off ? `Too small for ${nQ} items` : `${PAPERS[c.paper].hint}; bubbles ${mm(f.pitch * 0.72)} mm`}>{c.label}</button>
              );
            })}
          </div>
        </div>
        <p className="s-fit" data-fit={L.fit}>
          <Ico n={L.fit === 'ok' ? 'check' : 'warn'} s={18} />
          <span>{L.fit === 'ok' ? `${mm(bubble)} mm bubbles. Reads from 30 to 60 cm.`
            : L.fit === 'small' ? `${mm(bubble)} mm bubbles. Scan from 30 to 40 cm${better ? `, or print ${better.label === 'Whole' ? 'a whole sheet' : better.label}` : ''}.`
            : `Too small for ${nQ} items. Pick a bigger size.`}</span>
        </p>
        <LimitField label="Header" value={e.title} max={HEAD_MAX} onChange={title => patch({ title })} />
        <LimitField label="Subheader" value={e.subtitle} max={SUB_MAX} placeholder="Course · Section" onChange={subtitle => patch({ subtitle })} />
        <div className="s-print">
          <label className="field">Sheets<input className="input" type="number" inputMode="numeric" min={1} max={400} value={copies} onChange={ev => setCopies(Math.max(1, Math.min(400, +ev.target.value || 1)))} /></label>
          <button className="btn primary" onClick={() => setPrinting(true)} disabled={tooSmall}><Ico n="printer" s={19} />Print {pages} page{pages > 1 ? 's' : ''}</button>
        </div>
        <p className="s-foot">{per > 1 ? `${per} to a page, with cut lines. ` : ''}Print at 100%.</p>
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
            ? <PageView L={L} paper={e.paper} />
            : <div key={e.paper} className="s-paper" style={{ aspectRatio: `${L.w} / ${L.h}` }} dangerouslySetInnerHTML={{ __html: svg }} />}
        </Preview>
      </div>

      {printing && createPortal(
        <div className="print-root">
          <style>{`@page { size: ${P.page.w}mm ${P.page.h}mm; margin: 0; }`}</style>
          {Array.from({ length: pages }, (_, pg) => (
            <div key={pg} className="print-page" style={{ width: `${P.page.w}mm`, height: `${P.page.h}mm` }}>
              {Array.from({ length: Math.min(per, copies - pg * per) }, (_, i) => {
                const c = i % P.page.cols, r = Math.floor(i / P.page.cols);
                return <div key={i} style={{ position: 'absolute', left: `${c * P.w}mm`, top: `${r * P.h}mm`, width: `${P.w}mm`, height: `${P.h}mm` }} dangerouslySetInnerHTML={{ __html: sheetSvg(L, { outline: per > 1 }) }} />;
              })}
            </div>
          ))}
        </div>, document.body)}
    </div>
  );
}
