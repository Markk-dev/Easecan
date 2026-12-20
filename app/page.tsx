'use client';
/* The landing page. Pictures: components/landing/mocks.tsx (the app's results page and the three drawer panels, live
   HTML and SVG). Hand-drawn lines: components/landing/sketch.ts and sketch-ui.tsx. Motion: components/landing/motion.ts
   (Anime.js, editable in the Anime.js editor in development). Only one looping animation plays at a time, the one on
   screen, and none while the page scrolls, so scrolling stays smooth. The page reads fine with no script at all. */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { HIcon } from '@/components/landing/icons';
import { HeroStage, KeyPanel, ScanPanel, ShadePanel } from '@/components/landing/mocks';
import { SiteFooter, useSiteScrollbar } from '@/components/landing/Site';
import { DoodlePhone, DoodleSheet, NumberMark, SketchBox, Underline, WordLoop } from '@/components/landing/sketch-ui';
import '@/components/grade/grade.css';
import '@/components/landing/landing.css';

type Anim = { play(): unknown; pause(): unknown; seek(t: number): unknown; restart(): unknown };
/** a looping animation and where it plays: the hero picture (card -1) or one drawer card */
type Loop = { el: Element; anims: Anim[]; card: number; on: boolean };

const STEPS = [
  { t: 'Highlight the key as you type', d: 'Mark the right choice in your Word file with a highlighter, bold or underline. That becomes the answer key.' },
  { t: 'Students shade their own sheet', d: 'Four sheets print on one long bond page. Each student writes a name and shades one bubble per item.' },
  { t: 'Hold a tablet or phone over each paper', d: 'The camera finds the sheet, takes the picture by itself and marks every answer. The score shows at once and the paper is saved.' },
];
const PANELS = [<KeyPanel key="k" />, <ShadePanel key="s" />, <ScanPanel key="c" />];

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  useSiteScrollbar();
  const ctl = useRef({ loops: [] as Loop[], paused: false, scrolling: false, measure: () => {} });
  /** play the loops that are on screen, unless the page is scrolling or the visitor paused them */
  const sync = () => {
    const c = ctl.current;
    for (const l of c.loops) for (const a of l.anims) { if (l.on && !c.paused && !c.scrolling) a.play(); else a.pause(); }
  };

  // Scrolling pauses every loop; 160 ms after it stops, the one in view plays again. In the drawer that is the card
  // whose picture shows the most, neither off the screen nor under the card stacked over it, so a card coming up
  // into view plays as soon as most of it is there.
  useEffect(() => {
    const el = root.current; if (!el) return;
    const c = ctl.current; let t = 0;
    c.measure = () => {
      const vh = window.innerHeight; let active = -1, most = 120;
      const cards = [...el.querySelectorAll('.st-card')];
      cards.forEach((card, i) => {
        const r = (card.querySelector('.st-mock') || card).getBoundingClientRect();
        const over = cards[i + 1]?.getBoundingClientRect().top ?? vh;
        const shown = Math.min(r.bottom, over, vh) - Math.max(r.top, 0);
        if (shown > most) { most = shown; active = i; }
      });
      for (const l of c.loops) {
        if (l.card >= 0) l.on = l.card === active;
        else { const r = l.el.getBoundingClientRect(); l.on = r.bottom > 60 && r.top < vh - 60; }
      }
      sync();
    };
    const onScroll = () => {
      if (!c.scrolling) { c.scrolling = true; el.dataset.scrolling = ''; sync(); }
      window.clearTimeout(t);
      t = window.setTimeout(() => { c.scrolling = false; delete el.dataset.scrolling; c.measure(); }, 160);
    };
    const onResize = () => c.measure();
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onResize);
    return () => { window.clearTimeout(t); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize); };
  }, []);

  // The drawer's cards stick just under the section's heading; the heading's height sets where (--hh in landing.css).
  useEffect(() => {
    const sec = document.getElementById('how'); const head = sec?.querySelector<HTMLElement>('.how-head');
    if (!sec || !head) return;
    const ro = new ResizeObserver(() => sec.style.setProperty('--hh', `${head.offsetHeight}px`));
    ro.observe(head);
    return () => ro.disconnect();
  }, []);

  // Links to a part of this page glide there (unless the visitor asks for less motion) and keep the address in step.
  useEffect(() => {
    const go = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.('a[href^="#"], a[href^="/#"]'); if (!a) return;
      const id = a.getAttribute('href')!.split('#')[1]; const to = id && document.getElementById(id); if (!to) return;
      e.preventDefault();
      to.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      history.pushState(null, '', '#' + id);
    };
    document.addEventListener('click', go);
    return () => document.removeEventListener('click', go);
  }, []);

  // Motion loads after first paint, in a queue, so a phone opening the page has one thing to do at a time: the hero's
  // intro first (headline, then copy, drawings and picture); once it has settled and the browser is idle, the drawer's
  // scroll motion; and each looping picture only when it comes near the screen, built then and not before.
  // The Anime.js editor (a development tool for tuning the motion) loads only on http://localhost:3000/?editor, and
  // before the animations, so it sees every one.
  useEffect(() => {
    const el = root.current; if (!el) return;
    let dead = false; const undo: (() => void)[] = [];
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const idle = () => new Promise<void>(r => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 200)));
    const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
    (async () => {
      if (process.env.NODE_ENV === 'development' && new URLSearchParams(location.search).has('editor')) await import('@animatorkit/editor').catch(() => null);
      const [m, { createScope }] = await Promise.all([import('@/components/landing/motion'), import('animejs')]);
      if (dead) return;
      if (!reduce) { const hero = createScope({ root: el }).add(() => m.heroIntro()); undo.push(() => hero.revert()); }
      el.dataset.intro = 'done';
      // the hero film is set on its first frame now, while the picture is still hidden, and plays after
      let heroAnims: Anim[] = [];
      const heroScope = createScope({ root: el }).add(() => { heroAnims = m.heroFilm(); }); undo.push(() => heroScope.revert());
      const c = ctl.current;
      if (reduce) heroAnims.forEach(a => a.seek(27500)); // the results, the camera pulled back
      else {
        await wait(1300); if (dead) return;
        c.loops.push({ el: el.querySelector('.hp')!, anims: heroAnims, card: -1, on: false }); c.measure();
        await wait(500); await idle(); if (dead) return;
        const page = createScope({ root: el }).add(() => m.pageMotion()); undo.push(() => page.revert());
      }

      const makers: { target: Element | null; card: number; make: () => Anim[]; rest: number }[] = [
        { target: el.querySelector('.st-mock[data-i="0"]'), card: 0, make: m.keyLoop, rest: 6500 },
        { target: el.querySelector('.st-mock[data-i="1"]'), card: 1, make: m.shadeLoop, rest: 10500 },
        { target: el.querySelector('.st-mock[data-i="2"]'), card: 2, make: m.scanLoop, rest: 4000 },
      ];
      const build = (k: (typeof makers)[number]) => {
        let anims: Anim[] = [];
        const scope = createScope({ root: el }).add(() => { anims = k.make(); });
        undo.push(() => scope.revert());
        if (reduce) { anims.forEach(a => a.seek(k.rest)); return; } // under reduced motion every picture rests on a finished frame
        c.loops.push({ el: k.target!, anims, card: k.card, on: false });
        c.measure();
      };
      const near = new IntersectionObserver(es => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          near.unobserve(e.target);
          const k = makers.find(x => x.target === e.target); if (k) idle().then(() => { if (!dead) build(k); });
        }
      }, { rootMargin: '60% 0px' });
      makers.forEach(k => k.target && near.observe(k.target));
      undo.push(() => { near.disconnect(); c.loops.forEach(l => l.anims.forEach(a => a.pause())); c.loops = []; });

      // Section reveals, each built as its section comes close; one already on screen (a jump from a link) just shows.
      if (reduce) return;
      const reveals: { target: Element | null; make: () => unknown }[] = [
        { target: el.querySelector('#how'), make: m.howReveal },
        { target: el.querySelector('.st-stack'), make: m.cardsReveal },
        { target: el.querySelector('.lp-end'), make: m.endReveal },
      ];
      const soon = new IntersectionObserver(es => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          soon.unobserve(e.target);
          if (e.boundingClientRect.top < window.innerHeight * 0.9) continue;
          const k = reveals.find(x => x.target === e.target);
          if (k) { const sc = createScope({ root: el }).add(() => k.make() as (() => void) | undefined); undo.push(() => sc.revert()); }
        }
      }, { rootMargin: '0px 0px 70% 0px' });
      reveals.forEach(k => k.target && soon.observe(k.target));
      undo.push(() => soon.disconnect());
    })();
    return () => { dead = true; undo.reverse().forEach(f => f()); };
  }, []);

  const togglePause = () => { const c = ctl.current; c.paused = !c.paused; setPaused(c.paused); sync(); };

  return (
    <div className="lp" ref={root} data-intro="wait" data-paused={paused || undefined}>
      <section className="lp-hero" aria-labelledby="hero-h" data-enter>
        <div className="wrap hero-top">
          <DoodleSheet />
          <DoodlePhone />
          <h1 id="hero-h" className="lp-title"><span className="t1">Check every answer sheet</span> <span className="t2">with <span className="ul">your phone<Underline /></span>.</span></h1>
          <p className="lp-lede lp-fade">Write the exam in Word the way you always do. Easecan prints the answer sheets, and your phone camera checks each one as you hold it over the paper.</p>
          <div className="lp-ctas lp-fade">
            <Link href="/grade/" className="lb clay">Grade a test<HIcon name="arrow" className="lb-go" size={18} /></Link>
            <a href="#how" className="lb paper">See how it works</a>
          </div>
          <p className="lp-note lp-fade">Works without signal. Your class records stay on your phone.</p>
        </div>
        <div className="wrap">
          <HeroStage>
            <button type="button" className="lp-pause" onClick={togglePause} aria-pressed={paused} aria-label={paused ? 'Play the animations' : 'Pause the animations'} data-tip={paused ? 'Play' : 'Pause'}>
              <HIcon name={paused ? 'play' : 'pause'} size={17} />
            </button>
          </HeroStage>
        </div>
      </section>

      <section id="how" className="lp-how" aria-labelledby="how-h">
        <div className="how-head">
          <div className="wrap how-in">
            <h2 id="how-h" className="lp-h2">Write it, shade it, <span className="wl">scan it<WordLoop /></span>.</h2>
            <p>You keep writing exams the way you already do. Easecan takes over the checking.</p>
          </div>
        </div>
        <div className="st-stack">
          {STEPS.map((c, i) => (
            <article key={c.t} className="st-card" data-i={i} style={{ ['--i' as string]: i }}>
              <SketchBox seed={30 + i} r={26} amp={1.4} over={36} />
              <div className="st-copy">
                <NumberMark n={i + 1} seed={40 + i} />
                <h3>{c.t}</h3>
                <p>{c.d}</p>
              </div>
              <div className="st-mock" data-i={i}>{PANELS[i]}</div>
              <i className="st-shade" aria-hidden />
            </article>
          ))}
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
