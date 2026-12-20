'use client';
/* Six-digit pairing code slots ([0][0][0] — [0][0][0]), shared between the laptop's Code display (ScanTab) and the
   phone's code entry (link/page). In input mode a single real numeric input overlays the six tiles so mobile keyboards,
   backspace, and pasting a full code work smoothly without focus flicker. */
import { Fragment, useRef, useState } from 'react';
import { showCode } from '@/lib/omr/sync';

export default function CodeSlots({
  value,
  onChange,
  autoFocus,
  label,
}: {
  value: string;
  onChange?: (next: string) => void;
  autoFocus?: boolean;
  label?: string;
}) {
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const digits = value.replace(/\D/g, '').slice(0, 6);

  if (!onChange) {
    return (
      <div className="sc-otp" role="img" aria-label={label || `Code ${showCode(digits)}`}>
        {Array.from({ length: 6 }, (_, i) => (
          <Fragment key={i}>
            {i === 3 && <span className="sc-otp-sep" aria-hidden />}
            <span className="sc-otp-slot" style={{ '--i': i } as React.CSSProperties}>{digits[i] || ''}</span>
          </Fragment>
        ))}
      </div>
    );
  }

  const active = Math.min(digits.length, 5);
  return (
    <div className="sc-otp-in" onClick={() => inputRef.current?.focus()}>
      <input
        ref={inputRef}
        className="sc-otp-raw"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={7}
        aria-label={label || 'Six-digit code'}
        value={digits}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={ev => onChange(ev.target.value.replace(/\D/g, '').slice(0, 6))}
      />
      <div className="sc-otp" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => {
          const ch = digits[i] || '';
          const isCur = focused && i === active;
          return (
            <Fragment key={i}>
              {i === 3 && <span className="sc-otp-sep" />}
              <span
                className="sc-otp-slot"
                data-filled={ch ? 'true' : undefined}
                data-active={isCur ? 'true' : undefined}
                style={{ '--i': i } as React.CSSProperties}
              >
                {ch || (isCur ? <i className="sc-otp-caret" /> : <span className="sc-otp-ph">0</span>)}
              </span>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
