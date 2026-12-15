import { useId, useState } from 'react'
import { CheckCircle, Flag, LockSimple, X } from '@phosphor-icons/react'
import { Overlay } from './Overlay'

export function ReportStep({ number, title, hint, children }) {
  return (
    <section className="report-step">
      <header className="report-step-head">
        <span className="report-step-number" aria-hidden="true">{number}</span>
        <div>
          <h3>{title}</h3>
          {hint && <p>{hint}</p>}
        </div>
      </header>
      <div className="report-step-body">{children}</div>
    </section>
  )
}

export function ReportOptions({ name, options, value, onChange }) {
  return (
    <div className="report-options" role="radiogroup" aria-label="Report reason">
      {options.map((option) => (
        <label key={option.value} className={`report-option ${value === option.value ? 'is-selected' : ''}`}>
          <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
          <span className="report-option-dot" aria-hidden="true" />
          <span className="report-option-text">
            <strong>{option.label}</strong>
            <small>{option.hint}</small>
          </span>
        </label>
      ))}
    </div>
  )
}

export default function ReportSheet({ title, subtitle, submitLabel = 'Submit report', canSubmit = true, onSubmit, onClose, children }) {
  const titleId = useId()
  const [state, setState] = useState({ busy: false, error: '', done: null })
  const close = () => { if (!state.busy) onClose() }

  const submit = async (event) => {
    event.preventDefault()
    if (!canSubmit || state.busy) return
    setState({ busy: true, error: '', done: null })
    try {
      const done = await onSubmit()
      if (done === false) { onClose(); return }
      setState({ busy: false, error: '', done: done ?? {} })
    } catch (err) {
      setState({ busy: false, error: err.message || 'The report could not be sent. Please try again.', done: null })
    }
  }

  if (state.done) {
    return (
      <Overlay className="report-sheet" labelledBy={titleId} onClose={onClose}>
        <span className="report-sheet-grip" aria-hidden="true" />
        <div className="report-done" role="status">
          <span className="report-done-icon" aria-hidden="true"><CheckCircle size={30} weight="fill" /></span>
          <h2 id={titleId}>Report submitted</h2>
          <p>Your report has been submitted successfully. Our moderation team will review it.</p>
          <p className="report-done-note">You can follow its status in Settings, under My reports.</p>
          <button type="button" className="btn btn-primary" onClick={onClose} autoFocus>Done</button>
        </div>
      </Overlay>
    )
  }

  return (
    <Overlay className="report-sheet" labelledBy={titleId} onClose={close}>
      <span className="report-sheet-grip" aria-hidden="true" />
      <form className="report-sheet-form" onSubmit={submit} noValidate>
        <header className="report-sheet-head">
          <span className="report-sheet-icon" aria-hidden="true"><Flag size={18} weight="bold" /></span>
          <div className="report-sheet-heading">
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn report-sheet-close" onClick={close} aria-label="Close" disabled={state.busy}><X size={18} /></button>
        </header>
        <div className="report-sheet-body">
          {children}
        </div>
        <footer className="report-sheet-foot">
          {state.error && <p className="report-sheet-error" role="alert">{state.error}</p>}
          <p className="report-sheet-privacy"><LockSimple size={14} /> Private. The person you report is not told who reported them.</p>
          <div className="report-sheet-actions">
            <button type="button" className="btn btn-ghost" onClick={close} disabled={state.busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!canSubmit || state.busy}>{state.busy ? 'Sending…' : submitLabel}</button>
          </div>
        </footer>
      </form>
    </Overlay>
  )
}
