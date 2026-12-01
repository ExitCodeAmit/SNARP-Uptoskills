// Public feed for visitors who are not logged in. Guests can read posts, papers and comments;
// liking, commenting, sharing, saving and reporting ask them to log in or sign up.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Users, Article, ChatCircle } from '@phosphor-icons/react'
import { api } from './api'
import PostCard from './components/PostCard'
import { FeedPaper } from './Feed'
import { LoginGateProvider } from './components/LoginPrompt'
import { useLoginGate } from './login-gate'
import PublicHeader from './components/PublicHeader'
import './Explore.css'

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'post', label: 'Posts' },
  { key: 'paper', label: 'Papers' },
]
const GUEST = {}
const itemKey = (item) => `${item.type}-${item.id}`

// Gentle sign-up nudges for guests, like Instagram or LinkedIn:
// - after scrolling past SCROLL_FIRST posts the login popup appears; after "Not now" it returns
//   after SCROLL_AGAIN more posts, so visitors can keep reading;
// - once per visit, it also appears after WELCOME_MS of reading if it has not been shown yet.
const SCROLL_FIRST = 5
const SCROLL_AGAIN = 8
const WELCOME_MS = 20_000
const WELCOME_KEY = 'snarp-guest-welcome-shown'

function useGuestNudges(listRef, count) {
  const askToLogin = useLoginGate()
  const seen = useRef(new Set())
  const nextAt = useRef(SCROLL_FIRST)
  const asked = useRef(false)

  useEffect(() => {
    const list = listRef.current
    if (!list || !askToLogin) return undefined
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) seen.current.add(entry.target.id)
      if (seen.current.size >= nextAt.current) {
        nextAt.current = seen.current.size + SCROLL_AGAIN
        asked.current = true
        askToLogin('scroll')
      }
    }, { threshold: 0.6 })
    list.querySelectorAll(':scope > li[id]').forEach((card) => observer.observe(card))
    return () => observer.disconnect()
  }, [listRef, count, askToLogin])

  useEffect(() => {
    if (!askToLogin) return undefined
    try { if (sessionStorage.getItem(WELCOME_KEY)) return undefined } catch { /* storage unavailable: still show once */ }
    const timer = setTimeout(() => {
      if (asked.current) return
      asked.current = true
      try { sessionStorage.setItem(WELCOME_KEY, '1') } catch { /* ignore */ }
      askToLogin('welcome')
    }, WELCOME_MS)
    return () => clearTimeout(timer)
  }, [askToLogin])
}

export default function Explore() {
  return (
    <LoginGateProvider>
      <ExploreFeed />
    </LoginGateProvider>
  )
}

function ExploreFeed() {
  const [items, setItems] = useState([])
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [state, setState] = useState({ loading: true, more: false, error: '' })
  const listRef = useRef(null)

  useEffect(() => {
    let active = true
    api('/posts?page=1')
      .then((feed) => {
        if (!active) return
        setItems(feed.items)
        setHasMore(feed.hasMore)
        setState({ loading: false, more: false, error: '' })
      })
      .catch((err) => active && setState({ loading: false, more: false, error: err.message }))
    return () => { active = false }
  }, [])

  const loadMore = async () => {
    setState((current) => ({ ...current, more: true }))
    try {
      const feed = await api(`/posts?page=${page + 1}`)
      setItems((current) => {
        const known = new Set(current.map(itemKey))
        return [...current, ...feed.items.filter((item) => !known.has(itemKey(item)))]
      })
      setPage(page + 1)
      setHasMore(feed.hasMore)
      setState({ loading: false, more: false, error: '' })
    } catch (err) {
      setState({ loading: false, more: false, error: err.message })
    }
  }

  const update = useCallback((type) => (next) => {
    setItems((current) => current.map((item) => (item.type === type && String(item.id) === String(next.id) ? { ...item, ...next } : item)))
  }, [])
  const updatePost = update('post')
  const updatePaper = update('paper')

  const shown = filter === 'all' ? items : items.filter((item) => item.type === filter)
  useGuestNudges(listRef, shown.length)

  return (
    <>
      <div className="explore">
        <PublicHeader />

        <div className="feed-layout explore-body">
          <main className="feed">
            <div className="explore-intro">
              <h1>Explore SNARP</h1>
              <p>Read what researchers and students are sharing. Log in to like, comment and share.</p>
            </div>

            <div className="feed-bar">
              <h2>Latest</h2>
              <div className="feed-kinds" role="group" aria-label="Show">
                {FILTERS.map((item) => (
                  <button key={item.key} aria-pressed={filter === item.key} className={filter === item.key ? 'active' : ''} onClick={() => setFilter(item.key)}>{item.label}</button>
                ))}
              </div>
            </div>

            {state.error && <p className="alert" role="alert">{state.error}</p>}

            {state.loading ? (
              <div className="post-stack" aria-busy="true" aria-label="Loading posts">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="post">
                    <div className="avatar skeleton" />
                    <div className="post-main">
                      <div className="skeleton skeleton-line" style={{ width: '30%' }} />
                      <div className="skeleton skeleton-line" />
                      <div className="skeleton skeleton-line" style={{ width: '70%' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : shown.length === 0 ? (
              !state.error && (
                <div className="panel empty feed-empty">
                  <h3>{filter === 'paper' ? 'No published papers yet' : 'No posts yet'}</h3>
                  <p>Be the first to share something. <Link to="/signup?next=%2Fexplore">Create a free account</Link>.</p>
                </div>
              )
            ) : (
              <ul className="post-stack" ref={listRef}>
                {shown.map((item) => (item.type === 'paper'
                  ? <FeedPaper key={itemKey(item)} paper={item} viewer={GUEST} onUpdate={updatePaper} />
                  : <PostCard key={itemKey(item)} post={item} viewerId={null} viewerRole={null} onUpdate={updatePost} onRemove={() => {}} />))}
              </ul>
            )}

            {!state.loading && hasMore && (
              <div className="feed-more">
                <button className="btn btn-ghost btn-sm" onClick={loadMore} disabled={state.more}>{state.more ? 'Loading…' : 'Load more'}</button>
              </div>
            )}
            {!state.loading && !hasMore && shown.length > 0 && <p className="feed-end">You&apos;re all caught up</p>}
          </main>

          <aside className="rail explore-rail">
            <section className="rail-sec explore-join">
              <h3 className="rail-title">Join the conversation</h3>
              <ul>
                <li><ChatCircle size={18} /> Comment and like posts</li>
                <li><Article size={18} /> Publish and read research papers</li>
                <li><Users size={18} /> Follow researchers and join communities</li>
              </ul>
              <Link to="/signup?next=%2Fexplore" className="btn btn-primary btn-block">Create a free account</Link>
              <p className="explore-join-login">Already a member? <Link to="/login?next=%2Fexplore">Log in</Link></p>
            </section>
          </aside>
        </div>
      </div>
    </>
  )
}
