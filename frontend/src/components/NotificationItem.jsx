import { Link } from 'react-router-dom'
import { Avatar } from './ui'
import { NotificationGlyph, notificationTarget, notificationTone, shortAgo } from '../notifications'

export default function NotificationItem({ item, userId, fallbackTo, onOpen, onMarkRead }) {
  const tone = notificationTone(item.kind)
  const to = notificationTarget(item, userId) ?? fallbackTo
  const unread = !item.read_at
  const body = (
    <>
      <span className="notif-visual">
        {item.actor_name
          ? <Avatar name={item.actor_name} src={item.actor_avatar_url} size="sm" />
          : <span className={`notif-system notif-tone-${tone}`}><NotificationGlyph kind={item.kind} size={18} weight="fill" /></span>}
        {item.actor_name && <span className={`notif-badge notif-tone-${tone}`} aria-hidden="true"><NotificationGlyph kind={item.kind} size={11} weight="fill" /></span>}
      </span>
      <span className="notif-copy">
        <span className="notif-text">{item.text}</span>
        <time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString()}>{shortAgo(item.created_at)}</time>
      </span>
    </>
  )
  return (
    <li className={`notif-row ${unread ? 'is-unread' : ''} ${tone === 'alert' ? 'is-alert' : ''}`}>
      {to
        ? <Link className="notif-main" to={to} onClick={() => onOpen?.(item)}>{body}</Link>
        : <div className="notif-main" onClick={() => onOpen?.(item)}>{body}</div>}
      {unread && (
        <button type="button" className="notif-dot" onClick={() => onMarkRead?.(item)} aria-label="Mark as read" title="Mark as read" />
      )}
    </li>
  )
}
