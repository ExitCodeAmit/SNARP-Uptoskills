// Paper chat: the AI research assistant, shown as the pinned "Paper chat" conversation in Messages.
// It fills the right-hand side of the Messages page. Past chats are kept and can be switched,
// renamed or deleted from the header.
import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowClockwise, ArrowLeft, Copy, PencilSimple, PaperPlaneRight, Plus, Sparkle, Trash } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import useChat from '../useChat'
import { api } from '../api'
import { askConfirm } from '../components/confirm'
import './ChatPage.css'

function ChatMessage({ message, onRetry }) {
  const [copied, setCopied] = useState(false)
  const isAssistant = message.role === 'assistant'
  const copy = async () => {
    await navigator.clipboard.writeText(message.content)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
  }

  return (
    <article className={`pchat-message ${isAssistant ? 'assistant' : 'user'}`}>
      <div className="pchat-message-content">
        {isAssistant ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown> : <p>{message.content}</p>}
        {isAssistant && message.sources?.length > 0 && (
          <div className="pchat-message-sources">
            <strong>Sources</strong>
            {message.sources.map((source) => (
              <Link key={source.paperId} to={`/articles#paper-${encodeURIComponent(source.paperId)}`}>
                {source.title}
              </Link>
            ))}
          </div>
        )}
        {isAssistant && (
          <button type="button" className="pchat-copy" onClick={copy} aria-label={copied ? 'Copied' : 'Copy response'} title={copied ? 'Copied' : 'Copy response'}>
            {copied ? 'Copied' : <Copy size={16} />}
          </button>
        )}
        {message.status === 'failed' && (
          <button type="button" className="pchat-retry" onClick={() => onRetry(message)}>
            <ArrowClockwise size={15} /> Retry
          </button>
        )}
        {message.status === 'error' && <p className="pchat-inline-error">Not saved. Send again to retry.</p>}
      </div>
    </article>
  )
}

export function AiMark({ size = 32 }) {
  return (
    <span className="pchat-ai-mark" style={{ width: size, height: size }} aria-hidden="true">
      <Sparkle size={Math.round(size / 2)} weight="fill" />
    </span>
  )
}

export default function PaperChatThread({ onBack }) {
  const {
    sessions,
    activeSession,
    activeSessionId,
    messages,
    loadingSessions,
    loadingMessages,
    sending,
    sendError,
    loadError,
    setSendError,
    openSession,
    createSession,
    renameSession,
    deleteSession,
    sendMessage,
    retryMessage,
  } = useChat()
  const [draft, setDraft] = useState('')
  const [available, setAvailable] = useState(true)
  const bodyRef = useRef(null)

  useEffect(() => {
    let active = true
    api('/chat/status').then((status) => { if (active) setAvailable(status.enabled !== false) }).catch(() => {})
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight
  }, [messages, sending])

  const fail = (error) => setSendError(error.message)

  const send = async (event) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text || sending) return
    setDraft('')
    setSendError('')
    await sendMessage(text)
  }

  const onKeyDown = (event) => {
    // Enter sends, Shift+Enter adds a new line.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event)
  }

  const rename = async () => {
    if (!activeSession) return
    const title = await askConfirm({ title: 'Rename chat', input: activeSession.title, confirmText: 'Save', tone: 'primary' })
    if (title === null || !title.trim()) return
    renameSession(activeSession.id, title.trim()).catch(fail)
  }

  const remove = async () => {
    if (!activeSession) return
    if (!(await askConfirm({ title: `Delete “${activeSession.title}”?`, message: 'Its messages will be deleted too.', confirmText: 'Delete' }))) return
    deleteSession(activeSession.id).catch(fail)
  }

  return (
    <section className="thread pchat-thread" aria-label="Paper chat">
      <header className="thread-head pchat-head">
        {onBack && <button type="button" className="icon-btn thread-back" onClick={onBack} aria-label="Back to all messages" title="Back"><ArrowLeft size={20} /></button>}
        <AiMark />
        <div className="pchat-head-title">
          <strong>Paper chat <span className="pchat-ai-tag">AI</span></strong>
          <small>{activeSession?.paper_title || activeSession?.title || 'Ask the AI assistant about papers and research'}</small>
        </div>
        <div className="pchat-head-actions">
          {sessions.length > 0 && (
            <select
              className="pchat-switch"
              value={activeSessionId ?? ''}
              onChange={(event) => event.target.value && openSession(event.target.value).catch(fail)}
              aria-label="Your past paper chats"
              disabled={loadingSessions}
            >
              {!activeSessionId && <option value="">Past chats</option>}
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>{session.title || 'New chat'}</option>
              ))}
            </select>
          )}
          <button type="button" className="icon-btn" onClick={() => createSession().catch(fail)} aria-label="Start a new chat" title="New chat">
            <Plus size={18} weight="bold" />
          </button>
          {activeSession && (
            <>
              <button type="button" className="icon-btn" onClick={rename} aria-label={`Rename ${activeSession.title}`} title="Rename chat"><PencilSimple size={17} /></button>
              <button type="button" className="icon-btn" onClick={remove} aria-label={`Delete ${activeSession.title}`} title="Delete chat"><Trash size={17} /></button>
            </>
          )}
        </div>
      </header>

      <div className="thread-body pchat-transcript" ref={bodyRef} aria-live="polite" aria-busy={loadingMessages || sending}>
        {loadingMessages && <p className="muted-sm pchat-state">Loading conversation…</p>}
        {!available && (
          <div className="pchat-welcome">
            <AiMark size={44} />
            <strong>Paper chat is unavailable right now</strong>
          </div>
        )}
        {available && !loadingMessages && messages.length === 0 && (
          <div className="pchat-welcome">
            <AiMark size={44} />
            <strong>Ask anything about research papers</strong>
            <p>For example: “Summarise this paper”, “What methods does it use?” or “Which SNARP papers cover federated learning?”</p>
          </div>
        )}
        {messages.map((message) => <ChatMessage key={message.id} message={message} onRetry={retryMessage} />)}
        {sending && <p className="muted-sm pchat-loading" role="status">Thinking…</p>}
      </div>

      {(loadError || sendError) && <p className="alert pchat-error" role="alert">{sendError || loadError}</p>}

      <form className="thread-input pchat-composer" onSubmit={send}>
        <label htmlFor="chat-question" className="sr-only">Message the AI assistant</label>
        <textarea
          id="chat-question"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={available ? 'Ask about a paper…' : 'Paper chat is unavailable'}
          maxLength={500}
          rows={1}
          disabled={sending || !available}
        />
        <button type="submit" className="btn btn-primary" disabled={!draft.trim() || sending || !available} aria-label="Send">
          <PaperPlaneRight size={18} />
        </button>
      </form>
    </section>
  )
}
