'use client';
/* Account-free real-time phone ↔ laptop pairing over WebRTC DataChannels (PeerJS signaling, DTLS-encrypted P2P JSON).
   The laptop's peer ID is `ec-` and a six-digit code. Two ways in:
   - the QR code carries the code and a secret token in the URL hash (#ec-482913.<token>), so the token never touches
     HTTP logs, and the phone is let in at once;
   - a typed code (#ec-482913) has no token, so the laptop asks the teacher to Allow it: a guessed code never gets the
     answer key.
   Once in, the laptop sends the compact exam (`welcome`) with a resume key the phone keeps, so a dropped or reloaded
   phone comes back without asking again. Every paper scanned on the phone streams to the laptop, and the laptop sends
   its own list of papers back after every change, so a paper deleted on either side leaves both at once. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { PaperId } from './sheet';
import { rosterNames, scorePaper, type GradeExam, type Paper } from './store';

export interface SyncExam {
  id: string;
  title: string;
  subtitle: string;
  code: string;
  paper: PaperId;
  passPct: number;
  key: Record<number, string[]>;
  questions: { n: number; kind: 'mc' | 'tf'; choices: string[] }[];
  names?: string[]; // the class list
}

/** a paper as the phone lists it: enough to show, never the answers */
export interface LitePaper { id: string; at: number; name: string; score: number; total: number; flags: number }

type PhoneMsg =
  | { t: 'hello'; token: string; device: string; resume?: string }
  | { t: 'paper'; paper: Paper }
  | { t: 'remove'; paperId: string }
  | { t: 'ping' }
  | { t: 'bye' };

type HostMsg =
  | { t: 'welcome'; exam: SyncExam; count: number; resume: string; papers: LitePaper[] }
  | { t: 'exam'; exam: SyncExam }
  | { t: 'papers'; list: LitePaper[] }
  | { t: 'wait' }
  | { t: 'ack'; paperId: string; count: number }
  | { t: 'pong' }
  | { t: 'reject'; reason: string }
  | { t: 'bye' };

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];
const CONNECT_TIMEOUT_MS = 12000;
const HELLO_TIMEOUT_MS = 8000;
const ALLOW_TIMEOUT_MS = 90000; // a typed code waits this long for the teacher to tap Allow
const STALE_MS = 30000;
const PING_MS = 5000;
const RETRY_DELAYS = [1000, 2000, 4000, 8000]; // the last one repeats for as long as a linked phone is trying
const SIGNAL_DELAYS = [1000, 2000, 4000, 8000, 10000];

/** six digits, as the laptop shows them and the phone types them */
function randCode(): string {
  const b = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(b); else b[0] = Math.floor(Math.random() * 2 ** 32);
  return String(b[0] % 1000000).padStart(6, '0');
}
export const showCode = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;

function randHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(buf);
  else for (let i = 0; i < bytes; i++) buf[i] = Math.floor(Math.random() * 256);
  return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
}

function detectDevice(): string {
  if (typeof navigator === 'undefined') return 'Phone';
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android phone' : 'Android tablet';
  return 'Phone';
}

function isLocalHost(): boolean {
  if (typeof window === 'undefined') return false;
  return /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/i.test(window.location.hostname);
}

/** `#ec-482913.<token>` from the QR code, or `#ec-482913` from a typed code (no token: the laptop asks first) */
export function parseLinkHash(hash: string): { peerId: string; token: string } | null {
  const raw = hash.replace(/^#/, '').trim();
  const dot = raw.indexOf('.');
  const peerId = dot < 0 ? raw : raw.slice(0, dot);
  const token = dot < 0 ? '' : raw.slice(dot + 1);
  if (!/^ec-[a-f0-9]{6,32}$/i.test(peerId) || (token && !/^[a-f0-9]{8,48}$/i.test(token))) return null;
  return { peerId, token };
}

/** The link inside the laptop's QR code, as the hash of the link page; null for any other code. Only the hash is taken,
    never the address before it, so a code from somewhere else cannot open a page. */
export function linkInQr(text: string): string | null {
  const m = /\/grade\/link\/?#(.+)$/.exec(text.trim()); const l = m && parseLinkHash(m[1]);
  return l && l.token ? `${l.peerId}.${l.token}` : null;
}

export function liteOf(e: GradeExam, p: Paper): LitePaper {
  const s = scorePaper(e, p.answers, p.overrides);
  return { id: p.id, at: p.at, name: p.name, score: s.score, total: s.total, flags: s.flags };
}
function isLite(v: unknown): v is LitePaper {
  const p = v as Partial<LitePaper>;
  return !!p && typeof p.id === 'string' && typeof p.at === 'number' && typeof p.score === 'number' && typeof p.total === 'number';
}

/** Strip question text so the handshake payload is only a few kilobytes. The class list goes along as names only, to
    suggest on the phone while a name is typed. */
export function toSyncExam(e: GradeExam): SyncExam {
  const questions = e.exam.questions
    .filter(q => q.kind !== 'open')
    .map(q => ({ n: q.n, kind: q.kind === 'tf' ? ('tf' as const) : ('mc' as const), choices: q.choices.map(c => c.l) }));
  return {
    id: e.id,
    title: e.title,
    subtitle: e.subtitle,
    code: e.code,
    paper: e.paper,
    passPct: e.passPct ?? 75,
    key: e.key,
    questions,
    names: rosterNames(e).slice(0, 300).map(n => n.slice(0, 60)),
  };
}

/** Rebuild a lightweight GradeExam on the phone so layoutOf, scorePaper, and ScanTab work unchanged. */
export function fromSyncExam(s: SyncExam): GradeExam {
  const now = Date.now();
  const questions = s.questions.map(q => ({
    n: q.n,
    text: '',
    kind: q.kind,
    choices: q.choices.map(l => ({ l, text: '' })),
    key: s.key[q.n] || [],
    part: 0,
  }));
  const maxChoices = Math.max(2, ...questions.map(q => q.choices.length));
  const keyed = questions.filter(q => s.key[q.n]?.length).length;
  return {
    id: s.id,
    created: now,
    updated: now,
    title: s.title,
    subtitle: s.subtitle,
    code: s.code,
    paper: s.paper,
    idDigits: 0,
    roster: (Array.isArray(s.names) ? s.names.filter(n => typeof n === 'string') : []).join('\n'),
    passPct: s.passPct,
    key: s.key,
    exam: {
      title: s.title,
      subject: '',
      course: '',
      term: '',
      school: '',
      parts: [{ title: 'Questions', kind: 'mc', note: '' }],
      questions,
      gradable: questions.length,
      maxChoices,
      keyed,
      warnings: [],
    },
  };
}

function isPaper(v: unknown): v is Paper {
  if (!v || typeof v !== 'object') return false;
  const p = v as Partial<Paper>;
  return typeof p.id === 'string' && p.id.length > 0 && Array.isArray(p.answers) && typeof p.at === 'number';
}

function safeSend(conn: DataConnection | null, msg: HostMsg | PhoneMsg) {
  if (!conn || !conn.open) return;
  try { conn.send(msg); } catch { /* connection closed mid-send */ }
}

export type HostState = 'idle' | 'starting' | 'waiting' | 'connected' | 'error';
export interface HostSync {
  state: HostState;
  url: string;
  /** the six digits a phone can type instead of scanning */
  code: string;
  /** a phone that typed the code and waits for Allow */
  asking: string;
  allow: () => void;
  deny: () => void;
  device: string;
  syncedCount: number;
  recent: Paper[];
  error: string;
  isLocalhost: boolean;
  /** this page is on plain http (not localhost): a phone that opens the same address can link, but its browser keeps
      the camera off there, so it can only add photos */
  plainHttp: boolean;
  start: () => void;
  refresh: () => void;
  stop: () => void;
}

/** Laptop-side sync host. Mount at the ExamPage level so switching to Results keeps the phone linked. */
export function useHostSync(
  exam: GradeExam | undefined,
  papers: Paper[],
  onPaper: (p: Paper) => void,
  onRemove?: (paperId: string) => void,
  onName?: (paperId: string, name: string) => void,
): HostSync {
  const papersCount = papers.length;
  const [state, setState] = useState<HostState>('idle');
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [asking, setAsking] = useState('');
  const [device, setDevice] = useState('Phone');
  const [syncedCount, setSyncedCount] = useState(0);
  const [recent, setRecent] = useState<Paper[]>([]);
  const [error, setError] = useState('');
  const [localhost, setLocalhost] = useState(false);
  const [plainHttp, setPlainHttp] = useState(false);

  const stateRef = useRef<HostState>('idle');
  const setHostState = useCallback((next: HostState) => { stateRef.current = next; setState(next); }, []);

  const examRef = useRef(exam); examRef.current = exam;
  const countRef = useRef(papersCount); countRef.current = papersCount;
  const onPaperRef = useRef(onPaper); onPaperRef.current = onPaper;
  const onNameRef = useRef(onName); onNameRef.current = onName; const namedRef = useRef(new Map<string, string>());
  const onRemoveRef = useRef(onRemove); onRemoveRef.current = onRemove;

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const genRef = useRef(0);
  const tokenRef = useRef('');
  const resumeRef = useRef('');
  const askRef = useRef<{ conn: DataConnection; label: string } | null>(null);
  const lastSeenRef = useRef(0);
  const lastSentExamRef = useRef('');
  const lastSentPapersRef = useRef('');
  const papersRef = useRef(papers); papersRef.current = papers;
  const seenIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);

  const liteList = useCallback(() => {
    const e = examRef.current; return e ? papersRef.current.map(p => liteOf(e, p)) : [];
  }, []);

  useEffect(() => { setLocalhost(isLocalHost()); setPlainHttp(!window.isSecureContext); }, []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(t => clearTimeout(t));
    timersRef.current = [];
  }, []);

  const teardown = useCallback((sendBye: boolean) => {
    genRef.current += 1;
    clearTimers();
    if (sendBye) safeSend(connRef.current, { t: 'bye' });
    try { connRef.current?.close(); } catch { /* ignore */ }
    try { peerRef.current?.destroy(); } catch { /* ignore */ }
    if (askRef.current) { try { askRef.current.conn.close(); } catch { /* ignore */ } askRef.current = null; setAsking(''); }
    connRef.current = null;
    peerRef.current = null;
    tokenRef.current = '';
  }, [clearTimers]);

  /** let a phone in: the exam, a resume key for later, and the laptop's papers */
  const admit = useCallback((conn: DataConnection, label: string) => {
    const curExam = examRef.current;
    if (!curExam) { try { conn.close(); } catch { /* ignore */ } return; }
    if (connRef.current && connRef.current !== conn) {
      safeSend(connRef.current, { t: 'bye' });
      try { connRef.current.close(); } catch { /* ignore */ }
    }
    connRef.current = conn;
    lastSeenRef.current = Date.now();
    const syncExam = toSyncExam(curExam);
    lastSentExamRef.current = JSON.stringify(syncExam);
    const list = liteList(); lastSentPapersRef.current = JSON.stringify(list);
    setDevice(label);
    setError('');
    setHostState('connected');
    safeSend(conn, { t: 'welcome', exam: syncExam, count: countRef.current, resume: resumeRef.current, papers: list });
  }, [liteList, setHostState]);

  /** keep: reuse this tab's last code, token and resume key, so a reloaded laptop is the same laptop to the phone */
  const boot = useCallback((sendBye: boolean, retryId = 0, keep = false) => {
    if (typeof window === 'undefined' || !examRef.current) return;
    teardown(sendBye);
    const gen = genRef.current;
    const saveKey = `easecan:host:${examRef.current.id}`;
    let kept: { pin: string; token: string; resume: string } | null = null;
    try { kept = keep ? JSON.parse(sessionStorage.getItem(saveKey) || 'null') : null; } catch { kept = null; }
    if (kept && !(/^\d{6}$/.test(kept.pin) && kept.token && kept.resume)) kept = null;
    const pin = kept?.pin || randCode();
    const peerId = `ec-${pin}`;
    const token = kept?.token || randHex(6);
    tokenRef.current = token;
    resumeRef.current = kept?.resume || randHex(8);
    try { sessionStorage.setItem(saveKey, JSON.stringify({ pin, token, resume: resumeRef.current, live: true })); } catch { /* private mode */ }
    setError('');
    setUrl('');
    setCode('');
    setDevice('Phone');
    setHostState('starting');
    let signalTries = 0; let signalTimer: number | null = null;

    const openTimer = window.setTimeout(() => {
      if (gen !== genRef.current || stateRef.current !== 'starting') return;
      teardown(false);
      setError('Could not reach the pairing server. Check your connection and try again.');
      setHostState('error');
    }, CONNECT_TIMEOUT_MS);
    timersRef.current.push(openTimer);

    import('peerjs').then(({ default: PeerCtor }) => {
      if (gen !== genRef.current) return;
      const peer = new PeerCtor(peerId, { debug: 0, config: { iceServers: ICE_SERVERS } });
      peerRef.current = peer;

      peer.on('open', id => {
        if (gen !== genRef.current) return;
        clearTimeout(openTimer);
        signalTries = 0;
        setUrl(`${window.location.origin}/grade/link/#${id}.${token}`);
        setCode(pin);
        setError('');
        if (stateRef.current !== 'connected') setHostState('waiting');
      });

      peer.on('connection', conn => {
        if (gen !== genRef.current) { try { conn.close(); } catch { /* ignore */ } return; }
        let authed = false;
        const helloTimer = window.setTimeout(() => {
          if (authed || gen !== genRef.current) return;
          safeSend(conn, { t: 'reject', reason: 'Handshake timed out.' });
          try { conn.close(); } catch { /* ignore */ }
        }, HELLO_TIMEOUT_MS);
        timersRef.current.push(helloTimer);

        conn.on('data', raw => {
          if (gen !== genRef.current || !raw || typeof raw !== 'object') return;
          const msg = raw as Partial<PhoneMsg>;
          if (!authed && connRef.current === conn) authed = true; // let in by Allow
          if (!authed && askRef.current?.conn === conn) return;     // still waiting for Allow
          if (!authed) {
            const h = (msg.t === 'hello' ? msg : {}) as Partial<Extract<PhoneMsg, { t: 'hello' }>>;
            const label = typeof h.device === 'string' && h.device.trim() ? h.device.trim().slice(0, 32) : 'Phone';
            const hello = msg.t === 'hello';
            const byQr = hello && !!h.token && h.token === tokenRef.current;
            const byResume = hello && !!h.resume && h.resume === resumeRef.current;
            if (byQr || byResume) {
              authed = true; clearTimeout(helloTimer);
              admit(conn, label);
              return;
            }
            if (hello && !h.token) { // a typed code: the teacher decides
              clearTimeout(helloTimer);
              if (connRef.current?.open || askRef.current) {
                safeSend(conn, { t: 'reject', reason: 'Another phone is linked to this laptop. Disconnect it there first.' });
                try { conn.close(); } catch { /* ignore */ }
                return;
              }
              askRef.current = { conn, label }; setAsking(label);
              safeSend(conn, { t: 'wait' });
              const t = window.setTimeout(() => {
                if (askRef.current?.conn !== conn) return;
                askRef.current = null; setAsking('');
                safeSend(conn, { t: 'reject', reason: 'Nobody allowed this phone on the laptop. Type the code again.' });
                try { conn.close(); } catch { /* ignore */ }
              }, ALLOW_TIMEOUT_MS);
              timersRef.current.push(t);
              return;
            }
            clearTimeout(helloTimer);
            safeSend(conn, { t: 'reject', reason: 'This link has expired. Scan the new QR code on your laptop.' });
            try { conn.close(); } catch { /* ignore */ }
            return;
          }

          if (connRef.current !== conn) return;
          lastSeenRef.current = Date.now();

          if (msg.t === 'ping') {
            safeSend(conn, { t: 'pong' });
          } else if (msg.t === 'paper' && isPaper(msg.paper)) {
            const p = msg.paper;
            const isNew = !seenIdsRef.current.has(p.id);
            if (isNew) {
              seenIdsRef.current.add(p.id);
              onPaperRef.current(p);
              setSyncedCount(c => c + 1);
              setRecent(list => [p, ...list.filter(x => x.id !== p.id)].slice(0, 12));
            } else if (typeof p.name === 'string' && p.name && p.name !== namedRef.current.get(p.id)) {
              onNameRef.current?.(p.id, p.name.slice(0, 80)); // named on the phone after it was sent
            }
            if (p.name) namedRef.current.set(p.id, p.name); // sent again with the same name: the laptop's own edit stands
            safeSend(conn, { t: 'ack', paperId: p.id, count: countRef.current + (isNew ? 1 : 0) });
          } else if (msg.t === 'remove' && typeof msg.paperId === 'string') {
            const pid = msg.paperId;
            const had = seenIdsRef.current.delete(pid);
            onRemoveRef.current?.(pid);
            setRecent(list => list.filter(x => x.id !== pid));
            if (had) setSyncedCount(c => Math.max(0, c - 1));
          } else if (msg.t === 'bye') {
            connRef.current = null;
            try { conn.close(); } catch { /* ignore */ }
            setHostState(peer.destroyed ? 'error' : 'waiting');
          }
        });

        const drop = () => {
          clearTimeout(helloTimer);
          if (askRef.current?.conn === conn) { askRef.current = null; setAsking(''); }
          if (gen !== genRef.current || connRef.current !== conn) return;
          connRef.current = null;
          setHostState(peer.destroyed ? 'error' : 'waiting');
        };
        conn.on('close', drop);
        conn.on('error', drop);
      });

      // The pairing server only introduces the two devices; a linked phone keeps talking to this laptop directly.
      // When the server connection drops, keep reconnecting it in the background so the QR code and the code work again.
      peer.on('disconnected', () => {
        if (gen !== genRef.current || peer.destroyed || signalTimer !== null) return;
        const wait = SIGNAL_DELAYS[Math.min(signalTries, SIGNAL_DELAYS.length - 1)]; signalTries += 1;
        signalTimer = window.setTimeout(() => {
          signalTimer = null;
          if (gen === genRef.current && !peer.destroyed && peer.disconnected) {
            try { peer.reconnect(); } catch { /* ignore */ }
          }
        }, wait);
        timersRef.current.push(signalTimer);
      });

      peer.on('error', err => {
        if (gen !== genRef.current) return;
        const type = (err as { type?: string }).type || '';
        if (type === 'unavailable-id' && retryId < 5) {
          // our own code may still be held for a moment after a reload: wait and try it again, then draw another
          if (keep && retryId < 3) { const t = window.setTimeout(() => boot(false, retryId + 1, true), 2000); timersRef.current.push(t); }
          else boot(false, retryId + 1);
          return;
        }
        // Only the server connection flickered: the phone's direct link is fine, and 'disconnected' reconnects the rest
        if (!peer.destroyed && ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(type)) return;
        clearTimeout(openTimer);
        if (type === 'browser-incompatible') setError('This browser does not support live phone linking.');
        else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(type)) setError('Could not reach the pairing server. Check your internet connection.');
        else setError('Live link paused. Try generating a new code.');
        if (!connRef.current?.open) setHostState('error');
      });
    }).catch(() => {
      if (gen !== genRef.current) return;
      clearTimeout(openTimer);
      setError('Could not start phone pairing.');
      setHostState('error');
    });
  }, [admit, setHostState, teardown]);

  const allow = useCallback(() => {
    const a = askRef.current; if (!a) return;
    askRef.current = null; setAsking('');
    if (a.conn.open) admit(a.conn, a.label);
  }, [admit]);
  const deny = useCallback(() => {
    const a = askRef.current; if (!a) return;
    askRef.current = null; setAsking('');
    safeSend(a.conn, { t: 'reject', reason: 'The laptop did not allow this phone.' });
    window.setTimeout(() => { try { a.conn.close(); } catch { /* ignore */ } }, 300);
  }, []);

  const start = useCallback(() => {
    if (stateRef.current === 'idle' || stateRef.current === 'error') boot(false, 0, true);
  }, [boot]);

  const refresh = useCallback(() => boot(true), [boot]);

  const stop = useCallback(() => {
    teardown(true);
    try { if (examRef.current) sessionStorage.removeItem(`easecan:host:${examRef.current.id}`); } catch { /* private mode */ }
    setUrl('');
    setCode('');
    setError('');
    setHostState('idle');
  }, [setHostState, teardown]);

  // After a reload, listen again at once with the same code if this tab was linking, so the phone finds it
  const bootId = exam?.id;
  useEffect(() => {
    if (!bootId || stateRef.current !== 'idle') return;
    let live = false;
    try { live = !!JSON.parse(sessionStorage.getItem(`easecan:host:${bootId}`) || 'null')?.live; } catch { live = false; }
    if (live) boot(false, 0, true);
  }, [bootId, boot]);

  // Detect silently dropped phone connections (e.g. phone lost signal or closed browser tab)
  useEffect(() => {
    if (state !== 'connected') return;
    const iv = window.setInterval(() => {
      if (connRef.current && Date.now() - lastSeenRef.current > STALE_MS) {
        const stale = connRef.current;
        connRef.current = null;
        try { stale.close(); } catch { /* ignore */ }
        setHostState(peerRef.current && !peerRef.current.destroyed ? 'waiting' : 'error');
      }
    }, 5000);
    return () => clearInterval(iv);
  }, [setHostState, state]);

  // Push exam edits (key, paper size, header, pass mark) to the linked phone right away
  const examJson = useMemo(() => (exam ? JSON.stringify(toSyncExam(exam)) : ''), [exam]);
  useEffect(() => {
    if (state !== 'connected' || !exam || !examJson || examJson === lastSentExamRef.current) return;
    lastSentExamRef.current = examJson;
    safeSend(connRef.current, { t: 'exam', exam: toSyncExam(exam) });
  }, [exam, examJson, state]);
  useEffect(() => {
    if (state !== 'connected') { lastSentExamRef.current = ''; lastSentPapersRef.current = ''; }
  }, [state]);

  // Send the laptop's list of papers after every change (a scan, a delete here or on the phone, a name typed in), so
  // the phone always shows what the laptop holds
  const papersJson = useMemo(() => (exam && Array.isArray(papers) ? JSON.stringify(papers.map(p => liteOf(exam, p))) : ''), [exam, papers]);
  useEffect(() => {
    if (state !== 'connected' || !papersJson || papersJson === lastSentPapersRef.current) return;
    const t = window.setTimeout(() => {
      if (papersJson === lastSentPapersRef.current) return;
      lastSentPapersRef.current = papersJson;
      safeSend(connRef.current, { t: 'papers', list: JSON.parse(papersJson) as LitePaper[] });
    }, 120);
    return () => clearTimeout(t);
  }, [papersJson, state]);

  // Reset if navigating to a different exam ID, and clean up on unmount / tab close
  const examId = exam?.id;
  const prevExamId = useRef(examId);
  useEffect(() => {
    if (prevExamId.current && examId && prevExamId.current !== examId) {
      stop();
      seenIdsRef.current.clear();
      setRecent([]);
      setSyncedCount(0);
    }
    prevExamId.current = examId;
  }, [examId, stop]);

  // Leaving or reloading the page is not a goodbye: the phone keeps trying and rejoins when this exam is open again.
  // Only Disconnect and Switch phone tell it to stop.
  useEffect(() => () => teardown(false), [teardown]);

  return { state, url, code, asking, allow, deny, device, syncedCount, recent, error, isLocalhost: localhost, plainHttp, start, refresh, stop };
}

export type PhoneState = 'connecting' | 'asking' | 'linked' | 'reconnecting' | 'error' | 'closed';
/** a paper in the phone's list: on the laptop (synced), or scanned here and still on its way */
export interface PhonePaper extends LitePaper { synced: boolean }
export interface PhoneSync {
  state: PhoneState;
  exam: GradeExam | null;
  /** the laptop's papers, newest first, with this phone's unsent ones on top */
  papers: PhonePaper[];
  pendingCount: number;
  error: string;
  sendPaper: (p: Paper) => void;
  removePaper: (paperId: string) => void;
  retry: () => void;
  disconnect: () => void;
}

/** Phone-side companion sync. Connects to the laptop peer, receives the exam, and queues papers until acked. */
const RESUME_KEY = (peerId: string) => `easecan:resume:${peerId}`;
const readResume = (peerId: string) => { try { return localStorage.getItem(RESUME_KEY(peerId)) || ''; } catch { return ''; } };
const writeResume = (peerId: string, v: string) => { try { if (v) localStorage.setItem(RESUME_KEY(peerId), v); else localStorage.removeItem(RESUME_KEY(peerId)); } catch { /* private mode */ } };

export function usePhoneSync(peerId: string, token: string): PhoneSync {
  const [state, setState] = useState<PhoneState>('connecting');
  const [exam, setExam] = useState<GradeExam | null>(null);
  const [onLaptop, setOnLaptop] = useState<LitePaper[]>([]);
  const [queue, setQueue] = useState<Paper[]>([]);
  const [error, setError] = useState('');

  const stateRef = useRef<PhoneState>('connecting');
  const setPhoneState = useCallback((next: PhoneState) => { stateRef.current = next; setState(next); }, []);

  const examRef = useRef<GradeExam | null>(null);
  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const genRef = useRef(0);
  const attemptRef = useRef(0);
  const lastSeenRef = useRef(0);
  const queueRef = useRef<Paper[]>([]);
  const setQueued = useCallback((next: Paper[]) => { queueRef.current = next; setQueue(next); }, []);
  const removedRef = useRef<Set<string>>(new Set()); // deleted here, not yet gone from the laptop's list
  const retryTimerRef = useRef<number | null>(null);
  const waitTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (retryTimerRef.current !== null) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
    if (waitTimerRef.current !== null) { clearTimeout(waitTimerRef.current); waitTimerRef.current = null; }
  }, []);

  const teardown = useCallback((sendBye: boolean) => {
    genRef.current += 1;
    clearTimers();
    if (sendBye) safeSend(connRef.current, { t: 'bye' });
    try { connRef.current?.close(); } catch { /* ignore */ }
    try { peerRef.current?.destroy(); } catch { /* ignore */ }
    connRef.current = null;
    peerRef.current = null;
  }, [clearTimers]);

  const flush = useCallback(() => {
    const conn = connRef.current;
    if (!conn || !conn.open) return;
    for (const p of queueRef.current) safeSend(conn, { t: 'paper', paper: p });
  }, []);

  const connectRef = useRef<(isRetry: boolean) => void>(() => {});

  const scheduleRetry = useCallback((reason?: string) => {
    if (stateRef.current === 'closed') return;
    teardown(false);
    const idx = attemptRef.current;
    // a phone that was linked keeps trying (every 8 s at most) until it is back or the teacher disconnects it
    if (idx >= RETRY_DELAYS.length && !examRef.current) {
      setError(reason || 'Could not reach your laptop. Keep its Scan tab open and tap Try again.');
      setPhoneState('error');
      return;
    }
    attemptRef.current = idx + 1;
    setError(reason || '');
    setPhoneState(examRef.current ? 'reconnecting' : 'connecting');
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      connectRef.current(true);
    }, RETRY_DELAYS[Math.min(idx, RETRY_DELAYS.length - 1)]);
  }, [setPhoneState, teardown]);

  const connect = useCallback((isRetry: boolean) => {
    if (!peerId || typeof window === 'undefined') return;
    teardown(false);
    const gen = genRef.current;
    setError('');
    setPhoneState(isRetry && examRef.current ? 'reconnecting' : 'connecting');

    waitTimerRef.current = window.setTimeout(() => {
      if (gen !== genRef.current || stateRef.current === 'linked') return;
      scheduleRetry('Taking longer than usual to reach your laptop. Keep its Scan tab open.');
    }, CONNECT_TIMEOUT_MS);

    import('peerjs').then(({ default: PeerCtor }) => {
      if (gen !== genRef.current) return;
      const peer = new PeerCtor({ debug: 0, config: { iceServers: ICE_SERVERS } });
      peerRef.current = peer;

      peer.on('open', () => {
        if (gen !== genRef.current) return;
        const conn = peer.connect(peerId, { reliable: true, serialization: 'json' });
        connRef.current = conn;

        conn.on('open', () => {
          if (gen !== genRef.current) return;
          safeSend(conn, { t: 'hello', token, device: detectDevice(), resume: readResume(peerId) || undefined });
        });

        conn.on('data', raw => {
          if (gen !== genRef.current || !raw || typeof raw !== 'object') return;
          const msg = raw as Partial<HostMsg>;
          lastSeenRef.current = Date.now();

          const takeList = (list: unknown) => {
            if (!Array.isArray(list)) return;
            const ok = list.filter(isLite);
            const ids = new Set(ok.map(p => p.id));
            removedRef.current.forEach(id => { if (!ids.has(id)) removedRef.current.delete(id); });
            setOnLaptop(ok.filter(p => !removedRef.current.has(p.id)));
          };
          if (msg.t === 'wait') {
            if (waitTimerRef.current !== null) { clearTimeout(waitTimerRef.current); waitTimerRef.current = null; }
            setError('');
            setPhoneState('asking');
          } else if (msg.t === 'welcome' && msg.exam) {
            if (waitTimerRef.current !== null) { clearTimeout(waitTimerRef.current); waitTimerRef.current = null; }
            attemptRef.current = 0;
            if (typeof msg.resume === 'string') writeResume(peerId, msg.resume);
            const next = fromSyncExam(msg.exam);
            examRef.current = next;
            setExam(next);
            takeList(msg.papers);
            setError('');
            setPhoneState('linked');
            flush();
          } else if (msg.t === 'exam' && msg.exam) {
            const next = fromSyncExam(msg.exam);
            examRef.current = next;
            setExam(next);
          } else if (msg.t === 'papers') {
            takeList(msg.list);
          } else if (msg.t === 'ack' && typeof msg.paperId === 'string') {
            const pid = msg.paperId;
            setQueued(queueRef.current.filter(p => p.id !== pid));
          } else if (msg.t === 'reject') {
            teardown(false);
            writeResume(peerId, '');
            setError(typeof msg.reason === 'string' ? msg.reason : 'This link has expired. Scan the new QR code on your laptop.');
            setPhoneState('closed');
          } else if (msg.t === 'bye') {
            teardown(false);
            setError('Disconnected from your laptop.');
            setPhoneState('closed');
          }
        });

        const drop = () => {
          if (gen !== genRef.current || stateRef.current === 'closed') return;
          scheduleRetry();
        };
        conn.on('close', drop);
        conn.on('error', drop);
      });

      peer.on('error', err => {
        if (gen !== genRef.current || stateRef.current === 'closed') return;
        const type = (err as { type?: string }).type || '';
        if (connRef.current?.open && stateRef.current === 'linked') return;
        if (type === 'peer-unavailable') {
          if (!examRef.current && attemptRef.current >= 1) {
            teardown(false);
            setError(token ? 'Laptop session not found. Open the Scan tab on your laptop and scan the QR code again.' : 'No laptop has that code right now. Check the code on your laptop’s Scan tab.');
            setPhoneState('error');
            return;
          }
          scheduleRetry('Looking for your laptop…');
          return;
        }
        if (type === 'browser-incompatible') {
          teardown(false);
          setError('This browser does not support live phone linking.');
          setPhoneState('error');
          return;
        }
        scheduleRetry('Connection interrupted. Check your internet connection.');
      });
    }).catch(() => {
      if (gen !== genRef.current) return;
      setError('Could not start pairing.');
      setPhoneState('error');
    });
  }, [flush, peerId, scheduleRetry, setPhoneState, setQueued, teardown, token]);

  connectRef.current = connect;

  useEffect(() => {
    if (!peerId) return;
    attemptRef.current = 0;
    connect(false);
    const bye = () => safeSend(connRef.current, { t: 'bye' });
    window.addEventListener('beforeunload', bye);
    return () => { window.removeEventListener('beforeunload', bye); teardown(true); };
  }, [connect, peerId, teardown, token]);

  // Keepalive ping while linked; detect dropped laptop/network
  useEffect(() => {
    if (state !== 'linked') return;
    const iv = window.setInterval(() => {
      if (Date.now() - lastSeenRef.current > STALE_MS) {
        scheduleRetry('Lost contact with your laptop. Reconnecting…');
        return;
      }
      safeSend(connRef.current, { t: 'ping' });
    }, PING_MS);
    return () => clearInterval(iv);
  }, [scheduleRetry, state]);

  // Wake quickly when unlocking the phone or regaining signal
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState === 'hidden') return;
      if (stateRef.current === 'reconnecting' || stateRef.current === 'error') {
        attemptRef.current = 0;
        connectRef.current(true);
      } else if (stateRef.current === 'linked') {
        safeSend(connRef.current, { t: 'ping' });
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => { document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); };
  }, []);

  const sendPaper = useCallback((p: Paper) => {
    setQueued([p, ...queueRef.current.filter(x => x.id !== p.id)]); // a paper named since takes the place of itself
    safeSend(connRef.current, { t: 'paper', paper: p });
  }, [setQueued]);

  /** gone from this phone's list at once, and from the laptop as soon as it hears */
  const removePaper = useCallback((paperId: string) => {
    setQueued(queueRef.current.filter(x => x.id !== paperId));
    removedRef.current.add(paperId);
    setOnLaptop(list => list.filter(x => x.id !== paperId));
    safeSend(connRef.current, { t: 'remove', paperId });
  }, [setQueued]);

  const papers = useMemo<PhonePaper[]>(() => {
    const there = new Set(onLaptop.map(p => p.id));
    const mine = exam ? queue.filter(p => !there.has(p.id)).map(p => ({ ...liteOf(exam, p), synced: false })) : [];
    return [...mine, ...onLaptop.map(p => ({ ...p, synced: true }))];
  }, [exam, onLaptop, queue]);

  const retry = useCallback(() => {
    attemptRef.current = 0;
    connect(false);
  }, [connect]);

  const disconnect = useCallback(() => {
    teardown(true);
    writeResume(peerId, '');
    setError('');
    setPhoneState('closed');
  }, [peerId, setPhoneState, teardown]);

  return { state, exam, papers, pendingCount: queue.length, error, sendPaper, removePaper, retry, disconnect };
}
