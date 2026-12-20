'use client';
/* The Benchmark page's two bar charts. MeterList: one ratio a row (found 98 of 100), each bar against its own whole.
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

/** sub: a second figure shown under the name, always (what the meter alone leaves out); note: more, on hover and focus */
export type Meter = { name: string; value: number; of: number; note: string; sub?: string };
/** a ratio a row, each against its own whole */
export function MeterList({ label, rows, color }: { label: string; rows: Meter[]; color: string }) {
  const box = useShown<HTMLDivElement>(); const { at, row } = useRow(); const id = useId();
  return (
    <div className="bc" ref={box}>
      <p className="ch-label" id={id}>{label}</p>
      <ul className="mt-list" aria-labelledby={id}>
        {rows.map((r, i) => (
          <li key={r.name} className="mt-row" {...row(i)}>
            <span className="mt-name">{r.name}</span>
            {r.sub && <span className="mt-sub">{r.sub}</span>}
            <span className="mt-fig"><b>{r.value}</b> of {r.of}</span>
            <span className="mt-track" aria-hidden><i style={{ width: `${(100 * r.value) / r.of}%`, background: color }} /></span>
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
