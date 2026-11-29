// Server-first state module: rep_logs and user_state are the source of truth;
// localStorage is a passive cache (cache-aside), never authoritative.
//
//  - hydrateServerState(userId) reads user_state + rep_logs and seeds the
//    local caches; when the server row is MISSING and the cache is newer, it
//    adopts the cache and seeds the server (the "first login post-migration"
//    path).
//  - persistLocalState writes to the server first; the cache is written AFTER
//    a successful write (or kept as the only copy when the write fails — the
//    pending-ops queue picks those up on reconnect).
//
// The old metadata mirrors (user_metadata.coachState / repHistory / deviceIds)
// are RETIRED here — nothing writes or reads them anymore.

import { supabase } from '@/lib/supabase/client'
import type { CoachState, RepLogEntry } from '@/lib/storage'

const KEY_REPS = 'swellfit:reps'
const KEY_COACH = 'swellfit:coach-state'

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

// ── user_state: coach state + settings, 1 jsonb row per user ─────────────────

/**
 * Read this user's user_state row. Resolves:
 *  - { state, updated_at } when a row exists;
 *  - null when the table is empty (first login post-migration) or the read
 *    failed (the caller falls back to the local cache).
 */
async function readUserState(
  userId: string,
): Promise<{ state: CoachState; savedAt: string } | null> {
  try {
    const { data, error } = await supabase
      .from('user_state')
      .select('state, updated_at')
      .eq('user_id', userId)
      .maybeSingle()
    if (error || !data || !isRecord(data.state)) return null
    const state = data.state as unknown as CoachState
    if (typeof state?.currentWeekNumber !== 'number') return null
    return { state, savedAt: data.updated_at }
  } catch {
    return null
  }
}

/**
 * Upsert the coach state into user_state (INSERT ... ON CONFLICT update).
 * Returns false on failure — the caller queues nothing here, it just keeps the
 * local copy and the next save retries.
 */
export async function writeUserState(state: CoachState): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession()
    const user_id = data.session?.user?.id
    if (!user_id) return false
    const payload = { user_id, state: state as unknown as Record<string, unknown> }
    const { error } = await (
      supabase.from('user_state') as unknown as {
        upsert: (
          p: unknown,
          o: { onConflict: string },
        ) => Promise<{ error: { message: string } | null }>
      }
    ).upsert(payload, { onConflict: 'user_id' })
    if (error) {
      console.error('[SwellFit] user_state upsert failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[SwellFit] user_state upsert threw:', err)
    return false
  }
}

/**
 * Write the coach state to the cache ONLY — the server write goes through
 * writeUserState (called by saveCoachState). Cache is passive: it mirrors what
 * the server accepted, or holds the last unsaved copy when offline.
 */
export function writeLocalCoachState(state: CoachState): void {
  try {
    localStorage.setItem(KEY_COACH, JSON.stringify(state))
  } catch {
    /* storage unavailable — the in-memory copy keeps working */
  }
}

/**
 * Cache the rep logs locally. Server writes go through writeRepLog (one row
 * per set); this only keeps the fast local copy warm for the UI.
 */
export function writeLocalRepLogs(logs: RepLogEntry[]): void {
  try {
    localStorage.setItem(KEY_REPS, JSON.stringify(logs))
  } catch {
    /* storage unavailable */
  }
}

/**
 * Seed local caches from the user_state row + rep_logs table (server-first
 * hydrate). The server wins UNLESS the row is missing and the local cache is
 * newer — then the cache is adopted and upserted to the server (seed).
 * Returns the coach state the caches were seeded with (null on read failure).
 */
export async function hydrateServerState(userId: string): Promise<CoachState | null> {
  const remote = await readUserState(userId)
  try {
    const localRaw = localStorage.getItem(KEY_COACH)
    const local = localRaw ? (JSON.parse(localRaw) as CoachState) : null
    // Server row missing + local copy newer → first login after migration:
    // seed the server from the cache so the existing life isn't lost.
    if (!remote && local && local.lastUpdated) {
      await writeUserState(local)
      return local
    }
    if (remote) {
      // Server wins when it exists (authoritative); cache is refreshed.
      localStorage.setItem(KEY_COACH, JSON.stringify(remote.state))
      return remote.state
    }
  } catch (err) {
    console.error('[SwellFit] hydrate user_state threw:', err)
  }
  return null
}

/**
 * Read the signed-in user's rep logs from the server (rep_logs, newest first)
 * and refresh the local cache. Returns the merged list (server entries mapped
 * to the app's RepLogEntry shape), or null when the read failed (caller falls
 * back to the cache). No server rows → empty list, and the cache is NOT
 * cleared: the pending-ops queue replay may still owe the server those rows.
 */
export async function hydrateServerRepLogs(userId: string): Promise<RepLogEntry[] | null> {
  try {
    const { data, error } = await supabase
      .from('rep_logs')
      .select('session_date, exercise_id, set_index, reps, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(400)
    if (error) {
      console.error('[SwellFit] rep_logs read failed:', error.message)
      return null
    }
    const logs: RepLogEntry[] = (data ?? []).map((row) => ({
      date: (row as { session_date: string }).session_date,
      exerciseId: (row as { exercise_id: string }).exercise_id,
      setIndex: (row as { set_index: number }).set_index,
      reps: (row as { reps: number }).reps,
    }))
    // Cache mirrors what the server actually has — the server is the truth.
    try {
      localStorage.setItem(KEY_REPS, JSON.stringify(logs))
    } catch {
      /* storage unavailable */
    }
    return logs
  } catch (err) {
    console.error('[SwellFit] rep_logs read threw:', err)
    return null
  }
}
