import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Users, MapPin, Clock, FilePdf, Copy, Check, PaperPlaneRight, UploadSimple,
  ChatCircle, SealCheck, CaretDown, Plus, X, Bell, Trash, UserPlus, BookmarkSimple,
  MagicWand, CheckCircle, Circle, Warning, MagnifyingGlass, ArrowRight, ArrowLeft, BookOpenText, PenNib,
  Export, ArrowUpRight, Buildings, Heart, GraduationCap, CalendarBlank, LinkSimple, PencilSimple, UserCircle, Palette, IdentificationCard, LockKey, ShareNetwork, EyeSlash, ArrowCounterClockwise, Question,
  Crown, UsersThree, ShieldCheck, BellSlash, DownloadSimple, UserCheck,
  Camera, EnvelopeSimple, Quotes, Lightbulb, Pulse, Article, Hash, SquaresFour, SortAscending, Flag, Checks, GearSix,
} from '@phosphor-icons/react'
import { Avatar, PageHeader } from '../components/ui'
import PostCard, { PostActions } from '../components/PostCard'
import { StoryViewer } from '../components/Stories'
import { BACKGROUNDS } from '../components/story-kit'
import { ProfileHighlights } from '../components/StoryExtras'
import { ROLE_LABEL, hueFor, messagePreview, sharedReelId, shortText, timeAgo } from '../format'
import { apa, bibtex } from '../cite'
import { FAQ } from '../content'
import { api, apiBlob } from '../api'
import { askConfirm } from '../components/confirm'
import { recordView } from '../views'
import useChat from '../useChat'
import PaperChatThread, { AiMark } from './ChatPage'
import { DisplaySection, PasswordSection, SessionsSection, ThemeSection } from '../components/AccountSettings'
import MyReports from '../components/MyReports'
import { AccountOverview, ProfileForm } from '../components/ProfileSettings'
import PersonalDetails from '../components/ProfileInline'
import { ActivityGrid, ResearchMap } from '../components/ProfileArt'
import { MoreList, ReadMore } from '../components/ReadMore'
import { profileCompletion } from '../profileCompleteness'
import NotificationItem from '../components/NotificationItem'
import { NOTIFICATION_FILTERS, markNotificationRead, notificationDay } from '../notifications'
import { Stars, StatusTag } from './review'
import PdfAttachment from '../components/PdfAttachment'
import ReportPaper from '../components/ReportPaper'
import { PdfReader } from '../components/Overlay'
import { QueryTopics, Recommendations, RelatedPapers, SuggestBox } from '../components/Discover'
import { useLoginGate } from '../login-gate'
import ReelShareCard from '../components/ReelShareCard'
import CloseFriendsModal from '../components/stories/CloseFriendsModal'
import { Linkify } from '../components/RichText'

function parseDate(value) {
  if (!value) return null
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

function formatDate(value, options) {
  const date = parseDate(value)
  return date ? date.toLocaleDateString(undefined, options) : 'Date unavailable'
}

function CopyButton({ text }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(text)
    setDone(true)
    setTimeout(() => setDone(false), 1500)
  }
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>
      {done ? <Check size={16} /> : <Copy size={16} />} {done ? 'Copied' : 'Copy'}
    </button>
  )
}

const HIDDEN_COMMUNITIES_KEY = 'snarp-hidden-communities'
function readHiddenCommunities() {
  try { return JSON.parse(localStorage.getItem(HIDDEN_COMMUNITIES_KEY) || '[]').map(String) } catch { return [] }
}
function storeHiddenCommunities(ids) {
  try { localStorage.setItem(HIDDEN_COMMUNITIES_KEY, JSON.stringify(ids.slice(-500))) } catch {}
}

async function shareCommunity(community) {
  const url = `${window.location.origin}/communities/${community.id}`
  if (navigator.share) {
    try {
      await navigator.share({ title: community.name, text: `Join ${community.name} on SNARP`, url })
      return 'Shared.'
    } catch (err) {
      if (err.name === 'AbortError') return ''
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    return 'Link copied. Paste it anywhere to invite people.'
  } catch {
    return `Copy this link to share: ${url}`
  }
}

function CommunityTabs() {
  return (
    <nav className="papers-tabs" aria-label="Communities">
      <NavLink to="/communities" end>Communities</NavLink>
      <NavLink to="/events">Events</NavLink>
      <NavLink to="/tools">Citations</NavLink>
    </nav>
  )
}

function CommunityCard({ community, hidden, onMembership, onShare, onHide, onRestore }) {
  const owner = community.membership_role === 'owner'
  const lines = (community.description ?? '').split('\n').filter(Boolean).slice(0, 5)
  const members = community.members ?? []
  const extra = Math.max(0, community.member_count - members.length)
  const posts = community.post_count ?? 0
  const RoleIcon = owner ? Crown : community.joined ? CheckCircle : UsersThree
  return (
    <article className={`docs-card community-card ${hidden ? 'community-hidden' : ''}`} style={{ '--doc-hue': hueFor(community.id) }}>
      <div className="docs-card-media">
        <Link to={`/communities/${community.id}`} className="docs-card-stage" tabIndex={-1} aria-hidden="true">
          <span className="docs-sheet">
            <span className="community-sheet-head">
              <span className="community-mark">{community.name.trim()[0]?.toUpperCase()}</span>
              <strong className="docs-sheet-title">{community.name}</strong>
            </span>
            {lines.length
              ? lines.map((line, index) => <span key={index}>{line}</span>)
              : <span className="docs-sheet-blank"><i /><i /><i /></span>}
          </span>
        </Link>
        <div className="docs-card-overlay">
          <span className="docs-card-pill"><RoleIcon size={13} weight="bold" /> {owner ? 'Owner' : community.joined ? 'Member' : 'Open to join'}</span>
          <span className="docs-card-tools">
            <button type="button" className="docs-glass" onClick={() => onShare(community)} aria-label={`Share ${community.name}`} title="Share">
              <ShareNetwork size={16} weight="bold" />
            </button>
            {hidden
              ? <button type="button" className="docs-glass" onClick={() => onRestore(community)} aria-label={`Show ${community.name} again`} title="Show again"><ArrowCounterClockwise size={16} weight="bold" /></button>
              : !owner && <button type="button" className="docs-glass" onClick={() => onHide(community)} aria-label={`Remove ${community.name} from this device`} title="Remove from this device"><EyeSlash size={16} weight="bold" /></button>}
          </span>
        </div>
      </div>

      <div className="docs-card-body">
        <div className="docs-card-head">
          <div className="docs-card-heading">
            <h2><Link to={`/communities/${community.id}`} className="docs-card-link" title={community.name}>{community.name}</Link></h2>
            <p className="docs-card-sub">
              <span>{posts ? `${posts} discussion${posts === 1 ? '' : 's'}` : 'No discussions yet'}</span>
              {community.category && <span className="docs-card-status community-topic" title={community.category}>{community.category}</span>}
            </p>
          </div>
          <p className="docs-card-count"><strong>{community.member_count}</strong> member{community.member_count === 1 ? '' : 's'}</p>
        </div>
        <div className="docs-card-foot">
          <span className="docs-avatars">
            {members.map((person) => <Avatar key={person.id} name={person.name} src={person.avatar_url} size="sm" />)}
            {extra > 0 && <span className="docs-avatars-more">+{extra > 99 ? 99 : extra}</span>}
          </span>
          <span className="docs-people-label" title={`Created by ${community.creator_name}`}>By {community.creator_name}</span>
          {owner || hidden
            ? <Link to={`/communities/${community.id}`} className="btn btn-primary docs-card-open" tabIndex={-1}><ArrowRight size={14} weight="bold" /> Open</Link>
            : <button type="button" className={`btn docs-card-open ${community.joined ? 'btn-ghost' : 'btn-primary'}`} onClick={() => onMembership(community)}>
              {community.joined ? 'Leave' : <><Plus size={14} weight="bold" /> Join</>}
            </button>}
        </div>
      </div>
    </article>
  )
}

export function Communities() {
  const [result, setResult] = useState({ key: '', items: [], error: '', hasMore: false })
  const [form, setForm] = useState({ name: '', category: '', description: '' })
  const [query, setQuery] = useState('')
  const [communityPage, setCommunityPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [actionError, setActionError] = useState('')
  const [saving, setSaving] = useState(false)
  const [creating, setCreating] = useState(false)
  const [hiddenIds, setHiddenIds] = useState(readHiddenCommunities)
  const [showHidden, setShowHidden] = useState(false)
  const [flash, setFlash] = useState('')
  const requestKey = `${query}:${communityPage}:${refresh}`
  useEffect(() => {
    let active = true
    api(`/communities?q=${encodeURIComponent(query)}&page=${communityPage}`)
      .then((response) => { if (active) setResult({ key: requestKey, items: response.items, error: '', hasMore: response.hasMore }) })
      .catch((err) => { if (active) setResult({ key: requestKey, items: [], error: err.message, hasMore: false }) })
    return () => { active = false }
  }, [query, communityPage, requestKey])
  const communities = result.key === requestKey ? result.items : []
  const loading = result.key !== requestKey
  const error = actionError || (result.key === requestKey ? result.error : '')
  const membership = async (community) => {
    if (community.joined && !(await askConfirm({ title: `Leave ${community.name}?`, message: 'You can join again at any time.', confirmText: 'Leave' }))) return
    try {
      await api(`/communities/${community.id}/membership`, { method: 'PUT', body: { joined: !community.joined } })
      setActionError('')
      setFlash(community.joined ? `You left ${community.name}.` : `You joined ${community.name}.`)
      setRefresh((value) => value + 1)
    } catch (err) { setActionError(err.message) }
  }
  const share = async (community) => {
    const message = await shareCommunity(community)
    if (message) setFlash(message)
  }
  const hide = (community) => {
    const next = [...new Set([...hiddenIds, String(community.id)])]
    setHiddenIds(next)
    storeHiddenCommunities(next)
    setFlash(`${community.name} was removed from this device. Other people still see it.`)
  }
  const restore = (community) => {
    const next = hiddenIds.filter((value) => value !== String(community.id))
    setHiddenIds(next)
    storeHiddenCommunities(next)
    setFlash(`${community.name} is back in your list.`)
  }
  const isHidden = (community) => hiddenIds.includes(String(community.id))
  const visible = communities.filter((community) => showHidden ? isHidden(community) : !isHidden(community))
  const hiddenHere = communities.filter(isHidden).length
  const create = async (event) => {
    event.preventDefault(); setSaving(true); setActionError('')
    try {
      await api('/communities', { method: 'POST', body: form })
      setForm({ name: '', category: '', description: '' }); setCreating(false); setRefresh((value) => value + 1)
    } catch (err) { setActionError(err.message) }
    finally { setSaving(false) }
  }
  return (
    <div className="page">
      <PageHeader title="Communities" sub="Join research groups, share them with others and keep your list tidy.">
        {!creating && <button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New community</button>}
      </PageHeader>
      <div className="community-toolbar">
        <CommunityTabs />
        <div className="field community-search" role="search">
          <label htmlFor="community-search" className="sr-only">Search communities</label>
          <MagnifyingGlass size={17} className="paper-search-icon" aria-hidden="true" />
          <input id="community-search" type="search" maxLength={120} value={query} onChange={(e) => { setQuery(e.target.value); setCommunityPage(1) }} placeholder="Search communities by name, topic or description" />
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {flash && <p className="notice" role="status">{flash}</p>}
      {creating && <form className="panel form-panel community-create" onSubmit={create}><h2>New community</h2><div className="form-row">
        <div className="field"><label htmlFor="community-name">Name</label><input id="community-name" maxLength={100} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="field"><label htmlFor="community-category">Research topic</label><input id="community-category" maxLength={120} required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Computer science, education…" /></div>
      </div><div className="field"><label htmlFor="community-description">Description</label><textarea id="community-description" maxLength={2000} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div><div className="form-actions"><button className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create community'}</button><button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>Cancel</button></div></form>}
      {!loading && (hiddenHere > 0 || showHidden) && (
        <p className="muted-sm community-hidden-note">
          {showHidden ? 'Communities you removed from this device.' : `${hiddenHere} removed from this device.`}
          <button type="button" className="link-btn" onClick={() => setShowHidden(!showHidden)}>{showHidden ? 'Back to my list' : 'Show them'}</button>
        </p>
      )}
      {loading ? <p className="muted-sm">Loading communities…</p> : visible.length ? <div className="docs-grid community-grid">{visible.map((community) => <CommunityCard key={community.id} community={community} hidden={isHidden(community)} onMembership={membership} onShare={share} onHide={hide} onRestore={restore} />)}</div> : <div className="panel empty"><h3>{showHidden ? 'Nothing removed on this device' : query ? 'No communities match your search' : 'No communities yet'}</h3></div>}
      {!loading && (communityPage > 1 || result.hasMore) && <div className="paper-pagination"><button className="btn btn-ghost" onClick={() => setCommunityPage((value) => Math.max(1, value - 1))} disabled={communityPage <= 1}>Previous</button><span className="muted-sm">Page {communityPage}</span><button className="btn btn-ghost" onClick={() => setCommunityPage((value) => value + 1)} disabled={!result.hasMore}>Next</button></div>}
    </div>
  )
}

export function CommunityDetail({ user }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [flash, setFlash] = useState('')
  const [community, setCommunity] = useState(null)
  const [members, setMembers] = useState([])
  const [posts, setPosts] = useState([])
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [edit, setEdit] = useState(false)
  const load = async () => {
    try {
      const [detail, discussion, memberList] = await Promise.all([api(`/communities/${id}`), api(`/communities/${id}/posts?page=${page}`), api(`/communities/${id}/members`)])
      setCommunity(detail); setPosts(discussion.items); setHasMore(discussion.hasMore); setMembers(memberList); setError('')
    } catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }
  useEffect(() => {
    let active = true
    Promise.all([api(`/communities/${id}`), api(`/communities/${id}/posts?page=${page}`), api(`/communities/${id}/members`)])
      .then(([detail, discussion, memberList]) => {
        if (active) { setCommunity(detail); setPosts(discussion.items); setHasMore(discussion.hasMore); setMembers(memberList); setError('') }
      })
      .catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, page])
  const join = async () => {
    if (community.membership_role && !(await askConfirm({ title: `Leave ${community.name}?`, message: 'You can join again at any time.', confirmText: 'Leave' }))) return
    try {
      await api(`/communities/${id}/membership`, { method: 'PUT', body: { joined: !community.membership_role } })
      await load()
    } catch (err) { setError(err.message) }
  }
  const share = async () => {
    const message = await shareCommunity(community)
    if (message) setFlash(message)
  }
  const disband = async () => {
    if (!(await askConfirm({ title: `Disband ${community.name}?`, message: 'This deletes the community, its discussions and its member list for everyone. It cannot be undone.', confirmText: 'Disband' }))) return
    try {
      await api(`/communities/${id}`, { method: 'DELETE' })
      navigate('/communities', { replace: true })
    } catch (err) { setError(err.message) }
  }
  const post = async (event) => {
    event.preventDefault(); setSaving(true); setError('')
    try { await api(`/communities/${id}/posts`, { method: 'POST', body: { body } }); setBody(''); setPage(1); await load() }
    catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const update = async (event) => {
    event.preventDefault(); setSaving(true)
    try { const updated = await api(`/communities/${id}`, { method: 'PATCH', body: { name: community.name, category: community.category, description: community.description } }); setCommunity({ ...community, ...updated }); setEdit(false) }
    catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const removePost = async (postId) => {
    try { await api(`/communities/${id}/posts/${postId}`, { method: 'DELETE' }); await load() }
    catch (err) { setError(err.message) }
  }
  const updateMemberRole = async (member, role) => {
    try { await api(`/communities/${id}/members/${member.user_id}/role`, { method: 'PATCH', body: { role } }); await load() }
    catch (err) { setError(err.message) }
  }
  if (loading && !community) return <div className="page"><div className="panel empty" aria-busy="true">Loading community…</div></div>
  if (!community) return <div className="page"><p className="alert" role="alert">{error || 'Community not found'}</p><Link to="/communities">Back to communities</Link></div>
  const canManage = ['owner', 'moderator'].includes(community.membership_role) || ['admin', 'moderator'].includes(user?.role)
  const canManageMembers = community.membership_role === 'owner' || ['admin', 'moderator'].includes(user?.role)
  const canEditCommunity = community.membership_role === 'owner' || ['admin', 'moderator'].includes(user?.role)
  return <div className="page community-layout">
    <div className="community-main">
      <PageHeader title={community.name} sub={`${community.category} · ${community.member_count} ${community.member_count === 1 ? 'member' : 'members'} · Started by ${community.creator_name}`}>
        <div className="form-actions">
          <button className="btn btn-ghost" onClick={share}><ShareNetwork size={16} /> Share</button>
          {canEditCommunity && <button className="btn btn-ghost" onClick={() => setEdit(!edit)}>{edit ? 'Cancel edit' : 'Edit'}</button>}
          {community.membership_role === 'owner'
            ? <button className="btn btn-ghost btn-danger" onClick={disband}><Trash size={16} /> Disband</button>
            : <button className={`btn ${community.membership_role ? 'btn-ghost' : 'btn-primary'}`} onClick={join}>{community.membership_role ? 'Leave community' : 'Join community'}</button>}
        </div>
      </PageHeader>
      {error && <p className="alert" role="alert">{error}</p>}
      {flash && <p className="notice" role="status">{flash}</p>}
      {edit && canEditCommunity && <form className="panel form-panel community-edit" onSubmit={update}><div className="form-row"><div className="field"><label htmlFor="ce-name">Name</label><input id="ce-name" maxLength={100} required value={community.name} onChange={(e) => setCommunity({ ...community, name: e.target.value })} /></div><div className="field"><label htmlFor="ce-topic">Topic</label><input id="ce-topic" maxLength={120} required value={community.category} onChange={(e) => setCommunity({ ...community, category: e.target.value })} /></div></div><div className="field"><label htmlFor="ce-desc">Description</label><textarea id="ce-desc" rows={3} maxLength={2000} value={community.description} onChange={(e) => setCommunity({ ...community, description: e.target.value })} /></div><div className="form-actions"><button className="btn btn-primary" disabled={saving}>Save changes</button></div></form>}
      {community.membership_role
        ? <form className="panel composer community-post-form" onSubmit={post}><Avatar name={user.name} src={user.avatar_url} /><div className="composer-main"><label htmlFor="community-post-body" className="sr-only">Start a discussion</label><textarea id="community-post-body" rows={2} maxLength={5000} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Start a discussion: a question, an update or a collaboration idea" /><div className="composer-foot"><button className="btn btn-primary btn-sm" disabled={saving || !body.trim()}>{saving ? 'Posting…' : 'Post'}</button></div></div></form>
        : <p className="notice">Join this community to start discussions.</p>}
      {posts.length ? <ul className="post-stack">{posts.map((item) => <li className="panel post" key={item.id}>
        <Link to={`/users/${item.user_id}`} tabIndex={-1} aria-hidden="true"><Avatar name={item.author_name} src={item.author_avatar_url} /></Link>
        <div className="post-main">
          <div className="post-head">
            <Link to={`/users/${item.user_id}`} className="post-author"><strong>{item.author_name}</strong></Link>
            <time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString()}>{timeAgo(item.created_at)}</time>
            {(String(item.user_id) === String(user.id) || canManage) && <span className="post-owner-actions"><button className="icon-btn" onClick={() => removePost(item.id)} aria-label="Remove post" title="Remove"><Trash size={16} /></button></span>}
          </div>
          <p className="post-body">{item.body}</p>
        </div>
      </li>)}</ul> : <div className="panel empty"><h3>No discussions yet</h3><p>{community.membership_role ? 'Start the first one above.' : 'Members can start discussions here.'}</p></div>}
      {(page > 1 || hasMore) && <div className="paper-pagination"><button className="btn btn-ghost" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}>Previous</button><span className="muted-sm">Page {page}</span><button className="btn btn-ghost" onClick={() => setPage((value) => value + 1)} disabled={!hasMore}>Next</button></div>}
    </div>
    <aside className="community-side">
      <section className="panel rail-card">
        <div className="rail-head"><h3>About</h3></div>
        <p className="community-description">{community.description || 'No description yet.'}</p>
      </section>
      <section className="panel rail-card">
        <div className="rail-head"><h3>Members</h3><span className="muted-sm">{community.member_count}</span></div>
        <div className="community-member-list">{members.map((member) => <div className="community-member" key={member.user_id}><Avatar name={member.name} src={member.avatar_url} size="sm" /><span><Link to={`/users/${member.user_id}`}>{member.name}</Link><small>{member.role}</small></span>{canManageMembers && member.role !== 'owner' && <button className="btn btn-ghost btn-sm" onClick={() => updateMemberRole(member, member.role === 'moderator' ? 'member' : 'moderator')}>{member.role === 'moderator' ? 'Remove mod' : 'Make mod'}</button>}</div>)}</div>
        {members.length === 100 && <p className="muted-sm">Showing the first 100 members.</p>}
      </section>
    </aside>
  </div>
}

function PapersTabs() {
  return (
    <nav className="papers-tabs" aria-label="Papers">
      <NavLink to="/articles" end>All papers</NavLink>
      <NavLink to="/my-submissions">My papers</NavLink>
    </nav>
  )
}

export function Articles({ user = null }) {
  const [urlParams] = useSearchParams()
  return <ArticlesPage key={urlParams.toString()} urlParams={urlParams} user={user} />
}

function ArticlesPage({ urlParams, user }) {
  const [categories, setCategories] = useState([])
  const [filters, setFilters] = useState(() => ({ q: urlParams.get('q') ?? '', author: '', domain: urlParams.get('domain') ?? '', tag: urlParams.get('tag') ?? '', sort: 'newest' }))
  const [applied, setApplied] = useState(filters)
  const [page, setPage] = useState(1)
  const [categoryError, setCategoryError] = useState('')
  const [result, setResult] = useState({ url: '', data: null, error: '' })

  useEffect(() => {
    api('/papers/categories').then(setCategories).catch((err) => setCategoryError(err.message))
  }, [])

  const searchParams = new URLSearchParams({ page: String(page), limit: '12', sort: applied.sort })
  for (const field of ['q', 'author', 'domain', 'tag']) if (applied[field].trim()) searchParams.set(field, applied[field].trim())
  const requestUrl = `/papers/search?${searchParams}`

  useEffect(() => {
    let active = true
    api(requestUrl)
      .then((data) => { if (active) setResult({ url: requestUrl, data, error: '' }) })
      .catch((err) => { if (active) setResult({ url: requestUrl, data: null, error: err.message }) })
    return () => { active = false }
  }, [requestUrl])

  const loading = result.url !== requestUrl
  const filtered = ['q', 'author', 'domain', 'tag'].some((field) => applied[field].trim())
  const data = loading ? null : result.data
  const error = loading ? '' : result.error
  const update = (field, value) => setFilters((current) => ({ ...current, [field]: value }))
  const apply = (event) => {
    event.preventDefault()
    setPage(1)
    setApplied(filters)
  }
  const applyNow = (field, value) => {
    const next = { ...filters, [field]: value }
    setFilters(next)
    setApplied(next)
    setPage(1)
  }
  const navigate = useNavigate()
  const clearFilters = () => {
    const cleared = { q: '', author: '', domain: '', tag: '', sort: filters.sort }
    setFilters(cleared)
    setApplied(cleared)
    setPage(1)
    if (urlParams.toString()) navigate('/articles', { replace: true })
  }

  return (
    <div className="page papers-page">
      <PageHeader title="Papers" sub="Browse published research, keep a reading list and follow your own submissions." />
      {user && <PapersTabs />}
      <form className="paper-search-form" onSubmit={apply} role="search">
        <div className="paper-search-bar">
          <div className="field paper-search-query">
            <label htmlFor="paper-query" className="sr-only">Search papers</label>
            <MagnifyingGlass size={17} className="paper-search-icon" aria-hidden="true" />
            <SuggestBox id="paper-query" showPeople={false} value={filters.q} onChange={(value) => update('q', value)} onSubmit={() => { setPage(1); setApplied(filters) }} placeholder="Title, abstract, DOI or keyword" inputProps={{ maxLength: 200 }} />
          </div>
          <div className="field paper-search-filter">
            <label htmlFor="paper-author" className="sr-only">Author</label>
            <UserCircle size={16} className="paper-search-icon" aria-hidden="true" />
            <input id="paper-author" maxLength={120} value={filters.author} onChange={(event) => update('author', event.target.value)} placeholder="Author" />
          </div>
          <div className="field paper-search-filter">
            <label htmlFor="paper-tag" className="sr-only">Tag</label>
            <Hash size={16} className="paper-search-icon" aria-hidden="true" />
            <input id="paper-tag" maxLength={40} value={filters.tag} onChange={(event) => update('tag', event.target.value)} placeholder="Tag" />
          </div>
          <div className="field paper-search-filter">
            <label htmlFor="paper-domain" className="sr-only">Category</label>
            <SquaresFour size={16} className="paper-search-icon" aria-hidden="true" />
            <select id="paper-domain" value={filters.domain} onChange={(event) => applyNow('domain', event.target.value)}>
              <option value="">All categories</option>
              {categories.map((domain) => <option key={domain} value={domain}>{domain}</option>)}
            </select>
          </div>
          <div className="field paper-search-filter">
            <label htmlFor="paper-sort" className="sr-only">Sort</label>
            <SortAscending size={16} className="paper-search-icon" aria-hidden="true" />
            <select id="paper-sort" value={filters.sort} onChange={(event) => applyNow('sort', event.target.value)}>
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="title_asc">Title A-Z</option>
              <option value="title_desc">Title Z-A</option>
            </select>
          </div>
          <button className="btn btn-primary paper-search-go" type="submit"><MagnifyingGlass size={16} weight="bold" /> <span>Search</span></button>
        </div>
        {categoryError && <p className="field-error" role="status">Categories could not be loaded.</p>}
      </form>
      {user && !filtered && page === 1 && <Recommendations />}
      {filtered && <p className="muted-sm filter-note">Showing {[applied.domain && `category "${shortText(applied.domain)}"`, applied.tag && `tag "${shortText(applied.tag)}"`, applied.q && `"${shortText(applied.q)}"`, applied.author && `author "${shortText(applied.author)}"`].filter(Boolean).join(', ')}. <button type="button" className="link-btn" onClick={clearFilters}>Clear filters</button></p>}
      {filtered && <QueryTopics query={applied.q || applied.tag || applied.domain} />}
      {!filtered && page === 1 && <h2 className="section-title">All papers</h2>}
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && <p className="muted-sm" aria-live="polite">Loading papers…</p>}
      {(data?.items ?? []).length > 0 && <div className="paper-grid">
        {data.items.map((paper) => <PublishedPaperCard key={paper.id} paper={paper} />)}
      </div>}
      {!loading && !error && data?.total === 0 && <div className="panel empty"><h3>No papers found</h3><p>Try a different search or clear the filters.</p></div>}
      {!loading && data?.total > data?.limit && <div className="paper-pagination"><span className="muted-sm">{data.total} approved paper{data.total === 1 ? '' : 's'} · Page {data.page} of {Math.ceil(data.total / data.limit)}</span><div><button className="btn btn-ghost" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>Previous</button><button className="btn btn-ghost" onClick={() => setPage((current) => current + 1)} disabled={!data.hasMore}>Next</button></div></div>}
    </div>
  )
}

function PaperPdf({ paperId, label = 'View paper', title, filename }) {
  const [pdfUrl, setPdfUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl) }, [pdfUrl])
  const open = async () => {
    setLoading(true)
    setError('')
    try { setPdfUrl(URL.createObjectURL(await apiBlob(`/papers/${paperId}/pdf`))) }
    catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }
  return <>
    <button type="button" className="btn btn-secondary btn-sm" onClick={open} disabled={loading}><FilePdf size={16} /> {loading ? 'Opening…' : label}</button>
    {error && <span className="field-error" role="alert">{error}</span>}
    {pdfUrl && <PdfReader url={pdfUrl} title={title} filename={filename} onClose={() => setPdfUrl('')} />}
  </>
}

function PublishedPaperCard({ paper, onRemove }) {
  const authorNames = (paper.authors ?? []).map((author) => typeof author === 'string' ? author : author.name).filter(Boolean)
  const tags = paper.tags ?? []
  const hasSim = typeof paper.similarity === 'number' && Number.isFinite(paper.similarity)
  const simPct = hasSim ? Math.max(0, Math.min(100, paper.similarity)) : 0
  const simLabel = hasSim ? `${Math.round(simPct * 10) / 10}%` : ''
  const simTier = simPct >= 60 ? 'high' : simPct >= 30 ? 'medium' : 'low'

  return <article className={`panel paper-card ${hasSim ? 'paper-card-matched' : ''}`}>
    <div className="paper-card-meta">
      {paper.domain && <span className="paper-card-domain">{paper.domain}</span>}
      <time dateTime={paper.publication_date ?? paper.published_at ?? paper.created_at}>{(parseDate(paper.publication_date) ?? new Date(paper.published_at ?? paper.reviewed_at ?? paper.created_at)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</time>
      {hasSim && (
        <span className={`rec-sim-badge is-${simTier}`} title="TF-IDF cosine similarity to your research interests">
          {simLabel} match
        </span>
      )}
    </div>
    <h3><Link to={`/articles/${paper.id}`}>{paper.title}</Link></h3>
    {authorNames.length > 0 && <p className="paper-card-authors">{authorNames.join(', ')}</p>}
    <p className="paper-card-abstract">{paper.abstract}</p>
    {tags.length > 0 && <div className="paper-card-tags">{tags.slice(0, 3).map((tag) => <Link key={tag} to={`/articles?tag=${encodeURIComponent(tag)}`}>#{tag}</Link>)}{tags.length > 3 && <span>+{tags.length - 3}</span>}</div>}
    {hasSim ? (
      <div className="recommendation-sim">
        <div className="rec-sim-bar" aria-hidden="true">
          <span className={`is-${simTier}`} style={{ width: `${simPct}%` }} />
        </div>
        <span className="recommendation-sim-text"><strong>{simLabel} similarity</strong> based on your research interests</span>
      </div>
    ) : paper.matched_interests?.length > 0 && (
      <p className="recommendation-relevance">
        <strong>Match score: {paper.score}</strong>
        {' · '}
        {paper.matched_interests.map(({ interest, signals }) => (
          <span key={interest}>{interest} ({signals.map(({ field, points }) => `${field} +${points}`).join(', ')})</span>
        ))}
      </p>
    )}
    <div className="paper-card-foot">
      <Link className="btn btn-secondary btn-sm" to={`/articles/${paper.id}`}><FilePdf size={15} /> Read paper</Link>
      {paper.doi && <a className="btn btn-ghost btn-sm" href={`https://doi.org/${encodeURIComponent(paper.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''))}`} target="_blank" rel="noreferrer">DOI</a>}
      {onRemove && <button type="button" className="btn btn-ghost btn-sm paper-card-remove" onClick={() => onRemove(paper)} aria-label={`Remove ${paper.title} from saved`}><BookmarkSimple size={14} weight="fill" /> Remove</button>}
    </div>
  </article>
}

function AskAboutPaper({ paperId, isGuest }) {
  const navigate = useNavigate()
  const { openPaperChat } = useChat()
  const askToLogin = useLoginGate()
  const [state, setState] = useState({ busy: false, error: '' })
  const ask = async () => {
    if (isGuest) return askToLogin?.('ask')
    setState({ busy: true, error: '' })
    try {
      await openPaperChat(paperId)
      navigate('/messages?chat=ai')
    } catch (error) {
      setState({ busy: false, error: error.message })
    }
  }
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={ask} disabled={state.busy}>{state.busy ? 'Opening chat…' : 'Ask about this paper'}</button>
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
    </>
  )
}

export function PaperDetail({ user, onLogout }) {
  const { id } = useParams()
  const [result, setResult] = useState({ id: null, paper: null, error: '' })
  useEffect(() => {
    let active = true
    api(`/papers/${encodeURIComponent(id)}`)
      .then((paper) => {
        if (!active) return
        setResult({ id, paper, error: '' })
        recordView('paper', paper.id)
      })
      .catch((err) => { if (active) setResult({ id, paper: null, error: err.message }) })
    return () => { active = false }
  }, [id])

  const paper = result.id === id ? result.paper : null
  if (result.id === id && result.error) return <div className="page"><p className="alert" role="alert">{result.error}</p><Link to="/articles">Back to papers</Link></div>
  if (!paper) return <div className="page"><div className="panel empty" aria-busy="true">Loading paper…</div></div>
  const authors = (paper.authors ?? []).map((author) => typeof author === 'string' ? author : [author.name, author.affiliation].filter(Boolean).join(' · '))
  const mine = Boolean(user) && (String(paper.user_id) === String(user.id) || (paper.authors ?? []).some((author) => author?.user_id != null && String(author.user_id) === String(user.id)))
  return <div className="page">
    <PageHeader title={paper.title} sub={`${paper.domain} · Published ${formatDate(paper.publication_date ?? paper.published_at ?? paper.reviewed_at ?? paper.created_at)}`} />
    <article className="panel paper-detail">
      <h2>Authors</h2><p className="article-authors">{(paper.authors ?? []).map((author, i) => (
        <span key={i}>{i > 0 && ', '}{author.user_id ? <Link to={`/users/${author.user_id}`}>{authors[i]}</Link> : authors[i]}</span>
      ))}</p>
      <p className="muted-sm">Submitted by {paper.submitter_name}</p>
      {paper.reviewer_count > 0 && <p className="peer-reviewed"><SealCheck size={16} weight="fill" /> Peer reviewed by {paper.reviewer_count} reviewer{paper.reviewer_count === 1 ? '' : 's'}{paper.round > 1 ? ` over ${paper.round} rounds` : ''} <Stars value={paper.avg_rating} size={14} /></p>}
      {paper.doi && <p><strong>DOI:</strong> <a href={`https://doi.org/${encodeURIComponent(paper.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''))}`} target="_blank" rel="noreferrer">{paper.doi}</a></p>}
      <h2>Abstract</h2><p className="paper-detail-abstract">{paper.abstract}</p>
      {paper.tags?.length > 0 && <><h2>Keywords</h2><div className="tag-row">{paper.tags.map((tag) => <span key={tag} className="tag">{tag}</span>)}</div></>}
      <h2>Full paper</h2>
      <PdfAttachment paperId={paper.id} filename={paper.pdf_filename} size={paper.pdf_size} title={paper.title} />
      <div className="article-actions"><AskAboutPaper paperId={paper.id} isGuest={!user} /><Link className="btn btn-ghost btn-sm" to="/articles">Back to papers</Link>{user && !mine && <ReportPaper paperId={paper.id} />}</div>
    </article>
    <section className="panel paper-discussion" aria-label="Discussion">
      <h2>Discussion</h2>
      <PostActions post={paper} kind="paper" viewerId={user?.id ?? null} canModerate={Boolean(user && ['admin', 'moderator'].includes(user.role))} onLogout={onLogout}
        onUpdate={(updated) => setResult((current) => ({ ...current, paper: { ...current.paper, ...updated } }))} />
    </section>
    <RelatedPapers paperId={paper.id} />
  </div>
}

function EventCard({ event, onRegister }) {
  const startsAt = new Date(event.starts_at)
  const full = event.capacity !== null && event.registration_count >= event.capacity
  return (
    <article className="panel event">
      <div className="event-date">
        <b>{startsAt.toLocaleDateString(undefined, { day: '2-digit' })}</b>
        <span>{startsAt.toLocaleDateString(undefined, { month: 'short' })}</span>
      </div>
      <div className="event-body">
        <span className="tag">{event.kind}</span>
        <h3><Link to={`/events/${event.id}`}>{event.title}</Link></h3>
        <p className="muted-sm">
          <Clock size={14} /> {startsAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} <MapPin size={14} /> {event.location} <Users size={14} /> {event.registration_count} registered{event.capacity ? ` / ${event.capacity}` : ''}
        </p>
      </div>
      <button className={`btn ${event.registered ? 'btn-ghost' : 'btn-primary'}`} onClick={() => onRegister(event)} disabled={full && !event.registered}>
        {event.registered ? 'Cancel registration' : full ? 'Full' : 'Register'}
      </button>
    </article>
  )
}

const emptyEventForm = { title: '', description: '', kind: '', location: 'Online', startsAt: '', endsAt: '', capacity: '' }
const localDateTimeToIso = (value) => value ? new Date(value).toISOString() : ''

export function Events({ user }) {
  const [result, setResult] = useState({ key: '', items: [], total: 0, hasMore: false, error: '' })
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [form, setForm] = useState(emptyEventForm)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [creating, setCreating] = useState(false)
  const key = `${query}:${page}:${refresh}`
  useEffect(() => {
    let active = true
    api(`/events?q=${encodeURIComponent(query)}&page=${page}`)
      .then((data) => { if (active) setResult({ key, ...data, error: '' }) })
      .catch((err) => { if (active) setResult({ key, items: [], total: 0, hasMore: false, error: err.message }) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [key, query, page])
  const items = result.key === key ? result.items : []
  const isLoading = result.key !== key || loading
  const canCreate = ['author', 'moderator', 'admin'].includes(user?.role)
  const register = async (event) => {
    setError('')
    try { await api(`/events/${event.id}/registration`, { method: 'PUT', body: { registered: !event.registered } }); setRefresh((value) => value + 1) }
    catch (err) { setError(err.message) }
  }
  const create = async (submitEvent) => {
    submitEvent.preventDefault(); setSaving(true); setError('')
    try {
      await api('/events', { method: 'POST', body: { ...form, startsAt: localDateTimeToIso(form.startsAt), endsAt: localDateTimeToIso(form.endsAt), capacity: form.capacity || null } })
      setForm(emptyEventForm); setCreating(false); setPage(1); setRefresh((value) => value + 1)
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const data = result.key === key ? result : null
  return (
    <div className="page">
      <PageHeader title="Communities" sub="Workshops, talks and meetups from the research community.">
        {canCreate && !creating && <button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New event</button>}
      </PageHeader>
      <CommunityTabs />
      {error && <p className="alert" role="alert">{error}</p>}
      {canCreate && creating && <form className="panel form-panel event-create" onSubmit={create}><h2>New event</h2><div className="form-row">
        <div className="field"><label htmlFor="event-title">Title</label><input id="event-title" maxLength={200} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
        <div className="field"><label htmlFor="event-kind">Event type</label><input id="event-kind" maxLength={80} required value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} placeholder="Workshop, webinar…" /></div>
      </div><div className="field"><label htmlFor="event-description">Description</label><textarea id="event-description" maxLength={3000} rows={3} required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
      <div className="form-row form-row-3"><div className="field"><label htmlFor="event-location">Location or meeting link</label><input id="event-location" maxLength={200} required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div><div className="field"><label htmlFor="event-start">Starts</label><input id="event-start" type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></div><div className="field"><label htmlFor="event-end">Ends</label><input id="event-end" type="datetime-local" required value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></div></div>
      <div className="field"><label htmlFor="event-capacity">Capacity (optional)</label><input id="event-capacity" type="number" min="1" max="100000" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} placeholder="Unlimited" /></div><div className="form-actions"><button className="btn btn-primary" disabled={saving}>{saving ? 'Publishing…' : 'Publish event'}</button><button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>Cancel</button></div></form>}
      <div className="field event-search"><label htmlFor="event-search" className="sr-only">Search events</label><input id="event-search" maxLength={120} value={query} onChange={(e) => { setQuery(e.target.value); setPage(1) }} placeholder="Search events" /></div>
      {result.key === key && result.error && <p className="alert" role="alert">{result.error}</p>}
      {isLoading && <p className="muted-sm">Loading events…</p>}
      {items.length > 0 && <div className="stack stack-list">
        {items.map((event) => <EventCard key={event.id} event={event} onRegister={register} />)}
      </div>}
      {!isLoading && data?.total === 0 && <div className="panel empty"><h3>{query ? 'No events match your search' : 'No upcoming events'}</h3></div>}
      {!isLoading && data?.total > data?.limit && <div className="paper-pagination"><span className="muted-sm">{data.total} upcoming event{data.total === 1 ? '' : 's'} · Page {page} of {Math.ceil(data.total / data.limit)}</span><div><button className="btn btn-ghost" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}>Previous</button><button className="btn btn-ghost" onClick={() => setPage((value) => value + 1)} disabled={!data.hasMore}>Next</button></div></div>}
    </div>
  )
}

export function EventDetail({ user }) {
  const { id } = useParams()
  const [event, setEvent] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const load = async () => {
    try { setEvent(await api(`/events/${id}`)); setError('') }
    catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }
  useEffect(() => {
    let active = true
    api(`/events/${id}`).then((data) => { if (active) { setEvent(data); setError('') } })
      .catch((err) => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id])
  const update = async (submitEvent) => {
    submitEvent.preventDefault(); setSaving(true)
    try {
      const updated = await api(`/events/${id}`, { method: 'PATCH', body: { title: event.title, description: event.description, kind: event.kind, location: event.location, startsAt: localDateTimeToIso(event.starts_at), endsAt: localDateTimeToIso(event.ends_at), capacity: event.capacity } })
      setEvent({ ...event, ...updated }); setEditing(false)
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const toggleRegistration = async () => {
    setSaving(true)
    try { await api(`/events/${id}/registration`, { method: 'PUT', body: { registered: !event.registered } }); await load() }
    catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const cancel = async () => {
    if (!(await askConfirm({ title: `Cancel “${event.title}”?`, message: 'Registrations will remain recorded.', confirmText: 'Cancel event', cancelText: 'Keep event' }))) return
    try { await api(`/events/${id}/cancel`, { method: 'PATCH' }); await load() }
    catch (err) { setError(err.message) }
  }
  if (loading) return <div className="page"><div className="panel empty" aria-busy="true">Loading event…</div></div>
  if (!event) return <div className="page"><p className="alert" role="alert">{error || 'Event not found'}</p><Link to="/events">Back to events</Link></div>
  const canManage = event.can_manage && ['author', 'moderator', 'admin'].includes(user?.role)
  const full = event.capacity !== null && event.registration_count >= event.capacity
  return <div className="page"><PageHeader title={event.title} sub={`${event.kind} · ${event.status}`} />{error && <p className="alert" role="alert">{error}</p>}
    <article className="panel event-detail"><p>{event.description}</p><dl><dt>Starts</dt><dd>{new Date(event.starts_at).toLocaleString()}</dd><dt>Ends</dt><dd>{new Date(event.ends_at).toLocaleString()}</dd><dt>Location</dt><dd>{event.location}</dd><dt>Organizer</dt><dd>{event.creator_name}</dd><dt>Registrations</dt><dd>{event.registration_count}{event.capacity ? ` / ${event.capacity}` : ''}</dd></dl>
      {event.status === 'cancelled' && <p className="alert">This event has been cancelled.</p>}
      <div className="article-actions">{event.status === 'published' && new Date(event.starts_at) > new Date() && <button className={`btn ${event.registered ? 'btn-ghost' : 'btn-primary'}`} onClick={toggleRegistration} disabled={saving || (full && !event.registered)}>{event.registered ? 'Cancel registration' : full ? 'Event full' : 'Register'}</button>}{canManage && event.status === 'published' && <><button className="btn btn-ghost" onClick={() => setEditing(!editing)}>{editing ? 'Stop editing' : 'Edit event'}</button><button className="btn btn-ghost btn-danger" onClick={cancel}>Cancel event</button></>}</div>
      {editing && canManage && <form className="community-edit" onSubmit={update}><label>Title<input maxLength={200} required value={event.title} onChange={(e) => setEvent({ ...event, title: e.target.value })} /></label><label>Description<textarea maxLength={3000} required value={event.description} onChange={(e) => setEvent({ ...event, description: e.target.value })} /></label><label>Event type<input maxLength={80} required value={event.kind} onChange={(e) => setEvent({ ...event, kind: e.target.value })} /></label><label>Location<input maxLength={200} required value={event.location} onChange={(e) => setEvent({ ...event, location: e.target.value })} /></label><label>Starts<input type="datetime-local" required value={new Date(new Date(event.starts_at).getTime() - new Date(event.starts_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onChange={(e) => setEvent({ ...event, starts_at: localDateTimeToIso(e.target.value) })} /></label><label>Ends<input type="datetime-local" required value={new Date(new Date(event.ends_at).getTime() - new Date(event.ends_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onChange={(e) => setEvent({ ...event, ends_at: localDateTimeToIso(e.target.value) })} /></label><label>Capacity<input type="number" min="1" max="100000" value={event.capacity ?? ''} onChange={(e) => setEvent({ ...event, capacity: e.target.value || null })} /></label><button className="btn btn-primary" disabled={saving}>Save event</button></form>}
    </article><Link to="/events">Back to events</Link>
  </div>
}

// Messages: chats with people, plus "Paper chat" (the AI research assistant) pinned at the top of the list.
// /messages?chat=ai opens Paper chat.
export function Messages({ user }) {
  const [convos, setConvos] = useState([])
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const activeId = searchParams.get('conversation') ?? ''
  const aiOpen = searchParams.get('chat') === 'ai'
  const inThread = Boolean(activeId) || aiOpen
  const { sessions: aiSessions } = useChat()
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [unreadRefresh, setUnreadRefresh] = useState(0)
  const threadRef = useRef(null)
  const active = convos.find((c) => String(c.id) === String(activeId))
  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight
  }, [messages.length, activeId])
  const matchingUsers = query.trim() ? users.filter((person) => String(person.id) !== String(user.id)) : []
  const refreshConversations = async () => {
    const result = await api('/messages/conversations')
    setConvos(result)
  }
  useEffect(() => {
    let mounted = true
    const loadConversations = () => api('/messages/conversations').then((result) => { if (mounted) setConvos(result) })
      .catch((err) => { if (mounted) setError(err.message) })
      .finally(() => { if (mounted) setLoading(false) })
    loadConversations()
    const interval = setInterval(loadConversations, 15000)
    return () => { mounted = false; clearInterval(interval) }
  }, [unreadRefresh])
  useEffect(() => {
    if (!query.trim()) return undefined
    let activeRequest = true
    const timer = setTimeout(() => api(`/users/search?q=${encodeURIComponent(query)}`)
      .then((result) => { if (activeRequest) setUsers(result) })
      .catch((err) => { if (activeRequest) setError(err.message) }), 250)
    return () => { activeRequest = false; clearTimeout(timer) }
  }, [query])
  useEffect(() => {
    if (!activeId) return undefined
    let activeRequest = true
    let latestMessageId = null
    const fetchMessages = () => api(`/messages/conversations/${activeId}/messages`)
      .then((result) => {
        if (!activeRequest) return
        setMessages(result.items)
        const latest = result.items.at(-1)?.id ?? null
        if (latest !== latestMessageId) {
          latestMessageId = latest
          setUnreadRefresh((value) => value + 1)
          window.dispatchEvent(new Event('snarp:unread-changed'))
        }
      })
      .catch((err) => { if (activeRequest) setError(err.message) })
    fetchMessages()
    const interval = setInterval(fetchMessages, 5000)
    return () => { activeRequest = false; clearInterval(interval) }
  }, [activeId])
  const go = (next) => {
    setError('')
    setSearchParams(next, inThread ? { replace: true, state: location.state } : { state: { fromList: true } })
  }
  const open = (id) => go({ conversation: String(id) })
  const openAi = () => go({ chat: 'ai' })
  const back = () => {
    if (location.state?.fromList) navigate(-1)
    else setSearchParams({}, { replace: true })
  }
  const startConversation = async (person) => {
    try {
      const result = await api('/messages/conversations', { method: 'POST', body: { userId: person.id } })
      setQuery(''); setUsers([]); await refreshConversations(); open(result.id)
    } catch (err) { setError(err.message) }
  }
  const send = async (e) => {
    e.preventDefault()
    if (!draft.trim() || !activeId || sending) return
    setSending(true); setError('')
    try {
      const message = await api(`/messages/conversations/${activeId}/messages`, { method: 'POST', body: { body: draft } })
      setMessages((current) => [...current, message]); setDraft(''); await refreshConversations()
    } catch (err) { setError(err.message) }
    finally { setSending(false) }
  }

  return (
    <div className={`page page-wide messages-page ${inThread ? 'in-thread' : ''}`}>
      <PageHeader title="Messages" sub="Chat with other researchers, or ask Paper chat (AI) about any paper." />
      {error && <p className="alert" role="alert">{error}</p>}
      <div className={`panel inbox ${inThread ? 'is-thread' : 'is-list'}`}>
        <aside className="inbox-sidebar"><div className="inbox-compose"><label htmlFor="message-user-search" className="sr-only">New message</label><input id="message-user-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="New message: search people" />{matchingUsers.length > 0 && <ul className="message-user-results">{matchingUsers.map((person) => <li key={person.id}><button onClick={() => startConversation(person)}><Avatar name={person.name} src={person.avatar_url} size="sm" /><span>{person.name}<small>{person.institution || person.department || person.role}</small></span></button></li>)}</ul>}</div>
        <div className="inbox-ai">
          <button className={`inbox-item ${aiOpen ? 'active' : ''}`} onClick={openAi} aria-current={aiOpen ? 'true' : undefined}>
            <AiMark size={40} />
            <span className="inbox-text">
              <strong>Paper chat <span className="pchat-ai-tag">AI</span></strong>
              <small>{aiSessions[0]?.title ? `Last chat: ${aiSessions[0].title}` : 'Ask the AI about any paper'}</small>
            </span>
          </button>
        </div>
        <ul className="inbox-list">
          {convos.map((c) => (
            <li key={c.id}>
              <button className={`inbox-item ${String(c.id) === String(activeId) ? 'active' : ''}`} onClick={() => open(c.id)}>
                <Avatar name={c.name} src={c.avatar_url} />
                <span className="inbox-text">
                  <strong>{c.name}</strong>
                  <small>{c.last_message ? messagePreview(c.last_message) : 'Start a conversation'}</small>
                </span>
                {c.unread_count > 0 && <span className="nav-badge">{c.unread_count}</span>}
              </button>
            </li>
          ))}
        </ul>{loading && <p className="muted-sm">Loading conversations…</p>}{!loading && convos.length === 0 && <p className="muted-sm inbox-empty">No conversations yet.</p>}</aside>
        {aiOpen ? <PaperChatThread onBack={back} /> : <section className="thread">
          {active ? <><header className="thread-head">
            <button type="button" className="icon-btn thread-back" onClick={back} aria-label="Back to all messages" title="Back"><ArrowLeft size={20} /></button>
            <Link className="thread-person" to={`/users/${active.other_user_id}`}>
              <Avatar name={active.name} src={active.avatar_url} size="sm" /><strong>{active.name}</strong>
            </Link>
          </header>
          <div className="thread-body" ref={threadRef}>
            {messages.map((message) => {
              const reelId = sharedReelId(message.body)
              return (
                <div key={message.id} className={`bubble ${String(message.sender_id) === String(user.id) ? 'mine' : ''} ${reelId ? 'bubble-reel' : ''}`}>
                  {reelId ? <ReelShareCard id={reelId} /> : <p><Linkify text={message.body} /></p>}
                  <time>{new Date(message.created_at).toLocaleString()}</time>
                </div>
              )
            })}
          </div>
          <form className="thread-input" onSubmit={send}>
            <input maxLength={5000} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Message ${active.name}`} aria-label="Message" />
            <button className="btn btn-primary" disabled={!draft.trim() || sending} aria-label="Send"><PaperPlaneRight size={18} /></button>
          </form></> : <div className="thread-empty"><ChatCircle size={24} /><p>Select a conversation</p></div>}
        </section>}
      </div>
    </div>
  )
}

export function Notifications({ user }) {
  const [filter, setFilter] = useState('all')
  const [state, setState] = useState({ items: [], page: 0, hasMore: false, loading: true, error: '' })
  const [unreadTotal, setUnreadTotal] = useState(0)

  const load = useCallback(async (page, replace) => {
    setState((current) => ({ ...current, loading: true, error: '' }))
    try {
      const result = await api(`/notifications?filter=${filter}&page=${page}&limit=30`)
      setState((current) => ({ items: replace ? result.items : [...current.items, ...result.items], page, hasMore: result.hasMore, loading: false, error: '' }))
    } catch (err) {
      setState((current) => ({ ...current, loading: false, error: err.message }))
    }
  }, [filter])

  useEffect(() => { load(1, true) }, [load])

  useEffect(() => {
    const refresh = () => api('/notifications/unread-count').then((counts) => setUnreadTotal(counts.notifications)).catch(() => {})
    refresh()
    window.addEventListener('snarp:unread-changed', refresh)
    return () => window.removeEventListener('snarp:unread-changed', refresh)
  }, [])

  const markRead = async (item) => {
    try {
      const readAt = await markNotificationRead(api, item)
      setState((current) => ({ ...current, items: current.items.map((n) => (n.id === item.id ? { ...n, read_at: readAt } : n)) }))
    } catch (err) { setState((current) => ({ ...current, error: err.message })) }
  }
  const markAllRead = async () => {
    try {
      await api('/notifications/read-all', { method: 'PUT' })
      const now = new Date().toISOString()
      setState((current) => ({ ...current, items: filter === 'unread' ? [] : current.items.map((n) => ({ ...n, read_at: n.read_at ?? now })) }))
      window.dispatchEvent(new Event('snarp:unread-changed'))
    } catch (err) { setState((current) => ({ ...current, error: err.message })) }
  }

  const groups = []
  for (const item of state.items) {
    const day = notificationDay(item.created_at)
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] })
    groups.at(-1).items.push(item)
  }
  const emptyText = filter === 'unread' ? 'You are all caught up.' : filter === 'all' ? 'No notifications yet.' : 'Nothing here yet.'

  return (
    <div className="page notif-page">
      <header className="notif-page-head">
        <div>
          <h1>Notifications</h1>
          <p>{unreadTotal > 0 ? `${unreadTotal} unread` : 'All caught up'}</p>
        </div>
        <div className="notif-page-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={markAllRead} disabled={unreadTotal === 0}><Checks size={16} /> Mark all as read</button>
          <Link className="icon-btn" to="/settings?tab=notifications" aria-label="Notification settings" title="Notification settings"><GearSix size={18} /></Link>
        </div>
      </header>
      <div className="notif-filters" role="tablist" aria-label="Filter notifications">
        {NOTIFICATION_FILTERS.map((option) => (
          <button key={option.key} type="button" role="tab" aria-selected={filter === option.key} className={filter === option.key ? 'is-active' : ''} onClick={() => setFilter(option.key)}>
            {option.label}{option.key === 'unread' && unreadTotal > 0 && <span className="notif-filter-count">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
          </button>
        ))}
      </div>
      {state.error && <p className="alert" role="alert">{state.error}</p>}
      {state.items.length === 0 && !state.loading ? (
        <div className="panel notif-empty">
          <span aria-hidden="true"><Bell size={26} /></span>
          <p>{emptyText}</p>
        </div>
      ) : (
        <div className="panel notif-card">
          {groups.map((group) => (
            <section key={group.day} className="notif-group" aria-label={group.day}>
              <h2>{group.day}</h2>
              <ul className="notif-rows">
                {group.items.map((item) => <NotificationItem key={item.id} item={item} userId={user.id} onOpen={markRead} onMarkRead={markRead} />)}
              </ul>
            </section>
          ))}
          {state.loading && <p className="notif-loading">Loading…</p>}
          {state.hasMore && !state.loading && (
            <button type="button" className="notif-more" onClick={() => load(state.page + 1, false)}>Show older notifications</button>
          )}
        </div>
      )}
    </div>
  )
}

const EMPTY_CITE = { authors: '', year: '', title: '', journal: '', volume: '', issue: '', pages: '', doi: '' }

export function Tools() {
  const [m, setM] = useState(EMPTY_CITE)
  const set = (e) => setM({ ...m, [e.target.name]: e.target.value })
  const filled = Object.values(m).some(Boolean)
  const field = (name, label, props = {}) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} value={m[name]} onChange={set} {...props} />
    </div>
  )
  return (
    <div className="page">
      <PageHeader title="Communities" sub="Build APA and BibTeX citations to share in discussions. Fields you leave empty are left out." />
      <CommunityTabs />
      <div className="panel form-panel">
        {field('authors', 'Authors', { placeholder: 'Iyer, R.; Nair, S.' })}
        {field('title', 'Title')}
        <div className="form-row">
          {field('journal', 'Journal or venue')}
          {field('year', 'Year', { inputMode: 'numeric' })}
        </div>
        <div className="form-row form-row-3">
          {field('volume', 'Volume')}
          {field('issue', 'Issue')}
          {field('pages', 'Pages', { placeholder: '45-61' })}
        </div>
        {field('doi', 'DOI', { placeholder: '10.1000/xyz123' })}
      </div>
      {filled && (
        <div className="stack">
          {[['APA', apa(m)], ['BibTeX', bibtex(m)]].map(([label, text]) => (
            <div key={label} className="panel cite-out">
              <div className="rail-head">
                <h3>{label}</h3>
                <CopyButton text={text} />
              </div>
              <pre>{text}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const MAX_PDF_BYTES = 10 * 1024 * 1024
const makeInitialPaperForm = (user) => ({
  title: '',
  abstract: '',
  doi: '',
  domain: '',
  publicationDate: '',
  tags: '',
  authors: [{ user_id: user?.id, name: user?.name ?? '', affiliation: user?.institution ?? '', avatar_url: user?.avatar_url ?? null }],
  additionalNotes: '',
})
const COMMON_DOMAINS = ['Artificial Intelligence', 'Computer Science', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Medicine & Health', 'Engineering', 'Environmental Science', 'Economics & Business', 'Education', 'Psychology', 'Social Sciences']
const splitTags = (value) => [...new Set(value.split(',').map((tag) => tag.trim()).filter(Boolean))]
const sameText = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
const SUBMIT_STEPS = [
  { title: 'Upload paper', hint: 'PDF and smart fill', fields: ['pdf'] },
  { title: 'Paper details', hint: 'Title, abstract, domain', fields: ['title', 'abstract', 'domain', 'doi', 'publicationDate', 'tags'] },
  { title: 'Authors & submit', hint: 'Co-authors, notes, review', fields: ['authors', 'additionalNotes'] },
]
const DOI_PATTERN = /^10\.\d{4,9}\/[^\s<>]+$/i
const cleanDoi = (value) => value.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '')

function formatFileSize(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function PdfSuggestion({ value, onUse, label = value }) {
  if (!value) return null
  return (
    <p className="pdf-suggestion">
      <MagicWand size={14} />
      <span>From PDF: <q>{label.length > 160 ? `${label.slice(0, 160)}…` : label}</q></span>
      <button type="button" className="link-btn" onClick={onUse}>Use this</button>
    </p>
  )
}

const FromPdf = () => <span className="from-pdf"><MagicWand size={12} /> From PDF</span>
const nameKey = (name) => name.trim().toLowerCase().replace(/\s+/g, ' ')

function FriendPicker({ friends, excluded, onPick, onClose }) {
  const [query, setQuery] = useState('')
  const inputRef = useRef(null)
  useEffect(() => { inputRef.current?.focus() }, [])
  const available = friends.filter((f) => !excluded.has(String(f.id)))
  const shown = available.filter((f) => !query.trim() || f.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <div className="friend-picker" role="dialog" aria-label="Add a co-author">
      <div className="friend-picker-head">
        <MagnifyingGlass size={16} />
        <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your friends"
          onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter') { e.preventDefault(); if (shown[0]) onPick(shown[0]) } }} />
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={16} /></button>
      </div>
      {shown.length > 0 ? (
        <ul className="friend-list">
          {shown.map((friend) => (
            <li key={friend.id}>
              <button type="button" onClick={() => onPick(friend)}>
                <Avatar name={friend.name} src={friend.avatar_url} size="sm" />
                <span><strong>{friend.name}</strong>{friend.institution && <small>{friend.institution}</small>}</span>
                <Plus size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="friend-empty">
          {friends.length === 0
            ? <><strong>No friends yet</strong><p>Co-authors must be your friends on SNARP: people you follow who follow you back. Follow your collaborators and ask them to follow you.</p><Link to="/search" className="btn btn-secondary btn-sm">Find researchers</Link></>
            : available.length === 0 ? <p>All your friends are already authors.</p> : <p>No friend matches &ldquo;{query}&rdquo;.</p>}
        </div>
      )}
    </div>
  )
}

function AuthorGate({ user, onUserUpdate }) {
  const [state, setState] = useState({ saving: false, error: '' })
  const become = async () => {
    setState({ saving: true, error: '' })
    try {
      const { role } = await api('/auth/me/role', { method: 'PUT', body: { role: 'author' } })
      onUserUpdate?.({ ...user, role })
    } catch (err) {
      setState({ saving: false, error: err.message })
    }
  }
  const member = user.role === 'user'
  return (
    <div className="page">
      <PageHeader title="Submit paper" />
      <section className="panel author-gate">
        <span className="author-gate-icon"><PenNib size={28} weight="duotone" /></span>
        <h2>{member ? 'Become an Author to submit papers' : 'Paper submission is for Author accounts'}</h2>
        <p>{member
          ? 'Your account is a Member account. Authors can submit research papers for peer review and review other researchers\' papers. You can switch back to Member any time in Settings.'
          : 'Your account is a Moderator account, which verifies papers submitted by others. Use an Author account to submit your own.'}</p>
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        <div className="submit-actions">
          {member && <button type="button" className="btn btn-primary" onClick={become} disabled={state.saving}>{state.saving ? 'Switching…' : 'Switch to Author'}</button>}
          <Link to="/settings" className="btn btn-ghost">Account settings</Link>
        </div>
      </section>
    </div>
  )
}

export function Submit({ user, onUserUpdate }) {
  if (!['author', 'admin'].includes(user.role)) return <AuthorGate user={user} onUserUpdate={onUserUpdate} />
  return <SubmitWizard user={user} />
}

function SubmitWizard({ user }) {
  const [step, setStep] = useState(0)
  const [form, setForm] = useState(() => makeInitialPaperForm(user))
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [duplicateError, setDuplicateError] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [analysis, setAnalysis] = useState({ status: 'idle', error: '', result: null, filled: [], snapshot: null, missing: [] })
  const [fromPdf, setFromPdf] = useState({})
  const [categories, setCategories] = useState([])
  const [friends, setFriends] = useState(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const fileInputRef = useRef(null)
  const requestKeyRef = useRef(null)
  const topRef = useRef(null)
  const cardRef = useRef(null)

  useEffect(() => { api('/papers/categories').then(setCategories).catch(() => {}) }, [])
  useEffect(() => { api('/users/friends').then(setFriends).catch(() => setFriends([])) }, [])
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const touch = (name) => {
    setErrors((current) => ({ ...current, [name]: undefined }))
    setFromPdf((current) => ({ ...current, [name]: false }))
    setServerError('')
    setDuplicateError(false)
    requestKeyRef.current = null
  }
  const update = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }))
    touch(name)
  }
  const addCoauthor = (friend) => {
    setForm((current) => ({
      ...current,
      authors: [...current.authors, { user_id: friend.id, name: friend.name, affiliation: friend.institution ?? '', avatar_url: friend.avatar_url }],
    }))
    touch('authors')
    setPickerOpen(false)
  }
  const setAuthor = (index, name, value) => {
    setForm((current) => ({
      ...current,
      authors: current.authors.map((author, i) => i === index ? { ...author, [name]: value } : author),
    }))
    touch('authors')
    setDuplicateError(false)
  }

  const chooseFile = (nextFile) => {
    if (!nextFile) return
    setFile(nextFile)
    setPreviewUrl('')
    setAnalysis({ status: 'idle', error: '', result: null, filled: [], snapshot: null, missing: [] })
    setErrors((current) => ({ ...current, pdf: undefined }))
    setServerError('')
    setDuplicateError(false)
    requestKeyRef.current = null
    if (nextFile.size > MAX_PDF_BYTES) {
      setErrors((current) => ({ ...current, pdf: 'PDF must be 10 MB or smaller' }))
    } else if (!/\.pdf$/i.test(nextFile.name) && nextFile.type !== 'application/pdf') {
      setErrors((current) => ({ ...current, pdf: 'Choose a PDF file' }))
    }
  }

  const removeFile = () => {
    setFile(null)
    setPreviewUrl('')
    setAnalysis({ status: 'idle', error: '', result: null, filled: [], snapshot: null, missing: [] })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const onDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    chooseFile(event.dataTransfer.files?.[0] ?? null)
  }

  const togglePreview = () => setPreviewUrl((current) => (current ? '' : URL.createObjectURL(file)))

  const suggest = async () => {
    if (!file || errors.pdf) return false
    setAnalysis((current) => ({ ...current, status: 'loading', error: '' }))
    const body = new FormData()
    body.append('pdf', file)
    try {
      const result = await api('/papers/analyze', { method: 'POST', body })
      const snapshot = form
      const next = { ...form }
      const filled = []
      const marks = {}
      const fill = (name, value) => { next[name] = value; filled.push(name); marks[name] = true }
      for (const name of ['title', 'abstract', 'doi', 'domain']) {
        if (result[name] && !form[name].trim()) fill(name, result[name])
      }
      if (result.notes && !form.additionalNotes.trim()) fill('additionalNotes', result.notes)
      if (result.tags.length && !form.tags.trim()) fill('tags', result.tags.slice(0, 8).join(', '))
      if (result.sources?.authors === 'text') {
        const byName = new Map((friends ?? []).map((f) => [nameKey(f.name), f]))
        const present = new Set(form.authors.map((a) => String(a.user_id)))
        const added = []
        let authors = [...form.authors]
        for (const pdfAuthor of result.authors) {
          if (sameText(pdfAuthor.name, user?.name ?? '') && !authors[0].affiliation.trim() && pdfAuthor.affiliation) {
            authors = [{ ...authors[0], affiliation: pdfAuthor.affiliation }, ...authors.slice(1)]
          }
          const friend = byName.get(nameKey(pdfAuthor.name))
          if (friend && !present.has(String(friend.id))) {
            present.add(String(friend.id))
            added.push({ user_id: friend.id, name: friend.name, affiliation: pdfAuthor.affiliation || friend.institution || '', avatar_url: friend.avatar_url })
          }
        }
        if (added.length || authors[0] !== form.authors[0]) fill('authors', [...authors, ...added])
      }
      const missing = [['title', 'title'], ['abstract', 'abstract'], ['domain', 'research domain']]
        .filter(([key]) => !next[key].trim()).map(([, label]) => label)
      setForm(next)
      setFromPdf(marks)
      setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !filled.includes(key))))
      setAnalysis({ status: 'done', error: '', result, filled, snapshot, missing })
      return true
    } catch (err) {
      const message = err.status === 404 ? 'PDF suggestions are not available on this server yet. Restart the backend and try again, or fill in the details by hand.' : err.message
      setAnalysis({ status: 'error', error: message, result: null, filled: [], snapshot: null, missing: [] })
      return false
    }
  }

  const undoSuggestions = () => {
    if (analysis.snapshot) setForm(analysis.snapshot)
    setFromPdf({})
    setAnalysis((current) => ({ ...current, filled: [], snapshot: null, missing: [] }))
  }

  const applySuggestion = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
    setFromPdf((current) => ({ ...current, [name]: true }))
  }

  const addTag = (tag) => {
    const tags = splitTags(form.tags)
    if (tags.some((t) => sameText(t, tag)) || tags.length >= 20) return
    update('tags', [...tags, tag].join(', '))
  }
  const removeTag = (tag) => update('tags', splitTags(form.tags).filter((t) => t !== tag).join(', '))

  const fieldProblems = (fields) => {
    const found = {}
    const want = (name) => fields.includes(name)
    if (want('pdf')) {
      if (!file) found.pdf = 'Choose your paper PDF to continue'
      else if (file.size > MAX_PDF_BYTES) found.pdf = 'PDF must be 10 MB or smaller'
      else if (errors.pdf) found.pdf = errors.pdf
    }
    if (want('title')) {
      if (!form.title.trim()) found.title = 'Enter the paper title'
      else if (form.title.trim().length > 300) found.title = 'Title must be 300 characters or fewer'
    }
    if (want('abstract')) {
      if (!form.abstract.trim()) found.abstract = 'Enter the abstract'
      else if (form.abstract.trim().length > 20000) found.abstract = 'Abstract must be 20,000 characters or fewer'
    }
    if (want('domain') && !form.domain.trim()) found.domain = 'Enter a research domain or category'
    if (want('doi') && form.doi.trim() && !DOI_PATTERN.test(cleanDoi(form.doi))) found.doi = 'Enter a valid DOI, such as 10.1000/example'
    if (want('publicationDate') && form.publicationDate) {
      const date = new Date(`${form.publicationDate}T00:00:00Z`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(form.publicationDate) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== form.publicationDate) {
        found.publicationDate = 'Enter a valid publication date'
      } else if (date > new Date()) found.publicationDate = 'The publication date cannot be in the future'
    }
    if (want('tags')) {
      const tags = splitTags(form.tags)
      if (tags.length > 20 || tags.some((tag) => tag.length > 40)) found.tags = 'Use up to 20 keywords, each 40 characters or fewer'
    }
    if (want('authors') && String(form.authors[0]?.user_id) !== String(user?.id)) found.authors = 'You must be the first author'
    if (want('additionalNotes') && form.additionalNotes.length > 5000) found.additionalNotes = 'Notes must be 5,000 characters or fewer'
    return found
  }
  const stepProblems = SUBMIT_STEPS.map((s) => fieldProblems(s.fields))
  const stepComplete = stepProblems.map((p) => Object.keys(p).length === 0)

  const showStep = (index, focusField) => {
    setStep(index)
    setPickerOpen(false)
    requestAnimationFrame(() => {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      const target = focusField ? cardRef.current?.querySelector(`[data-field="${focusField}"]`) : null
      target?.querySelector('input:not([type=file]), textarea, label.dropzone')?.focus({ preventScroll: true })
    })
  }

  const goTo = (index) => {
    if (index <= step) return showStep(index)
    for (let i = step; i < index; i++) {
      const problems = stepProblems[i]
      const first = SUBMIT_STEPS[i].fields.find((f) => problems[f])
      if (first) {
        setErrors((current) => ({ ...current, ...problems }))
        return showStep(i, first)
      }
    }
    showStep(index)
  }

  const continueFromUpload = async () => {
    if (!file) return goTo(1)
    if (analysis.status === 'idle' && !errors.pdf) {
      const ok = await suggest()
      if (!ok) return
    }
    goTo(1)
  }

  const submit = async (event) => {
    event.preventDefault()
    if (step < SUBMIT_STEPS.length - 1) return step === 0 ? continueFromUpload() : goTo(step + 1)
    setServerError('')
    const firstBad = stepComplete.findIndex((ok) => !ok)
    if (firstBad >= 0) {
      const problems = stepProblems[firstBad]
      setErrors((current) => ({ ...current, ...problems }))
      return showStep(firstBad, SUBMIT_STEPS[firstBad].fields.find((f) => problems[f]))
    }
    const signature = new Uint8Array(await file.slice(0, 5).arrayBuffer())
    if (String.fromCharCode(...signature) !== '%PDF-') {
      setErrors((current) => ({ ...current, pdf: 'The selected file is not a valid PDF' }))
      return showStep(0, 'pdf')
    }

    const authors = form.authors.map(({ user_id: userId, name, affiliation }) => ({ user_id: userId, name: name.trim(), affiliation: affiliation.trim() }))
    const body = new FormData()
    body.append('title', form.title.trim())
    body.append('abstract', form.abstract.trim())
    body.append('doi', form.doi.trim())
    body.append('domain', form.domain.trim())
    body.append('publicationDate', form.publicationDate)
    body.append('tags', JSON.stringify(splitTags(form.tags)))
    body.append('authors', JSON.stringify(authors))
    body.append('additionalNotes', form.additionalNotes.trim())
    body.append('pdf', file)

    setSubmitting(true)
    try {
      requestKeyRef.current ??= window.crypto.randomUUID()
      const result = await api('/papers/submit', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': requestKeyRef.current },
      })
      setSubmitted(result)
      setForm(makeInitialPaperForm(user))
      setFile(null)
      setPreviewUrl('')
      setFromPdf({})
      setStep(0)
      setAnalysis({ status: 'idle', error: '', result: null, filled: [], snapshot: null, missing: [] })
      requestKeyRef.current = null
      window.scrollTo({ top: 0 })
    } catch (error) {
      if (error.status === 409 && error.code === 'DUPLICATE_PAPER') {
        setDuplicateError(true)
      } else if (error.field) {
        setErrors((current) => ({ ...current, [error.field]: error.message }))
        const owner = SUBMIT_STEPS.findIndex((s) => s.fields.includes(error.field))
        if (owner >= 0) showStep(owner, error.field)
      } else {
        setServerError(error.message)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const startAnother = () => {
    setSubmitted(null)
    setErrors({})
    setServerError('')
    setDuplicateError(false)
  }

  const suggestion = analysis.result
  const currentTags = splitTags(form.tags)
  const extraTags = (suggestion?.tags ?? []).filter((tag) => !currentTags.some((t) => sameText(t, tag)))
  const domainOptions = [...new Set([...categories, ...COMMON_DOMAINS])]
  const abstractWords = form.abstract.trim() ? form.abstract.trim().split(/\s+/).length : 0
  const authorIds = new Set(form.authors.map((a) => String(a.user_id)))
  const availableFriends = (friends ?? []).filter((f) => !authorIds.has(String(f.id))).length
  const friendNames = new Set((friends ?? []).map((f) => nameKey(f.name)))
  const pdfOthers = (suggestion?.sources?.authors === 'text' ? suggestion.authors : [])
    .filter((a) => !sameText(a.name, user?.name ?? '') && !form.authors.some((x) => sameText(x.name, a.name)))
  const FOUND = [['title', 'Title'], ['abstract', 'Abstract'], ['domain', 'Research domain'], ['doi', 'DOI'], ['tags', 'Keywords'], ['authors', 'Co-authors'], ['notes', 'Notes for reviewers']]
  const foundValue = (key) => (key === 'tags' ? suggestion?.tags?.length : key === 'authors' ? suggestion?.authors?.length && suggestion.sources?.authors === 'text' : suggestion?.[key])

  if (submitted) {
    return (
      <div className="page">
        <PageHeader title="Submit paper" />
        <section className="panel submit-success" role="status">
          <CheckCircle size={40} weight="duotone" className="submit-success-icon" />
          <h2>Paper submitted</h2>
          <p>{submitted.status === 'coauthor_check'
            ? <>&ldquo;{submitted.title}&rdquo; is waiting for your co-authors to check and approve the PDF. It goes to peer review automatically once they all approve.</>
            : <>&ldquo;{submitted.title}&rdquo; is now waiting for peer review. Reviewers&apos; feedback will appear under My papers.</>}</p>
          <p className="muted-sm">Submission #{submitted.id} · {new Date(submitted.submittedAt).toLocaleString()}</p>
          <div className="submit-actions">
            <Link to={`/my-submissions/${submitted.id}`} className="btn btn-primary">Track this submission</Link>
            <button type="button" className="btn btn-ghost" onClick={startAnother}>Submit another paper</button>
          </div>
        </section>
      </div>
    )
  }

  const pdfPreview = previewUrl && (
    <section className="panel wizard-preview">
      <div className="wizard-preview-head"><span><FilePdf size={16} /> {file?.name}</span><button type="button" className="btn btn-ghost btn-sm" onClick={togglePreview}>Hide</button></div>
      <iframe title="Preview of the selected PDF" src={previewUrl} />
    </section>
  )

  return (
    <div className="page page-wide" ref={topRef}>
      <PageHeader title="Submit paper" sub="Three quick steps: upload your PDF, check the details, add your co-authors." />

      <ol className="wizard-steps" aria-label="Submission steps">
        {SUBMIT_STEPS.map((s, index) => {
          const state = index === step ? 'current' : stepComplete[index] && index < step ? 'done' : SUBMIT_STEPS[index].fields.some((f) => errors[f]) ? 'error' : 'todo'
          return (
            <li key={s.title} className={`wizard-step ${state}`}>
              <button type="button" onClick={() => goTo(index)} aria-current={index === step ? 'step' : undefined}>
                <span className="wizard-dot">{state === 'done' ? <Check size={14} weight="bold" /> : state === 'error' ? <Warning size={14} weight="bold" /> : index + 1}</span>
                <span className="wizard-label"><strong>{s.title}</strong><small>{s.hint}</small></span>
              </button>
            </li>
          )
        })}
      </ol>
      <div className="wizard-progress" aria-hidden="true"><i style={{ width: `${((step + (stepComplete[step] ? 1 : 0.5)) / SUBMIT_STEPS.length) * 100}%` }} /></div>

      {duplicateError && (
        <div className="alert" role="alert">
          <strong>Duplicate research paper detected</strong>
          <p style={{ margin: '0.25rem 0 0' }}>This paper has already been submitted to SNARP. Duplicate submissions are not allowed; please check your document and submit a different paper.</p>
        </div>
      )}
      {serverError && <p className="alert" role="alert">{serverError}</p>}

      <form className="wizard" onSubmit={submit} noValidate>
        {step === 0 && (
          <section ref={cardRef} className="panel wizard-card" aria-labelledby="step-1-title">
            <header className="wizard-head">
              <span className="step-num">1</span>
              <div><h2 id="step-1-title">Upload your paper</h2><p>SNARP reads your PDF and fills in as much of the form as it can.</p></div>
            </header>
            <div className="upload-grid">
              <div className="upload-left" data-field="pdf">
                <label
                  className={`dropzone paper-dropzone ${dragging ? 'dragging' : ''} ${file ? 'has-file' : ''} ${errors.pdf ? 'invalid' : ''}`}
                  htmlFor="p-pdf"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click() } }}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                >
                  <input ref={fileInputRef} id="p-pdf" type="file" accept="application/pdf,.pdf" hidden onChange={(e) => chooseFile(e.target.files?.[0] ?? null)} aria-invalid={!!errors.pdf} aria-describedby="p-pdf-error" />
                  {file ? <FilePdf size={40} weight="duotone" /> : <UploadSimple size={36} />}
                  <strong>{file ? file.name : 'Drop your PDF here or click to choose'}</strong>
                  <span>{file ? `${formatFileSize(file.size)}${suggestion?.pages ? ` · ${suggestion.pages} page${suggestion.pages === 1 ? '' : 's'}` : ''} · click to change` : 'PDF only · Maximum 10 MB'}</span>
                </label>
                <span className="field-error" id="p-pdf-error">{errors.pdf}</span>
                {file && (
                  <div className="upload-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={suggest} disabled={!!errors.pdf || analysis.status === 'loading'}>
                      <MagicWand size={15} /> {analysis.status === 'loading' ? 'Reading your PDF…' : analysis.status === 'done' ? 'Suggest again' : 'Suggest details'}
                    </button>
                    {!errors.pdf && <button type="button" className="btn btn-ghost btn-sm" onClick={togglePreview} aria-pressed={!!previewUrl}><FilePdf size={15} /> {previewUrl ? 'Hide preview' : 'Preview'}</button>}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={removeFile}><Trash size={15} /> Remove</button>
                  </div>
                )}
              </div>

              <div className="upload-right">
                {analysis.status === 'done' ? (
                  <div className={`scan-report ${suggestion.text_found && suggestion.looks_like_paper ? '' : 'warn'}`} role="status">
                    <h3><MagicWand size={16} /> {analysis.filled.length ? `Filled ${analysis.filled.length} field${analysis.filled.length === 1 ? '' : 's'} from your PDF` : 'Nothing new to fill in'}</h3>
                    <ul className="scan-list">
                      {FOUND.map(([key, label]) => {
                        const ok = !!foundValue(key)
                        return <li key={key} className={ok ? 'ok' : ''}>{ok ? <CheckCircle size={16} weight="fill" /> : <Circle size={16} />}<span>{label}</span><small>{ok ? (analysis.filled.includes(key === 'notes' ? 'additionalNotes' : key) ? 'filled' : 'suggested') : 'not found'}</small></li>
                      })}
                    </ul>
                    {!suggestion.text_found
                      ? <p>This PDF has little or no selectable text (it may be a scan), so most details must be typed in.</p>
                      : !suggestion.looks_like_paper && <p>It doesn&apos;t look like a research paper (no abstract heading, author list or keywords), so check every suggestion.</p>}
                    {analysis.missing?.length > 0 && <p>You will add: <strong>{analysis.missing.join(', ')}</strong>.</p>}
                    {analysis.snapshot && analysis.filled.length > 0 && <button type="button" className="link-btn" onClick={undoSuggestions}>Undo all suggestions</button>}
                  </div>
                ) : analysis.status === 'error' ? (
                  <div className="scan-report warn" role="alert"><h3><Warning size={16} /> Couldn&apos;t read this PDF</h3><p>{analysis.error}</p><p>You can still continue and fill in the details yourself.</p></div>
                ) : (
                  <div className="scan-report idle">
                    <h3><MagicWand size={16} /> Smart fill</h3>
                    <p>{file ? 'Press Continue and SNARP will read your paper and fill in:' : 'After you choose your PDF, SNARP reads it and fills in:'}</p>
                    <ul className="scan-list">{FOUND.map(([key, label]) => <li key={key}><Circle size={16} /><span>{label}</span></li>)}</ul>
                    <p className="muted-sm">Everything stays editable, and filled fields are marked &ldquo;From PDF&rdquo;.</p>
                  </div>
                )}
              </div>
            </div>
            {pdfPreview}
            <footer className="wizard-foot">
              <Link to="/" className="btn btn-ghost">Cancel</Link>
              <span className="wizard-spacer" />
              {file && analysis.status === 'idle' && !errors.pdf && <button type="button" className="btn btn-ghost" onClick={() => goTo(1)}>Skip smart fill</button>}
              <button type="submit" className="btn btn-primary" disabled={analysis.status === 'loading'}>
                {analysis.status === 'loading' ? 'Reading your PDF…' : file && analysis.status === 'idle' && !errors.pdf ? <><MagicWand size={16} /> Fill in and continue</> : <>Continue <ArrowRight size={16} /></>}
              </button>
            </footer>
          </section>
        )}

        {step === 1 && (
          <div className={`details-layout ${previewUrl ? 'with-preview' : ''}`}>
            <section ref={cardRef} className="panel wizard-card" aria-labelledby="step-2-title">
              <header className="wizard-head">
                <span className="step-num">2</span>
                <div><h2 id="step-2-title">Paper details</h2><p>Check what was filled in and complete the rest.</p></div>
                {file && !previewUrl && <button type="button" className="btn btn-ghost btn-sm wizard-head-action" onClick={togglePreview}><FilePdf size={15} /> Show PDF alongside</button>}
              </header>

              <div className={`field ${fromPdf.title ? 'suggested' : ''}`} data-field="title">
                <label htmlFor="p-title">Paper title <span className="req" aria-hidden="true">*</span>{fromPdf.title && <FromPdf />}<span className="field-count">{form.title.length}/300</span></label>
                <input id="p-title" className="title-input" value={form.title} maxLength={300} onChange={(e) => update('title', e.target.value)} aria-invalid={!!errors.title} aria-describedby="p-title-error" aria-required="true" placeholder="The full title of your paper" />
                <span className="field-error" id="p-title-error">{errors.title}</span>
                {suggestion?.title && !sameText(suggestion.title, form.title) && <PdfSuggestion value={suggestion.title} onUse={() => applySuggestion('title', suggestion.title)} />}
              </div>

              <div className={`field ${fromPdf.abstract ? 'suggested' : ''}`} data-field="abstract">
                <label htmlFor="p-abstract">Abstract <span className="req" aria-hidden="true">*</span>{fromPdf.abstract && <FromPdf />}<span className="field-count">{abstractWords} words</span></label>
                <textarea id="p-abstract" rows={9} maxLength={20000} value={form.abstract} onChange={(e) => update('abstract', e.target.value)} aria-invalid={!!errors.abstract} aria-describedby="p-abstract-error" aria-required="true" placeholder="Summarise the question, method, main result and why it matters (usually 150 to 300 words)." />
                {fromPdf.abstract && suggestion?.sources?.abstract === 'first-paragraph' && (
                  <p className="pdf-suggestion warn"><Warning size={14} /> <span>This PDF has no &ldquo;Abstract&rdquo; heading, so this is its opening paragraph. Rewrite it as a short summary of your paper.</span></p>
                )}
                <span className="field-error" id="p-abstract-error">{errors.abstract}</span>
                {suggestion?.abstract && !sameText(suggestion.abstract, form.abstract) && <PdfSuggestion value={suggestion.abstract} onUse={() => applySuggestion('abstract', suggestion.abstract)} />}
              </div>

              <div className="details-grid">
                <div className={`field ${fromPdf.domain ? 'suggested' : ''}`} data-field="domain">
                  <label htmlFor="p-domain">Research domain <span className="req" aria-hidden="true">*</span>{fromPdf.domain && <FromPdf />}</label>
                  <input id="p-domain" list="p-domain-options" value={form.domain} maxLength={120} onChange={(e) => update('domain', e.target.value)} placeholder="Start typing or pick one" aria-invalid={!!errors.domain} aria-describedby="p-domain-error" aria-required="true" />
                  <datalist id="p-domain-options">{domainOptions.map((d) => <option key={d} value={d} />)}</datalist>
                  <span className="field-error" id="p-domain-error">{errors.domain}</span>
                  {suggestion?.domain && !sameText(suggestion.domain, form.domain) && <PdfSuggestion value={suggestion.domain} onUse={() => applySuggestion('domain', suggestion.domain)} />}
                  {!form.domain && <div className="domain-chips">{COMMON_DOMAINS.slice(0, 6).map((d) => <button type="button" key={d} className="tag tag-add" onClick={() => update('domain', d)}>{d}</button>)}</div>}
                </div>
                <div className={`field ${fromPdf.doi ? 'suggested' : ''}`} data-field="doi">
                  <label htmlFor="p-doi">DOI <span className="muted-sm">(optional)</span>{fromPdf.doi && <FromPdf />}</label>
                  <input id="p-doi" value={form.doi} onChange={(e) => update('doi', e.target.value)} placeholder="10.1000/example" aria-invalid={!!errors.doi} aria-describedby="p-doi-error p-doi-help" />
                  <span className="field-hint" id="p-doi-help">{analysis.status === 'done' && !suggestion.doi ? 'No DOI was found in this PDF. Leave it empty if the paper is not published yet.' : 'The Digital Object Identifier, if the paper already has one.'}</span>
                  <span className="field-error" id="p-doi-error">{errors.doi}</span>
                  {suggestion?.doi && !sameText(suggestion.doi, form.doi) && <PdfSuggestion value={suggestion.doi} onUse={() => applySuggestion('doi', suggestion.doi)} />}
                </div>
                <div className="field" data-field="publicationDate">
                  <label htmlFor="p-publication-date">Publication date <span className="muted-sm">(optional)</span></label>
                  <input id="p-publication-date" type="date" value={form.publicationDate} max={new Date().toISOString().slice(0, 10)} onChange={(e) => update('publicationDate', e.target.value)} aria-invalid={!!errors.publicationDate} aria-describedby="p-publication-date-error p-publication-date-help" />
                  <span className="field-hint" id="p-publication-date-help">If it already appeared in a journal or conference.</span>
                  <span className="field-error" id="p-publication-date-error">{errors.publicationDate}</span>
                </div>
              </div>

              <div className={`field ${fromPdf.tags ? 'suggested' : ''}`} data-field="tags">
                <label htmlFor="p-tags">Keywords <span className="muted-sm">(optional)</span>{fromPdf.tags && <FromPdf />}<span className="field-count">{currentTags.length}/20</span></label>
                <input id="p-tags" value={form.tags} onChange={(e) => update('tags', e.target.value)} placeholder="Separate keywords with commas" aria-invalid={!!errors.tags} aria-describedby="p-tags-help p-tags-error" />
                {currentTags.length > 0 && (
                  <div className="tag-chips" aria-label="Current keywords">
                    {currentTags.map((tag) => <span key={tag} className="tag tag-current">{tag}<button type="button" aria-label={`Remove ${tag}`} onClick={() => removeTag(tag)}><X size={11} /></button></span>)}
                  </div>
                )}
                <span className="field-hint" id="p-tags-help">Keywords help readers and reviewers find your paper.</span>
                <span className="field-error" id="p-tags-error">{errors.tags}</span>
                {extraTags.length > 0 && (
                  <div className="tag-suggestions">
                    <span className="muted-sm"><MagicWand size={13} /> {suggestion.sources?.tags === 'generated' ? 'Suggested from the text' : 'Keywords in your PDF'}:</span>
                    {extraTags.map((tag) => <button type="button" key={tag} className="tag tag-add" onClick={() => addTag(tag)}><Plus size={12} /> {tag}</button>)}
                  </div>
                )}
              </div>

              <footer className="wizard-foot">
                <button type="button" className="btn btn-ghost" onClick={() => goTo(0)}><ArrowLeft size={16} /> Back</button>
                <span className="wizard-spacer" />
                <button type="submit" className="btn btn-primary">Continue to authors <ArrowRight size={16} /></button>
              </footer>
            </section>
            {pdfPreview}
          </div>
        )}

        {step === 2 && (
          <section ref={cardRef} className="panel wizard-card" aria-labelledby="step-3-title">
            <header className="wizard-head">
              <span className="step-num">3</span>
              <div><h2 id="step-3-title">Authors and final check</h2><p>Add co-authors from your friends, leave a note for reviewers, then submit.</p></div>
            </header>

            <div className="final-grid">
              <div className="final-main">
                <div data-field="authors">
                  <h3 className="wizard-sub">Authors {fromPdf.authors && <FromPdf />}</h3>
                  <p className="muted-sm">You are the first author. Co-authors are your friends on SNARP (people you follow who follow you back). Each co-author checks and approves the PDF before it goes to peer review, and the paper appears on their profiles once published.</p>
                  <fieldset className={`paper-authors ${fromPdf.authors ? 'suggested' : ''}`}>
                    <legend className="sr-only">Authors and co-authors</legend>
                    <div className="author-grid">
                      {form.authors.map((author, index) => (
                        <div className="author-card" key={author.user_id ?? index}>
                          <div className="author-who">
                            <Avatar name={author.name} src={author.avatar_url} />
                            <div>
                              <strong>{author.name}</strong>
                              <span className="muted-sm">{index === 0 ? 'You · first author' : `Co-author ${index}`}</span>
                            </div>
                            {index > 0 && <button type="button" className="icon-btn author-remove" onClick={() => update('authors', form.authors.filter((_, i) => i !== index))} aria-label={`Remove ${author.name}`}><X size={16} /></button>}
                          </div>
                          <div className="field">
                            <label htmlFor={`p-affiliation-${index}`}>Affiliation <span className="muted-sm">(optional)</span></label>
                            <input id={`p-affiliation-${index}`} value={author.affiliation} maxLength={200} onChange={(e) => setAuthor(index, 'affiliation', e.target.value)} placeholder="University or organisation" />
                          </div>
                        </div>
                      ))}
                      {form.authors.length < 25 && (
                        pickerOpen
                          ? <FriendPicker friends={friends ?? []} excluded={authorIds} onPick={addCoauthor} onClose={() => setPickerOpen(false)} />
                          : (
                            <button type="button" className="author-add" onClick={() => setPickerOpen(true)} disabled={friends === null}>
                              <UserPlus size={20} />
                              <span><strong>Add a co-author</strong><small>{friends === null ? 'Loading your friends…' : `${availableFriends} friend${availableFriends === 1 ? '' : 's'} available`}</small></span>
                            </button>
                          )
                      )}
                    </div>
                    <span className="field-error">{errors.authors}</span>
                    {pdfOthers.length > 0 && (
                      <div className="pdf-suggestion pdf-authors">
                        <MagicWand size={14} />
                        <span>Also named in the PDF: {pdfOthers.map((a, i) => (
                          <span key={a.name}>{i > 0 && ', '}<strong>{a.name}</strong>{friendNames.has(nameKey(a.name)) ? '' : ' (not your friend yet)'}</span>
                        ))}. Only friends can be added as co-authors.</span>
                      </div>
                    )}
                  </fieldset>
                </div>

                <div className={`field ${fromPdf.additionalNotes ? 'suggested' : ''}`} data-field="additionalNotes">
                  <label htmlFor="p-notes"><span className="wizard-sub-inline">Notes for reviewers</span> <span className="muted-sm">(optional)</span>{fromPdf.additionalNotes && <FromPdf />}</label>
                  <textarea id="p-notes" rows={4} maxLength={5000} value={form.additionalNotes} onChange={(e) => update('additionalNotes', e.target.value)} placeholder="Anything reviewers should know: where the code and data are, funding, a preprint or earlier version." aria-invalid={!!errors.additionalNotes} aria-describedby="p-notes-error" />
                  <span className="field-error" id="p-notes-error">{errors.additionalNotes}</span>
                  {suggestion?.notes && !sameText(suggestion.notes, form.additionalNotes) && <PdfSuggestion value={suggestion.notes} onUse={() => applySuggestion('additionalNotes', suggestion.notes)} />}
                </div>
              </div>

              <aside className="review-summary-card" aria-label="Submission summary">
                <h3>Your submission</h3>
                <dl>
                  <div><dt>PDF</dt><dd>{file ? <>{file.name} <small>{formatFileSize(file.size)}</small></> : <span className="missing">Missing</span>}</dd><button type="button" className="link-btn" onClick={() => goTo(0)}>Edit</button></div>
                  <div><dt>Title</dt><dd>{form.title.trim() || <span className="missing">Missing</span>}</dd><button type="button" className="link-btn" onClick={() => showStep(1, 'title')}>Edit</button></div>
                  <div><dt>Abstract</dt><dd>{abstractWords ? `${abstractWords} words` : <span className="missing">Missing</span>}</dd><button type="button" className="link-btn" onClick={() => showStep(1, 'abstract')}>Edit</button></div>
                  <div><dt>Domain</dt><dd>{form.domain.trim() || <span className="missing">Missing</span>}</dd><button type="button" className="link-btn" onClick={() => showStep(1, 'domain')}>Edit</button></div>
                  <div><dt>DOI</dt><dd>{form.doi.trim() || <span className="muted-sm">None</span>}</dd><button type="button" className="link-btn" onClick={() => showStep(1, 'doi')}>Edit</button></div>
                  <div><dt>Keywords</dt><dd>{currentTags.length ? currentTags.slice(0, 5).join(', ') + (currentTags.length > 5 ? ` +${currentTags.length - 5}` : '') : <span className="muted-sm">None</span>}</dd><button type="button" className="link-btn" onClick={() => showStep(1, 'tags')}>Edit</button></div>
                  <div><dt>Authors</dt><dd>{form.authors.map((a) => a.name).join(', ')}</dd></div>
                </dl>
                <p className={`summary-status ${stepComplete.every(Boolean) ? 'ok' : ''}`}>
                  {stepComplete.every(Boolean) ? <><CheckCircle size={16} weight="fill" /> Ready for peer review</> : <><Warning size={16} /> Complete the missing items first</>}
                </p>
              </aside>
            </div>

            <footer className="wizard-foot">
              <button type="button" className="btn btn-ghost" onClick={() => goTo(1)}><ArrowLeft size={16} /> Back</button>
              <span className="wizard-spacer" />
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Submitting…' : <><PaperPlaneRight size={16} /> Submit for review</>}
              </button>
            </footer>
          </section>
        )}
      </form>
    </div>
  )
}

export function MySubmissions() {
  const [papers, setPapers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const withdraw = async (paper) => {
    if (!(await askConfirm({ title: `Withdraw "${paper.title}"?`, message: 'It is removed from peer review together with its reviews and earlier versions. This cannot be undone.', confirmText: 'Withdraw' }))) return
    setError(''); setNotice('')
    try {
      await api(`/papers/${paper.id}`, { method: 'DELETE' })
      setPapers((list) => list.filter((p) => p.id !== paper.id))
      setNotice(`"${paper.title}" was withdrawn.`)
    } catch (err) { setError(err.message) }
  }
  useEffect(() => { api('/papers/my-submissions').then(setPapers).catch((err) => setError(err.message)).finally(() => setLoading(false)) }, [])
  return <div className="page papers-page"><PageHeader title="Papers" sub="Papers you submitted or co-authored: follow peer review, read feedback and resubmit revisions." />
    <PapersTabs />
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {loading ? <p className="muted-sm">Loading your submissions…</p> : <div className="paper-grid paper-grid-wide">{papers.map((paper) => <article key={paper.id} className="panel article my-paper-card">
      <div className="article-meta"><StatusTag status={paper.status} round={paper.round} />{paper.coauthored && <span className="tag coauthor-tag">Co-author · submitted by {paper.submitter_name}</span>}<time className="muted-sm">{paper.resubmitted_at ? `Round ${paper.round} sent ${new Date(paper.resubmitted_at).toLocaleDateString()}` : `Submitted ${new Date(paper.created_at).toLocaleDateString()}`}</time></div>
      <h3>{paper.title}</h3><p>{paper.abstract.slice(0, 250)}{paper.abstract.length > 250 ? '…' : ''}</p>
      {!paper.coauthored && paper.status === 'approved' && <p className="notice publish-notice"><strong>Ready to publish.</strong> A moderator approved this paper. Open it and press Publish for everyone.</p>}
      {['pending', 'under_review'].includes(paper.status) && <p className="notice"><strong>{paper.status === 'pending' ? 'Waiting for a moderator.' : 'A moderator is verifying it.'}</strong> It stays private until it is approved and published.</p>}
      {paper.status === 'coauthor_check' && <p className="notice"><strong>Waiting for co-authors.</strong> {paper.coauthored ? 'Open it to check the PDF and approve it or request changes.' : 'It goes to peer review and moderator verification when all co-authors approve the PDF.'}</p>}
      {paper.status === 'revision_requested' && <p className="notice"><strong>Changes requested.</strong> {paper.revision_note}{paper.coauthored && ` ${paper.submitter_name} will revise and resubmit.`}</p>}
      {paper.status === 'rejected' && paper.rejection_reason && <p className="alert"><strong>Feedback:</strong> {paper.rejection_reason}</p>}
      <div className="article-actions"><Link className={`btn btn-sm ${(paper.status === 'revision_requested' && !paper.coauthored) || (paper.status === 'coauthor_check' && paper.coauthored) || (paper.status === 'approved' && !paper.coauthored) ? 'btn-primary' : 'btn-secondary'}`} to={`/my-submissions/${paper.id}`}>{paper.status === 'revision_requested' && !paper.coauthored ? 'Read feedback and revise' : paper.status === 'coauthor_check' && paper.coauthored ? 'Check the PDF' : !paper.coauthored && paper.status === 'approved' ? 'Open to publish' : 'Reviews and history'}</Link><PaperPdf paperId={paper.id} label="View submitted PDF" title={paper.title} filename={paper.pdf_filename ?? undefined} />{!paper.coauthored && paper.status !== 'published' && <button type="button" className="btn btn-ghost btn-danger btn-sm withdraw-btn" onClick={() => withdraw(paper)}><Trash size={15} /> Withdraw</button>}</div>
    </article>)}{!papers.length && <div className="panel empty"><h3>No submissions yet</h3><p>Your papers will appear here after submission.</p></div>}</div>}
  </div>
}

const SETTINGS_TABS = [
  { key: 'profile', group: 'Profile', label: 'Profile', hint: 'Photo, name and research details', icon: UserCircle },
  { key: 'appearance', group: 'Preferences', label: 'Appearance', hint: 'Theme, text size and motion', icon: Palette },
  { key: 'notifications', group: 'Preferences', label: 'Notifications', hint: 'Choose which alerts you get', icon: Bell },
  { key: 'account', group: 'Account and security', label: 'Account', hint: 'Account type, close friends and deletion', icon: IdentificationCard },
  { key: 'security', group: 'Account and security', label: 'Security', hint: 'Password and devices', icon: LockKey },
  { key: 'privacy', group: 'Account and security', label: 'Privacy', hint: 'Messages, leaderboard and your data', icon: ShieldCheck },
  { key: 'reports', group: 'Activity', label: 'My reports', hint: 'Reports you sent and their status', icon: Flag },
  { key: 'help', group: 'Activity', label: 'Help', hint: 'Questions and contact', icon: Question, mobileOnly: true },
]
const SETTINGS_GROUPS = [...new Set(SETTINGS_TABS.map((item) => item.group))]

const ACCOUNT_TYPES = [
  { role: 'user', title: 'Member', icon: BookOpenText, text: 'Post, comment, follow and join communities.' },
  { role: 'author', title: 'Author', icon: PenNib, text: 'Member features plus submitting and reviewing papers.' },
]

function AccountTypeSection({ user, onUserUpdate }) {
  const [choice, setChoice] = useState(user.role)
  const [state, setState] = useState({ saving: false, error: '', done: '' })
  const switchable = ['user', 'author'].includes(user.role)

  const save = async (event) => {
    event.preventDefault()
    if (choice === user.role) return
    if (choice === 'user' && !(await askConfirm({ title: 'Switch to a Member account?', message: 'You will no longer be able to submit new papers or review other papers. Your papers stay published or under review, and you can still revise them.', confirmText: 'Switch', tone: 'primary' }))) return
    setState({ saving: true, error: '', done: '' })
    try {
      const { role } = await api('/auth/me/role', { method: 'PUT', body: { role: choice } })
      onUserUpdate({ ...user, role })
      setState({ saving: false, error: '', done: role === 'author' ? 'You are now an Author. Use Submit paper at the top of the page. Peer review is in the sidebar.' : 'You are now a Member.' })
    } catch (err) {
      setState({ saving: false, error: err.message, done: '' })
    }
  }

  return (
    <form className="panel settings-section" onSubmit={save}>
      <div className="settings-section-head">
        <h2>Account type</h2>
        <p>{switchable ? 'Switch any time.' : 'Set by an administrator.'}</p>
      </div>
      <div className="settings-fields">
        {state.done && <p className="notice" role="status">{state.done}</p>}
        {state.error && <p className="alert" role="alert">{state.error}</p>}
        {switchable ? (
          <>
            <fieldset className="account-types">
              <legend className="sr-only">Account type</legend>
              {ACCOUNT_TYPES.map(({ role, title, icon: Icon, text }) => (
                <label key={role} className={choice === role ? 'active' : ''}>
                  <input type="radio" name="account-type" value={role} checked={choice === role} onChange={() => { setChoice(role); setState({ saving: false, error: '', done: '' }) }} />
                  <span className="account-type-icon"><Icon size={20} /></span>
                  <span className="account-type-text">
                    <strong>{title}{user.role === role && <span className="tag">Current</span>}</strong>
                    <span>{text}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="form-actions">
              <button className="btn btn-primary" disabled={state.saving || choice === user.role}>
                {state.saving ? 'Switching…' : choice === user.role ? `You are ${choice === 'author' ? 'an Author' : 'a Member'}` : `Switch to ${choice === 'author' ? 'Author' : 'Member'}`}
              </button>
            </div>
          </>
        ) : (
          <p className="account-type-fixed"><SealCheck size={18} weight="fill" /> <span>You are {user.role === 'admin' ? 'an' : 'a'} <strong>{ROLE_LABEL[user.role]}</strong>.{user.role === 'admin' ? '' : ' Ask an administrator if your role should change.'}</span></p>
        )}
      </div>
    </form>
  )
}

function CloseFriendsSection({ user }) {
  const [count, setCount] = useState(null)
  const [open, setOpen] = useState(false)
  const load = () => api('/stories/close-friends')
    .then((data) => setCount(Array.isArray(data?.closeFriends) ? data.closeFriends.length : 0))
    .catch(() => setCount(null))
  useEffect(() => { load() }, [])
  return (
    <section className="panel settings-section">
      <div className="settings-section-head">
        <h2>Close friends</h2>
        <p>Who sees your Close friends stories.</p>
      </div>
      <div className="settings-fields">
        <div className="switch-row">
          <span>
            <strong>Your list</strong>
            <small>{count === null ? 'Loading…' : count === 0 ? 'No one added yet' : `${count} ${count === 1 ? 'person' : 'people'}`}</small>
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>Edit list</button>
        </div>
      </div>
      {open && <CloseFriendsModal isOpen currentUser={user} onUpdated={load} onClose={() => { setOpen(false); load() }} />}
    </section>
  )
}

const NOTIFICATION_GROUPS = [
  { key: 'likes', label: 'Likes and reactions', text: 'On your posts, papers, reels and stories' },
  { key: 'comments', label: 'Comments and replies', text: 'On your posts, papers, reels and stories' },
  { key: 'follows', label: 'New followers', text: 'When someone follows you' },
  { key: 'mentions', label: 'Mentions and tags', text: 'Tags, mentions and story reshares' },
  { key: 'stories', label: 'Story activity', text: 'Poll, quiz and question replies' },
  { key: 'messages', label: 'Message alerts', text: 'Bell alerts for new messages' },
]

const MESSAGE_AUDIENCES = [
  { value: 'everyone', title: 'Everyone', icon: UsersThree, text: 'Any SNARP member' },
  { value: 'following', title: 'People you follow', icon: UserCheck, text: 'Only people you follow' },
]


function usePreferences() {
  const [prefs, setPrefs] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api('/settings/preferences').then((data) => { if (active) setPrefs(data) }).catch((err) => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])
  const save = async (change) => {
    const before = prefs
    setPrefs((current) => ({ ...current, ...change }))
    setError('')
    try {
      setPrefs(await api('/settings/preferences', { method: 'PUT', body: change }))
      return true
    } catch (err) {
      setPrefs(before)
      setError(err.message)
      return false
    }
  }
  return { prefs, error, save }
}

function NotificationsSection() {
  const { prefs, error, save } = usePreferences()
  const muted = prefs?.muted_notification_groups ?? []
  const allOn = muted.length === 0
  const toggle = (key, on) => save({ muted_notification_groups: on ? muted.filter((item) => item !== key) : [...muted, key] })
  return (
    <section className="panel settings-section">
      <div className="settings-section-head">
        <h2>What you hear about</h2>
        <p>Reviews, co-author requests and invites always come through.</p>
      </div>
      <div className="settings-fields">
        {error && <p className="alert" role="alert">{error}</p>}
        {!prefs ? <p className="muted">Loading…</p> : <>
          <div className="settings-switch-grid">
            {NOTIFICATION_GROUPS.map(({ key, label, text }) => (
              <label key={key} className="switch-row">
                <span><strong>{label}</strong><small>{text}</small></span>
                <input type="checkbox" role="switch" className="switch" checked={!muted.includes(key)} onChange={(e) => toggle(key, e.target.checked)} />
              </label>
            ))}
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => save({ muted_notification_groups: allOn ? NOTIFICATION_GROUPS.map((item) => item.key) : [] })}>
              {allOn ? <><BellSlash size={15} /> Mute all</> : <><Bell size={15} /> Turn all on</>}
            </button>
          </div>
        </>}
      </div>
    </section>
  )
}

function PrivacySection() {
  const { prefs, error, save } = usePreferences()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const download = async () => {
    setExporting(true)
    setExportError('')
    try {
      const url = URL.createObjectURL(await apiBlob('/settings/export'))
      const link = document.createElement('a')
      link.href = url
      link.download = `snarp-data-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      setExportError(err.message)
    } finally {
      setExporting(false)
    }
  }
  return (
    <>
      <section className="panel settings-section">
        <div className="settings-section-head">
          <h2>Who can message you</h2>
          <p>Existing chats stay.</p>
        </div>
        <div className="settings-fields">
          {error && <p className="alert" role="alert">{error}</p>}
          {!prefs ? <p className="muted">Loading…</p> : (
            <fieldset className="account-types">
              <legend className="sr-only">Who can message you</legend>
              {MESSAGE_AUDIENCES.map(({ value, title, icon: Icon, text }) => (
                <label key={value} className={prefs.allow_messages_from === value ? 'active' : ''}>
                  <input type="radio" name="message-audience" value={value} checked={prefs.allow_messages_from === value} onChange={() => save({ allow_messages_from: value })} />
                  <span className="account-type-icon"><Icon size={20} /></span>
                  <span className="account-type-text"><strong>{title}</strong><span>{text}</span></span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
      </section>
      <section className="panel settings-section">
        <div className="settings-section-head">
          <h2>Leaderboard</h2>
          <p>Points still count when hidden.</p>
        </div>
        <div className="settings-fields">
          {prefs && (
            <label className="switch-row">
              <span><strong>Show me on the leaderboard</strong><small>{prefs.hide_from_leaderboard ? 'Hidden' : 'Visible to everyone'}</small></span>
              <input type="checkbox" role="switch" className="switch" checked={!prefs.hide_from_leaderboard} onChange={(e) => save({ hide_from_leaderboard: !e.target.checked })} />
            </label>
          )}
        </div>
      </section>
      <section className="panel settings-section">
        <div className="settings-section-head">
          <h2>Your data</h2>
          <p>A JSON copy of everything you've added.</p>
        </div>
        <div className="settings-fields">
          {exportError && <p className="alert" role="alert">{exportError}</p>}
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={download} disabled={exporting}>
              <DownloadSimple size={16} /> {exporting ? 'Preparing…' : 'Download my data'}
            </button>
          </div>
        </div>
      </section>
    </>
  )
}

export function Settings({ user, onUserUpdate, onAccountDeleted }) {
  const [params, setParams] = useSearchParams()
  const [profileDirty, setProfileDirty] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteState, setDeleteState] = useState({ saving: false, error: '' })

  const deleteAccount = async (event) => {
    event.preventDefault()
    setDeleteState({ saving: true, error: '' })
    try {
      await api('/auth/me', { method: 'DELETE', body: { password: deletePassword } })
      onAccountDeleted()
    } catch (err) {
      setDeleteState({ saving: false, error: err.message })
    }
  }

  const tab = SETTINGS_TABS.some((item) => item.key === params.get('tab')) ? params.get('tab') : 'profile'
  const current = SETTINGS_TABS.find((item) => item.key === tab)
  const openTab = async (key) => {
    if (key === tab) return
    if (tab === 'profile' && profileDirty && !(await askConfirm({ title: 'Leave without saving?', message: 'Your profile changes will be lost.', confirmText: 'Leave', cancelText: 'Keep editing' }))) return
    setProfileDirty(false)
    setParams(key === 'profile' ? {} : { tab: key }, { replace: true })
  }

  return (
    <div className="page page-wide settings-layout acct">
      <header className="acct-page-head">
        <h1>Settings</h1>
        <p>Manage your profile, preferences and account security.</p>
      </header>
      <AccountOverview user={user} onUserUpdate={onUserUpdate} />
      <div className="settings-shell acct-shell">
        <nav className="settings-nav acct-nav" aria-label="Settings sections">
          {SETTINGS_GROUPS.map((group) => (
            <div className="acct-nav-group" key={group}>
              <span className="acct-nav-label">{group}</span>
              {SETTINGS_TABS.filter((item) => item.group === group).map(({ key, label, icon: Icon, mobileOnly }) => (
                <button key={key} type="button" className={`${tab === key ? 'active' : ''} ${mobileOnly ? 'settings-tab-mobile' : ''}`} aria-current={tab === key ? 'page' : undefined} onClick={() => openTab(key)}>
                  <span className="settings-nav-icon"><Icon size={17} weight={tab === key ? 'fill' : 'regular'} /></span>
                  <strong>{label}</strong>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="settings-panes acct-pane" key={tab} aria-label={current.label}>
          <div className="acct-pane-head">
            <h2>{current.label}</h2>
            <p>{current.hint}</p>
          </div>
          {tab === 'profile' && <ProfileForm user={user} onUserUpdate={onUserUpdate} onDirtyChange={setProfileDirty} />}
          {tab === 'appearance' && <>
          <ThemeSection />
          <DisplaySection />
          </>}
          {tab === 'notifications' && <NotificationsSection />}
          {tab === 'privacy' && <PrivacySection />}
          {tab === 'account' && <>
            <AccountTypeSection user={user} onUserUpdate={onUserUpdate} />
            <CloseFriendsSection user={user} />
          <form className="panel settings-section" onSubmit={deleteAccount}>
            <div className="settings-section-head">
              <h2>Delete account</h2>
              <p>Removes your profile and everything you've posted. This can't be undone.</p>
            </div>
            <div className="settings-fields">
              {deleteState.error && <p className="alert" role="alert">{deleteState.error}</p>}
              {deleteOpen ? <>
                <div className="field">
                  <label htmlFor="s-delete-password">Enter your password to confirm</label>
                  <input id="s-delete-password" type="password" autoComplete="current-password" required value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)} />
                </div>
                <div className="form-actions">
                  <button className="btn btn-danger" disabled={deleteState.saving || !deletePassword}>{deleteState.saving ? 'Deleting…' : 'Delete my account'}</button>
                  <button type="button" className="btn btn-ghost" onClick={() => { setDeleteOpen(false); setDeletePassword(''); setDeleteState({ saving: false, error: '' }) }}>Cancel</button>
                </div>
              </> : (
                <div className="form-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => setDeleteOpen(true)}>Delete account…</button>
                </div>
              )}
            </div>
          </form>
          </>}
          {tab === 'help' && <HelpContent />}
          {tab === 'reports' && <MyReports />}
          {tab === 'security' && <>
          <PasswordSection user={user} />
            <SessionsSection />
          </>}
        </div>
      </div>
    </div>
  )
}

function HelpContent() {
  return (
    <>
      <div className="panel faq">
        {FAQ.map((f) => (
          <details key={f.q}>
            <summary>{f.q}<CaretDown size={18} /></summary>
            <p>{f.a}</p>
          </details>
        ))}
      </div>
      <div className="panel help-contact">
        <h3>Still need help?</h3>
        <p>Write to <a href="mailto:info@uptoskills.com">info@uptoskills.com</a> or call <a href="tel:+919319772294">+91 93197 72294</a>.</p>
      </div>
    </>
  )
}

export function Help() {
  return (
    <div className="page">
      <PageHeader title="Help" sub="Answers to common questions about SNARP." />
      <HelpContent />
    </div>
  )
}

export function Search({ user, onLogout }) {
  const [params] = useSearchParams()
  const query = params.get('q') ?? ''
  const q = query.toLowerCase()
  const [papers, setPapers] = useState([])
  const [users, setUsers] = useState([])
  const [posts, setPosts] = useState([])
  const [communities, setCommunities] = useState([])
  const [events, setEvents] = useState([])
  const [paperError, setPaperError] = useState('')
  const [userError, setUserError] = useState('')
  const [postError, setPostError] = useState('')
  const [communityError, setCommunityError] = useState('')
  const [eventError, setEventError] = useState('')
  const [recommendations, setRecommendations] = useState([])
  const [recommendationLoading, setRecommendationLoading] = useState(true)
  const [recommendationError, setRecommendationError] = useState(null)
  const [recommendationRequest, setRecommendationRequest] = useState(0)

  useEffect(() => {
    if (!user) return undefined
    let active = true
    api('/papers/interest-matches')
      .then((result) => { if (active) setRecommendations(result) })
      .catch((err) => {
        if (!active) return
        setRecommendationError({
          message: err.status === 401
            ? 'Your session may have expired. Sign out and sign in again to view personalized recommendations.'
            : err.message || 'Recommendations could not be loaded.',
          status: err.status,
        })
      })
      .finally(() => { if (active) setRecommendationLoading(false) })
    return () => { active = false }
  }, [recommendationRequest, user])

  const refreshRecommendations = () => {
    if (!user) return
    setRecommendationLoading(true)
    setRecommendationError(null)
    setRecommendationRequest((request) => request + 1)
  }

  useEffect(() => {
    if (!query.trim()) return
    let active = true
    api(`/papers/search?q=${encodeURIComponent(query)}`).then((result) => { if (active) setPapers(result.items) }).catch((err) => { if (active) setPaperError(err.message) })
    api(`/users/search?q=${encodeURIComponent(query)}`).then((result) => { if (active) setUsers(result) }).catch((err) => { if (active) setUserError(err.message) })
    api(`/posts/search?q=${encodeURIComponent(query)}`).then((result) => { if (active) setPosts(result) }).catch((err) => { if (active) setPostError(err.message) })
    if (user) {
      api(`/communities?q=${encodeURIComponent(query)}`).then((result) => { if (active) setCommunities(result.items) }).catch((err) => { if (active) setCommunityError(err.message) })
      api(`/events?q=${encodeURIComponent(query)}`).then((result) => { if (active) setEvents(result.items) }).catch((err) => { if (active) setEventError(err.message) })
    }
    return () => { active = false }
  }, [query, user])
  const shownPapers = q ? papers : []
  const visibleRecommendations = recommendations.filter((paper) => typeof paper.similarity !== 'number' || paper.similarity > 0)
  const total = communities.length + shownPapers.length + events.length + users.length + posts.length
  const updateCommunityMembership = async (community) => {
    try {
      const result = await api(`/communities/${community.id}/membership`, { method: 'PUT', body: { joined: !community.joined } })
      setCommunities((current) => current.map((item) => item.id === community.id ? { ...item, joined: result.joined, member_count: item.member_count + (result.joined ? 1 : -1) } : item))
    } catch (err) { setCommunityError(err.message) }
  }
  const updateEventRegistration = async (event) => {
    try {
      await api(`/events/${event.id}/registration`, { method: 'PUT', body: { registered: !event.registered } })
      setEvents((current) => current.map((item) => item.id === event.id ? { ...item, registered: !event.registered, registration_count: item.registration_count + (event.registered ? -1 : 1) } : item))
    } catch (err) { setEventError(err.message) }
  }
  return (
    <div className="page">
      <PageHeader title={`Results for "${shortText(params.get('q'))}"`} sub={`${total} result${total === 1 ? '' : 's'}`} />
      {user && (
        <section className="recommendations" aria-labelledby="recommendations-title">
          <div className="recommendation-heading">
            <div>
              <h2 className="section-title" id="recommendations-title">
                Recommended For You
                {!recommendationLoading && !recommendationError && (
                  <span className="recs-count">{visibleRecommendations.length}</span>
                )}
              </h2>
              <p className="recommendation-description">Papers ranked by similarity to your saved research interests.</p>
            </div>
            <div className="recommendation-actions">
              <Link to="/settings" className="btn btn-ghost btn-sm">Manage interests</Link>
              <button type="button" className="btn btn-ghost btn-sm" onClick={refreshRecommendations} disabled={recommendationLoading}>
                {recommendationLoading ? 'Refreshing…' : 'Refresh Recommendations'}
              </button>
            </div>
          </div>
          {recommendationError && <p className="alert" role="alert">
            {recommendationError.message}
            {recommendationError.status ? ` (HTTP ${recommendationError.status})` : ''}
          </p>}
          {recommendationLoading
            ? <p className="muted-sm" role="status">Loading recommendations…</p>
            : recommendationError
              ? null
              : visibleRecommendations.length
                ? <div className="stack">{visibleRecommendations.map((paper) => <PublishedPaperCard key={paper.id} paper={paper} />)}</div>
                : <div className="panel empty"><h3>No matching recommendations yet</h3><p>No published papers scored above 0% for your saved interests yet. Add or update interests in Settings, or check back as more papers are approved.</p><Link to="/settings" className="btn btn-secondary btn-sm">Update interests</Link></div>}
        </section>
      )}
      {paperError && <p className="alert" role="alert">{paperError}</p>}
      {userError && <p className="alert" role="alert">{userError}</p>}
      {postError && <p className="alert" role="alert">{postError}</p>}
      {communityError && <p className="alert" role="alert">{communityError}</p>}
      {eventError && <p className="alert" role="alert">{eventError}</p>}
      {total === 0 && !paperError && <div className="panel empty"><h3>Nothing found</h3><p>Try a different word, like a topic or an author.</p></div>}
      {users.length > 0 && <><h2 className="section-title">Researchers</h2><div className="card-grid">{users.map((person) => <Link key={person.id} to={`/users/${person.id}`} className="panel researcher-card"><Avatar name={person.name} src={person.avatar_url} /><span><strong>{person.name}</strong><small>{person.institution || person.department || ROLE_LABEL[person.role]}</small></span></Link>)}</div></>}
      {posts.length > 0 && <><h2 className="section-title">Posts</h2><ul className="post-stack">{posts.map((post) => <PostCard key={post.id} post={post} viewerId={user?.id ?? null} viewerRole={user?.role ?? null} onLogout={onLogout}
        onUpdate={(updated) => setPosts((current) => current.map((item) => String(item.id) === String(updated.id) ? { ...item, ...updated } : item))}
        onRemove={(postId) => setPosts((current) => current.filter((item) => String(item.id) !== String(postId)))} />)}</ul></>}
      <QueryTopics query={query} />
      {shownPapers.length > 0 && <><h2 className="section-title">Research papers</h2><div className="stack">{shownPapers.map((paper) => <PublishedPaperCard key={paper.id} paper={paper} />)}</div></>}
      {communities.length > 0 && <><h2 className="section-title">Communities</h2><div className="card-grid">{communities.map((community) => <CommunityCard key={community.id} community={community} onMembership={updateCommunityMembership} />)}</div></>}
      {events.length > 0 && <><h2 className="section-title">Events</h2><div className="stack">{events.map((event) => <EventCard key={event.id} event={event} onRegister={updateEventRegistration} />)}</div></>}
      <p className="muted-sm search-foot"><Link to="/">Back to feed</Link></p>
    </div>
  )
}

const PROFILE_THEMES = ['navy', 'green', 'purple', 'maroon', 'charcoal']
const BADGE_ROLES = ['author', 'moderator', 'admin']
const CONTROL_TABS = [
  { key: 'security', label: 'Security', text: 'Password and signed-in devices', icon: LockKey },
  { key: 'privacy', label: 'Privacy', text: 'Messages, leaderboard and your data', icon: ShieldCheck },
  { key: 'notifications', label: 'Notifications', text: 'Alerts you receive', icon: Bell },
  { key: 'appearance', label: 'Appearance', text: 'Theme, text size and motion', icon: Palette },
  { key: 'account', label: 'Account', text: 'Account type and close friends', icon: IdentificationCard },
]
const COMPLETION_FIELD = { interests: 'research_interests' }

export function UserProfile({ user, onLogout, onUserUpdate }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const askToLogin = useLoginGate()
  const [profileParams] = useSearchParams()
  const pinnedPost = profileParams.get('post')
  const [result, setResult] = useState({ id: null, profile: null, error: '' })
  const [actionError, setActionError] = useState('')
  const [following, setFollowing] = useState({ busy: false })
  const [peopleState, setPeople] = useState({ profileId: null, tab: null, list: [] })
  const [tabState, setTabState] = useState({ profileId: null, tab: null })
  const [copied, setCopied] = useState(false)
  const [previewTheme, setPreviewTheme] = useState({ profileId: null, theme: null })
  const [control, setControl] = useState('security')
  const [focusField, setFocusField] = useState(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [viewState, setViewState] = useState({ profileId: null, view: null })
  const photoInput = useRef(null)
  const clearFocus = useCallback(() => setFocusField(null), [])
  useEffect(() => {
    let active = true
    const query = pinnedPost ? `?post=${encodeURIComponent(pinnedPost)}` : ''
    api(`/users/${encodeURIComponent(id)}${query}`)
      .then((profile) => { if (active) setResult({ id, profile, error: '' }) })
      .catch((err) => { if (active) setResult({ id, profile: null, error: err.message }) })
    return () => { active = false }
  }, [id, pinnedPost])

  const profile = result.id === id ? result.profile : null
  const isMe = Boolean(user) && Boolean(profile) && String(profile.id) === String(user.id)
  useEffect(() => {
    if (!profile || !location.hash) return undefined
    const timer = setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 0)
    return () => clearTimeout(timer)
  }, [profile])
  if (result.id === id && result.error) return <div className="page"><p className="alert" role="alert">{result.error}</p><Link to="/">Back to feed</Link></div>
  if (!profile) return <div className="page"><div className="panel empty" aria-busy="true">Loading profile…</div></div>

  const posts = profile.posts.map((post) => ({
    ...post, user_id: profile.id, author_name: profile.name, author_role: profile.role, author_avatar_url: profile.avatar_url,
  }))
  const setPosts = (update) => setResult((current) => ({ ...current, profile: { ...current.profile, posts: update(current.profile.posts) } }))
  const updatePost = (updated) => setPosts((list) => list.map((post) => String(post.id) === String(updated.id) ? { ...post, ...updated } : post))
  const removePost = (postId) => setResult((current) => ({
    ...current,
    profile: { ...current.profile, post_count: current.profile.post_count - 1, posts: current.profile.posts.filter((post) => String(post.id) !== String(postId)) },
  }))
  const patchProfile = (change) => setResult((current) => ({ ...current, profile: { ...current.profile, ...change } }))
  const toggleFollow = async () => {
    if (!user) return askToLogin?.('follow')
    setFollowing({ busy: true })
    setActionError('')
    try {
      const state = await api(`/users/${profile.id}/follow`, { method: 'PUT', body: { following: !profile.followed_by_me } })
      patchProfile(state)
    } catch (err) {
      if (err.status === 401 && onLogout) onLogout()
      else setActionError(err.message)
    } finally { setFollowing({ busy: false }) }
  }
  const people = String(peopleState.profileId) === String(profile.id) ? peopleState : { tab: null, list: [] }
  const activeTab = String(tabState.profileId) === String(profile.id) ? tabState.tab : null
  const setActiveTab = (next) => setTabState({ profileId: profile.id, tab: next })
  const showPeople = async (tab) => {
    if (people.tab === tab) return setPeople({ profileId: null, tab: null, list: [] })
    try {
      setPeople({ profileId: profile.id, tab, list: await api(`/users/${profile.id}/${tab}`) })
      setTimeout(() => document.getElementById('pv-people')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 0)
    } catch (err) { setActionError(err.message) }
  }
  const message = async () => {
    if (!user) return askToLogin?.('message')
    try {
      const conversation = await api('/messages/conversations', { method: 'POST', body: { userId: profile.id } })
      navigate(`/messages?conversation=${conversation.id}`)
    } catch (err) { setActionError(err.message) }
  }
  const hashView = { '#personal': 'personal', '#account': 'account', '#activity': 'activity' }[location.hash]
  const view = String(viewState.profileId) === String(profile.id) && viewState.view ? viewState.view : (hashView && (isMe || hashView === 'activity') ? hashView : pinnedPost || (location.hash && !hashView) ? 'activity' : 'overview')
  const setView = (next) => {
    setViewState({ profileId: profile.id, view: next })
    const stage = document.querySelector('.pv-stage')?.getBoundingClientRect()
    if (stage && stage.bottom < 0) window.scrollBy({ top: stage.bottom - 24, behavior: 'smooth' })
  }
  const openTab = (next) => { setActiveTab(next); setView('activity') }

  const tab = activeTab ?? (profile.papers?.length && !profile.posts.length && !pinnedPost ? 'papers' : 'posts')
  const joinedDate = new Date(profile.created_at)
  const joined = joinedDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const savedTheme = PROFILE_THEMES.includes(profile.profile_theme) ? profile.profile_theme : 'navy'
  const theme = !isMe && previewTheme.profileId === profile.id ? previewTheme.theme : savedTheme
  const changeTheme = async (next) => {
    if (!isMe) return setPreviewTheme({ profileId: profile.id, theme: next })
    const previous = savedTheme
    patchProfile({ profile_theme: next })
    try { await api('/me/profile-theme', { method: 'PUT', body: { theme: next } }) }
    catch (err) { patchProfile({ profile_theme: previous }); setActionError(err.message) }
  }
  const shareProfile = async () => {
    const url = `${location.origin}/users/${profile.id}`
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ title: profile.name, url })
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800) }
    } catch { setCopied(false) }
  }
  const uploadPhoto = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return setActionError('Photo must be 5 MB or smaller')
    setPhotoBusy(true)
    setActionError('')
    try {
      const form = new FormData()
      form.append('photo', file)
      const { avatar_url } = await api('/auth/me/photo', { method: 'PUT', body: form })
      patchProfile({ avatar_url })
      onUserUpdate?.({ ...user, avatar_url })
    } catch (err) { setActionError(err.message) } finally { setPhotoBusy(false) }
  }
  const removePhoto = async () => {
    if (!(await askConfirm({ title: 'Remove your photo?', message: 'Your initials will show instead.', confirmText: 'Remove' }))) return
    setPhotoBusy(true)
    try {
      await api('/auth/me/photo', { method: 'DELETE' })
      patchProfile({ avatar_url: null })
      onUserUpdate?.({ ...user, avatar_url: null })
    } catch (err) { setActionError(err.message) } finally { setPhotoBusy(false) }
  }
  const savedDetails = (updated) => {
    const { name, institution, department, bio, research_interests, skills, links } = updated
    patchProfile({ name, institution, department, bio, research_interests, skills, links })
    onUserUpdate?.({ ...user, ...updated })
  }
  const startField = (key) => {
    if (key === 'photo') return photoInput.current?.click()
    setView('personal')
    setFocusField(COMPLETION_FIELD[key] ?? key)
  }

  const completion = isMe ? profileCompletion(profile) : null
  const nextStep = completion?.missing[0]
  const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }
  const interests = profile.research_interests ?? []
  const skills = (profile.skills ?? []).filter((item) => !interests.includes(item))
  const links = profile.links ?? []
  const firstName = profile.name.split(' ')[0]
  const badge = BADGE_ROLES.includes(profile.role)
  const views = [
    ['overview', 'Overview', SquaresFour],
    ...(isMe ? [['personal', 'Personal info', UserCircle], ['account', 'Security', ShieldCheck]] : []),
    ['activity', 'Activity', Pulse, (profile.post_count ?? 0) + (profile.paper_count ?? 0)],
  ]
  const stats = [
    ['Posts', profile.post_count, Article, () => openTab('posts'), false],
    ['Papers', profile.paper_count, BookOpenText, () => openTab('papers'), false],
    ['Followers', profile.follower_count, UsersThree, () => showPeople('followers'), people.tab === 'followers'],
    ['Following', profile.following_count, UserPlus, () => showPeople('following'), people.tab === 'following'],
  ]
  const tileHead = (label, Icon) => <span className="pv-tile-head"><span className="pv-tile-chip"><Icon size={16} weight="fill" /></span>{label}</span>
  const institutionMark = (profile.institution || profile.department || '').split(/\s+/).filter((word) => /^[A-Za-z]/.test(word) && !/^(of|and|the|for)$/i.test(word)).slice(0, 2).map((word) => word[0].toUpperCase()).join('')

  return (
    <div className={`page profile-page pv pv-theme-${theme}`}>
      <header className="pv-stage">
        <div className="pv-stage-art" aria-hidden="true"><i /><i /><i /></div>
        <ResearchMap seed={`${profile.id}-${interests.join('|')}`} hubs={interests.length + 1} />
        <div className="pv-stage-top">
          <span className="pv-kicker">{isMe ? 'Your profile' : 'Researcher'}<b>No. {String(profile.id).padStart(5, '0')}</b></span>
          <div className="pv-themes" role="radiogroup" aria-label={isMe ? 'Profile theme' : 'Preview theme'}>
            {PROFILE_THEMES.map((option) => (
              <button key={option} type="button" role="radio" aria-checked={theme === option} aria-label={`${option} theme`} title={isMe ? `Use ${option}` : `Preview ${option}`}
                className={`pv-swatch pv-swatch-${option} ${theme === option ? 'is-active' : ''}`} onClick={() => changeTheme(option)} />
            ))}
          </div>
        </div>
        <div className="pv-stage-main">
          <div className={`pv-portrait ${photoBusy ? 'is-busy' : ''}`}>
            {isMe && (
              <svg className="pv-ring" viewBox="0 0 120 120" aria-hidden="true">
                <circle className="pv-ring-track" cx="60" cy="60" r="57" pathLength="100" />
                <circle className="pv-ring-fill" cx="60" cy="60" r="57" pathLength="100" strokeDasharray={`${completion.percent} 100`} />
              </svg>
            )}
            <Avatar name={profile.name} size="xl" src={profile.avatar_url} />
            {isMe && <>
              <button type="button" className="pv-portrait-edit" onClick={() => photoInput.current?.click()} disabled={photoBusy} aria-label={profile.avatar_url ? 'Change photo' : 'Upload photo'} title={profile.avatar_url ? 'Change photo' : 'Upload photo'}><Camera size={16} weight="bold" /></button>
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden onChange={uploadPhoto} />
            </>}
          </div>
          <div className="pv-identity">
            <h1>{profile.name}{badge && <SealCheck className="pv-badge" size={24} weight="fill" aria-label={`${ROLE_LABEL[profile.role]} account`} />}</h1>
            <p className="pv-headline">{[profile.department || profile.institution, ROLE_LABEL[profile.role] ?? 'Member'].filter(Boolean).join(' · ')}</p>
            <ul className="pv-meta">
              {isMe && <li title="Only you can see this"><EnvelopeSimple size={15} /> {user.email}</li>}
              {profile.institution && profile.department && <li><Buildings size={15} /> {profile.institution}</li>}
              <li><CalendarBlank size={15} /> Joined {joined}</li>
              {!isMe && profile.followed_by_me && <li className="pv-meta-tag"><Check size={13} weight="bold" /> You follow</li>}
            </ul>
            {isMe && profile.avatar_url && <button type="button" className="pv-text-btn" onClick={removePhoto} disabled={photoBusy}>Remove photo</button>}
          </div>
          <div className="pv-stage-side">
            {isMe && (
              <button type="button" className="pv-completion" onClick={() => (nextStep ? startField(nextStep[0]) : setView('personal'))}>
                <span className="pv-completion-num">{completion.percent}<sup>%</sup></span>
                <span className="pv-completion-text"><strong>Profile complete</strong><small>{nextStep ? nextStep[1] : 'Everything is filled in'}</small></span>
                <ArrowRight size={16} />
              </button>
            )}
            <div className="pv-actions">
              {isMe
                ? <button type="button" className="pv-btn pv-btn-light" onClick={() => setView('personal')}><PencilSimple size={16} /> Edit profile</button>
                : <>
                  <button type="button" className={`pv-btn ${profile.followed_by_me ? 'pv-btn-glass' : 'pv-btn-light'}`} onClick={toggleFollow} disabled={following.busy} aria-pressed={profile.followed_by_me}>
                    {profile.followed_by_me ? <><Check size={16} weight="bold" /> Following</> : <><UserPlus size={16} weight="bold" /> Follow</>}
                  </button>
                  <button type="button" className="pv-btn pv-btn-glass" onClick={message}><ChatCircle size={16} weight="bold" /> Message</button>
                </>}
              <button type="button" className="pv-btn pv-btn-glass pv-btn-icon" onClick={shareProfile} aria-label="Share profile" title={copied ? 'Link copied' : 'Copy profile link'}>
                {copied ? <Check size={17} weight="bold" /> : <Export size={17} />}
              </button>
            </div>
            {copied && <p className="pv-stage-note" role="status">Profile link copied</p>}
          </div>
        </div>
        {actionError && <p className="pv-stage-error" role="alert">{actionError}</p>}
      </header>

      <nav className="pv-nav" role="tablist" aria-label="Profile sections">
        {views.map(([key, label, Icon, count]) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? 'is-active' : ''} onClick={() => setView(key)}>
            <Icon size={15} weight={view === key ? 'fill' : 'bold'} /> {label}{count > 0 && <span>{count}</span>}
          </button>
        ))}
      </nav>

      {view === 'overview' && <div className="pv-view" key="overview">
      <section className="pv-bento" aria-label="Overview">
        <article className="pv-tile pv-about">
          <Quotes className="pv-about-mark" size={84} weight="fill" aria-hidden="true" />
          {tileHead('About', Quotes)}
          {profile.bio
            ? <ReadMore text={profile.bio} lines={4} className="pv-bio" />
            : <p className="pv-tile-empty">{isMe ? <>Tell people what you work on. <button type="button" onClick={() => startField('bio')}>Write a bio</button></> : `${firstName} has not written a bio yet.`}</p>}
        </article>

        <div className="pv-tile pv-stats" role="group" aria-label="Profile statistics">
          {stats.map(([label, value, Icon, onClick, pressed]) => (
            <button key={label} type="button" className={`pv-stat ${pressed ? 'is-active' : ''}`} onClick={onClick} aria-pressed={pressed}>
              <Icon className="pv-stat-icon" size={18} weight="duotone" aria-hidden="true" />
              <strong>{value ?? 0}</strong><span>{label}</span>
            </button>
          ))}
        </div>

        <article className="pv-tile pv-expertise">
          {tileHead('Expertise', Lightbulb)}
          {interests.length > 0 || skills.length > 0 ? <>
            {interests.length > 0 && <div className="pv-chip-group"><small>Research interests</small><MoreList items={interests} limit={6} className="pv-chips is-accent" render={(item) => <li key={item}>{item}</li>} /></div>}
            {skills.length > 0 && <div className="pv-chip-group"><small>Skills</small><MoreList items={skills} limit={6} className="pv-chips" render={(item) => <li key={item}>{item}</li>} /></div>}
          </> : <p className="pv-tile-empty">{isMe ? <button type="button" onClick={() => startField('interests')}>Add research interests</button> : 'Nothing listed yet.'}</p>}
        </article>

        <article className="pv-tile pv-affiliation">
          {tileHead('Affiliation', GraduationCap)}
          {profile.institution || profile.department ? <div className="pv-affil">
            <span className="pv-monogram" aria-hidden="true">{institutionMark || <GraduationCap size={22} />}</span>
            <span><strong>{profile.institution || profile.department}</strong>
              {profile.institution && profile.department && <small>{profile.department}</small>}</span>
          </div> : <p className="pv-tile-empty">{isMe ? <button type="button" onClick={() => startField('institution')}>Add affiliation</button> : 'Not added yet.'}</p>}
        </article>

        <article className="pv-tile pv-links">
          {tileHead('Links', LinkSimple)}
          {links.length ? <MoreList items={links} limit={3} moreLabel={links.length - 3 === 1 ? 'link' : 'links'} render={(item) => (
            <li key={item.url}><a href={item.url} target="_blank" rel="noreferrer" title={item.url}><span className="pv-link-dot" aria-hidden="true">{item.label.slice(0, 1).toUpperCase()}</span><span><strong>{item.label}</strong><small>{host(item.url)}</small></span><ArrowUpRight size={14} /></a></li>
          )} /> : <p className="pv-tile-empty">{isMe ? <button type="button" onClick={() => startField('links')}>Add a link</button> : 'No links yet.'}</p>}
        </article>

        {isMe ? (
          <article className="pv-tile pv-progress">
            {tileHead('Profile strength', CheckCircle)}
            <div className="pv-progress-body">
              <div className="pv-dial" role="progressbar" aria-valuenow={completion.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile strength" style={{ '--pv-pct': completion.percent }}>
                <strong>{completion.percent}<small>%</small></strong>
              </div>
              {completion.missing.length
                ? <ul className="pv-todo">{completion.missing.slice(0, 3).map(([key, label]) => <li key={key}><button type="button" onClick={() => startField(key)}><Circle size={14} /> {label}<ArrowRight size={13} /></button></li>)}</ul>
                : <p className="pv-done"><CheckCircle size={16} weight="fill" /> All done</p>}
            </div>
          </article>
        ) : (
          <article className="pv-tile pv-member">
            {tileHead('Member since', CalendarBlank)}
            <strong className="pv-year">{joinedDate.getFullYear()}</strong>
            <small>{joinedDate.toLocaleDateString(undefined, { month: 'long' })} · {ROLE_LABEL[profile.role] ?? 'Member'}</small>
          </article>
        )}
        <article className="pv-tile pv-heat-tile">
          {tileHead('Activity', Pulse)}
          <ActivityGrid activity={profile.activity} />
        </article>
      </section>

      {people.tab && (
        <section id="pv-people" className="pv-people">
          <header>
            <h2>{people.tab === 'followers' ? 'Followers' : 'Following'} <span>{people.list.length}</span></h2>
            <button type="button" className="pv-icon-btn" onClick={() => showPeople(people.tab)} aria-label="Close list"><X size={16} /></button>
          </header>
          {people.list.length === 0
            ? <p className="pv-tile-empty">{people.tab === 'followers' ? `No one follows ${isMe ? 'you' : firstName} yet.` : `${isMe ? 'You are' : `${firstName} is`} not following anyone yet.`}</p>
            : <MoreList items={people.list} limit={12} moreLabel={people.list.length - 12 === 1 ? 'person' : 'people'} render={(person) => (
              <li key={person.id}><Link to={`/users/${person.id}`}>
                <Avatar name={person.name} src={person.avatar_url} />
                <span><strong>{person.name}</strong><small>{person.institution || ROLE_LABEL[person.role]}</small></span>
              </Link></li>
            )} />}
        </section>
      )}

      {user && (
        <ProfileHighlights key={profile.id} profile={profile} isMe={isMe} backgrounds={BACKGROUNDS}
          renderViewer={({ groups, onClose, onDeleted }) => (
            <StoryViewer me={user} groups={groups} start={0} onClose={onClose} onSeen={() => {}} onDeleted={onDeleted} onAudience={() => {}} />
          )} />
      )}

      </div>}

      {isMe && view === 'personal' && (
        <section className="pv-view pv-personal" key="personal" aria-labelledby="pv-personal-title">
          <header className="pv-view-head">
            <h2 id="pv-personal-title">Personal information</h2>
            <p>Click Edit to change a field. <kbd>Esc</kbd> cancels.</p>
          </header>
          <PersonalDetails user={profile} email={user.email} focus={focusField} onFocusHandled={clearFocus} onSaved={savedDetails} />
        </section>
      )}

      {isMe && view === 'account' && (
        <section className="pv-view pv-control" key="account" aria-label="Account and security">
          <div className="pv-control-side">
            <div className="pv-control-nav" role="tablist" aria-label="Account settings">
              {CONTROL_TABS.map(({ key, label, text, icon: Icon }) => (
                <button key={key} type="button" role="tab" aria-selected={control === key} className={control === key ? 'is-active' : ''} onClick={() => setControl(key)} title={text}>
                  <span className="pv-control-icon"><Icon size={17} weight={control === key ? 'fill' : 'regular'} /></span>
                  <strong>{label}</strong>
                </button>
              ))}
            </div>
            <Link to="/settings?tab=account" className="pv-more">More settings <ArrowRight size={14} /></Link>
          </div>
          <div className="pv-control-panel" key={control} role="tabpanel" aria-label={CONTROL_TABS.find((item) => item.key === control).label}>
            {control === 'security' && <><PasswordSection user={user} /><SessionsSection /></>}
            {control === 'privacy' && <PrivacySection />}
            {control === 'notifications' && <NotificationsSection />}
            {control === 'appearance' && <><ThemeSection /><DisplaySection /></>}
            {control === 'account' && <><AccountTypeSection user={user} onUserUpdate={onUserUpdate} /><CloseFriendsSection user={user} /></>}
          </div>
        </section>
      )}

      {view === 'activity' && <section className="pv-view pv-activity" key="activity" aria-label="Activity">
        <div className="pv-activity-head">
          <div className="pv-tabs" role="tablist" aria-label="Profile content">
            <button role="tab" aria-selected={tab === 'posts'} className={tab === 'posts' ? 'is-active' : ''} onClick={() => setActiveTab('posts')}>Posts <span>{profile.post_count ?? 0}</span></button>
            <button role="tab" aria-selected={tab === 'papers'} className={tab === 'papers' ? 'is-active' : ''} onClick={() => setActiveTab('papers')}>Papers <span>{profile.paper_count ?? 0}</span></button>
          </div>
        </div>

        {tab === 'posts' ? (
          posts.length === 0
            ? <div className="pv-empty">
              <span className="pv-empty-icon"><ChatCircle size={22} /></span>
              <h3>{isMe ? 'You have not posted yet' : 'No posts yet'}</h3>
              <p>{isMe ? 'Share an update, a question or something you are reading.' : `${firstName} has not shared anything yet.`}</p>
              {isMe && <Link to="/" className="pv-btn pv-btn-solid">Write your first post</Link>}
            </div>
            : <ul className="post-stack">{posts.map((post) => <PostCard key={post.id} post={post} viewerId={user?.id ?? null} viewerRole={user?.role ?? null} onUpdate={updatePost} onRemove={removePost} onLogout={onLogout} />)}</ul>
        ) : (
          profile.papers?.length
            ? <ol className="pv-papers">
              {profile.papers.map((paper, index) => <li key={paper.id}>
                <Link to={`/articles/${paper.id}`}>
                  <span className="pv-paper-index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="pv-paper-body">
                    <span className="pv-paper-top">
                      <span>{paper.domain}</span>
                      {paper.coauthored && <em>Co-author</em>}
                      <time>{new Date(paper.published_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</time>
                    </span>
                    <strong>{paper.title}</strong>
                    <span className="pv-paper-meta"><span><Heart size={14} /> {paper.like_count}</span><span><ChatCircle size={14} /> {paper.comment_count}</span></span>
                  </span>
                  <ArrowUpRight className="pv-paper-go" size={18} />
                </Link>
              </li>)}
            </ol>
            : <div className="pv-empty">
              <span className="pv-empty-icon"><BookOpenText size={22} /></span>
              <h3>No published papers yet</h3>
              <p>{isMe ? (user.role === 'author' ? 'Use Submit paper at the top of the page. Papers you publish or co-author appear here after peer review.' : 'Switch to an Author account to submit papers.') : 'Published and co-authored papers will appear here.'}</p>
            </div>
        )}
      </section>}
    </div>
  )
}
