import type { MetadataRoute } from 'next';

/** Lets phones keep the app on the home screen. iPhones show notifications only from there. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Tastora',
    short_name: 'Tastora',
    description: 'Order food from restaurants near you.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffc02e',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
