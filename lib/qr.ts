/* Reading a QR code off the camera. Chrome on Android has a reader of its own; Safari on an iPhone has none a page can
   use, so there the picture goes to jsQR, loaded only then. */
type Detector = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> };
type Js = typeof import('jsqr').default;

const SIDE = 600; // px, the square the code is looked for in

/** a function that looks at the video once and gives the text of the QR code in it, or null */
export async function qrReader(): Promise<(v: HTMLVideoElement) => Promise<string | null>> {
  let own: Detector | null = null; let js: Js | null = null; let pass = 0;
  const load = async () => { const m = await import('jsqr'); const f = m.default as unknown as Js & { default?: Js }; return f.default ?? f; };
  try {
    const D = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    if (D && (await D.getSupportedFormats()).includes('qr_code')) own = new D({ formats: ['qr_code'] });
  } catch { /* listed, but not there on this phone */ }
  if (!own) js = await load();
  const c = document.createElement('canvas'); c.width = c.height = SIDE; const g = c.getContext('2d', { willReadFrequently: true })!;
  return async v => {
    if (v.readyState < 2 || !v.videoWidth) return null;
    if (own) { try { return (await own.detect(v))[0]?.rawValue ?? null; } catch { own = null; } }
    js ??= await load();
    // the middle of the picture, as the finder shows it; every other look goes closer, for a code held far off
    const all = Math.min(v.videoWidth, v.videoHeight), s = pass++ % 2 ? all * 0.55 : all;
    g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, SIDE, SIDE);
    return js(g.getImageData(0, 0, SIDE, SIDE).data, SIDE, SIDE, { inversionAttempts: 'dontInvert' })?.data || null;
  };
}
