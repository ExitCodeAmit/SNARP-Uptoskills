import { useEffect, useSyncExternalStore } from 'react'

const KEY = 'snarp-theme'
const EVENT = 'snarp:theme-changed'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

function readPreference() {
  try {
    const value = localStorage.getItem(KEY)
    return ['light', 'dark'].includes(value) ? value : 'system'
  } catch {
    return 'system'
  }
}

export function setThemePreference(preference) {
  try { localStorage.setItem(KEY, preference) } catch {}
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(onChange) {
  const query = media()
  window.addEventListener(EVENT, onChange)
  window.addEventListener('storage', onChange)
  query.addEventListener('change', onChange)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener('storage', onChange)
    query.removeEventListener('change', onChange)
  }
}

const snapshot = () => {
  const preference = readPreference()
  const resolved = preference === 'system' ? (media().matches ? 'dark' : 'light') : preference
  return `${preference}:${resolved}`
}

export function useTheme() {
  const [preference, resolved] = useSyncExternalStore(subscribe, snapshot).split(':')
  return { preference, resolved, setPreference: setThemePreference }
}

const DISPLAY_KEY = 'snarp-display'
const DISPLAY_EVENT = 'snarp:display-changed'
export const TEXT_SIZES = ['small', 'default', 'large']

function readDisplay() {
  try {
    const value = JSON.parse(localStorage.getItem(DISPLAY_KEY) ?? '{}')
    return `${TEXT_SIZES.includes(value?.text) ? value.text : 'default'}:${value?.motion === 'reduce' ? 'reduce' : 'full'}`
  } catch {
    return 'default:full'
  }
}

function subscribeDisplay(onChange) {
  window.addEventListener(DISPLAY_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(DISPLAY_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

function applyDisplay(value) {
  const [text, motion] = value.split(':')
  const root = document.documentElement
  if (text === 'default') delete root.dataset.text
  else root.dataset.text = text
  if (motion === 'reduce') root.dataset.motion = 'reduce'
  else delete root.dataset.motion
}

export function useDisplay() {
  const [text, motion] = useSyncExternalStore(subscribeDisplay, readDisplay).split(':')
  const setDisplay = (change) => {
    try { localStorage.setItem(DISPLAY_KEY, JSON.stringify({ text, motion, ...change })) } catch {}
    window.dispatchEvent(new Event(DISPLAY_EVENT))
  }
  return { text, motion, setDisplay }
}

export function applyStoredTheme() {
  document.documentElement.dataset.theme = snapshot().split(':')[1]
  applyDisplay(readDisplay())
}

export function clearTheme() {
  delete document.documentElement.dataset.theme
  applyDisplay('default:full')
}

export function useApplyTheme() {
  const { resolved } = useTheme()
  const display = useSyncExternalStore(subscribeDisplay, readDisplay)
  useEffect(() => {
    document.documentElement.dataset.theme = resolved
  }, [resolved])
  useEffect(() => {
    applyDisplay(display)
  }, [display])
  useEffect(() => clearTheme, [])
  return resolved
}
