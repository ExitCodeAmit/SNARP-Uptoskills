import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, ArrowSquareOut, BookmarkSimple, Check, DotsThree, FilePdf, Folder,
  FolderSimpleDashed, MagnifyingGlass, PencilSimple, Plus, Trash, Warning, X,
} from '@phosphor-icons/react'
import { api, apiBlob } from './api'
import { Avatar, PageHeader } from './components/ui'
import { Overlay, PdfReader } from './components/Overlay'
import ConfirmDialog from './components/ConfirmDialog'
import { timeAgo } from './format'
import { useLoginGate } from './login-gate'
import './Saved.css'

const LAST_FOLDER_KEY = 'snarp:last-save-folder'

export function SaveButton({ itemType, itemId, isSaved, savedFolderId, savedItemId, onChange }) {
  const [saved, setSaved] = useState({ isSaved: !!isSaved, folderId: savedFolderId, itemId: savedItemId })
  const [folders, setFolders] = useState([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const askToLogin = useLoginGate()
  const ref = useRef(null)

  // Keep the control in sync when its parent refreshes feed data.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setSaved({ isSaved: !!isSaved, folderId: savedFolderId, itemId: savedItemId }), [isSaved, savedFolderId, savedItemId])

  useEffect(() => {
    const close = (event) => { if (ref.current && !ref.current.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])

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
      setOpen(false)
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

  const openMenu = async (event) => {
    event.stopPropagation()
    if (askToLogin) return askToLogin('save')
    try { if (!folders.length) await loadFolders(); setOpen((value) => !value) }
    catch (err) { setMessage({ text: err.message, error: true }) }
  }

  const [creating, setCreating] = useState(false)
  const createFolder = () => { setOpen(false); setCreating(true) }
  const created = async (folder) => { setFolders((items) => [...items, folder]); await saveTo(folder.id) }

  return <span className="save-control" ref={ref}>
    <button type="button" className={`post-action-save ${saved.isSaved ? 'saved' : ''}`} onClick={toggle} aria-pressed={!!saved.isSaved} aria-label={saved.isSaved ? 'Remove from saved' : 'Save for later'} title={saved.isSaved ? `Saved to ${savedFolderName(saved.folderId, folders)}` : 'Save for later'}>
      <BookmarkSimple size={18} weight={saved.isSaved ? 'fill' : 'regular'} /> {saved.isSaved ? 'Saved' : 'Save'}
    </button>
    <button type="button" className="save-menu-trigger" onClick={openMenu} aria-label="Choose save folder" aria-expanded={open}><DotsThree size={18} weight="bold" /></button>
    {open && <div className="save-menu" role="menu">
      <strong>Save to folder</strong>
      {folders.filter((folder) => !folder.is_default).map((folder) => <button type="button" role="menuitem" key={folder.id} onClick={() => saveTo(folder.id)} disabled={busy}><Folder size={16} /> {folder.name}</button>)}
      <button type="button" role="menuitem" className="save-menu-create" onClick={createFolder}><Plus size={16} /> New folder</button>
    </div>}
    {message && createPortal(
      <div className={`save-toast ${message.error ? 'error' : ''}`} role="status">
        {message.error ? <Warning size={16} weight="bold" /> : <Check size={16} weight="bold" />} {message.text ?? message}
      </div>, document.body)}
    {creating && <FolderDialog onClose={() => setCreating(false)} onSaved={created} />}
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

function SavedCard({ item, onRemove, onMove, onOpenPdf }) {
  const content = item.content
  const isPost = item.item_type === 'post'
  const authors = isPost ? [] : (content.authors ?? []).map((author) => typeof author === 'string' ? author : author.name).filter(Boolean)
  return (
    <article className="saved-card panel">
      <div className="saved-card-top">
        <span className={`tag ${isPost ? 'tag-orange' : 'tag-blue'}`}>{isPost ? 'Post' : 'Paper'}</span>
        <time>{timeAgo(content.published_at ?? content.created_at)}</time>
        <button className="icon-btn saved-remove" onClick={() => onRemove(item.id)} aria-label="Remove from saved" title="Remove from saved"><BookmarkSimple size={19} weight="fill" /></button>
      </div>
      {isPost && content.image_id && <img className="saved-card-image" src={`/api/images/${content.image_id}`} alt="" loading="lazy" />}
      <div className="saved-card-body">
        {isPost ? (
          <>
            <Link className="saved-author" to={`/users/${content.user_id}`}>
              <Avatar name={content.author_name} src={content.author_avatar_url} size="sm" />
              <strong>{content.author_name}</strong>
            </Link>
            {content.body ? <p>{content.body}</p> : !content.image_id && <p className="muted-sm">Image post</p>}
          </>
        ) : (
          <>
            <h3><Link to={`/articles/${content.id}`}>{content.title}</Link></h3>
            {authors.length > 0 && <p className="saved-card-authors">{authors.join(', ')}</p>}
            {content.abstract && <p>{content.abstract}</p>}
            {content.tags?.length > 0 && <div className="saved-card-tags">{content.tags.slice(0, 3).map((tag) => <span className="chip" key={tag}>#{tag}</span>)}</div>}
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

export function Saved() {
  const [params, setParams] = useSearchParams()
  const [folders, setFolders] = useState([])
  const [items, setItems] = useState([])
  const [query, setQuery] = useState('')
  const [type, setType] = useState(() => (['post', 'paper'].includes(params.get('type')) ? params.get('type') : 'all'))
  const [sort, setSort] = useState('saved')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(null)
  const [moving, setMoving] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [pdf, setPdf] = useState(null)
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf.url) }, [pdf])
  const selectedId = params.get('folder')
  const selectedFolder = folders.find((folder) => String(folder.id) === selectedId)

  const load = async () => {
    setLoading(true); setError('')
    try { const nextFolders = await api('/saved/folders'); setFolders(nextFolders); const folder = params.get('folder'); setItems(await api(`/saved/items${folder ? `?folder=${folder}` : ''}`)) }
    catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }
  // Loading remote gallery state is the synchronization this effect owns.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { load() }, [selectedId])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...items].filter((item) => {
      if (type !== 'all' && item.item_type !== type) return false
      if (!q) return true
      const content = item.content
      return [content.title, content.body, content.abstract, content.author_name, content.domain, ...(content.tags ?? [])].filter(Boolean).join(' ').toLowerCase().includes(q)
    }).sort((a, b) => sort === 'saved' ? new Date(b.saved_at) - new Date(a.saved_at) : sort === 'newest' ? new Date(b.content.created_at) - new Date(a.content.created_at) : new Date(a.content.created_at) - new Date(b.content.created_at))
  }, [items, query, type, sort])

  const remove = async (id) => { const previous = items; setItems((current) => current.filter((item) => item.id !== id)); try { await api(`/saved/items/${id}`, { method: 'DELETE' }); setFolders((current) => current.map((folder) => folder.id === selectedFolder?.id ? { ...folder, item_count: Math.max(0, folder.item_count - 1) } : folder)) } catch (err) { setItems(previous); setError(err.message) } }
  const move = (item) => setMoving(item)
  const deleteFolder = async () => { await api(`/saved/folders/${selectedFolder.id}`, { method: 'DELETE' }); setConfirmDelete(false); setParams({}); await load() }
  const openPdf = async (paper) => {
    try { setPdf({ url: URL.createObjectURL(await apiBlob(`/papers/${paper.id}/pdf`)), title: paper.title }) }
    catch (err) { setError(err.message) }
  }

  const ownFolders = folders.filter((folder) => !folder.is_default)
  const counts = { all: items.length, post: items.filter((item) => item.item_type === 'post').length, paper: items.filter((item) => item.item_type === 'paper').length }
  const filtering = query || type !== 'all'

  return <div className="page saved-page">
    <PageHeader title="Collections" sub="Posts and papers you saved to come back to.">
      <button className="btn btn-primary" onClick={() => setDialog({ type: 'create' })}><Plus size={18} /> New folder</button>
    </PageHeader>
    {error && <p className="alert" role="alert">{error}</p>}

    <div className="saved-toolbar">
      <nav className="papers-tabs saved-types" aria-label="Saved type">
        {[['all', 'All'], ['post', 'Posts'], ['paper', 'Papers']].map(([key, label]) => (
          <button key={key} type="button" className={type === key ? 'active' : ''} aria-pressed={type === key} onClick={() => setType(key)}>
            {label}<b>{counts[key]}</b>
          </button>
        ))}
      </nav>
      <label className="saved-search"><MagnifyingGlass size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search saved" /></label>
      <select className="saved-sort" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort saved items">
        <option value="saved">Recently saved</option>
        <option value="newest">Newest content</option>
        <option value="oldest">Oldest content</option>
      </select>
    </div>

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

    {loading
      ? <div className="saved-grid">{[1, 2, 3].map((id) => <div className="panel saved-skeleton" key={id} />)}</div>
      : visible.length
        ? <div className="saved-grid">{visible.map((item) => <SavedCard key={item.id} item={item} onRemove={remove} onMove={move} onOpenPdf={openPdf} />)}</div>
        : (
          <div className="panel saved-empty">
            <div className="saved-empty-icon"><BookmarkSimple size={30} weight="duotone" /></div>
            <h2>{filtering ? 'Nothing matches yet' : selectedFolder ? `${selectedFolder.name} is empty` : 'Nothing saved yet'}</h2>
            <p>{filtering ? 'Try another search or filter.' : selectedFolder ? 'Use Move on a saved card, or the menu next to Save, to add things here.' : 'Press Save on any post or paper and it will wait for you here.'}</p>
            {!selectedFolder && !filtering && <Link className="btn btn-primary" to="/">Browse the feed <ArrowRight size={17} /></Link>}
          </div>
        )}
    {dialog && <FolderDialog folder={dialog.folder} onClose={() => setDialog(null)} onSaved={load} />}
    {moving && <MoveDialog item={moving} folders={folders} onClose={() => setMoving(null)} onMoved={load} />}
    {confirmDelete && selectedFolder && (
      <ConfirmDialog
        title={`Delete ${selectedFolder.name}?`}
        message="The folder is removed. Everything in it stays in All saved."
        confirmText="Delete folder"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={deleteFolder}
      />
    )}
    {pdf && <PdfReader url={pdf.url} title={pdf.title} filename={`${pdf.title}.pdf`} onClose={() => setPdf(null)} />}
  </div>
}
