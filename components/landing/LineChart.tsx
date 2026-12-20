'use client';
/* A line chart for the Accuracy page. The lines are SVG stretched over the plot; everything with letters is HTML, so it
   keeps its size at every width. Point at it, tap it or use the arrow keys to read one step; "Show the numbers" has the
   same figures as a table. The lines are drawn in when the chart comes on screen; without scripts they just show. */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { SketchRule } from './sketch-ui';

export type Series = { name: string; color: string; values: number[] };
const H = 270; // the plot's height in px, the same in landing.css (.ch-plot)
const say = (v: number) => `${v % 1 ? v.toFixed(1) : v}%`;

/** label positions down the side of the plot, kept a line apart so close values do not overlap */
function spread(ys: number[], gap = 19) {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y); const out = [...ys];
  order.forEach((o, k) => { if (k && o.y - order[k - 1].y < gap) o.y = order[k - 1].y + gap; out[o.i] = o.y; });
  return out;
}

export function LineChart({ label, xTitle, xs, xUnit = '', series, min = 50, seed }: { label: string; xTitle?: string; xs: string[]; xUnit?: string; series: Series[]; min?: number; seed: number }) {
  const box = useRef<HTMLDivElement>(null), plot = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.dataset.on = ''; io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el); return () => io.disconnect();
  }, []);
  const ticks = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0].filter(t => t >= min && (min > 40 || t % 20 === 0));
  const x = (i: number) => (100 * i) / (xs.length - 1), y = (v: number) => (100 * (100 - v)) / (100 - min);
  const px = (v: number) => (y(v) / 100) * H;
  const ends = spread(series.map(s => px(s.values[xs.length - 1]))), first = [...new Set(series.map(s => s.values[0]))], starts = spread(first.map(px));
  const near = (e: PointerEvent) => { const r = plot.current!.getBoundingClientRect(); setAt(Math.max(0, Math.min(xs.length - 1, Math.round(((e.clientX - r.left) / r.width) * (xs.length - 1))))); };
  const keys = (e: KeyboardEvent) => {
    const to = { ArrowRight: (at ?? -1) + 1, ArrowLeft: (at ?? xs.length) - 1, Home: 0, End: xs.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); setAt(Math.max(0, Math.min(xs.length - 1, to))); } else if (e.key === 'Escape') setAt(null);
  };
  const read = at === null ? [] : series.map(s => ({ ...s, v: s.values[at] })).sort((a, b) => b.v - a.v);
  return (
    <div className="ch" ref={box} data-many={series.length > 1 || undefined}>
      <div className="ch-top">
        <p className="ch-label">{label}</p>
        {series.length > 1 && <ul className="ch-key">{series.map(s => <li key={s.name}><i style={{ background: s.color }} />{s.name}</li>)}</ul>}
      </div>
      <div className="ch-area">
        <div className="ch-y" aria-hidden>{ticks.map(t => <span key={t} style={{ top: `${y(t)}%` }}>{t}%</span>)}</div>
        <div className="ch-plot" ref={plot} tabIndex={0} role="group" aria-label={`${label}. Use the left and right arrow keys to read each step.`}
          onPointerMove={near} onPointerDown={near} onPointerLeave={e => { if (e.pointerType === 'mouse') setAt(null); }} onKeyDown={keys} onBlur={() => setAt(null)}>
          {ticks.map(t => t > min && <i key={t} className="ch-grid" style={{ top: `${y(t)}%` }} />)}
          <div className="ch-axis" aria-hidden><SketchRule seed={seed} /></div>
          <div className="ch-ink">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false">
              {series.map(s => <polyline key={s.name} points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} stroke={s.color} />)}
            </svg>
            {series.map(s => s.values.map((v, i) => <i key={s.name + i} className="ch-dot" data-at={at === i || undefined} style={{ left: `${x(i)}%`, top: `${y(v)}%`, background: s.color }} />))}
          </div>
          {series.length > 1 && first.map((v, k) => <span key={v} className="ch-first" style={{ top: starts[k] }} aria-hidden>{say(v)}</span>)}
          {at !== null && (
            <div className="ch-tip" data-side={at > (xs.length - 1) / 2 ? 'left' : 'right'} style={{ left: `${x(at)}%` }} role="status">
              <b>{xs[at]}{xUnit}</b>{read.map(s => <span key={s.name}><i style={{ background: s.color }} />{s.name}<em>{say(s.v)}</em></span>)}
            </div>
          )}
          {at !== null && <i className="ch-cross" style={{ left: `${x(at)}%` }} />}
        </div>
        <div className="ch-ends" aria-hidden>{series.map((s, k) => <span key={s.name} style={{ top: ends[k] }}><b>{say(s.values[xs.length - 1])}</b>{series.length > 1 && <span>{s.name}</span>}</span>)}</div>
        <div className="ch-x" aria-hidden>{xs.map((t, i) => <span key={t} data-edge={i === 0 ? 'first' : i === xs.length - 1 ? 'last' : undefined} style={{ left: `${x(i)}%` }}>{t}</span>)}</div>
      </div>
      {xTitle && <p className="ch-xt">{xTitle}</p>}
      <details className="ch-table">
        <summary>Show the numbers</summary>
        <div><table>
          <thead><tr><td />{xs.map(t => <th key={t} scope="col">{t}{xUnit}</th>)}</tr></thead>
          <tbody>{series.map(s => <tr key={s.name}><th scope="row">{s.name}</th>{s.values.map((v, i) => <td key={i}>{say(v)}</td>)}</tr>)}</tbody>
        </table></div>
      </details>
    </div>
  );
}
