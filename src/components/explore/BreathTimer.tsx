// The functional breathwork timer V1: walks the expanded phase list of a
// protocol with a wall-clock deadline (zero-drift, same pattern as the
// workout engine), a visible countdown, phase-specific beeps from the Web
// Audio API (no assets) and pause/resume/abort.
//
// It is deliberately NOT useWorkoutEngine: breathwork has no sets, no reps
// and no logging — a parallel state machine here is simpler than bending the
// rep engine around it.

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Pause, Play, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { beepCountdown, chimeComplete, chimeFinish } from '@/lib/sound'
import { BREATH_SAFETY_BANNER, expandProtocolPhases } from '@/data/breathwork'
import type { BreathPhase, BreathPhaseKind, BreathProtocol } from '@/data/breathwork'

const MS_PER_SEC = 1000

const PHASE_STYLE: Record<BreathPhaseKind, { ring: string; text: string; big: string }> = {
  breathe: { ring: 'border-border', text: 'text-foreground', big: 'text-foreground' },
  inhale: { ring: 'border-sky-400/60', text: 'text-sky-300', big: 'text-sky-300' },
  hold: { ring: 'border-teal-400', text: 'text-teal-300', big: 'text-teal-200' },
  exhale: { ring: 'border-sky-400/60', text: 'text-sky-300', big: 'text-sky-300' },
  recover: { ring: 'border-emerald-400/60', text: 'text-emerald-300', big: 'text-emerald-300' },
}

interface Props {
  protocol: BreathProtocol
  /** Call when the user aborts or finishes — Explore returns to the protocol list. */
  onExit: () => void
}

export default function BreathTimer({ protocol, onExit }: Props) {
  const phases = useRef<BreathPhase[]>(expandProtocolPhases(protocol))
  const [index, setIndex] = useState(0)
  const [running, setRunning] = useState(true)
  const [remaining, setRemaining] = useState(() => phases.current[0]?.seconds ?? 0)
  const [done, setDone] = useState(false)

  const deadlineRef = useRef(Date.now() + (phases.current[0]?.seconds ?? 0) * MS_PER_SEC)
  const spentRef = useRef(0) // frozen remainder of the current phase (pause)
  const lastLeftRef = useRef(phases.current[0]?.seconds ?? 0)
  const runningRef = useRef(true)
  runningRef.current = running

  // advance() lives in a callback that reads the phase list by ref; the tick
  // needs the CURRENT index without re-subscribing the interval each phase,
  // so it is mirrored here. Declared BEFORE the interval effect below, which
  // reads it (a TS block-scoped-before-declaration error otherwise).
  const indexRef = useRef(index)
  indexRef.current = index

  const advance = useCallback(() => {
    setIndex((i) => {
      const next = i + 1
      if (next >= phases.current.length) {
        setDone(true)
        setRunning(false)
        chimeFinish()
        return i
      }
      const ph = phases.current[next]
      deadlineRef.current = Date.now() + ph.seconds * MS_PER_SEC
      lastLeftRef.current = ph.seconds
      setRemaining(ph.seconds)
      chimeComplete()
      return next
    })
  }, [])

  // The single tick: derives the countdown from the deadline (zero drift),
  // fires 3-2-1 beeps on holds, advances exactly once per phase.
  useEffect(() => {
    if (!running || done) return
    const id = window.setInterval(() => {
      const leftMs = deadlineRef.current - Date.now()
      const leftSec = Math.max(0, Math.ceil(leftMs / MS_PER_SEC))
      const prev = lastLeftRef.current
      const phase = phases.current[indexRef.current]
      if (leftSec < prev && leftSec >= 1 && leftSec <= 3 && phase?.kind === 'hold') {
        beepCountdown(leftSec)
      }
      lastLeftRef.current = leftSec
      setRemaining(leftSec)
      if (leftMs <= 0) advance()
    }, 100)
    return () => window.clearInterval(id)
  }, [advance, running, done])

  const pause = () => {
    spentRef.current = Math.max(0, deadlineRef.current - Date.now())
    setRunning(false)
  }
  const resume = () => {
    deadlineRef.current = Date.now() + spentRef.current
    lastLeftRef.current = Math.ceil(spentRef.current / MS_PER_SEC)
    setRunning(true)
  }

  const phase = phases.current[index]
  const style = PHASE_STYLE[phase?.kind ?? 'breathe']
  const totalPhases = phases.current.length
  const roundOf = phase?.kind === 'hold' ? phase.label.match(/round (\d+)/)?.[1] : undefined

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

  if (done) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
        <p className="text-4xl font-bold text-teal-300">Session complete</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          Recover slowly, breathe free, and stand up only when you feel fully steady.
        </p>
        <Button onClick={onExit} className="bg-teal-400 text-black hover:bg-teal-300">
          Back to Breathwork
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col px-5 pb-8 pt-6">
      {/* Safety banner — required on every protocol screen, always visible. */}
      <div
        role="note"
        aria-label="Breathwork safety"
        className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>{BREATH_SAFETY_BANNER}</span>
      </div>

      <div className="mt-8 flex flex-1 flex-col items-center justify-center gap-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {protocol.name}
          {roundOf ? ` · Round ${roundOf}` : ''}
        </p>

        <div
          className={cn(
            'flex h-56 w-56 items-center justify-center rounded-full border-4 bg-card',
            style.ring,
            running ? 'motion-safe:animate-pulse-soft' : 'opacity-80',
          )}
        >
          <span className={cn('text-6xl font-bold tabular-nums', style.big)}>{fmt(remaining)}</span>
        </div>

        <p aria-live="polite" className={cn('text-xl font-semibold', style.text)}>
          {phase?.label ?? ''}
        </p>

        <p className="text-xs text-muted-foreground">
          Phase {index + 1} of {totalPhases}
        </p>
      </div>

      <div className="flex items-center justify-center gap-3 pt-6">
        <Button
          variant="outline"
          onClick={running ? pause : resume}
          className="min-w-28"
          aria-label={running ? 'Pause timer' : 'Resume timer'}
        >
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {running ? 'Pause' : 'Resume'}
        </Button>
        <Button variant="ghost" onClick={onExit} className="text-muted-foreground">
          <X className="h-4 w-4" />
          End
        </Button>
      </div>
    </div>
  )
}
