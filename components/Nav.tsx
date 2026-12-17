'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Ico, { IcoName } from '@/components/icons';

/** Easecan's mark: a tick on a clay tile, the tile drawn like the app's buttons (an ink edge, a hard ink shadow, corners
    a little uneven). It reads at 20px in a tab and stays itself on paper or on the clay footer. */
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

/** Brand: the mark and the wordmark in the display serif. */
export function Logo({ h = 24 }: { h?: number }) {
  return (
    <span className="brand-in" style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
      <LogoMark className="brand-mark" size={h + 2} />
      <span className="brand-name" style={{ fontSize: Math.max(16, Math.round(h * 0.74)) }}>Easecan</span>
    </span>
  );
}

/** The landing page's header: two page links and the main action. It turns solid once the page scrolls. */
function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let top = false;
    const on = () => { const s = window.scrollY > 12; if (s !== top) { top = s; setScrolled(s); } };
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className="lp-nav" data-scrolled={scrolled}>
      <div className="wrap lp-nav-in">
        <Link href="/" className="brand" aria-label="Easecan home"><Logo h={26} /></Link>
        <nav className="lp-links" aria-label="Page">
          <a href="/#how" className="lp-nl">How it works</a>
          <a href="/#pricing" className="lp-nl">Pricing</a>
          <a href="/#faq" className="lp-nl">Questions</a>
          <Link href="/grade/" className="lb clay sm">Grade a test</Link>
        </nav>
      </div>
    </header>
  );
}

const APP_LINKS: { href: string; label: string; icon: IcoName; on: (p: string) => boolean }[] = [
  { href: '/grade/', label: 'Exams', icon: 'exams', on: p => p === '/grade/' || p.startsWith('/grade/exam/') },
  { href: '/grade/records/', label: 'Records', icon: 'records', on: p => p.startsWith('/grade/records/') },
];

/** App navigation; on the landing page, the landing header. On a tablet or computer: the logo and the app's two pages on
    the left, an open exam's sections in the middle (#nav-sections, filled by the exam page). On a phone the pages, or
    the exam's sections, sit in a dock at the bottom, in thumb reach. */
export default function Nav() {
  const path = usePathname() || '/';
  if (path === '/' || path === '/index.html') return <LandingNav />;
  const cur = path.endsWith('/') ? path : path + '/';
  return (
    <>
      <nav className="nav app-nav" aria-label="Main">
        <div className="nav-in">
          <div className="nav-left">
            <Link href="/" className="brand" aria-label="Easecan home"><Logo h={24} /></Link>
            <div className="nav-links">
              {APP_LINKS.map(l => <Link key={l.href} href={l.href} className="nav-link" aria-current={l.on(cur) ? 'page' : undefined}>{l.label}</Link>)}
            </div>
          </div>
          <div id="nav-sections" className="nav-sections" />
        </div>
      </nav>
      <nav className="dock main-dock" aria-label="Main">
        {APP_LINKS.map(l => <Link key={l.href} href={l.href} className="dock-link" aria-current={l.on(cur) ? 'page' : undefined}><Ico n={l.icon} s={22} /><span>{l.label}</span></Link>)}
      </nav>
    </>
  );
}
