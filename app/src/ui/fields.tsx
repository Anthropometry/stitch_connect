import { useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import type { Language } from '../i18n/language'
import type { MessageKey } from '../i18n/en'
import { regionName, specialtyName } from '../lib/labels'
import { checkPhone, COUNTRIES, countryByCode, SPECIALTIES } from '../lib/stitchData'
import { fmt, toast } from './chrome'
import { Icon } from './Icon'

/**
 * Form fields ported from the prototype (PhoneField, PlaceFields, SpecialtyPicker, GenderPicker,
 * PinInput), same markup and classes (AD-39). Text comes from the EN/FR dictionaries; country
 * names are shown in the interface language.
 */

export type Role = 'client' | 'tailor'
export type Place = { country: string; region: string; city: string; area: string }

/** Country name in the interface language (falls back to the English name from the data). */
export function countryName(code: string, lang: Language): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) || countryByCode(code)?.name || code
  } catch {
    return countryByCode(code)?.name || code
  }
}

const sortedCountries = (lang: Language) =>
  COUNTRIES.filter((c) => c.dial)
    .map((c) => ({ ...c, label: countryName(c.code, lang) }))
    .sort((a, b) => a.label.localeCompare(b.label, lang))

/** Translated problem with a typed number, or '' when it is fine. */
export function phoneProblem(country: string, typed: string, t: (k: MessageKey) => string, lang: Language): string {
  const check = checkPhone(country, typed)
  if (check.ok) return ''
  const c = countryByCode(country)
  if (!c || !c.dial) return t('err.phoneCountry')
  if (!typed.replace(/\D/g, '')) return t('err.phoneEnter')
  const n = c.dial.length === 4 && c.dial.startsWith('1') ? '7' : check.lengths.length ? check.lengths.join(' / ') : '6–12'
  return fmt(t('err.phoneLength'), { country: countryName(c.code, lang), n, dial: c.dial })
}

export function PhoneField({
  label,
  country,
  onCountry,
  number,
  onNumber,
  hint,
  problem,
}: {
  label: string
  country: string
  onCountry: (code: string) => void
  number: string
  onNumber: (v: string) => void
  hint?: string
  problem?: string
}) {
  const { t, lang } = useI18n()
  const c = countryByCode(country)
  const lengths = checkPhone(country, '').lengths
  const max = lengths.length ? Math.max(...lengths) : 12
  return (
    <label className={'field' + (problem ? ' invalid' : '')}>
      <span>{label}</span>
      <span className="phone-row">
        <span className="dial">
          <select value={country} onChange={(e) => onCountry(e.target.value)} aria-label={t('phone.countryCode')}>
            {sortedCountries(lang).map((x) => (
              <option key={x.code} value={x.code}>
                {x.label} (+{x.dial})
              </option>
            ))}
          </select>
          <b>+{c ? c.dial : ''}</b>
          <Icon name="down" size={14} />
        </span>
        <input
          value={number}
          onChange={(e) => {
            const v = e.target.value.replace(/[^\d\s()+-]/g, '')
            // Room for a leading 0 or a pasted country code, never longer than an international number.
            if (v.replace(/\D/g, '').length <= Math.min(15, max + (c ? c.dial.length : 0) + 2)) onNumber(v)
          }}
          inputMode="tel"
          type="tel"
          placeholder={t('phone.placeholder')}
          autoComplete="tel-national"
          aria-invalid={Boolean(problem)}
        />
      </span>
      {problem ? <small className="field-error">{problem}</small> : hint && <small className="hint">{hint}</small>}
    </label>
  )
}

export function placeProblem(p: Place): MessageKey | '' {
  const c = countryByCode(p.country)
  if (!c) return 'err.country'
  if (c.regions.length && !p.region) return 'err.region'
  if (!p.city.trim()) return 'err.city'
  return ''
}

export function PlaceFields({ role, value, onChange }: { role: Role; value: Place; onChange: (p: Place) => void }) {
  const { t, lang } = useI18n()
  const c = countryByCode(value.country)
  const tailor = role === 'tailor'
  return (
    <>
      <label className="field">
        <span>{t(tailor ? 'place.countryTailor' : 'place.countryClient')}</span>
        <span className="select-wrap">
          <select value={value.country} onChange={(e) => onChange({ ...value, country: e.target.value, region: '' })}>
            <option value="">{t('place.chooseCountry')}</option>
            {sortedCountries(lang).map((x) => (
              <option key={x.code} value={x.code}>
                {x.label}
              </option>
            ))}
          </select>
          <Icon name="down" size={16} />
        </span>
      </label>
      {c && c.regions.length > 0 && (
        <label className="field">
          <span>{t('place.region')}</span>
          <span className="select-wrap">
            <select value={value.region} onChange={(e) => onChange({ ...value, region: e.target.value })}>
              <option value="">{t('place.chooseRegion')}</option>
              {c.regions.map((r) => (
                <option key={r} value={r}>
                  {regionName(value.country, r, lang)}
                </option>
              ))}
            </select>
            <Icon name="down" size={16} />
          </span>
        </label>
      )}
      <label className="field">
        <span>{t('place.city')}</span>
        <input
          value={value.city}
          onChange={(e) => onChange({ ...value, city: e.target.value })}
          placeholder={t(tailor ? 'place.cityPhTailor' : 'place.cityPhClient')}
          autoComplete="address-level2"
        />
      </label>
      {tailor && (
        <label className="field">
          <span>
            {t('place.area')} <em className="optional">{t('common.optional')}</em>
          </span>
          <input
            value={value.area}
            onChange={(e) => onChange({ ...value, area: e.target.value })}
            placeholder={t('place.areaPh')}
          />
        </label>
      )}
    </>
  )
}

/** Dropdown with ticks. Tailors can pick up to five (prototype SpecialtyPicker). */
export function SpecialtyPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { t, lang } = useI18n()
  const [open, setOpen] = useState(false)
  const toggle = (s: string) => {
    if (value.includes(s)) onChange(value.filter((x) => x !== s))
    else if (value.length < 5) onChange([...value, s])
    else toast(t('spec.max'))
  }
  return (
    <div className="field">
      <span>{t('spec.label')}</span>
      <button
        type="button"
        className={'dropdown' + (open ? ' open' : '')}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className={value.length ? '' : 'placeholder'}>
          {value.length ? value.map((s) => specialtyName(s, lang)).join(', ') : t('spec.placeholder')}
        </span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <div className="dropdown-list" role="listbox" aria-multiselectable="true">
          {SPECIALTIES.map((s) => (
            <button
              type="button"
              key={s}
              role="option"
              aria-selected={value.includes(s)}
              className={value.includes(s) ? 'on' : ''}
              onClick={() => toggle(s)}
            >
              <span className="tick">{value.includes(s) && <Icon name="check" size={14} />}</span>
              {specialtyName(s, lang)}
            </button>
          ))}
          <button type="button" className="done" onClick={() => setOpen(false)}>
            {t('common.done')}
          </button>
        </div>
      )}
    </div>
  )
}

export function GenderPicker({ value, onChange }: { value: string; onChange: (v: 'female' | 'male') => void }) {
  const { t } = useI18n()
  return (
    <div className="field">
      <span>{t('gender.label')}</span>
      <div className="segment inline" role="radiogroup">
        <button
          type="button"
          role="radio"
          aria-checked={value === 'female'}
          className={value === 'female' ? 'on' : ''}
          onClick={() => onChange('female')}
        >
          {t('gender.female')}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value === 'male'}
          className={value === 'male' ? 'on' : ''}
          onClick={() => onChange('male')}
        >
          {t('gender.male')}
        </button>
      </div>
      <small className="hint">{t('gender.hint')}</small>
    </div>
  )
}

/** Chat language: English and French at launch (P12). Prototype LanguageSelect markup. */
export function ChatLanguageSelect({ value, onChange }: { value: string; onChange: (code: Language) => void }) {
  const { t } = useI18n()
  return (
    <span className="lang-select">
      <Icon name="globe" size={18} />
      <select value={value} onChange={(e) => onChange(e.target.value as Language)} aria-label={t('chatLang.label')}>
        <option value="en">{t('lang.en')}</option>
        <option value="fr">{t('lang.fr')}</option>
      </select>
    </span>
  )
}

export function PinInput({
  value,
  onChange,
  label,
  autoFocus,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  autoFocus?: boolean
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        type="password"
        placeholder="••••••"
        className="pin"
        autoFocus={autoFocus}
        autoComplete="off"
      />
    </label>
  )
}
