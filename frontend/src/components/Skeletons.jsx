import {
  ArrowSquareOut, Article, BookmarkSimple, BookOpenText, ChatCircle, FilePdf, FileText, FolderSimpleDashed,
  ShareFat, ThumbsUp,
} from '@phosphor-icons/react'

const WIDTHS = ['94%', '88%', '97%', '82%', '91%']
const range = (count) => Array.from({ length: count }, (_, i) => i)

export function Line({ w = '100%' }) {
  return <span className="sk-line" style={{ width: w }} />
}

export function Lines({ count, last = '64%', offset = 0 }) {
  return range(count).map((i) => <Line key={i} w={i === count - 1 ? last : WIDTHS[(i + offset) % WIDTHS.length]} />)
}

export function Fill({ as: Tag = 'span', className = '', children }) {
  return <Tag className={`${className} sk-fill`} aria-hidden="true">{children}</Tag>
}

export function PostSkeleton({ index = 0 }) {
  return (
    <li className="panel post sk-card" aria-hidden="true">
      <span><span className="avatar avatar-md sk-fill" /></span>
      <div className="post-main">
        <div className="post-head">
          <div className="post-who">
            <span className="post-who-line"><Fill className="post-author"><strong>Researcher name</strong></Fill></span>
            <Fill as="time">2h</Fill>
          </div>
        </div>
        <p className="post-body"><Lines count={index % 2 ? 2 : 3} offset={index} last={index % 2 ? '48%' : '66%'} /></p>
        <div className="post-actions">
          <Fill as="button"><ThumbsUp size={16} /> 0</Fill>
          <Fill as="button"><ChatCircle size={16} /> 0</Fill>
          <Fill as="button"><ShareFat size={16} /> Share</Fill>
          <Fill as="button"><BookmarkSimple size={16} /> Save</Fill>
        </div>
      </div>
    </li>
  )
}

export function PostListSkeleton({ count = 3 }) {
  return <ul className="post-stack" aria-label="Loading posts">{range(count).map((i) => <PostSkeleton key={i} index={i} />)}</ul>
}

export function PaperCardSkeleton({ index = 0, saved = false }) {
  return (
    <article className="paper-card-v2 sk-card" aria-hidden="true">
      <div className="paper-card-v2-meta">
        <Fill className="paper-card-v2-domain">Engineering</Fill>
        <Fill as="time">12 Nov 2026</Fill>
      </div>
      <h3 className="paper-card-v2-title"><Lines count={2} offset={index} last={index % 2 ? '52%' : '70%'} /></h3>
      <p className="paper-card-v2-authors"><Line w={index % 2 ? '38%' : '52%'} /></p>
      <p className="paper-card-v2-abstract"><Lines count={3} offset={index + 1} /></p>
      <div className="paper-card-v2-tags">
        <Fill className="paper-card-v2-tag">#research</Fill>
        <Fill className="paper-card-v2-tag">#topic</Fill>
      </div>
      <div className="paper-card-v2-foot">
        <Fill className="paper-card-v2-read"><BookOpenText size={15} /> Read paper</Fill>
        {saved
          ? <Fill className="btn btn-ghost btn-sm paper-card-v2-remove"><BookmarkSimple size={14} /> Remove</Fill>
          : <Fill className="paper-card-v2-doi">DOI <ArrowSquareOut size={12} /></Fill>}
      </div>
    </article>
  )
}

export function PaperGridSkeleton({ count = 6 }) {
  return <div className="paper-grid-redesign" aria-label="Loading papers">{range(count).map((i) => <PaperCardSkeleton key={i} index={i} />)}</div>
}

export function RecCardSkeleton({ index = 0 }) {
  return (
    <article className="rec-card-v2 sk-card" aria-hidden="true">
      <div className="rec-card-v2-top">
        <Fill className="rec-card-v2-domain">Engineering</Fill>
        <Fill as="time">Nov 2026</Fill>
      </div>
      <h3 className="rec-card-v2-title"><Lines count={2} offset={index} last={index % 2 ? '48%' : '66%'} /></h3>
      <p className="rec-card-v2-authors"><Line w={index % 2 ? '42%' : '56%'} /></p>
      <p className="rec-card-v2-abstract"><Lines count={2} offset={index + 2} last="72%" /></p>
      <div className="rec-card-v2-tags">
        <Fill className="rec-card-v2-tag">#research</Fill>
        <Fill className="rec-card-v2-tag">#topic</Fill>
      </div>
      <p className="rec-card-v2-reason"><Line w="74%" /></p>
    </article>
  )
}

export function RecGridSkeleton({ count = 3, className = 'rec-grid' }) {
  return <div className={className} aria-label="Loading papers">{range(count).map((i) => <RecCardSkeleton key={i} index={i} />)}</div>
}

export function RecommendationsSkeleton() {
  return (
    <section className="panel recs recs-fold open sk-card" aria-hidden="true">
      <header className="recs-head">
        <span className="recs-toggle">
          <span>
            <h2><Fill>Recommended for you</Fill></h2>
            <Fill className="muted-sm">Based on your research interests</Fill>
          </span>
          <Fill className="recs-caret">v</Fill>
        </span>
        <div className="recs-controls">
          <Fill className="segmented recs-tabs"><button type="button">For you</button><button type="button">Interest match</button></Fill>
          <Fill className="btn btn-ghost btn-sm">Manage interests</Fill>
        </div>
      </header>
      <div className="recs-body"><RecGridSkeleton count={3} /></div>
    </section>
  )
}

export function MyPaperSkeleton({ index = 0 }) {
  return (
    <article className="my-paper-v2 sk-card" aria-hidden="true">
      <div className="my-paper-v2-head">
        <div className="my-paper-v2-badges"><Fill className="tag">Published</Fill></div>
        <Fill as="time" className="my-paper-v2-date">2 Jan 2027</Fill>
      </div>
      <h3 className="my-paper-v2-title"><Lines count={index % 2 ? 1 : 2} offset={index} last={index % 2 ? '72%' : '58%'} /></h3>
      <div className="my-paper-v2-domain-row"><Fill className="paper-card-v2-domain">Engineering</Fill></div>
      <p className="my-paper-v2-abstract"><Lines count={2} offset={index + 1} last="60%" /></p>
      <div className="my-paper-v2-foot">
        <Fill className="btn btn-sm btn-secondary">Reviews &amp; history</Fill>
        <Fill className="btn btn-secondary btn-sm"><FilePdf size={16} /> View PDF</Fill>
      </div>
    </article>
  )
}

export function MyPapersSkeleton({ count = 3 }) {
  return <div className="my-papers-grid" aria-label="Loading your papers">{range(count).map((i) => <MyPaperSkeleton key={i} index={i} />)}</div>
}

export function CommunityCardSkeleton({ index = 0 }) {
  return (
    <article className="docs-card community-card sk-card" aria-hidden="true">
      <div className="docs-card-media">
        <span className="docs-card-stage">
          <span className="docs-sheet">
            <span className="community-sheet-head">
              <span className="community-mark sk-fill">A</span>
              <strong className="docs-sheet-title"><Line w="60%" /></strong>
            </span>
            <Lines count={3} offset={index} last="52%" />
          </span>
        </span>
      </div>
      <div className="docs-card-body">
        <div className="docs-card-head">
          <div className="docs-card-heading">
            <h2><Line w={index % 2 ? '58%' : '72%'} /></h2>
            <p className="docs-card-sub"><Fill>12 discussions</Fill></p>
          </div>
          <Fill as="p" className="docs-card-count"><strong>24</strong> members</Fill>
        </div>
        <div className="docs-card-foot">
          <span className="docs-avatars">
            {range(3).map((i) => <span key={i} className="avatar avatar-sm sk-fill" />)}
          </span>
          <Fill className="docs-people-label">By Researcher</Fill>
          <Fill className="btn btn-primary docs-card-open">Join</Fill>
        </div>
      </div>
    </article>
  )
}

export function CommunityGridSkeleton({ count = 6 }) {
  return <div className="docs-grid community-grid" aria-label="Loading communities">{range(count).map((i) => <CommunityCardSkeleton key={i} index={i} />)}</div>
}

export function EventSkeleton({ index = 0 }) {
  return (
    <article className="panel event sk-card" aria-hidden="true">
      <div className="event-date sk-fill"><b>12</b><span>Jan</span></div>
      <div className="event-body">
        <Fill className="tag">Workshop</Fill>
        <h3><Line w={index % 2 ? '11em' : '15em'} /></h3>
        <p className="muted-sm"><Line w="24em" /></p>
      </div>
      <Fill className="btn btn-primary">Register</Fill>
    </article>
  )
}

export function EventListSkeleton({ count = 4 }) {
  return <div className="stack stack-list" aria-label="Loading events">{range(count).map((i) => <EventSkeleton key={i} index={i} />)}</div>
}

export function NotificationSkeleton({ index = 0 }) {
  return (
    <li className="notif-row sk-card" aria-hidden="true">
      <div className="notif-main">
        <span className="notif-visual"><span className="avatar avatar-sm sk-fill" /></span>
        <span className="notif-copy">
          <span className="notif-text"><Line w={WIDTHS[index % WIDTHS.length]} />{index % 3 === 0 && <Line w="46%" />}</span>
          <Fill as="time">2h</Fill>
        </span>
      </div>
    </li>
  )
}

export function NotificationListSkeleton({ count = 6 }) {
  return (
    <section className="notif-group" aria-label="Loading notifications">
      <h2><Fill>Today</Fill></h2>
      <ul className="notif-rows">{range(count).map((i) => <NotificationSkeleton key={i} index={i} />)}</ul>
    </section>
  )
}

export function InboxSkeleton({ count = 5 }) {
  return range(count).map((i) => (
    <li key={i} aria-hidden="true">
      <span className="inbox-item sk-card">
        <span className="avatar sk-fill" />
        <span className="inbox-text">
          <strong><Line w={i % 2 ? '46%' : '62%'} /></strong>
          <small><Line w={i % 2 ? '78%' : '64%'} /></small>
        </span>
      </span>
    </li>
  ))
}

export function SavedCardSkeleton({ index = 0 }) {
  return (
    <article className="saved-card panel sk-card" aria-hidden="true">
      <div className="saved-card-top">
        <Fill className="tag">Paper</Fill>
        <Fill as="time">2d ago</Fill>
        <Fill className="icon-btn saved-remove"><BookmarkSimple size={19} /></Fill>
      </div>
      <div className="saved-card-body">
        <h3><Lines count={index % 2 ? 1 : 2} offset={index} last="58%" /></h3>
        <p className="saved-card-authors"><Line w="44%" /></p>
        <p><Lines count={3} offset={index + 2} last="52%" /></p>
      </div>
      <div className="saved-card-foot">
        <span className="saved-card-folder" />
        <Fill className="btn btn-ghost btn-sm"><FolderSimpleDashed size={15} /> Move</Fill>
        <Fill className="btn btn-secondary btn-sm"><FilePdf size={15} /> Read</Fill>
      </div>
    </article>
  )
}

export function SavedGridSkeleton({ count = 3 }) {
  return <div className="saved-grid" aria-label="Loading saved items">{range(count).map((i) => <SavedCardSkeleton key={i} index={i} />)}</div>
}

function LeaderStats() {
  return (
    <Fill className="lb-stats">
      <span><Article size={13} /> 0</span>
      <span><ThumbsUp size={13} /> 0</span>
      <span><ChatCircle size={13} /> 0</span>
      <span><FileText size={13} /> 0</span>
    </Fill>
  )
}

export function LeaderboardSkeleton({ rows = 4 }) {
  return (
    <div aria-label="Loading leaderboard">
      <div className="lb-podium lb-podium-3">
        {[2, 1, 3].map((rank) => (
          <span key={rank} className={`lb-place lb-place-${rank} sk-card`} aria-hidden="true">
            <span className="lb-place-avatar"><span className={`avatar avatar-${rank === 1 ? 'xl' : 'lg'} sk-fill`} /></span>
            <Fill as="strong" className="lb-place-name">Researcher</Fill>
            <Fill className="lb-place-score">00<small> pts</small></Fill>
            <LeaderStats />
          </span>
        ))}
      </div>
      <div className="panel lb-list">
        {range(rows).map((i) => (
          <span key={i} className="lb-row sk-card" aria-hidden="true">
            <Fill className="lb-badge">{i + 4}</Fill>
            <span className="avatar avatar-md sk-fill" />
            <span className="lb-user">
              <strong><Line w={i % 2 ? '40%' : '55%'} /></strong>
              <LeaderStats />
            </span>
            <Fill className="lb-score">00<small> pts</small></Fill>
          </span>
        ))}
      </div>
    </div>
  )
}
