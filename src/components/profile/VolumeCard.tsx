// Progress · VolumeCard — the accumulated-volume metric the user can tap for a
// playful surf comparison. The teal accent stays as the completion/feedback
// color; the card surfaces use the graphite hierarchy (background → card →
// secondary), the palette is untouched.

import { useState } from 'react'
import { Waves } from 'lucide-react'
import { cn } from '@/lib/utils'
import { surfComparisons } from '@/lib/profile-progress'

interface Props {
  /** Total accumulated reps (workout_history volume, all time). */
  volume: number
  /** Sessions completed all time. */
  sessions: number
}

function formatVolume(v: number): string {
  return v.toLocaleString('en-US')
}

export default function VolumeCard({ volume, sessions }: Props) {
  // Tap → rotate through the surf comparisons. Starts collapsed on the first.
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)

  const comparisons = surfComparisons(volume)
  const comparison = comparisons[index] ?? comparisons[0]

  const count = Math.max(0, Math.floor(comparison.times))
  const oneLine =
    comparison.times >= 1
      ? `That's about ${count}× ${comparison.activity}`
      : 'Not enough volume yet — a few sessions will change that.'

  return (
    <section
      aria-labelledby="volume-heading"
      className="rounded-3xl border border-border bg-card p-5"
    >
      <h2
        id="volume-heading"
        className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
      >
        Total Volume Lifted
      </h2>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mt-3 flex w-full flex-col rounded-2xl bg-secondary/60 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        aria-label={
          volume > 0
            ? `Total volume ${formatVolume(volume)} reps. Tap for a surf comparison.`
            : 'Total volume — no sessions yet.'
        }
      >
        <span className="flex items-baseline gap-2">
          <span className="text-4xl font-bold tracking-tight text-foreground">
            {formatVolume(volume)}
          </span>
          <span className="text-sm font-medium text-muted-foreground">reps</span>
        </span>
        <span className="mt-1 text-xs text-muted-foreground">
          {sessions} {sessions === 1 ? 'session' : 'sessions'} · all time
        </span>

        <span
          className={cn(
            'mt-3 inline-flex min-h-8 w-fit items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium',
            'bg-primary/10 text-primary',
          )}
        >
          <Waves className="h-4 w-4 shrink-0" aria-hidden />
          {volume > 0
            ? open
              ? oneLine
              : 'Tap to translate to surf'
            : 'Start a workout to fill this'}
        </span>
      </button>

      {volume > 0 && open && (
        <p className="mt-3 rounded-2xl bg-background p-4 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{oneLine}</span>
          <br />
          {comparison.caption}
          <button
            type="button"
            className="mt-2 -ml-2 block h-8 text-xs font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            onClick={() => setIndex((i) => (i + 1) % comparisons.length)}
          >
            Show another
          </button>
        </p>
      )}
      {volume === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          Your volume grows every time you log a set in the Player. Finish any session and this
          number starts telling stories.
        </p>
      )}
    </section>
  )
}
