// Profile progress data: turns the raw workout_history rows into the three
// views of the Progress tab — the accumulated volume, the training calendar
// and the consolidated session list.
//
// Reads through the EXISTING layer (loadWorkoutHistory — Supabase first, the
// pending-ops queue as the offline mirror). No new mirror, no coachState.
//
// Program sessions are supplemental by user decision (binding): they appear in
// the history list and count toward volume, but the calendar "trained" day
// also counts them — a trained day is a trained day — while the weekly-slot
// semantics stay untouched elsewhere (this module never writes anything).

import { loadWorkoutHistory } from '@/lib/storage'
import { PROGRAMS } from '@/data/programs'
import type { DayId, SurfSubMode, FeelOption, JointCheck } from '@/data/player-types'
import { DAY_LABELS, SURF_SUBMODE_LABELS } from '@/data/player-types'

export interface ProfileHistorySession {
  /** The history row's id (uuid, or a synthetic 'pending:n' when queued) —
   * the session-detail screen keys on it. */
  id: string
  /** ISO date (YYYY-MM-DD) the workout happened. */
  date: string
  /** Raw day_id: 'S1'..'S4', 'pre'/'post', or 'PROGRAM:<pid>:<sid>'. */
  dayId: string
  /** Readable label — programs resolve to "Program · Session", never the tag. */
  label: string
  /** Second line: program name alone, or null for Coach sessions. */
  context: string | null
  volume: number
  durationSeconds: number
  /** False for rows still queued offline (they also live in the pending ops). */
  isProgram: boolean
  /** The check-in pill, null when the session was saved without a rating. */
  feel: FeelOption | null
  /** Joints flagged at check-in (empty when none). */
  joints: JointCheck[]
}

/** A calendar day cell: whether the user trained, and how heavy the day was. */
export interface CalendarDay {
  /** ISO date (YYYY-MM-DD). */
  date: string
  dayOfMonth: number
  /** True inside the window (non-days of the trailing month are false). */
  inWindow: boolean
  trained: boolean
  /** 0..3 relative intensity (volume quartile among trained days) for the dot shade. */
  intensity: 0 | 1 | 2 | 3
  volume: number
}

// ── Program tag resolution ───────────────────────────────────────────────────

const PROGRAM_TAG = /^PROGRAM:([a-z0-9-]+):([a-z0-9-]+)$/i

/** "PROGRAM:paddle-engine:paddle-engine-a" → { program: 'Paddle Engine', session: 'Session A — Launch' } */
function resolveProgramTag(tag: string): { program: string; session: string } | null {
  const match = PROGRAM_TAG.exec(tag)
  if (!match) return null
  const [, programId, sessionId] = match
  const program = PROGRAMS.find((p) => p.id === programId)
  if (!program) return { program: programId, session: sessionId }
  const session = program.sessions.find((s) => s.id === sessionId)
  return {
    program: program.name,
    session: session?.title ?? `Session ${sessionId}`,
  }
}

/**
 * Human label for a history row's day_id. Coach sessions get their archetype
 * label (S1..S4) or the surf routine name; program sessions resolve the tag to
 * "<Program> — <Session>" (never the raw PROGRAM: id).
 */
export function sessionLabel(dayId: string): { label: string; context: string | null } {
  const program = resolveProgramTag(dayId)
  if (program) return { label: program.session, context: program.program }
  if (dayId === 'pre' || dayId === 'post')
    return { label: SURF_SUBMODE_LABELS[dayId as SurfSubMode], context: 'Surf Day' }
  if (dayId in DAY_LABELS) return { label: DAY_LABELS[dayId as DayId], context: null }
  return { label: dayId, context: null }
}

// ── Load + shape ─────────────────────────────────────────────────────────────

/**
 * The user's workout history, newest first, shaped for the Profile tab.
 * Supabase first (via loadWorkoutHistory), the offline queue's rows merged in
 * by the same call — never a second mirror. Each row keeps its history `id`
 * (uuid or synthetic 'pending:n') so tapping a session can open its detail.
 */
export async function loadProfileHistory(limit = 200): Promise<ProfileHistorySession[]> {
  const rows = await loadWorkoutHistory(limit)
  return rows.map((row) => {
    const { label, context } = sessionLabel(row.slotId)
    return {
      id: row.id,
      date: row.date,
      dayId: row.slotId,
      label,
      context,
      volume: row.volume ?? 0,
      durationSeconds: row.durationSeconds ?? 0,
      isProgram: row.slotId.startsWith('PROGRAM:'),
      feel: row.feel ?? null,
      joints: row.joints ?? [],
    }
  })
}

/** Today's ISO key, local time (the history dates are local day keys too). */
export function todayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `${y}-${m}-${d}`
}

// ── Aggregations ─────────────────────────────────────────────────────────────

/** Total accumulated volume across the user's history (all rows, all time). */
export function totalVolume(sessions: ProfileHistorySession[]): number {
  return sessions.reduce((sum, s) => sum + (s.volume > 0 ? s.volume : 0), 0)
}

/** Sessions inside the last `days` days (inclusive of today), newest first. */
export function sessionsWithinDays(
  sessions: ProfileHistorySession[],
  days: number,
): ProfileHistorySession[] {
  const today = new Date(todayIso())
  const cutoff = new Date(today)
  cutoff.setDate(cutoff.getDate() - (days - 1))
  const cutoffIso = todayIsoOf(cutoff)
  return sessions.filter((s) => s.date >= cutoffIso && s.date <= todayIso())
}

/** ISO key of a Date (local). */
function todayIsoOf(d: Date): string {
  const y = d.getFullYear()
  const m = `${d.getMonth() + 1}`.padStart(2, '0')
  const day = `${d.getDate()}`.padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Calendar grid for the last `days` days (7 or 30), Monday-start weeks for the
 * 30D view. One cell per day, oldest → newest, non-window days of the leading
 * week are dimmed placeholders. `trained` comes from the real history rows.
 */
export function buildCalendar(
  sessions: ProfileHistorySession[],
  days: number,
): { cells: CalendarDay[]; weeks: CalendarDay[][] } {
  const byDate = new Map<string, { trained: boolean; volume: number }>()
  for (const s of sessions) {
    const prev = byDate.get(s.date)
    byDate.set(s.date, {
      trained: true,
      volume: (prev?.volume ?? 0) + s.volume,
    })
  }
  const volumes = [...byDate.values()].map((v) => v.volume).filter((v) => v > 0)
  volumes.sort((a, b) => a - b)
  const quartile = (v: number): 0 | 1 | 2 | 3 => {
    if (v <= 0) return 0
    const q1 = volumes[Math.floor(volumes.length * 0.25) - 1] ?? volumes[0]
    const q2 = volumes[Math.floor(volumes.length * 0.5) - 1] ?? volumes[volumes.length - 1]
    const q3 = volumes[Math.floor(volumes.length * 0.75) - 1] ?? volumes[volumes.length - 1]
    if (v <= (q1 ?? 0)) return 1
    if (v <= (q2 ?? 0)) return 2
    if (v <= (q3 ?? 0)) return 3
    return 3
  }

  const today = todayIso()
  const end = new Date(today + 'T00:00:00')
  const cells: CalendarDay[] = []

  // For the 30D view, pad the leading days to full Monday-start weeks.
  const startDate = new Date(end)
  startDate.setDate(startDate.getDate() - (days - 1))
  const startPad = (startDate.getDay() + 6) % 7 // Monday = 0

  for (let i = days - 1 + startPad; i >= 0; i--) {
    const d = new Date(end)
    d.setDate(d.getDate() - i)
    const iso = todayIsoOf(d)
    const entry = byDate.get(iso)
    const inWindow = iso >= todayIsoOf(startDate) && iso <= today
    cells.push({
      date: iso,
      dayOfMonth: d.getDate(),
      inWindow,
      trained: entry?.trained ?? false,
      intensity: entry ? quartile(entry.volume) : 0,
      volume: entry?.volume ?? 0,
    })
  }

  const weeks: CalendarDay[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return { cells, weeks }
}

// ── Surf comparison (the fun part) ───────────────────────────────────────────

/** One playful surf equivalent of the user's accumulated volume. */
export interface SurfComparison {
  /** e.g. 'paddling out at Pipeline' */
  activity: string
  /** How many times the user's volume equals the activity's load. */
  times: number
  /** One-line explanation of the fun math. */
  caption: string
  /** How many reps of work one unit of this activity costs (internal). */
  timesPerUnit: number
}

/** A raw COMPARISONS entry — no `times` yet, that comes from the volume. */
type ComparisonTemplate = Omit<SurfComparison, 'times'>

/**
 * Playful surf equivalents of the accumulated volume. The volume number here
 * is REPS logged (rep_logs / workout_history.volume), not kg — so the
 * comparisons read "that much work" in surf terms: a paddle-out at Pipeline
 * ≈ 120 strokes, a duck dive ≈ 8 hard pushes, a heavy sugar load of a
 * closeout set ≈ 40 pops of the arms. Deliberately simple and memorable.
 */
const COMPARISONS: ComparisonTemplate[] = [
  {
    activity: 'paddling out at Pipeline',
    timesPerUnit: 120,
    caption: '≈120 strokes of full-power paddling — the real cost of one Pipeline paddle-out.',
  },
  {
    activity: 'duck dives',
    timesPerUnit: 8,
    caption: '≈8 full-body pushes each — sinking your board under a heavy set.',
  },
  {
    activity: 'sprints back to the peak',
    timesPerUnit: 60,
    caption: '≈60 explosive paddle strokes — the sprint you pay after every wave you lose.',
  },
]

/** Every comparison, with the user's volume translated into it (tap-to-cycle). */
export function surfComparisons(volume: number): SurfComparison[] {
  return COMPARISONS.map((c) => ({ ...c, times: volume / c.timesPerUnit }))
}

/** The comparison to show by default: the first whose count is at least 1. */
export function surfComparisonFor(volume: number): SurfComparison {
  const all = surfComparisons(volume)
  return all.find((c) => c.times >= 1) ?? all[0]
}
