import { useEffect, useState } from 'react'
import { Info, WarningCircle } from '@phosphor-icons/react'
import { Overlay } from './Overlay'
import { setConfirmHost } from './confirm'

// "Are you sure?" dialog for destructive actions. onConfirm may be async; errors are shown inline.
export default function ConfirmDialog({ title, message, confirmText = 'Delete', cancelText = 'Cancel', tone = 'danger', children, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const danger = tone === 'danger'
  const confirm = async () => {
    setBusy(true)
    setError('')
    try {
      await onConfirm()
    } catch (err) {
      setError(err.message || 'That did not work. Please try again.')
      setBusy(false)
    }
  }
  return (
    <Overlay className="confirm-dialog" labelledBy="confirm-dialog-title" onClose={() => { if (!busy) onCancel() }}>
      <span className={`confirm-dialog-icon ${danger ? '' : 'is-info'}`} aria-hidden="true">
        {danger ? <WarningCircle size={26} weight="fill" /> : <Info size={26} weight="fill" />}
      </span>
      <h2 id="confirm-dialog-title">{title}</h2>
      {message && <p>{message}</p>}
      {children}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="confirm-dialog-actions">
        {cancelText && <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>{cancelText}</button>}
        <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={confirm} disabled={busy}>{busy ? 'Working…' : confirmText}</button>
      </div>
    </Overlay>
  )
}

export function ConfirmHost() {
  const [request, setRequest] = useState(null)
  const [value, setValue] = useState('')

  useEffect(() => {
    setConfirmHost((next) => {
      setValue(next.input ?? '')
      setRequest(next)
    })
    return () => setConfirmHost(null)
  }, [])

  if (!request) return null
  const asking = request.input !== undefined
  const answer = (result) => {
    setRequest(null)
    request.resolve(result)
  }

  return (
    <ConfirmDialog
      key={request.id}
      title={request.title}
      message={request.message}
      confirmText={request.confirmText ?? 'OK'}
      cancelText={request.cancelText === undefined ? 'Cancel' : request.cancelText}
      tone={request.tone ?? 'danger'}
      onCancel={() => answer(asking ? null : false)}
      onConfirm={() => answer(asking ? value : true)}
    >
      {asking && (
        <input className="confirm-dialog-input" value={value} maxLength={120} autoFocus aria-label={request.title}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') answer(value) }} />
      )}
    </ConfirmDialog>
  )
}
