import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { Sheet } from '../../ui/chrome'
import privacyText from '../../../../docs/legal/PRIVACY_POLICY.md?raw'
import termsText from '../../../../docs/legal/TERMS_OF_USE.md?raw'

/**
 * Shows the Privacy Policy or Terms of Use inside the app (AD-34). The approved English working
 * drafts (docs/legal) are shown until the final and French versions exist (owner, M1 Q5).
 * Rendered as plain text blocks: no HTML from the documents reaches the page (SEC-51).
 */
export const LEGAL = { privacy: privacyText, terms: termsText }

const inline = (text: string): ReactNode[] =>
  text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : part.replace(/`/g, ''),
  )

export function Doc({ source }: { source: string }) {
  const blocks = source
    .replace(/\r/g, '')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)
  return (
    <div className="legal-doc">
      {blocks.map((b, i) => {
        if (b.startsWith('### ')) return <h3 key={i}>{inline(b.slice(4))}</h3>
        if (b.startsWith('## ')) return <h2 key={i} className="serif h2">{inline(b.slice(3))}</h2>
        if (b.startsWith('# ')) return <h1 key={i} className="serif h1">{inline(b.slice(2))}</h1>
        if (b.startsWith('> ')) return <p key={i} className="hint">{inline(b.replace(/^> /gm, ''))}</p>
        if (b === '---') return <hr key={i} />
        const lines = b.split('\n')
        if (lines.every((l) => l.startsWith('|')))
          return (
            <div key={i} className="legal-table">
              {lines
                .filter((l) => !/^\|[\s:|-]+\|$/.test(l))
                .map((l, j) => (
                  <p key={j}>{inline(l.split('|').slice(1, -1).map((c) => c.trim()).join(' · '))}</p>
                ))}
            </div>
          )
        if (lines.every((l) => /^\s*(-|\d+\.)\s/.test(l)))
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*(-|\d+\.)\s/, ''))}</li>
              ))}
            </ul>
          )
        return <p key={i}>{inline(b.replace(/\n/g, ' '))}</p>
      })}
    </div>
  )
}

export function LegalSheet({ which, onClose }: { which: 'privacy' | 'terms'; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body legal-sheet">
        <p className="hint">{t('terms.draftNote')}</p>
        <Doc source={LEGAL[which]} />
        <button className="btn primary top-gap" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
    </Sheet>
  )
}
