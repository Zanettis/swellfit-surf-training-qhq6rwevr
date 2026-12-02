// The Explore tab: the 5 supplemental program cards, program detail (in-tab)
// and the Breathwork tab with the three functional timers. Program completion
// is recorded to workout_history as a program session — never to coachState
// (binding user decision: slots, streak, week and level stay untouched).
// The recording itself lives in ProgramPlayerRunner, which owns the Player.

import { useEffect, useState } from 'react'
import { ChevronLeft, Clock, Dumbbell, Waves, Wind } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { PROGRAMS, getProgram } from '@/data/programs'
import type { Program } from '@/data/programs'
import { BREATH_PROTOCOLS, getBreathProtocol } from '@/data/breathwork'
import type { BreathProtocol } from '@/data/breathwork'
import ProgramDetail, { buildProgramPlayerSession } from '@/components/explore/ProgramDetail'
import ProgramPlayerRunner from '@/components/explore/ProgramPlayerRunner'
import BreathTimer from '@/components/explore/BreathTimer'
import { primeAudio } from '@/lib/sound'
import type { CoachSession } from '@/data/player-types'

type View =
  | { kind: 'catalog' }
  | { kind: 'program'; id: string }
  | { kind: 'breathwork' }
  | { kind: 'breath-timer'; id: string }

const ACCENT: Record<Program['accent'], string> = {
  teal: 'text-teal-300',
  sky: 'text-sky-300',
  amber: 'text-amber-300',
  rose: 'text-rose-300',
  violet: 'text-violet-300',
}

const LEVEL_LABEL: Record<Program['level'], string> = {
  all: 'All levels',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
}

/** Left column of the catalog: program name/focus + weeks/sessions. */
function ProgramCard({ program, onOpen }: { program: Program; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-3xl bg-card p-4 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Open ${program.name} — ${program.tagline}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold leading-tight tracking-tight text-foreground">
            {program.name}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{program.tagline}</p>
        </div>
        <Waves className={cn('h-5 w-5 shrink-0', ACCENT[program.accent])} aria-hidden />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge variant="secondary" className="gap-1 text-xs">
          <Clock className="h-3 w-3" />
          {program.weeks} weeks · {program.sessionsPerWeek}×/wk
        </Badge>
        <Badge variant="outline" className="text-xs">
          {LEVEL_LABEL[program.level]}
        </Badge>
        <Badge variant="outline" className="text-xs">
          {program.focusTags[0]}
        </Badge>
      </div>
    </button>
  )
}

function BreathCard({ protocol, onOpen }: { protocol: BreathProtocol; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-3xl bg-card p-4 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Start ${protocol.name} timer`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold leading-tight tracking-tight text-foreground">
            {protocol.name}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{protocol.tagline}</p>
        </div>
        <Wind className="h-5 w-5 shrink-0 text-teal-300" aria-hidden />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge variant="secondary" className="gap-1 text-xs">
          <Clock className="h-3 w-3" />~{protocol.minutes} min · {protocol.rounds} rounds
        </Badge>
      </div>
    </button>
  )
}

export default function Explore() {
  const [view, setView] = useState<View>({ kind: 'catalog' })
  // The CoachSession handed to the fullscreen Player, with the program tag it
  // will be recorded under in workout_history.day_id.
  const [activeRun, setActiveRun] = useState<{
    session: CoachSession
    tag: string
    start?: { exerciseIndex: number; setNumber: number; elapsedSeconds: number }
  } | null>(null)

  // Fullscreen Player: takes over the tab when a program session starts.
  useEffect(() => {
    if (!activeRun) return
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [activeRun])

  const activeProgram = view.kind === 'program' ? getProgram(view.id) : undefined
  const activeProtocol = view.kind === 'breath-timer' ? getBreathProtocol(view.id) : undefined

  if (activeRun) {
    return (
      <ProgramPlayerRunner
        session={activeRun.session}
        tag={activeRun.tag}
        start={activeRun.start}
        onExit={() => setActiveRun(null)}
      />
    )
  }

  if (view.kind === 'breath-timer' && activeProtocol) {
    return <BreathTimer protocol={activeProtocol} onExit={() => setView({ kind: 'breathwork' })} />
  }

  if (view.kind === 'program' && activeProgram) {
    return (
      <ProgramDetail
        program={activeProgram}
        onBack={() => setView({ kind: 'catalog' })}
        onStart={(ps, start) => {
          primeAudio()
          // Tag format: PROGRAM:<programId>:<sessionId> — free text in the
          // day_id column, so the history row is identifiable as a program
          // session without any schema change.
          setActiveRun({
            session: buildProgramPlayerSession(activeProgram, ps),
            tag: `PROGRAM:${activeProgram.id}:${ps.id}`,
            start,
          })
        }}
      />
    )
  }

  if (view.kind === 'breathwork') {
    return (
      <div className="flex flex-1 flex-col gap-4 px-5 pb-8 pt-6">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setView({ kind: 'catalog' })}
          className="-ml-2 w-fit text-muted-foreground"
          aria-label="Back to Explore"
        >
          <ChevronLeft className="h-4 w-4" />
          Explore
        </Button>
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Breathwork</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Guided protocols with a real timer — surf physiotherapy for the system that keeps you
            calm under the whitewater.
          </p>
        </header>
        <div className="flex flex-col gap-3">
          {BREATH_PROTOCOLS.map((p) => (
            <BreathCard
              key={p.id}
              protocol={p}
              onOpen={() => setView({ kind: 'breath-timer', id: p.id })}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col gap-5 px-5 pb-8 pt-6">
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Dumbbell className="h-5 w-5 text-teal-400" aria-hidden />
          <h1 className="text-2xl font-bold tracking-tight">Explore</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Adaptive Sports-Science Programming — supplemental blocks that stack on top of your weekly
          plan. They don't touch your slots or streak.
        </p>
        <div className="flex w-fit rounded-full bg-secondary p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected
            onClick={() => setView({ kind: 'catalog' })}
            className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
          >
            Programs
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={false}
            onClick={() => setView({ kind: 'breathwork' })}
            className="rounded-full px-3 py-1 text-xs font-semibold text-muted-foreground"
          >
            Breathwork
          </button>
        </div>
      </header>

      <div className="flex flex-col gap-3">
        {PROGRAMS.map((p) => (
          <ProgramCard
            key={p.id}
            program={p}
            onOpen={() => setView({ kind: 'program', id: p.id })}
          />
        ))}
      </div>
    </div>
  )
}
