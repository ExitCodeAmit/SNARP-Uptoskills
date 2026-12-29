const HEX = /^#[0-9a-f]{6}$/i

export const UI_COLOR_KEYS = ['primary', 'primaryHover', 'secondary', 'secondaryText', 'heading']
export const CARD_COLOR_KEYS = ['background', 'text', 'name', 'button', 'border']
export const CARD_TEMPLATES = ['classic', 'minimal', 'centered', 'banner']
export const CARD_SHADOWS = ['none', 'soft', 'strong']
export const CARD_RADIUS_MAX = 32

const invalid = (field, message) => Object.assign(new Error(message), { field })

function asObject(input, field) {
  if (input == null) return {}
  if (typeof input !== 'object' || Array.isArray(input)) throw invalid(field, 'Customization must be an object')
  return input
}

function pickColors(input, keys) {
  const out = {}
  for (const key of keys) {
    const value = input[key]
    if (value == null || value === '') continue
    if (typeof value !== 'string' || !HEX.test(value)) throw invalid(key, 'Use a colour like #1f4e5f')
    out[key] = value.toLowerCase()
  }
  return out
}

export function validateUiColors(input) {
  return pickColors(asObject(input, 'ui_colors'), UI_COLOR_KEYS)
}

export function validateProfileCard(input) {
  const card = asObject(input, 'profile_card')
  const out = pickColors(card, CARD_COLOR_KEYS)
  if (card.template != null) {
    if (!CARD_TEMPLATES.includes(card.template)) throw invalid('template', 'Choose one of the card styles')
    out.template = card.template
  }
  if (card.shadow != null) {
    if (!CARD_SHADOWS.includes(card.shadow)) throw invalid('shadow', 'Choose one of the shadow options')
    out.shadow = card.shadow
  }
  if (card.radius != null) {
    if (!Number.isInteger(card.radius) || card.radius < 0 || card.radius > CARD_RADIUS_MAX) throw invalid('radius', `Corner radius must be 0 to ${CARD_RADIUS_MAX}`)
    out.radius = card.radius
  }
  return out
}
