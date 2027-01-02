import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Article, ArrowRight, ArrowUpRight, BookmarkSimple, BookOpenText, Buildings, CalendarBlank, CaretRight, ChatCircle, Check,
  GraduationCap, Heart, LinkSimple, PaintBrush, PencilSimple, Pulse, RocketLaunch, Sparkle, Star, Trophy, UserPlus, UsersThree,
} from '@phosphor-icons/react'
import { api } from '../api'
import { timeAgo } from '../format'
import { MoreList, ReadMore } from './ReadMore'

const levelFor = (xp) => Math.floor(Math.sqrt((xp ?? 0) / 25)) + 1

export function ProfileStats({ items }) {
  return (
    <div className="pd-card pd-stats" role="group" aria-label="Profile statistics">
      {items.map(({ label, value, icon: Icon, onClick, active }) => (
        <button key={label} type="button" className={`pd-stat ${active ? 'is-active' : ''}`} onClick={onClick} aria-pressed={active}>
          <span className="pd-stat-icon"><Icon size={20} weight="fill" /></span>
          <span><strong>{value ?? 0}</strong><small>{label}</small></span>
        </button>
      ))}
    </div>
  )
}

export function MemberCard({ xp, since }) {
  const level = levelFor(xp)
  const next = 25 * level * level
  const floor = 25 * (level - 1) * (level - 1)
  const pct = Math.min(100, Math.round(((xp - floor) / Math.max(1, next - floor)) * 100))
  return (
    <Link to="/leaderboard" className="pd-member" aria-label={`Level ${level}, ${xp} XP. Open leaderboard`}>
      <Trophy className="pd-member-icon" size={30} weight="fill" aria-hidden="true" />
      <span className="pd-member-text">
        <strong>{xp > 0 ? 'Active member' : 'New member'}</strong>
        <small>Level {level} · {xp} XP</small>
        <span className="pd-member-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
      </span>
      <CaretRight size={18} weight="bold" aria-hidden="true" />
      {since && <span className="sr-only">Member since {since}</span>}
    </Link>
  )
}

export function AboutCard({ profile, isMe, joined, completion, onStart }) {
  const firstName = profile.name.split(' ')[0]
  const links = profile.links ?? []
  const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }
  const nextStep = completion?.missing[0]
  return (
    <article className="pd-card pd-about">
      <h2 className="pd-head"><Sparkle size={18} weight="fill" /> About me</h2>
      {profile.bio
        ? <ReadMore text={profile.bio} lines={4} className="pd-bio" />
        : <p className="pd-empty-line">{isMe ? <button type="button" onClick={() => onStart('bio')}>Write a bio</button> : `${firstName} has not written a bio yet.`}</p>}
      <ul className="pd-facts">
        {profile.department && <li><GraduationCap size={17} weight="fill" /> {profile.department}</li>}
        {profile.institution && <li><Buildings size={17} weight="fill" /> {profile.institution}</li>}
        {isMe && !profile.department && !profile.institution && <li><GraduationCap size={17} weight="fill" /> <button type="button" onClick={() => onStart('institution')}>Add education</button></li>}
        <li><CalendarBlank size={17} weight="fill" /> Joined {joined}</li>
      </ul>
      {links.length > 0 && (
        <MoreList items={links} limit={2} className="pd-links" moreLabel={links.length - 2 === 1 ? 'link' : 'links'} render={(item) => (
          <li key={item.url}><a href={item.url} target="_blank" rel="noreferrer" title={item.url}><LinkSimple size={15} /> <span>{item.label}</span><small>{host(item.url)}</small></a></li>
        )} />
      )}
      {isMe && nextStep && (
        <button type="button" className="pd-complete" onClick={() => onStart(nextStep[0])}>
          <span className="pd-complete-bar" aria-hidden="true"><i style={{ width: `${completion.percent}%` }} /></span>
          <span>{completion.percent}% · {nextStep[1]}</span><ArrowRight size={14} />
        </button>
      )}
    </article>
  )
}

const QUICK_LINKS = [
  { to: '/my-submissions', label: 'My papers', icon: Article, tone: 'lilac' },
  { to: '/researchers', label: 'Connections', icon: UsersThree, tone: 'sky' },
  { to: '/leaderboard', label: 'Leagues', icon: Trophy, tone: 'amber' },
  { to: '/events', label: 'Events', icon: CalendarBlank, tone: 'peach' },
]

export function QuickLinks() {
  return (
    <nav className="pd-card pd-quick" aria-label="Quick links">
      <h2 className="pd-head"><LinkSimple size={18} weight="bold" /> Quick links</h2>
      <ul>
        {QUICK_LINKS.map(({ to, label, icon: Icon, tone }) => (
          <li key={to}><Link to={to} className={`pd-quick-${tone}`}><Icon size={20} weight="fill" /><span>{label}</span></Link></li>
        ))}
      </ul>
    </nav>
  )
}

const SORTS = [['recent', 'Recent'], ['oldest', 'Oldest'], ['liked', 'Most liked']]

export function ProfileFeed({ isMe, tab, onTab, postCount, paperCount, posts, papers, renderPost, emptyPosts, emptyPapers, hasMorePosts = false, morePostsBusy = false, onMorePosts }) {
  const [sort, setSort] = useState('recent')
  const feedRef = useRef(null)
  const toFeedTop = () => {
    const feed = feedRef.current
    if (feed && feed.getBoundingClientRect().top < 0) feed.scrollIntoView({ block: 'start' })
  }
  const [saved, setSaved] = useState({ loaded: false, items: [], error: '' })
  useEffect(() => {
    if (tab !== 'saved' || saved.loaded) return undefined
    let active = true
    api('/saved/items')
      .then((items) => { if (active) setSaved({ loaded: true, items, error: '' }) })
      .catch((err) => { if (active) setSaved({ loaded: true, items: [], error: err.message }) })
    return () => { active = false }
  }, [tab, saved.loaded])
  const order = (list, dateKey) => [...list].sort((a, b) => sort === 'liked'
    ? (b.like_count ?? 0) - (a.like_count ?? 0)
    : (new Date(a[dateKey]) - new Date(b[dateKey])) * (sort === 'oldest' ? 1 : -1))
  const tabs = [['posts', isMe ? 'My posts' : 'Posts', postCount], ['papers', 'Papers', paperCount], ...(isMe ? [['saved', 'Saved']] : [])]
  return (
    <section className="pd-feed" aria-label="Posts and papers" ref={feedRef}>
      <div className="pd-card pd-feed-bar">
        <div className="pd-tabs" role="tablist" aria-label="Profile content">
          {tabs.map(([key, label, count]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'is-active' : ''} onClick={() => { onTab(key); toFeedTop() }}>
              {label}{count > 0 && <span>{count}</span>}
            </button>
          ))}
        </div>
        {tab !== 'saved' && (
          <label className="pd-sort">
            <span className="sr-only">Sort</span>
            <select value={sort} onChange={(event) => { setSort(event.target.value); toFeedTop() }}>
              {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}
      </div>
      {tab === 'posts' && (posts.length ? <ul className="post-stack pd-posts">{order(posts, 'created_at').map(renderPost)}</ul> : emptyPosts)}
      {tab === 'posts' && hasMorePosts && (
        <button type="button" className="btn btn-ghost pd-more" onClick={onMorePosts} disabled={morePostsBusy}>
          {morePostsBusy ? 'Loading…' : 'Show more posts'}
        </button>
      )}
      {tab === 'papers' && (papers.length ? (
        <ul className="pd-card pd-papers">
          {order(papers, 'published_at').map((paper) => (
            <li key={paper.id}><Link to={`/articles/${paper.id}`}>
              <span className="pd-paper-icon"><BookOpenText size={18} weight="duotone" /></span>
              <span className="pd-paper-body">
                <strong>{paper.title}</strong>
                <small>{paper.domain}{paper.coauthored ? ' · Co-author' : ''} · {new Date(paper.published_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</small>
                <span className="pd-paper-meta"><span><Heart size={14} /> {paper.like_count}</span><span><ChatCircle size={14} /> {paper.comment_count}</span></span>
              </span>
              <ArrowUpRight className="pd-paper-go" size={17} />
            </Link></li>
          ))}
        </ul>
      ) : emptyPapers)}
      {tab === 'saved' && (
        !saved.loaded ? <div className="pd-card pd-muted" aria-busy="true">Loading saved items…</div>
          : saved.error ? <p className="alert" role="alert">{saved.error}</p>
            : saved.items.length === 0 ? <div className="pd-card pd-muted"><BookmarkSimple size={22} /> Nothing saved yet</div>
              : <>
                <ul className="pd-card pd-papers">
                  {saved.items.slice(0, 10).map((item) => (
                    <li key={item.id}><Link to={item.item_type === 'post' ? `/post/${item.content.id}` : `/articles/${item.content.id}`}>
                      <span className="pd-paper-icon">{item.item_type === 'post' ? <ChatCircle size={18} weight="duotone" /> : <BookOpenText size={18} weight="duotone" />}</span>
                      <span className="pd-paper-body">
                        <strong>{item.item_type === 'post' ? (item.content.body || 'Photo post') : item.content.title}</strong>
                        <small>{item.content.author_name} · {item.folder_name} · {timeAgo(item.saved_at)}</small>
                      </span>
                      <ArrowUpRight className="pd-paper-go" size={17} />
                    </Link></li>
                  ))}
                </ul>
                <Link to="/saved" className="pd-link-btn">Open saved <ArrowRight size={14} /></Link>
              </>
      )}
    </section>
  )
}

const EVENT = {
  post: { icon: Star, tone: 'lilac', text: () => 'Published a new post', to: (e) => `/post/${e.ref}` },
  paper: { icon: BookOpenText, tone: 'sky', text: () => 'Published a paper', to: (e) => `/articles/${e.ref}`, sub: (e) => e.label },
  follow: { icon: UserPlus, tone: 'green', text: (e) => `Started following ${e.label}`, to: (e) => `/users/${e.ref}` },
  comment: { icon: ChatCircle, tone: 'rose', text: (e) => `Commented on ${e.label}'s post`, to: (e) => `/post/${e.ref}` },
}

export function RecentActivity({ events }) {
  const [all, setAll] = useState(false)
  const list = all ? events : events.slice(0, 4)
  return (
    <article className="pd-card pd-recent">
      <div className="pd-recent-head">
        <h2 className="pd-head"><Pulse size={18} weight="bold" /> Recent activity</h2>
        {events.length > 4 && <button type="button" className="pd-link-btn" onClick={() => setAll((v) => !v)} aria-expanded={all}>{all ? 'Show less' : 'View all'} <ArrowRight size={13} /></button>}
      </div>
      {list.length === 0 ? <p className="pd-empty-line">Nothing yet.</p> : (
        <ol className="pd-timeline">
          {list.map((event) => {
            const kind = EVENT[event.kind]
            const Icon = kind.icon
            return (
              <li key={`${event.kind}-${event.ref}-${event.at}`}>
                <span className={`pd-dot pd-dot-${kind.tone}`}><Icon size={14} weight="fill" /></span>
                <Link to={kind.to(event)}>
                  <strong>{kind.text(event)}</strong>
                  {kind.sub && <span className="pd-timeline-sub">{kind.sub(event)}</span>}
                  <small>{timeAgo(event.at)}</small>
                </Link>
              </li>
            )
          })}
        </ol>
      )}
    </article>
  )
}

export function PromoBanner() {
  return (
    <Link to="/events" className="pd-promo">
      <span className="pd-promo-text">
        <strong>Level up your skills with UptoSkills</strong>
        <small>Explore leagues, attend contests and get hired</small>
        <span className="pd-promo-btn">Explore now <ArrowRight size={14} weight="bold" /></span>
      </span>
      <RocketLaunch className="pd-promo-rocket" size={84} weight="duotone" aria-hidden="true" />
      <i className="pd-promo-cloud" aria-hidden="true" />
    </Link>
  )
}

export function HeroActions({ isMe, followed, busy, copied, customizing, onEdit, onCustomize, onFollow, onMessage, onShare }) {
  return (
    <div className="pd-hero-actions">
      {isMe
        ? <>
          <button type="button" className="pd-btn-dark" onClick={onEdit}><PencilSimple size={16} weight="bold" /> Edit profile</button>
          <button type="button" className="pd-btn-light pd-btn-icon" onClick={onCustomize} aria-pressed={customizing} aria-label="Customize profile card" title="Customize profile card"><PaintBrush size={16} weight="bold" /></button>
        </>
        : <>
          <button type="button" className={followed ? 'pd-btn-light' : 'pd-btn-dark'} onClick={onFollow} disabled={busy} aria-pressed={followed}>
            {followed ? <><Check size={16} weight="bold" /> Following</> : <><UserPlus size={16} weight="bold" /> Follow</>}
          </button>
          <button type="button" className="pd-btn-light" onClick={onMessage}><ChatCircle size={16} weight="bold" /> Message</button>
        </>}
      <button type="button" className="pd-btn-light pd-btn-icon" onClick={onShare} aria-label="Share profile" title={copied ? 'Link copied' : 'Copy profile link'}>
        {copied ? <Check size={16} weight="bold" /> : <ArrowUpRight size={16} weight="bold" />}
      </button>
    </div>
  )
}
