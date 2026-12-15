import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell, Checks } from '@phosphor-icons/react'
import { api } from '../api'
import NotificationItem from './NotificationItem'
import { markNotificationRead } from '../notifications'

export default function NotificationPanel({ userId, unread }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const ref = useRef(null)
  const { pathname } = useLocation()
  const [lastPath, setLastPath] = useState(pathname)
  if (pathname !== lastPath) { setLastPath(pathname); setOpen(false) }

  useEffect(() => {
    if (!open) return undefined
    let active = true
    api('/notifications?limit=8').then((result) => { if (active) setItems(result.items) }).catch((err) => { if (active) setError(err.message) })
    const outside = (event) => { if (!ref.current?.contains(event.target)) setOpen(false) }
    const key = (event) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      ref.current?.querySelector('.topbar-bell')?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => { active = false; document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key) }
  }, [open])

  const toggle = () => {
    if (!open) { setItems(null); setError('') }
    setOpen(!open)
  }

  const markRead = async (item) => {
    try {
      const readAt = await markNotificationRead(api, item)
      setItems((current) => current?.map((n) => (n.id === item.id ? { ...n, read_at: readAt } : n)))
    } catch (err) { setError(err.message) }
  }

  const markAllRead = async () => {
    try {
      await api('/notifications/read-all', { method: 'PUT' })
      const now = new Date().toISOString()
      setItems((current) => current?.map((n) => ({ ...n, read_at: n.read_at ?? now })))
      window.dispatchEvent(new Event('snarp:unread-changed'))
    } catch (err) { setError(err.message) }
  }

  const count = unread > 99 ? '99+' : unread
  return (
    <div className="notif-pop" ref={ref}>
      <button type="button" className={`icon-btn icon-btn-lg topbar-bell ${open || pathname === '/notifications' ? 'active' : ''}`} onClick={toggle}
        aria-haspopup="dialog" aria-expanded={open} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications">
        <Bell size={21} weight={open ? 'fill' : 'regular'} />
        {unread > 0 && <span className="nav-badge topbar-badge">{count}</span>}
      </button>
      {open && (
        <div className="notif-pop-panel" role="dialog" aria-label="Notifications">
          <header className="notif-pop-head">
            <strong>Notifications</strong>
            <button type="button" className="notif-pop-read" onClick={markAllRead} disabled={!items?.some((n) => !n.read_at)}><Checks size={15} /> Mark all as read</button>
          </header>
          <div className="notif-pop-body">
            {error && <p className="notif-pop-note" role="alert">{error}</p>}
            {!items && !error && <p className="notif-pop-note">Loading…</p>}
            {items?.length === 0 && (
              <div className="notif-pop-empty"><Bell size={22} aria-hidden="true" /><p>No notifications yet.</p></div>
            )}
            {items?.length > 0 && (
              <ul className="notif-rows">
                {items.map((item) => <NotificationItem key={item.id} item={item} userId={userId} fallbackTo="/notifications" onOpen={(n) => { markRead(n); setOpen(false) }} onMarkRead={markRead} />)}
              </ul>
            )}
          </div>
          <Link className="notif-pop-all" to="/notifications" onClick={() => setOpen(false)}>See all notifications</Link>
        </div>
      )}
    </div>
  )
}
