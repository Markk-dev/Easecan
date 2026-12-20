'use client';
/* A line chart for the Accuracy page: Easecan's line, the other app's line and the gap between them, tinted. It counts mistakes
   from zero, so the lower line is the better one. The lines are SVG stretched over the plot; everything with letters is HTML, so it
   keeps its size at every width. Point at it, tap it or use the arrow keys to read one step; a screen reader gets the same
   figures as a table. The lines are drawn in when the chart comes on screen; without scripts they just show. */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { SketchRule } from './sketch-ui';

export type Series = { name: string; color: string; values: number[] };
const H = 224; // the plot's height in px, the same in landing.css (.ch-plot)
const TAG = 36; // the height of a line's tag: its last value over its name
const say = (v: number) => (v % 1 ? v.toFixed(1) : `${v}`);

/** where the tags go beside the ends of the lines: level with them, but whole, above the axis and clear of each other */
function tags(ys: number[]) {
  const order = ys.map((y, i) => ({ y: Math.min(y, H - TAG / 2 + 6), i })).sort((a, b) => b.y - a.y); const out = [...ys];
  order.forEach((o, k) => { if (k && order[k - 1].y - o.y < TAG) o.y = order[k - 1].y - TAG; out[o.i] = o.y; });
  return out;
}

/** series[0] is Easecan; max is the top of the scale and step the distance between its lines */
export function LineChart({ label, xs, series, max, step, seed }: { label: string; xs: string[]; series: [Series, Series]; max: number; step: number; seed: number }) {
  const box = useRef<HTMLDivElement>(null), plot = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.dataset.on = ''; io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el); return () => io.disconnect();
  }, []);
  const last = xs.length - 1, ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const x = (i: number) => (100 * i) / last, y = (v: number) => (100 * (max - v)) / max;
  const line = (s: Series) => s.values.map((v, i) => `${x(i)},${y(v)}`);
  const ends = tags(series.map(s => (y(s.values[last]) / 100) * H));
  const near = (e: PointerEvent) => { const r = plot.current!.getBoundingClientRect(); setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last)))); };
  const keys = (e: KeyboardEvent) => {
    const to = { ArrowRight: (at ?? -1) + 1, ArrowLeft: (at ?? xs.length) - 1, Home: 0, End: last }[e.key];
    if (to !== undefined) { e.preventDefault(); setAt(Math.max(0, Math.min(last, to))); } else if (e.key === 'Escape') setAt(null);
  };
  return (
    <div className="ch" ref={box}>
      <p className="ch-label">{label}</p>
      <div className="ch-area">
        <div className="ch-y" aria-hidden>{ticks.map(t => <span key={t} style={{ top: `${y(t)}%` }}>{t}</span>)}</div>
        <div className="ch-plot" ref={plot} tabIndex={0} role="group" aria-label={`${label}. Use the left and right arrow keys to read each step.`}
          onPointerMove={near} onPointerDown={near} onPointerLeave={e => { if (e.pointerType === 'mouse') setAt(null); }} onKeyDown={keys} onBlur={() => setAt(null)}>
          {ticks.map(t => t > 0 && <i key={t} className="ch-grid" style={{ top: `${y(t)}%` }} />)}
          <div className="ch-axis" aria-hidden><SketchRule seed={seed} /></div>
          <div className="ch-ink">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false">
              <polygon points={[...line(series[1]), ...line(series[0]).reverse()].join(' ')} fill={series[1].color} />
              {[...series].reverse().map(s => <polyline key={s.name} points={line(s).join(' ')} stroke={s.color} />)}
            </svg>
            {[...series].reverse().map(s => s.values.map((v, i) => <i key={s.name + i} className="ch-dot" data-at={at === i || undefined} style={{ left: `${x(i)}%`, top: `${y(v)}%`, background: s.color }} />))}
          </div>
          {at !== null && (
            <div className="ch-tip" data-side={at > last / 2 ? 'left' : 'right'} style={{ left: `${x(at)}%` }} role="status">
              <b>{xs[at]}</b>{[...series].reverse().map(s => <span key={s.name}><i style={{ background: s.color }} />{s.name}<em>{say(s.values[at])}</em></span>)}
            </div>
          )}
          {at !== null && <i className="ch-cross" style={{ left: `${x(at)}%` }} />}
        </div>
        <div className="ch-ends" aria-hidden>{series.map((s, k) => <span key={s.name} style={{ top: ends[k] }}><b>{say(s.values[last])}</b>{s.name}</span>)}</div>
        <div className="ch-x" aria-hidden>{xs.map((t, i) => <span key={t} style={{ left: `${x(i)}%` }}>{t}</span>)}</div>
      </div>
      <table className="ch-table">
        <caption>{label}</caption>
        <thead><tr><td />{xs.map(t => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{series.map(s => <tr key={s.name}><th scope="row">{s.name}</th>{s.values.map((v, i) => <td key={i}>{say(v)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
