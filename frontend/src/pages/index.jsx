import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import PasswordInput from '../components/PasswordInput'
import { Link, NavLink, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Users, MapPin, Clock, FilePdf, Copy, Check, PaperPlaneRight, UploadSimple,
  ChatCircle, SealCheck, CaretDown, Plus, X, Bell, Trash, UserPlus, BookmarkSimple,
  MagicWand, CheckCircle, Circle, Warning, MagnifyingGlass, ArrowRight, ArrowLeft, BookOpenText, PenNib,
  UserCircle, Palette, IdentificationCard, LockKey, ShareNetwork, EyeSlash, ArrowCounterClockwise, Question,
  Crown, UsersThree, ShieldCheck, BellSlash, DownloadSimple, UserCheck,
  Camera, Sparkle, Pulse, Article, Hash, SquaresFour, SortAscending, Flag, Checks, GearSix,
  SlidersHorizontal, ArrowSquareOut, LinkSimple, ArrowsClockwise, ThumbsUp,
} from '@phosphor-icons/react'
import '../papers.css'
import Crossfade from '../components/Crossfade'
import { CommunityGridSkeleton, EventListSkeleton, Fill, InboxSkeleton, Line, Lines, MyPapersSkeleton, NotificationListSkeleton, PaperGridSkeleton, RecGridSkeleton } from '../components/Skeletons'
import { Avatar, PageHeader } from '../components/ui'
import PostCard, { PostActions } from '../components/PostCard'
import { StoryViewer } from '../components/Stories'
import { BACKGROUNDS } from '../components/story-kit'
import { ProfileHighlights } from '../components/StoryExtras'
import { ROLE_LABEL, hueFor, messagePreview, sharedReelId, shortText, timeAgo } from '../format'
import { apa, bibtex } from '../cite'
import { FAQ } from '../content'
import { api, apiBlob } from '../api'
import { usePageTitle } from '../pageTitle'
import { askConfirm } from '../components/confirm'
import { recordView } from '../views'
import useChat from '../useChat'
import PaperChatThread, { AiMark } from './ChatPage'
import { ButtonColorsSection, DisplaySection, PasswordSection, ProfileColorSection, SessionsSection, ThemeSection } from '../components/AccountSettings'
import MyReports from '../components/MyReports'
import SavedToast from '../components/SavedToast'
import { AccountOverview, ProfileForm } from '../components/ProfileSettings'
import { ActivityGrid } from '../components/ProfileArt'
import { MoreList } from '../components/ReadMore'
import ProfileCardEditor from '../components/ProfileCardEditor'
import ProgressButton from '../components/ProgressButton'
import { cardPresentation, cleanCard } from '../profileCard'
import { AboutCard, HeroActions, MemberCard, ProfileFeed, ProfileStats, PromoBanner, QuickLinks, RecentActivity } from '../components/ProfileDashboard'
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
import { useDebounced } from '../useDebounced'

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
  const search = useDebounced(query.trim())
  const requestKey = `${search}:${communityPage}:${refresh}`
  useEffect(() => {
    let active = true
    api(`/communities?q=${encodeURIComponent(search)}&page=${communityPage}`)
      .then((response) => { if (active) setResult({ key: requestKey, items: response.items, error: '', hasMore: response.hasMore }) })
      .catch((err) => { if (active) setResult({ key: requestKey, items: [], error: err.message, hasMore: false }) })
    return () => { active = false }
  }, [search, communityPage, requestKey])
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
      <Crossfade loading={loading} skeleton={<CommunityGridSkeleton />}>{visible.length ? <div className="docs-grid community-grid">{visible.map((community) => <CommunityCard key={community.id} community={community} hidden={isHidden(community)} onMembership={membership} onShare={share} onHide={hide} onRestore={restore} />)}</div> : <div className="panel empty"><h3>{showHidden ? 'Nothing removed on this device' : query ? 'No communities match your search' : 'No communities yet'}</h3></div>}</Crossfade>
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
  const [posted, setPosted] = useState(0)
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
    try { await api(`/communities/${id}/posts`, { method: 'POST', body: { body } }); setPosted((count) => count + 1); setBody(''); setPage(1); await load() }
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
        ? <form className="panel composer community-post-form" onSubmit={post}><Avatar name={user.name} src={user.avatar_url} /><div className="composer-main"><label htmlFor="community-post-body" className="sr-only">Start a discussion</label><textarea id="community-post-body" rows={2} maxLength={5000} required value={body} onChange={(e) => setBody(e.target.value)} placeholder="Start a discussion: a question, an update or a collaboration idea" /><div className="composer-foot"><ProgressButton className="btn btn-primary btn-sm" busy={saving} done={posted} doneLabel="Posted" disabled={!body.trim()}>Post</ProgressButton></div></div></form>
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
  const [filtersOpen, setFiltersOpen] = useState(() => Boolean(urlParams.get('author') || urlParams.get('tag') || urlParams.get('domain')))
  return <ArticlesPage key={urlParams.toString()} user={user} filtersOpen={filtersOpen} setFiltersOpen={setFiltersOpen} />
}

const DEFAULT_SORT = 'newest'

function readFiltersFromParams(params) {
  return {
    q: params.get('q') ?? '',
    author: params.get('author') ?? '',
    domain: params.get('domain') ?? '',
    tag: params.get('tag') ?? '',
    sort: params.get('sort') || DEFAULT_SORT,
  }
}

function ArticlesPage({ user, filtersOpen, setFiltersOpen }) {
  const [urlParams, setUrlParams] = useSearchParams()
  const [categories, setCategories] = useState([])
  const [categoryError, setCategoryError] = useState('')
  const [draft, setDraft] = useState(() => readFiltersFromParams(urlParams))
  const [reloadTick, setReloadTick] = useState(0)
  const [result, setResult] = useState({ url: '', data: null, error: '' })

  const applied = readFiltersFromParams(urlParams)
  const page = Math.max(1, Number.parseInt(urlParams.get('page') ?? '1', 10) || 1)

  useEffect(() => {
    api('/papers/categories').then(setCategories).catch((err) => setCategoryError(err.message))
  }, [])

  const apiParams = new URLSearchParams({ page: String(page), limit: '12', sort: applied.sort })
  for (const field of ['q', 'author', 'domain', 'tag']) if (applied[field].trim()) apiParams.set(field, applied[field].trim())
  const requestUrl = `/papers/search?${apiParams}`

  useEffect(() => {
    let active = true
    api(requestUrl)
      .then((data) => { if (active) setResult({ url: `${requestUrl}#${reloadTick}`, data, error: '' }) })
      .catch((err) => { if (active) setResult({ url: `${requestUrl}#${reloadTick}`, data: null, error: err.message }) })
    return () => { active = false }
  }, [requestUrl, reloadTick])

  const commitParams = (nextFilters, nextPage = 1) => {
    const next = new URLSearchParams()
    for (const field of ['q', 'author', 'domain', 'tag']) {
      const value = (nextFilters[field] ?? '').trim()
      if (value) next.set(field, value)
    }
    if (nextFilters.sort && nextFilters.sort !== DEFAULT_SORT) next.set('sort', nextFilters.sort)
    if (nextPage > 1) next.set('page', String(nextPage))
    setUrlParams(next)
  }

  const loading = result.url !== `${requestUrl}#${reloadTick}`
  const data = loading ? null : result.data
  const error = loading ? '' : result.error

  const activeChips = [
    applied.q.trim() && { field: 'q', label: 'Search', value: applied.q.trim() },
    applied.domain.trim() && { field: 'domain', label: 'Category', value: applied.domain.trim() },
    applied.author.trim() && { field: 'author', label: 'Author', value: applied.author.trim() },
    applied.tag.trim() && { field: 'tag', label: 'Tag', value: applied.tag.trim() },
  ].filter(Boolean)
  const filtered = activeChips.length > 0

  const updateDraft = (field, value) => setDraft((current) => ({ ...current, [field]: value }))
  const apply = (event) => {
    event?.preventDefault()
    commitParams(draft, 1)
  }
  const applyFieldNow = (field, value) => {
    const next = { ...applied, [field]: value }
    setDraft((current) => ({ ...current, [field]: value }))
    commitParams(next, 1)
  }
  const removeFilter = (field) => {
    const next = { ...applied, [field]: '' }
    setDraft((current) => ({ ...current, [field]: '' }))
    commitParams(next, 1)
  }
  const clearFilters = () => {
    const cleared = { q: '', author: '', domain: '', tag: '', sort: applied.sort }
    setDraft(cleared)
    commitParams(cleared, 1)
  }
  const goToPage = (nextPage) => {
    commitParams(applied, Math.max(1, nextPage))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1
  const rangeStart = data && data.total > 0 ? (data.page - 1) * data.limit + 1 : 0
  const rangeEnd = data && data.total > 0 ? Math.min(data.page * data.limit, data.total) : 0

  return (
    <div className="page papers-page">
      <PageHeader
        title="Papers"
        sub="Browse published research, keep a reading list and follow your own submissions."
      />
      {user && <PapersTabs />}

      <form className="papers-toolbar" onSubmit={apply} role="search" aria-label="Search and filter papers">
        <div className="papers-search-row">
          <div className="papers-search-input">
            <label htmlFor="paper-query" className="sr-only">Search papers</label>
            <MagnifyingGlass size={18} className="papers-search-icon" aria-hidden="true" />
            <SuggestBox
              id="paper-query"
              showPeople={false}
              value={draft.q}
              onChange={(value) => updateDraft('q', value)}
              onSubmit={() => commitParams(draft, 1)}
              placeholder="Title, abstract, DOI or keyword"
              inputProps={{ maxLength: 200 }}
            />
          </div>
          <div className="papers-search-actions">
            <button
              type="button"
              className="papers-filter-toggle"
              aria-expanded={filtersOpen}
              aria-controls="papers-filter-panel"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span>Filters</span>
              {activeChips.filter((c) => c.field !== 'q').length > 0 && (
                <span className="papers-filter-badge">{activeChips.filter((c) => c.field !== 'q').length}</span>
              )}
            </button>
            <button className="btn btn-primary papers-search-submit" type="submit">
              <MagnifyingGlass size={16} weight="bold" aria-hidden="true" />
              <span>Search</span>
            </button>
          </div>
        </div>

        {filtersOpen && (
          <div id="papers-filter-panel" className="papers-filter-grid">
            <div className="papers-filter-field">
              <label htmlFor="paper-domain"><SquaresFour size={13} aria-hidden="true" /> Category</label>
              <select id="paper-domain" value={draft.domain} onChange={(event) => applyFieldNow('domain', event.target.value)}>
                <option value="">All categories</option>
                {categories.map((domain) => <option key={domain} value={domain}>{domain}</option>)}
              </select>
            </div>
            <div className="papers-filter-field">
              <label htmlFor="paper-author"><UserCircle size={13} aria-hidden="true" /> Author</label>
              <input
                id="paper-author"
                maxLength={120}
                value={draft.author}
                onChange={(event) => updateDraft('author', event.target.value)}
                placeholder="Author"
              />
            </div>
            <div className="papers-filter-field">
              <label htmlFor="paper-tag"><Hash size={13} aria-hidden="true" /> Tag</label>
              <input
                id="paper-tag"
                maxLength={40}
                value={draft.tag}
                onChange={(event) => updateDraft('tag', event.target.value)}
                placeholder="Tag"
              />
            </div>
            <div className="papers-filter-field">
              <label htmlFor="paper-sort"><SortAscending size={13} aria-hidden="true" /> Sort by</label>
              <select id="paper-sort" value={draft.sort} onChange={(event) => applyFieldNow('sort', event.target.value)}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="title_asc">Title A-Z</option>
                <option value="title_desc">Title Z-A</option>
              </select>
            </div>
          </div>
        )}
        {categoryError && <p className="field-error" role="status">Categories could not be loaded.</p>}
      </form>

      {activeChips.length > 0 && (
        <div className="papers-active-filters" role="region" aria-label="Active filters">
          <span className="papers-active-label">Active:</span>
          {activeChips.map((chip) => (
            <span key={chip.field} className="papers-chip">
              <span><strong>{chip.label}:</strong> {shortText(chip.value, 28)}</span>
              <button type="button" onClick={() => removeFilter(chip.field)} aria-label={`Remove ${chip.label} filter`}>
                <X size={12} weight="bold" />
              </button>
            </span>
          ))}
          <button type="button" className="papers-clear-all" onClick={clearFilters}>Clear all</button>
        </div>
      )}

      {user && !filtered && page === 1 && <Recommendations />}
      {filtered && <QueryTopics query={applied.q || applied.tag || applied.domain} />}

      <div className="papers-list-head">
        <h2>{filtered ? 'Search results' : 'All papers'}</h2>
        {!loading && data && (
          <span className="papers-list-count">
            {data.total === 0 ? '0 papers' : `${rangeStart}-${rangeEnd} of ${data.total}`}
          </span>
        )}
      </div>

      {error && (
        <div className="alert papers-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReloadTick((tick) => tick + 1)}>
            <ArrowsClockwise size={14} /> Retry
          </button>
        </div>
      )}

      <Crossfade loading={loading} skeleton={<PaperGridSkeleton count={6} />}>
      {(data?.items ?? []).length > 0 && (
        <div className="paper-grid-redesign">
          {data.items.map((paper) => <PublishedPaperCard key={paper.id} paper={paper} />)}
        </div>
      )}

      {!error && data?.total === 0 && (
        <div className="papers-empty">
          <span className="papers-empty-icon" aria-hidden="true"><Article size={22} /></span>
          <h3>No papers found</h3>
                    {filtered && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
              Clear all filters
            </button>
          )}
        </div>
      )}
      </Crossfade>

      {!loading && data?.total > data?.limit && (
        <nav className="papers-pagination" aria-label="Papers pagination">
          <div className="papers-pagination-controls">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => goToPage(page - 1)} disabled={page <= 1}>
              <ArrowLeft size={14} /> Previous
            </button>
            <span className="papers-pagination-page">Page {data.page} of {totalPages}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => goToPage(page + 1)} disabled={!data.hasMore}>
              Next <ArrowRight size={14} />
            </button>
          </div>
        </nav>
      )}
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
  const pubDate = parseDate(paper.publication_date) ?? new Date(paper.published_at ?? paper.reviewed_at ?? paper.created_at)
  const doiUrl = paper.doi ? `https://doi.org/${encodeURIComponent(paper.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''))}` : ''
  const hasSim = typeof paper.similarity === 'number' && Number.isFinite(paper.similarity)
  const simPct = hasSim ? Math.max(0, Math.min(100, paper.similarity)) : 0
  const simLabel = hasSim ? `${Math.round(simPct * 10) / 10}%` : ''
  const simTier = simPct >= 60 ? 'high' : simPct >= 30 ? 'medium' : 'low'
  return (
    <article className="paper-card-v2">
      <div className="paper-card-v2-meta">
        {paper.domain ? <span className="paper-card-v2-domain">{paper.domain}</span> : <span />}
        {hasSim
          ? <span className={`rec-sim-badge is-${simTier}`} title="Match with your research interests">{simLabel} match</span>
          : <time dateTime={paper.publication_date ?? paper.published_at ?? paper.created_at}>
            {pubDate.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
          </time>}
      </div>
      <h3 className="paper-card-v2-title">
        <Link to={`/articles/${paper.id}`}>{paper.title}</Link>
      </h3>
      {authorNames.length > 0 && <p className="paper-card-v2-authors">{authorNames.join(', ')}</p>}
      <p className="paper-card-v2-abstract">{paper.abstract}</p>
      {tags.length > 0 && (
        <div className="paper-card-v2-tags">
          {tags.slice(0, 3).map((tag) => (
            <Link key={tag} className="paper-card-v2-tag" to={`/articles?tag=${encodeURIComponent(tag)}`}>
              #{tag}
            </Link>
          ))}
          {tags.length > 3 && <span className="paper-card-v2-tag-more">+{tags.length - 3}</span>}
        </div>
      )}
      {hasSim ? (
        <div className="rec-sim-bar" aria-hidden="true">
          <span className={`is-${simTier}`} style={{ width: `${simPct}%` }} />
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
      <div className="paper-card-v2-foot">
        <Link className="paper-card-v2-read" to={`/articles/${paper.id}`}>
          <BookOpenText size={15} aria-hidden="true" /> Read paper
        </Link>
        {doiUrl && !onRemove && (
          <a className="paper-card-v2-doi" href={doiUrl} target="_blank" rel="noreferrer" aria-label={`Open DOI for ${paper.title}`}>
            DOI <ArrowSquareOut size={12} aria-hidden="true" />
          </a>
        )}
        {onRemove && (
          <button type="button" className="btn btn-ghost btn-sm paper-card-v2-remove" onClick={() => onRemove(paper)} aria-label={`Remove ${paper.title} from saved`}>
            <BookmarkSimple size={14} weight="fill" /> Remove
          </button>
        )}
      </div>
    </article>
  )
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

function CitationCard({ paper }) {
  const [format, setFormat] = useState('apa')
  const [copied, setCopied] = useState(false)
  const pubDate = parseDate(paper.publication_date ?? paper.published_at ?? paper.reviewed_at ?? paper.created_at)
  const meta = {
    authors: (paper.authors ?? []).map((a) => typeof a === 'string' ? a : a?.name).filter(Boolean),
    year: pubDate ? String(pubDate.getFullYear()) : '',
    title: paper.title,
    journal: paper.domain ? `SNARP · ${paper.domain}` : 'SNARP',
    doi: paper.doi ? paper.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '') : '',
  }
  const text = format === 'apa' ? apa(meta) : bibtex(meta)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch { /* ignore */ }
  }

  return (
    <section className="pdt-side-card" aria-label="Cite this paper">
      <h3>Cite this paper</h3>
      <div className="pdt-cite-tabs" role="tablist" aria-label="Citation format">
        <button type="button" role="tab" aria-selected={format === 'apa'} className={format === 'apa' ? 'active' : ''} onClick={() => setFormat('apa')}>APA</button>
        <button type="button" role="tab" aria-selected={format === 'bibtex'} className={format === 'bibtex' ? 'active' : ''} onClick={() => setFormat('bibtex')}>BibTeX</button>
      </div>
      <pre className={`pdt-cite-box ${format === 'bibtex' ? 'bibtex' : ''}`}>{text}</pre>
      <button type="button" className="btn btn-secondary btn-sm" style={{ width: '100%', justifyContent: 'center' }} onClick={copy}>
        {copied ? <Check size={14} weight="bold" /> : <Copy size={14} />}
        {copied ? 'Citation copied' : `Copy ${format === 'apa' ? 'APA' : 'BibTeX'}`}
      </button>
    </section>
  )
}

function PaperDetailSkeleton() {
  return (
    <div className="page pdt-page sk-card" aria-hidden="true">
      <div className="pdt-topbar">
        <Fill className="pdt-back"><ArrowLeft size={15} /> Back to papers</Fill>
        <div className="pdt-topbar-actions">
          <Fill className="btn btn-ghost btn-sm"><LinkSimple size={14} /> Copy link</Fill>
          <Fill className="btn btn-ghost btn-sm"><ShareNetwork size={14} /> Share</Fill>
        </div>
      </div>
      <div className="pdt-layout">
        <div className="pdt-main">
          <article className="pdt-article">
            <header>
              <div className="pdt-header-meta">
                <Fill className="pdt-domain">Engineering</Fill>
                <Fill as="time">Published 2 January 2027</Fill>
              </div>
              <h1 className="pdt-title"><Line w="94%" /><Line w="58%" /></h1>
              <div className="pdt-authors">
                <Fill className="pdt-author-chip"><span className="pdt-author-name">Researcher name</span></Fill>
                <Fill className="pdt-author-chip"><span className="pdt-author-name">Co-author</span></Fill>
              </div>
            </header>
            <section className="pdt-section">
              <h2 className="pdt-section-title"><Fill>Abstract</Fill></h2>
              <p className="pdt-abstract"><Lines count={4} /></p>
            </section>
            <section className="pdt-section">
              <h2 className="pdt-section-title"><Fill>Keywords</Fill></h2>
              <div className="pdt-tags">
                <Fill className="pdt-tag"><Hash size={12} />research</Fill>
                <Fill className="pdt-tag"><Hash size={12} />topic</Fill>
                <Fill className="pdt-tag"><Hash size={12} />method</Fill>
              </div>
            </section>
            <section className="pdt-section">
              <h2 className="pdt-section-title"><Fill>Full paper</Fill></h2>
              <div className="pdf-attach">
                <div className="pdf-attach-row">
                  <span className="pdf-attach-icon sk-fill"><FilePdf size={22} /></span>
                  <span className="pdf-attach-info"><Line w="40%" /><Line w="28%" /></span>
                  <span className="pdf-attach-actions">
                    <Fill className="btn btn-primary btn-sm">Read PDF</Fill>
                    <Fill className="btn btn-ghost btn-sm">Download</Fill>
                  </span>
                </div>
              </div>
            </section>
          </article>
          <section className="pdt-discussion">
            <div className="pdt-discussion-head">
              <h2><Fill>Discussion</Fill></h2>
              <Fill className="pdt-discussion-count">0 comments</Fill>
            </div>
            <div className="post-actions">
              <Fill as="button"><ThumbsUp size={16} /> 0</Fill>
              <Fill as="button"><ChatCircle size={16} /> 0</Fill>
              <Fill as="button">Share</Fill>
              <Fill as="button">Save</Fill>
            </div>
          </section>
        </div>
        <aside className="pdt-aside">
          <section className="pdt-side-card">
            <h3><Fill>Actions</Fill></h3>
            <div className="pdt-side-actions"><Fill className="btn btn-secondary btn-sm">Ask about this paper</Fill></div>
          </section>
          <section className="pdt-side-card">
            <h3><Fill>Details</Fill></h3>
            <dl className="pdt-meta-list">
              {['Research domain', 'Published', 'Submitted by'].map((label) => (
                <div key={label} className="pdt-meta-row">
                  <dt><Fill>{label}</Fill></dt>
                  <dd><Line w="52%" /></dd>
                </div>
              ))}
            </dl>
            <div className="pdt-stats-row">
              {['Views', 'Likes', 'Comments'].map((label) => (
                <div key={label} className="pdt-stat"><strong><Fill>00</Fill></strong><span><Fill>{label}</Fill></span></div>
              ))}
            </div>
          </section>
          <section className="pdt-side-card">
            <h3><Fill>Cite this paper</Fill></h3>
            <div className="pdt-cite-tabs"><Fill as="button">APA</Fill><Fill as="button">BibTeX</Fill></div>
            <pre className="pdt-cite-box"><Lines count={3} /></pre>
          </section>
        </aside>
      </div>
      <section className="related-sec">
        <header className="related-sec-head"><h2><Fill>Related papers</Fill></h2></header>
        <RecGridSkeleton count={4} className="related-grid" />
      </section>
    </div>
  )
}

export function PaperDetail({ user, onLogout }) {
  const { id } = useParams()
  const [result, setResult] = useState({ id: null, paper: null, error: '' })
  const [linkCopied, setLinkCopied] = useState(false)
  const [doiCopied, setDoiCopied] = useState(false)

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
  usePageTitle(paper?.title)
  if (result.id === id && result.error) {
    return (
      <div className="page pdt-page">
        <div className="pdt-topbar">
          <Link className="pdt-back" to="/articles"><ArrowLeft size={15} /> Back to papers</Link>
        </div>
        <p className="alert" role="alert">{result.error}</p>
      </div>
    )
  }
  if (!paper) return <Crossfade loading skeleton={<PaperDetailSkeleton />} />
  const mine = Boolean(user) && (String(paper.user_id) === String(user.id) || (paper.authors ?? []).some((author) => author?.user_id != null && String(author.user_id) === String(user.id)))
  const publishedRaw = paper.publication_date ?? paper.published_at ?? paper.reviewed_at ?? paper.created_at
  const publishedLabel = formatDate(publishedRaw, { day: 'numeric', month: 'long', year: 'numeric' })
  const cleanDoi = paper.doi ? paper.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '') : ''
  const doiUrl = cleanDoi ? `https://doi.org/${encodeURIComponent(cleanDoi)}` : ''

  const copyLink = async () => {
    const url = window.location.href
    try {
      await navigator.clipboard.writeText(url)
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 1800)
    } catch { /* ignore */ }
  }

  const sharePaper = async () => {
    const url = window.location.href
    if (navigator.share) {
      try {
        await navigator.share({ title: paper.title, text: paper.abstract?.slice(0, 140), url })
        return
      } catch (err) {
        if (err.name === 'AbortError') return
      }
    }
    copyLink()
  }

  const copyDoi = async () => {
    try {
      await navigator.clipboard.writeText(cleanDoi)
      setDoiCopied(true)
      setTimeout(() => setDoiCopied(false), 1800)
    } catch { /* ignore */ }
  }

  return (
    <Crossfade loading={false} skeleton={<PaperDetailSkeleton />}>
    <div className="page pdt-page">
      <div className="pdt-topbar">
        <Link className="pdt-back" to="/articles">
          <ArrowLeft size={15} aria-hidden="true" /> Back to papers
        </Link>
        <div className="pdt-topbar-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={copyLink}>
            {linkCopied ? <Check size={14} weight="bold" /> : <LinkSimple size={14} />}
            {linkCopied ? 'Link copied' : 'Copy link'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={sharePaper}>
            <ShareNetwork size={14} /> Share
          </button>
        </div>
      </div>

      <div className="pdt-layout">
        <div className="pdt-main">
          <article className="pdt-article">
            <header>
              <div className="pdt-header-meta">
                {paper.domain && (
                  <Link className="pdt-domain" to={`/articles?domain=${encodeURIComponent(paper.domain)}`}>
                    {paper.domain}
                  </Link>
                )}
                <time dateTime={publishedRaw}>Published {publishedLabel}</time>
                {paper.reviewer_count > 0 && (
                  <span className="pdt-peer-pill">
                    <SealCheck size={14} weight="fill" aria-hidden="true" />
                    Peer reviewed · {paper.reviewer_count} reviewer{paper.reviewer_count === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              <h1 className="pdt-title">{paper.title}</h1>

              {(paper.authors ?? []).length > 0 && (
                <div className="pdt-authors" aria-label="Authors">
                  {(paper.authors ?? []).map((author, i) => {
                    const name = typeof author === 'string' ? author : author.name
                    const affiliation = typeof author === 'string' ? '' : author.affiliation
                    const content = (
                      <>
                        <span className="pdt-author-name">{name}</span>
                        {affiliation && <span className="pdt-author-aff">{affiliation}</span>}
                      </>
                    )
                    return author?.user_id
                      ? <Link key={i} to={`/users/${author.user_id}`} className="pdt-author-chip">{content}</Link>
                      : <span key={i} className="pdt-author-chip">{content}</span>
                  })}
                </div>
              )}

            </header>

            <section className="pdt-section" aria-labelledby="pdt-abstract-heading">
              <h2 id="pdt-abstract-heading" className="pdt-section-title">Abstract</h2>
              <p className="pdt-abstract">{paper.abstract}</p>
            </section>

            {paper.tags?.length > 0 && (
              <section className="pdt-section" aria-labelledby="pdt-keywords-heading">
                <h2 id="pdt-keywords-heading" className="pdt-section-title">Keywords</h2>
                <div className="pdt-tags">
                  {paper.tags.map((tag) => (
                    <Link key={tag} className="pdt-tag" to={`/articles?tag=${encodeURIComponent(tag)}`}>
                      <Hash size={12} aria-hidden="true" />{tag}
                    </Link>
                  ))}
                </div>
              </section>
            )}

            <section className="pdt-section" aria-labelledby="pdt-pdf-heading">
              <h2 id="pdt-pdf-heading" className="pdt-section-title">Full paper</h2>
              <PdfAttachment paperId={paper.id} filename={paper.pdf_filename} size={paper.pdf_size} title={paper.title} />
            </section>
          </article>

          <section className="pdt-discussion" aria-label="Discussion">
            <div className="pdt-discussion-head">
              <h2>Discussion</h2>
              <span className="pdt-discussion-count">
                {paper.comment_count ?? 0} comment{paper.comment_count === 1 ? '' : 's'}
              </span>
            </div>
            <PostActions
              post={paper}
              kind="paper"
              viewerId={user?.id ?? null}
              canModerate={Boolean(user && ['admin', 'moderator'].includes(user.role))}
              onLogout={onLogout}
              onUpdate={(updated) => setResult((current) => ({ ...current, paper: { ...current.paper, ...updated } }))}
            />
          </section>
        </div>

        <aside className="pdt-aside" aria-label="Paper details and actions">
          <section className="pdt-side-card">
            <h3>Actions</h3>
            <div className="pdt-side-actions">
              <AskAboutPaper paperId={paper.id} isGuest={!user} />
              {user && !mine && <ReportPaper paperId={paper.id} />}
            </div>
          </section>

          <section className="pdt-side-card">
            <h3>Details</h3>
            <dl className="pdt-meta-list">
              {paper.domain && (
                <div className="pdt-meta-row">
                  <dt>Research domain</dt>
                  <dd>{paper.domain}</dd>
                </div>
              )}
              <div className="pdt-meta-row">
                <dt>Published</dt>
                <dd>{publishedLabel}</dd>
              </div>
              {paper.submitter_name && (
                <div className="pdt-meta-row">
                  <dt>Submitted by</dt>
                  <dd>{paper.submitter_name}</dd>
                </div>
              )}
              {cleanDoi && (
                <div className="pdt-meta-row">
                  <dt>DOI</dt>
                  <dd className="pdt-doi-row">
                    <a href={doiUrl} target="_blank" rel="noreferrer" title={cleanDoi}>{cleanDoi}</a>
                    <button type="button" className="pdt-doi-copy" onClick={copyDoi} aria-label="Copy DOI" title="Copy DOI">
                      {doiCopied ? <Check size={13} weight="bold" /> : <Copy size={13} />}
                    </button>
                  </dd>
                </div>
              )}
              {paper.reviewer_count > 0 && (
                <div className="pdt-meta-row">
                  <dt>Peer review</dt>
                  <dd style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <Stars value={paper.avg_rating} size={14} />
                    {paper.round > 1 && <span className="muted-sm">({paper.round} rounds)</span>}
                  </dd>
                </div>
              )}
            </dl>
            <div className="pdt-stats-row">
              <div className="pdt-stat">
                <strong>{paper.view_count ?? 0}</strong>
                <span>Views</span>
              </div>
              <div className="pdt-stat">
                <strong>{paper.like_count ?? 0}</strong>
                <span>Likes</span>
              </div>
              <div className="pdt-stat">
                <strong>{paper.comment_count ?? 0}</strong>
                <span>Comments</span>
              </div>
            </div>
          </section>

          <CitationCard paper={paper} />
        </aside>
      </div>

      <RelatedPapers paperId={paper.id} />
    </div>
    </Crossfade>
  )
}

function EventCard({ event, onRegister, busy }) {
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
      <button className={`btn ${event.registered ? 'btn-ghost' : 'btn-primary'}`} onClick={() => onRegister(event)} disabled={busy || (full && !event.registered)}>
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
  const [busyId, setBusyId] = useState(null)
  const search = useDebounced(query.trim())
  const key = `${search}:${page}:${refresh}`
  useEffect(() => {
    let active = true
    api(`/events?q=${encodeURIComponent(search)}&page=${page}`)
      .then((data) => { if (active) setResult({ key, ...data, error: '' }) })
      .catch((err) => { if (active) setResult({ key, items: [], total: 0, hasMore: false, error: err.message }) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [key, search, page])
  const items = result.key === key ? result.items : []
  const isLoading = result.key !== key || loading
  const canCreate = ['author', 'moderator', 'admin'].includes(user?.role)
  const register = async (event) => {
    if (busyId) return
    setError(''); setBusyId(event.id)
    try { await api(`/events/${event.id}/registration`, { method: 'PUT', body: { registered: !event.registered } }); setRefresh((value) => value + 1) }
    catch (err) { setError(err.message) }
    finally { setBusyId(null) }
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
      <PageHeader title="Events" sub="Workshops, talks and meetups from the research community.">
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
      <Crossfade loading={isLoading} skeleton={<EventListSkeleton />}>
      {items.length > 0 && <div className="stack stack-list">
        {items.map((event) => <EventCard key={event.id} event={event} onRegister={register} busy={busyId === event.id} />)}
      </div>}
      {data?.total === 0 && <div className="panel empty"><h3>{query ? 'No events match your search' : 'No upcoming events'}</h3></div>}
      </Crossfade>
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
    <article className="panel event-detail"><p>{event.description}</p><dl><dt>Starts</dt><dd>{new Date(event.starts_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</dd><dt>Ends</dt><dd>{new Date(event.ends_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</dd><dt>Location</dt><dd><Linkify text={event.location} /></dd><dt>Organizer</dt><dd>{event.creator_name}</dd><dt>Registrations</dt><dd>{event.registration_count}{event.capacity ? ` / ${event.capacity}` : ''}</dd></dl>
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
  const [thread, setThread] = useState({ id: '', latest: [], older: [], olderPage: 1, hasMore: false })
  const [loadingOlder, setLoadingOlder] = useState(false)
  const stickRef = useRef(true)
  const restoreRef = useRef(null)
  const threadReady = thread.id === activeId
  const messages = threadReady ? [...new Map([...thread.older, ...thread.latest].map((message) => [message.id, message])).values()] : []
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [unreadRefresh, setUnreadRefresh] = useState(0)
  const threadRef = useRef(null)
  const active = convos.find((c) => String(c.id) === String(activeId))
  useEffect(() => { stickRef.current = true }, [activeId])
  useLayoutEffect(() => {
    const box = threadRef.current
    if (!box) return
    if (restoreRef.current != null) {
      box.scrollTop = box.scrollHeight - restoreRef.current
      restoreRef.current = null
    } else if (stickRef.current) {
      box.scrollTop = box.scrollHeight
    }
  }, [messages.length, activeId])
  const trackScroll = (event) => {
    const box = event.currentTarget
    stickRef.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80
  }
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
    const interval = setInterval(() => { if (!document.hidden) loadConversations() }, 15000)
    const onVisible = () => { if (!document.hidden) loadConversations() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { mounted = false; clearInterval(interval); document.removeEventListener('visibilitychange', onVisible) }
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
        setThread((current) => (current.id === activeId
          ? { ...current, latest: result.items, hasMore: current.older.length ? current.hasMore : result.hasMore }
          : { id: activeId, latest: result.items, older: [], olderPage: 1, hasMore: result.hasMore }))
        const latest = result.items.at(-1)?.id ?? null
        if (latest !== latestMessageId) {
          latestMessageId = latest
          setUnreadRefresh((value) => value + 1)
          window.dispatchEvent(new Event('snarp:unread-changed'))
        }
      })
      .catch((err) => { if (activeRequest) setError(err.message) })
    fetchMessages()
    const interval = setInterval(() => { if (!document.hidden) fetchMessages() }, 5000)
    const onVisible = () => { if (!document.hidden) fetchMessages() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { activeRequest = false; clearInterval(interval); document.removeEventListener('visibilitychange', onVisible) }
  }, [activeId])
  const loadOlder = async () => {
    const box = threadRef.current
    const page = thread.olderPage + 1
    setLoadingOlder(true)
    try {
      const result = await api(`/messages/conversations/${activeId}/messages?page=${page}`)
      restoreRef.current = box ? box.scrollHeight - box.scrollTop : null
      setThread((current) => (current.id === activeId ? { ...current, older: [...result.items, ...current.older], olderPage: page, hasMore: result.hasMore } : current))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingOlder(false)
    }
  }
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
      stickRef.current = true
      setThread((current) => (current.id === activeId ? { ...current, latest: [...current.latest, message] } : current)); setDraft(''); await refreshConversations()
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
        <Crossfade loading={loading} skeleton={<ul className="inbox-list"><InboxSkeleton /></ul>}>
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
        </ul></Crossfade>{!loading && convos.length === 0 && <p className="muted-sm inbox-empty">No conversations yet.</p>}</aside>
        {aiOpen ? <PaperChatThread onBack={back} /> : <section className="thread">
          {active ? <><header className="thread-head">
            <button type="button" className="icon-btn thread-back" onClick={back} aria-label="Back to all messages" title="Back"><ArrowLeft size={20} /></button>
            <Link className="thread-person" to={`/users/${active.other_user_id}`}>
              <Avatar name={active.name} src={active.avatar_url} size="sm" /><strong>{active.name}</strong>
            </Link>
          </header>
          <div className="thread-body" ref={threadRef} onScroll={trackScroll} aria-busy={!threadReady}>
            {threadReady && thread.hasMore && (
              <button type="button" className="btn btn-ghost btn-sm thread-more" onClick={loadOlder} disabled={loadingOlder}>{loadingOlder ? 'Loading…' : 'Load earlier messages'}</button>
            )}
            {!threadReady && <p className="muted-sm thread-loading">Loading messages…</p>}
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
      <Crossfade loading={state.loading && state.items.length === 0} skeleton={<div className="panel notif-card"><NotificationListSkeleton /></div>}>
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
      </Crossfade>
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
  const [statusFilter, setStatusFilter] = useState('all')

  const withdraw = async (paper) => {
    if (!(await askConfirm({ title: `Withdraw "${paper.title}"?`, message: 'It is removed from peer review together with its reviews and earlier versions. This cannot be undone.', confirmText: 'Withdraw' }))) return
    setError(''); setNotice('')
    try {
      await api(`/papers/${paper.id}`, { method: 'DELETE' })
      setPapers((list) => list.filter((p) => p.id !== paper.id))
      setNotice(`"${paper.title}" was withdrawn.`)
    } catch (err) { setError(err.message) }
  }

  useEffect(() => {
    api('/papers/my-submissions')
      .then(setPapers)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  const isActionNeeded = (p) =>
    (p.status === 'revision_requested' && !p.coauthored) ||
    (p.status === 'coauthor_check' && p.coauthored) ||
    (p.status === 'approved' && !p.coauthored)

  const counts = {
    all: papers.length,
    published: papers.filter((p) => p.status === 'published').length,
    in_review: papers.filter((p) => ['pending', 'under_review', 'coauthor_check'].includes(p.status)).length,
    action: papers.filter(isActionNeeded).length,
    rejected: papers.filter((p) => p.status === 'rejected').length,
  }

  const filterOptions = [
    { key: 'all', label: 'All' },
    { key: 'published', label: 'Published' },
    { key: 'in_review', label: 'In review' },
    ...(counts.action > 0 ? [{ key: 'action', label: 'Action needed' }] : []),
    ...(counts.rejected > 0 ? [{ key: 'rejected', label: 'Rejected' }] : []),
  ]

  const visible = papers.filter((p) => {
    if (statusFilter === 'published') return p.status === 'published'
    if (statusFilter === 'in_review') return ['pending', 'under_review', 'coauthor_check'].includes(p.status)
    if (statusFilter === 'action') return isActionNeeded(p)
    if (statusFilter === 'rejected') return p.status === 'rejected'
    return true
  })

  return (
    <div className="page papers-page">
      <PageHeader
        title="Papers"
        sub="Papers you submitted or co-authored: follow peer review, read feedback and resubmit revisions."
      />
      <PapersTabs />

      {!loading && papers.length > 0 && (
        <div className="my-papers-bar">
          <div className="my-papers-filters" role="group" aria-label="Filter submissions by status">
            {filterOptions.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`my-papers-filter-btn ${statusFilter === opt.key ? 'active' : ''}`}
                aria-pressed={statusFilter === opt.key}
                onClick={() => setStatusFilter(opt.key)}
              >
                {opt.label}
                <span className="my-papers-filter-count">{counts[opt.key]}</span>
              </button>
            ))}
          </div>
          <span className="papers-list-count">
            {visible.length} paper{visible.length === 1 ? '' : 's'}
          </span>
        </div>
      )}

      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      <Crossfade loading={loading} skeleton={<MyPapersSkeleton />}>
      {visible.length > 0 ? (
        <div className="my-papers-grid">
          {visible.map((paper) => {
            const actionNeeded = isActionNeeded(paper)
            const dateValue = paper.resubmitted_at ?? paper.created_at
            const dateLabel = formatDate(dateValue, { day: 'numeric', month: 'short', year: 'numeric' })
            const primaryLabel =
              paper.status === 'revision_requested' && !paper.coauthored ? 'Read feedback & revise'
                : paper.status === 'coauthor_check' && paper.coauthored ? 'Check the PDF'
                  : !paper.coauthored && paper.status === 'approved' ? 'Open to publish'
                    : 'Reviews & history'

            return (
              <article key={paper.id} className="my-paper-v2">
                <div className="my-paper-v2-head">
                  <div className="my-paper-v2-badges">
                    <StatusTag status={paper.status} round={paper.round} />
                    {paper.coauthored && (
                      <span className="tag coauthor-tag">Co-author · {paper.submitter_name}</span>
                    )}
                  </div>
                  <time className="my-paper-v2-date" dateTime={dateValue}>
                    {paper.resubmitted_at ? `R${paper.round} · ${dateLabel}` : dateLabel}
                  </time>
                </div>

                <h3 className="my-paper-v2-title">
                  {paper.status === 'published'
                    ? <Link to={`/articles/${paper.id}`}>{paper.title}</Link>
                    : paper.title}
                </h3>

                {paper.domain && (
                  <div className="my-paper-v2-domain-row">
                    <span className="paper-card-v2-domain">{paper.domain}</span>
                    {paper.review_count > 0 && (
                      <span>{paper.review_count} review{paper.review_count === 1 ? '' : 's'}</span>
                    )}
                  </div>
                )}

                <p className="my-paper-v2-abstract">{paper.abstract}</p>

                {!paper.coauthored && paper.status === 'approved' && (
                  <p className="my-paper-v2-callout is-action">
                    <strong>Ready to publish.</strong> A moderator approved this paper. Open it and publish it for everyone.
                  </p>
                )}
                {['pending', 'under_review'].includes(paper.status) && (
                  <p className="my-paper-v2-callout is-waiting">
                    <strong>{paper.status === 'pending' ? 'Waiting for a moderator.' : 'Under verification.'}</strong> It stays private until approved and published.
                  </p>
                )}
                {paper.status === 'coauthor_check' && (
                  <p className="my-paper-v2-callout is-waiting">
                    <strong>Waiting for co-authors.</strong>{' '}
                    {paper.coauthored
                      ? 'Open it to review the PDF and approve or request changes.'
                      : 'Moves to peer review once all co-authors approve.'}
                  </p>
                )}
                {paper.status === 'revision_requested' && (
                  <p className="my-paper-v2-callout is-action">
                    <strong>Changes requested.</strong> {paper.revision_note}
                    {paper.coauthored && ` ${paper.submitter_name} will revise and resubmit.`}
                  </p>
                )}
                {paper.status === 'rejected' && paper.rejection_reason && (
                  <p className="my-paper-v2-callout is-danger">
                    <strong>Feedback:</strong> {paper.rejection_reason}
                  </p>
                )}

                <div className="my-paper-v2-foot">
                  <Link className={`btn btn-sm ${actionNeeded ? 'btn-primary' : 'btn-secondary'}`} to={`/my-submissions/${paper.id}`}>
                    {primaryLabel}
                  </Link>
                  <PaperPdf paperId={paper.id} label="View PDF" title={paper.title} filename={paper.pdf_filename ?? undefined} />
                  {!paper.coauthored && paper.status !== 'published' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-danger btn-sm my-paper-v2-withdraw"
                      onClick={() => withdraw(paper)}
                      aria-label={`Withdraw ${paper.title}`}
                      title="Withdraw submission"
                    >
                      <Trash size={14} /> Withdraw
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="papers-empty">
          <span className="papers-empty-icon" aria-hidden="true"><Article size={22} /></span>
          <h3>{papers.length ? 'No papers in this filter' : 'No submissions yet'}</h3>
                    {papers.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatusFilter('all')}>
              Show all submissions
            </button>
          )}
        </div>
      )}
      </Crossfade>
    </div>
  )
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
  const [failedField, setFailedField] = useState('')
  const [savedCount, setSavedCount] = useState(0)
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
      setSavedCount((count) => count + 1)
      return true
    } catch (err) {
      setPrefs(before)
      setFailedField(Object.keys(change)[0])
      setError(err.message)
      return false
    }
  }
  return { prefs, error, failedField, savedCount, save }
}

function NotificationsSection() {
  const { prefs, error, savedCount, save } = usePreferences()
  const muted = prefs?.muted_notification_groups ?? []
  const allOn = muted.length === 0
  const toggle = (key, on) => save({ muted_notification_groups: on ? muted.filter((item) => item !== key) : [...muted, key] })
  const issue = prefs?.email_issue
  return (
    <>
    <section className="panel settings-section">
      <div className="settings-section-head">
        <h2>Emails</h2>
        <p>Verification, password and moderation emails always come through.</p>
      </div>
      <div className="settings-fields">
        {issue && (
          <p className="alert" role="alert">
            {issue === 'spam' ? 'You marked a SNARP email as spam, so optional emails are paused.' : 'Emails to your address are bouncing. Check the address or your inbox settings.'}
          </p>
        )}
        {prefs && (
          <label className="switch-row">
            <span><strong>Sign-in alerts</strong><small>New devices and failed sign-ins</small></span>
            <input type="checkbox" role="switch" className="switch" checked={prefs.email_sign_in_alerts !== false} onChange={(e) => save({ email_sign_in_alerts: e.target.checked })} />
          </label>
        )}
      </div>
    </section>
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
      {savedCount > 0 && <SavedToast key={savedCount} />}
    </section>
    </>
  )
}

function PrivacySection() {
  const { prefs, error, failedField, savedCount, save } = usePreferences()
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
          {error && failedField !== 'hide_from_leaderboard' && <p className="alert" role="alert">{error}</p>}
          {!prefs ? !error && <p className="muted">Loading…</p> : (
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
          {error && failedField === 'hide_from_leaderboard' && <p className="alert" role="alert">{error}</p>}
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
          <p>A JSON copy of everything you've added. <Link to="/privacy">Privacy Policy</Link></p>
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
      {savedCount > 0 && <SavedToast key={savedCount} />}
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
          <ButtonColorsSection />
          <ProfileColorSection user={user} />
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
                <div className="field password">
                  <label htmlFor="s-delete-password">Enter your password to confirm</label>
                  <PasswordInput id="s-delete-password" autoComplete="current-password" required value={deletePassword}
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
  const [found, setFound] = useState({ key: null })
  const [recommendations, setRecommendations] = useState({ loading: true, items: [] })
  const [recommendationRequest, setRecommendationRequest] = useState(0)

  useEffect(() => {
    if (!user) return undefined
    let active = true
    api('/papers/interest-matches')
      .then((items) => { if (active) setRecommendations({ loading: false, items }) })
      .catch(() => { if (active) setRecommendations({ loading: false, items: [] }) })
    return () => { active = false }
  }, [recommendationRequest, user])

  const refreshRecommendations = () => {
    setRecommendations((current) => ({ ...current, loading: true }))
    setRecommendationRequest((request) => request + 1)
  }

  useEffect(() => {
    if (!query.trim()) return undefined
    let active = true
    const term = encodeURIComponent(query)
    Promise.allSettled([
      api(`/papers/search?q=${term}`).then((result) => result.items),
      api(`/users/search?q=${term}`),
      api(`/posts/search?q=${term}`),
      user ? api(`/communities?q=${term}`).then((result) => result.items) : [],
      user ? api(`/events?q=${term}`).then((result) => result.items) : [],
    ]).then((results) => {
      if (!active) return
      const [papers, people, posts, communities, events] = results.map((result) => (result.status === 'fulfilled' ? result.value : []))
      const errors = [...new Set(results.filter((result) => result.status === 'rejected').map((result) => result.reason?.message || 'Search failed'))]
      setFound({ key: query, papers, users: people, posts, communities, events, errors })
    })
    return () => { active = false }
  }, [query, user])
  const searching = Boolean(query.trim()) && found.key !== query
  const { papers = [], users = [], posts = [], communities = [], events = [], errors = [] } = found.key === query ? found : {}
  const setList = (name, update) => setFound((current) => ({ ...current, [name]: update(current[name] ?? []) }))
  const shownPapers = q ? papers : []
  const visibleRecommendations = recommendations.items.filter((paper) => typeof paper.similarity !== 'number' || paper.similarity > 0)
  const total = communities.length + shownPapers.length + events.length + users.length + posts.length
  const updateCommunityMembership = async (community) => {
    try {
      const result = await api(`/communities/${community.id}/membership`, { method: 'PUT', body: { joined: !community.joined } })
      setList('communities', (list) => list.map((item) => item.id === community.id ? { ...item, joined: result.joined, member_count: item.member_count + (result.joined ? 1 : -1) } : item))
    } catch (err) { setList('errors', () => [err.message]) }
  }
  const updateEventRegistration = async (event) => {
    try {
      await api(`/events/${event.id}/registration`, { method: 'PUT', body: { registered: !event.registered } })
      setList('events', (list) => list.map((item) => item.id === event.id ? { ...item, registered: !event.registered, registration_count: item.registration_count + (event.registered ? -1 : 1) } : item))
    } catch (err) { setList('errors', () => [err.message]) }
  }
  return (
    <div className="page">
      <PageHeader title={`Results for "${shortText(params.get('q'))}"`} sub={searching ? 'Searching…' : `${total} result${total === 1 ? '' : 's'}`} />
      {errors.map((message) => <p key={message} className="alert" role="alert">{message}</p>)}
      {!searching && total === 0 && errors.length === 0 && <div className="panel empty"><h3>Nothing found</h3><p>Try a different word, like a topic or an author.</p></div>}
      {users.length > 0 && <><h2 className="section-title">Researchers</h2><div className="card-grid">{users.map((person) => <Link key={person.id} to={`/users/${person.id}`} className="panel researcher-card"><Avatar name={person.name} src={person.avatar_url} /><span><strong>{person.name}</strong><small>{person.institution || person.department || ROLE_LABEL[person.role]}</small></span></Link>)}</div></>}
      {posts.length > 0 && <><h2 className="section-title">Posts</h2><ul className="post-stack">{posts.map((post) => <PostCard key={post.id} post={post} viewerId={user?.id ?? null} viewerRole={user?.role ?? null} onLogout={onLogout}
        onUpdate={(updated) => setList('posts', (list) => list.map((item) => String(item.id) === String(updated.id) ? { ...item, ...updated } : item))}
        onRemove={(postId) => setList('posts', (list) => list.filter((item) => String(item.id) !== String(postId)))} />)}</ul></>}
      <QueryTopics query={query} />
      {shownPapers.length > 0 && <><h2 className="section-title">Research papers</h2><div className="stack">{shownPapers.map((paper) => <PublishedPaperCard key={paper.id} paper={paper} />)}</div></>}
      {communities.length > 0 && <><h2 className="section-title">Communities</h2><div className="card-grid">{communities.map((community) => <CommunityCard key={community.id} community={community} onMembership={updateCommunityMembership} />)}</div></>}
      {events.length > 0 && <><h2 className="section-title">Events</h2><div className="stack">{events.map((event) => <EventCard key={event.id} event={event} onRegister={updateEventRegistration} />)}</div></>}
      {user && !searching && visibleRecommendations.length > 0 && (
        <section className="recommendations" aria-labelledby="recommendations-title">
          <div className="recommendation-heading">
            <h2 className="section-title" id="recommendations-title">Recommended for you</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={refreshRecommendations} disabled={recommendations.loading}>
              {recommendations.loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          <div className="stack">{visibleRecommendations.map((paper) => <PublishedPaperCard key={paper.id} paper={paper} />)}</div>
        </section>
      )}
      <p className="muted-sm search-foot"><Link to="/">Back to feed</Link></p>
    </div>
  )
}

const PROFILE_THEMES = ['navy', 'green', 'purple', 'maroon', 'charcoal']
const BADGE_ROLES = ['author', 'moderator', 'admin']

export function UserProfile({ user, onLogout, onUserUpdate }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const askToLogin = useLoginGate()
  const [profileParams] = useSearchParams()
  const pinnedPost = profileParams.get('post')
  const [result, setResult] = useState({ id: null, profile: null, error: '' })
  const [actionError, setActionError] = useState('')
  const [following, setFollowing] = useState({ busy: false })
  const [cardDraft, setCardDraft] = useState(null)
  const [cardState, setCardState] = useState({ busy: false, error: '' })
  const cancelCard = useCallback(() => { setCardDraft(null); setCardState({ busy: false, error: '' }) }, [])
  const [peopleState, setPeople] = useState({ profileId: null, tab: null, list: [] })
  const [tabState, setTabState] = useState({ profileId: null, tab: null })
  const [copied, setCopied] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [morePosts, setMorePosts] = useState({ busy: false, error: '' })
  const photoInput = useRef(null)
  useEffect(() => {
    let active = true
    const query = pinnedPost ? `?post=${encodeURIComponent(pinnedPost)}` : ''
    api(`/users/${encodeURIComponent(id)}${query}`)
      .then((profile) => { if (active) setResult({ id, profile, error: '' }) })
      .catch((err) => { if (active) setResult({ id, profile: null, error: err.message }) })
    return () => { active = false }
  }, [id, pinnedPost])

  const profile = result.id === id ? result.profile : null
  usePageTitle(profile?.name)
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
  const hasMorePosts = !profile.posts_done && profile.posts.length < (profile.post_count ?? 0)
  const loadMorePosts = async () => {
    const oldest = [...profile.posts].sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || Number(a.id) - Number(b.id))[0]
    if (!oldest || morePosts.busy) return
    setMorePosts({ busy: true, error: '' })
    try {
      const page = await api(`/users/${profile.id}/posts?before=${oldest.id}`)
      setResult((current) => {
        if (String(current.profile?.id) !== String(profile.id)) return current
        const seen = new Set(current.profile.posts.map((post) => String(post.id)))
        const fresh = page.items.filter((post) => !seen.has(String(post.id)))
        return { ...current, profile: { ...current.profile, posts: [...current.profile.posts, ...fresh], posts_done: !page.hasMore } }
      })
      setMorePosts({ busy: false, error: '' })
    } catch (err) { setMorePosts({ busy: false, error: err.message }) }
  }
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
  const openTab = (next) => {
    setActiveTab(next)
    setTimeout(() => document.querySelector('.pd-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }

  const tab = activeTab ?? (profile.papers?.length && !profile.posts.length && !pinnedPost ? 'papers' : 'posts')
  const completion = isMe ? profileCompletion(profile) : null
  const joinedDate = new Date(profile.created_at)
  const joined = joinedDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const savedTheme = PROFILE_THEMES.includes(profile.profile_theme) ? profile.profile_theme : 'navy'
  const savedCard = cleanCard(profile.profile_card)
  const card = isMe && cardDraft ? cardDraft : savedCard
  const cardLook = cardPresentation(card)
  const toggleCustomize = () => {
    setCardState({ busy: false, error: '' })
    setCardDraft((draft) => (draft ? null : savedCard))
  }
  const saveCard = async () => {
    setCardState({ busy: true, error: '' })
    try {
      const result = await api('/me/customization', { method: 'PUT', body: { profile_card: cleanCard(cardDraft) } })
      patchProfile({ profile_card: result.profile_card })
      setCardDraft(null)
      setCardState({ busy: false, error: '' })
    } catch (err) {
      setCardState({ busy: false, error: err.message })
    }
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

  const editProfile = () => navigate('/settings?tab=profile')
  const startField = (key) => (key === 'photo' ? photoInput.current?.click() : editProfile())

  const interests = profile.research_interests ?? []
  const skills = (profile.skills ?? []).filter((item) => !interests.includes(item))
  const tags = [...interests, ...skills]
  const firstName = profile.name.split(' ')[0]
  const badge = BADGE_ROLES.includes(profile.role)
  const statItems = [
    { label: 'Posts', value: profile.post_count, icon: Article, onClick: () => openTab('posts'), active: false },
    { label: 'Followers', value: profile.follower_count, icon: UsersThree, onClick: () => showPeople('followers'), active: people.tab === 'followers' },
    { label: 'Following', value: profile.following_count, icon: UserCheck, onClick: () => showPeople('following'), active: people.tab === 'following' },
  ]
  const affiliation = [profile.department, profile.institution].filter(Boolean)

  return (
    <div className={`page profile-page pv pd pv-theme-${savedTheme}`}>
      <header className={`pd-hero ${cardLook.className}`} style={cardLook.style}>
        <div className="pd-hero-art" aria-hidden="true"><i /><i /><i /><i /><Sparkle className="pd-hero-star" size={44} weight="fill" /></div>
        <div className={`pv-portrait pd-portrait ${photoBusy ? 'is-busy' : ''}`}>
          {isMe && (
            <svg className="pv-ring" viewBox="0 0 120 120" aria-hidden="true">
              <circle className="pv-ring-track" cx="60" cy="60" r="57" pathLength="100" />
              <circle className="pv-ring-fill" cx="60" cy="60" r="57" pathLength="100" strokeDasharray={`${completion.percent} 100`} />
            </svg>
          )}
          <Avatar name={profile.name} size="xl" src={profile.avatar_url} />
          {isMe && <>
            <span className="pd-online" title="Online" />
            <button type="button" className="pv-portrait-edit" onClick={() => photoInput.current?.click()} disabled={photoBusy} aria-label={profile.avatar_url ? 'Change photo' : 'Upload photo'} title={profile.avatar_url ? 'Change photo' : 'Upload photo'}><Camera size={16} weight="bold" /></button>
            <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden onChange={uploadPhoto} />
          </>}
        </div>
        <div className="pd-identity">
          <h1>{profile.name}{badge && <SealCheck className="pd-badge" size={22} weight="fill" aria-label={`${ROLE_LABEL[profile.role]} account`} />}</h1>
          {affiliation.length > 0 && <p className="pd-line">{affiliation.map((part, index) => <span key={part}>{index > 0 && <b aria-hidden="true">•</b>}{part}</span>)}</p>}
          <p className="pd-tagline">{ROLE_LABEL[profile.role] ?? 'Member'}{!isMe && profile.followed_by_me ? ' · You follow' : ''}</p>
          {tags.length > 0 && <MoreList items={tags} limit={3} className="pd-tags" render={(item) => <li key={item}>{item}</li>} />}
          {isMe && profile.avatar_url && <button type="button" className="pv-text-btn pd-remove-photo" onClick={removePhoto} disabled={photoBusy}>Remove photo</button>}
        </div>
        <HeroActions isMe={isMe} followed={profile.followed_by_me} busy={following.busy} copied={copied} customizing={Boolean(cardDraft)}
          onEdit={editProfile} onCustomize={toggleCustomize} onFollow={toggleFollow} onMessage={message} onShare={shareProfile} />
        {copied && <p className="pd-hero-note" role="status">Profile link copied</p>}
        {actionError && <p className="pd-hero-note is-error" role="alert">{actionError}</p>}
      </header>
      {isMe && cardDraft && (
        <ProfileCardEditor value={cardDraft} saved={savedCard} busy={cardState.busy} error={cardState.error}
          onChange={setCardDraft} onSave={saveCard} onCancel={cancelCard} />
      )}

      <div className="pd-view">
        <div className="pd-row">
          <ProfileStats items={statItems} />
          <MemberCard xp={profile.xp ?? 0} since={joined} />
        </div>
        <div className="pd-grid">
          <aside className="pd-col pd-left" aria-label="About">
            <AboutCard profile={profile} isMe={isMe} joined={joined} completion={completion} onStart={startField} />
            {isMe && <QuickLinks />}
          </aside>
          <div className="pd-col pd-main">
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
            {morePosts.error && <p className="alert" role="alert">{morePosts.error}</p>}
            <ProfileFeed isMe={isMe} tab={tab} onTab={setActiveTab} postCount={profile.post_count ?? 0} paperCount={profile.paper_count ?? 0}
              hasMorePosts={hasMorePosts} morePostsBusy={morePosts.busy} onMorePosts={loadMorePosts}
              posts={posts} papers={profile.papers ?? []}
              renderPost={(post) => <PostCard key={post.id} post={post} viewerId={user?.id ?? null} viewerRole={user?.role ?? null} onUpdate={updatePost} onRemove={removePost} onLogout={onLogout} />}
              emptyPosts={<div className="pv-empty">
                <span className="pv-empty-icon"><ChatCircle size={22} /></span>
                <h3>{isMe ? 'You have not posted yet' : 'No posts yet'}</h3>
                {isMe && <Link to="/" className="pv-btn pv-btn-solid">Write your first post</Link>}
              </div>}
              emptyPapers={<div className="pv-empty">
                <span className="pv-empty-icon"><BookOpenText size={22} /></span>
                <h3>No published papers yet</h3>
                {isMe && user.role === 'author' && <Link to="/submit" className="pv-btn pv-btn-solid">Submit a paper</Link>}
              </div>} />
          </div>
          <aside className="pd-col pd-right" aria-label="Activity">
            <RecentActivity events={profile.recent_activity ?? []} />
            <article className="pd-card pd-heat">
              <h2 className="pd-head"><Pulse size={18} weight="bold" /> Contributions</h2>
              <ActivityGrid activity={profile.activity} />
            </article>
            <PromoBanner />
          </aside>
        </div>
      </div>
    </div>
  )
}
