// Scroll restoration for list → detail → back navigation. Before navigating
// from the history list to a session detail, the list saves its window scroll
// position; Layout consults this map when a route changes and restores instead
// of jumping to top. Session-scoped (sessionStorage): gone after a tab close,
// never persists across launches.

const KEY = 'swellfit-scroll-restore'

type Saved = Record<string, number>

function read(): Saved {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Saved) : {}
  } catch {
    return {}
  }
}

function write(map: Saved): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    // Storage full/blocked: restoration is a nicety, never a hard dependency.
  }
}

/** Remember the scroll position a path should come back to. */
export function saveScrollFor(path: string, scrollTop: number): void {
  const map = read()
  map[path] = scrollTop
  write(map)
}

/**
 * Take the saved position for a path (null when none) — reading CONSUMES it,
 * so a later visit to the same path starts from the top again.
 */
export function takeScrollFor(path: string): number | null {
  const map = read()
  const y = map[path]
  if (y == null) return null
  delete map[path]
  write(map)
  return y
}
