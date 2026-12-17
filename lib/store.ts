'use client';
/* Local-only persistence (IndexedDB). Nothing leaves the browser. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, set } from 'idb-keyval';

export function usePersistent<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void, boolean] {
  const [val, setVal] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  const cur = useRef(val);
  useEffect(() => {
    let alive = true;
    get(key).then(v => { if (alive && v !== undefined) { cur.current = v as T; setVal(v as T); } }).catch(() => {}).finally(() => alive && setReady(true));
    return () => { alive = false; };
  }, [key]);
  const update = useCallback((v: T | ((p: T) => T)) => {
    const next = typeof v === 'function' ? (v as (p: T) => T)(cur.current) : v;
    cur.current = next; setVal(next);
    set(key, next).catch(() => {});
  }, [key]);
  return [val, update, ready];
}
