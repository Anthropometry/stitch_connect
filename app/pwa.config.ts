import type { VitePWAOptions } from 'vite-plugin-pwa'

/**
 * PWA settings (AD-03). The service worker precaches only this app's own built files.
 * /api is never answered from cache. Body M model files get their own cache in M5/M8.
 * The register script is an external file (no inline script), so the strict CSP holds.
 */
export const pwaOptions: Partial<VitePWAOptions> = {
  registerType: 'prompt',
  injectRegister: 'script',
  includeAssets: ['brand/stitch-logo.png', 'brand/stitch-logo-light.png', 'carousel/*.jpg'],
  manifest: {
    name: 'Stitch Connect',
    short_name: 'Stitch Connect',
    description: 'Clients and tailors, together.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f6f1ea',
    theme_color: '#39251f',
    // M0 uses the 320 px brand logo; proper 192/512 and maskable icons come before launch (M7).
    icons: [{ src: '/brand/stitch-logo.png', sizes: '320x320', type: 'image/png' }],
  },
  workbox: {
    // jpg included so the welcome carousel photos show even offline on first screen (AD-39).
    globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}'],
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//],
  },
}
