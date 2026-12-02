import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { pwaOptions } from './pwa.config'

export default defineConfig({
  plugins: [react(), tailwindcss(), VitePWA(pwaOptions)],
  // Tailwind runs through its Vite plugin. An inline (empty) PostCSS config stops Vite from
  // picking up the legacy Figma app's postcss.config.mjs in the parent folder.
  css: { postcss: {} },
})
