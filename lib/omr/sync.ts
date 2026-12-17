'use client';
/* Account-free real-time phone ↔ laptop pairing over WebRTC DataChannels (PeerJS signaling, DTLS-encrypted P2P JSON).
   The laptop generates an ephemeral peer ID and secret token, placed in the QR URL's hash (#<peerId>.<token>) so the
   token never touches HTTP logs. Once the phone sends `hello` with the matching token, the laptop replies with the
   compact exam layout/key (`welcome`) and every paper scanned on the phone streams straight to the laptop in real time. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { PaperId } from './sheet';
import type { GradeExam, Paper } from './store';

export interface SyncExam {
  id: string;
  title: string;
  subtitle: string;
  code: string;
  paper: PaperId;
  passPct: number;
  key: Record<number, string[]>;
  questions: { n: number; kind: 'mc' | 'tf'; choices: string[] }[];
}

type PhoneMsg =
  | { t: 'hello'; token: string; device: string }
  | { t: 'paper'; paper: Paper }
  | { t: 'remove'; paperId: string }
  | { t: 'ping' }
  | { t: 'bye' };

type HostMsg =
  | { t: 'welcome'; exam: SyncExam; count: number }
  | { t: 'exam'; exam: SyncExam }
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
const STALE_MS = 25000;
const PING_MS = 7000;
const RETRY_DELAYS = [1500, 3000, 5000, 8000];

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

export function parseLinkHash(hash: string): { peerId: string; token: string } | null {
  const raw = hash.replace(/^#/, '').trim();
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const peerId = raw.slice(0, dot);
  const token = raw.slice(dot + 1);
  if (!/^ec-[a-f0-9]{6,32}$/i.test(peerId) || !/^[a-f0-9]{8,48}$/i.test(token)) return null;
  return { peerId, token };
}

/** Strip question text and roster so the handshake payload is only a few kilobytes. */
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
    roster: '',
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
  device: string;
  syncedCount: number;
  recent: Paper[];
  error: string;
  isLocalhost: boolean;
  start: () => void;
  refresh: () => void;
  stop: () => void;
}

/** Laptop-side sync host. Mount at the ExamPage level so switching to Results keeps the phone linked. */
export function useHostSync(
  exam: GradeExam | undefined,
  papersCount: number,
  onPaper: (p: Paper) => void,
  onRemove?: (paperId: string) => void,
): HostSync {
  const [state, setState] = useState<HostState>('idle');
  const [url, setUrl] = useState('');
  const [device, setDevice] = useState('Phone');
  const [syncedCount, setSyncedCount] = useState(0);
  const [recent, setRecent] = useState<Paper[]>([]);
  const [error, setError] = useState('');
  const [localhost, setLocalhost] = useState(false);

  const stateRef = useRef<HostState>('idle');
  const setHostState = useCallback((next: HostState) => { stateRef.current = next; setState(next); }, []);

  const examRef = useRef(exam); examRef.current = exam;
  const countRef = useRef(papersCount); countRef.current = papersCount;
  const onPaperRef = useRef(onPaper); onPaperRef.current = onPaper;
  const onRemoveRef = useRef(onRemove); onRemoveRef.current = onRemove;

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const genRef = useRef(0);
  const tokenRef = useRef('');
  const lastSeenRef = useRef(0);
  const lastSentExamRef = useRef('');
  const seenIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<number[]>([]);

  useEffect(() => { setLocalhost(isLocalHost()); }, []);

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
    connRef.current = null;
    peerRef.current = null;
    tokenRef.current = '';
  }, [clearTimers]);

  const boot = useCallback((sendBye: boolean, retryId = 0) => {
    if (typeof window === 'undefined' || !examRef.current) return;
    teardown(sendBye);
    const gen = genRef.current;
    const peerId = `ec-${randHex(5)}`;
    const token = randHex(6);
    tokenRef.current = token;
    setError('');
    setUrl('');
    setDevice('Phone');
    setHostState('starting');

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
        setUrl(`${window.location.origin}/grade/link/#${id}.${token}`);
        setHostState('waiting');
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
          if (!authed) {
            if (msg.t !== 'hello' || msg.token !== tokenRef.current) {
              clearTimeout(helloTimer);
              safeSend(conn, { t: 'reject', reason: 'This code expired. Scan the new QR code on your laptop.' });
              try { conn.close(); } catch { /* ignore */ }
              return;
            }
            const curExam = examRef.current;
            if (!curExam) { try { conn.close(); } catch { /* ignore */ } return; }
            authed = true;
            clearTimeout(helloTimer);
            if (connRef.current && connRef.current !== conn) {
              safeSend(connRef.current, { t: 'bye' });
              try { connRef.current.close(); } catch { /* ignore */ }
            }
            connRef.current = conn;
            lastSeenRef.current = Date.now();
            const label = typeof msg.device === 'string' && msg.device.trim() ? msg.device.trim().slice(0, 32) : 'Phone';
            const syncExam = toSyncExam(curExam);
            lastSentExamRef.current = JSON.stringify(syncExam);
            setDevice(label);
            setError('');
            setHostState('connected');
            safeSend(conn, { t: 'welcome', exam: syncExam, count: countRef.current });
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
            }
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
          if (gen !== genRef.current || connRef.current !== conn) return;
          connRef.current = null;
          setHostState(peer.destroyed ? 'error' : 'waiting');
        };
        conn.on('close', drop);
        conn.on('error', drop);
      });

      peer.on('disconnected', () => {
        if (gen !== genRef.current || peer.destroyed) return;
        const t = window.setTimeout(() => {
          if (gen === genRef.current && !peer.destroyed && peer.disconnected) {
            try { peer.reconnect(); } catch { /* ignore */ }
          }
        }, 1500);
        timersRef.current.push(t);
      });

      peer.on('error', err => {
        if (gen !== genRef.current) return;
        const type = (err as { type?: string }).type || '';
        if (type === 'unavailable-id' && retryId < 2) {
          boot(false, retryId + 1);
          return;
        }
        // Keep an active direct P2P DataChannel alive if only the signaling socket flickered
        if (connRef.current?.open && ['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(type)) return;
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
  }, [setHostState, teardown]);

  const start = useCallback(() => {
    if (stateRef.current === 'idle' || stateRef.current === 'error') boot(false);
  }, [boot]);

  const refresh = useCallback(() => boot(true), [boot]);

  const stop = useCallback(() => {
    teardown(true);
    setUrl('');
    setError('');
    setHostState('idle');
  }, [setHostState, teardown]);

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
    if (state !== 'connected') lastSentExamRef.current = '';
  }, [state]);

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

  useEffect(() => {
    const bye = () => safeSend(connRef.current, { t: 'bye' });
    window.addEventListener('beforeunload', bye);
    return () => { window.removeEventListener('beforeunload', bye); teardown(true); };
  }, [teardown]);

  return { state, url, device, syncedCount, recent, error, isLocalhost: localhost, start, refresh, stop };
}

export type PhoneState = 'connecting' | 'linked' | 'reconnecting' | 'error' | 'closed';
export interface PhoneSync {
  state: PhoneState;
  exam: GradeExam | null;
  sentCount: number;
  pendingCount: number;
  recent: { paper: Paper; acked: boolean }[];
  error: string;
  sendPaper: (p: Paper) => void;
  removePaper: (paperId: string) => void;
  retry: () => void;
  disconnect: () => void;
}

/** Phone-side companion sync. Connects to the laptop peer, receives the exam, and queues papers until acked. */
export function usePhoneSync(peerId: string, token: string): PhoneSync {
  const [state, setState] = useState<PhoneState>('connecting');
  const [exam, setExam] = useState<GradeExam | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [recent, setRecent] = useState<{ paper: Paper; acked: boolean }[]>([]);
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
  const ackedRef = useRef<Set<string>>(new Set());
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
    if (idx >= RETRY_DELAYS.length) {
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
    }, RETRY_DELAYS[idx]);
  }, [setPhoneState, teardown]);

  const connect = useCallback((isRetry: boolean) => {
    if (!peerId || !token || typeof window === 'undefined') return;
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
          safeSend(conn, { t: 'hello', token, device: detectDevice() });
        });

        conn.on('data', raw => {
          if (gen !== genRef.current || !raw || typeof raw !== 'object') return;
          const msg = raw as Partial<HostMsg>;
          lastSeenRef.current = Date.now();

          if (msg.t === 'welcome' && msg.exam) {
            if (waitTimerRef.current !== null) { clearTimeout(waitTimerRef.current); waitTimerRef.current = null; }
            attemptRef.current = 0;
            const next = fromSyncExam(msg.exam);
            examRef.current = next;
            setExam(next);
            setError('');
            setPhoneState('linked');
            flush();
          } else if (msg.t === 'exam' && msg.exam) {
            const next = fromSyncExam(msg.exam);
            examRef.current = next;
            setExam(next);
          } else if (msg.t === 'ack' && typeof msg.paperId === 'string') {
            const pid = msg.paperId;
            queueRef.current = queueRef.current.filter(p => p.id !== pid);
            setPendingCount(queueRef.current.length);
            if (!ackedRef.current.has(pid)) {
              ackedRef.current.add(pid);
              setSentCount(c => c + 1);
            }
            setRecent(list => list.map(item => (item.paper.id === pid ? { ...item, acked: true } : item)));
          } else if (msg.t === 'reject') {
            teardown(false);
            setError(typeof msg.reason === 'string' ? msg.reason : 'This code expired. Scan the new QR code on your laptop.');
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
            setError('Laptop session not found. Open the Scan tab on your laptop and scan the QR code again.');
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
  }, [flush, peerId, scheduleRetry, setPhoneState, teardown, token]);

  connectRef.current = connect;

  useEffect(() => {
    if (!peerId || !token) return;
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
    if (!queueRef.current.some(x => x.id === p.id)) queueRef.current = [...queueRef.current, p];
    setPendingCount(queueRef.current.length);
    setRecent(list => [{ paper: p, acked: false }, ...list.filter(x => x.paper.id !== p.id)].slice(0, 6));
    safeSend(connRef.current, { t: 'paper', paper: p });
  }, []);

  const removePaper = useCallback((paperId: string) => {
    queueRef.current = queueRef.current.filter(x => x.id !== paperId);
    const wasAcked = ackedRef.current.delete(paperId);
    if (wasAcked) setSentCount(c => Math.max(0, c - 1));
    setPendingCount(queueRef.current.length);
    setRecent(list => list.filter(x => x.paper.id !== paperId));
    safeSend(connRef.current, { t: 'remove', paperId });
  }, []);

  const retry = useCallback(() => {
    attemptRef.current = 0;
    connect(false);
  }, [connect]);

  const disconnect = useCallback(() => {
    teardown(true);
    setError('');
    setPhoneState('closed');
  }, [setPhoneState, teardown]);

  return { state, exam, sentCount, pendingCount, recent, error, sendPaper, removePaper, retry, disconnect };
}
