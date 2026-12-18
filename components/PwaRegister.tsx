'use client';
import { useEffect } from 'react';

/** Registers the offline service worker (production builds only, so dev reloads stay fresh; in development it takes
    away any left from an earlier build). */
export default function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    // in development, a worker left by an earlier production build on this address would answer for the dev server
    if (process.env.NODE_ENV !== 'production') { navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {}); return; }
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  return null;
}
