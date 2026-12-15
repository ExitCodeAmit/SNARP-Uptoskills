import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Trash, PencilSimple, ThumbsUp, ChatCircle, ShareFat, Flag, BookmarkSimple, X, Eye, UsersThree, Heart } from '@phosphor-icons/react'
import { api } from '../api'
import { Avatar } from './ui'
import { Overlay } from './Overlay'
import { ROLE_LABEL, timeAgo } from '../format'
import { ExpandableText, Linkify } from './RichText'
import { SaveButton } from '../Saved'
import { useLoginGate } from '../login-gate'

const MAX = 5000
const compactViews = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const MODERATOR_ROLES = ['admin', 'moderator']

const KINDS = {
  post: {
    base: (id) => `/posts/${id}`,
    comment: (id) => `/comments/${id}`,
    url: (item) => `${location.origin}/post/${item.id}`,
    title: 'SNARP post',
  },
  paper: {
    base: (id) => `/papers/${id}`,
    comment: (id) => `/paper-comments/${id}`,
    url: (item) => `${location.origin}/articles/${item.id}`,
    title: 'SNARP paper',
  },
}

export function PostActions({ post, kind = 'post', viewerId, canModerate, onUpdate, onLogout, children }) {
  const endpoints = KINDS[kind]
  const isGuest = !viewerId
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [comments, setComments] = useState(null)
  const [scrollEnd, setScrollEnd] = useState(0)
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState(null)
  const [openThreads, setOpenThreads] = useState(() => new Set())
  const threaded = kind === 'post'
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reportSent, setReportSent] = useState(false)
  const [notice, setNotice] = useState('')
  const [likers, setLikers] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // On public pages, guests can read but are asked to log in before they like, comment, share, save or report.
  const askToLogin = useLoginGate()

  const handleError = (err) => {
    if (err.status === 401 && onLogout && !isGuest) onLogout()
    else setError(err.message)
  }

  const openComments = async () => {
    setCommentsOpen(true)
    setComments(null)
    setError('')
    try { setComments(await api(`${endpoints.base(post.id)}/comments`)) }
    catch (err) { setComments([]); handleError(err) }
  }
  const closeComments = () => { setCommentsOpen(false); setError(''); setReplyTo(null) }

  const threads = useMemo(() => {
    const list = comments ?? []
    const ids = new Set(list.map((item) => String(item.id)))
    const replies = new Map()
    for (const item of list) {
      if (item.parent_id == null || !ids.has(String(item.parent_id))) continue
      const key = String(item.parent_id)
      replies.set(key, [...(replies.get(key) ?? []), item])
    }
    return list.filter((item) => item.parent_id == null || !ids.has(String(item.parent_id)))
      .map((item) => ({ comment: item, replies: replies.get(String(item.id)) ?? [] }))
  }, [comments])

  const startReply = (comment) => {
    if (askToLogin) { closeComments(); return askToLogin('comment') }
    setReplyTo({ id: comment.id, root: String(comment.parent_id ?? comment.id), name: comment.author_name })
    if (String(comment.user_id) !== String(viewerId) && !draft.trim()) setDraft(`@${comment.author_name} `)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const cancelReply = () => {
    if (replyTo && draft.trim() === `@${replyTo.name}`) setDraft('')
    setReplyTo(null)
  }

  const toggleThread = (id) => setOpenThreads((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  const likeComment = async (comment) => {
    if (askToLogin) { closeComments(); return askToLogin('like') }
    const liked = !comment.liked_by_me
    const patch = (values) => setComments((current) => (current ?? []).map((item) => (item.id === comment.id ? { ...item, ...values } : item)))
    patch({ liked_by_me: liked, like_count: Math.max(0, (comment.like_count ?? 0) + (liked ? 1 : -1)) })
    try {
      patch(await api(`/comments/${comment.id}/like`, { method: 'PUT', body: { liked } }))
    } catch (err) {
      patch({ liked_by_me: comment.liked_by_me, like_count: comment.like_count })
      handleError(err)
    }
  }

  useEffect(() => {
    const list = listRef.current
    if (scrollEnd && list) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }, [scrollEnd])

  const toggleLike = async () => {
    if (askToLogin) return askToLogin('like')
    setBusy(true)
    setError('')
    try {
      onUpdate({ ...post, ...await api(`${endpoints.base(post.id)}/like`, { method: 'PUT', body: { liked: !post.liked_by_me } }) })
    } catch (err) { handleError(err) }
    finally { setBusy(false) }
  }

  const addComment = async (event) => {
    event.preventDefault()
    if (askToLogin) return askToLogin('comment')
    if (!draft.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      const comment = await api(`${endpoints.base(post.id)}/comments`, { method: 'POST', body: { body: draft, ...(replyTo ? { parentId: replyTo.id } : {}) } })
      setComments((current) => [...(current ?? []), comment])
      setDraft('')
      if (replyTo) {
        const root = replyTo.root
        setOpenThreads((current) => new Set(current).add(root))
        setReplyTo(null)
        requestAnimationFrame(() => document.getElementById(`post-comment-row-${comment.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
      } else setScrollEnd((value) => value + 1)
      onUpdate({ ...post, comment_count: (post.comment_count ?? 0) + 1 })
    } catch (err) { handleError(err) }
    finally { setBusy(false) }
  }

  const deleteComment = async (comment) => {
    try {
      await api(endpoints.comment(comment.id), { method: 'DELETE' })
      const gone = (comments ?? []).filter((item) => item.id === comment.id || String(item.parent_id) === String(comment.id))
      setComments((current) => (current ?? []).filter((item) => !gone.includes(item)))
      if (replyTo && gone.some((item) => String(item.id) === String(replyTo.id))) setReplyTo(null)
      onUpdate({ ...post, comment_count: Math.max(0, (post.comment_count ?? gone.length) - gone.length) })
    } catch (err) { handleError(err) }
  }

  const share = async () => {
    if (askToLogin) return askToLogin('share')
    const url = endpoints.url(post)
    try {
      if (navigator.share) await navigator.share({ title: endpoints.title, text: post.body ?? post.title, url })
      else {
        await navigator.clipboard.writeText(url)
        setNotice('Link copied')
        setTimeout(() => setNotice(''), 2000)
      }
      setError('')
    } catch (err) {
      if (err.name !== 'AbortError') setError('Could not share this post')
    }
  }

  // Who liked a post (PR #21).
  const openLikers = async () => {
    setLikers([])
    try { setLikers(await api(`/posts/${post.id}/likes`)) } catch (err) { setLikers(null); handleError(err) }
  }

  const report = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(`/posts/${post.id}/report`, { method: 'POST', body: { reason: reportReason } })
      setReportSent(true)
      setReportOpen(false)
    } catch (err) { handleError(err) }
    finally { setBusy(false) }
  }

  const canRemove = (comment) => !isGuest && (String(comment.user_id) === String(viewerId) || String(post.user_id) === String(viewerId) || canModerate)

  const threadRow = (comment, reply = false) => (
    <div className={`comment-row reel-comment ${reply ? 'is-reply' : ''}`} key={comment.id} id={`post-comment-row-${comment.id}`}>
      <Avatar name={comment.author_name} src={comment.author_avatar_url} size="sm" />
      <div>
        <p className="comment-head">
          <Link to={`/users/${comment.user_id}`} onClick={closeComments}><strong>{comment.author_name}</strong></Link>
          <time dateTime={comment.created_at}>{timeAgo(comment.created_at)}</time>
        </p>
        <p><Linkify text={comment.body} /></p>
        <div className="reel-comment-actions">
          {comment.like_count > 0 && <span>{comment.like_count === 1 ? '1 like' : `${compactViews.format(comment.like_count)} likes`}</span>}
          <button type="button" onClick={() => startReply(comment)}>Reply</button>
          {canRemove(comment) && (
            <button type="button" className="link-danger" onClick={() => deleteComment(comment)}>{String(comment.user_id) === String(viewerId) ? 'Delete' : 'Remove'}</button>
          )}
        </div>
      </div>
      <button type="button" className={`reel-comment-like ${comment.liked_by_me ? 'liked' : ''}`} onClick={() => likeComment(comment)}
        aria-pressed={!!comment.liked_by_me} aria-label={comment.liked_by_me ? 'Unlike comment' : 'Like comment'}>
        <Heart size={15} weight={comment.liked_by_me ? 'fill' : 'regular'} key={comment.liked_by_me ? 'on' : 'off'} />
      </button>
    </div>
  )

  const likes = post.like_count ?? 0
  const commentCount = post.comment_count ?? 0
  return (
    <>
      <div className="post-actions">
        <button className={post.liked_by_me ? 'active' : ''} onClick={toggleLike} aria-pressed={!!post.liked_by_me} disabled={busy} title={post.liked_by_me ? 'Unlike' : 'Like'}>
          <ThumbsUp size={16} weight={post.liked_by_me ? 'fill' : 'regular'} /> {likes} <span className="sr-only">{likes === 1 ? 'like' : 'likes'}</span>
        </button>
        {kind === 'post' && likes > 0 && (
          <button className={likers ? 'active-soft' : ''} onClick={openLikers} aria-haspopup="dialog" title="See who liked this">
            <UsersThree size={16} /> <span className="sr-only">See who liked this</span>
          </button>
        )}
        <button className={commentsOpen ? 'active-soft' : ''} onClick={openComments} aria-haspopup="dialog" title="Comments">
          <ChatCircle size={16} /> {commentCount} <span className="sr-only">{commentCount === 1 ? 'comment' : 'comments'}</span>
        </button>
        <button onClick={share} title="Share"><ShareFat size={16} /> {notice || 'Share'}</button>
        {kind === 'paper' && (askToLogin
          ? <button type="button" onClick={() => askToLogin('save')} title="Save"><BookmarkSimple size={16} /> Save</button>
          : <SaveButton itemType="paper" itemId={post.id} isSaved={!!post.saved_item_id} savedFolderId={post.saved_folder_id} savedItemId={post.saved_item_id} />)}
        {children}
        {kind === 'post' && String(post.user_id) !== String(viewerId) && (
          <button className="post-report" onClick={() => (askToLogin ? askToLogin('report') : setReportOpen(!reportOpen))} disabled={reportSent} title="Report">
            <Flag size={16} /> {reportSent ? 'Reported' : 'Report'}
          </button>
        )}
        {post.view_count != null && (
          <span className="post-views" title={`${post.view_count.toLocaleString('en')} ${post.view_count === 1 ? 'person has' : 'people have'} viewed this`}>
            <Eye size={16} /> {compactViews.format(post.view_count)} <span>{post.view_count === 1 ? 'view' : 'views'}</span>
          </span>
        )}
      </div>
      {error && !commentsOpen && <p className="field-error" role="alert">{error}</p>}
      {likers && (
        <Overlay className="comments-sheet" labelledBy={`likes-title-${post.id}`} onClose={() => setLikers(null)}>
          <span className="comments-grip" aria-hidden="true" />
          <header className="comments-sheet-head">
            <h2 id={`likes-title-${post.id}`}>Liked by <span>{likes}</span></h2>
            <button type="button" className="icon-btn" onClick={() => setLikers(null)} aria-label="Close"><X size={18} /></button>
          </header>
          <div className="comments-sheet-list">
            {likers.map((person) => (
              <div className="comment-row" key={person.user_id}>
                <Avatar name={person.name} src={person.avatar_url} size="sm" />
                <div>
                  <p className="comment-head">
                    <Link to={`/users/${person.user_id}`} onClick={() => setLikers(null)}><strong>{person.name}</strong></Link>
                    <time dateTime={person.created_at}>{timeAgo(person.created_at)}</time>
                  </p>
                  {person.role !== 'user' && <p className="muted-sm">{ROLE_LABEL[person.role]}</p>}
                </div>
              </div>
            ))}
          </div>
        </Overlay>
      )}
      {commentsOpen && (
        <Overlay className={`comments-sheet ${threaded ? 'thread-comments-sheet' : ''}`} labelledBy={`comments-title-${kind}-${post.id}`} onClose={closeComments}>
          <span className="comments-grip" aria-hidden="true" />
          <header className="comments-sheet-head">
            <h2 id={`comments-title-${kind}-${post.id}`}>Comments <span>{commentCount}</span></h2>
            <button type="button" className="icon-btn" onClick={closeComments} aria-label="Close comments"><X size={18} /></button>
          </header>
          <div className="comments-sheet-list" ref={listRef}>
            {post.author_name && (post.body || post.title) && (
              <div className="comment-row comment-caption">
                <Avatar name={post.author_name} src={post.author_avatar_url} size="sm" />
                <div>
                  <p className="comment-head">
                    <Link to={`/users/${post.user_id}`} onClick={closeComments}><strong>{post.author_name}</strong></Link>
                    <time dateTime={post.created_at}>{timeAgo(post.created_at)}</time>
                  </p>
                  <p className="comment-caption-text">{post.title ?? post.body}</p>
                </div>
              </div>
            )}
            {comments === null ? (
              [0, 1, 2].map((i) => <div className="comment-row" key={i} aria-hidden="true"><span className="avatar avatar-sm skeleton" /><span className="skeleton skeleton-line" /></div>)
            ) : comments.length === 0 ? (
              <p className="comments-empty"><ChatCircle size={28} /> <strong>No comments yet</strong><span>Start the conversation.</span></p>
            ) : !threaded ? comments.map((comment) => (
              <div className="comment-row" key={comment.id}>
                <Avatar name={comment.author_name} src={comment.author_avatar_url} size="sm" />
                <div>
                  <p className="comment-head">
                    <Link to={`/users/${comment.user_id}`} onClick={closeComments}><strong>{comment.author_name}</strong></Link>
                    <time dateTime={comment.created_at}>{timeAgo(comment.created_at)}</time>
                  </p>
                  <p><Linkify text={comment.body} /></p>
                </div>
                {canRemove(comment) && (
                  <button className="link-danger" onClick={() => deleteComment(comment)}>{String(comment.user_id) === String(viewerId) ? 'Delete' : 'Remove'}</button>
                )}
              </div>
            )) : threads.map(({ comment, replies }) => {
              const key = String(comment.id)
              const shown = openThreads.has(key)
              return (
                <div className="reel-thread" key={comment.id}>
                  {threadRow(comment)}
                  {replies.length > 0 && (
                    <button type="button" className="reel-thread-toggle" onClick={() => toggleThread(key)} aria-expanded={shown}>
                      {shown ? 'Hide replies' : `View ${replies.length === 1 ? '1 reply' : `${replies.length} replies`}`}
                    </button>
                  )}
                  {shown && <div className="reel-thread-replies">{replies.map((item) => threadRow(item, true))}</div>}
                </div>
              )
            })}
          </div>
          {error && <p className="field-error comments-sheet-error" role="alert">{error}</p>}
          {askToLogin ? (
            <div className="comments-sheet-form comments-sheet-guest">
              <button type="button" onClick={() => { closeComments(); askToLogin('comment') }}>Log in to add a comment…</button>
            </div>
          ) : (
            <div className="reel-comment-compose">
              {replyTo && (
                <p className="reel-replying">
                  Replying to <strong>{replyTo.name}</strong>
                  <button type="button" onClick={cancelReply} aria-label="Cancel reply"><X size={14} /></button>
                </p>
              )}
              <form className="comments-sheet-form" onSubmit={addComment}>
                <label className="sr-only" htmlFor={`comment-${kind}-${post.id}`}>{replyTo ? `Reply to ${replyTo.name}` : 'Add a comment'}</label>
                <input ref={inputRef} id={`comment-${kind}-${post.id}`} maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Escape' && replyTo) { event.stopPropagation(); cancelReply() } }}
                  placeholder={replyTo ? `Reply to ${replyTo.name}…` : 'Add a comment…'} autoComplete="off" />
                <button disabled={busy || !draft.trim()}>{replyTo ? 'Reply' : 'Post'}</button>
              </form>
            </div>
          )}
        </Overlay>
      )}
      {reportOpen && (
        <form className="report-form" onSubmit={report}>
          <label htmlFor={`report-${post.id}`}>Why are you reporting this post?</label>
          <textarea id={`report-${post.id}`} minLength={5} maxLength={1000} value={reportReason} onChange={(event) => setReportReason(event.target.value)} required />
          <div className="form-actions">
            <button className="btn btn-primary btn-sm" disabled={busy || reportReason.trim().length < 5}>Submit report</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setReportOpen(false)}>Cancel</button>
          </div>
        </form>
      )}
    </>
  )
}

export default function PostCard({ post, viewerId, viewerRole, onUpdate, onRemove, onLogout, as: Tag = 'li' }) {
  const askToLogin = useLoginGate()
  const [editing, setEditing] = useState(false)
  const [editBody, setEditBody] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const mine = Boolean(viewerId) && String(post.user_id) === String(viewerId)
  const canModerate = Boolean(viewerRole) && MODERATOR_ROLES.includes(viewerRole)

  const handleError = (err) => (err.status === 401 && onLogout && viewerId ? onLogout() : setError(err.message))

  const saveEdit = async () => {
    setError('')
    try {
      onUpdate(await api(`/posts/${post.id}`, { method: 'PATCH', body: { body: editBody } }))
      setEditing(false)
    } catch (err) { handleError(err) }
  }

  const remove = async () => {
    try {
      await api(`/posts/${post.id}`, { method: 'DELETE' })
      onRemove(post.id)
    } catch (err) { handleError(err) }
    setConfirming(false)
  }

  return (
    <Tag id={`post-${post.id}`} className="panel post">
      <Link to={`/users/${post.user_id}`} tabIndex={-1} aria-hidden="true">
        <Avatar name={post.author_name} src={post.author_avatar_url} size="md" />
      </Link>
      <div className="post-main">
        <div className="post-head">
          <div className="post-who">
            <span className="post-who-line">
              <Link to={`/users/${post.user_id}`} className="post-author"><strong>{post.author_name}</strong></Link>
              {post.author_role && post.author_role !== 'user' && <span className="tag">{ROLE_LABEL[post.author_role]}</span>}
            </span>
            <time dateTime={post.created_at} title={new Date(post.created_at).toLocaleString()}>
              {timeAgo(post.created_at)}
            </time>
          </div>
          {(mine || canModerate) && !editing && (confirming ? (
            <span className="confirm">
              <button className="link-danger" onClick={remove}>{mine ? 'Delete' : 'Remove post'}</button>
              <button className="link-muted" onClick={() => setConfirming(false)}>Cancel</button>
            </span>
          ) : (
            <span className="post-owner-actions">
              {mine && <button className="icon-btn" onClick={() => { setEditing(true); setEditBody(post.body); setError('') }} aria-label="Edit post" title="Edit"><PencilSimple size={16} /></button>}
              <button className="icon-btn" onClick={() => setConfirming(true)} aria-label={mine ? 'Delete post' : 'Remove post as moderator'} title={mine ? 'Delete' : 'Remove as moderator'}><Trash size={16} /></button>
            </span>
          ))}
        </div>
        {editing ? (
          <div className="post-edit-form">
            <textarea aria-label="Edit post text" maxLength={MAX} rows={3} value={editBody} onChange={(event) => setEditBody(event.target.value)} />
            <div className="form-actions">
              <button className="btn btn-primary btn-sm" onClick={saveEdit}>Save</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </div>
        ) : post.body && <ExpandableText className="post-body" text={post.body} />}
        {error && <p className="alert" role="alert">{error}</p>}
        {post.image_id && (
          <img
            className="post-image"
            src={`/api/images/${post.image_id}`}
            alt={post.body ? '' : `Image posted by ${post.author_name}`}
            loading="lazy"
          />
        )}
        <PostActions post={post} viewerId={viewerId} canModerate={canModerate} onUpdate={onUpdate} onLogout={onLogout}>
          {askToLogin
            ? <button type="button" onClick={() => askToLogin('save')} title="Save"><BookmarkSimple size={16} /> Save</button>
            : <SaveButton itemType="post" itemId={post.id} isSaved={!!post.saved_item_id} savedFolderId={post.saved_folder_id} savedItemId={post.saved_item_id} />}
        </PostActions>
      </div>
    </Tag>
  )
}
