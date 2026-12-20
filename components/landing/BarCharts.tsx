'use client';
/* The Benchmark page's row charts. DotList: one percentage a row as a dot on a shared, zoomed scale.
   BarList: one figure a row on one scale, Easecan's bar in its colour and the others in grey for context; a figure far
   past the rest (cap) runs off the end of the scale with a torn edge instead of squashing the others to slivers. Every
   figure is printed beside its bar; pointing at a row, tapping it or focusing it shows where the figure comes from. The
   bars grow in when the chart comes on screen; without scripts they just show. */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';

/** marks the chart data-on once a third of it is on screen, so its bars grow in then */
function useShown<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.dataset.on = ''; io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el); return () => io.disconnect();
  }, []);
  return ref;
}

/** which row is pointed at or focused: its note shows under it */
function useRow() {
  const [at, setAt] = useState<number | null>(null);
  const row = (i: number) => ({
    tabIndex: 0, 'data-at': at === i || undefined,
    onPointerEnter: () => setAt(i), onPointerLeave: () => setAt(null), onPointerDown: () => setAt(i),
    onFocus: () => setAt(i), onBlur: () => setAt(null),
  });
  return { at, row };
}

export type Dot = { name: string; value: number; text: string; note: string };
/** one percentage a row as a dot on a shared scale from min to max, for figures that sit close together near the top
    (a bar from zero would make them all look full). A figure under min sits at the left edge with an arrow. Gridlines
    at each tick run down every row; the scale is printed once above. */
export function DotList({ label, rows, color, min, max = 100, ticks }: { label: string; rows: Dot[]; color: string; min: number; max?: number; ticks: number[] }) {
  const box = useShown<HTMLDivElement>(); const { at, row } = useRow(); const id = useId();
  const x = (v: number) => `${(100 * (Math.max(min, Math.min(max, v)) - min)) / (max - min)}%`;
  const grid = <span className="dt-grid" aria-hidden>{ticks.map(t => <i key={t} style={{ left: x(t) }} />)}</span>;
  return (
    <div className="bc dt" ref={box}>
      <p className="ch-label" id={id}>{label}</p>
      <div className="dt-axis" aria-hidden><span className="dt-scale">{ticks.map(t => <em key={t} style={{ left: x(t) }}>{t}%</em>)}</span></div>
      <ul className="dt-list" aria-labelledby={id}>
        {rows.map((r, i) => (
          <li key={r.name} className="dt-row" {...row(i)}>
            <span className="dt-name">{r.name}</span>
            <span className="dt-track">{grid}<i className="dt-dot" data-under={r.value < min || undefined} style={{ left: x(r.value), background: color }} aria-hidden /></span>
            <b className="dt-fig">{r.text}</b>
            {at === i && <span className="bc-tip" role="status">{r.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export type Bar = { name: string; value: number; text: string; note: string; me?: boolean };
/** a figure a row on one scale, up to cap if one is given (a figure past it runs off the end, torn); me is Easecan's */
export function BarList({ label, rows, color, other, cap }: { label: string; rows: Bar[]; color: string; other: string; cap?: number }) {
  const box = useShown<HTMLDivElement>(); const { at, row } = useRow(); const id = useId();
  const max = cap ?? Math.max(...rows.map(r => r.value));
  return (
    <div className="bc" ref={box}>
      <p className="ch-label" id={id}>{label}</p>
      <ul className="bl-list" aria-labelledby={id}>
        {rows.map((r, i) => (
          <li key={r.name} className="bl-row" data-me={r.me || undefined} data-over={r.value > max || undefined} {...row(i)}>
            <span className="bl-name">{r.name}</span>
            <span className="bl-track" style={{ '--f': Math.min(1, r.value / max) } as CSSProperties}>
              <i style={{ background: r.me ? color : other }} aria-hidden />
              <b>{r.text}</b>
            </span>
            {at === i && <span className="bc-tip" role="status">{r.note}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
