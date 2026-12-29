let show = null
let nextId = 0

export function setConfirmHost(fn) {
  show = fn
}

export function askConfirm(options) {
  if (!show) {
    return Promise.resolve(options.input === undefined ? window.confirm(options.message) : window.prompt(options.message, options.input))
  }
  nextId += 1
  return new Promise((resolve) => show({ ...options, id: nextId, resolve }))
}

export const showNotice = (message, title = 'Heads up') => askConfirm({ title, message, confirmText: 'OK', cancelText: null, tone: 'primary' })
