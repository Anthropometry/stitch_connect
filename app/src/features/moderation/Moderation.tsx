/**
 * M6 report and block (spec §1): the report sheet, the "Sample" tag, and the Blocked people list.
 */
import { useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { errorText } from '../../lib/api'
import { mediaUrl } from '../../lib/catalogue'
import { myBlocks, report, REASONS, setBlock, type BlockedPerson, type Reason, type ReportKind } from '../../lib/moderation'
import { Avatar, Sheet, TopBar, toast } from '../../ui/chrome'
import { Loading } from '../../ui/catalogue'

/** Shown on sample workshops (owner, 2026-12-10: sample accounts tagged on the live app). */
export function SampleTag() {
  const { t } = useI18n()
  return (
    <span className="sample-tag" title={t('sample.hint')}>
      {t('sample.tag')}
    </span>
  )
}

const TITLE: Record<ReportKind, MessageKey> = {
  piece: 'report.titlePiece',
  workshop: 'report.titleWorkshop',
  person: 'report.titlePerson',
}

export function ReportSheet({
  kind,
  target,
  message = null,
  onClose,
}: {
  kind: ReportKind
  target: string
  /** For a person: the message that prompted the report (only it and the ten before reach the admin). */
  message?: string | null
  onClose: () => void
}) {
  const { t } = useI18n()
  const [reason, setReason] = useState<Reason | ''>('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    if (!reason) return
    setBusy(true)
    try {
      await report(kind, target, reason, note, message)
      toast(t('report.thanks'))
      onClose()
    } catch (e) {
      toast(errorText(e, t))
      setBusy(false)
    }
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <h2 className="serif h2">{t(TITLE[kind])}</h2>
        <p className="muted small">{t('report.private')}</p>
        <div className="choice-list" role="radiogroup" aria-label={t('report.why')}>
          {REASONS.filter((r) => kind !== 'person' || r !== 'not_clothing').map((r) => (
            <button key={r} role="radio" aria-checked={reason === r} className={'choice' + (reason === r ? ' on' : '')} onClick={() => setReason(r)}>
              {t(`report.reason.${r}` as MessageKey)}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{t('report.note')}</span>
          <textarea value={note} maxLength={300} rows={3} onChange={(e) => setNote(e.target.value)} />
        </label>
        {kind === 'person' && message && <p className="muted small">{t('report.withMessage')}</p>}
        <button className="btn primary top-gap" disabled={!reason || busy} onClick={() => void send()}>
          {t('report.send')}
        </button>
      </div>
    </Sheet>
  )
}

export function BlockedPeopleRoute() {
  const [, navigate] = useLocation()
  return <BlockedPeoplePage onBack={() => navigate('/profile')} />
}

/** Profile → Blocked people: who I blocked, with Unblock. */
export function BlockedPeoplePage({ onBack }: { onBack: () => void }) {
  const { t } = useI18n()
  const [list, setList] = useState<BlockedPerson[] | null>(null)
  const load = () =>
    myBlocks()
      .then(setList)
      .catch((e) => {
        setList([])
        toast(errorText(e, t))
      })
  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const unblock = async (p: BlockedPerson) => {
    try {
      await setBlock(p.id, false)
      toast(t('block.unblocked'))
      await load()
    } catch (e) {
      toast(errorText(e, t))
    }
  }
  return (
    <div className="page fade-in">
      <TopBar onBack={onBack} title={t('block.listTitle')} />
      <div className="pad">
        {list === null ? (
          <Loading />
        ) : list.length === 0 ? (
          <p className="muted">{t('block.none')}</p>
        ) : (
          list.map((p) => (
            <div className="row-line" key={p.id}>
              <Avatar name={p.name} tone={p.tone} photo={mediaUrl(p.avatar_key)} size={40} />
              <span className="grow">
                <b>{p.workshop || p.name}</b>
                {p.workshop && <small className="muted"> · {p.name}</small>}
              </span>
              <button className="btn ghost slim" onClick={() => void unblock(p)}>
                {t('block.unblock')}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
