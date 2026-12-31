import { api } from './api'

const FRESH_MS = 2000
let cached = null

export function fetchMe() {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.promise
  const promise = api('/auth/me')
  cached = { at: Date.now(), promise }
  promise.catch(() => { if (cached?.promise === promise) cached = null })
  return promise
}

export const forgetMe = () => { cached = null }
