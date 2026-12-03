// Per-session detail: the complete record of ONE workout. Reads the logged
// sets for that session's date from rep_logs through the EXISTING hydration
// path (hydrateServerRepLogs — server first, localStorage cache passive; the
// pending-ops queue merges in for offline sessions). No new mirror, no new
// metadata, no AI, no celebration — a factual record.

import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Calendar, ChevronDown, Clock, Flame, Waves } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { getCurrentUserId, loadAllRepHistory, type RepLogEntry } from '@/lib/storage'
import { hydrateServerRepLogs } from '@/lib/server-state'
import { loadProfileHistory, type ProfileHistorySession } from '@/lib/profile-progress'
import { getCatalogueExercise, type PlayerExercise } from '@/data/sessions'
import type { FeelOption, JointCheck } from '@/data/player-types'
import { ExerciseDetailPanel } from '@/components/exercise/ExerciseDetailPanel'
import { cn } from '@/lib/utils'

const FEEL_LABELS: Record<Exclude<FeelOption, undefined>, string> = {
  too_easy: 'Too easy',
  just_right: 'Just right',
  brutal: 'Brutal',
}

const JOINT_LABELS: Record<Exclude<JointCheck, undefined>, string> = {
  all_good: 'All good',
  shoulder: 'Shoulders',
  lower_back: 'Lower back',
  knees: 'Knees',
}

function formatDuration(seconds: number): string {
  if (seconds <= 0) return '—'
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  if (m === 0) return `${s}s`
  return `${m}m ${s.toString().padStart(2, '0')}s`
}

function formatDate(dateIso: string): string {
  const d = new Date(dateIso + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return dateIso
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

/** One exercise as rendered on the detail sheet: the resolved catalogue copy
 * (description, surf cue, form tips) plus this session's logged sets. */
interface DetailExercise {
  id: string
  name: string
  dose: string
  type: 'reps' | 'time'
  phase?: string
  /** Prescribed number of sets from the catalogue (informational). */
  prescribedSets: number
  reps?: number
  durationSeconds?: number
  perSide?: boolean
  resolved: PlayerExercise | null
  /** The sets actually logged THIS session, in log order. */
  sets: RepLogEntry[]
}

/** Group a flat rep-log list by exercise id, ordered by first appearance. */
function groupByExercise(logs: RepLogEntry[], date: string): DetailExercise[] {
  const byId = new Map<string, DetailExercise>()
  for (const log of logs) {
    if (log.date !== date) continue
    let entry = byId.get(log.exerciseId)
    if (!entry) {
      const resolved = getCatalogueExercise(log.exerciseId)
      entry = {
        id: log.exerciseId,
        name: resolved?.name ?? log.exerciseId.replace(/-/g, ' '),
        dose: resolved?.dose ?? '',
        type: resolved?.type ?? 'reps',
        phase: resolved?.phase,
        prescribedSets: resolved?.sets ?? 0,
        reps: resolved?.reps,
        durationSeconds: resolved?.durationSeconds,
        perSide: resolved?.perSide,
        resolved,
        sets: [],
      }
      byId.set(log.exerciseId, entry)
    }
    entry.sets.push(log)
  }
  return [...byId.values()]
}

/** The check-in recorded with this session, if the user left one. */
function CheckInCard({ feel, joints }: { feel: FeelOption | null; joints: JointCheck[] }) {
  if (!feel && joints.length === 0) return null
  return (
    <section aria-labelledby="checkin-heading" className="rounded-3xl bg-card p-5">
      <h2
        id="checkin-heading"
        className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground"
      >
        Post-workout check-in
      </h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {feel ? (
          <span className="inline-flex items-center rounded-full bg-teal-400/10 px-3 py-1 text-xs font-medium text-teal-300">
            Felt {FEEL_LABELS[feel].toLowerCase()}
          </span>
        ) : null}
        {joints.map((j) => (
          <span
            key={j}
            className="inline-flex items-center rounded-full bg-secondary/70 px-3 py-1 text-xs font-medium text-muted-foreground"
          >
            {JOINT_LABELS[j] ?? j}
          </span>
        ))}
      </div>
    </section>
  )
}

/**
 * One exercise row: an in-place accordion (same pattern as SessionBreakdown —
 * no navigation), expanding to the catalogue copy via ExerciseDetailPanel plus
 * the per-set table for this session.
 */
function ExerciseRow({
  exercise,
  open,
  onToggle,
}: {
  exercise: DetailExercise
  open: boolean
  onToggle: () => void
}) {
  const panelId = `detail-panel-${exercise.id}`
  const hasSets = exercise.sets.length > 0

  return (
    <li className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 rounded-2xl bg-secondary/60 px-4 py-3 text-left transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{exercise.name}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {hasSets
              ? `${exercise.sets.length} ${exercise.sets.length === 1 ? 'set' : 'sets'} logged`
              : 'No sets logged'}
            {exercise.dose ? ` · prescribed ${exercise.dose}` : ''}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {hasSets ? (
            <span className="text-sm font-semibold tabular-nums text-teal-300">
              {exercise.sets.reduce((s, l) => s + l.reps, 0)}
            </span>
          ) : null}
          <ChevronDown
            className={cn(
              'h-4 w-4 text-muted-foreground motion-safe:transition-transform',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && (
        <div id={panelId} className="flex flex-col gap-3 pb-1">
          {exercise.resolved ? (
            <ExerciseDetailPanel
              id={exercise.resolved.id}
              name={exercise.resolved.name}
              type={exercise.resolved.type}
              dose={exercise.resolved.dose}
              surfCue={exercise.resolved.surfCue}
              formTips={exercise.resolved.formTips}
              videoUrl={exercise.resolved.videoUrl}
            />
          ) : null}

          {hasSets ? (
            <div className="rounded-2xl border border-border bg-card p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-teal-300">
                Sets this session
              </p>
              <ul className="mt-2 space-y-1.5" role="list">
                {[...exercise.sets]
                  .sort((a, b) => a.setIndex - b.setIndex)
                  .map((log, i) => (
                    <li
                      key={`${log.exerciseId}-${log.setIndex}-${i}`}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="text-muted-foreground">
                        Set {log.setIndex + 1}
                        {log.slotId ? ` · ${log.slotId}` : ''}
                      </span>
                      <span className="tabular-nums">
                        {log.reps}{' '}
                        {log.seconds != null ? `· ${formatDuration(log.seconds)}` : 'reps'}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-border bg-card/50 px-4 py-3 text-sm text-muted-foreground">
              No set details recorded for this session.
            </p>
          )}
        </div>
      )}
    </li>
  )
}

/** Full session detail sheet: header, summary, check-in, per-exercise accordion. */
export default function SessionDetail() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const [sessions, setSessions] = useState<ProfileHistorySession[]>([])
  const [logs, setLogs] = useState<RepLogEntry[] | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [openExercise, setOpenExercise] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'SwellFit — Session detail'
  }, [])

  // Same history source the list uses (loadProfileHistory → loadWorkoutHistory:
  // Supabase first, offline queue merged). Re-read on the same user change.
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

  // The session's own sets: rep_logs through the server-first hydration path
  // (localStorage stays a passive cache). Falls back to the cache offline.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const userId = await getCurrentUserId()
      if (!userId) {
        if (!cancelled) setLogs(loadAllRepHistory())
        return
      }
      const server = await hydrateServerRepLogs(userId)
      if (!cancelled) setLogs(server ?? loadAllRepHistory())
    })()
    return () => {
      cancelled = true
    }
  }, [user?.id])

  const session = sessions.find((s) => s.id === id)

  if (!loaded) {
    return (
      <div className="flex flex-1 flex-col gap-4 px-5 pb-8 pt-6" aria-busy="true">
        <div className="h-8 w-1/2 animate-pulse rounded-full bg-card" />
        <div className="h-32 animate-pulse rounded-3xl bg-card" />
        <div className="h-64 animate-pulse rounded-3xl bg-card" />
      </div>
    )
  }

  if (!session) {
    return (
      <div className="flex flex-1 flex-col gap-4 px-5 pb-8 pt-6">
        <BackLink />
        <section aria-label="Session not found" className="rounded-3xl bg-card p-6 text-center">
          <Waves className="mx-auto h-8 w-8 text-teal-300" aria-hidden />
          <h1 className="mt-3 text-base font-semibold">Session not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This workout is no longer in your history. It may have been recorded before this device
            synced, or removed from the cloud record.
          </p>
          <Link
            to="/profile"
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-full bg-teal-400 px-5 py-2.5 text-sm font-semibold text-black transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            Back to history
          </Link>
        </section>
      </div>
    )
  }

  const dateLogs = (logs ?? []).filter((log) => log.date === session.date)
  const perExercise = groupByExercise(logs ?? [], session.date)
  const actualVolume = dateLogs.reduce((s, l) => s + l.reps, 0)
  const hasAnySet = dateLogs.length > 0

  return (
    <div className="flex flex-1 flex-col gap-4 px-5 pb-8 pt-6">
      <BackLink />

      {/* 1. Header: readable label, full date, duration — same label rules. */}
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-300">
          {session.context ?? 'Weekly session'}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{session.label}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" aria-hidden />
            {formatDate(session.date)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {formatDuration(session.durationSeconds)}
          </span>
        </p>
      </header>

      {/* 2. Summary: factual totals. */}
      <section aria-labelledby="summary-heading" className="rounded-3xl bg-card p-5">
        <h2
          id="summary-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground"
        >
          Summary
        </h2>
        <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Volume</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-teal-300">
              {hasAnySet ? actualVolume : session.volume}
            </dd>
            <p className="text-[10px] text-muted-foreground">reps</p>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Sets</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{dateLogs.length}</dd>
            <p className="text-[10px] text-muted-foreground">logged</p>
          </div>
          <div>
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Duration</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {formatDuration(session.durationSeconds)}
            </dd>
            <p className="text-[10px] text-muted-foreground">&nbsp;</p>
          </div>
        </dl>
        {!hasAnySet && session.volume > 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Showing the volume recorded at save time ({session.volume} reps) — per-set details were
            not captured for this session.
          </p>
        ) : null}
      </section>

      {/* 3. Check-in, when one exists. */}
      <CheckInCard feel={session.feel} joints={session.joints} />

      {/* 4. Per-exercise breakdown with in-place accordion. */}
      <section aria-labelledby="exercises-heading" className="flex flex-col gap-3">
        <h2
          id="exercises-heading"
          className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground"
        >
          Exercises ({perExercise.length})
        </h2>
        {perExercise.length === 0 ? (
          <div className="rounded-3xl bg-card p-6 text-center">
            <Flame className="mx-auto h-6 w-6 text-muted-foreground/40" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              No set details recorded for this session.
            </p>
            <p className="mt-1 text-xs text-muted-foreground/70">
              Sessions logged before detailed set tracking was added don't carry per-set records.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3" role="list">
            {perExercise.map((exercise) => (
              <ExerciseRow
                key={exercise.id}
                exercise={exercise}
                open={openExercise === exercise.id}
                onToggle={() => setOpenExercise(openExercise === exercise.id ? null : exercise.id)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/** Back link to the history list (scroll restoration handled by Layout). */
function BackLink() {
  return (
    <Link
      to="/profile"
      className="inline-flex min-h-11 items-center gap-2 self-start rounded-full px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      Back
    </Link>
  )
}
