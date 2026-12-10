import { useSyncExternalStore } from 'react'

/**
 * The kind of screen the app is on (M7 device layouts, owner 2026-12-10: "let the experience be tailored
 * to the device"). Decided by the screen's width, not by the phone or computer's brand, so it is right
 * for any phone, iPad or Android tablet, laptop or desktop, and changes when a tablet is turned.
 * The same widths are used in the CSS (index.css, "Device layouts").
 */
export type Screen = 'phone' | 'tablet' | 'desktop'

export const TABLET_MIN = 768
export const DESKTOP_MIN = 1200

const query = (min: number) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(`(min-width: ${min}px)`) : null)

function read(): Screen {
  if (query(DESKTOP_MIN)?.matches) return 'desktop'
  if (query(TABLET_MIN)?.matches) return 'tablet'
  return 'phone'
}

function subscribe(onChange: () => void) {
  const lists = [query(TABLET_MIN), query(DESKTOP_MIN)].filter((q): q is MediaQueryList => !!q)
  for (const q of lists) q.addEventListener('change', onChange)
  return () => {
    for (const q of lists) q.removeEventListener('change', onChange)
  }
}

export function useScreen(): Screen {
  return useSyncExternalStore(subscribe, read, () => 'phone')
}
