import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FilmReel, Play } from '@phosphor-icons/react'
import { api } from '../api'
import { Avatar } from './ui'

export default function ReelShareCard({ id }) {
  const [state, setState] = useState({ id: null, reel: null, missing: false })

  useEffect(() => {
    let active = true
    api(`/reels/${id}`)
      .then((reel) => active && setState({ id, reel, missing: false }))
      .catch(() => active && setState({ id, reel: null, missing: true }))
    return () => { active = false }
  }, [id])

  const loading = state.id !== id
  const { reel } = state

  if (!loading && state.missing) {
    return (
      <div className="chat-reel chat-reel-missing">
        <FilmReel size={20} />
        <span>This reel is no longer available</span>
      </div>
    )
  }

  return (
    <Link to={`/reels?reel=${id}`} className="chat-reel" aria-label={reel ? `Watch reel by ${reel.author_name}` : 'Watch reel'}>
      <span className="chat-reel-cover">
        {reel?.thumbnail_url && <img src={reel.thumbnail_url} alt="" loading="lazy" />}
        <span className="chat-reel-play" aria-hidden="true"><Play size={20} weight="fill" /></span>
        <span className="chat-reel-badge"><FilmReel size={13} weight="bold" /> Reel</span>
      </span>
      <span className="chat-reel-info">
        {reel ? (
          <>
            <span className="chat-reel-author">
              <Avatar name={reel.author_name} src={reel.author_avatar_url} size="sm" />
              <strong>{reel.author_name}</strong>
            </span>
            {reel.caption && <span className="chat-reel-caption">{reel.caption}</span>}
          </>
        ) : <span className="chat-reel-caption">Loading reel…</span>}
      </span>
    </Link>
  )
}
