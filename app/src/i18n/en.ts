/** English interface text. Every key must also exist in fr.ts (checked by the compiler and a test). */
export const en = {
  'app.name': 'Stitch Connect',
  'home.titleStart': 'Tailors and clients,',
  'home.titleEnd': 'together.',
  'home.lead': 'Find a tailor near you, share your measurements and follow your order, all in one place.',
  'home.status': 'The new Stitch Connect is being built. Sign-up opens soon.',
  'lang.label': 'Language',
  'lang.en': 'English',
  'lang.fr': 'Français',
  'notFound.title': 'Page not found',
  'notFound.body': 'This page does not exist or has moved.',
  'notFound.back': 'Back to home',
} as const

export type MessageKey = keyof typeof en
export type Messages = Record<MessageKey, string>
