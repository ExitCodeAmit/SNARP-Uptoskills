// One Messages page with two tabs: chats with people, and chats with the AI research assistant
// (previously a separate "Paper chat" page). /messages?tab=assistant opens the assistant tab.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChatsCircle, Sparkle } from '@phosphor-icons/react'
import { api } from '../api'
import { PageHeader } from '../components/ui'
import { Messages } from './index'
import ChatPage from './ChatPage'

const TABS = [
  { key: 'people', label: 'People', hint: 'Chats with other researchers', icon: ChatsCircle },
  { key: 'assistant', label: 'AI assistant', hint: 'Ask about papers and research', icon: Sparkle },
]

// Unread person-to-person messages, shown on the People tab.
function useUnreadMessages() {
  const [count, setCount] = useState(0)
  useEffect(() => {
    let active = true
    const refresh = () => api('/notifications/unread-count').then((c) => { if (active) setCount(Number(c?.messages) || 0) }).catch(() => {})
    refresh()
    window.addEventListener('snarp:unread-changed', refresh)
    const timer = setInterval(refresh, 30000)
    return () => { active = false; clearInterval(timer); window.removeEventListener('snarp:unread-changed', refresh) }
  }, [])
  return count
}

export default function Inbox({ user }) {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'assistant' ? 'assistant' : 'people'
  const unread = useUnreadMessages()
  const choose = (key) => setParams(key === 'assistant' ? { tab: 'assistant' } : {}, { replace: true })

  const onKeyDown = (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    const next = tab === 'people' ? 'assistant' : 'people'
    choose(next)
    document.getElementById(`inbox-tab-${next}`)?.focus()
  }

  return (
    <div className="page page-wide inbox-page">
      <PageHeader title="Messages" sub="Chat with other researchers, or ask the AI assistant about papers." />
      <div className="inbox-tabbar" role="tablist" aria-label="Message type" onKeyDown={onKeyDown}>
        {TABS.map(({ key, label, hint, icon: Icon }) => {
          const selected = tab === key
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={`inbox-tab-${key}`}
              aria-selected={selected}
              aria-controls="inbox-panel"
              tabIndex={selected ? 0 : -1}
              className={`inbox-tab ${selected ? 'active' : ''}`}
              onClick={() => choose(key)}
              title={hint}
            >
              <Icon size={18} weight={selected ? 'fill' : 'regular'} />
              <span>{label}</span>
              {key === 'people' && unread > 0 && (
                <span className="nav-badge inbox-tab-badge" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>
              )}
            </button>
          )
        })}
      </div>
      <div id="inbox-panel" role="tabpanel" aria-labelledby={`inbox-tab-${tab}`} className="inbox-panel">
        {tab === 'assistant' ? <ChatPage /> : <Messages user={user} />}
      </div>
    </div>
  )
}
