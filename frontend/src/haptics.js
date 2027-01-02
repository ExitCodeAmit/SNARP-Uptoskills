let iosSwitch = null

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

function iosSwitchLabel() {
  if (iosSwitch?.isConnected) return iosSwitch
  const label = document.createElement('label')
  label.setAttribute('aria-hidden', 'true')
  label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.tabIndex = -1
  input.setAttribute('switch', '')
  label.append(input)
  document.body.append(label)
  iosSwitch = label
  return label
}

export function hapticTick() {
  if (typeof navigator === 'undefined') return
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(8)
    return
  }
  if (isIos()) {
    const active = document.activeElement
    iosSwitchLabel().click()
    if (active instanceof HTMLElement && document.activeElement !== active) active.focus({ preventScroll: true })
  }
}
