'use client';
/* The bar at the bottom of the app on a phone or a tablet: Exams, Scan, Records. Scan stands in the middle and is the
   one in clay: it makes this device a laptop's scanner (components/grade/ScanMenu.tsx). A computer has no bar and no
   Scan: it is what gets scanned for. */
import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Ico, { type IcoName } from '@/components/icons';

const loadMenu = () => import('@/components/grade/ScanMenu');
const ScanMenu = dynamic(loadMenu, { ssr: false });
type Page = { href: string; label: string; icon: IcoName; on: (p: string) => boolean };

export default function MainDock({ cur, pages }: { cur: string; pages: Page[] }) {
  const [menu, setMenu] = useState<boolean | null>(null); // null until it is first asked for: then its code loads
  const page = (p: Page) => (
    <Link key={p.href} href={p.href} className="dock-link" aria-current={p.on(cur) ? 'page' : undefined}><Ico n={p.icon} s={22} /><span>{p.label}</span></Link>
  );
  return (
    <>
      <nav className="dock main-dock" aria-label="Main">
        {page(pages[0])}
        <button type="button" className="dock-link dock-scan" aria-haspopup="dialog" aria-expanded={!!menu} onClick={() => setMenu(true)} onPointerDown={() => { void loadMenu(); }}><Ico n="scan" s={22} /><span>Scan</span></button>
        {page(pages[1])}
      </nav>
      {menu !== null && <ScanMenu open={menu} onClose={() => setMenu(false)} />}
    </>
  );
}
