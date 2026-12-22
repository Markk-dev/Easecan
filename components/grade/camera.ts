/* Opening a phone's back camera, for the sheet scanner (Scanner.tsx) and for the laptop's QR code (ScanMenu.tsx). */
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const CAM_KEY = 'easecan.camera'; // the camera that last gave a picture, so it opens at once next time
// a 1080p preview: 4K is slow to open, stays black on some phones, and every look at it costs four times as much.
// Sharpness for the read comes from the photo taken at capture.
const SIZE = { width: { ideal: 1920 }, height: { ideal: 1080 } };
/** true once the video shows a picture, false if none comes within `ms` */
const firstPicture = (v: HTMLVideoElement, ms: number) => new Promise<boolean>(res => {
  const t0 = performance.now();
  const look = () => { if (v.readyState >= 2 && v.videoWidth > 0) res(true); else if (performance.now() - t0 > ms) res(false); else setTimeout(look, 120); };
  look();
});
/** The back camera, playing in `v`. Some phones list a back camera (a depth or macro lens) that opens but never sends
    the browser a picture, and choose it for "the back camera": a camera that stays dark is closed and the next one is
    tried, by name once the phone has given the names. The one that works is remembered. Returns null if the scanner
    closed meanwhile; throws NotAllowedError when camera access is refused, NoPicture (with the cameras tried) when none
    gave a picture. */
export async function openCamera(v: HTMLVideoElement, live: () => boolean, hold: (s: MediaStream | null) => void, retrying: () => void): Promise<MediaStream | null> {
  // browsers give no camera to a page on plain http (other than localhost): say so, not a script error
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(''), { name: window.isSecureContext ? 'NoCameraApi' : 'NotSecure' });
  const md = navigator.mediaDevices; const done = new Set<string>(); const dark: string[] = []; let named = false;
  let saved = ''; try { saved = localStorage.getItem(CAM_KEY) || ''; } catch { /* private mode */ }
  const plan: MediaTrackConstraints[] = [];
  if (saved) plan.push({ deviceId: { exact: saved }, ...SIZE });
  plan.push({ facingMode: { ideal: 'environment' }, ...SIZE }, { facingMode: { ideal: 'environment' } });
  // every back camera by its id, the main one ("camera2 0") first, then any camera at all
  const name = async () => {
    if (named) return; named = true;
    try {
      const all = (await md.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId);
      const back = all.filter(d => /back|rear|environment/i.test(d.label)); const num = (d: MediaDeviceInfo) => +(d.label.match(/\d+/)?.[0] ?? 99);
      (back.length ? back : all).sort((a, b) => num(a) - num(b)).forEach(d => plan.push({ deviceId: { exact: d.deviceId }, ...SIZE }));
    } catch { /* no list: the last try below */ }
    plan.push({ ...SIZE });
  };
  for (let i = 0; i < plan.length; i++) {
    const c = plan[i]; const want = (c.deviceId as { exact?: string } | undefined)?.exact;
    if (want && done.has(want)) continue; // a camera already tried, listed again by name
    if (i > 0) retrying();
    let s: MediaStream;
    try { s = await md.getUserMedia({ audio: false, video: c }); }
    catch (err) {
      const n = (err as Error).name; if (n === 'NotAllowedError' || n === 'SecurityError') throw err;
      if (want === saved) try { localStorage.removeItem(CAM_KEY); } catch { /* */ }
      await name(); continue;
    }
    if (!live()) { s.getTracks().forEach(t => t.stop()); return null; }
    hold(s);
    const track = s.getVideoTracks()[0]; const id = track?.getSettings().deviceId || want || '';
    if (id) done.add(id);
    v.srcObject = s; v.play().catch(() => { /* the picture is watched for below */ });
    if (await firstPicture(v, i === 0 ? 4000 : 3500)) { try { if (id) localStorage.setItem(CAM_KEY, id); } catch { /* */ } return s; }
    if (!live()) return null;
    dark.push((track?.label || '').replace(/,?\s*facing (back|front)/i, '').trim().slice(0, 24) || `camera ${dark.length + 1}`); // "camera2 0"
    s.getTracks().forEach(t => t.stop()); hold(null); v.srcObject = null;
    if (want === saved) try { localStorage.removeItem(CAM_KEY); } catch { /* */ }
    await name(); await sleep(250); // the phone lets go of a camera before the next one opens
  }
  throw Object.assign(new Error(''), { name: 'NoPicture', tried: [...new Set(dark)] });
}

/** what went wrong, in words, with the other way to do it ("add photos", "type the code") */
export function cameraTrouble(err: unknown, instead: string): string {
  const e = err as { name?: string; message?: string; tried?: string[] };
  const other = `${instead[0].toUpperCase()}${instead.slice(1)} instead.`;
  // the cameras that stayed dark, named, to tell what went wrong on a phone
  if (e.tried?.length) return `No picture from ${e.tried.join(', ')}. Restart the browser, or ${instead} instead.`;
  const why: Record<string, string> = {
    NotAllowedError: `Allow camera access, or ${instead} instead.`,
    NotSecure: `Browsers turn the camera on only for https links. Open the app’s https link, or ${instead} instead.`,
    NoCameraApi: `This browser cannot use the camera. ${other}`,
    NotFoundError: `No camera was found. ${other}`,
    NotReadableError: 'Another app is using the camera. Close it and try again.',
    NoPicture: `No camera on this phone gave a picture. Restart the browser and try again, or ${instead} instead.`,
  };
  return why[e.name || ''] || e.message || other;
}
