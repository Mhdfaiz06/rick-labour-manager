// Read-through cache for small reference data (roads, rates, labourer lists),
// so a supervisor can prepare an entry with no signal. The server copy always wins.
import { readJson, writeJson } from './storage'

const PREFIX = 'rick.cache.'

export async function cached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  try {
    const fresh = await fetcher()
    writeJson(PREFIX + key, fresh)
    return fresh
  } catch (e) {
    const old = readJson<T>(PREFIX + key)
    if (old !== null) return old
    throw e
  }
}

export function peekCache<T>(key: string): T | null {
  return readJson<T>(PREFIX + key)
}

export function clearCache(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k)
    }
  } catch {
    /* storage unavailable */
  }
}
