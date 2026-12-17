'use client';
/* Answer sheet: pick the paper, how many ID digits, and print. Several sheets go on one page with light cut lines. */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Warning } from '@phosphor-icons/react';
import Icon from '@/components/Icon';
import { GradeExam, layoutOf } from '@/lib/omr/store';
import { PaperId, PAPERS, sheetSvg } from '@/lib/omr/sheet';

export default function SheetTab({ e, set }: { e: GradeExam; set: (f: (e: GradeExam) => GradeExam) => void }) {
  const L = useMemo(() => layoutOf(e), [e]);
  const svg = useMemo(() => sheetSvg(L), [L]);
  const P = PAPERS[e.paper];
  const per = P.page.cols * P.page.rows;
  const [copies, setCopies] = useState(per * 10);
  const [printing, setPrinting] = useState(false);
  const patch = (p: Partial<GradeExam>) => set(x => ({ ...x, ...p, updated: Date.now() }));
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 80);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', done); };
  }, [printing]);
  const pages = Math.max(1, Math.ceil(copies / per));
  const portrait = L.h >= L.w; const pw = 560 * L.w / L.h;
  return (
    <div className="g-panel s-grid">
      <div className="card stack" style={{ gap: 16 }}>
        <div className="field">Paper
          <div className="seg" style={{ flexWrap: 'wrap' }}>
            {(Object.keys(PAPERS) as PaperId[]).map(k => <button key={k} aria-pressed={e.paper === k} onClick={() => patch({ paper: k })} title={PAPERS[k].hint}>{PAPERS[k].label}</button>)}
          </div>
          <span className="faint">{P.hint}. Print at 100% (actual size); a little scaling still scans.</span>
        </div>
        <div className="field">Student ID digits
          <div className="row" style={{ gap: 10 }}>
            <span className="stepper"><button onClick={() => patch({ idDigits: Math.max(0, e.idDigits - 1) })} aria-label="Fewer digits">−</button><span>{e.idDigits}</span><button onClick={() => patch({ idDigits: Math.min(10, e.idDigits + 1) })} aria-label="More digits">+</button></span>
            <span className="faint">{e.idDigits ? 'Students fill their ID; you can also pick names by hand.' : 'No ID area: you pick each name after scanning.'}</span>
          </div>
        </div>
        <label className="field">Title<input className="input" value={e.title} onChange={ev => patch({ title: ev.target.value })} /></label>
        <label className="field">Line under the title<input className="input" value={e.subtitle} onChange={ev => patch({ subtitle: ev.target.value })} placeholder="Course · Section · Term" /></label>
        {L.small && (
          <div className="row" style={{ gap: 8, alignItems: 'flex-start', padding: 10, borderRadius: 10, background: 'var(--mark-yellow-bg)', color: '#8a5a12', fontSize: 12 }}>
            <Icon i={Warning} s={16} w="fill" /><span>Bubbles are {(L.pitch * 0.72).toFixed(1)} mm. They still scan, but {P.label === '¼ long' ? '½ long' : 'a bigger paper'} gives bigger bubbles and easier reads from far away.</span>
          </div>
        )}
        <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: 1 }}>Sheets to print<input className="input" type="number" min={1} max={400} value={copies} onChange={ev => setCopies(Math.max(1, Math.min(400, +ev.target.value || 1)))} /></label>
          <button className="btn teal" onClick={() => setPrinting(true)}><Icon i={Printer} s={16} />Print {pages} page{pages > 1 ? 's' : ''}</button>
        </div>
        <span className="faint" style={{ fontSize: 12 }}>{per > 1 ? `${per} sheets per ${P.page.w === 216 ? 'long' : 'A4'} page, with cut lines.` : 'One sheet per page.'} Cutting a little off an edge is fine: any two of the eight black marks are enough.</span>
      </div>
      <div className="s-preview">
        <div key={e.paper} className="s-paper" style={{ maxWidth: portrait ? pw : 680, aspectRatio: `${L.w} / ${L.h}` }} dangerouslySetInnerHTML={{ __html: svg }} />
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
