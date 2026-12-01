// High-contrast rest state: big countdown, a floating +15s bar as the primary
// action (stacks per tap — the user's explicit call), Skip Rest as the
// secondary control, and an "UP NEXT" preview card with a quick swap button.
// Pause/Play stays on the bottom control bar, secondary to the +15s action.
// "Exercise details" expands the upcoming exercise in place; opening it pauses
// the rest clock (golden rule: no educator over a running timer).

import { useEffect, useState } from 'react'
import { ChevronDown, RefreshCw } from 'lucide-react'

import { ExerciseDetailPanel } from '@/components/exercise/ExerciseDetailPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { PlayerExercise } from '@/data/player-types'
import { cn } from '@/lib/utils'

interface RestOverlayProps {
  remaining: number
  total?: number
  next?: PlayerExercise
  /** The next block after this rest is the Main Conditioning block. */
  entersMain?: boolean
  onAddRest: () => void
  onSkipRest: () => void
  onSwap: () => void
  /** Pause/resume bridge for the expanded exercise details. */
  onDetailOpenChange?: (open: boolean) => void
}

export function RestOverlay({
  remaining,
  next,
  entersMain,
  onAddRest,
  onSkipRest,
  onSwap,
  onDetailOpenChange,
}: RestOverlayProps) {
  const [detailOpen, setDetailOpen] = useState(false)

  // Report open/close to the player; cleanup also covers unmount (rest ended
  // while the details were open), so the clock is never left paused.
  useEffect(() => {
    if (!detailOpen) return
    onDetailOpenChange?.(true)
    return () => onDetailOpenChange?.(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailOpen])

  return (
    <div className="flex w-full max-w-md flex-col items-center overflow-y-auto max-h-full motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
      <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-white/40">Rest</p>
      {entersMain && (
        <p
          role="status"
          className="mt-3 rounded-full border border-[#00D1B2]/40 bg-[#00D1B2]/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#00D1B2]"
        >
          Entering Main Block
        </p>
      )}
      <p className="mt-3 text-8xl font-bold tabular-nums tracking-tight">
        {String(Math.floor(remaining / 60)).padStart(2, '0')}:
        {String(remaining % 60).padStart(2, '0')}
      </p>

      {/* ── Floating +15s bar: the primary rest action ─────────────────── */}
      <button
        type="button"
        onClick={onAddRest}
        className="mt-6 flex h-14 w-full max-w-xs items-center justify-center gap-2 rounded-full bg-[#00D1B2] text-lg font-semibold text-[#090C10] shadow-[0_8px_30px_rgba(0,209,178,0.35)] hover:bg-[#00D1B2]/90 motion-safe:active:scale-[0.98]"
      >
        +15s
      </button>

      <div className="mt-3 flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          className="rounded-full border-[#1E2633] bg-transparent text-sm font-medium text-white/80 hover:bg-[#1E2633] hover:text-white"
          onClick={onSkipRest}
        >
          Skip Rest
        </Button>
        {next && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Swap upcoming exercise"
            onClick={onSwap}
            className="h-10 w-10 rounded-full border-[#1E2633] bg-transparent text-white/70 hover:bg-[#1E2633] hover:text-white"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      {next && (
        <div className="mt-10 w-full rounded-3xl border border-[#1E2633] bg-[#131820] p-5 text-left">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#00D1B2]">
            Up Next
          </p>
          <p className="mt-2 text-lg font-bold text-white">{next.name}</p>
          <p className="mt-1 text-sm text-white/50">
            {next.type === 'time'
              ? `${next.durationSeconds ?? 45}s`
              : `${next.reps ?? 0} reps${next.perSide ? ' / side' : ''}`}
            {' · '}
            {next.sets > 1 ? `Set 1 of ${next.sets}` : 'Single set'}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {next.alternativeTags.map((tag) => (
              <Badge
                key={tag}
                variant="outline"
                className="border-[#1E2633] text-[10px] tracking-wide text-white/60"
              >
                {tag}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {next && (
        <div className="mt-3 w-full">
          <button
            type="button"
            aria-expanded={detailOpen}
            aria-controls="rest-next-details"
            onClick={() => setDetailOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-2xl border border-[#1E2633] bg-[#131820] px-5 py-3 text-left text-sm font-semibold text-white/80 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D1B2]"
          >
            <span>{detailOpen ? 'Hide exercise details' : 'Exercise details'}</span>
            <ChevronDown
              className={cn(
                'h-4 w-4 text-white/60 motion-safe:transition-transform',
                detailOpen && 'rotate-180',
              )}
              aria-hidden="true"
            />
          </button>
          {detailOpen && (
            <div className="mt-3">
              <ExerciseDetailPanel
                id="rest-next-details"
                name={next.name}
                type={next.type}
                dose={next.dose}
                surfCue={next.surfCue}
                formTips={next.formTips}
                videoUrl={next.videoUrl}
                onEducatorOpenChange={onDetailOpenChange}
              />
            </div>
          )}
        </div>
      )}
      {!next && (
        <p className="mt-10 text-sm text-white/40">
          Last set done — nothing left but the check-in.
        </p>
      )}
    </div>
  )
}
