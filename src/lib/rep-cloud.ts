// Cloud copy of the rep-log history (RepLogEntry[]), kept in the Supabase Auth
// user's metadata (`user_metadata.repHistory`) — the same mechanism CoachState
// uses in coach-cloud.ts. The metadata travels with the account, so signing
// out and back in on any device restores the rep progression that
// wipeLocalUserState() removes from localStorage.
//
// This module does NOT import storage.ts at runtime (only types), so
// storage.ts can import it without a circular dependency.

import { supabase } from '@/lib/supabase/client'
import type { RepLogEntry } from '@/lib/storage'

/** Cloud payload cap: the metadata column holds 256 KB, we stay far below it. */
const MAX_CLOUD_REP_LOGS = 400

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Shape guard for one rep-log entry read back from the cloud. */
function coerceRepLog(raw: unknown): RepLogEntry | null {
  if (!isRecord(raw)) return null
  const { date, exerciseId, setIndex, reps, seconds, slotId } = raw
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  if (typeof exerciseId !== 'string' || exerciseId.length === 0) return null
  if (typeof setIndex !== 'number' || !Number.isInteger(setIndex) || setIndex < 0) return null
  if (typeof reps !== 'number' || !Number.isInteger(reps) || reps <= 0) return null
  return {
    date,
    exerciseId,
    setIndex,
    reps,
    ...(typeof seconds === 'number' && seconds > 0 ? { seconds } : {}),
    ...(typeof slotId === 'string' && slotId.length > 0 ? { slotId } : {}),
  }
}

/**
 * Shape guard for the whole cloud rep history. Returns a validated
 * newest-first array, or null when the metadata is missing or malformed (in
 * which case the local history is left untouched).
 */
export function coerceCloudRepHistory(raw: unknown): RepLogEntry[] | null {
  if (!Array.isArray(raw)) return null
  const entries: RepLogEntry[] = []
  for (const item of raw) {
    const entry = coerceRepLog(item)
    if (entry) entries.push(entry)
  }
  return entries
}

/**
 * Fire-and-forget: store the rep history in the user's metadata. Never blocks
 * the UI; a failure is logged and the local copy keeps working.
 */
export function persistRepHistoryToCloud(logs: RepLogEntry[]): void {
  supabase.auth
    .updateUser({ data: { repHistory: logs.slice(0, MAX_CLOUD_REP_LOGS) } })
    .then(({ error }) => {
      if (error) console.error('[SwellFit] rep history cloud save failed:', error.message)
    })
    .catch((err) => console.error('[SwellFit] rep history cloud save threw:', err))
}
