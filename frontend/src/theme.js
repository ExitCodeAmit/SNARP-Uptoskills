import { useEffect, useSyncExternalStore } from 'react'

const KEY = 'snarp-theme'
const EVENT = 'snarp:theme-changed'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')
const THEMES = ['ivory', 'light', 'dark', 'system']
const DEFAULT_THEME = 'ivory'

function readPreference() {
  try {
    const value = localStorage.getItem(KEY)
    return THEMES.includes(value) ? value : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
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
  const resolved = preference === 'system' ? (media().matches ? 'dark' : 'light') : preference === 'ivory' ? 'light' : preference
  return `${preference}:${resolved}`
}

function applyPalette(preference) {
  if (preference === 'ivory') document.documentElement.dataset.palette = 'ivory'
  else delete document.documentElement.dataset.palette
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

const UI_KEY = 'snarp-ui-colors'
const UI_EVENT = 'snarp:ui-colors-changed'
export const UI_COLOR_KEYS = ['primary', 'primaryHover', 'secondary', 'secondaryText', 'heading']
const HEX = /^#[0-9a-f]{6}$/i

function cleanColors(value) {
  const out = {}
  for (const key of UI_COLOR_KEYS) if (typeof value?.[key] === 'string' && HEX.test(value[key])) out[key] = value[key].toLowerCase()
  return out
}

function readUiColorsRaw() {
  try { return localStorage.getItem(UI_KEY) ?? '{}' } catch { return '{}' }
}

export function readUiColors() {
  try { return cleanColors(JSON.parse(readUiColorsRaw())) } catch { return {} }
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export const readableOn = (hex) => (luminance(hex) > 0.4 ? '#17191c' : '#ffffff')

export function contrastRatio(a, b) {
  if (!HEX.test(a ?? '') || !HEX.test(b ?? '')) return 21
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export const isHexColor = (value) => HEX.test(value ?? '')

const UI_VARS = ['--u-primary', '--u-primary-hover', '--u-primary-active', '--u-on-primary', '--u-secondary', '--u-secondary-text', '--u-heading']
const UI_FLAGS = ['uiPrimary', 'uiSecondary', 'uiHeading']

export function applyUiColors(value) {
  const colors = cleanColors(value)
  const root = document.documentElement
  UI_VARS.forEach((name) => root.style.removeProperty(name))
  UI_FLAGS.forEach((flag) => delete root.dataset[flag])
  if (colors.primary) {
    const hover = colors.primaryHover ?? `color-mix(in srgb, ${colors.primary} 84%, #000000)`
    root.style.setProperty('--u-primary', colors.primary)
    root.style.setProperty('--u-primary-hover', hover)
    root.style.setProperty('--u-primary-active', `color-mix(in srgb, ${colors.primaryHover ?? colors.primary} 78%, #000000)`)
    root.style.setProperty('--u-on-primary', readableOn(colors.primary))
    root.dataset.uiPrimary = ''
  }
  if (colors.secondary || colors.secondaryText) {
    const background = colors.secondary ?? '#ffffff'
    root.style.setProperty('--u-secondary', background)
    root.style.setProperty('--u-secondary-text', colors.secondaryText ?? readableOn(background))
    root.dataset.uiSecondary = ''
  }
  if (colors.heading) {
    root.style.setProperty('--u-heading', colors.heading)
    root.dataset.uiHeading = ''
  }
}

export function saveUiColors(value) {
  const colors = cleanColors(value)
  if (JSON.stringify(colors) === JSON.stringify(readUiColors())) return colors
  try {
    if (Object.keys(colors).length) localStorage.setItem(UI_KEY, JSON.stringify(colors))
    else localStorage.removeItem(UI_KEY)
  } catch { return null }
  window.dispatchEvent(new Event(UI_EVENT))
  return colors
}

function subscribeUi(onChange) {
  window.addEventListener(UI_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(UI_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

export function useUiColors() {
  const raw = useSyncExternalStore(subscribeUi, readUiColorsRaw)
  try { return cleanColors(JSON.parse(raw)) } catch { return {} }
}

export function applyStoredTheme() {
  const [preference, resolved] = snapshot().split(':')
  document.documentElement.dataset.theme = resolved
  applyPalette(preference)
  applyDisplay(readDisplay())
  applyUiColors(readUiColors())
}

export function clearTheme() {
  delete document.documentElement.dataset.theme
  applyPalette('')
  applyDisplay('default:full')
  applyUiColors({})
}

export function useApplyTheme({ ui = false } = {}) {
  const { preference, resolved } = useTheme()
  const display = useSyncExternalStore(subscribeDisplay, readDisplay)
  const uiRaw = useSyncExternalStore(subscribeUi, readUiColorsRaw)
  useEffect(() => {
    if (!ui) return applyUiColors({})
    try { applyUiColors(JSON.parse(uiRaw)) } catch { applyUiColors({}) }
  }, [uiRaw, ui])
  useEffect(() => {
    document.documentElement.dataset.theme = resolved
    applyPalette(preference)
  }, [resolved, preference])
  useEffect(() => {
    applyDisplay(display)
  }, [display])
  useEffect(() => clearTheme, [])
  return resolved
}
