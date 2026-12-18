'use client';
/* The landing page. Pictures: components/landing/mocks.tsx (the app's results page and the three drawer panels, live
   HTML and SVG). Hand-drawn lines: components/landing/sketch.ts and sketch-ui.tsx. Motion: components/landing/motion.ts
   (Anime.js, editable in the Anime.js editor in development). Only one looping animation plays at a time, the one on
   screen, and none while the page scrolls, so scrolling stays smooth. The page reads fine with no script at all. */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import '@fontsource-variable/caveat';
import { Logo } from '@/components/Nav';
import { HIcon } from '@/components/landing/icons';
import { HeroStage, KeyPanel, ScanPanel, ShadePanel } from '@/components/landing/mocks';
import { Arrow, DoodlePhone, DoodleSheet, EndDoodles, NumberMark, SketchBox, SketchRule, Underline, WordLoop } from '@/components/landing/sketch-ui';
import '@/components/grade/grade.css';
import '@/components/landing/landing.css';

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
type Anim = { play(): unknown; pause(): unknown; seek(t: number): unknown; restart(): unknown };
/** a looping animation and where it plays: the hero picture (card -1) or one drawer card */
type Loop = { el: Element; anims: Anim[]; card: number; on: boolean };

const STEPS = [
  { t: 'Highlight the key as you type', d: 'Mark the right choice in your Word file with a highlighter, bold or underline. That becomes the answer key.' },
  { t: 'Students shade their own sheet', d: 'Four sheets print on one long bond page. Each student writes a name and shades one bubble per item.' },
  { t: 'Hold your phone over each paper', d: 'The camera finds the four corners and reads every bubble. Right answers light up first, then the misses.' },
];
const PANELS = [<KeyPanel key="k" />, <ShadePanel key="s" />, <ScanPanel key="c" />];
/* Tier names and features are a first draft for the owner to settle; prices are not set yet. */
const PLANS = [
  { n: 'Classroom', d: 'For trying Easecan with one class.', f: ['Answer sheets from your Word exam', 'Phone scanning that works offline', 'A score for every paper', 'Export to a spreadsheet'] },
  { n: 'Teacher', d: 'For a full load of classes and sections.', f: ['Everything in Classroom', 'All your classes and sections', 'Results by item and by topic', 'Printable packs of sheets'], pop: true },
  { n: 'School', d: 'For a department that shares its exams.', f: ['Everything in Teacher', 'Shared exams and answer keys', 'Results across sections', 'Help setting it up'] },
];
const FAQ = [
  ['Do I need internet?', 'Only to open Easecan the first time: it saves itself on your device. After that, adding exams, printing, scanning and grading all work offline, and you can install it like an app. Linking a phone to a laptop needs a connection.'],
  ['Where are the papers and scores kept?', 'In this browser, on your device. Nothing is uploaded, and there is no account to make.'],
  ['How accurate is the reading?', 'On 300 test photos of filled sheets (tilted, curled, shadowed, blurred, in light pencil, with erasures and crossed-out choices), every sheet was found and none of 12,588 answers was wrong without a flag. Clean fills are read on their own, 98.6% of them; an erasure, a cross or two marks on one item is flagged for a quick look instead of guessed.'],
  ['What do I need to scan?', 'A phone with a camera and a browser. Hold it over one sheet so the sheet fills most of the screen, in good light. It saves by itself and beeps.'],
  ['Which exam files work?', 'Word (.docx or the older .doc), PDF, OpenDocument (.odt) and Rich Text (.rtf), with numbered questions and lettered choices. A scanned PDF is only a picture, so open the file it was made from, or set up the exam by hand.'],
  ['What paper can I print on?', 'Long bond: four sheets to a page, two, or one. A4 splits the same way, and short bond takes one sheet.'],
];

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [faq, setFaq] = useState<number | null>(0);
  const [paused, setPaused] = useState(false);
  const ctl = useRef({ loops: [] as Loop[], paused: false, scrolling: false, measure: () => {} });
  /** play the loops that are on screen, unless the page is scrolling or the visitor paused them */
  const sync = () => {
    const c = ctl.current;
    for (const l of c.loops) for (const a of l.anims) { if (l.on && !c.paused && !c.scrolling) a.play(); else a.pause(); }
  };

  // html.lp-on styles the page scrollbar while the landing page is open (see landing.css: a class, not body:has(.lp))
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('lp-on');
    return () => html.classList.remove('lp-on');
  }, []);

  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setInstall(e as InstallEvent); };
    const done = () => { setInstalled(true); setInstall(null); };
    window.addEventListener('beforeinstallprompt', on); window.addEventListener('appinstalled', done);
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', done); };
  }, []);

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

  // The closing band's glow drifts only while the band is on screen.
  useEffect(() => {
    const end = root.current?.querySelector<HTMLElement>('.lp-end'); if (!end) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) end.dataset.on = ''; else delete end.dataset.on; });
    io.observe(end);
    return () => io.disconnect();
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
        { target: el.querySelector('.st-mock[data-i="2"]'), card: 2, make: m.scanLoop, rest: 4700 },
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
        { target: el.querySelector('#pricing'), make: m.priceReveal },
        { target: el.querySelector('#faq'), make: m.faqReveal },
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
  const doInstall = async () => { if (!install) return; await install.prompt(); const r = await install.userChoice; if (r.outcome === 'accepted') setInstalled(true); setInstall(null); };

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
            <button type="button" className="lp-pause" onClick={togglePause} aria-pressed={paused} aria-label={paused ? 'Play the animations' : 'Pause the animations'}>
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

      <section id="pricing" className="lp-price" aria-labelledby="price-h">
        <div className="wrap">
          <div className="pr-head">
            <h2 id="price-h" className="lp-h2">Plans for one class or a whole school</h2>
            <p>Prices are coming soon. The grader is open to use while we set them.</p>
          </div>
          <div className="pr-grid">
            {PLANS.map(p => (
              <article key={p.n} className={`pc${p.pop ? ' feat' : ''}`}>
                {p.pop && <SketchBox seed={120} r={20} amp={1.3} over={34} />}
                {p.pop && <p className="pc-flag"><span className="hand">Most popular</span><Arrow className="pc-arr" w={70} h={46} seed={122} pts={[[4, 10], [30, 6], [54, 16], [62, 40]]} /></p>}
                <h3>{p.n}</h3>
                <p className="pc-d">{p.d}</p>
                <p className="pc-price">Coming soon</p>
                <Link href="/grade/" className={`lb ${p.pop ? 'clay' : 'paper'}`}>Open the grader</Link>
                {p.pop ? <SketchRule seed={121} className="pc-rule" /> : <hr className="pc-rule" />}
                <ul>{p.f.map(x => <li key={x}><HIcon name="check" size={17} />{x}</li>)}</ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="wrap lp-faq" aria-labelledby="faq-h">
        <div className="faq-side">
          <h2 id="faq-h" className="lp-h2">Questions teachers ask</h2>
          <p>Still unsure? Try the grader on one quiz. Nothing leaves your phone.</p>
        </div>
        <dl className="faq-list">
          <div className="faq-top"><SketchRule seed={49} /></div>
          {FAQ.map(([q, a], i) => {
            const on = faq === i;
            return (
              <div key={q} className="faq-row" data-on={on || undefined}>
                <dt><button type="button" aria-expanded={on} aria-controls={`faq-${i}`} onClick={() => setFaq(on ? null : i)}>{q}
                  <svg className="faq-ico" viewBox="0 0 20 20" aria-hidden><path d="M3.6 10.3c4.3-.5 8.6-.4 12.9 0" /><path className="fi-v" d="M10.2 3.5c-.3 4.4-.2 8.7.1 13" /></svg>
                </button></dt>
                <dd className="faq-a" id={`faq-${i}`} aria-hidden={!on}><div><p>{a}</p></div></dd>
                <div className="faq-rule"><SketchRule seed={50 + i} /></div>
              </div>
            );
          })}
        </dl>
      </section>

      <div className="lp-end">
        <i className="end-glow" aria-hidden />
        <EndDoodles />
        <section className="wrap end-cta" aria-labelledby="end-h">
          <h2 id="end-h">Try it on your next quiz.</h2>
          <p>{installed ? 'Installed on this device.' : 'Open it once and it keeps working without signal.'}</p>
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
              <div><b>Grader</b><Link href="/grade/">Your exams</Link><a href="#how">How it works</a><a href="#pricing">Pricing</a></div>
              <div><b>Help</b><a href="#faq">Questions</a></div>
            </nav>
          </div>
          <div className="wrap ef-bottom"><span><HIcon name="lock" size={15} />Your papers never leave this browser.</span><span><HIcon name="offline" size={15} />Works offline</span></div>
        </footer>
      </div>
    </div>
  );
}
