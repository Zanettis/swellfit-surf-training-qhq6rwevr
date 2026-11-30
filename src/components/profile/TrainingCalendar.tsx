// Training calendar (7D / 30D toggle): one grid of real workout_history dates.
// Trained days fill in teal (the intensity shade scales with that day's volume
// vs the other trained days — color NEVER carries the state alone: the dot is
// there for non-color readers and the count is announced in text below).

import { useMemo, useState } from 'react'
import { cn } from '@/lib/utils'
import { buildCalendar, todayIso } from '@/lib/profile-progress'
import type { ProfileHistorySession } from '@/lib/profile-progress'
import type { CalendarDay } from '@/lib/profile-progress'

type Range = 7 | 30

const WEEKDAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** Teal fill per intensity quartile — same hue, ascending strength (no new palette). */
const INTENSITY_FILL: Record<CalendarDay['intensity'], string> = {
  0: '',
  1: 'bg-teal-400/30 text-teal-100',
  2: 'bg-teal-400/55 text-white',
  3: 'bg-teal-400 text-black',
}

function DayCell({ day }: { day: CalendarDay }) {
  const isToday = day.date === todayIso()
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={cn(
          'flex h-9 w-9 items-center justify-center rounded-full text-sm font-medium',
          day.trained ? INTENSITY_FILL[day.intensity] : 'text-muted-foreground',
          !day.inWindow && 'opacity-30',
          isToday && 'ring-2 ring-teal-300 ring-offset-2 ring-offset-card',
        )}
      >
        {day.dayOfMonth}
      </div>
      {/* Trained marker, readable without color */}
      {day.trained ? (
        <span aria-hidden className="h-1 w-1 rounded-full bg-teal-300" />
      ) : (
        <span aria-hidden className="h-1 w-1 rounded-full bg-transparent" />
      )}
    </div>
  )
}

export default function TrainingCalendar({ sessions }: { sessions: ProfileHistorySession[] }) {
  const [range, setRange] = useState<Range>(7)

  const { weeks, cells } = useMemo(() => buildCalendar(sessions, range), [sessions, range])
  const trainedCount = cells.filter((c) => c.inWindow && c.trained).length
  const windowLabel = range === 7 ? 'Last 7 days' : 'Last 30 days'

  return (
    <section aria-labelledby="calendar-heading" className="rounded-3xl bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2
          id="calendar-heading"
          className="text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Training calendar
        </h2>
        <div
          className="flex rounded-full border border-border bg-secondary p-1"
          role="tablist"
          aria-label="Calendar range"
        >
          {([7, 30] as Range[]).map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={range === r}
              onClick={() => setRange(r)}
              className={cn(
                'min-h-8 rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                range === r
                  ? 'bg-teal-400 text-black'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {r}D
            </button>
          ))}
        </div>
      </div>

      <p className="mt-2 text-sm text-muted-foreground">
        {trainedCount} trained {trainedCount === 1 ? 'day' : 'days'} in the{' '}
        {windowLabel.toLowerCase()}.
      </p>

      <div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
        {WEEKDAY_LABELS.map((label, i) => (
          <span key={`${label}-${i}`}>{label}</span>
        ))}
      </div>

      <div className="mt-2 space-y-1">
        {weeks.map((week, wi) => (
          <div key={wi} className="grid grid-cols-7 gap-1">
            {week.map((day) => (
              <DayCell key={day.date} day={day} />
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
