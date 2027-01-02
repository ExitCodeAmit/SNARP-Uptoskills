import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, ArrowSquareOut, BookmarkSimple, Check, FilePdf, Folder,
  FolderSimpleDashed, MagnifyingGlass, PencilSimple, Plus, Trash, Warning, X,
  CalendarBlank, ChatCircleText, ClockCounterClockwise, FileText, SortAscending, SortDescending, SquaresFour,
} from '@phosphor-icons/react'
import { api, apiBlob } from './api'
import { Avatar, PageHeader } from './components/ui'
import { Overlay, PdfReader } from './components/Overlay'
import ConfirmDialog from './components/ConfirmDialog'
import SavedToast from './components/SavedToast'
import SavedDropdown from './components/SavedDropdown'
import { timeAgo } from './format'
import { useLoginGate } from './login-gate'
import './Saved.css'
import Crossfade from './components/Crossfade'
import { SavedGridSkeleton } from './components/Skeletons'

const LAST_FOLDER_KEY = 'snarp:last-save-folder'

export function SaveButton({ itemType, itemId, isSaved, savedFolderId, savedItemId, onChange }) {
  const [saved, setSaved] = useState({ isSaved: !!isSaved, folderId: savedFolderId, itemId: savedItemId })
  const [folders, setFolders] = useState([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const askToLogin = useLoginGate()

  // Keep the control in sync when its parent refreshes feed data.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setSaved({ isSaved: !!isSaved, folderId: savedFolderId, itemId: savedItemId }), [isSaved, savedFolderId, savedItemId])

  useEffect(() => {
    if (!message) return undefined
    const timer = setTimeout(() => setMessage(''), 2600)
    return () => clearTimeout(timer)
  }, [message])

  const loadFolders = async () => {
    const result = await api('/saved/folders')
    setFolders(result)
    return result
  }

  const saveTo = async (folderId) => {
    setBusy(true); setMessage('')
    try {
      const result = await api('/saved/items', { method: 'POST', body: { item_type: itemType, item_id: itemId, folder_id: folderId } })
      localStorage.setItem(LAST_FOLDER_KEY, String(folderId))
      const next = { isSaved: true, folderId: result.folder_id, itemId: result.id }
      setSaved(next); onChange?.({ is_saved: true, saved_folder_id: result.folder_id, saved_folder_name: result.folder_name, saved_item_id: result.id })
      setMessage(result.folder_is_default ? 'Saved' : `Saved to ${result.folder_name}`)
    } catch (err) { setMessage({ text: err.message, error: true }) }
    finally { setBusy(false) }
  }

  const toggle = async () => {
    if (askToLogin) return askToLogin('save')
    if (busy) return
    if (saved.isSaved && saved.itemId) {
      setBusy(true)
      try { await api(`/saved/items/${saved.itemId}`, { method: 'DELETE' }); setSaved({ isSaved: false, folderId: null, itemId: null }); onChange?.({ is_saved: false, saved_item_id: null }); setMessage('Removed from saved') }
      catch (err) { setMessage({ text: err.message, error: true }) }
      finally { setBusy(false) }
      return
    }
    try {
      const available = folders.length ? folders : await loadFolders()
      const remembered = localStorage.getItem(LAST_FOLDER_KEY)
      const target = available.find((folder) => String(folder.id) === remembered) ?? available.find((folder) => folder.is_default)
      if (target) await saveTo(target.id)
    } catch (err) { setMessage({ text: err.message, error: true }) }
  }

  return <span className="save-control">
    <button type="button" className={`post-action-save ${saved.isSaved ? 'saved' : ''}`} onClick={toggle} aria-pressed={!!saved.isSaved} aria-label={saved.isSaved ? 'Remove from saved' : 'Save for later'} title={saved.isSaved ? `Saved to ${savedFolderName(saved.folderId, folders)}` : 'Save for later'}>
      <BookmarkSimple size={18} weight={saved.isSaved ? 'fill' : 'regular'} /> {saved.isSaved ? 'Saved' : 'Save'}
    </button>
    {message && createPortal(
      <div className={`save-toast ${message.error ? 'error' : ''}`} role="status">
        {message.error ? <Warning size={16} weight="bold" /> : <Check size={16} weight="bold" />} {message.text ?? message}
      </div>, document.body)}
  </span>
}

function savedFolderName(id, folders) {
  const folder = folders.find((item) => String(item.id) === String(id))
  return folder && !folder.is_default ? folder.name : 'your library'
}

function FolderDialog({ folder, onClose, onSaved }) {
  const [name, setName] = useState(folder?.name ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (event) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = await api(folder ? `/saved/folders/${folder.id}` : '/saved/folders', { method: folder ? 'PATCH' : 'POST', body: { name } })
      onClose()
      await onSaved(result)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <Overlay className="saved-dialog" labelledBy="folder-dialog-title" onClose={onClose}>
      <form onSubmit={save}>
        <header className="saved-dialog-head">
          <h2 id="folder-dialog-title">{folder ? 'Rename folder' : 'New folder'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="saved-dialog-body">
          <label className="field">
            <span>Folder name</span>
            <input autoFocus maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Thesis ideas" />
          </label>
          {error && <p className="field-error" role="alert">{error}</p>}
        </div>
        <footer className="saved-dialog-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !name.trim()}>{busy ? 'Saving…' : folder ? 'Save' : 'Create folder'}</button>
        </footer>
      </form>
    </Overlay>
  )
}

function MoveDialog({ item, folders, onClose, onMoved }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const label = item.content.title || item.content.body?.slice(0, 60) || 'Image post'
  const move = async (folder) => {
    setBusy(folder.id)
    setError('')
    try {
      await api(`/saved/items/${item.id}`, { method: 'PATCH', body: { folder_id: folder.id } })
      onClose()
      await onMoved()
    } catch (err) {
      setError(err.message)
      setBusy(null)
    }
  }
  return (
    <Overlay className="saved-dialog" labelledBy="move-dialog-title" onClose={onClose}>
      <header className="saved-dialog-head">
        <span className="saved-dialog-title">
          <h2 id="move-dialog-title">Move to folder</h2>
          <small title={label}>{label}</small>
        </span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </header>
      <div className="saved-dialog-body saved-move-list">
        {folders.map((folder) => {
          const current = String(folder.id) === String(item.folder_id)
          return (
            <button type="button" key={folder.id} className={`saved-folder ${current ? 'active' : ''}`} onClick={() => move(folder)} disabled={current || busy !== null}>
              {folder.is_default ? <FolderSimpleDashed size={18} /> : <Folder size={18} />}
              <span>{folder.is_default ? 'No folder' : folder.name}</span>
              {current ? <small>Current</small> : busy === folder.id ? <small>Moving…</small> : <b>{folder.item_count}</b>}
            </button>
          )
        })}
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </Overlay>
  )
}

// Marks every place where the searched text appears.
function Highlight({ text, query }) {
  const value = String(text ?? '')
  if (!query) return value
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // split() with a capture group puts the matches at the odd positions.
  return value.split(new RegExp(`(${escaped})`, 'gi')).map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part))
}

// Long text is cut off on the card, so start near the first match when it is far down.
const excerpt = (text, query) => {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1
  return at > 120 ? `…${text.slice(at - 60)}` : text
}

function SavedCard({ item, query, onRemove, onMove, onOpenPdf }) {
  const content = item.content
  const isPost = item.item_type === 'post'
  const authors = isPost ? [] : (content.authors ?? []).map((author) => typeof author === 'string' ? author : author.name).filter(Boolean)
  return (
    <article className="saved-card panel">
      <div className="saved-card-top">
        <span className={`tag ${isPost ? 'tag-orange' : 'tag-blue'}`}>{isPost ? 'Post' : 'Paper'}</span>
        <time>{timeAgo(content.published_at ?? content.created_at)}</time>
        <button className="icon-btn saved-remove" onClick={() => onRemove(item)} aria-label="Remove from saved" title="Remove from saved"><BookmarkSimple size={19} weight="fill" /></button>
      </div>
      {isPost && content.image_id && <img className="saved-card-image" src={`/api/images/${content.image_id}`} alt="" loading="lazy" />}
      <div className="saved-card-body">
        {isPost ? (
          <>
            <Link className="saved-author" to={`/users/${content.user_id}`}>
              <Avatar name={content.author_name} src={content.author_avatar_url} size="sm" />
              <strong><Highlight text={content.author_name} query={query} /></strong>
            </Link>
            {content.body ? <p><Highlight text={excerpt(content.body, query)} query={query} /></p> : !content.image_id && <p className="muted-sm">Image post</p>}
          </>
        ) : (
          <>
            <h3><Link to={`/articles/${content.id}`}><Highlight text={content.title} query={query} /></Link></h3>
            {authors.length > 0 && <p className="saved-card-authors"><Highlight text={authors.join(', ')} query={query} /></p>}
            {content.abstract && <p><Highlight text={excerpt(content.abstract, query)} query={query} /></p>}
            {content.tags?.length > 0 && <div className="saved-card-tags">{content.tags.slice(0, 3).map((tag) => <span className="chip" key={tag}>#<Highlight text={tag} query={query} /></span>)}</div>}
          </>
        )}
      </div>
      <div className="saved-card-foot">
        {item.folder_is_default
          ? <span className="saved-card-folder" />
          : <span className="saved-card-folder" title={`In ${item.folder_name}`}><Folder size={15} /> {item.folder_name}</span>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onMove(item)}><FolderSimpleDashed size={15} /> Move</button>
        {isPost
          ? <Link className="btn btn-secondary btn-sm" to={`/post/${content.id}`}><ArrowSquareOut size={15} /> Open</Link>
          : <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenPdf(content)}><FilePdf size={15} /> Read</button>}
      </div>
    </article>
  )
}

const TYPE_OPTIONS = [
  { value: 'all', label: 'All Items', icon: SquaresFour },
  { value: 'post', label: 'Saved Posts', icon: ChatCircleText },
  { value: 'paper', label: 'Research Papers', icon: FileText },
]

const SORT_OPTIONS = [
  { value: 'saved', label: 'Recently saved', icon: ClockCounterClockwise },
  { value: 'savedOldest', label: 'Oldest saved', icon: ClockCounterClockwise },
  { value: 'newest', label: 'Recently published', icon: CalendarBlank },
  { value: 'oldest', label: 'Oldest published', icon: CalendarBlank },
  { value: 'az', label: 'Title: A–Z', icon: SortAscending },
  { value: 'za', label: 'Title: Z–A', icon: SortDescending },
]

const published = (item) => new Date(item.content.published_at ?? item.content.created_at)
// Posts have no title, so they sort by their text.
const titleOf = (item) => (item.content.title || item.content.body || '').trim()

const SORTERS = {
  saved: (a, b) => new Date(b.saved_at) - new Date(a.saved_at),
  savedOldest: (a, b) => new Date(a.saved_at) - new Date(b.saved_at),
  newest: (a, b) => published(b) - published(a),
  oldest: (a, b) => published(a) - published(b),
  az: (a, b) => titleOf(a).localeCompare(titleOf(b)),
  za: (a, b) => titleOf(b).localeCompare(titleOf(a)),
}

export function Saved() {
  const [params, setParams] = useSearchParams()
  const [folders, setFolders] = useState([])
  const [items, setItems] = useState([])
  const [query, setQuery] = useState('')
  const [type, setType] = useState(() => (['post', 'paper'].includes(params.get('type')) ? params.get('type') : 'all'))
  const [sort, setSort] = useState(() => {
    try {
      const stored = localStorage.getItem('snarp-saved-sort')
      return SORT_OPTIONS.some((option) => option.value === stored) ? stored : 'saved'
    } catch { return 'saved' }
  })
  useEffect(() => {
    try { localStorage.setItem('snarp-saved-sort', sort) } catch { /* Sorting still works without storage. */ }
  }, [sort])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadFailed, setLoadFailed] = useState(false)
  const [toast, setToast] = useState(null)
  const notify = (text) => setToast((current) => ({ id: (current?.id ?? 0) + 1, text }))
  const [dialog, setDialog] = useState(null)
  const [moving, setMoving] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [removing, setRemoving] = useState(null)
  const [pdf, setPdf] = useState(null)
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf.url) }, [pdf])
  const selectedId = params.get('folder')
  const selectedFolder = folders.find((folder) => String(folder.id) === selectedId)

  const load = async () => {
    setLoading(true); setError(''); setLoadFailed(false)
    try { const nextFolders = await api('/saved/folders'); setFolders(nextFolders); const folder = params.get('folder'); setItems(await api(`/saved/items${folder ? `?folder=${folder}` : ''}`)) }
    catch (err) { setError(err.message); setLoadFailed(true) }
    finally { setLoading(false) }
  }
  // Loading remote gallery state is the synchronization this effect owns.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { load() }, [selectedId])

  // The main view holds only items with no folder. A search looks through every folder.
  const inView = useMemo(() => (selectedId || query.trim() ? items : items.filter((item) => item.folder_is_default)), [items, query, selectedId])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...inView].filter((item) => {
      if (type !== 'all' && item.item_type !== type) return false
      if (!q) return true
      const content = item.content
      return [content.title, content.body, content.abstract, content.author_name, content.domain, ...(content.tags ?? [])].filter(Boolean).join(' ').toLowerCase().includes(q)
    }).sort(SORTERS[sort])
  }, [inView, query, type, sort])

  const remove = async (id) => { const previous = items; const folderId = items.find((item) => item.id === id)?.folder_id; setItems((current) => current.filter((item) => item.id !== id)); try { await api(`/saved/items/${id}`, { method: 'DELETE' }); notify('Removed from saved'); setFolders((current) => current.map((folder) => folder.id === folderId ? { ...folder, item_count: Math.max(0, folder.item_count - 1) } : folder)) } catch (err) { setItems(previous); setError(err.message) } }
  const move = (item) => setMoving(item)
  const deleteFolder = async () => { await api(`/saved/folders/${selectedFolder.id}`, { method: 'DELETE' }); setConfirmDelete(false); setParams({}); notify('Folder deleted') }
  const openPdf = async (paper) => {
    try { setPdf({ url: URL.createObjectURL(await apiBlob(`/papers/${paper.id}/pdf`)), title: paper.title }) }
    catch (err) { setError(err.message) }
  }

  const ownFolders = folders.filter((folder) => !folder.is_default)
  const counts = { all: items.length, post: items.filter((item) => item.item_type === 'post').length, paper: items.filter((item) => item.item_type === 'paper').length }
  // Nothing to list here only because the matching items are inside folders.
  const inFolders = !selectedId && !query.trim() && !visible.length && counts[type] > 0
  const filtering = query || type !== 'all'

  return <div className="page saved-page">
    <div className="saved-heading">
      <span className="saved-heading-icon" aria-hidden="true"><Folder size={28} weight="duotone" /></span>
      <PageHeader title="Collections" sub="Posts and papers you saved to come back to.">
        <button className="btn btn-primary" onClick={() => setDialog({ type: 'create' })}><Plus size={18} /> New folder</button>
      </PageHeader>
    </div>
    {error && <p className="alert" role="alert">{error}</p>}

    <div className="saved-toolbar">
      <SavedDropdown label="Show" value={type} onChange={setType} options={TYPE_OPTIONS.map((option) => ({ ...option, count: counts[option.value] }))} />
      <label className="saved-search"><MagnifyingGlass size={18} /><input type="search" aria-label="Search saved items" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search saved" /></label>
      <SavedDropdown label="Sort by" value={sort} onChange={setSort} options={SORT_OPTIONS} align="right" disabled={!visible.length} />
    </div>

    {filtering && !loading && !loadFailed && (
      <div className="saved-filter-row">
        <span role="status">{inFolders ? '' : `${visible.length} ${visible.length === 1 ? 'result' : 'results'}`}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQuery(''); setType('all') }}><X size={14} /> Clear filters</button>
      </div>
    )}

    {selectedFolder && (
      <button type="button" className="btn btn-ghost btn-sm saved-back" onClick={() => setParams({})}>← Back to Collections</button>
    )}

    {ownFolders.length > 0 && (
      <div className="saved-folder-bar" role="group" aria-label="Folders">
        {ownFolders.map((folder) => {
          const active = String(folder.id) === selectedId
          return (
            <button key={folder.id} type="button" className={`saved-chip ${active ? 'active' : ''}`} aria-pressed={active} onClick={() => setParams(active ? {} : { folder: folder.id })}>
              <Folder size={15} weight={active ? 'fill' : 'regular'} /><span>{folder.name}</span><b>{folder.item_count}</b>
            </button>
          )
        })}
        {selectedFolder && !selectedFolder.is_default && (
          <span className="saved-folder-actions">
            <button type="button" className="icon-btn" onClick={() => setDialog({ type: 'edit', folder: selectedFolder })} aria-label={`Rename ${selectedFolder.name}`} title="Rename folder"><PencilSimple size={16} /></button>
            <button type="button" className="icon-btn" onClick={() => setConfirmDelete(true)} aria-label={`Delete ${selectedFolder.name}`} title="Delete folder"><Trash size={16} /></button>
          </span>
        )}
      </div>
    )}

    <Crossfade loading={loading} skeleton={<SavedGridSkeleton />}>
    {loadFailed
        ? (
          <div className="panel saved-empty">
            <div className="saved-empty-icon"><Warning size={30} weight="duotone" /></div>
            <h2>Couldn’t load your collections</h2>
            <p>Check your connection and try again.</p>
            <button type="button" className="btn btn-primary" onClick={load}>Try again</button>
          </div>
        )
        : visible.length
        ? <div className="saved-grid">{visible.map((item) => <SavedCard key={item.id} item={item} query={query.trim()} onRemove={setRemoving} onMove={move} onOpenPdf={openPdf} />)}</div>
        : (
          <div className="panel saved-empty">
            <div className="saved-empty-icon"><BookmarkSimple size={30} weight="duotone" /></div>
            <h2>{inFolders ? 'Your saved items are in folders' : filtering ? 'Nothing matches yet' : selectedFolder ? `${selectedFolder.name} is empty` : 'You haven’t saved anything yet'}</h2>
            <p>{inFolders ? 'Click a folder above to see them.' : filtering ? 'Try another search or filter.' : selectedFolder ? 'Use Move on a saved card, or the menu next to Save, to add things here.' : 'Press Save on any post or paper and it will wait for you here.'}</p>
            {!selectedFolder && !filtering && !inFolders && <Link className="btn btn-primary" to="/">Browse the feed <ArrowRight size={17} /></Link>}
          </div>
        )}
    </Crossfade>
    {dialog && <FolderDialog folder={dialog.folder} onClose={() => setDialog(null)} onSaved={() => { notify(dialog.type === 'create' ? 'Folder created' : 'Folder renamed'); return load() }} />}
    {moving && <MoveDialog item={moving} folders={folders} onClose={() => setMoving(null)} onMoved={() => { notify('Moved'); return load() }} />}
    {removing && (
      <ConfirmDialog
        title={`Remove this ${removing.item_type === 'post' ? 'post' : 'paper'}?`}
        message="It leaves your saved list. The original is not deleted."
        confirmText="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => { await remove(removing.id); setRemoving(null) }}
      />
    )}
    {confirmDelete && selectedFolder && (
      <ConfirmDialog
        title={`Delete ${selectedFolder.name}?`}
        message="The folder is removed. The items in it stay saved and show on the main Collections page."
        confirmText="Delete folder"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={deleteFolder}
      />
    )}
    {pdf && <PdfReader url={pdf.url} title={pdf.title} filename={`${pdf.title}.pdf`} onClose={() => setPdf(null)} />}
    {toast && <SavedToast key={toast.id} message={toast.text} />}
  </div>
}
