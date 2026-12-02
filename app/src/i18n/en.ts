/**
 * English interface text. Wording from the Figma Make prototype is kept word for word (AD-39).
 * Every key must also exist in fr.ts (checked by the compiler and a test).
 */
export const en = {
  'app.name': 'Stitch Connect',

  // Welcome (prototype: Auth → 'welcome' step)
  'welcome.titleStart': 'Tailors and clients,',
  'welcome.titleEnd': 'together.',
  'welcome.create': 'Create an account',
  'welcome.signIn': 'Sign in',

  // Welcome carousel (prototype: SLIDES)
  'carousel.label': 'Tailors and clients on Stitch Connect',
  'carousel.showPhoto': 'Show photo',
  'slide.tag.tailors': 'For tailors',
  'slide.tag.together': 'Together',
  'slide.tag.clients': 'For clients',
  'slide1.line': 'Show the work your hands are proud of',
  'slide1.alt': 'A tailor with a tape measure around her neck pinning a linen dress on a dress form',
  'slide2.line': 'Measured with care, fitted in person',
  'slide2.alt': 'A tailor with a tape measure around his neck measuring a smiling client at the shoulders',
  'slide3.line': 'Clothes that fit the way you live',
  'slide3.alt': 'A client trying on a tailored tan blazer and brown trousers in front of a mirror',
  'slide4.line': 'Choose the fabric side by side',
  'slide4.alt': 'A tailor and a client laughing together while choosing kente and ankara fabric',
  'slide5.line': 'Find your tailor from anywhere',
  'slide5.alt': 'A client on a sofa browsing tailors on his phone',

  // Interface language (AD-07)
  'lang.label': 'Language',
  'lang.en': 'English',
  'lang.fr': 'Français',

  // Steps not built yet (M0 only)
  'soon.title': 'Coming in the next update',
  'soon.body': 'Creating an account and signing in arrive with the next milestone (M1).',
  'soon.back': 'Back',

  'notFound.title': 'Page not found',
  'notFound.body': 'This page does not exist or has moved.',
  'notFound.back': 'Back to home',
} as const

export type MessageKey = keyof typeof en
export type Messages = Record<MessageKey, string>
