// Golden rule: nothing overlays a running timer. Any educator (glossary sheet,
// exercise accordion) opened during a live workout pauses the engine; closing
// it resumes the clock — only once every educator is closed, and only if the
// clock was running before the first one opened.

import { useCallback, useRef } from 'react'

import type { WorkoutEngine } from '@/hooks/use-workout-engine'

export function useEducatorPause(engine: WorkoutEngine) {
  const openCount = useRef(0)
  const wasRunning = useRef(false)
  const latest = useRef(engine)
  latest.current = engine

  return useCallback((open: boolean) => {
    const current = latest.current
    if (open) {
      if (openCount.current === 0) {
        wasRunning.current = current.running && current.phase !== 'done'
        if (wasRunning.current) current.toggleRunning()
      }
      openCount.current += 1
      return
    }

    openCount.current = Math.max(0, openCount.current - 1)
    if (openCount.current === 0 && wasRunning.current) {
      wasRunning.current = false
      if (!latest.current.running && latest.current.phase !== 'done') {
        latest.current.toggleRunning()
      }
    }
  }, [])
}
