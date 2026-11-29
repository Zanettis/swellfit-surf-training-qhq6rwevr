// Program detail screen (inside the Explore tab, no route of its own):
// science-flavored overview, the session list with exercises (name, sets,
// reps/tempo, short description) and the entry point into the existing
// fullscreen Player. Program sessions are supplemental — the copy here never
// promises slot, streak or level impact.

import { CalendarDays, ChevronLeft, Dumbbell, Layers, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { getCatalogueExercise, EQUIPMENT_TAG } from '@/data/sessions'
import type { CoachSession, PlayerExercise, PhaseName } from '@/data/player-types'
import type { Program, ProgramSession } from '@/data/programs'

const LEVEL_LABEL: Record<Program['level'], string> = {
  all: 'All levels',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
}

/**
 * Builds a FULL CoachSession from a program session, resolving catalogue ids —
 * the Player's prop type is CoachSession, so the shape must be complete:
 * restSeconds per exercise, phase, canLogReps, description, equipmentTag.
 * Program sessions are single-block: everything is 'main' phase, and rep
 * logging follows the Coach rule (main blocks can log reps).
 */
export function buildProgramPlayerSession(program: Program, ps: ProgramSession): CoachSession {
  const exercises: PlayerExercise[] = ps.exercises.map((pe) => {
    const base = getCatalogueExercise(pe.exerciseId)
    if (!base) {
      throw new Error(`[programs] unknown exercise id: ${pe.exerciseId}`)
    }
    return {
      ...base,
      sets: pe.sets,
      phase: 'main' as PhaseName,
      canLogReps: base.type === 'reps',
      ...(pe.durationSeconds !== undefined ? { durationSeconds: pe.durationSeconds } : {}),
    }
  })
  return {
    title: `${program.name} · ${ps.title}`,
    description: ps.focus,
    durationMin: estimateDurationMin(ps),
    equipmentTag: EQUIPMENT_TAG.bodyweight,
    focusTags: program.focusTags,
    exercises,
  }
}

/** Rough play time (min): work + rest, rounded up — the Player header shows it. */
function estimateDurationMin(ps: ProgramSession): number {
  let seconds = 0
  for (const pe of ps.exercises) {
    const base = getCatalogueExercise(pe.exerciseId)
    const perSet = pe.durationSeconds ?? base?.durationSeconds ?? 40
    seconds += pe.sets * (perSet + ps.restSeconds)
  }
  return Math.max(5, Math.round(seconds / 60))
}

function formatPrescription(e: ProgramSession['exercises'][number]): string {
  if (e.durationSeconds !== undefined) return `${e.sets} × ${e.durationSeconds}s`
  return `${e.sets} sets`
}

interface Props {
  program: Program
  onBack: () => void
  onStart: (session: ProgramSession) => void
}

export default function ProgramDetail({ program, onBack, onStart }: Props) {
  return (
    <div className="flex flex-1 flex-col gap-6 px-5 pb-8 pt-6">
      <Button
        variant="ghost"
        size="sm"
        onClick={onBack}
        className="-ml-2 w-fit text-muted-foreground"
        aria-label="Back to Explore"
      >
        <ChevronLeft className="h-4 w-4" />
        Explore
      </Button>

      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{program.name}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{program.description}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Badge variant="secondary" className="gap-1">
            <CalendarDays className="h-3 w-3" />
            {program.weeks} weeks · {program.sessionsPerWeek}×/week
          </Badge>
          <Badge variant="secondary">{LEVEL_LABEL[program.level]}</Badge>
          {program.focusTags.map((t) => (
            <Badge key={t} variant="outline">
              {t}
            </Badge>
          ))}
        </div>
        <p className="pt-1 text-xs text-muted-foreground">
          Supplemental programming — sessions here don't count toward your weekly slots or streak.
        </p>
      </header>

      <div className="flex flex-col gap-4">
        {program.sessions.map((ps) => (
          <section
            key={ps.id}
            className="rounded-2xl border border-border bg-card p-4"
            aria-label={ps.title}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">{ps.title}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">{ps.focus}</p>
              </div>
              <Button
                size="sm"
                onClick={() => onStart(ps)}
                aria-label={`Start ${ps.title}`}
                className="shrink-0 bg-teal-400 text-black hover:bg-teal-300"
              >
                <Play className="h-4 w-4" />
                Start
              </Button>
            </div>

            <ul className="mt-3 flex flex-col divide-y divide-border/60">
              {ps.exercises.map((pe, i) => {
                const ex = getCatalogueExercise(pe.exerciseId)
                return (
                  <li key={`${pe.exerciseId}-${i}`} className="flex items-start gap-3 py-2.5">
                    <Layers className="mt-0.5 h-4 w-4 shrink-0 text-teal-400/80" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {ex?.name ?? pe.exerciseId}
                        <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                          {formatPrescription(pe)}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {pe.note}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <p className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
        <Dumbbell className="h-4 w-4 shrink-0" aria-hidden />
        Built from the same exercise library as your Coach plan.
      </p>
    </div>
  )
}
