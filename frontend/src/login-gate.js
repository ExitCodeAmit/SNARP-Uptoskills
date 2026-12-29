import { createContext, useContext, useEffect, useRef } from 'react'

// On public pages, holds a function that asks a guest to log in or sign up (see LoginPrompt.jsx).
// It is null for signed-in users, so components can tell the two apart:
//   const askToLogin = useLoginGate()
//   if (askToLogin) return askToLogin('like')
export const LoginGateContext = createContext(null)

export const useLoginGate = () => useContext(LoginGateContext)

const SCROLL_FIRST = 5
const SCROLL_AGAIN = 8
const WELCOME_MS = 20_000
const WELCOME_KEY = 'snarp-guest-welcome-shown'

export function useGuestNudges(listRef, count) {
  const askToLogin = useLoginGate()
  const seen = useRef(new Set())
  const nextAt = useRef(SCROLL_FIRST)
  const asked = useRef(false)

  useEffect(() => {
    const list = listRef.current
    if (!list || !askToLogin) return undefined
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) seen.current.add(entry.target.id)
      if (seen.current.size >= nextAt.current) {
        nextAt.current = seen.current.size + SCROLL_AGAIN
        asked.current = true
        askToLogin('scroll')
      }
    }, { threshold: 0.6 })
    list.querySelectorAll(':scope > li[id]').forEach((card) => observer.observe(card))
    return () => observer.disconnect()
  }, [listRef, count, askToLogin])

  useEffect(() => {
    if (!askToLogin) return undefined
    try { if (sessionStorage.getItem(WELCOME_KEY)) return undefined } catch { /* empty */ }
    const timer = setTimeout(() => {
      if (asked.current) return
      asked.current = true
      try { sessionStorage.setItem(WELCOME_KEY, '1') } catch { /* empty */ }
      askToLogin('welcome')
    }, WELCOME_MS)
    return () => clearTimeout(timer)
  }, [askToLogin])
}
