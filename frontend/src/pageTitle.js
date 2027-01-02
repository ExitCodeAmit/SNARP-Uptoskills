import { useEffect } from 'react'

export const SITE_NAME = 'SNARP'

const ROUTE_TITLES = [
  ['/', 'Feed'],
  ['/welcome', 'Research, published together'],
  ['/login', 'Log in'],
  ['/signup', 'Sign up'],
  ['/verify-email', 'Verify email'],
  ['/reset-password', 'Reset password'],
  ['/explore', 'Explore'],
  ['/analytics', 'Analytics'],
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms of Service'],
  ['/unsubscribe', 'Email preferences'],
  ['/articles/', 'Paper'],
  ['/articles', 'Papers'],
  ['/search', 'Search'],
  ['/users/', 'Profile'],
  ['/post/', 'Post'],
  ['/reels', 'Reels'],
  ['/docs', 'Docs'],
  ['/communities/', 'Community'],
  ['/communities', 'Communities'],
  ['/events/', 'Event'],
  ['/events', 'Events'],
  ['/messages', 'Messages'],
  ['/notifications', 'Notifications'],
  ['/tools', 'Tools'],
  ['/submit', 'Submit paper'],
  ['/moderator', 'Moderator dashboard'],
  ['/citation-network', 'Citation network'],
  ['/leaderboard', 'Leaderboard'],
  ['/collections', 'Collections'],
  ['/researchers', 'Researcher matching'],
  ['/my-submissions', 'My submissions'],
  ['/reviews', 'Peer review'],
  ['/settings', 'Settings'],
  ['/help', 'Help'],
]

export function routeTitle(pathname) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const match = ROUTE_TITLES.find(([prefix]) => {
    if (prefix === '/') return path === '/'
    if (prefix.endsWith('/')) return path.startsWith(prefix) && path.length > prefix.length
    return path === prefix || path.startsWith(`${prefix}/`)
  })
  return match ? match[1] : null
}

export const formatTitle = (title) => (title ? `${title} · ${SITE_NAME}` : SITE_NAME)

export function usePageTitle(title) {
  useEffect(() => {
    if (title) document.title = formatTitle(title)
  }, [title])
}
