// Public feed for visitors who are not logged in. Guests can read posts, papers and comments;
// liking, commenting, sharing, saving and reporting ask them to log in or sign up.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Compass, SignIn, UserPlus, Users, Article, ChatCircle } from '@phosphor-icons/react'
import { api } from './api'
import PostCard from './components/PostCard'
import { FeedPaper } from './Feed'
import { LoginGateProvider } from './components/LoginPrompt'
import logo from './assets/logo.png'
import './Explore.css'

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'post', label: 'Posts' },
  { key: 'paper', label: 'Papers' },
]
const GUEST = {}
const itemKey = (item) => `${item.type}-${item.id}`

export default function Explore() {
  const [items, setItems] = useState([])
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [state, setState] = useState({ loading: true, more: false, error: '' })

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

  return (
    <LoginGateProvider>
      <div className="explore">
        <header className="explore-top">
          <Link to="/" className="explore-logo" aria-label="SNARP home"><img src={logo} alt="UptoSkills" /></Link>
          <span className="explore-badge"><Compass size={16} weight="bold" /> Explore</span>
          <nav className="explore-auth" aria-label="Account">
            <Link to="/login?next=%2Fexplore" className="btn btn-ghost btn-sm"><SignIn size={16} /> Log in</Link>
            <Link to="/signup?next=%2Fexplore" className="btn btn-primary btn-sm"><UserPlus size={16} /> Sign up</Link>
          </nav>
        </header>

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
              <ul className="post-stack">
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
    </LoginGateProvider>
  )
}
