import type { ReactNode } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { mediaUrl } from '../../lib/catalogue'
import { activeRole, useSession } from '../../lib/session'
import { TabBar, type TabItem } from '../../ui/catalogue'
import { Inbox, ThreadPage, useUnreadCount } from '../chat/Chat'

/**
 * The signed-in app frame (prototype ClientApp / TailorApp): the screen above, the tab bar below.
 * Client: Tailors · Messages · Measurements · Profile. Tailor: Workshop · Requests · Clients · Profile.
 * The Profile tab shows the person's photo (inventory §8).
 */
type Tab = 'tailors' | 'messages' | 'measurements' | 'workshop' | 'requests' | 'clients' | 'profile'

export function WithTabs({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [path, navigate] = useLocation()
  const me = useSession().profile
  const role = me ? activeRole(me) : null
  const unread = useUnreadCount(role)
  if (!me) return <>{children}</>
  const avatar = me.avatar_key ? mediaUrl(me.avatar_key) : undefined
  const items: TabItem<Tab>[] =
    role === 'tailor'
      ? [
          { id: 'workshop', label: t('tab.workshop'), icon: 'needle' },
          { id: 'requests', label: t('tab.messages'), icon: 'inbox', badge: unread },
          { id: 'clients', label: t('tab.clients'), icon: 'people' },
          { id: 'profile', label: t('tab.profile'), icon: 'user', avatar },
        ]
      : [
          { id: 'tailors', label: t('tab.tailors'), icon: 'needle' },
          { id: 'messages', label: t('tab.messages'), icon: 'chat', badge: unread },
          { id: 'measurements', label: t('tab.measurements'), icon: 'ruler' },
          { id: 'profile', label: t('tab.profile'), icon: 'user', avatar },
        ]
  const active = path.slice(1).split('/')[0] as Tab
  // Chats open from the Messages tab, so a thread keeps that tab lit (two-pane layout on computers).
  const lit = (active as string) === 'chat' ? (role === 'tailor' ? 'requests' : 'messages') : active
  return (
    <div className="app-shell">
      <TabBar items={items} active={lit} onPick={(id) => navigate('/' + id)} label={t('nav.label')} />
      <main className="with-tabs">{children}</main>
    </div>
  )
}

/** Tabs whose screens come in later milestones (owner answer Q3). */
export function ComingSoon({ title }: { title: MessageKey }) {
  const { t } = useI18n()
  return (
    <div className="page fade-in">
      <div className="pad">
        <h1 className="serif h1 top">{t(title)}</h1>
      </div>
      <div className="soon">
        <p>{t('soon.body')}</p>
      </div>
    </div>
  )
}

/**
 * Messages on a computer (M7 device layouts): the conversation list on the left and the open chat on
 * the right, like a desktop messaging app. Phones and tablets keep one screen at a time.
 */
export function MessagesSplit({ id }: { id?: string }) {
  const { t } = useI18n()
  const me = useSession().profile
  const role = me ? activeRole(me) : 'client'
  return (
    <div className="split">
      <section className="split-list">
        <Inbox key={role} />
      </section>
      <section className="split-detail">
        {id ? (
          <ThreadPage key={id} id={id} />
        ) : (
          <div className="split-empty">
            <p className="serif h2">{t('split.title')}</p>
            <p className="muted">{t('split.body')}</p>
          </div>
        )}
      </section>
    </div>
  )
}
