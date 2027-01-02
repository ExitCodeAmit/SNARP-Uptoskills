import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BellSimpleSlash, CheckCircle, CircleNotch, WarningCircle } from '@phosphor-icons/react'
import { api } from './api'
import { AuthShell } from './Auth'
import { usePageTitle } from './pageTitle'

const LABELS = { sign_in_alerts: 'sign-in alert emails' }

export default function Unsubscribe() {
  const [params] = useSearchParams()
  const link = { u: params.get('u') ?? '', c: params.get('c') ?? '', t: params.get('t') ?? '' }
  const query = new URLSearchParams(link).toString()
  const [state, setState] = useState({ status: 'loading' })
  const [busy, setBusy] = useState(false)
  usePageTitle('Email preferences')

  useEffect(() => {
    let active = true
    api(`/email/unsubscribe?${query}`)
      .then((data) => active && setState({ status: 'ready', subscribed: data.subscribed, category: data.category }))
      .catch((err) => active && setState({ status: 'error', message: err.message }))
    return () => { active = false }
  }, [query])

  const change = async (subscribe) => {
    setBusy(true)
    try {
      const data = await api('/email/unsubscribe', { method: 'POST', body: { ...link, subscribe } })
      setState({ status: 'ready', subscribed: data.subscribed, category: data.category, changed: true })
    } catch (err) {
      setState({ status: 'error', message: err.message })
    } finally {
      setBusy(false)
    }
  }

  const label = LABELS[state.category] ?? 'these emails'
  return (
    <AuthShell>
      <section className="auth-form auth-card-center" aria-live="polite">
        {state.status === 'loading' && (
          <span className="auth-big-icon"><CircleNotch size={30} className="spin" /></span>
        )}
        {state.status === 'error' && (
          <>
            <span className="auth-big-icon warn"><WarningCircle size={30} weight="duotone" /></span>
            <header className="auth-head"><h1>Link not valid</h1><p>{state.message}</p></header>
            <Link to="/settings?tab=notifications" className="btn btn-primary btn-block auth-submit">Open settings</Link>
          </>
        )}
        {state.status === 'ready' && state.subscribed && (
          <>
            <span className="auth-big-icon"><BellSimpleSlash size={30} weight="duotone" /></span>
            <header className="auth-head"><h1>Unsubscribe from {label}?</h1>{state.changed && <p>You're subscribed again.</p>}</header>
            <button type="button" className="btn btn-primary btn-block auth-submit" disabled={busy} onClick={() => change(false)}>Unsubscribe</button>
          </>
        )}
        {state.status === 'ready' && !state.subscribed && (
          <>
            <span className="auth-big-icon ok"><CheckCircle size={30} weight="duotone" /></span>
            <header className="auth-head"><h1>You're unsubscribed</h1><p>No more {label}.</p></header>
            <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={() => change(true)}>Subscribe again</button>
          </>
        )}
      </section>
    </AuthShell>
  )
}
