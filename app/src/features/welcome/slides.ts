import type { MessageKey } from '../../i18n/en'

/** Welcome carousel photos, in the prototype's order (StitchFlow.tsx SLIDES). */
export const SLIDES: readonly { src: string; tag: MessageKey; line: MessageKey; alt: MessageKey }[] = [
  { src: '/carousel/carousel-1.jpg', tag: 'slide.tag.tailors', line: 'slide1.line', alt: 'slide1.alt' },
  { src: '/carousel/carousel-2.jpg', tag: 'slide.tag.together', line: 'slide2.line', alt: 'slide2.alt' },
  { src: '/carousel/carousel-3.jpg', tag: 'slide.tag.clients', line: 'slide3.line', alt: 'slide3.alt' },
  { src: '/carousel/carousel-4.jpg', tag: 'slide.tag.together', line: 'slide4.line', alt: 'slide4.alt' },
  { src: '/carousel/carousel-5.jpg', tag: 'slide.tag.clients', line: 'slide5.line', alt: 'slide5.alt' },
]

/** Time each photo stays on screen (prototype: 4500 ms). */
export const SLIDE_MS = 4500

/** Light logo drawn over the photo (prototype: LOGO_LIGHT, extracted to a file). */
export const LOGO_LIGHT = '/brand/stitch-logo-light.png'
