import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider, useAuth } from '@/hooks/use-auth'
import Coach from './pages/Coach'
import Explore from './pages/Explore'
import Profile from './pages/Profile'
import SessionDetail from './pages/SessionDetail'
import Auth from './pages/Auth'
import NotFound from './pages/NotFound'
import Onboarding from './pages/Onboarding'
import Layout from './components/Layout'
import { applyCloudOnboarding, hasCompletedFunnel } from '@/lib/onboarding'
import { installPendingOpsReplay } from '@/lib/pending-ops'

// ONLY IMPORT AND RENDER WORKING PAGES, NEVER ADD PLACEHOLDER COMPONENTS OR PAGES IN THIS FILE
// AVOID REMOVING ANY CONTEXT PROVIDERS FROM THIS FILE (e.g. TooltipProvider, Toaster, Sonner)

/**
 * Session/onboarding gate (Lazy Sign-Up architecture).
 *
 *  - session restoring → neutral loading shell, so nothing flashes;
 *  - anonymous, funnel NOT completed → the /onboarding funnel (Welcome → … →
 *    PlanPreview). /auth stays reachable (rendered as a real route, never a
 *    bare <Navigate>) for returning users landing on a fresh device;
 *  - session present OR anonymous with the funnel completed (acceptedTrial in
 *    the saved profile) → the app routes. Completion lives in localStorage
 *    (mirrored to user_metadata at sign-up), so a reload, a sign-out or a
 *    sign-in never brings the funnel back — criterion 3.
 *  - when a session appears mid-run (the Paywall's lazy sign-up), the cloud
 *    copy of the profile is adopted if it is newer, mirroring coach-cloud.
 */
function SessionGate() {
  const { session, user, loading } = useAuth()

  useEffect(() => {
    applyCloudOnboarding(user?.user_metadata?.onboarding)
  }, [user])

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-dvh flex-1 items-center justify-center bg-background text-muted-foreground"
      >
        Loading…
      </div>
    )
  }

  // Signed in → always the app, never the funnel.
  if (session) {
    return (
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Coach />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/history/:id" element={<SessionDetail />} />
        </Route>
        <Route path="/auth" element={<Navigate to="/" replace />} />
        {/* Player and CheckIn are fixed overlays driven by Coach state (Coach.tsx),
            not routes: they render full-screen above everything with their own
            props. Unknown paths fall through to NotFound. */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    )
  }

  // Anonymous with a completed funnel → the app too (the funnel never repeats).
  if (hasCompletedFunnel()) {
    return (
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Coach />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/history/:id" element={<SessionDetail />} />
        </Route>
        <Route path="/auth" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    )
  }

  // Anonymous, no funnel yet: the funnel IS the app. /auth must render the real
  // Auth page — a bare <Navigate> outside <Routes> matches nothing and leaves a
  // blank screen.
  return (
    <Routes>
      <Route path="/auth" element={<Auth />} />
      <Route path="*" element={<Navigate to="/onboarding" replace />} />
    </Routes>
  )
}

/**
 * The funnel is file-routed at /onboarding in the anonymous tree. When it
 * finishes (PlanPreview → "Start First Workout"), onFinished rewrites the URL
 * to / and bumps a re-render flag so the gate re-evaluates and the Coach
 * mounts — no reload, no flash, no leftover funnel route match.
 */
function FunnelRoute({ onFinished }: { onFinished: () => void }) {
  return (
    <Onboarding
      onFinished={() => {
        window.history.replaceState(null, '', '/')
        onFinished()
      }}
    />
  )
}

/** Renders the funnel only where it is mounted (/onboarding). */
function AnonymousFunnelRoute({ onFinished }: { onFinished: () => void }) {
  const location = useLocation()
  if (location.pathname !== '/onboarding') return null
  return <FunnelRoute onFinished={onFinished} />
}

const App = () => {
  const [funnelDone, setFunnelDone] = useState(0)
  // Pending-ops replay: queued offline writes drain as soon as the network is
  // back (browser `online` event) — the queue itself lives in localStorage.
  useEffect(() => installPendingOpsReplay(), [])
  return (
    <BrowserRouter>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <SessionGate key={funnelDone} />
          <AnonymousFunnelRoute onFinished={() => setFunnelDone((n) => n + 1)} />
        </TooltipProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
