/* Tiny global toast store. A toast is a short title (a few words) and at most one short line under it.
   The Toaster handles timing (pauses on hover), the exit slide and swipe-to-dismiss. */
export type ToastKind = 'success' | 'info' | 'warn' | 'error';
export interface ToastAction { label: string; run: () => void }
export interface ToastItem { id: number; kind: ToastKind; title: string; body?: string; list?: string[]; ttl: number; action?: ToastAction; leaving?: boolean }
interface Opts { kind?: ToastKind; body?: string; list?: string[]; ttl?: number; action?: ToastAction }
type Fn = (t: ToastItem[]) => void;
let items: ToastItem[] = []; let n = 0; const subs = new Set<Fn>();
const emit = () => subs.forEach(f => f(items));
export function subscribe(f: Fn) { subs.add(f); f(items); return () => { subs.delete(f); }; }
/** Starts the exit animation; the toast is removed once it has slid out. */
export function dismiss(id: number) {
  if (!items.some(t => t.id === id && !t.leaving)) return;
  items = items.map(t => (t.id === id ? { ...t, leaving: true } : t)); emit();
  setTimeout(() => { items = items.filter(t => t.id !== id); emit(); }, 260);
}
export function toast(title: string, opts: Opts = {}) {
  const kind = opts.kind || 'success';
  const t: ToastItem = { id: ++n, kind, title, body: opts.body, list: opts.list, action: opts.action, ttl: opts.ttl ?? (kind === 'error' || kind === 'warn' ? 6000 : 3200) };
  // the same message twice in a row replaces the first instead of stacking
  const dup = items.find(x => !x.leaving && x.title === t.title && x.body === t.body);
  if (dup) dismiss(dup.id);
  const live = items.filter(x => !x.leaving);
  if (live.length >= 3) dismiss(live[0].id);
  items = [...items, t]; emit();
  return t.id;
}
toast.warn = (title: string, body?: string, list?: string[]) => toast(title, { kind: 'warn', body, list });
toast.error = (title: string, body?: string, list?: string[]) => toast(title, { kind: 'error', body, list });
toast.info = (title: string, body?: string) => toast(title, { kind: 'info', body });
toast.success = (title: string, body?: string) => toast(title, { kind: 'success', body });

/** "BSPT_Summary_of_Collegiate_Teaching_UPDATED.docx" → "BSPT_Summary_of…UPDATED.docx": keeps the start and the end. */
export function shortFile(name: string, max = 32) {
  if (name.length <= max) return name;
  const dot = name.lastIndexOf('.'); const ext = dot > 0 ? name.slice(dot) : '';
  const base = ext ? name.slice(0, dot) : name;
  const keep = max - ext.length - 1; const head = Math.ceil(keep * 0.55), tail = keep - head;
  return base.slice(0, head).trimEnd() + '…' + base.slice(base.length - tail).trimStart() + ext;
}
