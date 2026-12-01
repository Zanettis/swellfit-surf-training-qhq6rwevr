// The Profile tab: Progress first — the accumulated volume hero with a playful
// surf comparison (tap it to hear the fun math), the 7D/30D training calendar,
// and the consolidated session history. Data comes from the EXISTING layer
// (storage.loadWorkoutHistory — Supabase first, offline queue merged, no new
// mirror). This page never touches coachState: program sessions are
// supplemental and the Coach's slots/streak/level path stays untouched.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Loader2, LogOut, Waves } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { wipeLocalUserState } from '@/lib/storage'
import {
  loadProfileHistory,
  totalVolume,
  sessionsWithinDays,
  type ProfileHistorySession,
} from '@/lib/profile-progress'
import VolumeCard from '@/components/profile/VolumeCard'
import TrainingCalendar from '@/components/profile/TrainingCalendar'
import SessionHistory, { historySummary } from '@/components/profile/SessionHistory'
import { saveScrollFor } from '@/lib/scroll-restore'
import { Button } from '@/components/ui/button'

/** The volume hero + fun surf comparison (acceptance #1: tap to reveal). */
function VolumeSection({ sessions }: { sessions: ProfileHistorySession[] }) {
  const volume = totalVolume(sessions)

  return <VolumeCard volume={volume} sessions={sessions.length} />
}

/** The whole progress story, or inviting empty states when nothing exists yet. */
function ProgressSections({
  sessions,
  loaded,
  onNavigateToDetail,
}: {
  sessions: ProfileHistorySession[]
  loaded: boolean
  onNavigateToDetail: () => void
}) {
  if (!loaded) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading your progress">
        <div className="h-40 animate-pulse rounded-3xl bg-card" />
        <div className="h-56 animate-pulse rounded-3xl bg-card" />
        <div className="h-72 animate-pulse rounded-3xl bg-card" />
      </div>
    )
  }

  const hasAny = sessions.length > 0

  if (!hasAny) {
    // Dry empty history — one inviting block with the CTA, covering every
    // section at once (nothing dry, everything tappable).
    return (
      <section aria-label="Your progress" className="rounded-3xl bg-card p-6 text-center">
        <Waves className="mx-auto h-8 w-8 text-teal-300" aria-hidden />
        <h2 className="mt-3 text-base font-semibold">Your surf training story starts here</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Complete your first workout and this space fills with your accumulated volume, a training
          calendar and every session you log — plus the fun surf math of how much work that really
          is.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex min-h-11 items-center justify-center gap-1 rounded-full bg-teal-400 px-5 py-2.5 text-sm font-semibold text-black transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        >
          Start today's workout
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </section>
    )
  }

  const last7 = sessionsWithinDays(sessions, 7)
  const last30 = sessionsWithinDays(sessions, 30)

  return (
    <div className="space-y-4">
      <VolumeSection sessions={sessions} />
      {last7.length > 0 || last30.length > 0 ? (
        <TrainingCalendar sessions={sessions} />
      ) : (
        <section aria-labelledby="calendar-heading" className="rounded-3xl bg-card p-6 text-center">
          <h2
            id="calendar-heading"
            className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
          >
            Training calendar
          </h2>
          <p className="mt-3 text-sm text-muted-foreground">
            Nothing logged in the last 30 days. A single session lights the calendar back up.
          </p>
          <Link
            to="/"
            className="mt-4 inline-flex min-h-11 items-center justify-center gap-1 rounded-full border border-teal-400/50 px-5 py-2.5 text-sm font-semibold text-teal-300 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            Train now
          </Link>
        </section>
      )}
      {last30.length > 0 ? (
        <SessionHistory sessions={sessions.slice(0, 60)} onRowActivate={onNavigateToDetail} />
      ) : (
        <SessionHistory sessions={[]} onRowActivate={onNavigateToDetail} />
      )}
      {sessions.length > 60 ? (
        <p className="text-center text-xs text-muted-foreground">
          Showing the 60 most recent of {sessions.length} sessions.
        </p>
      ) : null}
      <p className="sr-only" role="status">
        {historySummary(sessions)}
      </p>
    </div>
  )
}

/** Profile: progress story + account section with the sign-out action. */
export default function Profile() {
  const { user, signOut } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const [sessions, setSessions] = useState<ProfileHistorySession[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    document.title = 'SwellFit — Profile'
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadProfileHistory(200).then((rows) => {
      if (cancelled) return
      setSessions(rows)
      setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [user?.id])

  // List → detail: remember where the history list was scrolled so coming back
  // (Layout consumes it) restores the position instead of jumping to the top.
  function handleNavigateToDetail(): void {
    saveScrollFor('/profile', window.scrollY)
  }

  async function handleSignOut() {
    setSigningOut(true)
    try {
      // Wipe this browser's SwellFit state BEFORE clearing the session, so the
      // next user of this device never inherits the previous one's streak,
      // rep logs or coach state.
      wipeLocalUserState()
      await signOut()
      // Wiping state already unmounted the app routes (session gate redirects
      // to /auth) — no navigation needed beyond what the gate renders.
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-6 px-5 pb-8 pt-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your training story — volume, consistency and every session logged.
        </p>
      </header>

      <ProgressSections
        sessions={sessions}
        loaded={loaded}
        onNavigateToDetail={handleNavigateToDetail}
      />

      <section aria-labelledby="account-heading" className="rounded-3xl bg-card p-5">
        <h2
          id="account-heading"
          className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Account
        </h2>
        <p className="mt-2 truncate text-sm">{user?.email ?? 'Signed in'}</p>
        <Button
          variant="outline"
          className="mt-4 w-full rounded-full"
          onClick={handleSignOut}
          disabled={signingOut}
        >
          {signingOut ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <LogOut aria-hidden="true" />
          )}
          Sign out
        </Button>
      </section>
    </div>
  )
}
