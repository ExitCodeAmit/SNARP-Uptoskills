// One post on its own page (/post/:id), the link that Share copies. Anyone can open it:
// guests see it read-only with the public header and are asked to log in to like or comment;
// members see it inside the app with all actions.
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Compass } from '@phosphor-icons/react'
import { api } from './api'
import { usePageTitle } from './pageTitle'
import PostCard from './components/PostCard'
import PublicHeader from './components/PublicHeader'
import { LoginGateProvider } from './components/LoginPrompt'
import './Explore.css'

function PostView({ user, onLogout }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [state, setState] = useState({ id: null, post: null, error: '' })

  useEffect(() => {
    let active = true
    api(`/posts/${id}`)
      .then((post) => active && setState({ id, post, error: '' }))
      .catch((err) => active && setState({ id, post: null, error: err.status === 404 ? 'missing' : err.message }))
    return () => { active = false }
  }, [id])

  const back = user ? '/' : '/explore'
  const loading = state.id !== id
  usePageTitle(state.post?.author_name ? `Post by ${state.post.author_name}` : null)

  return (
    <div className="shared-post">
      <Link to={back} className="shared-post-back"><ArrowLeft size={16} /> {user ? 'Back to feed' : 'Explore more posts'}</Link>
      {loading ? (
        <div className="panel post" aria-busy="true" aria-label="Loading post">
          <div className="avatar skeleton" />
          <div className="post-main">
            <div className="skeleton skeleton-line" style={{ width: '30%' }} />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line" style={{ width: '70%' }} />
          </div>
        </div>
      ) : state.post ? (
        // "feed" gives the card the same layout as in the feed (for example, action buttons wrap on phones).
        <div className="feed">
          <PostCard
            as="article"
            post={state.post}
            viewerId={user?.id ?? null}
            viewerRole={user?.role ?? null}
            onUpdate={(post) => setState((current) => ({ ...current, post: { ...current.post, ...post } }))}
            onRemove={() => navigate(back, { replace: true })}
            onLogout={onLogout}
          />
        </div>
      ) : (
        <div className="panel empty shared-post-missing">
          <h1>{state.error === 'missing' ? 'This post isn’t available' : 'Could not load this post'}</h1>
          <p>{state.error === 'missing' ? 'It may have been deleted, or the link may be wrong.' : state.error}</p>
          <Link to={back} className="btn btn-primary btn-sm"><Compass size={16} /> {user ? 'Go to your feed' : 'Explore SNARP'}</Link>
        </div>
      )}
    </div>
  )
}

export default function SharedPost({ user, onLogout }) {
  if (user) return <PostView user={user} onLogout={onLogout} />
  return (
    <LoginGateProvider>
      <div className="explore">
        <PublicHeader />
        <main className="explore-body">
          <PostView />
          <p className="shared-post-join">
            <Link to="/signup?next=%2Fexplore">Join SNARP</Link> to like, comment and share, or <Link to="/explore">explore more posts</Link>.
          </p>
        </main>
      </div>
    </LoginGateProvider>
  )
}
