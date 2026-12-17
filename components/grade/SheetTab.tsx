'use client';
/* Answer sheet: pick the paper (long, short or A4) and how it is cut (whole, ½, ¼), then print. A cut too small for
   this many questions is not offered: its bubbles would be too small to fill neatly and read reliably. Several sheets
   go on one page with light cut lines; the preview shows one sheet, or the printed page. */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Ico from '@/components/icons';
import Panel from './Panel';
import { GradeExam, layoutOf } from '@/lib/omr/store';
import { PaperId, PAPERS, sheetSvg, SheetLayout, stockOf, STOCKS } from '@/lib/omr/sheet';

const mm = (v: number) => v.toFixed(1).replace(/\.0$/, '');

/** one printed page: the sheets in their places, with cut lines */
function PageView({ L, paper }: { L: SheetLayout; paper: PaperId }) {
  const P = PAPERS[paper]; const svg = useMemo(() => sheetSvg(L, { outline: P.page.cols * P.page.rows > 1 }), [L, P]);
  return (
    <div className="s-page" style={{ aspectRatio: `${P.page.w} / ${P.page.h}`, width: `min(100%, calc((100dvh - 240px) * ${(P.page.w / P.page.h).toFixed(4)}))` }}>
      {Array.from({ length: P.page.cols * P.page.rows }, (_, i) => {
        const c = i % P.page.cols, r = Math.floor(i / P.page.cols);
        return <div key={i} style={{ left: `${(100 * c * P.w) / P.page.w}%`, top: `${(100 * r * P.h) / P.page.h}%`, width: `${(100 * P.w) / P.page.w}%`, height: `${(100 * P.h) / P.page.h}%` }} dangerouslySetInnerHTML={{ __html: svg }} />;
      })}
    </div>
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
  const [big, setBig] = useState(false);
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
  const portrait = L.h >= L.w;
  const nQ = L.rows.length; const nC = Math.max(2, ...L.rows.map(r => r.bubbles.length));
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
        <label className="field">Title<input className="input" value={e.title} onChange={ev => patch({ title: ev.target.value })} /></label>
        <label className="field">Second line<input className="input" value={e.subtitle} onChange={ev => patch({ subtitle: ev.target.value })} placeholder="Course · Section · Term" /></label>
        <div className="s-print">
          <label className="field">Sheets<input className="input" type="number" inputMode="numeric" min={1} max={400} value={copies} onChange={ev => setCopies(Math.max(1, Math.min(400, +ev.target.value || 1)))} /></label>
          <button className="btn primary" onClick={() => setPrinting(true)} disabled={tooSmall}><Ico n="printer" s={19} />Print {pages} page{pages > 1 ? 's' : ''}</button>
        </div>
        <p className="s-foot">{per > 1 ? `${per} to a page, with cut lines. ` : ''}Print at 100%.</p>
      </div>

      <div className="s-preview">
        <div className="s-preview-bar">
          <div className="seg" role="tablist" aria-label="Preview">
            <button role="tab" aria-pressed={view === 'sheet'} aria-selected={view === 'sheet'} onClick={() => setView('sheet')}>Sheet</button>
            <button role="tab" aria-pressed={view === 'page'} aria-selected={view === 'page'} onClick={() => setView('page')} disabled={per === 1}>Page</button>
          </div>
          <span className="s-size">{PAPERS[e.paper].label} · {nQ} items, A–{'ABCDEFGH'[nC - 1]}</span>
          <button className="btn ghost icon sm" onClick={() => setBig(true)} aria-label="Enlarge" title="Enlarge"><Ico n="expand" s={18} /></button>
        </div>
        <div className="s-stage" data-view={view}>
          {view === 'page' && per > 1
            ? <PageView L={L} paper={e.paper} />
            : <div key={e.paper} className="s-paper" style={{ maxWidth: portrait ? `${(100 * L.w) / L.h * 0.62}vh` : '100%', aspectRatio: `${L.w} / ${L.h}` }} dangerouslySetInnerHTML={{ __html: svg }} />}
        </div>
      </div>

      <Panel open={big} onClose={() => setBig(false)} title={PAPERS[e.paper].label} width={860}>
        <div className="s-paper s-paper-big" style={{ aspectRatio: `${L.w} / ${L.h}` }} dangerouslySetInnerHTML={{ __html: svg }} />
      </Panel>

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
