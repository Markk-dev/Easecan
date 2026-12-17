'use client';
/* Crisp SVG QR code rendered locally in Easecan's ink-on-paper colours. */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export default function QrCode({ value, label = 'QR code to link a phone' }: { value: string; label?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    if (!value) { setSvg(''); return; }
    let alive = true;
    QRCode.toString(value, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1f1e1d', light: '#fffdf8' },
    }).then(out => { if (alive) setSvg(out); }).catch(() => { if (alive) setSvg(''); });
    return () => { alive = false; };
  }, [value]);
  if (!svg) return null;
  return <div className="sc-qr-svg" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />;
}
