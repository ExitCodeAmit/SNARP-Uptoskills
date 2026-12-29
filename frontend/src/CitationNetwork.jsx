// Citation network: how papers on SNARP cite each other. Authors can scan a paper's PDF for
// references to other SNARP papers, review the matches, or register a citation by hand.
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowClockwise, ArrowRight, Check, FileMagnifyingGlass, Info, LinkSimple, MagnifyingGlass,
  Plus, Quotes, Star, TrendUp, X, Books, ChartBar,
} from '@phosphor-icons/react'
import { api } from './api'
import { PageHeader } from './components/ui'
import CitationGraph from './CitationGraph'
import './CitationNetwork.css'

const EMPTY = {
  summary: { total_citations: 0, cited_papers: 0, citing_papers: 0 },
  leaders: [],
  recent: [],
  monthly: [],
  network: [],
  myPapers: [],
  discoverable: [],
}

const errorText = (error) => error?.message || 'Something went wrong. Please try again.'

const dateText = (value) =>
  value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''

const percent = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? `${Math.round(n * 100)}%` : '—'
}

const MATCH_LABEL = { doi: 'DOI match', title: 'Title match', fuzzy: 'Close title match' }

function Stat({ icon: Icon, tone, label, value, hint }) {
  return (
    <article className="panel cn-stat">
      <span className={`cn-stat-icon ${tone}`}><Icon size={20} weight="bold" /></span>
      <div>
        <span className="cn-stat-label">{label}</span>
        <strong className="cn-stat-value">{Number(value || 0).toLocaleString()}</strong>
        <small className="cn-stat-hint">{hint}</small>
      </div>
    </article>
  )
}

function PanelHead({ icon: Icon, title, sub, children }) {
  return (
    <header className="cn-panel-head">
      {Icon && <span className="cn-panel-icon"><Icon size={18} weight="bold" /></span>}
      <div className="cn-panel-title">
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </header>
  )
}

export default function CitationNetwork() {
  const [data, setData] = useState(EMPTY)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [citingPaperId, setCitingPaperId] = useState('')
  const [citedPaperId, setCitedPaperId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Automatic PDF reference scanning and the review queue (authors only).
  const [scanPaperId, setScanPaperId] = useState('')
  const [scanning, setScanning] = useState(false)
  const [suggestions, setSuggestions] = useState([])
  const [suggestionsLoading, setSuggestionsLoading] = useState(true)
  const [suggestionsError, setSuggestionsError] = useState('')
  const [canScan, setCanScan] = useState(true)
  const [reviewingId, setReviewingId] = useState('')

  const loadDashboard = useCallback(async (query = '') => {
    try {
      setError('')
      const result = await api(`/citations/dashboard${query ? `?q=${encodeURIComponent(query)}` : ''}`)
      setData({ ...EMPTY, ...result, summary: { ...EMPTY.summary, ...(result?.summary || {}) } })
    } catch (err) {
      setError(errorText(err))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  const loadSuggestions = useCallback(async () => {
    setSuggestionsLoading(true)
    setSuggestionsError('')
    try {
      const result = await api('/citations/suggestions')
      setSuggestions(Array.isArray(result?.suggestions) ? result.suggestions : [])
      setCanScan(true)
    } catch (err) {
      setSuggestions([])
      // Members without author access can't scan; show a friendly note instead of an error.
      if (err.status === 403) setCanScan(false)
      else setSuggestionsError(errorText(err))
    } finally {
      setSuggestionsLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => loadSuggestions(), 0)
    return () => window.clearTimeout(timer)
  }, [loadSuggestions])

  useEffect(() => {
    const query = search.trim()
    if (query.length === 1) return undefined
    const timer = window.setTimeout(() => loadDashboard(query), query ? 350 : 0)
    return () => window.clearTimeout(timer)
  }, [search, loadDashboard])

  const maxMonthly = useMemo(() => Math.max(1, ...data.monthly.map((item) => Number(item.citations) || 0)), [data.monthly])
  const maxLeader = Math.max(1, ...data.leaders.map((paper) => Number(paper.citation_count) || 0))
  const hasOwnPapers = data.myPapers.length > 0

  async function registerCitation(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!citingPaperId || !citedPaperId) return setError('Choose both papers before adding a citation.')
    if (String(citingPaperId) === String(citedPaperId)) return setError('A paper cannot cite itself.')
    setSubmitting(true)
    try {
      const result = await api('/citations', { method: 'POST', body: { citingPaperId, citedPaperId } })
      setNotice(result?.message || 'Citation added.')
      setCitingPaperId('')
      setCitedPaperId('')
      await loadDashboard(search.trim())
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function scanPaperReferences() {
    setError('')
    setNotice('')
    if (!scanPaperId) return setError('Choose one of your published papers to scan.')
    setScanning(true)
    try {
      const result = await api(`/papers/${encodeURIComponent(scanPaperId)}/scan-references`, { method: 'POST' })
      const found = Number(result?.matchedCount) || 0
      setNotice(result?.message || (found === 1 ? '1 possible citation found.' : `${found} possible citations found.`))
      if (Array.isArray(result?.suggestions)) setSuggestions(result.suggestions)
      else await loadSuggestions()
      await loadDashboard(search.trim())
    } catch (err) {
      setError(errorText(err))
    } finally {
      setScanning(false)
    }
  }

  async function reviewSuggestion(id, decision) {
    setError('')
    setNotice('')
    setReviewingId(`${id}:${decision}`)
    try {
      const result = await api(`/citations/suggestions/${encodeURIComponent(id)}/${decision}`, { method: 'POST' })
      setNotice(result?.message || (decision === 'accept' ? 'Citation added.' : 'Suggestion dismissed.'))
      await Promise.all([loadSuggestions(), loadDashboard(search.trim())])
    } catch (err) {
      setError(errorText(err))
    } finally {
      setReviewingId('')
    }
  }

  function refresh() {
    setRefreshing(true)
    loadDashboard(search.trim())
    loadSuggestions()
  }

  const header = (
    <PageHeader title="Citation network" sub="See how research on SNARP connects, and link your papers to the work they cite.">
      <button type="button" className="btn btn-secondary btn-sm" onClick={refresh} disabled={refreshing || loading}>
        <ArrowClockwise size={16} className={refreshing ? 'cn-spin' : undefined} /> {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>
    </PageHeader>
  )

  if (loading) {
    return (
      <div className="page page-wide cn-page">
        {header}
        <div className="panel cn-loading" role="status"><span className="cn-spinner" /> Loading citation network…</div>
      </div>
    )
  }

  return (
    <div className="page page-wide cn-page">
      {header}

      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="alert alert-success" role="status">{notice}</p>}

      <section className="cn-stats" aria-label="Citation summary">
        <Stat icon={LinkSimple} tone="blue" label="Total citations" value={data.summary.total_citations} hint="Added on SNARP" />
        <Stat icon={Books} tone="orange" label="Cited papers" value={data.summary.cited_papers} hint="Papers referenced by others" />
        <Stat icon={TrendUp} tone="teal" label="Citing papers" value={data.summary.citing_papers} hint="Papers that cite others" />
      </section>

      <section className="cn-row cn-row-graph">
        <CitationGraph edges={data.network} />

        <article className="panel cn-panel">
          <PanelHead icon={Star} title="Most cited papers" sub="Ranked by citations on SNARP" />
          {data.leaders.length ? (
            <ol className="cn-leaders">
              {data.leaders.map((paper, index) => {
                const count = Number(paper.citation_count) || 0
                return (
                  <li key={paper.id}>
                    <span className="cn-rank">{index + 1}</span>
                    <div className="cn-leader-body">
                      <span className="cn-leader-title" title={paper.title}>{paper.title}</span>
                      <span className="cn-bar"><span style={{ width: `${(count / maxLeader) * 100}%` }} /></span>
                    </div>
                    <span className="cn-leader-count">{count}</span>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="cn-empty">No citations yet.</p>
          )}
        </article>
      </section>

      <section className="cn-row">
        <article className="panel cn-panel">
          <PanelHead icon={FileMagnifyingGlass} title="Scan PDF references" sub="Find SNARP papers listed in your paper's reference section." />
          {!canScan ? (
            <p className="cn-note"><Info size={16} /> Scanning is available to authors. Once you have a published paper, you can scan its PDF here.</p>
          ) : (
            <>
              <label className="cn-field">
                <span>Paper to scan</span>
                <select value={scanPaperId} onChange={(event) => setScanPaperId(event.target.value)} disabled={!hasOwnPapers || scanning}>
                  <option value="">{hasOwnPapers ? 'Choose one of your published papers' : 'No published papers yet'}</option>
                  {data.myPapers.map((paper) => <option key={paper.id} value={paper.id}>{paper.title}</option>)}
                </select>
              </label>
              <button type="button" className="btn btn-primary btn-block" onClick={scanPaperReferences} disabled={!scanPaperId || scanning}>
                <FileMagnifyingGlass size={18} /> {scanning ? 'Scanning PDF…' : 'Scan PDF references'}
              </button>
              <p className="cn-note">
                <Info size={16} />
                {hasOwnPapers
                  ? 'Matches are only suggestions. Review each one before adding it. Scanned image-only PDFs can’t be read.'
                  : 'You need a published paper with a PDF before you can scan.'}
              </p>
            </>
          )}
        </article>

        <article className="panel cn-panel">
          <PanelHead icon={Plus} title="Add a citation" sub="Link one of your published papers to a paper it cites." />
          <form className="cn-form" onSubmit={registerCitation}>
            <label className="cn-field">
              <span>Your paper</span>
              <select value={citingPaperId} onChange={(event) => setCitingPaperId(event.target.value)} disabled={!hasOwnPapers}>
                <option value="">{hasOwnPapers ? 'Choose one of your published papers' : 'No published papers yet'}</option>
                {data.myPapers.map((paper) => <option key={paper.id} value={paper.id}>{paper.title}</option>)}
              </select>
            </label>
            <label className="cn-field">
              <span>Cites this paper</span>
              <select value={citedPaperId} onChange={(event) => setCitedPaperId(event.target.value)} disabled={!data.discoverable.length}>
                <option value="">Choose a research paper</option>
                {data.discoverable
                  .filter((paper) => String(paper.id) !== String(citingPaperId))
                  .map((paper) => (
                    <option key={paper.id} value={paper.id}>{paper.title}{paper.domain ? ` (${paper.domain})` : ''}</option>
                  ))}
              </select>
            </label>
            <button type="submit" className="btn btn-primary btn-block" disabled={submitting || !hasOwnPapers || !citingPaperId || !citedPaperId}>
              <Plus size={18} weight="bold" /> {submitting ? 'Adding…' : 'Add citation'}
            </button>
            {!hasOwnPapers && <p className="cn-note"><Info size={16} /> Only your own published papers can cite other papers.</p>}
          </form>
        </article>
      </section>

      {canScan && (
        <section className="panel cn-panel cn-suggestions">
          <PanelHead icon={Quotes} title="Citation suggestions" sub="Found by scanning PDFs. Add the ones that are correct.">
            <span className="cn-count" aria-label={`${suggestions.length} suggestions`}>{suggestions.length}</span>
          </PanelHead>
          {suggestionsError && <p className="alert" role="alert">{suggestionsError}</p>}
          {suggestionsLoading ? (
            <p className="cn-empty">Loading suggestions…</p>
          ) : suggestions.length ? (
            <ul className="cn-suggestion-list">
              {suggestions.map((s) => {
                const busy = reviewingId.startsWith(`${s.id}:`)
                return (
                  <li key={s.id} className="cn-suggestion">
                    <div className="cn-suggestion-top">
                      <span className="cn-tag">{MATCH_LABEL[s.match_type] || 'Possible match'}</span>
                      <span className="cn-confidence">{percent(s.confidence)} match</span>
                    </div>
                    <div className="cn-flow">
                      <div><small>Your paper</small><strong>{s.citing_title}</strong></div>
                      <ArrowRight size={18} className="cn-flow-arrow" aria-hidden="true" />
                      <div><small>May cite</small><strong>{s.cited_title}</strong></div>
                    </div>
                    {s.evidence_text && <blockquote className="cn-evidence">{s.evidence_text}</blockquote>}
                    <div className="cn-suggestion-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => reviewSuggestion(s.id, 'accept')} disabled={busy}>
                        <Check size={16} weight="bold" /> {reviewingId === `${s.id}:accept` ? 'Adding…' : 'Add citation'}
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => reviewSuggestion(s.id, 'dismiss')} disabled={busy}>
                        <X size={16} /> {reviewingId === `${s.id}:dismiss` ? 'Dismissing…' : 'Dismiss'}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="cn-empty">No suggestions waiting. Scan one of your papers to find references.</p>
          )}
        </section>
      )}

      <section className="cn-row cn-row-bottom">
        <article className="panel cn-panel">
          <PanelHead icon={ChartBar} title="Citation activity" sub="Citations added in the last six months" />
          {data.monthly.length ? (
            <div className="cn-chart" role="img" aria-label={`Citations per month: ${data.monthly.map((m) => `${m.month} ${m.citations}`).join(', ')}`}>
              {data.monthly.map((item) => {
                const value = Number(item.citations) || 0
                return (
                  <div className="cn-chart-col" key={item.month}>
                    <strong>{value}</strong>
                    <span className="cn-chart-track"><span style={{ height: `${value ? Math.max(6, (value / maxMonthly) * 100) : 0}%` }} /></span>
                    <small>{item.month}</small>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="cn-empty">Activity will show here once citations are added.</p>
          )}
        </article>

        <article className="panel cn-panel">
          <PanelHead icon={LinkSimple} title="Recent citations">
            <label className="cn-search">
              <MagnifyingGlass size={16} aria-hidden="true" />
              <input type="search" placeholder="Search papers" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search citations by paper" />
            </label>
          </PanelHead>
          {data.recent.length ? (
            <ul className="cn-recent">
              {data.recent.map((item) => (
                <li key={item.id}>
                  <span className="cn-recent-title">{item.citing_title}</span>
                  <span className="cn-recent-cites"><ArrowRight size={14} aria-hidden="true" /> cites</span>
                  <span className="cn-recent-title">{item.cited_title}</span>
                  <time dateTime={item.created_at}>{dateText(item.created_at)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cn-empty">{search.trim() ? 'No citations match your search.' : 'No citations yet.'}</p>
          )}
        </article>
      </section>

      <p className="cn-disclaimer">
        These numbers count citations added on SNARP only. They are not global counts from Google Scholar, Scopus or
        other indexes. PDF matches stay as suggestions until the author adds them.
      </p>
    </div>
  )
}
