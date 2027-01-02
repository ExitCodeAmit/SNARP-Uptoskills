import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowClockwise, Books, Quotes, TrendUp, UsersThree } from '@phosphor-icons/react'
import { api } from './api'
import { PageHeader } from './components/ui'
import './Analytics.css'
import Crossfade from './components/Crossfade'
import { Fill, Line } from './components/Skeletons'

function AnalyticsSkeleton() {
  const panel = (title, kind) => (
    <section className="panel an-panel">
      <header className="an-panel-head"><div><h2><Fill>{title}</Fill></h2></div></header>
      {kind === 'bars'
        ? <div className="an-chart-scroll"><div className="an-bars sk-line an-skel-chart" /></div>
        : <ol className="an-topic-list">{[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="an-topic-row">
            <div className="an-topic-main"><strong><Line w={`${70 - i * 8}%`} /></strong><Fill>0 papers</Fill></div>
            <span className="an-topic-bar sk-fill" />
          </li>
        ))}</ol>}
    </section>
  )
  return (
    <div className="sk-card" aria-hidden="true">
      <section className="an-stats">
        {['Published papers', 'Citations received', 'Researchers', 'Avg. citations'].map((label) => (
          <article key={label} className="panel an-stat">
            <span className="an-stat-icon sk-fill" />
            <div>
              <Fill className="an-stat-label">{label}</Fill>
              <strong className="an-stat-value"><Fill>00</Fill></strong>
            </div>
          </article>
        ))}
      </section>
      <div className="an-grid">{panel('Publication trends', 'bars')}{panel('Popular topics', 'list')}</div>
      <div className="an-grid">{panel('Monthly publication trends', 'bars')}{panel('Most-published topic by month', 'list')}</div>
    </div>
  )
}

const EMPTY_FILTERS = { years: [], topics: [], authors: [] }
const numberFormat = new Intl.NumberFormat()

function SummaryCard({ icon: Icon, label, value, tone }) {
  return (
    <article className="panel an-stat">
      <span className={`an-stat-icon ${tone}`}><Icon size={20} weight="bold" /></span>
      <div>
        <span className="an-stat-label">{label}</span>
        <strong className="an-stat-value">{numberFormat.format(Number(value) || 0)}</strong>
      </div>
    </article>
  )
}

function Panel({ title, children }) {
  return (
    <section className="panel an-panel">
      <header className="an-panel-head">
        <div>
          <h2>{title}</h2>
        </div>
      </header>
      {children}
    </section>
  )
}

function PublicationTrend({ items }) {
  const max = Math.max(1, ...items.map((item) => Number(item.publications) || 0))
  if (!items.length) return <p className="an-empty">No publication data for these filters.</p>

  return (
    <div className="an-chart-scroll">
      <div className="an-bars" role="img" aria-label="Publications by year">
        {items.map((item) => {
          const publications = Number(item.publications) || 0
          const height = Math.max(4, (publications / max) * 100)
          return (
            <div className="an-bar-column" key={item.year} aria-label={`${item.year}: ${publications} papers, ${numberFormat.format(Number(item.citations) || 0)} citations received`} title={`${item.year}: ${publications} papers, ${numberFormat.format(Number(item.citations) || 0)} citations received`}>
              <strong>{numberFormat.format(publications)}</strong>
              <span className="an-bar-track"><i style={{ height: `${height}%` }} /></span>
              <small>{item.year}</small>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MonthlyPublicationTrend({ items }) {
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const max = Math.max(1, ...items.map((item) => Number(item.publications) || 0))
  if (!items.length) return <p className="an-empty">No monthly publication data for these filters.</p>

  return (
    <div className="an-chart-scroll">
      <div className="an-bars an-month-bars" role="img" aria-label="Publications by month">
        {items.map((item) => {
          const publications = Number(item.publications) || 0
          const height = Math.max(4, (publications / max) * 100)
          const label = `${monthNames[Number(item.month) - 1]} ${item.year}`
          return (
            <div className="an-bar-column" key={`${item.year}-${item.month}`} aria-label={`${label}: ${publications} papers, ${numberFormat.format(Number(item.citations) || 0)} citations received`} title={`${label}: ${publications} papers, ${numberFormat.format(Number(item.citations) || 0)} citations received`}>
              <strong>{numberFormat.format(publications)}</strong>
              <span className="an-bar-track"><i style={{ height: `${height}%` }} /></span>
              <small>{label}</small>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MonthlyTopTopics({ items }) {
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  if (!items.length) return <p className="an-empty">No monthly topic data for these filters.</p>

  return (
    <div className="an-table-scroll">
      <table className="an-table an-month-table">
        <thead>
          <tr><th>Month</th><th>Most-published topic</th><th>Papers</th></tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const topics = item.top_topics ?? []
            return (
              <tr key={`${item.year}-${item.month}`}>
                <td>{monthNames[Number(item.month) - 1]} {item.year}</td>
                <td>{topics.length ? topics.map((topic) => topic.topic).join(', ') : 'No topic data'}</td>
                <td>{topics.length ? numberFormat.format(Number(topics[0].paper_count) || 0) : ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function TopicList({ items, emerging = false }) {
  if (!items.length) return <p className="an-empty">{emerging ? 'No topics are growing for this period yet.' : 'No topic data for these filters.'}</p>
  const max = Math.max(1, ...items.map((item) => Number(emerging ? item.current_papers : item.paper_count) || 0))

  return (
    <ol className="an-topic-list">
      {items.map((item) => {
        const papers = Number(emerging ? item.current_papers : item.paper_count) || 0
        const width = `${(papers / max) * 100}%`
        return (
          <li className="an-topic-row" key={item.topic}>
            <div className="an-topic-main">
              <strong title={item.topic}>{item.topic}</strong>
              <span>{numberFormat.format(papers)} paper{papers === 1 ? '' : 's'}</span>
            </div>
            <span className="an-topic-bar" aria-hidden="true"><i style={{ width }} /></span>
            {emerging ? (
              <span className={`an-growth ${item.is_new ? 'is-new' : ''}`}>
                {item.is_new ? `New · ${item.year}` : `+${Number(item.growth_percent).toLocaleString(undefined, { maximumFractionDigits: 1 })}% · ${item.year}`}
              </span>
            ) : (
              <span className="an-topic-citations">{numberFormat.format(Number(item.citation_count) || 0)} citations</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function AuthorTable({ authors }) {
  if (!authors.length) return <p className="an-empty">No authors found for these filters.</p>

  return (
    <div className="an-table-scroll">
      <table className="an-table">
        <thead>
          <tr><th>Author</th><th>Papers</th><th>Citations received</th></tr>
        </thead>
        <tbody>
          {authors.map((author) => (
            <tr key={author.author_key}>
              <td>
                {author.user_id
                  ? <Link to={`/users/${author.user_id}`}>{author.author_name}</Link>
                  : <span>{author.author_name}</span>}
              </td>
              <td>{numberFormat.format(Number(author.paper_count) || 0)}</td>
              <td>{numberFormat.format(Number(author.citation_count) || 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PaperTable({ papers }) {
  if (!papers.length) return <p className="an-empty">No papers found for these filters.</p>

  return (
    <div className="an-table-scroll">
      <table className="an-table an-paper-table">
        <thead>
          <tr><th>Paper</th><th>Year</th><th>Citations received</th></tr>
        </thead>
        <tbody>
          {papers.map((paper) => (
            <tr key={paper.id}>
              <td>
                <Link className="an-paper-title" to={`/articles/${paper.id}`}>{paper.title}</Link>
                <small>{(paper.authors ?? []).join(', ')}{paper.domain ? ` · ${paper.domain}` : ''}</small>
              </td>
              <td>{paper.year}</td>
              <td>{numberFormat.format(Number(paper.citation_count) || 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Analytics() {
  const [filters, setFilters] = useState({ year: '', month: '', topic: '', author: '' })
  const [availableFilters, setAvailableFilters] = useState(EMPTY_FILTERS)
  const [result, setResult] = useState({ key: '', data: null, error: '' })
  const [refreshVersion, setRefreshVersion] = useState(0)

  const requestUrl = useMemo(() => {
    const params = new URLSearchParams()
    for (const key of ['year', 'month', 'topic', 'author']) {
      if (filters[key]) params.set(key, filters[key])
    }
    const query = params.toString()
    return `/analytics${query ? `?${query}` : ''}`
  }, [filters])
  const requestKey = `${requestUrl}#${refreshVersion}`

  useEffect(() => {
    let active = true

    api(requestUrl)
      .then((data) => {
        if (!active) return
        if (!data?.summary || !data?.filters) throw new Error('Analytics data could not be read.')
        setAvailableFilters(data.filters)
        setResult({ key: requestKey, data, error: '' })
      })
      .catch((err) => {
        if (active) setResult({ key: requestKey, data: null, error: err.message || 'Analytics could not be loaded.' })
      })

    return () => { active = false }
  }, [requestUrl, requestKey])

  const loading = result.key !== requestKey
  const data = loading ? null : result.data
  const error = loading ? '' : result.error
  const updateFilter = (event) => {
    const { name, value } = event.target
    setFilters((current) => ({ ...current, [name]: value }))
  }
  const clearFilters = () => setFilters({ year: '', month: '', topic: '', author: '' })
  const hasFilters = Object.values(filters).some(Boolean)
  const summary = data?.summary

  return (
    <div className="page page-wide an-page">
      <PageHeader title="Analytics">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRefreshVersion((value) => value + 1)} disabled={loading}>
          <ArrowClockwise size={16} /> Refresh
        </button>
      </PageHeader>

      <section className="panel an-filters" aria-label="Filters">
        <label className="an-filter" htmlFor="analytics-year">
          <span>Year</span>
          <select id="analytics-year" name="year" value={filters.year} onChange={updateFilter}>
            <option value="">All years</option>
            {availableFilters.years.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
        <label className="an-filter" htmlFor="analytics-month">
          <span>Month</span>
          <select id="analytics-month" name="month" value={filters.month} onChange={updateFilter}>
            <option value="">All months</option>
            {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((month, index) => (
              <option key={month} value={index + 1}>{month}</option>
            ))}
          </select>
        </label>
        <label className="an-filter" htmlFor="analytics-topic">
          <span>Topic</span>
          <select id="analytics-topic" name="topic" value={filters.topic} onChange={updateFilter}>
            <option value="">All topics</option>
            {availableFilters.topics.map((topic) => <option key={topic} value={topic}>{topic}</option>)}
          </select>
        </label>
        <label className="an-filter" htmlFor="analytics-author">
          <span>Author</span>
          <select id="analytics-author" name="author" value={filters.author} onChange={updateFilter}>
            <option value="">All authors</option>
            {availableFilters.authors.map((author) => <option key={author.key} value={author.key}>{author.name}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-ghost an-clear" onClick={clearFilters} disabled={!hasFilters}>
          Clear filters
        </button>
      </section>

      {error && <p className="alert" role="alert">{error}</p>}

      <Crossfade loading={loading} skeleton={<AnalyticsSkeleton />}>
      {data && (
        <>
          <section className="an-stats" aria-label="Research summary">
            <SummaryCard icon={Books} tone="blue" label="Published papers" value={summary.total_papers} />
            <SummaryCard icon={Quotes} tone="orange" label="Citations received" value={summary.total_citations} />
            <SummaryCard icon={UsersThree} tone="teal" label="Researchers" value={summary.total_authors} />
            <SummaryCard icon={TrendUp} tone="purple" label="Avg. citations" value={summary.avg_citations_per_paper} />
          </section>

          <div className="an-grid">
            <Panel title="Publication trends">
              <PublicationTrend items={data.publication_trends ?? []} />
            </Panel>
            <Panel title="Popular topics">
              <TopicList items={data.popular_topics ?? []} />
            </Panel>
          </div>

          <div className="an-grid">
            <Panel title="Monthly publication trends">
              <MonthlyPublicationTrend items={data.monthly_trends ?? []} />
            </Panel>
            <Panel title="Most-published topic by month">
              <MonthlyTopTopics items={data.monthly_trends ?? []} />
            </Panel>
          </div>

          <div className="an-grid">
            <Panel title="Emerging topics">
              <TopicList items={data.emerging_topics ?? []} emerging />
            </Panel>
            <Panel title="Top cited papers">
              <PaperTable papers={data.papers ?? []} />
            </Panel>
          </div>

          <Panel title="Author output and citations">
            <AuthorTable authors={data.authors ?? []} />
          </Panel>

        </>
      )}
      </Crossfade>
    </div>
  )
}
