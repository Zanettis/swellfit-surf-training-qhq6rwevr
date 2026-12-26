import '@testing-library/jest-dom/vitest'

// Node 22+ ships an experimental `localStorage` global that is inert unless the
// process starts with --localstorage-file, and under Vitest it wins over the
// jsdom one (window.localStorage comes out undefined). Rather than depend on
// that interaction, install a small in-memory Storage that follows the browser
// contract the app relies on: getItem returns null when missing, setItem
// stringifies, removeItem and clear work, and .length/key() enumerate.
class MemoryStorage implements Storage {
  private map = new Map<string, string>()

  get length(): number {
    return this.map.size
  }

  clear(): void {
    this.map.clear()
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null
  }

  removeItem(key: string): void {
    this.map.delete(key)
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value))
  }
}

const storage = new MemoryStorage()

for (const target of [globalThis, typeof window !== 'undefined' ? window : null]) {
  if (!target) continue
  if (!target.localStorage) {
    Object.defineProperty(target, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true,
    })
  }
}
