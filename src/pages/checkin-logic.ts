// Pure logic behind the post-workout CheckIn screen, extracted so it can be
// tested without a DOM. The component (CheckIn.tsx) owns rendering and state;
// everything here is a pure function of its arguments — same input, same
// output, no localStorage, no clock read that isn't injectable.
//
// Extracted on 2026-12-26 (fundação: primeira suíte de testes). Behavior is
// unchanged from the inline versions it replaces.

import type { RepLogEntry } from '@/lib/storage'

export type Feel = 'too_easy' | 'just_right' | 'brutal'
export type Joint = 'all_good' | 'shoulder' | 'lower_back' | 'knees'

export interface CheckInResult {
  feel: Feel | null
  /** Multi-joint check: every tight joint (shoulder, lower back, knees). */
  joints: Joint[]
}

/** One row per exercise+set logged today, with the previous entry's delta. */
export interface TodayRow {
  exerciseName: string
  setNumber: number // 1-based
  reps: number
  delta: number | null
}

/**
 * Today's logged sets, grouped per exercise+set, with vs-previous deltas.
 *
 * `today` is a YYYY-MM-DD key and is a parameter rather than a `new Date()`
 * read so the result is reproducible in tests (the original read the clock
 * inline).
 */
export function todayRows(
  logs: RepLogEntry[],
  nameOf: (id: string) => string,
  today: string,
): TodayRow[] {
  const seen = new Set<string>()
  const rows: TodayRow[] = []
  for (const log of logs) {
    if (log.date !== today) continue
    const key = `${log.exerciseId}-${log.setIndex}`
    if (seen.has(key)) continue
    seen.add(key)
    const previous = logs.find(
      (e) => e.exerciseId === log.exerciseId && e.setIndex === log.setIndex && e.date !== today,
    )
    rows.push({
      exerciseName: nameOf(log.exerciseId),
      setNumber: log.setIndex + 1,
      reps: log.reps,
      delta: previous ? log.reps - previous.reps : null,
    })
  }
  return rows
}

/**
 * The one-line Coach note shown after the two feedback steps. Depends on the
 * feel, the multi-select joints and whether the session was a surf routine.
 */
export function coachNote(feel: Feel | null, joints: Joint[], isSurfDay: boolean): string {
  const hasFlags = joints.some((j) => j !== 'all_good')
  if (!feel && joints.length === 0)
    return isSurfDay
      ? 'Paddled out and recovered well — Coach keeps both surf routines exactly as they are.'
      : ''
  const feelPart =
    feel === 'too_easy'
      ? 'Got it — Coach will add load and trim rest in your next session.'
      : feel === 'brutal'
        ? 'Got it — Coach will dial the volume back and extend your rest windows.'
        : 'Locked in — Coach keeps this dose and builds on it next time.'
  let jointPart = ''
  if (joints.includes('all_good')) {
    jointPart += ' Joints feel good — no changes needed there.'
  }
  if (joints.includes('shoulder')) {
    jointPart += isSurfDay
      ? ' Shoulder tight after the paddle: extra rotator-cuff work joins the next session, and paddling volume gets a lighter day.'
      : ' Shoulders were tight: extra rotator-cuff prehab and lighter pressing are queued up.'
  }
  if (joints.includes('lower_back')) {
    jointPart += isSurfDay
      ? ' Lower back tightened on the pop-up: hip-hinge mobility is queued before your next paddle out.'
      : ' Lower back was tight: expect more hip-hinge mobility and less loaded flexion.'
  }
  if (joints.includes('knees')) {
    jointPart += isSurfDay
      ? ' Knees complained in the pop-up: ankle and hip mobility joins the warmup, and pop-up drills get lower-impact options.'
      : ' Knees were tight: more ankle/hip mobility and lower-impact leg work are queued up.'
  }
  if (hasFlags && isSurfDay)
    jointPart += ' Both surf routines adapt too — they share the same Coach state.'
  return feelPart + jointPart
}

/** mm:ss clock for the summary card. */
export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * Whether the finished session was too short to celebrate: under two minutes
 * of wall-clock, or no set completed and nothing logged. A skipped-through run
 * gets factual copy instead of "Nice work".
 */
export function isShortSession(
  summary: { elapsedSeconds: number; setCount: number },
  loggedRowCount: number,
): boolean {
  return summary.elapsedSeconds < 120 || (summary.setCount === 0 && loggedRowCount === 0)
}
