import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Article, ChatCircle, Crown, FileText, Medal, ThumbsUp, Trophy } from '@phosphor-icons/react'
import { PageHeader, Avatar } from './components/ui'
import { api } from './api'
import './Leaderboard.css'

const PERIODS = {
  weekly: { label: 'This week', endpoint: '/leaderboard', resets: 'Resets every Monday' },
  monthly: { label: 'This month', endpoint: '/leaderboard/monthly', resets: 'Resets on the 1st of every month' },
}

const RULES = [
  { icon: Article, label: 'Publish a post', points: 3 },
  { icon: ThumbsUp, label: 'Get a like on your post', points: 1 },
  { icon: ChatCircle, label: "Comment on someone's post", points: 1 },
  { icon: FileText, label: 'Get a paper published', points: 5 },
]

const PODIUM_ORDER = [2, 1, 3]

function RankBadge({ rank }) {
  if (rank === 1) return <span className="lb-badge lb-badge-1" aria-label="First place"><Crown size={16} weight="fill" /></span>
  if (rank <= 3) return <span className={`lb-badge lb-badge-${rank}`} aria-label={rank === 2 ? 'Second place' : 'Third place'}><Medal size={16} weight="fill" /></span>
  return <span className="lb-badge">{rank}</span>
}

function Stats({ user }) {
  return (
    <span className="lb-stats">
      <span title="Posts"><Article size={13} /> {user.posts || 0}</span>
      <span title="Likes received"><ThumbsUp size={13} /> {user.likes_received || 0}</span>
      <span title="Comments"><ChatCircle size={13} /> {user.comments || 0}</span>
      <span title="Papers published"><FileText size={13} /> {user.research_papers || 0}</span>
    </span>
  )
}

function Podium({ top, meId }) {
  const places = PODIUM_ORDER.map((rank) => top.find((user) => user.rank === rank)).filter(Boolean)
  return (
    <div className={`lb-podium lb-podium-${places.length}`}>
      {places.map((user) => (
        <Link key={user.id} to={`/users/${user.id}`} className={`lb-place lb-place-${user.rank} ${String(user.id) === String(meId) ? 'is-me' : ''}`}>
          <span className="lb-place-avatar">
            <Avatar name={user.name} src={user.avatar_url} size={user.rank === 1 ? 'xl' : 'lg'} />
            <RankBadge rank={user.rank} />
          </span>
          <strong className="lb-place-name" title={user.name}>{user.name}</strong>
          {String(user.id) === String(meId) && <span className="lb-you">You</span>}
          <span className="lb-place-score">{user.score}<small> pts</small></span>
          <Stats user={user} />
        </Link>
      ))}
    </div>
  )
}

function Row({ user, meId }) {
  const me = String(user.id) === String(meId)
  return (
    <Link to={`/users/${user.id}`} className={`lb-row ${me ? 'is-me' : ''}`}>
      <RankBadge rank={user.rank} />
      <Avatar name={user.name} src={user.avatar_url} size="md" />
      <span className="lb-user">
        <strong title={user.name}>{user.name}{me && <span className="lb-you">You</span>}</strong>
        <Stats user={user} />
      </span>
      <span className="lb-score">{user.score}<small> pts</small></span>
    </Link>
  )
}

export default function Leaderboard({ user: viewer = null }) {
  const [period, setPeriod] = useState('weekly')
  const [result, setResult] = useState({ period: null, rows: [], error: '' })

  useEffect(() => {
    let active = true
    api(PERIODS[period].endpoint)
      .then((data) => { if (active) setResult({ period, rows: data.leaderboard || [], error: '' }) })
      .catch((err) => { if (active) setResult({ period, rows: [], error: err.message }) })
    return () => { active = false }
  }, [period])

  const loading = result.period !== period
  const rows = (loading ? [] : result.rows).map((user, index) => ({ ...user, rank: user.rank || index + 1 }))
  const top = rows.filter((user) => user.rank <= 3)
  const rest = rows.filter((user) => user.rank > 3)
  const mine = viewer ? rows.find((user) => String(user.id) === String(viewer.id)) : null

  return (
    <div className="page lb-page">
      <PageHeader title="Leaderboard" sub="Researchers who shared, discussed and published the most." />

      <nav className="papers-tabs lb-tabs" aria-label="Leaderboard period">
        {Object.entries(PERIODS).map(([key, item]) => (
          <button key={key} type="button" className={period === key ? 'active' : ''} aria-pressed={period === key} onClick={() => setPeriod(key)}>
            {item.label}
          </button>
        ))}
      </nav>

      <div className="lb-layout">
        <main className="lb-main">
          {!loading && result.error && <p className="alert" role="alert">{result.error}</p>}

          {loading ? (
            <div className="panel lb-list" aria-busy="true" aria-label="Loading leaderboard">
              {[1, 2, 3, 4, 5].map((key) => (
                <div className="lb-row lb-row-skeleton" key={key}>
                  <span className="skeleton lb-skel-badge" />
                  <span className="skeleton avatar avatar-md" />
                  <span className="lb-user"><span className="skeleton skeleton-line" /><span className="skeleton skeleton-line short" /></span>
                </div>
              ))}
            </div>
          ) : rows.length === 0 ? (
            !result.error && (
              <div className="panel lb-empty">
                <span className="lb-empty-icon"><Trophy size={28} weight="duotone" /></span>
                <h2>No one has scored yet</h2>
                <p>Share a post or comment on someone else&apos;s to be the first on the board {period === 'weekly' ? 'this week' : 'this month'}.</p>
                <Link className="btn btn-primary" to="/">Go to the feed</Link>
              </div>
            )
          ) : (
            <>
              <Podium top={top} meId={viewer?.id} />
              {rest.length > 0 && (
                <div className="panel lb-list">
                  {rest.map((user) => <Row key={user.id} user={user} meId={viewer?.id} />)}
                </div>
              )}
            </>
          )}
        </main>

        <aside className="lb-side">
          {viewer && !loading && !result.error && (
            <section className="panel lb-card lb-mine">
              <h2>Your standing</h2>
              {mine ? (
                <p className="lb-mine-line"><span className="lb-mine-rank">#{mine.rank}</span><span>with <b>{mine.score}</b> points {period === 'weekly' ? 'this week' : 'this month'}</span></p>
              ) : (
                <p className="lb-mine-empty">You have no points yet {period === 'weekly' ? 'this week' : 'this month'}. Post or comment to get on the board.</p>
              )}
            </section>
          )}
          <section className="panel lb-card">
            <h2>How points work</h2>
            <ul className="lb-rules">
              {RULES.map(({ icon: Icon, label, points }) => (
                <li key={label}>
                  <span className="lb-rule-icon"><Icon size={16} /></span>
                  <span>{label}</span>
                  <b>+{points}</b>
                </li>
              ))}
            </ul>
            <p className="lb-resets">{PERIODS[period].resets}. Likes and comments on your own posts do not count.</p>
          </section>
        </aside>
      </div>
    </div>
  )
}
