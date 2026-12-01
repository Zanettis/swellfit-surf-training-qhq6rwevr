import { useState } from 'react'
import { ChevronDown, Play } from 'lucide-react'
import type { Exercise, PlayerExercise } from '@/data/sessions'
import type { PhaseName } from '@/data/player-types'
import { PHASE_LABELS, SESSION_BLOCKS } from '@/data/player-types'
import { TermInfo } from '@/components/glossary/TermInfo'
import { ExerciseDetailPanel } from '@/components/exercise/ExerciseDetailPanel'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface SessionBreakdownProps {
  exercises: Exercise[]
  /** Present → each row expands in place; the expanded panel starts the player at that exercise. */
  onSelect?: (index: number) => void
}

/** Index of each exercise in the flat list, so onSelect stays position-based. */
function groupByPhase(exercises: PlayerExercise[]): {
  phase: PhaseName
  items: { exercise: PlayerExercise; index: number }[]
}[] {
  return SESSION_BLOCKS.map((block) => ({
    phase: block.phase,
    items: exercises
      .map((exercise, index) => ({ exercise, index }))
      .filter((item) => (item.exercise.phase ?? 'main') === block.phase),
  })).filter((group) => group.items.length > 0)
}

export function SessionBreakdown({ exercises, onSelect }: SessionBreakdownProps) {
  // Surf routines and flat-day sessions have no phase field — the whole list
  // falls into one ungrouped list (main) below.
  const hasPhases = exercises.some((e) => 'phase' in e && e.phase)
  const groups = hasPhases ? groupByPhase(exercises as PlayerExercise[]) : null
  // One accordion open at a time; expanding happens in place, no navigation.
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  const thumb = (
    // 16:9 placeholder for the execution video
    <div
      className="relative flex aspect-video w-28 shrink-0 items-center justify-center rounded-xl bg-card"
      aria-hidden="true"
    >
      <Play className="h-4 w-4 fill-muted-foreground text-muted-foreground" />
    </div>
  )

  const renderRow = (exercise: PlayerExercise | Exercise, index: number) => {
    const text = (
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <p className="truncate font-semibold text-foreground">{exercise.name}</p>
        <p className="text-sm tabular-nums text-muted-foreground">{exercise.dose}</p>
      </div>
    )

    if (!onSelect) {
      return (
        <li key={exercise.id} className="flex items-center gap-4">
          {thumb}
          {text}
        </li>
      )
    }

    const isOpen = openIndex === index
    const panelId = `exercise-panel-${index}`
    const detail = 'formTips' in exercise ? exercise : null

    return (
      <li key={exercise.id} className="flex flex-col gap-3">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setOpenIndex(isOpen ? null : index)}
          className="flex w-full items-center gap-4 rounded-xl p-1 text-left transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {thumb}
          {text}
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-muted-foreground motion-safe:transition-transform',
              isOpen && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>

        {isOpen && (
          <div className="flex flex-col gap-3 pb-1">
            <ExerciseDetailPanel
              id={panelId}
              name={exercise.name}
              type={exercise.type}
              dose={exercise.dose}
              surfCue={detail?.surfCue}
              formTips={detail?.formTips}
              videoUrl={detail?.videoUrl}
            />
            <Button type="button" onClick={() => onSelect(index)} className="w-full rounded-full">
              Start session from {exercise.name}
            </Button>
          </div>
        )}
      </li>
    )
  }

  return (
    <section aria-labelledby="session-breakdown-title" className="flex flex-col gap-4">
      <h2
        id="session-breakdown-title"
        className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground"
      >
        Session breakdown ({exercises.length} exercises)
      </h2>

      {groups ? (
        groups.map((group) => (
          <div key={group.phase} className="flex flex-col gap-2.5">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">
              {PHASE_LABELS[group.phase]}
              <TermInfo term={group.phase} />
              <span className="h-px flex-1 bg-border" aria-hidden="true" />
              <span className="tabular-nums text-muted-foreground/70">{group.items.length}</span>
            </p>
            <ul className="flex flex-col gap-3">
              {group.items.map((item) => renderRow(item.exercise, item.index))}
            </ul>
          </div>
        ))
      ) : (
        <ul className="flex flex-col gap-3">
          {exercises.map((exercise, index) => renderRow(exercise, index))}
        </ul>
      )}
    </section>
  )
}

export default SessionBreakdown
