// Expandable exercise detail: short description, prescribed dose, execution tips,
// target muscles and a reserved video slot (tutorial footage is not produced yet,
// so the slot shows a placeholder instead of a broken <video>).

import { TermInfo } from '@/components/glossary/TermInfo'
import { Badge } from '@/components/ui/badge'
import type { ExerciseType } from '@/data/player-types'
import { targetMusclesOf } from '@/lib/exercise-info'

export interface ExerciseDetailPanelProps {
  id?: string
  name: string
  type: ExerciseType
  dose: string
  surfCue?: string
  formTips?: string[]
  /** Tutorial footage. Undefined/placeholder today → the reserved slot renders instead. */
  videoUrl?: string
  onEducatorOpenChange?: (open: boolean) => void
}

export function ExerciseDetailPanel({
  id,
  name,
  type,
  dose,
  surfCue,
  formTips = [],
  videoUrl,
  onEducatorOpenChange,
}: ExerciseDetailPanelProps) {
  const muscles = targetMusclesOf(name)

  return (
    <div
      id={id}
      role="region"
      aria-label={`${name} details`}
      className="space-y-4 rounded-3xl border border-[#1E2633] bg-[#131820] p-4 text-left text-white"
    >
      {/* Video slot: real footage when videoUrl exists, reserved placeholder
          otherwise (never a broken <video> — no URL is live yet). */}
      {videoUrl ? (
        <video
          className="aspect-video w-full rounded-2xl border border-[#1E2633] bg-[#090C10] object-cover"
          src={videoUrl}
          autoPlay
          loop
          muted
          playsInline
        />
      ) : (
        <div className="flex aspect-video w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[#1E2633] bg-[#090C10]">
          <p className="text-xs font-medium tracking-wide text-white/40">Video tutorial</p>
          <p className="text-[11px] text-white/30">Coming soon</p>
        </div>
      )}

      <div className="flex items-center gap-2">
        <p className="text-sm text-white/80">
          <span className="text-white/50">Prescribed: </span>
          <span className="tabular-nums">{dose}</span>
        </p>
        <TermInfo term={type === 'time' ? 'timed' : 'reps'} onOpenChange={onEducatorOpenChange} />
      </div>

      {surfCue && <p className="text-sm leading-relaxed text-white/70">{surfCue}</p>}

      {formTips.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#00D1B2]">
            Execution tips
          </p>
          <ul className="mt-2 space-y-1.5">
            {formTips.map((tip) => (
              <li key={tip} className="flex gap-2 text-xs leading-relaxed text-white/70">
                <span
                  className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#00D1B2]"
                  aria-hidden="true"
                />
                {tip}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#00D1B2]">
          Target muscles
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {muscles.map((muscle) => (
            <Badge
              key={muscle}
              variant="outline"
              className="border-[#1E2633] text-[10px] tracking-wide text-white/60"
            >
              {muscle}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  )
}
