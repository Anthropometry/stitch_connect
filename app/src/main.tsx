import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Latin subsets only: they cover English and French (é, è, ç, à…).
import '@fontsource/manrope/latin-400.css'
import '@fontsource/manrope/latin-600.css'
import '@fontsource/manrope/latin-700.css'
import '@fontsource/dm-serif-display/latin-400.css'
import '@fontsource/dm-serif-display/latin-400-italic.css'
import './styles/index.css'
import { App } from './App'
import { registerSW } from 'virtual:pwa-register'

// Offline support and automatic updates (pwa.config.ts). A new version is fetched when the
// app opens and replaces the old one straight away.
registerSW({ immediate: true })

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
