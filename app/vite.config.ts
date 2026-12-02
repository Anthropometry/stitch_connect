import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { pwaOptions } from './pwa.config'

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), VitePWA(pwaOptions)],
  // Tailwind runs through its Vite plugin. An inline (empty) PostCSS config stops Vite from
  // picking up the legacy Figma app's postcss.config.mjs in the parent folder.
  css: { postcss: {} },
  // Development only: /reference/ renders the original Figma Make prototype component for
  // side-by-side design checks (AD-39). The production build never includes it.
  ...(command === 'serve'
    ? {
        resolve: {
          alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
          dedupe: ['react', 'react-dom'],
        },
        server: { fs: { allow: ['..'] } },
      }
    : {}),
}))
