import { Component } from 'react'
import { ArrowClockwise, WarningCircle } from '@phosphor-icons/react'

const CHUNK_ERROR = /dynamically imported module|Loading chunk|Importing a module script failed|error loading dynamically/i

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, resetKey: props.resetKey }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.resetKey) return { error: null, resetKey: props.resetKey }
    return null
  }

  componentDidCatch(error, info) {
    console.error('ui_crash', error, info?.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const stale = CHUNK_ERROR.test(String(error?.message ?? error))
    const full = this.props.variant === 'full'
    return (
      <div className={full ? 'status-full' : 'page status-page'}>
        <div className="panel status-card" role="alert">
          <span className="status-icon is-error" aria-hidden="true"><WarningCircle size={30} weight="duotone" /></span>
          <h1>{stale ? 'A new version is available' : 'Something went wrong'}</h1>
          <p className="status-text">{stale ? 'Reload to get the latest version.' : 'This part of the page stopped working.'}</p>
          <div className="status-actions">
            {!stale && !full && <button type="button" className="btn btn-secondary" onClick={() => this.setState({ error: null })}>Try again</button>}
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}><ArrowClockwise size={16} /> Reload page</button>
          </div>
        </div>
      </div>
    )
  }
}
