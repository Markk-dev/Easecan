'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { IcoName } from '@/components/icons';
import LiveMark from '@/components/LiveMark';
import MainDock from '@/components/MainDock';
import { MARK_BAND, MARK_EYES, MARK_FACE, MARK_VIEW } from '@/components/mark';

/** The app icon's tile: a tick on clay, drawn like the app's buttons (an ink edge, a hard ink shadow, corners a little
    uneven). public/icons and the browser tab still follow it; the logo on the pages is the mark below. */
const TILE = 'M8.2 1.6c4.4-.3 8.2-.3 11.2.1 3.8.3 5.9 2.3 6.1 6.1.3 4.2.3 7.8-.1 11.4-.3 3.8-2.3 6-6.1 6.2-4.3.3-7.9.3-11.4-.1-3.8-.3-6-2.3-6.2-6.1-.3-4.2-.3-7.8.1-11.6.3-3.7 2.6-5.7 6.4-6Z';
export function LogoMark({ size = 26, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 30 30" aria-hidden focusable="false">
      <path d={TILE} transform="translate(2.2 2.2)" style={{ fill: 'var(--ink, #1f1e1d)' }} />
      <path d={TILE} style={{ fill: 'var(--brand-hover, #b4553a)', stroke: 'var(--ink, #1f1e1d)' }} strokeWidth={1.6} />
      <path d="M7.7 14.1c1.6 1.3 3.1 2.9 4.4 4.6 2.6-4.1 5.6-7.5 9-10.3" fill="none" stroke="#fff" strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Easecan's mark (components/mark.ts): the first Easecan logo, a six-sided speech bubble with two upright eyes, in
    clay and cream. Its colours are variables, so the clay footer can draw it in cream. */
export function BrandMark({ className = 'brand-mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox={MARK_VIEW} aria-hidden focusable="false">
      <path d={MARK_BAND} fillRule="evenodd" style={{ fill: 'var(--mk-band, #c96442)' }} />
      <path d={MARK_FACE} style={{ fill: 'var(--mk-face, #fffdf8)' }} />
      {MARK_EYES.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx={w / 2} style={{ fill: 'var(--mk-eye, #c96442)' }} />)}
    </svg>
  );
}

/** Brand: the mark, and beside it the name in a teacher's handwriting. In a nav (fold) the name gives way to the mark
    alone on phones and small tablets, below 768px; the nav's links carry the name in their aria-label. In the app the
    mark is alive: with nothing going on it looks about, thinks, and in the end falls asleep (LiveMark.tsx). */
export function Logo({ h = 24, fold = false, live = false }: { h?: number; fold?: boolean; live?: boolean }) {
  return (
    <span className="logo" data-fold={fold || undefined} style={{ fontSize: Math.round(h * 1.3) }}>
      {live ? <LiveMark /> : <BrandMark />}
      <span className="brand-word">Easecan</span>
    </span>
  );
}

/** A pen stroke under a nav link: it draws itself in on hover and stays under the page you are on. Three strokes, so
    neighbouring links don't look stamped. */
const INK = ['M2 6.6C18 4.7 35 4.2 52 5c16 .8 31 .4 46-1.7', 'M3 5.3c15 1 31 1.7 47 1 17-.8 32-2.3 48-.7', 'M2 5c17-1.5 33-1 49 .6 15 1.4 31 1.2 47-1.3'];
export function Ink({ i = 0 }: { i?: number }) {
  return <svg className="ink-ul" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden focusable="false"><path d={INK[i % 3]} pathLength={1} /></svg>;
}

/** the site's pages and the landing page's parts, in the header and the footer */
export const SITE_LINKS = [
  { href: '/#how', label: 'How it works' }, { href: '/benchmark/', label: 'Benchmark' },
  { href: '/pricing/', label: 'Pricing' }, { href: '/questions/', label: 'Questions' },
];
const SITE = ['/', '/benchmark/', '/pricing/', '/questions/', '/policy/'];

/** The site's header, on the landing page and the pages beside it: the name on the left, the links in the middle, the main
    action on the right. On a phone the links are behind a menu button. It turns solid once the page scrolls. */
function SiteNav({ at }: { at: string }) {
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    let top = false;
    const on = () => { const s = window.scrollY > 12; if (s !== top) { top = s; setScrolled(s); } };
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const out = (e: Event) => { if (!bar.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); bar.current?.querySelector<HTMLElement>('.lp-burger')?.focus(); } };
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', key); };
  }, [menu]);
  // on the landing page its own parts are plain links, which glide there (app/page.tsx); from elsewhere they open it
  const link = (l: (typeof SITE_LINKS)[number], i: number, cls: string) => {
    const p = { className: cls, onClick: () => setMenu(false), 'aria-current': l.href === at ? ('page' as const) : undefined, children: <>{l.label}<Ink i={i} /></> };
    return at === '/' && l.href.startsWith('/#') ? <a key={l.href} href={l.href} {...p} /> : <Link key={l.href} href={l.href} {...p} />;
  };
  return (
    <header className="lp-nav" data-scrolled={scrolled || menu} ref={bar}>
      <div className="wrap lp-nav-in">
        <Link href="/" className="brand" aria-label={at === '/' ? 'Easecan home' : 'Back to Easecan'}>
          <Logo h={24} fold />
        </Link>
        <nav className="lp-links" aria-label="Site">{SITE_LINKS.map((l, i) => link(l, i, 'lp-nl'))}</nav>
        <div className="lp-nav-end">
          <Link href="/grade/" className="lb clay sm">Grade a test</Link>
          <button type="button" className="lp-burger" aria-expanded={menu} aria-controls="site-menu" aria-label={menu ? 'Close the menu' : 'Open the menu'} onClick={() => setMenu(m => !m)}>
            <svg viewBox="0 0 24 24" aria-hidden focusable="false"><path d="M4 8.4c5.2-.5 10.6-.5 16-.1" /><path d="M4 15.8c5.3.4 10.7.4 16 0" /></svg>
          </button>
        </div>
      </div>
      <nav id="site-menu" className="lp-menu" aria-label="Menu" data-open={menu || undefined} inert={!menu}><div><div className="wrap">{SITE_LINKS.map((l, i) => link(l, i, 'lp-ml'))}</div></div></nav>
    </header>
  );
}

const APP_LINKS: { href: string; label: string; icon: IcoName; on: (p: string) => boolean }[] = [
  { href: '/grade/', label: 'Exams', icon: 'exams', on: p => p === '/grade/' || p.startsWith('/grade/exam/') },
  { href: '/grade/records/', label: 'Records', icon: 'records', on: p => p.startsWith('/grade/records/') },
];

/** App navigation; on the site's pages, the site's header. On a computer: the logo on the left, an open exam's sections in
    the middle (#nav-sections, filled by the exam page), the app's two pages on the right. On a tablet the two pages, with
    Scan between them, are in a dock at the bottom (MainDock.tsx) instead, except in an open exam. On a phone the pages, or
    the exam's sections, are always in the dock, and the logo leads to the parent screen (an exam's own page has its
    "Exams" link for that too). */
export default function Nav() {
  const path = usePathname() || '/';
  const cur = path === '/index.html' ? '/' : path.endsWith('/') ? path : path + '/';
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 720px)'); const on = () => setPhone(m.matches);
    on(); m.addEventListener('change', on); return () => m.removeEventListener('change', on);
  }, []);
  if (SITE.includes(cur)) return <SiteNav at={cur} />;
  if (cur.startsWith('/grade/link/')) {
    return (
      <nav className="nav app-nav" aria-label="Main">
        <div className="nav-in">
          <Link href="/grade/" className="brand" aria-label={phone ? 'Back to Exams' : 'Easecan'}>
            <Logo h={24} fold live />
          </Link>
          <div id="nav-sections" className="nav-sections" />
        </div>
      </nav>
    );
  }
  const parentHref = cur.startsWith('/grade/exam/') || cur.startsWith('/grade/records/') ? '/grade/' : '/';
  const brandHref = phone ? parentHref : '/';
  const brandLabel = phone ? (parentHref === '/grade/' ? 'Back to Exams' : 'Back') : 'Easecan home';
  return (
    <>
      <nav className="nav app-nav" aria-label="Main">
        <div className="nav-in">
          <Link href={brandHref} className="brand" aria-label={brandLabel}>
            <Logo h={24} fold live />
          </Link>
          <div id="nav-sections" className="nav-sections" />
          <div className="nav-links">
            {APP_LINKS.map((l, i) => <Link key={l.href} href={l.href} className="nav-link" aria-current={l.on(cur) ? 'page' : undefined}><span>{l.label}<Ink i={i + 1} /></span></Link>)}
          </div>
        </div>
      </nav>
      <MainDock cur={cur} pages={APP_LINKS} />
    </>
  );
}
