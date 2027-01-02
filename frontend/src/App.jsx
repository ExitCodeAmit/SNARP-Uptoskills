import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useSearchParams,
} from 'react-router-dom'

import { api, hasSession, markSignedIn, markSignedOut, isAdminArea } from './api'
import { fetchMe, forgetMe } from './me'
import { clearTheme, saveUiColors } from './theme'
import Auth from './Auth'
import { LoginGateProvider } from './components/LoginPrompt'
import VerifyEmail from './VerifyEmail'
import ResetPassword from './ResetPassword'
import { safeNext } from './password'
import Layout from './Layout'
import Feed from './Feed'
import Reels from './Reels'
import CitationNetwork from './CitationNetwork'
import Leaderboard from './Leaderboard'
import { Saved as Collections } from './Saved'
import ResearcherMatching from './ResearcherMatching'
import { ChatProvider } from './ChatContext'

import {
  Communities,
  CommunityDetail,
  Articles,
  Events,
  EventDetail,
  Messages,
  Notifications,
  Tools,
  Submit,
  MySubmissions,
  Settings,
  Help,
  Search,
  UserProfile,
  PaperDetail,
} from './pages'
import { ReviewQueue, ReviewWorkspace, SubmissionFeedback } from './pages/review'
import { AccessDenied, ModeratorDashboard } from './pages/admin'
import { ConfirmHost } from './components/ConfirmDialog'
import NotFound from './components/NotFound'
import OfflineBanner from './components/OfflineBanner'
import RouteTitle from './components/RouteTitle'
import CookieNotice from './components/CookieNotice'

const DocsHome = lazy(() => import('./docs/DocsHome'))
const DocsEditor = lazy(() => import('./docs/DocsEditor'))
const docsFallback = <div className="page"><div className="panel empty" aria-busy="true">Loading Docs…</div></div>

function GuestOnly({ user, children }) {
  const [params] = useSearchParams()
  return user ? <Navigate to={safeNext(params.get('next'))} replace /> : children
}

const MEMBER_PATHS = ['/reels', '/docs', '/communities', '/saved', '/events', '/messages', '/notifications', '/tools', '/submit', '/moderation', '/moderator', '/citation-network', '/leaderboard', '/collections', '/researchers', '/chat', '/my-submissions', '/reviews', '/settings', '/help']

function UnknownRoute({ user }) {
  const { pathname } = useLocation()
  const memberOnly = MEMBER_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  return !user && memberOnly ? <RedirectToLogin /> : <NotFound />
}

function RedirectToLogin() {
  const { pathname, search } = useLocation()
  const target = `${pathname}${search}`
  return <Navigate to={target === '/' ? '/login' : `/login?next=${encodeURIComponent(target)}`} replace />
}

const Landing = lazy(() => import('./Landing'))
const Legal = lazy(() => import('./Legal'))
const Unsubscribe = lazy(() => import('./Unsubscribe'))
const Explore = lazy(() => import('./Explore'))
const Analytics = lazy(() => import('./Analytics'))
const SharedPost = lazy(() => import('./SharedPost'))
const AdminApp = lazy(() => import('./admin/AdminApp'))

export default function App() {
  if (isAdminArea()) return <Suspense fallback={null}><AdminApp /></Suspense>
  return <SiteApp />
}

function SiteApp() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(() => hasSession())

  useEffect(() => {
    const blocked = (event) => {
      if (event.detail) sessionStorage.setItem('snarp:blocked-message', event.detail)
      markSignedOut()
      setUser(null)
    }
    window.addEventListener('snarp:account-blocked', blocked)
    return () => window.removeEventListener('snarp:account-blocked', blocked)
  }, [])

  useEffect(() => {
    if (!hasSession()) return

    fetchMe()
      .then(setUser)
      .catch((err) => {
        clearTheme()
        if (err.status === 401 || err.code === 'account_blocked') {
          markSignedOut()
        }
      })
      .finally(() => {
        setChecking(false)
      })
  }, [])

  const onAuth = useCallback(({ user }) => {
    forgetMe()
    markSignedIn()
    setUser(user)
  }, [])

  const logout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
    } catch {
    }

    saveUiColors({})
    markSignedOut()
    setUser(null)
  }

  const accountDeleted = () => {
    saveUiColors({})
    forgetMe()
    markSignedOut()
    setUser(null)
  }

  if (checking) {
    return null
  }

  const guest = (mode) => (
    <GuestOnly user={user}>
      <Auth key={mode} mode={mode} onAuth={onAuth} />
    </GuestOnly>
  )

  return (
    <ChatProvider user={user}>
    <BrowserRouter>
      <RouteTitle />
      <OfflineBanner />
      <CookieNotice />
      <ConfirmHost />
      <Routes>
        <Route path="/login" element={guest('login')} />
        <Route path="/signup" element={guest('signup')} />
        <Route path="/verify-email" element={<VerifyEmail onAuth={onAuth} />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/privacy" element={<Suspense fallback={null}><Legal doc="privacy" /></Suspense>} />
        <Route path="/terms" element={<Suspense fallback={null}><Legal doc="terms" /></Suspense>} />
        <Route path="/unsubscribe" element={<Suspense fallback={null}><Unsubscribe /></Suspense>} />
        <Route
          path="/welcome"
          element={
            <Suspense fallback={null}>
              <Landing />
            </Suspense>
          }
        />

        <Route element={user ? <Layout user={user} onLogout={logout} /> : <LoginGateProvider><Layout user={null} onLogout={logout} /></LoginGateProvider>}>
          <Route
            path="/"
            element={<Feed user={user} onLogout={logout} />}
          />
          <Route path="/articles" element={<Articles user={user} />} />
          <Route path="/analytics" element={<Suspense fallback={null}><Analytics /></Suspense>} />
          <Route path="/articles/:id" element={<PaperDetail user={user} onLogout={logout} />} />
          <Route path="/search" element={<Search user={user} onLogout={logout} />} />
          <Route path="/users/:id" element={<UserProfile user={user} onLogout={logout} onUserUpdate={setUser} />} />

          {user && (
            <>
              <Route path="/post/:id" element={<Suspense fallback={null}><SharedPost user={user} onLogout={logout} /></Suspense>} />
              <Route path="/explore" element={<Navigate to="/" replace />} />
              <Route path="/reels" element={<Reels user={user} />} />
              <Route path="/docs" element={<Suspense fallback={docsFallback}><DocsHome user={user} /></Suspense>} />
              <Route path="/docs/:documentId" element={<Suspense fallback={docsFallback}><DocsEditor user={user} /></Suspense>} />
              <Route path="/communities" element={<Communities />} />
              <Route
                path="/communities/:id"
                element={<CommunityDetail user={user} />}
              />

              <Route path="/saved" element={<Navigate to="/collections?type=paper" replace />} />
              <Route path="/events" element={<Events user={user} />} />
              <Route
                path="/events/:id"
                element={<EventDetail user={user} />}
              />

              <Route path="/messages" element={<Messages user={user} />} />
              <Route path="/notifications" element={<Notifications user={user} />} />
              <Route path="/tools" element={<Tools />} />
              <Route path="/submit" element={<Submit user={user} onUserUpdate={setUser} />} />
              <Route path="/moderation" element={<Navigate to="/moderator" replace />} />
              <Route path="/moderator" element={['admin', 'moderator'].includes(user.role) ? <ModeratorDashboard /> : <AccessDenied title="Moderator dashboard" text="This area is only for moderators and the Super Admin." />} />
              <Route path="/citation-network" element={<CitationNetwork />} />
              <Route path="/leaderboard" element={<Leaderboard user={user} />} />
              <Route path="/collections" element={<Collections />} />
              <Route path="/researchers" element={<ResearcherMatching />} />
              <Route path="/chat" element={<Navigate to="/messages?chat=ai" replace />} />
              <Route path="/my-submissions" element={<MySubmissions />} />
              <Route path="/my-submissions/:id" element={<SubmissionFeedback user={user} />} />
              <Route path="/reviews" element={<ReviewQueue />} />
              <Route path="/reviews/:id" element={<ReviewWorkspace user={user} />} />

              <Route
                path="/settings"
                element={<Settings user={user} onUserUpdate={setUser} onAccountDeleted={accountDeleted} />}
              />

              <Route path="/help" element={<Help />} />
            </>
          )}
          <Route path="*" element={<UnknownRoute user={user} />} />
        </Route>

        {!user && (
          <>
            <Route path="/explore" element={<Suspense fallback={null}><Explore /></Suspense>} />
            <Route path="/post/:id" element={<Suspense fallback={null}><SharedPost /></Suspense>} />
          </>
        )}

      </Routes>
    </BrowserRouter>
    </ChatProvider>
  )
}