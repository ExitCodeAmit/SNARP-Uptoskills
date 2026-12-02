// One Messages page with two tabs: chats with people, and chats with the AI research assistant
// (previously a separate "Paper chat" page). /messages?tab=assistant opens the assistant tab.
import { useSearchParams } from 'react-router-dom'
import { ChatsCircle, Sparkle } from '@phosphor-icons/react'
import { PageHeader } from '../components/ui'
import { Messages } from './index'
import ChatPage from './ChatPage'

const TABS = [
  { key: 'people', label: 'People', icon: ChatsCircle },
  { key: 'assistant', label: 'AI assistant', icon: Sparkle },
]

export default function Inbox({ user }) {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'assistant' ? 'assistant' : 'people'
  const choose = (key) => setParams(key === 'assistant' ? { tab: 'assistant' } : {}, { replace: true })

  return (
    <div className="page page-wide inbox-page">
      <PageHeader
        title="Messages"
        sub={tab === 'assistant' ? 'Ask the AI assistant about papers and research. Chats are saved to your account.' : 'Chat with other researchers.'}
      >
        <div className="segmented inbox-tabs" role="tablist" aria-label="Message type">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`inbox-tab-${key}`}
              aria-selected={tab === key}
              aria-controls="inbox-panel"
              className={tab === key ? 'active' : ''}
              onClick={() => choose(key)}
            >
              <Icon size={16} weight={tab === key ? 'fill' : 'regular'} /> {label}
            </button>
          ))}
        </div>
      </PageHeader>
      <div id="inbox-panel" role="tabpanel" aria-labelledby={`inbox-tab-${tab}`}>
        {tab === 'assistant' ? <ChatPage /> : <Messages user={user} />}
      </div>
    </div>
  )
}
