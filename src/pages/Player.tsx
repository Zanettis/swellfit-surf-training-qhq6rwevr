// Full-screen guided workout player (Stage 2). Owns the engine hook, top bar
// with segmented progress + controls, work/rest stages, swap sheet and the
// "End Session Early?" confirmation. Bloco 1 additions: mid-session resume
// (draft saved on exit and on every completed set), pause-when-overlaid
// golden rule for the end-early dialog, and an honest completion summary
// (real completed counts, factual copy when the run was skipped through).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, SkipForward, Volume2, VolumeX, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { RefreshCw } from 'lucide-react'
import { SwapSheet } from '@/components/player/SwapSheet'
import { PlayerStage } from '@/components/player/PlayerStage'
import { RestOverlay } from '@/components/player/RestOverlay'
import { TermInfo } from '@/components/glossary/TermInfo'
import { useEducatorPause } from '@/hooks/use-educator-pause'
import { RepLogSheet } from '@/components/player/RepLogSheet'
import { useWorkoutEngine } from '@/hooks/use-workout-engine'
import { useRepLogging, type SessionRepLogs } from '@/hooks/use-rep-logging'
import { loadRepHistory, type RepLogEntry } from '@/lib/storage'
import { saveResumeDraft, clearResumeDraft } from '@/lib/session-resume'
import { cn } from '@/lib/utils'
import type { CoachSession, PhaseName } from '@/data/player-types'
import { PHASE_LABELS } from '@/data/player-types'

/**
 * Count what the session REALLY did, from the engine position and the rep
 * logs written when each set happened — NOT the planned session. Drives the
 * "End Session Early?" copy and the completion summary.
 */
function countCompleted(
  exerciseIndex: number,
  setNumber: number,
  phase: 'work' | 'rest' | 'done',
  sessionLogs: SessionRepLogs,
  exercises: { id: string; sets: number; type: string }[],
): { sets: number; exercises: number } {
  // Sets completed: everything strictly before the engine cursor (works for
  // timed sets too — goNext/completeSet moved the cursor), plus the set that
  // just logged reps when its sheet is open.
  const setsBefore =
    exercises.slice(0, exerciseIndex).reduce((a, e) => a + e.sets, 0) +
    (phase === 'done' ? 0 : setNumber - 1)
  // Rep logs only exist for loggable sets, so reconcile: the honest count is
  // the higher of the cursor-derived count and the logged-set count (the
  // cursor advances on timed sets that never log).
  const loggedDistinct = new Set(sessionLogs.map((l) => `${l.exerciseId}|${l.setIndex}`)).size
  const sets = Math.max(setsBefore, loggedDistinct)
  // Exercises: an exercise is complete when its LAST set is behind the cursor.
  let exerciseCount = 0
  let cursor = 0
  for (const e of exercises) {
    if (phase === 'done' || cursor + e.sets <= setsBefore) exerciseCount++
    cursor += e.sets
  }
  return { sets, exercises: exerciseCount }
}

interface PlayerProps {
  session: CoachSession | null
  /** Which exercise (0-based) the session should open on. */
  startIndex?: number
  /** 1-based set to open on (resume drafts). */
  startSet?: number
  /** Training seconds already banked by an interrupted earlier run. */
  startElapsedSeconds?: number
  /** Stable identity for the resume draft ('S1'.. / 'PROGRAM:x:y'). */
  sessionKey?: string
  /** True once the parent has actually recorded the finished session —
      clears the resume draft so the card goes back to a fresh Start. */
  completed?: boolean
  onExit: () => void
  onComplete: (summary: {
    elapsedSeconds: number
    exerciseCount: number
    setCount: number
    /** Reps logged THIS session, in memory — the history row's volume source. */
    sessionRepLogs: SessionRepLogs
  }) => void
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function Player({
  session,
  startIndex,
  startSet,
  startElapsedSeconds = 0,
  sessionKey,
  completed = false,
  onExit,
  onComplete,
}: PlayerProps) {
  const [soundOn, setSoundOn] = useState(true)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [swapOpen, setSwapOpen] = useState(false)
  const swapWasRunningRef = useRef(false)
  const confirmWasRunningRef = useRef(false)
  // Live rep logs of THIS run — kept in a ref so handleSetComplete (below)
  // can persist the resume draft with the freshest list without waiting for
  // the confirm flow to bubble it up through state.
  const sessionLogsRef = useRef<SessionRepLogs>([])

  const engine = useWorkoutEngine(
    session ?? {
      title: '',
      description: '',
      durationMin: 0,
      equipmentTag: '',
      focusTags: [],
      exercises: [],
    },
    {
      soundOn,
      startIndex,
      startSet,
      startElapsedSeconds,
      onFinish: () => {
        // ONLY onComplete here: it switches the Coach to the check-in screen,
        // which is where the session is recorded (history + streak). Calling
        // onExit() too overwrote screen='checkin' with screen='coach' in the
        // same batched tick, so the check-in — and with it the whole
        // workout-history write — never happened. onExit stays for the
        // "End Session Early" path, which is its real job.
        const logs = repLogRef.current?.takeSessionLogs() ?? []
        const counts = countCompleted(
          engineRef.current.exerciseIndex,
          engineRef.current.setNumber,
          'done',
          logs,
          engineRef.current.session.exercises,
        )
        onComplete({
          elapsedSeconds: engineRef.current?.elapsedSeconds ?? 0,
          exerciseCount: counts.exercises,
          setCount: counts.sets,
          sessionRepLogs: logs,
        })
      },
    },
  )
  const engineRef = useRef(engine)
  engineRef.current = engine

  // Golden rule: any educator (glossary sheet, exercise accordion) opened during
  // a live workout pauses the engine; closing it resumes the clock.
  const educatorPause = useEducatorPause(engine)

  // Rep-set logging: pause the engine while the sheet is up, persist the
  // confirmed reps, resume the count-up where it was on cancel.
  const repLog = useRepLogging({
    pause: engine.pause,
    resume: engine.resume,
  })
  const repLogRef = useRef(repLog)
  repLogRef.current = repLog

  // Alias AFTER the early-return guard below, for the stage JSX.
  const current = engine.current

  // Last logged value for THIS exercise + set, for the sheet's comparison hint.
  // Memoized: the count-up re-renders ~10x/s and this reads localStorage.
  const lastTime: RepLogEntry | null = useMemo(
    () =>
      current && current.type === 'reps' && !repLog.sheetOpen
        ? (loadRepHistory(current.id, engine.setNumber - 1)[0] ?? null)
        : null,
    [current, engine.setNumber, repLog.sheetOpen],
  )

  // "Set Complete": MAIN-block rep sets open the log sheet first (the Coach
  // rule lives on the exercise itself — warmup/decompression never ask for
  // reps and advance straight through); timed sets advance.
  const handleSetComplete = useCallback(() => {
    const eng = engineRef.current
    const ex = eng.current
    if (ex && ex.type === 'reps' && ex.canLogReps === true) {
      repLog.openRepLog(ex, eng.setNumber - 1, eng.blockElapsed)
      return
    }
    eng.completeSet()
  }, [engineRef, repLog])

  // Confirmed reps END the set: completeSet → advance. On the last set of the
  // last exercise the engine itself moves to phase 'done' (→ onFinish/check-in),
  // so no special case is needed here.
  const handleRepLogConfirm = useCallback(
    (reps: number) => {
      repLog.confirmReps(reps)
      engineRef.current.completeSet()
    },
    [engineRef, repLog],
  )

  // Persist the mid-session draft so the next entry into this session offers
  // "Continue Workout" (Coach slot AND Explore program both pass sessionKey).
  const handleExit = useCallback(() => {
    confirmWasRunningRef.current = false // ending: never resume on close
    setConfirmOpen(false)
    const eng = engineRef.current
    if (sessionKey) {
      const counts = countCompleted(
        eng.exerciseIndex,
        eng.setNumber,
        eng.phase,
        sessionLogsRef.current,
        eng.session.exercises,
      )
      saveResumeDraft({
        key: sessionKey,
        title: eng.session.title,
        exerciseIndex: eng.exerciseIndex,
        setNumber: eng.setNumber,
        elapsedSeconds: eng.elapsedSeconds,
        completedBlocks: counts.sets,
        totalBlocks: eng.session.exercises.reduce((a, e) => a + e.sets, 0),
        savedAt: new Date().toISOString(),
      })
    }
    onExit()
  }, [onExit, sessionKey])

  // Save the draft after EVERY completed set too — a tab killed without the
  // exit dialog still resumes (the exit path above covers the polite case).
  useEffect(() => {
    if (!sessionKey) return
    const eng = engineRef.current
    if (eng.phase === 'done') return
    if (eng.exerciseIndex === 0 && eng.setNumber === 1) return
    const counts = countCompleted(
      eng.exerciseIndex,
      eng.setNumber,
      eng.phase,
      sessionLogsRef.current,
      eng.session.exercises,
    )
    saveResumeDraft({
      key: sessionKey,
      title: eng.session.title,
      exerciseIndex: eng.exerciseIndex,
      setNumber: eng.setNumber,
      elapsedSeconds: eng.elapsedSeconds,
      completedBlocks: counts.sets,
      totalBlocks: eng.session.exercises.reduce((a, e) => a + e.sets, 0),
      savedAt: new Date().toISOString(),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, engine.exerciseIndex, engine.setNumber, engine.phase])

  // Real completion (the check-in flow fired): the draft is obsolete — if it
  // survived, the next entry into this slot would offer "Continue Workout"
  // for a session that is already logged as done.
  useEffect(() => {
    if (!sessionKey) return
    if (!completed) return
    clearResumeDraft(sessionKey)
  }, [sessionKey, completed])

  // Golden rule: nothing overlays a running timer. The "End Session Early?"
  // dialog must pause the engine while it's up, exactly like the swap sheet —
  // the countdown used to keep draining behind it.
  useEffect(() => {
    if (!confirmOpen) return
    if (engine.phase === 'done') return
    confirmWasRunningRef.current = engine.running
    if (engine.running) engine.toggleRunning()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmOpen])

  // Resume on close, only if the run was live before the dialog opened and
  // the user did NOT choose to end the session (handleExit closed the dialog
  // first — keep the pause in that case, the Player is unmounting anyway).
  // handleExit clears confirmWasRunningRef BEFORE closing, so the "Keep
  // Training" path (and Escape, which lands here too) is the only one that
  // resumes the clock — the End Session path just unmounts the Player.
  const closeConfirm = useCallback(
    (open: boolean) => {
      setConfirmOpen(open)
      if (!open && confirmWasRunningRef.current) engine.toggleRunning()
      confirmWasRunningRef.current = false
    },
    [engine],
  )

  const openSwap = useCallback(() => {
    if (engine.phase !== 'done') {
      swapWasRunningRef.current = engine.running
      engine.toggleRunning() // pause; resume happens on close if it was running
    }
    setSwapOpen(true)
  }, [engine])

  const closeSwap = useCallback(
    (open: boolean) => {
      setSwapOpen(open)
      if (!open && swapWasRunningRef.current) engine.toggleRunning()
      if (!open) swapWasRunningRef.current = false
    },
    [engine],
  )

  const blocks = useMemo(
    () => engine.session.exercises.map((e) => e.sets),
    [engine.session.exercises],
  )

  // ── Phase indicator: Warmup → Main → Decompression ─────────────────────────
  const phases: PhaseName[] = useMemo(() => {
    const seen: PhaseName[] = []
    for (const e of engine.session.exercises) {
      const p = e.phase ?? 'main'
      if (!seen.includes(p)) seen.push(p)
    }
    return seen
  }, [engine.session.exercises])

  const currentPhase: PhaseName | null = phases.length > 1 ? (current?.phase ?? 'main') : null

  /** Is the exercise AFTER the one now resting the first of the Main block? */
  const restEntersMain = useMemo(() => {
    if (engine.phase !== 'rest') return false
    const nextIdx = engine.exerciseIndex + 1
    if (nextIdx >= engine.session.exercises.length) return false
    const before = engine.session.exercises[engine.exerciseIndex]
    const after = engine.session.exercises[nextIdx]
    return (before.phase ?? 'main') !== 'main' && after.phase === 'main'
  }, [engine.phase, engine.exerciseIndex, engine.session.exercises])

  const currentBlockIndex = useMemo(() => {
    let i = 0
    for (let k = 0; k < engine.exerciseIndex; k++) i += blocks[k]
    return i + engine.setNumber - 1
  }, [blocks, engine.exerciseIndex, engine.setNumber])

  const totalBlocks = useMemo(() => blocks.reduce((a, b) => a + b, 0), [blocks])

  const resting = engine.phase === 'rest'
  if (!session || !current) return null

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex h-dvh flex-col bg-[#090C10] text-white',
        'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300',
      )}
      role="region"
      aria-label="Guided workout player"
    >
      {/* ── Top progress bar ─────────────────────────────────────────── */}
      <div className="flex h-1.5 w-full gap-1 px-3 pt-3">
        {blocks.map((setCount, idx) =>
          Array.from({ length: setCount }, (_, s) => {
            const isDone =
              idx < engine.exerciseIndex ||
              (idx === engine.exerciseIndex && s < engine.setNumber - 1) ||
              engine.phase === 'done'
            const isCurrent =
              idx === engine.exerciseIndex && s === engine.setNumber - 1 && engine.phase !== 'done'
            return (
              <span
                key={`${idx}-${s}`}
                className={cn(
                  'h-full flex-1 rounded-full',
                  isDone ? 'bg-[#00D1B2]' : isCurrent ? 'bg-[#00D1B2]/50' : 'bg-white/10',
                )}
              />
            )
          }),
        )}
      </div>

      {/* ── Top controls row ─────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 pt-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="End session early"
          onClick={() => setConfirmOpen(true)} // the open effect pauses the engine
          className="h-10 w-10 rounded-full text-white/60 hover:bg-[#1E2633] hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </Button>
        <div className="flex flex-col items-center gap-1">
          {currentPhase && (
            <p
              className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#00D1B2]"
              aria-label={`Current phase: ${PHASE_LABELS[currentPhase]}`}
            >
              {phases.map((p, i) => (
                <span key={p} className="flex items-center gap-1.5">
                  {i > 0 && (
                    <span aria-hidden="true" className="text-white/25">
                      →
                    </span>
                  )}
                  <span className={cn(p === currentPhase ? 'text-[#00D1B2]' : 'text-white/30')}>
                    {p === 'warmup' ? 'Warmup' : p === 'main' ? 'Main' : 'Decompression'}
                  </span>
                </span>
              ))}
              {/* Glossary (i): explains the phase; pauses the clock while open */}
              <TermInfo term={currentPhase} onOpenChange={educatorPause} />
            </p>
          )}
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/50 tabular-nums">
            Exercise {engine.exerciseIndex + 1} of {engine.exerciseCount} · Set {engine.setNumber}/
            {current.sets}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={soundOn ? 'Mute sound cues' : 'Unmute sound cues'}
            aria-pressed={soundOn}
            onClick={() => setSoundOn((v) => !v)}
            className="h-10 w-10 rounded-full text-white/60 hover:bg-[#1E2633] hover:text-white"
          >
            {soundOn ? (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-5 w-5" aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Swap exercise"
            onClick={openSwap}
            className="h-10 w-10 rounded-full text-white/60 hover:bg-[#1E2633] hover:text-white"
          >
            <RefreshCw className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* ── Work stage ───────────────────────────────────────────────── */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-5">
        {resting ? (
          <RestOverlay
            remaining={engine.remaining}
            next={engine.next}
            entersMain={restEntersMain}
            onAddRest={() => engine.addRest(15)}
            onSkipRest={engine.skipRest}
            onDetailOpenChange={educatorPause}
            onSwap={() => {
              if (engine.next) openSwap()
            }}
          />
        ) : (
          <>
            <h2 className="text-center text-2xl font-bold tracking-tight">{current.name}</h2>
            <p className="mt-1 line-clamp-2 text-center text-sm text-white/50">{current.surfCue}</p>
            <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-white/50">
              {current.type === 'time' ? 'Timed set' : 'Rep-based set'}
              <TermInfo
                term={current.type === 'time' ? 'timed' : 'reps'}
                onOpenChange={educatorPause}
              />
            </p>

            {/* shrink-0: the media box keeps its size instead of being crushed
                or pushed off-viewport by the tall timer + buttons below */}
            <div className="mt-4 w-full max-w-md shrink-0">
              <PlayerStage exercise={current} phase={engine.phase} />
            </div>

            {/* Logged feedback pill: lives OUTSIDE the work/rest branch so it
               stays visible on the rest screen right after Save Reps. */}
            {repLog.feedback && (
              <p
                role="status"
                className="mt-4 shrink-0 rounded-full border border-[#00D1B2]/40 bg-[#00D1B2]/10 px-4 py-2 text-center text-sm font-medium tabular-nums text-[#00D1B2]"
              >
                {repLog.feedback.exerciseName} · Set {repLog.feedback.setNumber}:{' '}
                {repLog.feedback.reps} reps
                {repLog.feedback.delta === null
                  ? ''
                  : repLog.feedback.delta >= 0
                    ? ` (+${repLog.feedback.delta} vs last time)`
                    : ` (${repLog.feedback.delta} vs last time)`}
              </p>
            )}
            <div className="mt-5 flex min-h-0 flex-col items-center">
              {current.type === 'time' ? (
                <>
                  <p
                    aria-live="off"
                    className="text-6xl font-bold tabular-nums tracking-tight sm:text-7xl"
                  >
                    {formatClock(engine.remaining)}
                  </p>
                  <div
                    role="progressbar"
                    aria-label="Time left in this set"
                    aria-valuemin={0}
                    aria-valuemax={engine.total}
                    aria-valuenow={engine.remaining}
                    className="mt-3 h-1.5 w-48 overflow-hidden rounded-full bg-white/10 sm:w-56"
                  >
                    <div
                      className="h-full rounded-full bg-[#00D1B2] motion-safe:transition-[width] motion-safe:duration-100 motion-safe:ease-linear"
                      style={{
                        width: `${Math.round(((engine.total - engine.remaining) / engine.total) * 100)}%`,
                      }}
                    />
                    {/* total is engine.total; width drives the teal fill */}
                  </div>
                </>
              ) : (
                <>
                  {/* Count-up clock: runs while the set is live so the timer
                      guides/challenges the user to hit the target inside it.
                      Pauses/resumes with the engine's Play/Pause control. */}
                  <p
                    aria-live="off"
                    className="text-3xl font-semibold tabular-nums tracking-tight text-[#00D1B2] sm:text-4xl"
                  >
                    {formatClock(engine.blockElapsed)}
                    <span className="ml-2 align-middle text-xs font-medium uppercase tracking-widest text-white/40">
                      elapsed
                    </span>
                  </p>
                  <p
                    aria-live="off"
                    className="text-6xl font-bold tabular-nums tracking-tight sm:text-7xl"
                  >
                    {current.reps ?? 0}
                    <span className="ml-2 align-middle text-base font-medium uppercase tracking-widest text-white/50">
                      reps
                    </span>
                    {current.perSide && (
                      <span className="ml-1 align-middle text-base font-medium uppercase tracking-widest text-white/50">
                        / side
                      </span>
                    )}
                  </p>
                  <Button
                    type="button"
                    size="lg"
                    className="mt-5 h-12 w-full max-w-xs rounded-full bg-[#00D1B2] text-base font-semibold text-[#090C10] hover:bg-[#00D1B2]/90"
                    onClick={handleSetComplete}
                  >
                    Set Complete
                  </Button>
                  {lastTime && (
                    <p className="mt-3 text-xs font-medium uppercase tracking-wide text-white/40 tabular-nums">
                      Last time: {lastTime.reps} reps
                    </p>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Sweaty-hands bottom control bar ──────────────────────────── */}
      <div className="flex shrink-0 items-center justify-center gap-8 pb-8 pt-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={
            engine.setNumber > 1
              ? `Restart as set ${engine.setNumber - 1}`
              : engine.nextExercise
                ? `Back to ${engine.prevTargetLabel}`
                : 'No previous exercise'
          }
          disabled={engine.setNumber === 1 && engine.exerciseIndex === 0}
          onClick={engine.goPrev}
          className="h-14 w-14 rounded-full border-[#1E2633] bg-[#131820] text-white/80 hover:bg-[#1E2633] hover:text-white disabled:opacity-40"
        >
          {/* lucide has no dedicated prev icon; SkipForward works mirrored */}
          <SkipForward className="h-5 w-5 rotate-180" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          size="icon"
          aria-label={engine.running ? 'Pause' : 'Resume'}
          onClick={engine.toggleRunning}
          className="h-20 w-20 rounded-full bg-[#00D1B2] text-[#090C10] hover:bg-[#00D1B2]/90"
        >
          {engine.running ? (
            <Pause className="h-8 w-8" aria-hidden="true" />
          ) : (
            <Play className="h-8 w-8" aria-hidden="true" />
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={
            engine.nextExercise ? `Skip to ${engine.nextExercise.name}` : 'Finish session'
          }
          onClick={engine.goNext}
          className="h-14 w-14 rounded-full border-[#1E2633] bg-[#131820] text-white/80 hover:bg-[#1E2633] hover:text-white"
        >
          <SkipForward className="h-5 w-5" aria-hidden="true" />
        </Button>
      </div>

      {/* ── End early confirmation ───────────────────────────────────── */}
      <Dialog open={confirmOpen} onOpenChange={closeConfirm}>
        <DialogContent className="rounded-2xl border-[#1E2633] bg-[#131820] text-white sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>End Session Early?</DialogTitle>
            <DialogDescription className="text-white/60">
              You're{' '}
              {Math.round(
                ((currentBlockIndex + (resting ? 0 : 1)) / Math.max(1, totalBlocks)) * 100,
              )}
              % through. Your progress is saved — you can continue this workout later.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button
              type="button"
              className="w-full rounded-full bg-[#00D1B2] font-semibold text-[#090C10] hover:bg-[#00D1B2]/90"
              onClick={handleExit}
            >
              Save &amp; End Session
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full rounded-full border-[#1E2633] bg-transparent text-white hover:bg-[#1E2633] hover:text-white"
              onClick={() => closeConfirm(false)}
            >
              Keep Training
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Rep log sheet ──────────────────────────────────────────────── */}
      <RepLogSheet
        exerciseName={current.name}
        setNumber={engine.setNumber}
        targetReps={current.reps ?? 0}
        lastTime={lastTime}
        open={repLog.sheetOpen}
        initialReps={current.reps ?? 0}
        onConfirm={handleRepLogConfirm}
        onCancel={repLog.cancelRepLog}
      />

      {/* ── Swap sheet ───────────────────────────────────────────────── */}
      <SwapSheet
        exercise={resting ? (engine.next ?? current) : current}
        open={swapOpen}
        onOpenChange={closeSwap}
        onSwap={(replacement) => {
          const idx = resting
            ? engine.setNumber >= (engine.current?.sets ?? 1)
              ? engine.exerciseIndex + 1
              : engine.exerciseIndex
            : engine.exerciseIndex
          // A swapped-in alternative has no phase/canLogReps of its own —
          // inherit them from the exercise it replaces.
          engine.swapExercise(idx, {
            ...replacement,
            phase: current?.phase,
            canLogReps: current?.canLogReps,
          })
          setSwapOpen(false)
          if (swapWasRunningRef.current) engine.toggleRunning()
          swapWasRunningRef.current = false
        }}
      />
    </div>
  )
}

export default Player
