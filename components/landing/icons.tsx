/* Line icons drawn for Easecan: one round stroke each, with the small bends of a steady hand, so they sit with the
   hand-drawn lines of the landing page without looking scribbled. 24 x 24, stroke in currentColor. */
const P: Record<string, string[]> = {
  arrow: ['M4 12.3c4.6-.4 10.2-.5 15.4-.2', 'M13.6 6.4c2.2 2 4.1 3.8 6 5.7-1.9 1.9-3.9 3.8-5.8 5.6'],
  check: ['M4.6 12.8c1.6 1.4 3.2 3 4.7 4.8 3-4.4 6.3-8.3 10.2-11.6'],
  cross: ['M6.2 6.1c3.9 3.8 7.8 7.8 11.6 11.9', 'M17.8 6.3c-3.9 3.7-7.8 7.6-11.5 11.6'],
  lock: ['M5.6 10.6c4.3-.3 8.6-.3 12.9 0 .4 3.1.4 6.2 0 9.3-4.3.3-8.6.3-12.9 0-.3-3.1-.3-6.2 0-9.3Z', 'M8.4 10.4V7.6c0-2.3 1.7-3.9 3.7-3.9s3.6 1.6 3.6 3.9v2.8', 'M12 14.4v2.4'],
  offline: ['M3.4 9.2c5-4.4 12.2-4.5 17.2-.1', 'M6.4 12.5c3.3-2.8 8-2.8 11.3 0', 'M9.4 15.8c1.6-1.3 3.7-1.3 5.3 0', 'M12 19.4h.1', 'M4.2 3.8c5.4 5.6 10.6 11 15.8 16.6'],
  pause: ['M8.6 5.4c-.2 4.4-.2 8.8.1 13.2', 'M15.4 5.4c.2 4.4.2 8.8-.1 13.2'],
  play: ['M7.6 4.9c4.2 2.2 8.2 4.6 11.6 7.1-3.4 2.6-7.4 5-11.6 7.2-.4-4.8-.4-9.5 0-14.3Z'],
  download: ['M12 3.8c.1 3.9.1 7.8 0 11.6', 'M7.4 11.3c1.6 1.4 3.1 2.9 4.6 4.4 1.6-1.5 3.1-3 4.6-4.4', 'M4.6 19.6c4.9.3 9.9.3 14.8 0'],
};
export type IconName = keyof typeof P;

export function HIcon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`hi${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {P[name].map(d => <path key={d} d={d} />)}
    </svg>
  );
}

/** A yellow highlighter, its chisel tip at the element's own top-left corner (place the element where the tip goes). */
export function Highlighter({ className }: { className: string }) {
  return (
    <span className={`pen ${className}`} aria-hidden>
      <svg viewBox="0 0 60 60">
        <g transform="rotate(-40 3 57)">
          <path d="M3 57 10 53 10 61Z" fill="#f2c94c" stroke="#1f1e1d" strokeWidth="1.2" strokeLinejoin="round" />
          <rect x="10" y="52" width="6" height="10" fill="#3a3733" />
          <rect x="16" y="51" width="34" height="12" rx="2.5" fill="#f6d26b" stroke="#1f1e1d" strokeWidth="1.3" />
          <path d="M20 54.6H44" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" opacity=".7" />
          <rect x="50" y="52" width="7" height="10" rx="2" fill="#c96442" stroke="#1f1e1d" strokeWidth="1.3" />
        </g>
      </svg>
    </span>
  );
}

/** A pencil, its graphite point at the element's own top-left corner. */
export function Pencil({ className }: { className: string }) {
  return (
    <span className={`pen ${className}`} aria-hidden>
      <svg viewBox="0 0 60 60">
        <g transform="rotate(-58 3 57)">
          <path d="M7 55 14 51.5V62.5L7 59Z" fill="#f1d2a8" stroke="#1f1e1d" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M3 57 7 55V59Z" fill="#2f2e2c" />
          <rect x="14" y="51.5" width="36" height="11" fill="#f6d26b" stroke="#1f1e1d" strokeWidth="1.3" />
          <path d="M15 55.2H49M15 58.8H49" stroke="#d9a93c" strokeWidth=".9" />
          <rect x="50" y="51.5" width="5" height="11" fill="#c9c3b8" stroke="#1f1e1d" strokeWidth="1.1" />
          <rect x="55" y="52" width="5.5" height="10" rx="1.8" fill="#e59a8a" stroke="#1f1e1d" strokeWidth="1.1" />
        </g>
      </svg>
    </span>
  );
}
