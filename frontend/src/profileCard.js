import { readableOn } from './theme'

export const CARD_TEMPLATES = [
  { value: 'classic', label: 'Classic' },
  { value: 'minimal', label: 'Minimal' },
  { value: 'centered', label: 'Centered' },
  { value: 'banner', label: 'Banner' },
]

export const CARD_COLORS = [
  { key: 'background', label: 'Background', fallback: '#eaf1f8' },
  { key: 'text', label: 'Text', fallback: '#44484e' },
  { key: 'name', label: 'Name', fallback: '#17191c' },
  { key: 'button', label: 'Button', fallback: '#1f3f66' },
  { key: 'border', label: 'Border', fallback: '#d2ccbf' },
]

export const CARD_SHADOWS = [
  { value: 'none', label: 'None' },
  { value: 'soft', label: 'Soft' },
  { value: 'strong', label: 'Strong' },
]

export const CARD_RADIUS_MAX = 32
export const CARD_RADIUS_DEFAULT = 16

export function cleanCard(card) {
  return Object.fromEntries(Object.entries(card ?? {}).filter(([, value]) => value !== '' && value != null))
}

export function cardPresentation(card = {}) {
  const template = CARD_TEMPLATES.some((item) => item.value === card.template) ? card.template : 'classic'
  const classes = [`pd-card-${template}`]
  const style = {}
  if (card.background) { classes.push('has-card-bg'); style['--card-bg'] = card.background; style['--card-on-bg'] = readableOn(card.background) }
  if (card.text) { classes.push('has-card-text'); style['--card-text'] = card.text }
  if (card.name) { classes.push('has-card-name'); style['--card-name'] = card.name }
  if (card.button) { classes.push('has-card-button'); style['--card-btn'] = card.button; style['--card-on-btn'] = readableOn(card.button) }
  if (card.border) { classes.push('has-card-border'); style['--card-border'] = card.border }
  if (Number.isInteger(card.radius)) { classes.push('has-card-radius'); style['--card-radius'] = `${card.radius}px` }
  if (card.shadow && card.shadow !== 'none') classes.push(`pd-shadow-${card.shadow}`)
  return { className: classes.join(' '), style }
}
