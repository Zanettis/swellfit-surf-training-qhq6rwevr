// Mid-session resume drafts ("Continue Workout").
//
// A draft is the saved position of an INTERRUPTED session (closed early,
// reloaded, crashed), keyed by a stable session key — `coach:<slotId>` for
// Coach sessions or the program tag (`PROGRAM:<id>:<sid>`) for Explore
// sessions. The Player writes it on every discrete position change and on
// "End Session Early"; the session card reads it to swap "Start Session" for
// "Continue Workout" with a progress bar.
//
// Deliberately DEVICE-LOCAL (localStorage): resuming is a this-device UX
// affordance, and the durable record of a workout keeps its existing
// Supabase-first pipeline (rep_logs / workout_history + pending-ops queue)
// untouched — no new metadata mirror. Drafts expire after 24h and are cleared
// the moment the session actually completes.

const KEY = 'swellfit:resume-drafts'
const MAX_AGE_MS = 24 * 60 * 60 * 1000

export interface ResumeDraft {
  /** Stable session key, e.g. 'coach:S1' or 'PROGRAM:pwr-90:W3D1'. */
  key: string
  title: string
  /** 0-based exercise index the session was on. */
  exerciseIndex: number
  /** 1-based set inside that exercise. */
  setNumber: number
  /** Pause-excluded training seconds already banked by the interrupted run. */
  elapsedSeconds: number
  /** Completed sets (blocks) — drives the resume progress bar. */
  completedBlocks: number
  totalBlocks: number
  /** ISO timestamp of the save — drafts older than 24h are dropped. */
  savedAt: string
}

function readAll(): Record<string, ResumeDraft> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed as Record<string, ResumeDraft>
  } catch {
    return {}
  }
}

function writeAll(map: Record<string, ResumeDraft>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    /* no localStorage — the draft is memory-only this session */
  }
}

/** Save (or overwrite) the draft for one session key. */
export function saveResumeDraft(draft: ResumeDraft): void {
  writeAll({ ...readAll(), [draft.key]: draft })
}

/**
 * The draft for one session key, or null. Drafts with nothing to resume
 * (zero completed blocks) or older than 24h read as null — and stale ones
 * are pruned on read.
 */
export function loadResumeDraft(key: string): ResumeDraft | null {
  const draft = readAll()[key]
  if (!draft) return null
  if (Date.now() - Date.parse(draft.savedAt) > MAX_AGE_MS) {
    clearResumeDraft(key)
    return null
  }
  if (!(draft.completedBlocks > 0)) return null
  return draft
}

/** Drop the draft for one session key (the session completed or restarted). */
export function clearResumeDraft(key: string): void {
  const all = readAll()
  if (!(key in all)) return
  delete all[key]
  writeAll(all)
}
