import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { isLanguage } from '../../i18n/language'
import { api, ApiError, errorText, type ServerSession } from '../../lib/api'
import { downloadJson, exportMyData, isAdmin } from '../../lib/moderation'
import { disablePush, enablePush, pushState, type PushState } from '../../lib/push'
import { useSession, type Profile, type TailorProfile } from '../../lib/session'
import { supabase } from '../../lib/supabase'
import { usePhoneCheck } from '../../lib/usePhoneCheck'
import { checkPhone, DEFAULT_COUNTRY } from '../../lib/stitchData'
import { Avatar, fmt, Sheet, toast, warm } from '../../ui/chrome'
import { Icon } from '../../ui/Icon'
import { withdrawKeptPhotos } from '../../lib/camera'

import { CoverImg, PhotoButton } from '../../ui/catalogue'

import { mediaUrl, uploadPhoto } from '../../lib/catalogue'
import {
  ChatLanguageSelect,
  GenderPicker,
  PhoneField,
  phoneProblem,
  PinInput,
  PlaceFields,
  placeProblem,
  SpecialtyPicker,
  type Place,
} from '../../ui/fields'
import { prettyPhone, VerifyStep, type CheckStart } from '../auth/VerifyStep'

/**
 * Profile, ported from the prototype's ProfilePage (AD-39). Changes (spec M1 §1.5): save feedback
 * under the button (FB-T8), change number with PIN + WhatsApp check (D8), interface language and
 * units (D9), adding a second role (D10, AD-40), delete account (D11). Photos come in M2 (D12).
 */
type Draft = { name: string; studio: string; bio: string; place: Place; specialties: string[]; gender: string }

const draftOf = (p: Profile, tp: TailorProfile | null, asTailor: boolean): Draft => ({
  name: p.name,
  studio: tp?.workshop_name ?? '',
  bio: tp?.bio ?? '',
  place:
    asTailor && tp
      ? { country: tp.country, region: tp.region, city: tp.city, area: tp.area }
      : { country: p.country ?? '', region: p.region, city: p.city, area: p.area },
  specialties: tp?.specialties ?? [],
  gender: p.gender_set ?? '',
})

/** Re-mounts the form when the person switches role, so the draft always starts from saved values. */
export function ProfilePage() {
  const me = useSession().profile!
  const asTailor = me.last_role ? me.last_role === 'tailor' : me.is_tailor && !me.is_client
  return <ProfileForm key={`${me.id}-${asTailor ? 'tailor' : 'client'}`} asTailor={asTailor} />
}

function ProfileForm({ asTailor }: { asTailor: boolean }) {
  const { t, lang, setLang } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const me = s.profile!
  const phoneCheck = usePhoneCheck()
  const [draft, setDraft] = useState<Draft>(() => draftOf(me, s.tailor, asTailor))
  const [busy, setBusy] = useState('')
  const [saveNote, setSaveNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [panel, setPanel] = useState<'' | 'phone' | 'pin'>('')
  const [error, setError] = useState('')
  const [pins, setPins] = useState({ current: '', next: '', again: '' })
  const [dialCountry, setDialCountry] = useState(me.country || DEFAULT_COUNTRY)
  const [newNumber, setNewNumber] = useState('')
  const [phonePin, setPhonePin] = useState('')
  const [check, setCheck] = useState<{ phone: string; start: CheckStart; token: string } | null>(null)
  const [sheet, setSheet] = useState<'' | 'addTailor' | 'addClient' | 'delete' | 'download' | 'photos'>('')
  const [downloadPin, setDownloadPin] = useState('')
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    let live = true
    void isAdmin().then((a) => live && setAdmin(a))
    return () => {
      live = false
    }
  }, [me.id])

  // M6 Download my data (Privacy Policy): the person's own data as one JSON file.
  const download = async () => {
    setBusy('download')
    try {
      downloadJson(await exportMyData(downloadPin, await s.accessToken()), `stitch-connect-my-data-${new Date().toISOString().slice(0, 10)}.json`)
      toast(t('profile.downloadDone'))
      setSheet('')
      setDownloadPin('')
    } catch (e) {
      toast(errorText(e, t))
    } finally {
      setBusy('')
    }
  }

  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(me, s.tailor, asTailor))
  const missingLocation = !me.country || !me.city

  const work = async (what: string, fn: () => Promise<void>) => {
    setBusy(what)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(errorText(e, t))
    } finally {
      setBusy('')
    }
  }

  /** Profile photo (800 px) and workshop cover (1600 px), prototype ProfilePage (D12). */
  const setPhoto = async (kind: 'avatar' | 'cover', fileId: string | null) => {
    const res =
      kind === 'avatar'
        ? await supabase.from('profiles').update({ avatar_file: fileId }).eq('id', me.id)
        : await supabase.from('tailor_profiles').update({ cover_file: fileId }).eq('profile_id', me.id)
    if (res.error) throw new Error(t('err.generic'))
    await s.reload()
  }
  // Errors show as a toast: the photo buttons are at the top, far from the form's error line.
  const photoWork = async (kind: 'avatar' | 'cover', fn: () => Promise<void>) => {
    setBusy(kind)
    try {
      await fn()
    } catch (e) {
      toast(errorText(e, t))
    } finally {
      setBusy('')
    }
  }
  const photo = (kind: 'avatar' | 'cover', file: File) =>
    photoWork(kind, async () => {
      const up = await uploadPhoto(file, kind === 'cover' ? 1600 : 800, await s.accessToken())
      await setPhoto(kind, up.id)
      toast(t(kind === 'cover' ? 'toast.cover' : 'toast.avatar'))
    })
  const removePhoto = (kind: 'avatar' | 'cover') => photoWork(kind, () => setPhoto(kind, null))

  /** FB-T8: the result is shown right under the Save button, and the form returns to view state. */
  const save = async () => {
    setSaveNote(null)
    if (!draft.name.trim()) return setSaveNote({ ok: false, text: t('err.name') })
    const problem = placeProblem(draft.place)
    if (problem) return setSaveNote({ ok: false, text: t(problem) })
    if (asTailor && !draft.studio.trim()) return setSaveNote({ ok: false, text: t('err.workshop') })
    if (asTailor && !draft.specialties.length) return setSaveNote({ ok: false, text: t('err.specialties') })
    setBusy('save')
    try {
      const area = asTailor ? draft.place.area : ''
      const res = asTailor
        ? await Promise.all([
            supabase.from('profiles').update({ name: draft.name.trim() }).eq('id', me.id),
            supabase
              .from('tailor_profiles')
              .update({ workshop_name: draft.studio.trim(), bio: draft.bio.trim(), specialties: draft.specialties, ...draft.place, area })
              .eq('profile_id', me.id),
          ])
        : [
            await supabase
              .from('profiles')
              .update({ name: draft.name.trim(), ...draft.place, area, gender_set: draft.gender || null })
              .eq('id', me.id),
          ]
      if (res.some((r) => r.error)) throw new Error(t('err.generic'))
      await s.reload()
      setSaveNote({ ok: true, text: t('profile.saved') })
    } catch (e) {
      setSaveNote({ ok: false, text: errorText(e, t) })
    } finally {
      setBusy('')
    }
  }

  const updateMe = (patch: Partial<Profile>) =>
    work('pref', async () => {
      const { error: e } = await supabase.from('profiles').update(patch).eq('id', me.id)
      if (e) throw new Error(t('err.generic'))
      await s.reload()
    })

  const adoptAndToast = async (r: { session: ServerSession }, text: string) => {
    await s.adopt(r.session)
    toast(text)
  }

  const savePin = () =>
    work('pin', async () => {
      if (!/^\d{4,6}$/.test(pins.next)) throw new Error(t('err.pinLength'))
      if (pins.next !== pins.again) throw new Error(t('err.pinMatch'))
      const r = await api<{ session: ServerSession }>('pin/change', { currentPin: pins.current, pin: pins.next }, await s.accessToken())
      setPins({ current: '', next: '', again: '' })
      setPanel('')
      await adoptAndToast(r, t('toast.pinChanged'))
    })

  const startNumberChange = () =>
    work('phone', async () => {
      const c = checkPhone(dialCountry, newNumber)
      if (!c.ok) throw new Error(phoneProblem(dialCountry, newNumber, t, lang))
      if (!/^\d{4,6}$/.test(phonePin)) throw new Error(t('err.pinEnter'))
      const token = await s.accessToken()
      const start = await api<CheckStart>('verify/start', { phone: c.phone, purpose: 'change' }, token)
      setCheck({ phone: c.phone, start, token })
    })

  const onNumberConfirmed = useCallback(
    (challengeId: string) => {
      const pinNow = phonePin
      void (async () => {
        try {
          const r = await api<{ session: ServerSession }>(
            'phone/change',
            { challengeId, currentPin: pinNow },
            await s.accessToken(),
          )
          setCheck(null)
          setPanel('')
          setNewNumber('')
          setPhonePin('')
          await adoptAndToast(r, t('toast.numberChanged'))
        } catch (e) {
          setCheck(null)
          setError(errorText(e, t))
        }
      })()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phonePin],
  )

  if (check) {
    return (
      <VerifyStep
        phone={check.phone}
        purpose="change"
        start={check.start}
        accessToken={check.token}
        onBack={() => setCheck(null)}
        onConfirmed={onNumberConfirmed}
      />
    )
  }

  const signOut = () => void s.signOut().then(() => navigate('/', { replace: true }))

  return (
    <div className="page roomy fade-in">
      {asTailor ? (
        <div className="cover" style={{ background: warm(me.tone) }}>
          {s.tailor?.cover_key && <CoverImg src={mediaUrl(s.tailor.cover_key)} alt="" />}
          <div className="cover-bar end">
            <span className="cover-actions">
              <PhotoButton
                label={s.tailor?.cover_key ? t('cover.change') : t('cover.add')}
                busy={busy === 'cover'}
                icon="image"
                className="chip cover-chip"
                onPick={(f) => void photo('cover', f)}
              />
            </span>
          </div>
        </div>
      ) : (
        <div className="pad title-row">
          <h1 className="serif h1 top">{t('profile.title')}</h1>
          <button className="chip ghost" onClick={signOut}>
            {t('profile.signOut')}
          </button>
        </div>
      )}
      <div className={'pad profile-head' + (asTailor ? ' lifted' : '')}>
        <Avatar name={me.name} tone={me.tone} photo={mediaUrl(me.avatar_key)} size={84} />
        <div className="photo-actions">
          <PhotoButton
            label={me.avatar_key ? t('photo.change') : t('photo.add')}
            busy={busy === 'avatar'}
            onPick={(f) => void photo('avatar', f)}
          />
          {me.avatar_key && (
            <button type="button" className="link small" onClick={() => void removePhoto('avatar')}>
              {t('photo.remove')}
            </button>
          )}
          {asTailor && s.tailor?.cover_key && (
            <button type="button" className="link small" onClick={() => void removePhoto('cover')}>
              {t('cover.remove')}
            </button>
          )}
          {/* Sign out near the top, under the cover at the other end from the photo (owner, 2026-12-10). */}
          {asTailor && (
            <button type="button" className="chip ghost sign-out" onClick={signOut}>
              {t('profile.signOut')}
            </button>
          )}
        </div>
      </div>

      <div className="pad form">
        {s.notice && (
          <p className="hint" role="status">
            {s.notice}{' '}
            <button type="button" className="link small" onClick={() => s.setNotice('')}>
              {t('common.close')}
            </button>
          </p>
        )}

        {me.is_client && me.is_tailor && (
          <div className="field">
            <span>{t('profile.usingAs')}</span>
            <div className="segment inline" role="radiogroup">
              {(['client', 'tailor'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={(asTailor ? 'tailor' : 'client') === r}
                  className={(asTailor ? 'tailor' : 'client') === r ? 'on' : ''}
                  onClick={() => void updateMe({ last_role: r })}
                >
                  {t(r === 'tailor' ? 'kicker.tailor' : 'kicker.client')}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="kicker spaced">{t(asTailor ? 'profile.aboutTailor' : 'profile.aboutClient')}</p>
        {missingLocation && <p className="hint">{t('profile.completeLocation')}</p>}
        <label className="field">
          <span>{t('field.name')}</span>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoComplete="name" />
        </label>
        {asTailor && (
          <label className="field">
            <span>{t('field.workshop')}</span>
            <input value={draft.studio} onChange={(e) => setDraft({ ...draft, studio: e.target.value })} />
          </label>
        )}
        <PlaceFields role={asTailor ? 'tailor' : 'client'} value={draft.place} onChange={(place) => setDraft({ ...draft, place })} />
        {asTailor ? (
          <>
            <SpecialtyPicker value={draft.specialties} onChange={(specialties) => setDraft({ ...draft, specialties })} />
            <label className="field">
              <span>
                {t('field.bio')} <em className="optional">{t('common.optional')}</em>
              </span>
              <textarea value={draft.bio} onChange={(e) => setDraft({ ...draft, bio: e.target.value })} rows={3} />
            </label>
          </>
        ) : (
          <GenderPicker value={draft.gender} onChange={(gender) => setDraft({ ...draft, gender })} />
        )}
        {(changed || saveNote) && (
          <>
            {changed && (
              <button className="btn primary" onClick={() => void save()} disabled={busy === 'save'}>
                {busy === 'save' ? t('common.saving') : t('profile.save')}
              </button>
            )}
            {saveNote && (
              <p className={saveNote.ok ? 'muted small' : 'error'} role="status">
                {saveNote.text}
              </p>
            )}
          </>
        )}

        <p className="kicker spaced">{t('profile.chat')}</p>
        <label className="field">
          <span>{t('chatLang.label')}</span>
          <ChatLanguageSelect
            value={me.chat_language}
            onChange={(c) => {
              // The app's text follows the chat language; the interface setting below can still differ.
              setLang(c)
              void updateMe({ chat_language: c, ui_language: c })
            }}
          />
        </label>

        {asTailor && s.tailor && (
          <label className="check">
            <input
              type="checkbox"
              checked={s.tailor.show_phone}
              disabled={busy === 'showPhone'}
              onChange={(e) => {
                const on = e.target.checked
                void work('showPhone', async () => {
                  const { error } = await supabase.from('tailor_profiles').update({ show_phone: on }).eq('profile_id', me.id)
                  if (error) throw new ApiError('server_error')
                  await s.reload()
                })
              }}
            />
            <span>
              {t('profile.showPhone')}
              <small className="muted">{t('profile.showPhoneHint')}</small>
            </span>
          </label>
        )}

        <p className="kicker spaced">{t('profile.app')}</p>
        <label className="field">
          <span>{t('profile.uiLanguage')}</span>
          <span className="select-wrap">
            <select
              value={lang}
              onChange={(e) => {
                if (!isLanguage(e.target.value)) return
                setLang(e.target.value)
                void updateMe({ ui_language: e.target.value })
              }}
            >
              <option value="en">{t('lang.en')}</option>
              <option value="fr">{t('lang.fr')}</option>
            </select>
          </span>
        </label>
        <label className="field">
          <span>{t('profile.units')}</span>
          <span className="select-wrap">
            <select value={me.unit} onChange={(e) => void updateMe({ unit: e.target.value === 'in' ? 'in' : 'cm' })}>
              <option value="cm">{t('units.cm')}</option>
              <option value="in">{t('units.in')}</option>
            </select>
          </span>
        </label>

        <PushSwitches me={me} onPreview={(on) => void updateMe({ notify_preview: on })} />

        <p className="kicker spaced">{t('profile.roles')}</p>
        {!me.is_tailor && (
          <button type="button" className="btn ghost" onClick={() => setSheet('addTailor')}>
            {t('profile.addTailor')}
          </button>
        )}
        {!me.is_client && (
          <button type="button" className="btn ghost" onClick={() => setSheet('addClient')}>
            {t('profile.addClient')}
          </button>
        )}

        <p className="kicker spaced">{t('profile.signInSection')}</p>
        {me.phone ? (
          <>
        <div className="setting">
          <span className="row-text">
            <b>{t('profile.phone')}</b>
            <small>
              {prettyPhone(me.phone)}
              {!me.phone_verified && ` · ${t('profile.notVerified')}`}
            </small>
          </span>
          {phoneCheck !== 'off' && (
            <button
              className="link small"
              onClick={() => {
                setPanel(panel === 'phone' ? '' : 'phone')
                setError('')
              }}
            >
              {panel === 'phone' ? t('common.cancel') : t('common.change')}
            </button>
          )}
        </div>
        {phoneCheck === 'off' && <small className="hint">{t('profile.numberChangePaused')}</small>}
        {panel === 'phone' && (
          <div className="panel">
            <PinInput label={t('profile.currentPin')} value={phonePin} onChange={setPhonePin} />
            <PhoneField
              label={t('profile.newNumber')}
              country={dialCountry}
              onCountry={setDialCountry}
              number={newNumber}
              onNumber={setNewNumber}
              hint={t('profile.newNumberHint')}
            />
            <button className="btn primary slim" disabled={busy === 'phone' || !newNumber.trim()} onClick={() => void startNumberChange()}>
              {busy === 'phone' ? t('common.saving') : t('common.continue')}
            </button>
          </div>
        )}
        <div className="setting">
          <span className="row-text">
            <b>{t('profile.pin')}</b>
            <small>{t('profile.pinHint')}</small>
          </span>
          <button
            className="link small"
            onClick={() => {
              setPanel(panel === 'pin' ? '' : 'pin')
              setError('')
            }}
          >
            {panel === 'pin' ? t('common.cancel') : t('common.change')}
          </button>
        </div>
        {panel === 'pin' && (
          <div className="panel">
            <PinInput label={t('profile.currentPin')} value={pins.current} onChange={(v) => setPins({ ...pins, current: v })} />
            <PinInput label={t('profile.newPin')} value={pins.next} onChange={(v) => setPins({ ...pins, next: v })} />
            <PinInput label={t('profile.confirmPin')} value={pins.again} onChange={(v) => setPins({ ...pins, again: v })} />
            <small className="hint">{t('err.pinLength')}</small>
            <button className="btn primary slim" onClick={() => void savePin()} disabled={busy === 'pin'}>
              {busy === 'pin' ? t('common.saving') : t('profile.savePin')}
            </button>
          </div>
        )}
          </>
        ) : (
          // M9: Google or email account: the email signs in; the number is a contact number, never verified.
          <>
            <div className="setting">
              <span className="row-text">
                <b>{t('profile.email')}</b>
                <small>{me.email}</small>
                <small>{t('profile.emailHint')}</small>
              </span>
            </div>
            <div className="setting">
              <span className="row-text">
                <b>{t('profile.contactPhone')}</b>
                <small>
                  {me.contact_phone ? prettyPhone(me.contact_phone) : ''} · {t('profile.notVerified')}
                </small>
              </span>
            </div>
          </>
        )}
        <div className="setting">
          <span className="row-text">
            <b>{t('profile.blocked')}</b>
            <small>{t('profile.blockedHint')}</small>
          </span>
          <button className="link small" onClick={() => navigate('/profile/blocked')}>
            {t('common.open')}
          </button>
        </div>
        <div className="setting">
          <span className="row-text">
            <b>{t('profile.download')}</b>
            <small>{t('profile.downloadHint')}</small>
          </span>
          <button className="link small" onClick={() => setSheet('download')}>
            {t('profile.downloadGo')}
          </button>
        </div>
        {me.is_client && (
          <div className="setting">
            <span className="row-text">
              <b>{t('photos.kept')}</b>
              <small>{t('photos.keptHint')}</small>
            </span>
            <button className="link small" onClick={() => setSheet('photos')}>
              {t('photos.delete')}
            </button>
          </div>
        )}
        {admin && (
          <div className="setting">
            <span className="row-text">
              <b>{t('admin.title')}</b>
              <small>{t('admin.hint')}</small>
            </span>
            <button className="link small" onClick={() => navigate('/admin')}>
              {t('common.open')}
            </button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn ghost danger top-gap" onClick={() => setSheet('delete')}>
          {t('profile.delete')}
        </button>
      </div>
      <div style={{ height: 40 }} />

      {sheet === 'addTailor' && <AddTailorSheet onClose={() => setSheet('')} />}
      {sheet === 'addClient' && <AddClientSheet onClose={() => setSheet('')} />}
      {sheet === 'delete' && <DeleteSheet onClose={() => setSheet('')} />}
      {sheet === 'photos' && (
        <Sheet onClose={() => setSheet('')}>
          <div className="sheet-body">
            <h2 className="serif h2">{t('photos.deleteTitle')}</h2>
            <p className="muted break">{t('photos.deleteAbout')}</p>
            <button
              className="btn ghost danger"
              disabled={busy === 'photos'}
              onClick={() => {
                setBusy('photos')
                void withdrawKeptPhotos()
                  .then((n) => {
                    toast(fmt(t('photos.deleted'), { n: String(n) }))
                    setSheet('')
                  })
                  .catch((e) => toast(errorText(e, t)))
                  .finally(() => setBusy(''))
              }}
            >
              <Icon name="trash" size={18} /> {t('photos.delete')}
            </button>
            <button className="btn ghost" onClick={() => setSheet('')}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      )}
      {sheet === 'download' && (
        <Sheet onClose={() => setSheet('')}>
          <div className="sheet-body form">
            <h2 className="serif h2">{t('profile.download')}</h2>
            <p className="muted small">{t('profile.downloadAbout')}</p>
            {me.phone ? (
              <PinInput label={t('profile.currentPin')} value={downloadPin} onChange={setDownloadPin} />
            ) : (
              <p className="hint">{t('profile.reauthNote')}</p>
            )}
            <button
              className="btn primary top-gap"
              onClick={() => void download()}
              disabled={busy === 'download' || (!!me.phone && !/^\d{4,6}$/.test(downloadPin))}
            >
              {busy === 'download' ? t('common.saving') : t('profile.downloadGo')}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

function AddTailorSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const s = useSession()
  const me = s.profile!
  const [studio, setStudio] = useState('')
  const [place, setPlace] = useState<Place>({ country: me.country || DEFAULT_COUNTRY, region: me.region, city: me.city, area: '' })
  const [specialties, setSpecialties] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const add = async () => {
    setError('')
    if (!studio.trim()) return setError(t('err.workshop'))
    const problem = placeProblem(place)
    if (problem) return setError(t(problem))
    if (!specialties.length) return setError(t('err.specialties'))
    setBusy(true)
    const { error: e } = await supabase.rpc('add_tailor_role', {
      p_workshop: studio.trim(),
      p_specialties: specialties,
      p_country: place.country,
      p_region: place.region,
      p_city: place.city.trim(),
      p_area: place.area.trim(),
    })
    if (e) {
      setBusy(false)
      return setError(t('err.generic'))
    }
    await supabase.from('profiles').update({ last_role: 'tailor' }).eq('id', me.id)
    await s.reload()
    toast(t('toast.roleAdded'))
    onClose()
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body form">
        <h2 className="serif h2">{t('profile.addTailor')}</h2>
        <label className="field">
          <span>{t('field.workshop')}</span>
          <input value={studio} onChange={(e) => setStudio(e.target.value)} placeholder={t('field.workshopPh')} />
        </label>
        <PlaceFields role="tailor" value={place} onChange={setPlace} />
        <SpecialtyPicker value={specialties} onChange={setSpecialties} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy} onClick={() => void add()}>
          {busy ? t('common.saving') : t('profile.addRole')}
        </button>
      </div>
    </Sheet>
  )
}

function AddClientSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const s = useSession()
  const [gender, setGender] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const add = async () => {
    if (!gender) return setError(t('err.gender'))
    setBusy(true)
    const { error: e } = await supabase.rpc('add_client_role', { p_gender: gender })
    if (e) {
      setBusy(false)
      return setError(t('err.generic'))
    }
    await supabase.from('profiles').update({ last_role: 'client' }).eq('id', s.profile!.id)
    await s.reload()
    toast(t('toast.roleAdded'))
    onClose()
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body form">
        <h2 className="serif h2">{t('profile.addClient')}</h2>
        <GenderPicker value={gender} onChange={setGender} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy} onClick={() => void add()}>
          {busy ? t('common.saving') : t('profile.addRole')}
        </button>
      </div>
    </Sheet>
  )
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const s = useSession()
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // M9: Google and email accounts have no PIN; the server asks for a recent sign-in instead.
  const hasPin = !!s.profile?.phone
  const remove = async () => {
    setError('')
    if (hasPin && !/^\d{4,6}$/.test(pin)) return setError(t('err.pinEnter'))
    setBusy(true)
    try {
      await api('account/delete', { pin }, await s.accessToken())
      await s.signOut()
      toast(t('toast.deleted'))
      navigate('/', { replace: true })
    } catch (e) {
      setError(errorText(e, t))
      setBusy(false)
    }
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body form">
        <h2 className="serif h2">{t('delete.title')}</h2>
        <p className="muted">{t('delete.body')}</p>
        {hasPin ? <PinInput label={t('delete.pin')} value={pin} onChange={setPin} autoFocus /> : <p className="hint">{t('profile.reauthNote')}</p>}
        {error && <p className="error">{error}</p>}
        <button className="btn ghost danger" disabled={busy} onClick={() => void remove()}>
          {busy ? t('common.saving') : t('delete.confirm')}
        </button>
      </div>
    </Sheet>
  )
}

/** Sets the interface language from the profile once after sign-in (AD-07). */
export function useProfileLanguage() {
  const { setLang, lang } = useI18n()
  const s = useSession()
  useEffect(() => {
    const ui = s.profile?.ui_language
    if (ui && ui !== lang) setLang(ui)
    // Only when the profile changes, not when the person switches language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.profile?.id])
}

/**
 * Profile → App (M3b, spec §1.6): notifications on this device, and whether the lock screen shows
 * the first words of a message (owner M3 Q5).
 */
function PushSwitches({ me, onPreview }: { me: Profile; onPreview: (on: boolean) => void }) {
  const s = useSession()
  const { t } = useI18n()
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    pushState()
      .then((p) => live && setState(p))
      .catch(() => live && setState('unsupported'))
    return () => {
      live = false
    }
  }, [])
  if (!state) return null
  const toggle = (on: boolean) => {
    setBusy(true)
    void s
      .accessToken()
      .then((token) => (on ? enablePush(token) : disablePush(token)))
      .then((p) => {
        setState(p)
        if (on && p === 'blocked') toast(t('push.blocked'))
      })
      .catch((e) => toast(errorText(e, t)))
      .finally(() => setBusy(false))
  }
  const hint =
    state === 'unsupported'
      ? t('push.unsupported')
      : state === 'blocked'
        ? t('push.blocked')
        : state === 'ios-install'
          ? `${t('push.iosTitle')}: ${t('push.iosStep1')} ${t('push.iosStep2')}`
          : t('profile.notificationsHint')
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={state === 'on'}
          disabled={busy || (state !== 'on' && state !== 'off')}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span>
          {t('profile.notifications')}
          <small className="muted">{hint}</small>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={!me.notify_preview} onChange={(e) => onPreview(!e.target.checked)} />
        <span>
          {t('profile.notifyPreview')}
          <small className="muted">{t('profile.notifyPreviewHint')}</small>
        </span>
      </label>
    </>
  )
}
