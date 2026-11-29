// Pending-ops queue: the ONLY safe home for writes that couldn't reach
// Supabase (offline, signed out, network error). Persisted in localStorage so
// an offline workout never disappears with the tab — every queued op replays
// on reconnect (browser `online` event) and after sign-in.
//
// Two op kinds cover the whole write surface of the app:
//   rep_log  — one row in public.rep_logs (one logged set);
//   history  — one row in public.workout_history (one completed session).
// Coach state / settings live in user_state and are written by the
// server-state hydrate/seed path (src/lib/server-state.ts) — never queued,
// because a queued overwrite would race the freshest server state.
//
// Replay is idempotent by construction: rep_log ops carry a stable
// (device_id, session_date, exercise_id, set_index) tuple, and history ops are
// only queued when the row has no session_date+slotId twin already on the
// server. RLS keeps every row scoped to user_id = auth.uid().
//
// HARD RULE (post-0.0.38 fix): the queue NEVER drains an op without a
// resolvable authenticated user. Replay used to insert with user_id NULL when
// the Supabase session wasn't restored yet (mount drain, or `online` firing
// before SIGNED_IN) — orphaning rows in rep_logs. Now the user_id is resolved
// AT REPLAY TIME (never frozen at enqueue) and an op that cannot be
// attributed to a signed-in account stays queued for the next attempt.
// Anonymous pre-signup writes are the LIVE path's business (storage.ts), never
// the queue's: a queued op is by definition one that already failed to land.

import { supabase } from '@/lib/supabase/client'
import { getDeviceId, type RepLogEntry, type WorkoutHistoryEntry } from '@/lib/storage'

const KEY_QUEUE = 'swellfit:pending-ops'
const MAX_QUEUE = 100

export type PendingOp =
  | { kind: 'rep_log'; entry: RepLogEntry }
  | { kind: 'history'; entry: WorkoutHistoryEntry }

type Listener = () => void
let listener: Listener | null = null

/** Register the replay callback — App.tsx calls this once at mount. */
export function setPendingOpsListener(fn: Listener | null): void {
  listener = fn
}

export function readQueue(): PendingOp[] {
  try {
    const raw = localStorage.getItem(KEY_QUEUE)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (op): op is PendingOp =>
        (op as PendingOp) != null &&
        typeof (op as PendingOp).kind === 'string' &&
        (op as PendingOp).entry != null,
    )
  } catch {
    return []
  }
}

function writeQueue(queue: PendingOp[]): void {
  try {
    localStorage.setItem(KEY_QUEUE, JSON.stringify(queue.slice(0, MAX_QUEUE)))
  } catch {
    /* no localStorage — the queue is memory-only this session */
  }
}

/** Queue one write for later replay. FIFO, capped at MAX_QUEUE. */
export function enqueue(op: PendingOp): void {
  writeQueue([...readQueue(), op])
}

/** How many writes are waiting to reach the server. */
export function pendingOpsCount(): number {
  return readQueue().length
}

/** The signed-in user's id resolved RIGHT NOW, or null (auth unavailable). */
async function currentUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession()
    return data.session?.user?.id ?? null
  } catch {
    return null
  }
}

/**
 * Replay every queued write against Supabase, keeping any that still fail.
 * Resolves the number of ops that reached the server. Safe to call when the
 * queue is empty (a no-op). When nobody is signed in NOTHING is sent — every
 * op stays queued for the next replay (SIGNED_IN, `online` with a session, or
 * the next mount), so a drain can never orphan a row with user_id NULL.
 */
export async function replayPendingOps(): Promise<number> {
  const queue = readQueue()
  if (queue.length === 0) return 0
  // Gate the whole drain on auth: without a user, the replay is a no-op.
  if (!(await currentUserId())) return 0
  let sent = 0
  const kept: PendingOp[] = []
  for (const op of queue) {
    const ok = op.kind === 'rep_log' ? await sendRepLog(op.entry) : await sendHistory(op.entry)
    if (ok) sent += 1
    else kept.push(op)
  }
  writeQueue(kept)
  return sent
}

/**
 * One rep_logs insert with the user resolved at replay time. Refuses (keeps
 * the op) when no authenticated user is resolvable — the queue NEVER writes a
 * user_id NULL row; anonymous pre-signup logging is the live path's job.
 */
async function sendRepLog(entry: RepLogEntry): Promise<boolean> {
  try {
    const user_id = await currentUserId()
    if (!user_id) {
      console.warn('[SwellFit] pending rep_log held: no signed-in user at replay time')
      return false
    }
    const { error } = await supabase.from('rep_logs').insert({
      user_id,
      device_id: getDeviceId(),
      session_date: entry.date,
      exercise_id: entry.exerciseId,
      set_index: entry.setIndex,
      reps: entry.reps,
    } as never)
    if (error) {
      console.error('[SwellFit] pending rep_log replay failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[SwellFit] pending rep_log replay threw:', err)
    return false
  }
}

/** One workout_history insert, user resolved at replay time, same hard rule. */
async function sendHistory(entry: WorkoutHistoryEntry): Promise<boolean> {
  try {
    const user_id = await currentUserId()
    if (!user_id) {
      console.warn('[SwellFit] pending history held: no signed-in user at replay time')
      return false
    }
    const { error } = await supabase.from('workout_history').insert({
      user_id,
      device_id: getDeviceId(),
      date: entry.date,
      day_id: entry.slotId,
      duration_seconds: entry.durationSeconds,
      volume: entry.volume,
      feel: entry.feel,
      joint: entry.joints?.length ? entry.joints.join(',') : null,
    } as never)
    if (error) {
      console.error('[SwellFit] pending history replay failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[SwellFit] pending history replay threw:', err)
    return false
  }
}

/**
 * Wire the browser's connectivity events to the replay: fires once per
 * reconnect. Returns a cleanup — App.tsx unregisters on unmount.
 */
export function installPendingOpsReplay(): () => void {
  const handler = () => {
    // `online` fires on the window; when the network is back, drain the queue.
    // replayPendingOps itself gates on auth — an `online` event that lands
    // before the session is restored holds every op instead of orphaning it.
    if (listener) void Promise.resolve(listener()).then(() => replayPendingOps())
  }
  window.addEventListener('online', handler)
  // A first drain on mount catches ops queued while the listener was away.
  // With no restored session this is a no-op — ops stay queued (hard rule).
  void replayPendingOps()
  return () => window.removeEventListener('online', handler)
}
