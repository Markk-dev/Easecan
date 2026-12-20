'use client';
/* What the site's pages share: the closing band, with the last call and the footer, and the frame for the pages beside the
   landing page (Benchmark, Pricing, Questions, Privacy and terms), which plays one short entrance, and the band's own when
   it is reached. */
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Logo, SITE_LINKS } from '@/components/Nav';
import { HIcon } from '@/components/landing/icons';
import { EndDoodles, SketchRule } from '@/components/landing/sketch-ui';
import '@/components/grade/grade.css';
import '@/components/landing/landing.css';

/** html.lp-on styles the page scrollbar while a site page is open (see landing.css: a class, not body:has(.lp)) */
export function useSiteScrollbar() {
  useEffect(() => {
    const html = document.documentElement; html.classList.add('lp-on');
    return () => html.classList.remove('lp-on');
  }, []);
}

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
/** the browser offers to install once per visit, so the offer is kept while the visitor moves between pages */
let offer: InstallEvent | null = null;

/** The closing band: the last call (grade a test, or install the app where the browser allows it) and the footer. */
export function SiteFooter() {
  const home = usePathname() === '/';
  const band = useRef<HTMLDivElement>(null);
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); offer = e as InstallEvent; setInstall(offer); };
    const done = () => { offer = null; setInstalled(true); setInstall(null); };
    window.addEventListener('beforeinstallprompt', on); window.addEventListener('appinstalled', done);
    if (offer) setInstall(offer);
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', done); };
  }, []);
  // the glow drifts only while the band is on screen
  useEffect(() => {
    const end = band.current; if (!end) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) end.dataset.on = ''; else delete end.dataset.on; });
    io.observe(end);
    return () => io.disconnect();
  }, []);
  const doInstall = async () => { if (!install) return; await install.prompt(); const r = await install.userChoice; offer = null; if (r.outcome === 'accepted') setInstalled(true); setInstall(null); };
  return (
    <div className="lp-end" ref={band}>
      <i className="end-glow" aria-hidden />
      <EndDoodles />
      <section className="wrap end-cta" aria-labelledby="end-h">
        <h2 id="end-h">Try it on your next quiz.</h2>
        <p>{installed ? 'Installed on this device.' : 'No account needed. Your papers stay on your device.'}</p>
        <div className="end-btns">
          <Link href="/grade/" className="lb white">Grade a test<HIcon name="arrow" className="lb-go" size={18} /></Link>
          {!installed && install && <button type="button" className="lb line" onClick={doInstall}><HIcon name="download" size={18} />Install the app</button>}
        </div>
      </section>
      <footer className="end-f">
        <div className="wrap end-foot">
          <div className="ef-rule"><SketchRule seed={18} /></div>
          <div className="ef-brand"><Logo h={24} /><p>Answer sheets and phone checking for multiple-choice tests.</p></div>
          <nav className="ef-cols" aria-label="Footer">
            <div><b>Grader</b><Link href="/grade/">Your exams</Link><Link href="/grade/records/">Records</Link><Link href="/grade/link/">Link a phone</Link></div>
            <div><b>Easecan</b>{SITE_LINKS.map(l => (home && l.href.startsWith('/#') ? <a key={l.href} href={l.href}>{l.label}</a> : <Link key={l.href} href={l.href}>{l.label}</Link>))}</div>
          </nav>
        </div>
        <div className="wrap ef-bottom"><span><HIcon name="lock" size={15} />Your papers never leave this browser.</span><Link href="/policy/" className="ef-policy">Privacy and terms</Link></div>
      </footer>
    </div>
  );
}

/** A page of the site beside the landing page. Its entrance (motion.ts) runs once; without it the page simply shows. */
export function SitePage({ intro, children }: { intro: 'priceIntro' | 'compareIntro' | 'askIntro' | 'policyIntro'; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useSiteScrollbar();
  useEffect(() => {
    const el = root.current; if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.dataset.intro = 'done'; return; }
    let dead = false; const undo: (() => void)[] = [];
    (async () => {
      const [m, { createScope }] = await Promise.all([import('@/components/landing/motion'), import('animejs')]);
      if (dead) return;
      const s = createScope({ root: el }).add(() => m[intro]()); undo.push(() => s.revert());
      el.dataset.intro = 'done';
      // the closing band's entrance, built as it comes close; where it is on screen from the start it just shows
      const io = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect(); if (e.boundingClientRect.top < window.innerHeight * 0.9) return;
        const end = createScope({ root: el }).add(() => m.endReveal()); undo.push(() => end.revert());
      }, { rootMargin: '0px 0px 70% 0px' });
      io.observe(el.querySelector('.lp-end')!); undo.push(() => io.disconnect());
    })().catch(() => { el.dataset.intro = 'done'; });
    return () => { dead = true; undo.reverse().forEach(f => f()); };
  }, [intro]);
  return <div className="lp" ref={root} data-intro="wait">{children}<SiteFooter /></div>;
}
