import { useId, useState } from 'react'
import { CheckCircle, Flag, X } from '@phosphor-icons/react'
import { Overlay } from './Overlay'

export function ReportField({ label, optional, htmlFor, children }) {
  const Tag = htmlFor ? 'label' : 'span'
  return (
    <div className="report-field">
      <Tag className="report-field-label" htmlFor={htmlFor}>{label}{optional && <small> (optional)</small>}</Tag>
      {children}
    </div>
  )
}

export function ReportChips({ name, options, value, onChange }) {
  return (
    <div className="report-chips" role="radiogroup">
      {options.map((option) => (
        <label key={option.value} className={`report-chip ${value === option.value ? 'is-selected' : ''}`} title={option.label}>
          <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
          {option.short ?? option.label}
        </label>
      ))}
    </div>
  )
}

export default function ReportSheet({ title, canSubmit = true, onSubmit, onClose, children }) {
  const titleId = useId()
  const [state, setState] = useState({ busy: false, error: '', done: false })
  const close = () => { if (!state.busy) onClose() }

  const submit = async (event) => {
    event.preventDefault()
    if (!canSubmit || state.busy) return
    setState({ busy: true, error: '', done: false })
    try {
      if ((await onSubmit()) === false) { onClose(); return }
      setState({ busy: false, error: '', done: true })
    } catch (err) {
      setState({ busy: false, error: err.message || 'Could not send the report. Try again.', done: false })
    }
  }

  if (state.done) {
    return (
      <Overlay className="report-sheet" labelledBy={titleId} onClose={onClose}>
        <span className="report-sheet-grip" aria-hidden="true" />
        <div className="report-done" role="status">
          <span className="report-done-icon" aria-hidden="true"><CheckCircle size={28} weight="fill" /></span>
          <h2 id={titleId}>Report submitted</h2>
          <p>Your report has been submitted successfully. Our moderation team will review it.</p>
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
          <span className="report-sheet-icon" aria-hidden="true"><Flag size={16} weight="bold" /></span>
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn report-sheet-close" onClick={close} aria-label="Close" disabled={state.busy}><X size={18} /></button>
        </header>
        <div className="report-sheet-body">{children}</div>
        <footer className="report-sheet-foot">
          {state.error && <p className="report-sheet-error" role="alert">{state.error}</p>}
          <div className="report-sheet-actions">
            <button type="button" className="btn btn-ghost" onClick={close} disabled={state.busy}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!canSubmit || state.busy}>{state.busy ? 'Sending…' : 'Submit report'}</button>
          </div>
        </footer>
      </form>
    </Overlay>
  )
}
