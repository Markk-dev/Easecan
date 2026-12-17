import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Easecan',
    short_name: 'Easecan',
    description: 'Turn a Word exam into answer sheets and grade them with your phone camera. Works offline in your browser.',
    start_url: '/grade/',
    scope: '/',
    display: 'standalone',
    background_color: '#faf9f5',
    theme_color: '#c96442',
    categories: ['education', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
    shortcuts: [{ name: 'Exams', url: '/grade/' }],
  };
}
