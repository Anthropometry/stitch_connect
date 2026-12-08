import type { ReactNode } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import type { MessageKey } from '../../i18n/en'
import { mediaUrl } from '../../lib/catalogue'
import { activeRole, useSession } from '../../lib/session'
import { TabBar, type TabItem } from '../../ui/catalogue'
import { useUnreadCount } from '../chat/Chat'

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
  return (
    <>
      <main className="with-tabs">{children}</main>
      <TabBar items={items} active={active} onPick={(id) => navigate('/' + id)} />
    </>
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
