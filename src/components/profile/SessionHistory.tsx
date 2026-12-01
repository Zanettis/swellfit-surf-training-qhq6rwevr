// Consolidated session history: the real workout_history rows, newest first,
// with a readable label (programs resolved to "Program — Session", never the
// raw tag), volume and duration. Empty state invites the user to train.

import { Link } from 'react-router-dom'
import { ChevronRight, Clock, Waves } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ProfileHistorySession } from '@/lib/profile-progress'

function formatDuration(seconds: number): string {
  if (seconds <= 0) return '—'
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  if (m === 0) return `${s}s`
  return `${m}m ${s.toString().padStart(2, '0')}s`
}

function formatDay(dateIso: string): string {
  const d = new Date(dateIso + 'T00:00:00')
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function SessionRow({
  session,
  onActivate,
}: {
  session: ProfileHistorySession
  onActivate: () => void
}) {
  return (
    <li>
      {/* A row IS a link to its detail sheet: real <a>, press state matching the
          app's other tappable cards (scale + focus ring), full-row hit target. */}
      <Link
        to={`/history/${encodeURIComponent(session.id)}`}
        aria-label={`Open details for ${session.label}, ${formatDay(session.date)}`}
        onClick={onActivate}
        className="flex items-center justify-between gap-3 rounded-2xl bg-secondary/60 px-4 py-3 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{session.label}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {session.context ?? 'Weekly session'} · {formatDay(session.date)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold text-teal-300">{session.volume} reps</p>
          <p className="mt-0.5 flex items-center justify-end gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" aria-hidden />
            {formatDuration(session.durationSeconds)}
            <ChevronRight className="h-4 w-4 text-muted-foreground/60" aria-hidden />
          </p>
        </div>
      </Link>
    </li>
  )
}

export default function SessionHistory({
  sessions,
  onRowActivate,
}: {
  sessions: ProfileHistorySession[]
  onRowActivate?: () => void
}) {
  if (sessions.length === 0) {
    return (
      <section aria-labelledby="history-heading" className="rounded-3xl bg-card p-6 text-center">
        <h2
          id="history-heading"
          className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Session history
        </h2>
        <Waves className="mx-auto mt-4 h-8 w-8 text-teal-300" aria-hidden />
        <p className="mt-3 text-sm text-muted-foreground">
          No sessions logged yet. Your first workout lands here with its volume, duration and
          check-in — the story of every session you surf through.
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

  return (
    <section aria-labelledby="history-heading" className="rounded-3xl bg-card p-5">
      <h2
        id="history-heading"
        className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
      >
        Session history
      </h2>
      <ul role="list" className="mt-4 space-y-2">
        {sessions.map((session, i) => (
          <SessionRow
            key={`${session.date}-${session.dayId}-${i}`}
            session={session}
            onActivate={onRowActivate ?? (() => {})}
          />
        ))}
      </ul>
    </section>
  )
}

/** Header helper exported for the page: "x sessions · y reps" summary line. */
export function historySummary(sessions: ProfileHistorySession[]): string {
  const total = sessions.reduce((sum, s) => sum + s.volume, 0)
  const label = cn(`${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'}`)
  return `${label} · ${total} reps logged`
}
