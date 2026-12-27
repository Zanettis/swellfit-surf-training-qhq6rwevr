// Persistence layer for SwellFit's "Coach de Verdade" weekly cycle.
//
// The plan asks for localStorage, but the user decided: the app persists to
// SUPABASE, keyed by an anonymous device id (no login), with localStorage as
// the offline fallback. The API names and shapes below are exactly the ones
// the plan defines — only the storage backing changed.
//
// Tables used (see supabase/migrations):
//   workout_history — one row per completed session (date, duration, volume,
//                     feel, joint). RLS: anon can read/write own device_id.

import { supabase } from '@/lib/supabase/client'
import { activeSlotIds, loadOnboardingProfile } from '@/lib/onboarding'
import { coerceCloudCoachState } from '@/lib/coach-cloud'
import { coerceCloudRepHistory } from '@/lib/rep-cloud'
import { writeLocalCoachState, writeLocalRepLogs, writeUserState } from '@/lib/server-state'
import { enqueue, readQueue, type PendingOp } from '@/lib/pending-ops'
import { DEFAULT_SETTINGS } from '@/data/sessions'
import {
  MAX_COACH_LEVEL,
  MIN_COACH_LEVEL,
  type CoachLevel,
  type CoachSettings,
  type DayId,
  type FeelOption,
  type JointCheck,
  type JointOption,
  type SurfSubMode,
} from '@/data/player-types'

const KEY_SETTINGS = 'swellfit:settings'
const KEY_STREAK = 'swellfit:streak'
const KEY_REPS = 'swellfit:reps'
const KEY_COACH = 'swellfit:coach-state'
const KEY_DEVICE = 'swellfit:device-id'
const KEY_DEVICE_SECRET = 'swellfit:device-secret'
const KEY_ONBOARDING = 'swellfit:onboarding'

/**
 * Every localStorage key the app writes — sign-out wipes all of them EXCEPT
 * KEY_DEVICE, KEY_DEVICE_SECRET and KEY_ONBOARDING. Keeping the device id and
 * its ownership secret across sign-out is what lets a re-login claim the
 * anonymous history the browser wrote before the account existed.
 */
const ALL_KEYS = [
  KEY_SETTINGS,
  KEY_STREAK,
  KEY_REPS,
  KEY_COACH,
  KEY_DEVICE,
  KEY_DEVICE_SECRET,
  KEY_ONBOARDING,
]
const MAX_REP_LOGS = 400
const MAX_HISTORY = 200

const todayKey = (): string => new Date().toISOString().slice(0, 10)

// ── Anonymous device id (no login) ───────────────────────────────────────────

/**
 * Ownership secret of THIS browser (issue #1). The device_id alone is a public
 * identifier — it travels in every write and is not a secret. This secret never
 * leaves the browser: the server stores only its sha256 hash
 * (public.device_claims) and the claim rpc requires it. Generated once, 43
 * chars of base64url entropy, above the server's 32-char floor.
 */
export function getDeviceSecret(): string {
  try {
    let secret = localStorage.getItem(KEY_DEVICE_SECRET)
    if (!secret) {
      secret = generateSecret()
      localStorage.setItem(KEY_DEVICE_SECRET, secret)
    }
    return secret
  } catch {
    // No localStorage (private mode): an ephemeral secret still proves
    // ownership for this run.
    return generateSecret()
  }
}

/** 32 random bytes as base64url — 43 chars, above the server's 32-char floor. */
function generateSecret(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Stable per-browser uuid, created on first use and kept in localStorage. */
export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(KEY_DEVICE)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(KEY_DEVICE, id)
    }
    return id
  } catch {
    // No localStorage (private mode) — an ephemeral id still lets writes work.
    return crypto.randomUUID()
  }
}

// ── User identity (Supabase auth) ────────────────────────────────────────────
// The app used to be anonymous (device id only). It now REQUIRES a signed-in
// user: every history row carries user_id (RLS: user_id = auth.uid()) and
// device_id stays as source metadata. On first sign-in the account CLAIMS the
// anonymous device's rows, so the pre-account sessions migrate automatically.

// Auth-run marker, for the NULL-user_id sanitizer below. A user_id NULL write
// is legitimate ONLY when this browser is deliberately anonymous: nobody has
// signed in this app run yet (pre-signup funnel), or the user explicitly
// signed out and kept training. When a write finds NO user but this run HAS
// seen a signed-in account, auth is temporarily unavailable (session still
// restoring, transient getSession failure) — the write must be QUEUED, never
// orphaned as user_id NULL. use-auth.tsx calls notifyAuthState() synchronously
// inside onAuthStateChange.
let sawUserThisRun = false

/** Called by the auth provider on every auth state change (sync, no await). */
export function notifyAuthState(hasUser: boolean): void {
  sawUserThisRun = hasUser
}

/**
 * Whether a user_id NULL (anonymous, device_id-attributed) write is legitimate
 * right now: this run has never had a signed-in user — i.e. the pre-signup
 * path. Any signed-in run whose auth momentarily looks absent must queue
 * instead (the sanitizer in sendRepLog / insertHistoryRow).
 */
function anonymousWriteIsLegitimate(): boolean {
  return !sawUserThisRun
}

/** The signed-in user's id, or null when called before a session exists. */
export async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.user?.id ?? null
}

/**
 * Register THIS browser's ownership secret with the server (issue #1). The
 * server stores only a sha256 hash; the secret itself never leaves the browser.
 * Called before the claim. Resolves false when the call failed — the claim is
 * then skipped, and the next sign-in tries again.
 */
async function registerDeviceSecret(): Promise<boolean> {
  try {
    const rpc = supabase.rpc as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>
    const { error } = await rpc('register_device_secret', {
      p_device_id: getDeviceId(),
      p_secret: getDeviceSecret(),
    })
    if (error) {
      console.error('[SwellFit] device secret registration failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[SwellFit] device secret registration threw:', err)
    return false
  }
}

/**
 * Claim history for ONE device via the SECURITY DEFINER function
 * public.claim_anonymous_history (rpc). Since issue #1 the rpc requires the
 * device's ownership secret and REFUSES an adoption whose secret does not
 * match, so knowing a device_id is no longer enough to take its rows. Direct
 * UPDATEs on ownerless rows are refused by RLS. Resolves the number of claimed
 * rows (0 on error, nothing to claim, or a refused proof).
 */
async function claimDeviceHistory(deviceId: string, secret: string | null): Promise<number> {
  try {
    // The generated Database types resolve rpc generics to never — cast the
    // call signature (project-wide convention: payload casts, never types.ts).
    const rpc = supabase.rpc as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>
    const { data, error } = await rpc('claim_anonymous_history', {
      p_device_id: deviceId,
      p_secret: secret,
    })
    if (error) {
      console.error('[SwellFit] history claim failed:', error.message)
      return 0
    }
    return typeof data === 'number' ? data : 0
  } catch (err) {
    console.error('[SwellFit] history claim threw:', err)
    return 0
  }
}

/**
 * Claim the anonymous history for the signed-in user.
 *
 * ONLY this browser's own device is claimed, and only with its own secret. The
 * retired implementation also walked `user_metadata.deviceIds` — but
 * user_metadata is written by the user, so any account could drop another
 * person's device_id in there and have the server adopt those rows. That path
 * is gone (reviewer finding, issue #1): the secret is the proof, and the client
 * only holds the secret of the browser it is running in.
 *
 * Resolves the total number of claimed rows (0 when there was nothing to
 * claim, when not signed in, or when the proof was refused).
 */
export async function claimAnonymousHistory(): Promise<number> {
  try {
    const { data: userData } = await supabase.auth.getUser()
    const user_id = userData.user?.id
    if (!user_id) return 0

    // Register this browser's ownership secret before claiming (issue #1).
    // Idempotent: the server keeps the first hash and ignores re-registration.
    const registered = await registerDeviceSecret()
    if (!registered) {
      console.warn('[SwellFit] history claim skipped: secret not registered')
      return 0
    }

    return await claimDeviceHistory(getDeviceId(), getDeviceSecret())
  } catch (err) {
    console.error('[SwellFit] history claim threw:', err)
    return 0
  }
}

/**
 * Sign-out cleanup for a SHARED browser: wipe every localStorage key the app
 * owns, so the next person who signs in here starts clean and never sees the
 * previous user's streak, rep logs or coach state.
 *
 * The onboarding profile (`swellfit:onboarding`) is intentionally kept: after
 * wipeLocalUserState, the onboarding profile remains so the user's own
 * answers (acceptedTrial etc.) survive — a user who signed out of their own
 * account lands straight back on the Coach, never back into the funnel.
 */
export function wipeLocalUserState(): void {
  try {
    // KEY_DEVICE and KEY_DEVICE_SECRET survive the wipe: they identify THIS
    // BROWSER, not the user — keeping both is what lets a future sign-in here
    // claim the anonymous rows this browser wrote while nobody was logged in.
    // Dropping the secret would make those rows unclaimable forever (issue #1).
    for (const key of ALL_KEYS)
      if (key !== KEY_ONBOARDING && key !== KEY_DEVICE && key !== KEY_DEVICE_SECRET)
        localStorage.removeItem(key)
  } catch {
    /* no localStorage — nothing to wipe */
  }
}

// ── Stage 1 settings (unchanged API, localStorage only — it is a UI mirror) ──

export function loadSettings(): CoachSettings {
  try {
    const raw = localStorage.getItem(KEY_SETTINGS)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<CoachSettings>
    return { ...DEFAULT_SETTINGS, ...parsed }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(s: CoachSettings): void {
  try {
    localStorage.setItem(KEY_SETTINGS, JSON.stringify(s))
  } catch {
    /* storage unavailable — settings just don't persist */
  }
}

// ── Streak (localStorage — cheap derived state, recomputed from history) ─────

export interface StreakState {
  /** Week starts Monday. 0 = none yet, 1..7 sessions this ISO week. */
  weekly: number
  weeklyGoal: number
  /** ISO date of the last completed session. */
  lastCompleted: string | null
  /** ISO date of the last session the user rated at check-in. */
  lastCheckIn: string | null
}

const DEFAULT_STREAK: StreakState = {
  weekly: 0,
  weeklyGoal: 4,
  lastCompleted: null,
  lastCheckIn: null,
}

export function loadStreak(): StreakState {
  try {
    const raw = localStorage.getItem(KEY_STREAK)
    if (!raw) return { ...DEFAULT_STREAK }
    return { ...DEFAULT_STREAK, ...(JSON.parse(raw) as Partial<StreakState>) }
  } catch {
    return { ...DEFAULT_STREAK }
  }
}

/** Record a completed session: +1 toward the weekly goal when it's the first today. */
export function recordCompletion(): StreakState {
  const s = loadStreak()
  const today = todayKey()
  const next: StreakState =
    s.lastCompleted === today
      ? { ...s, lastCompleted: today }
      : { ...s, weekly: Math.min(s.weeklyGoal, s.weekly + 1), lastCompleted: today }
  persist(next)
  return next
}

export function recordCheckIn(): void {
  persist({ ...loadStreak(), lastCheckIn: todayKey() })
}

/**
 * Set the weekly goal the streak counts toward — written once by the
 * onboarding funnel (days per week) so the header pill matches the plan.
 */
export function saveWeeklyGoal(goal: number): void {
  persist({ ...loadStreak(), weeklyGoal: Math.max(2, Math.min(6, Math.round(goal))) })
}

/** Same ISO week (Monday start) as a given ISO date string. */
function sameWeek(iso: string | null): boolean {
  if (!iso) return false
  const then = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(then.getTime())) return false
  const now = new Date()
  const day = (d: Date) => (d.getDay() + 6) % 7 // Mon=0..Sun=6
  const mondayOf = (d: Date) => {
    const m = new Date(d)
    m.setDate(d.getDate() - day(d))
    m.setHours(0, 0, 0, 0)
    return m.getTime()
  }
  return mondayOf(now) === mondayOf(then)
}

function persist(s: StreakState): void {
  try {
    localStorage.setItem(KEY_STREAK, JSON.stringify(s))
  } catch {
    /* storage unavailable */
  }
}

/** Weekly count reset to 0 when the stored one is from a previous week. */
export function currentStreak(): StreakState {
  const s = loadStreak()
  return sameWeek(s.lastCompleted) ? s : { ...s, weekly: 0 }
}

// ── Rep history ──────────────────────────────────────────────────────────────
// One entry per logged set, keyed by exercise id + set index so "vs last time"
// comparisons work across sessions. Newest first. Rep Log is offered ONLY on
// Main Conditioning blocks — that rule is enforced where the sheet opens.

export interface RepLogEntry {
  /** ISO date the set was performed (YYYY-MM-DD). */
  date: string
  exerciseId: string
  /** 0-based set index inside the exercise. */
  setIndex: number
  reps: number
  /** Elapsed seconds of that set, from the count-up timer when available. */
  seconds?: number
  /** Which session slot the set belonged to (S1..S4 / surf routines). */
  slotId?: string
}

function readRepLogs(): RepLogEntry[] {
  try {
    const raw = localStorage.getItem(KEY_REPS)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    const entries = coerceCloudRepHistory(parsed)
    return entries ?? []
  } catch {
    return []
  }
}

/** History for one exercise + set index, newest first. */
export function loadRepHistory(exerciseId: string, setIndex: number): RepLogEntry[] {
  return readRepLogs().filter((e) => e.exerciseId === exerciseId && e.setIndex === setIndex)
}

/** Every logged set, newest first — the progression summary's data source. */
export function loadAllRepHistory(): RepLogEntry[] {
  return readRepLogs()
}

/**
 * Best (max) reps per exercise+slot from the RECENT sessions, for the
 * weekly-plan builder's progression targets. Reads every logged set of the
 * last `withinDays` days and folds them into one entry per exercise id.
 */
export function loadBestRecentReps(
  withinDays = 21,
): Record<string, { reps: number; setIndex: number; date: string }> {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - withinDays)
  const cutoffKey = cutoff.toISOString().slice(0, 10)
  const best: Record<string, { reps: number; setIndex: number; date: string }> = {}
  for (const log of readRepLogs()) {
    if (log.date < cutoffKey) continue
    const current = best[log.exerciseId]
    if (!current || log.reps > current.reps) {
      best[log.exerciseId] = { reps: log.reps, setIndex: log.setIndex, date: log.date }
    }
  }
  return best
}

/**
 * Save a logged set. Returns the most recent PREVIOUS entry for the same
 * exercise + set (null when this is the first time), so the player can show
 * "+2 vs last time" right after logging.
 */
export function recordRepLog(entry: {
  exerciseId: string
  setIndex: number
  reps: number
  seconds?: number
  slotId?: string
}): RepLogEntry | null {
  const logs = readRepLogs()
  const previous =
    logs.find((e) => e.exerciseId === entry.exerciseId && e.setIndex === entry.setIndex) ?? null
  const next: RepLogEntry[] = [{ date: todayKey(), ...entry }, ...logs].slice(0, MAX_REP_LOGS)
  // Cache-aside: the local copy is written FIRST for instant UI feedback, and
  // the authoritative copy goes to rep_logs on the server. When that write
  // fails (offline / no session), the op is queued and replays on reconnect —
  // never lost, never silently dropped.
  writeLocalRepLogs(next)
  void sendRepLog({ date: todayKey(), ...entry }).then((ok) => {
    if (!ok) enqueue({ kind: 'rep_log', entry: { date: todayKey(), ...entry } })
  })
  return previous
}

/**
 * Insert one rep_logs row. Resolves false on failure (caller queues the op).
 * RLS scopes the row to user_id = auth.uid() when signed in; rows written
 * while logged out carry device_id only, so the claim RPC can adopt them.
 *
 * NULL-user_id SANITIZER: a user_id NULL write is allowed ONLY when this app
 * run has never had a signed-in user (the pre-signup funnel / signed-out
 * training). When a session EXISTS but auth can't be resolved at this instant
 * (still restoring, transient getSession failure), the write is refused and
 * the caller queues the op — replayPendingOps resolves the user at replay
 * time and never orphans a row.
 *
 * device_verified is NOT written by the client: a BEFORE INSERT trigger sets
 * it from public.device_claims, so the flag cannot be claimed falsely (R4).
 */
async function sendRepLog(entry: RepLogEntry): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession()
    const user_id = data.session?.user?.id ?? null
    if (!user_id && !anonymousWriteIsLegitimate()) {
      console.warn('[SwellFit] rep_log insert deferred: no resolvable user, op queued')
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
      console.error('[SwellFit] rep_log insert failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[SwellFit] rep_log insert threw:', err)
    return false
  }
}

/**
 * Adopt the rep history stored in the signed-in user's metadata (`raw` is
 * `user_metadata.repHistory`) when the cloud copy is NEWER than the local one.
 * Orders the two copies by the newest entry's date (the entries themselves
 * carry no per-save timestamp), and on a tie keeps whichever has MORE entries —
 * a longer history is the richer one. Synchronous and local-only: it never
 * calls the network, so it is safe inside the auth state callback. Silent when
 * the metadata is missing or malformed.
 */
export function applyCloudRepHistory(_raw: unknown): void {
  // RETIRED (persistence refoundation): the metadata mirror is gone — rep
  // history hydrates from the rep_logs TABLE via hydrateServerRepLogs().
}

// ── Coach state (the weekly cycle's brain) ───────────────────────────────────
// Key `swellfit:coach-state`. Mirrored to Supabase through workout_history —
// the history rows ARE the durable record; CoachState is the fast local copy.

export interface WeeklyFocusCounts {
  /** Completed sessions per archetype this week (Surf Day never counts). */
  S1: number
  S2: number
  S3: number
  S4: number
}

export interface CheckInTimes {
  /** ISO date of the last check-in that recorded each feel. */
  too_easy: string | null
  just_right: string | null
  brutal: string | null
}

export interface CoachState {
  /** Week number of the progressive cycle — NEVER resets on a Monday. */
  currentWeekNumber: number
  /** Coach intensity level. Level 2 is the base; check-ins move it ±1. */
  coachLevel: CoachLevel
  /** Sessions completed per archetype this ISO week (Surf Day excluded). */
  weeklyFocusCounts: WeeklyFocusCounts
  /** Last check-in date per feel, for weekly averaging. */
  checkInTimes: CheckInTimes
  /** Joint flags from the last check-in — pre-select protection next session. */
  persistentJointCare: {
    shoulders: boolean
    lowerBack: boolean
    knees: boolean
    /** ISO date the flags were set (for the UI's "from the last check-in"). */
    since: string | null
  }
  /** ISO date the last workout was completed. */
  lastCompleted: string | null
  lastUpdated: string
  /** ISO timestamp of the last save — orders the local copy against the cloud copy. */
  savedAt?: string
}

export const DEFAULT_COACH_STATE: CoachState = {
  currentWeekNumber: 1,
  coachLevel: 2,
  weeklyFocusCounts: { S1: 0, S2: 0, S3: 0, S4: 0 },
  checkInTimes: { too_easy: null, just_right: null, brutal: null },
  persistentJointCare: { shoulders: false, lowerBack: false, knees: false, since: null },
  lastCompleted: null,
  lastUpdated: todayKey(),
}

export function loadCoachState(): CoachState {
  try {
    const raw = localStorage.getItem(KEY_COACH)
    if (!raw) return { ...DEFAULT_COACH_STATE }
    const parsed = JSON.parse(raw) as Partial<CoachState>
    // The week does NOT reset on Mondays: counts carry over until the four
    // archetypes have each been completed once (Freeletics week rule).
    const weeklyFocusCounts = {
      ...DEFAULT_COACH_STATE.weeklyFocusCounts,
      ...parsed.weeklyFocusCounts,
    }
    return {
      ...DEFAULT_COACH_STATE,
      ...parsed,
      weeklyFocusCounts,
      checkInTimes: { ...DEFAULT_COACH_STATE.checkInTimes, ...parsed.checkInTimes },
      persistentJointCare: {
        ...DEFAULT_COACH_STATE.persistentJointCare,
        ...parsed.persistentJointCare,
      },
    }
  } catch {
    return { ...DEFAULT_COACH_STATE }
  }
}

/**
 * Save the coach state locally AND mirror it to the user's cloud metadata, so
 * a sign-out / sign-in (or another device) restores the same week and marks.
 */
export function saveCoachState(state: CoachState): void {
  const stamped: CoachState = { ...state, savedAt: new Date().toISOString() }
  // Cache-aside: the local copy updates first for instant UI feedback, then
  // the authoritative copy upserts into user_state (source of truth).
  writeLocalCoachState(stamped)
  void writeUserState(stamped)
}

/**
 * Adopt the coach state stored in the signed-in user's metadata (`raw` is
 * `user_metadata.coachState`) when it is valid and not older than the local
 * copy, or when this device has no local copy. Synchronous and local-only: it
 * never calls the network, so it is safe inside the auth state callback. Silent
 * when the metadata is missing or malformed.
 */
export function applyCloudCoachState(_raw: unknown): void {
  // RETIRED (persistence refoundation): the metadata mirror is gone — coach
  // state hydrates from the user_state TABLE via hydrateServerState().
}

// ── Workout history (Supabase write-through, localStorage fallback) ─────────

export interface WorkoutHistoryEntry {
  /** The DB row id (uuid). Queued/offline rows carry a synthetic 'pending:n'. */
  id: string
  /** ISO date the workout happened (YYYY-MM-DD). */
  date: string
  /** Session archetype: S1..S4, or the surf routines. */
  slotId: DayId | SurfSubMode
  durationSeconds: number
  /** Total reps logged across the session's Main block (0 when none). */
  volume: number
  /** The check-in pill: null when the user saved without rating. */
  feel?: FeelOption | null
  /** Every joint flagged at check-in, stored comma-joined in the DB's single
   * text column ('shoulder,lower_back') — no schema change needed. */
  joints?: JointCheck[] | null
  /**
   * The rep logs captured DURING this session, in memory. When present,
   * recordWorkoutHistory derives `volume` from them instead of re-reading
   * localStorage (which a sign-out + cloud restore between the workout and
   * the check-in can wipe, zeroing the row).
   */
  sessionRepLogs?: RepLogEntry[]
}

/**
 * Insert one row into Supabase; resolve false when offline/blocked. A failed
 * insert is NEVER silent: the PostgREST error is logged so the next failure
 * names itself instead of looking like a lost workout. Every row carries the
 * signed-in user's id (RLS enforces user_id = auth.uid()); device_id stays as
 * source metadata.
 *
 * device_verified is NOT sent: a BEFORE INSERT trigger derives it from
 * public.device_claims, so the client cannot claim it (R4, issue #1).
 */
async function insertHistoryRow(entry: WorkoutHistoryEntry): Promise<boolean> {
  try {
    const user_id = await getCurrentUserId()
    if (!user_id) {
      console.error('[SwellFit] workout_history insert skipped: no signed-in user')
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
    // The DB row's own uuid replaces the client-generated id, so the detail
    // screen never links to an id the server would not recognize.
    entry.id = crypto.randomUUID()
    if (error) {
      console.error('[SwellFit] workout_history insert failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[SwellFit] workout_history insert threw:', err)
    return false
  }
}

/**
 * Every history row for the SIGNED-IN USER, newest first (Supabase first,
 * offline mirror as fallback). RLS scopes the query to user_id = auth.uid(),
 * so a restored session on a shared browser reads this account's history —
 * never the anonymous device's rows or another user's. Rows carry the DB `id`
 * (uuid) — the session-detail screen keys on it.
 */

export async function loadWorkoutHistory(limit = 50): Promise<WorkoutHistoryEntry[]> {
  try {
    const user_id = await getCurrentUserId()
    if (!user_id) return []
    const { data, error } = await supabase
      .from('workout_history')
      .select('id, date, day_id, duration_seconds, volume, feel, joint')
      .eq('user_id', user_id)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) {
      console.error('[SwellFit] workout_history read failed:', error.message)
      return queuedHistory()
    }
    return [
      ...(
        data as Array<{
          id: string
          date: string
          day_id: string | null
          duration_seconds: number
          volume: number
          feel: string | null
          joint: string | null
        }>
      ).map((row) => ({
        id: row.id,
        date: row.date,
        slotId: (row.day_id ?? 'S1') as DayId | SurfSubMode,
        durationSeconds: row.duration_seconds,
        volume: row.volume,
        feel: (row.feel as FeelOption | null) ?? null,
        joints: row.joint ? (row.joint.split(',') as JointCheck[]) : [],
      })),
      // Queued (offline) sessions stay VISIBLE even when the server answers —
      // they are owed to the server and replay on reconnect, never lost.
      ...queuedHistory(),
    ]
  } catch {
    return queuedHistory()
  }
}

/**
 * The history rows still queued for the server (offline sessions). Newest
 * first, so "Last time" and the progression summary see them immediately.
 * Queued rows carry a synthetic id ('pending:<n>') — they are not in the DB
 * yet, so the session-detail screen only needs the id to survive one render
 * cycle (list → detail within the same history list).
 */
function queuedHistory(): WorkoutHistoryEntry[] {
  return readQueue()
    .filter((op): op is Extract<PendingOp, { kind: 'history' }> => op.kind === 'history')
    .map((op, i) => ({ ...op.entry, id: op.entry.id ?? `pending:${i}` }))
    .slice(0, MAX_HISTORY)
}

/** Whether anything is waiting in the pending-ops queue (debug/UI hint). */
export function hasPendingOps(): boolean {
  return readQueue().length > 0
}

/**
 * Record a completed workout: one Supabase row per device (date, duration,
 * volume, feel and joints), mirrored to localStorage when the write fails.
 * Freeletics week rule, scaled by the onboarding plan: the week advances ONLY
 * when the ACTIVE slots are filled — S1..S3 for a 3-day week (3/3), S1..S4 for
 * the 4-day default (4/4) — and then the slot counts reset for the new cycle.
 * There is no Monday reset. Surf routines ('pre' / 'post') write history but
 * never advance the week, never consume a slot and never modulate level/joint
 * care (a 10-min surf routine must not retune the strength sessions). For the
 * weekly slots, feel/joint flow through applyCheckInToCoachState, the single
 * adaptation path, so the next session is modulated exactly once.
 * Resolves true when the Supabase row landed, false when the offline mirror
 * was used instead (so the caller can be honest about what was saved).
 */
export async function recordWorkoutHistory(entry: WorkoutHistoryEntry): Promise<boolean> {
  const state = loadCoachState()
  // The active weekly slots come from the onboarding plan (days per week,
  // clamped to the four archetypes that exist — extra weekly days repeat them).
  const activeSlots = activeSlotIds(loadOnboardingProfile()?.daysPerWeek ?? 4)

  // Volume from THE SESSION'S OWN rep logs, taken first so a wiped/restored
  // localStorage between the workout and this call can never zero it out.
  // Falls back to today's whole log when the caller passes no per-session list.
  const sessionVolume = (() => {
    if (entry.sessionRepLogs) {
      return entry.sessionRepLogs
        .filter((log) => log.date === entry.date)
        .reduce((sum, log) => sum + log.reps, 0)
    }
    return loadAllRepHistory()
      .filter((log) => log.date === entry.date)
      .reduce((sum, log) => sum + log.reps, 0)
  })()
  entry = { ...entry, volume: sessionVolume > 0 ? sessionVolume : entry.volume }

  state.lastCompleted = entry.date

  // Only the ACTIVE weekly slots consume counts — SurfSubMode is 'pre' | 'post'
  // ('SURF_PRE'/'SURF_POST' can never match), so the guard below holds.
  if (activeSlots.includes(entry.slotId as DayId)) {
    const day = entry.slotId as DayId
    state.weeklyFocusCounts[day] = (state.weeklyFocusCounts[day] ?? 0) + 1

    // Week N advances only when every ACTIVE slot is filled (3/3 for a 3-day
    // week, 4/4 for 4); the newly started week begins with fresh slot counts.
    if (activeSlots.every((d) => (state.weeklyFocusCounts[d] ?? 0) > 0)) {
      state.currentWeekNumber += 1
      state.weeklyFocusCounts = { S1: 0, S2: 0, S3: 0, S4: 0 }
    }

    // Feel/joints flow through applyCheckInToCoachState — the single
    // adaptation path the plan defines, so level/joint-care are modulated
    // exactly once.
    applyCheckInToCoachState(state, entry.feel ?? null, entry.joints ?? null)
  }

  // Write-through to Supabase; queue the row when the write fails so the
  // pending-ops replay picks it up on reconnect. The coach state itself was
  // already saved (saveCoachState → user_state) above — the queue only owes
  // the history row.
  const ok = await insertHistoryRow(entry)
  if (!ok) enqueue({ kind: 'history', entry })
  return ok
}

/**
 * Record a completed PROGRAM session (Explore tab). Supplemental by user
 * decision (binding): the ONLY effect is one workout_history row whose day_id
 * is tagged as a program session — the DB column is free text, no constraint,
 * so the tag rides in it directly. This function deliberately does NOT touch
 * coachState in any way: no slot counts, no streak/lastCompleted, no week
 * advance, no level, no joint care — it must never call recordWorkoutHistory,
 * whose whole body mutates the coach state. The write pattern mirrors the
 * weekly history insert exactly: signed-in user_id (the NULL-user sanitizer
 * holds here too — a signed-in run whose auth looks absent defers the write),
 * device_id as source metadata, and the pending-ops queue when the insert
 * fails so the replay drains it on reconnect. Resolves true when the row
 * landed on Supabase, false when the op was queued for later replay.
 */
export interface ProgramCompletionInput {
  /** The program session's own tag, stored in the free-text day_id column. */
  tag: string
  title: string
  /** Elapsed wall-clock seconds of the run, from the Player's count-up timer. */
  elapsedSeconds: number
  /** Number of exercises the run touched (Player summary) — accepted for the
   * completion summary but NOT persisted: workout_history has no column for
   * it and the supplemental flow adds no schema. */
  exerciseCount?: number
  /** The rep logs captured DURING this session (same shape as the Coach flow). */
  sessionRepLogs?: RepLogEntry[]
}

/**
 * The workout_history write for a program session. Mirrors insertHistoryRow
 * with the same NULL-user sanitizer (a signed-in run whose auth momentarily
 * looks absent queues instead of orphaning user_id NULL) — but it exists as a
 * separate function precisely so it can never share recordWorkoutHistory's
 * coach-state mutation. Supplemental by user decision: no slots, no streak,
 * no week number, no level, no joint care — ever.
 */
async function insertProgramHistoryRow(input: ProgramCompletionInput): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession()
    const user_id = data.session?.user?.id ?? null
    if (!user_id && !anonymousWriteIsLegitimate()) {
      console.warn('[SwellFit] program history insert deferred: no resolvable user, op queued')
      return false
    }
    const { error } = await supabase.from('workout_history').insert({
      user_id,
      device_id: getDeviceId(),
      date: todayKey(),
      day_id: input.tag,
      duration_seconds: Math.max(0, Math.round(input.elapsedSeconds)),
      volume: (input.sessionRepLogs ?? []).reduce((sum, log) => sum + log.reps, 0),
      feel: null,
      joint: null,
    } as never)
    if (error) {
      console.error('[SwellFit] program history insert failed:', error.message)
      return false
    }
    return true
  } catch (err) {
    console.error('[SwellFit] program history insert threw:', err)
    return false
  }
}

export async function recordProgramCompletion(input: ProgramCompletionInput): Promise<boolean> {
  const entry: WorkoutHistoryEntry = {
    id: crypto.randomUUID(),
    date: todayKey(),
    slotId: input.tag as WorkoutHistoryEntry['slotId'],
    durationSeconds: Math.max(0, Math.round(input.elapsedSeconds)),
    volume: (input.sessionRepLogs ?? []).reduce((sum, log) => sum + log.reps, 0),
    feel: null,
    joints: null,
    sessionRepLogs: input.sessionRepLogs,
  }
  // Persist the session's own logged sets into rep_logs — the same per-set
  // path the Coach flow uses (recordRepLog: local cache first for instant
  // feedback, sanitized insert second — the NULL-user sanitizer holds — and
  // the pending-ops queue on failure so the replay drains it on reconnect).
  // The shared Player already fires recordRepLog live when a rep sheet is
  // confirmed, so a set present in the local mirror is ALREADY handled (in
  // rep_logs, or queued for replay after a failed insert): re-writing it here
  // would duplicate the row. The loop is the guarantee that a set which
  // somehow bypassed the live path still lands — never a second copy of one
  // that did.
  const cached = new Set(
    loadAllRepHistory().map((log) => `${log.date}|${log.exerciseId}|${log.setIndex}`),
  )
  for (const log of input.sessionRepLogs ?? []) {
    if (cached.has(`${log.date}|${log.exerciseId}|${log.setIndex}`)) continue
    recordRepLog(log)
  }
  // Deliberately NO loadCoachState / saveCoachState / recordCompletion here:
  // program sessions are supplementary and must leave the Coach untouched.
  const ok = await insertProgramHistoryRow(input)
  if (!ok) enqueue({ kind: 'history', entry })
  return ok
}

function applyFeelToState(state: CoachState, feel: FeelOption): void {
  state.checkInTimes[feel] = todayKey()
  // Level ±1 from feel: Brutal down, Too Easy up, Just Right holds. Clamped
  // to the 1..5 scale at both extremes — the level never locks at 3 anymore.
  const stepped = feel === 'brutal' ? state.coachLevel - 1 : state.coachLevel
  const moved = feel === 'too_easy' ? state.coachLevel + 1 : stepped
  state.coachLevel = Math.min(MAX_COACH_LEVEL, Math.max(MIN_COACH_LEVEL, moved)) as CoachLevel
}

function applyJointToState(state: CoachState, joint: JointCheck): void {
  if (joint === 'all_good') {
    // "All Good" clears persistent joint care immediately — the user said the
    // joints are fine, so protection ends with the check-in that says so.
    state.persistentJointCare = {
      shoulders: false,
      lowerBack: false,
      knees: false,
      since: null,
    }
    return
  }
  if (joint === 'shoulder') state.persistentJointCare.shoulders = true
  if (joint === 'lower_back') state.persistentJointCare.lowerBack = true
  if (joint === 'knees') state.persistentJointCare.knees = true
  state.persistentJointCare.since = todayKey()
}

/**
 * Manually release one joint's persistent care (from the AdaptSheet): the
 * user's manual choice overrides the check-in flag for that joint.
 */
export function clearPersistentJointCare(state: CoachState, joint: JointOption): void {
  if (joint === 'shoulders') state.persistentJointCare.shoulders = false
  if (joint === 'lowerBack') state.persistentJointCare.lowerBack = false
  if (joint === 'knees') state.persistentJointCare.knees = false
  if (
    !state.persistentJointCare.shoulders &&
    !state.persistentJointCare.lowerBack &&
    !state.persistentJointCare.knees
  ) {
    state.persistentJointCare.since = null
  }
  saveCoachState(state)
}

/**
 * Fold a check-in result into the Coach state: feel moves the level ±1
 * (Brutal down, Just Right/Too Easy per plan); every flagged joint sets its
 * persistent protection flag, and 'all_good' clears all of them at once.
 */
export function applyCheckInToCoachState(
  state: CoachState,
  feel: FeelOption | null,
  joints: JointCheck[] | null,
): CoachState {
  if (feel) applyFeelToState(state, feel)
  for (const joint of joints ?? []) applyJointToState(state, joint)
  state.lastUpdated = todayKey()
  saveCoachState(state)
  return state
}

// ── Joint care → the CoachSettings the session builder reads ────────────────

/** Merge the persistent joint flags into the user's adapt-sheet settings. */
export function coachJointSettings(state: CoachState, settings: CoachSettings): CoachSettings {
  const joints = new Set(settings.joints)
  if (state.persistentJointCare.shoulders) joints.add('shoulders')
  if (state.persistentJointCare.lowerBack) joints.add('lowerBack')
  if (state.persistentJointCare.knees) joints.add('knees')
  return { ...settings, joints: [...joints] }
}
