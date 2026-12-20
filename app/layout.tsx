import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/literata';
import '@fontsource-variable/caveat'; // the pen hand: the logo, the notes and the tooltips
import './globals.css';
import Nav from '@/components/Nav';
import Toaster from '@/components/Toaster';
import PwaRegister from '@/components/PwaRegister';
import Tips from '@/components/Tips';

export const metadata: Metadata = {
  title: { default: 'Easecan: grade multiple-choice tests with your phone', template: '%s · Easecan' },
  description: 'Easecan turns your Word exam into ¼-page answer sheets, then grades the stack through your phone camera. Free, offline, and nothing leaves your browser.',
  applicationName: 'Easecan',
  appleWebApp: { capable: true, title: 'Easecan', statusBarStyle: 'default' },
  other: { 'page-type': 'software', 'site-kind': 'software' },
  icons: { icon: [{ url: '/icons/icon.svg', type: 'image/svg+xml' }, { url: '/icons/icon-192.png', sizes: '192x192' }], apple: '/icons/apple-touch-icon.png' },
};
export const viewport: Viewport = { themeColor: '#faf9f5', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-type="software" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        <a href="#main" className="sr">Skip to content</a>
        <Nav />
        <main id="main">{children}</main>
        <Toaster />
        <Tips />
        <PwaRegister />
      </body>
    </html>
  );
}
