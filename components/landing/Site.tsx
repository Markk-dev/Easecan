'use client';
/* What the site's pages share: the closing band with the footer, and the frame for the pages beside the landing page
   (Pricing, Accuracy), which plays one short entrance and nothing after it. */
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Logo, SITE_LINKS } from '@/components/Nav';
import { HIcon } from '@/components/landing/icons';
import { SketchRule } from '@/components/landing/sketch-ui';
import '@/components/grade/grade.css';
import '@/components/landing/landing.css';

/** html.lp-on styles the page scrollbar while a site page is open (see landing.css: a class, not body:has(.lp)) */
export function useSiteScrollbar() {
  useEffect(() => {
    const html = document.documentElement; html.classList.add('lp-on');
    return () => html.classList.remove('lp-on');
  }, []);
}

/** The closing band and the footer on it. The landing page passes its last call; other pages have the footer alone. */
export function SiteFooter({ children }: { children?: ReactNode }) {
  const home = usePathname() === '/';
  return (
    <div className={`lp-end${children ? '' : ' short'}`}>
      <i className="end-glow" aria-hidden />
      {children}
      <footer className="end-f">
        <div className="wrap end-foot">
          <div className="ef-rule"><SketchRule seed={18} /></div>
          <div className="ef-brand"><Logo h={24} /><p>Answer sheets and phone checking for multiple-choice tests.</p></div>
          <nav className="ef-cols" aria-label="Footer">
            <div><b>Grader</b><Link href="/grade/">Your exams</Link><Link href="/grade/records/">Records</Link><Link href="/grade/link/">Link a phone</Link></div>
            <div><b>Easecan</b>{SITE_LINKS.map(l => (home && l.href.startsWith('/#') ? <a key={l.href} href={l.href}>{l.label}</a> : <Link key={l.href} href={l.href}>{l.label}</Link>))}</div>
          </nav>
        </div>
        <div className="wrap ef-bottom"><span><HIcon name="lock" size={15} />Your papers never leave this browser.</span><span><HIcon name="offline" size={15} />Works offline</span></div>
      </footer>
    </div>
  );
}

/** A page of the site beside the landing page. Its entrance (motion.ts) runs once; without it the page simply shows. */
export function SitePage({ intro, children }: { intro: 'priceIntro' | 'compareIntro'; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useSiteScrollbar();
  useEffect(() => {
    const el = root.current; if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.dataset.intro = 'done'; return; }
    let dead = false, undo = () => {};
    (async () => {
      const [m, { createScope }] = await Promise.all([import('@/components/landing/motion'), import('animejs')]);
      if (dead) return;
      const s = createScope({ root: el }).add(() => m[intro]()); undo = () => s.revert();
      el.dataset.intro = 'done';
    })().catch(() => { el.dataset.intro = 'done'; });
    return () => { dead = true; undo(); };
  }, [intro]);
  return <div className="lp" ref={root} data-intro="wait">{children}<SiteFooter /></div>;
}
