/**
 * Input checks for the M1 routes. The same rules as the database (migration m1_identity), so a
 * bad request is refused before any write. Returns an error code the app turns into a message.
 */
import { checkFullPhone, countryByCode, SPECIALTIES } from '../../src/lib/stitchData'

export type Role = 'client' | 'tailor'
export const TERMS_VERSION = '0.1'

/** '+237 690 00 00 01', '237690000001' → '+237690000001', or null when not a real mobile number. */
export function normalisePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const digits = value.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15 || digits.startsWith('0')) return null
  return checkFullPhone(digits) ? '+' + digits : null
}

/** Hidden, never-mailed login id for Supabase Auth (AD-15). */
export const PHONE_LOGIN_DOMAIN = '@phone.stitchconnect.invalid'
export const loginIdFor = (phone: string) => `${phone.slice(1)}${PHONE_LOGIN_DOMAIN}`

export const isPin = (v: unknown): v is string => typeof v === 'string' && /^\d{4,6}$/.test(v)
export const isRole = (v: unknown): v is Role => v === 'client' || v === 'tailor'
export const isLang = (v: unknown): v is 'en' | 'fr' => v === 'en' || v === 'fr'
export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max + 1) : '')

export interface Place {
  country: string
  region: string
  city: string
  area: string
}

export function placeOf(v: unknown): Place | null {
  if (!v || typeof v !== 'object') return null
  const p = v as Record<string, unknown>
  const country = countryByCode(text(p.country, 2))
  if (!country) return null
  const region = text(p.region, 80)
  if (country.regions.length ? !country.regions.includes(region) : region !== '') return null
  const city = text(p.city, 80)
  const area = text(p.area, 80)
  if (!city || city.length > 80 || area.length > 80) return null
  return { country: country.code, region, city, area }
}

export interface SignupInput {
  /** WhatsApp check id (phone check on), or '' when the check is off (AD-41). */
  challengeId: string
  /** The typed number (phone check off), or '' when it comes from the check. */
  phone: string
  role: Role
  name: string
  workshop: string
  place: Place
  specialties: string[]
  genderSet: 'female' | 'male' | null
  chatLanguage: 'en' | 'fr'
  uiLanguage: 'en' | 'fr'
  pin: string
  termsVersion: string
}

/** Validates the sign-up body; returns the clean input or an error code. */
export function signupInput(b: Record<string, unknown>, phoneCheck: 'whatsapp' | 'off' = 'whatsapp'): SignupInput | { error: string } {
  const phone = phoneCheck === 'off' ? normalisePhone(b.phone) : ''
  if (phoneCheck === 'off' ? !phone : !isUuid(b.challengeId)) return { error: phoneCheck === 'off' ? 'phone' : 'verify_first' }
  if (!isRole(b.role)) return { error: 'bad_request' }
  const name = text(b.name, 80)
  if (!name || name.length > 80) return { error: 'name' }
  const place = placeOf(b.place)
  if (!place) return { error: 'place' }
  const tailor = b.role === 'tailor'
  const workshop = tailor ? text(b.workshop, 80) : ''
  if (tailor && (!workshop || workshop.length > 80)) return { error: 'workshop' }
  const specialties = tailor && Array.isArray(b.specialties) ? [...new Set(b.specialties.filter((s) => typeof s === 'string'))] : []
  if (tailor && (specialties.length < 1 || specialties.length > 5 || !specialties.every((s) => SPECIALTIES.includes(s))))
    return { error: 'specialties' }
  const genderSet = b.genderSet === 'female' || b.genderSet === 'male' ? b.genderSet : null
  if (!tailor && !genderSet) return { error: 'gender' }
  if (!isLang(b.chatLanguage) || !isLang(b.uiLanguage)) return { error: 'bad_request' }
  if (b.pin !== NO_PIN && !isPin(b.pin)) return { error: 'pin' }
  if (b.termsVersion !== TERMS_VERSION) return { error: 'terms' }
  return {
    challengeId: phoneCheck === 'off' ? '' : (b.challengeId as string),
    phone: phone ?? '',
    role: b.role,
    name,
    workshop,
    place,
    specialties: specialties as string[],
    genderSet,
    chatLanguage: b.chatLanguage,
    uiLanguage: b.uiLanguage,
    pin: b.pin as string,
    termsVersion: TERMS_VERSION,
  }
}

const NO_PIN = Symbol('no pin')

/**
 * M9 "Finish your account" for a Google or email account: the sign-up details without a PIN or a
 * WhatsApp check; `phone` is the contact number, saved as not verified (R3).
 */
export function finishInput(b: Record<string, unknown>): Omit<SignupInput, 'challengeId' | 'pin'> | { error: string } {
  const r = signupInput({ ...b, pin: NO_PIN }, 'off')
  if ('error' in r) return r
  const { challengeId: _c, pin: _p, ...rest } = r
  void _c
  void _p
  return rest
}
