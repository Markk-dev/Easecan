'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Exam } from '@phosphor-icons/react';
import Icon from '@/components/Icon';

/** Easecan's mark: a tick made of two pointed brush strokes, with three short flicks off its tip, the way a teacher
    ticks a right answer in ink. One colour (currentColor), so it sits on paper or on clay. */
export function LogoMark({ size = 26, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 34 32" fill="currentColor" aria-hidden focusable="false">
      <path d="M3 17.6c2.5-1.3 5.3.9 8.7 5.2 3.8-7.4 8.4-13.4 14.4-17.6-4 5.6-8.8 13-12.6 21.6-.6 1.2-2 1.3-2.7.3C8.5 23.5 6 20.3 3 17.6Z" />
      <path d="M27.6 4.4c.9-1.4 2-2.6 3.4-3.6-.5 1.6-1.3 3-2.3 4.4-.4.5-1.4.1-1.1-.8Z" />
      <path d="M29.4 8.6c1.4-.5 2.9-.7 4.4-.5-1.3.8-2.7 1.3-4.2 1.6-.6.1-.9-.8-.2-1.1Z" />
      <path d="M28.6 12.9c1.4.2 2.7.8 3.9 1.6-1.5 0-2.9-.3-4.2-.8-.6-.2-.4-1 .3-.8Z" />
    </svg>
  );
}

/** Brand: the mark and the wordmark in the display serif. */
export function Logo({ h = 24 }: { h?: number }) {
  return (
    <span className="brand-in" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <LogoMark className="brand-mark" size={h + 4} />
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

/** App navigation; on the landing page, the landing header. */
export default function Nav() {
  const path = usePathname() || '/';
  if (path === '/' || path === '/index.html') return <LandingNav />;
  const cur = path.endsWith('/') ? path : path + '/';
  return (
    <nav className="nav" aria-label="Main">
      <div className="nav-in">
        <Link href="/" className="brand" aria-label="Easecan home"><Logo h={22} /></Link>
        <div className="nav-links">
          <Link href="/grade/" className="nav-link" aria-current={cur.startsWith('/grade/') ? 'page' : undefined}><Icon i={Exam} s={16} /><span>Exams</span></Link>
        </div>
        <div className="nav-end" />
      </div>
    </nav>
  );
}
