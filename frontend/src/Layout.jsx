import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom'
import {
  Rss, FilmReel, Books, FileText, Graph, Trophy, FolderOpen, Handshake, ChatsCircle, GearSix, UsersThree,
  SealCheck, ShieldCheck, SignOut, SignIn, List, X, MagnifyingGlass, Plus, Info, ChartBar,
} from '@phosphor-icons/react'

import { Avatar } from './components/ui'
import { ROLE_LABEL } from './format'
import { api } from './api'
import { SuggestBox } from './components/Discover'
import Assistant from './components/Assistant'
import NotificationPanel from './components/NotificationPanel'
import { saveUiColors, useApplyTheme } from './theme'
import Logo from './components/Logo'
import ErrorBoundary from './components/ErrorBoundary'
import { fetchMe, forgetMe } from './me'

// Main navigation
const MAIN_NAV = [
  { to: '/', label: 'Feed', icon: Rss, end: true },
  { to: '/reels', label: 'Reels', icon: FilmReel },
  { to: '/articles', label: 'Papers', icon: Books, also: ['/my-submissions'] },
  { to: '/docs', label: 'Docs', icon: FileText },
  { to: '/citation-network', label: 'Citation network', icon: Graph },
  { to: '/analytics', label: 'Academic Research Analytics', icon: ChartBar },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/collections', label: 'Collections', icon: FolderOpen },
  { to: '/researchers', label: 'Researcher matching', icon: Handshake },
  { to: '/messages', label: 'Messages', icon: ChatsCircle, also: ['/chat'] },
  { to: '/communities', label: 'Communities', icon: UsersThree, also: ['/events', '/tools'] },
]

const SETTINGS_NAV = { to: '/settings', label: 'Settings', icon: GearSix }

const GUEST_NAV = [
  { to: '/', label: 'Feed', icon: Rss, end: true },
  { to: '/articles', label: 'Papers', icon: Books },
  { to: '/analytics', label: 'Academic Research Analytics', icon: ChartBar },
  { to: '/welcome', label: 'About SNARP', icon: Info },
]

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 })

const PEOPLE_TABS = [
  { key: 'followers', label: 'Followers', empty: 'No followers yet. Share a post or a paper to get noticed.' },
  { key: 'following', label: 'Following', empty: 'You are not following anyone yet.' },
]

function PeoplePopover({ user, tab, onTab, onClose, onNavigate, onChanged }) {
  const [lists, setLists] = useState({})
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const ref = useRef(null)

  useEffect(() => {
    let active = true
    api(`/users/${user.id}/${tab}`)
      .then((people) => { if (active) setLists((current) => ({ ...current, [tab]: people })) })
      .catch((err) => { if (active) setError(err.message) })
    return () => { active = false }
  }, [user.id, tab])

  useEffect(() => {
    const outside = (e) => { if (ref.current && !ref.current.contains(e.target) && !e.target.closest('.side-stat-btn')) onClose() }
    const key = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key) }
  }, [onClose])

  const toggleFollow = async (person) => {
    setBusy(person.id)
    setError('')
    try {
      const result = await api(`/users/${person.id}/follow`, { method: 'PUT', body: { following: !person.followed_by_me } })
      setLists((current) => Object.fromEntries(Object.entries(current).map(([key, people]) => [key, people.map((item) => (item.id === person.id ? { ...item, followed_by_me: result.followed_by_me } : item))])))
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  const people = lists[tab]
  const current = PEOPLE_TABS.find((item) => item.key === tab)
  return (
    <div ref={ref} className="people-pop" role="dialog" aria-label={current.label}>
      <div className="people-pop-head">
        <div className="people-pop-tabs" role="tablist">
          {PEOPLE_TABS.map((item) => (
            <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} className={tab === item.key ? 'active' : ''} onClick={() => onTab(item.key)}>
              {item.label} <span>{compact.format(item.key === 'followers' ? user.follower_count ?? 0 : user.following_count ?? 0)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="icon-btn people-pop-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
      </div>
      {error && <p className="people-pop-error" role="alert">{error}</p>}
      {!people ? (
        <ul className="people-pop-list" aria-busy="true">
          {[0, 1, 2].map((i) => <li key={i}><span className="avatar skeleton" /><span className="skeleton skeleton-line" /></li>)}
        </ul>
      ) : people.length === 0 ? (
        <p className="people-pop-empty">{current.empty}</p>
      ) : (
        <ul className="people-pop-list">
          {people.map((person) => (
            <li key={person.id}>
              <Link to={`/users/${person.id}`} className="people-pop-person" onClick={() => { onClose(); onNavigate() }}>
                <Avatar name={person.name} src={person.avatar_url} size="sm" />
                <span>
                  <strong>{person.name}</strong>
                  <small>{person.institution || ROLE_LABEL[person.role]}</small>
                </span>
              </Link>
              {String(person.id) !== String(user.id) && (
                <button type="button" className={`people-pop-follow ${person.followed_by_me ? 'following' : ''}`} disabled={busy === person.id}
                  onClick={() => toggleFollow(person)} aria-label={`${person.followed_by_me ? 'Unfollow' : tab === 'followers' ? 'Follow back' : 'Follow'} ${person.name}`}>
                  {person.followed_by_me ? 'Following' : tab === 'followers' ? 'Follow back' : 'Follow'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Link to={`/users/${user.id}`} className="people-pop-all" onClick={() => { onClose(); onNavigate() }}>Open my profile</Link>
    </div>
  )
}

function SideProfile({ user, onNavigate, onChanged }) {
  const [panel, setPanel] = useState(null)
  const closePanel = useCallback(() => setPanel(null), [])
  const place = user.institution || user.department || ROLE_LABEL[user.role]
  const toggle = (key) => setPanel((current) => (current === key ? null : key))
  return (
    <section className="side-profile">
      <Link to={`/users/${user.id}`} className="side-avatar" onClick={onNavigate} aria-label={`${user.name}, view profile`}>
        <Avatar name={user.name} src={user.avatar_url} size="lg" />
        <span className="side-verified" title="Verified email"><SealCheck size={14} weight="fill" /></span>
      </Link>
      <span className="side-who">
        <Link to={`/users/${user.id}`} className="side-name" onClick={onNavigate}>{user.name}</Link>
        <span className="side-place">{place}</span>
      </span>
      <div className="side-stats">
        <Link to={`/users/${user.id}`} className="side-stat-btn" onClick={onNavigate}>
          <strong>{compact.format(user.post_count ?? 0)}</strong><span>Posts</span>
        </Link>
        <button type="button" className={`side-stat-btn ${panel === 'followers' ? 'active' : ''}`} onClick={() => toggle('followers')} aria-expanded={panel === 'followers'} aria-haspopup="dialog">
          <strong>{compact.format(user.follower_count ?? 0)}</strong><span>Followers</span>
        </button>
        <button type="button" className={`side-stat-btn ${panel === 'following' ? 'active' : ''}`} onClick={() => toggle('following')} aria-expanded={panel === 'following'} aria-haspopup="dialog">
          <strong>{compact.format(user.following_count ?? 0)}</strong><span>Following</span>
        </button>
      </div>
      {panel && <PeoplePopover user={user} tab={panel} onTab={setPanel} onClose={closePanel} onNavigate={onNavigate} onChanged={onChanged} />}
    </section>
  )
}

export default function Layout({ user, onLogout }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRef = useRef(null)
  const [unread, setUnread] = useState({ notifications: 0, messages: 0 })
  const [me, setMe] = useState(user)
  const [meTick, setMeTick] = useState(0)
  const refreshMe = useCallback(() => {
    forgetMe()
    setMeTick((value) => value + 1)
  }, [])
  const navigate = useNavigate()
  const { pathname, search: locationSearch } = useLocation()
  const next = encodeURIComponent(`${pathname}${locationSearch}`)
  const [searchPath, setSearchPath] = useState(pathname)
  if (searchPath !== pathname) {
    setSearchPath(pathname)
    setSearchOpen(false)
    setQuery('')
  }
  useApplyTheme({ ui: Boolean(user) })
  const close = () => setOpen(false)

  const reviewNav = user && ['author', 'admin', 'moderator'].includes(user.role)
    ? [
        { to: '/reviews', label: 'Peer review', icon: SealCheck },
        ...(user.role === 'moderator' ? [{ to: '/moderator', label: 'Review queue', icon: ShieldCheck }] : []),
      ]
    : []
  const navItems = user ? [...MAIN_NAV, ...reviewNav, SETTINGS_NAV] : GUEST_NAV

  useEffect(() => {
    if (!user) return undefined
    let active = true

    const refresh = () => {
      api('/notifications/unread-count')
        .then((counts) => {
          if (active) setUnread(counts)
        })
        .catch(() => {})
    }

    refresh()

    const interval = setInterval(refresh, 30000)

    window.addEventListener('snarp:unread-changed', refresh)

    return () => {
      active = false
      clearInterval(interval)
      window.removeEventListener('snarp:unread-changed', refresh)
    }
  }, [pathname, user])

  useEffect(() => {
    if (!user) return undefined
    let active = true
    fetchMe().then((fresh) => {
      if (!active) return
      setMe(fresh)
      if (fresh.ui_colors) saveUiColors(fresh.ui_colors)
    }).catch(() => {})
    return () => { active = false }
  }, [pathname, user, meTick])

  const badgeFor = (to) => (to === '/messages' ? unread.messages : 0)
  const itemClass = (also) => ({ isActive }) => `nav-item ${isActive || also?.some((path) => pathname === path || pathname.startsWith(`${path}/`)) ? 'active' : ''}`

  const runSearch = () => {
    if (!query.trim()) return
    navigate(`/search?q=${encodeURIComponent(query.trim())}`)
    setSearchOpen(false)
    setQuery('')
  }
  const search = (e) => {
    e.preventDefault()
    runSearch()
  }
  const openSearch = useCallback(() => {
    setSearchOpen(true)
    requestAnimationFrame(() => searchRef.current?.querySelector('input')?.select())
  }, [])

  useEffect(() => {
    if (!searchOpen) return undefined
    const outside = (event) => { if (!searchRef.current?.contains(event.target)) setSearchOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [searchOpen])

  useEffect(() => {
    const shortcut = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const tag = event.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target.isContentEditable) return
      event.preventDefault()
      openSearch()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [openSearch])

  return (
    <div className="shell">
      {/* Sidebar */}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-top">
          <Link to="/" onClick={close}>
            <Logo className="sidebar-logo" />
          </Link>

          <button
            className="icon-btn sidebar-close"
            onClick={close}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-scroll">
          {user ? (
            <SideProfile user={{ ...user, ...me }} onNavigate={close} onChanged={refreshMe} />
          ) : (
            <section className="side-profile side-guest">
              <strong>Guest mode</strong>
              <span className="side-place">Browse public posts &amp; papers. Sign in to interact.</span>
            </section>
          )}

          <nav className="side-nav" aria-label="Main">
            {navItems.map(({ to, label, icon: Icon, end, also }) => {
              const badge = badgeFor(to)
              return (
                <NavLink key={to} to={to} end={end} className={itemClass(also)} onClick={close}>
                  <Icon size={20} weight="fill" />
                  <span>{label}</span>
                  {badge > 0 && <span className="nav-badge">{badge}</span>}
                </NavLink>
              )
            })}
          </nav>

        </div>

        <div className="sidebar-user">
          {user ? (
            <button type="button" className="side-signout" onClick={onLogout}>
              <SignOut size={18} />
              <span>Sign out</span>
            </button>
          ) : (
            <Link to={`/login?next=${next}`} className="side-signin" onClick={close}>
              <SignIn size={18} />
              <span>Log in / Sign up</span>
            </Link>
          )}
        </div>
      </aside>

      {open && (
        <div className="scrim" onClick={close} />
      )}

      {/* Main content */}
      <div className="main">
        <header className="topbar">
          <button className={`icon-btn menu-btn ${unread.messages ? 'has-dot' : ''}`} onClick={() => setOpen(true)} aria-label={unread.messages ? 'Open menu, you have unread messages' : 'Open menu'}>
            <List size={22} />
          </button>

          <div className="topbar-actions">
            <form
              ref={searchRef}
              className={`search search-pop ${searchOpen ? 'open' : ''}`}
              role="search"
              onSubmit={search}
              onKeyDown={(e) => { if (e.key === 'Escape') setSearchOpen(false) }}
            >
              {searchOpen && (
                <SuggestBox
                  value={query}
                  onChange={setQuery}
                  onSubmit={runSearch}
                  placeholder="Search papers, topics and people"
                  inputProps={{ 'aria-label': 'Search papers, topics and people' }}
                />
              )}
              <button type={searchOpen ? 'submit' : 'button'} className="search-pop-toggle" onClick={searchOpen ? undefined : openSearch} aria-label="Search" aria-expanded={searchOpen}>
                <MagnifyingGlass size={19} />
              </button>
            </form>
            {user ? (
              <>
                <NotificationPanel userId={user.id} unread={unread.notifications ?? 0} />

                {pathname !== '/submit' && (
                  <Link to="/submit" className="btn btn-primary" aria-label="Submit paper">
                    <Plus size={18} weight="bold" />
                    <span>Submit paper</span>
                  </Link>
                )}
              </>
            ) : (
              <>
                <Link to={`/login?next=${next}`} className="btn btn-ghost topbar-guest-btn">Log in</Link>
                <Link to={`/signup?next=${next}`} className="btn btn-primary topbar-guest-btn">Sign up</Link>
              </>
            )}
          </div>
        </header>

        {/* Page content */}
        <div className="content">
          <ErrorBoundary resetKey={pathname}><Outlet /></ErrorBoundary>
        </div>
      </div>

      {/* The floating help button would cover the message box on Messages, which has Paper chat built in. */}
      {user && !pathname.startsWith('/messages') && <Assistant user={{ ...user, ...me }} />}
    </div>
  )
}
