// Contextual glossary: short explanations behind the (i) icons next to technical
// terms. The "Don't show this again" preference is a UI-only setting, so it
// lives in localStorage — it is not training data and is never synced.

export type GlossaryTermId = 'timed' | 'reps' | 'warmup' | 'main' | 'decompression'

export interface GlossaryEntry {
  title: string
  summary: string
  body: string[]
}

export const GLOSSARY: Record<GlossaryTermId, GlossaryEntry> = {
  timed: {
    title: 'Timed set',
    summary: 'The set is measured by the clock, not by counting reps.',
    body: [
      'Work for the full countdown. The number on screen is the time left in this set.',
      'Pausing the timer pauses the set. Closing a tip resumes it exactly where it stopped.',
    ],
  },
  reps: {
    title: 'Rep-based set',
    summary: 'You count the reps; the clock only helps you pace.',
    body: [
      'Perform the prescribed reps with control. Afterwards, log the reps you actually did.',
      'The elapsed clock is for pacing, not a target: a slower, cleaner set beats a rushed one.',
    ],
  },
  warmup: {
    title: 'Warmup',
    summary: 'Low-intensity movement that prepares the joints you are about to load.',
    body: [
      'Keep the effort easy and smooth. The goal is temperature, range of motion and shoulder activation, not fatigue.',
      'Skipping the warmup is the fastest route to a sore shoulder in the main block.',
    ],
  },
  main: {
    title: 'Main Conditioning',
    summary: 'The working block where the session’s training load lives.',
    body: [
      'Rest between sets is part of the plan. Use it to recover, not to check your phone.',
      'Rep logging is offered here, on the exercises that count toward your progress.',
    ],
  },
  decompression: {
    title: 'Decompression',
    summary: 'Easy movement and stretching that brings the effort down after the main block.',
    body: [
      'Slow your breathing and move through comfortable ranges only.',
      'This block helps the back and shoulders recover between sessions.',
    ],
  },
}

const DISMISSED_KEY = 'swellfit.glossary.dismissed'

function isTermId(value: unknown): value is GlossaryTermId {
  return typeof value === 'string' && value in GLOSSARY
}

function readDismissed(): GlossaryTermId[] {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter(isTermId) : []
  } catch {
    return []
  }
}

export function isTermDismissed(term: GlossaryTermId): boolean {
  return readDismissed().includes(term)
}

export function setTermDismissed(term: GlossaryTermId, dismissed: boolean): void {
  const terms = new Set(readDismissed())
  if (dismissed) terms.add(term)
  else terms.delete(term)
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify([...terms]))
  } catch {
    // Storage unavailable (private mode): the preference simply won't persist.
  }
}
