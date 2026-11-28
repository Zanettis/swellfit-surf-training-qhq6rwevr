// Cloud copy of the Coach state (CoachState), kept in the Supabase Auth user's
// metadata (`user_metadata.coachState`). It needs no table: the metadata travels
// with the account, so signing out and back in on any device restores the week,
// the coach level, the This Week marks and the joint care flags.
//
// This module does NOT import storage.ts at runtime (only types), so storage.ts
// can import it without a circular dependency.

import { supabase } from '@/lib/supabase/client'
import { MAX_COACH_LEVEL, MIN_COACH_LEVEL, type CoachLevel } from '@/data/player-types'
import type { CheckInTimes, CoachState, WeeklyFocusCounts } from '@/lib/storage'

const WEEK_SLOTS = ['S1', 'S2', 'S3', 'S4'] as const

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0

const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/**
 * Shape guard for a CoachState read back from the cloud. Returns a validated
 * copy, or null when the metadata is missing or does not have the expected
 * shape (in which case the local state is left untouched).
 */
export function coerceCloudCoachState(raw: unknown): CoachState | null {
  if (!isRecord(raw)) return null
  const {
    currentWeekNumber,
    coachLevel,
    weeklyFocusCounts,
    checkInTimes,
    persistentJointCare,
    lastCompleted,
    lastUpdated,
    savedAt,
  } = raw

  if (!(typeof currentWeekNumber === 'number' && Number.isInteger(currentWeekNumber))) return null
  if (currentWeekNumber < 1) return null
  if (
    !(
      typeof coachLevel === 'number' &&
      Number.isInteger(coachLevel) &&
      coachLevel >= MIN_COACH_LEVEL &&
      coachLevel <= MAX_COACH_LEVEL
    )
  )
    return null
  if (!isRecord(weeklyFocusCounts)) return null
  if (!WEEK_SLOTS.every((slot) => isCount(weeklyFocusCounts[slot]))) return null
  if (!isRecord(checkInTimes) || !isRecord(persistentJointCare)) return null
  if (typeof lastUpdated !== 'string') return null
  if (savedAt !== undefined && typeof savedAt !== 'string') return null

  const counts = weeklyFocusCounts as Record<string, number>
  const focus: WeeklyFocusCounts = {
    S1: counts.S1,
    S2: counts.S2,
    S3: counts.S3,
    S4: counts.S4,
  }
  const times = checkInTimes as Record<string, unknown>
  const checkIns: CheckInTimes = {
    too_easy: strOrNull(times.too_easy),
    just_right: strOrNull(times.just_right),
    brutal: strOrNull(times.brutal),
  }
  const care = persistentJointCare as Record<string, unknown>

  return {
    currentWeekNumber,
    coachLevel: coachLevel as CoachLevel,
    weeklyFocusCounts: focus,
    checkInTimes: checkIns,
    persistentJointCare: {
      shoulders: care.shoulders === true,
      lowerBack: care.lowerBack === true,
      knees: care.knees === true,
      since: strOrNull(care.since),
    },
    lastCompleted: strOrNull(lastCompleted),
    lastUpdated: String(lastUpdated),
    savedAt: strOrNull(savedAt) ?? undefined,
  }
}

/**
 * Fire-and-forget: store the coach state in the user's metadata. Never blocks
 * the UI; a failure is logged and the local copy keeps working.
 */
export function persistCoachStateToCloud(state: CoachState): void {
  supabase.auth
    .updateUser({ data: { coachState: state } })
    .then(({ error }) => {
      if (error) console.error('[SwellFit] coach state cloud save failed:', error.message)
    })
    .catch((err) => console.error('[SwellFit] coach state cloud save threw:', err))
}
