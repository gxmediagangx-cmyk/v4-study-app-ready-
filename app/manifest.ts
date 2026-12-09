import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Ruvo',
    short_name: 'Ruvo',
    description:
      'Offline-first daily tracker for study plans, five daily prayers, physical activity, and daily review videos.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#01000C',
    theme_color: '#090D16',
    icons: [
      {
        src: '/ruvo-icon-192-v2.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/ruvo-icon-512-v2.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/ruvo-icon-maskable-512-v2.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
