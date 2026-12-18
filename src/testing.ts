// For tests only: Orca's plugin storage with its real limits, and made-up entries of realistic sizes.
import type { JsonValue } from 'orca/host'
import { newEntry, type Entry } from './model'
import type { Store } from './store'

/** As Orca's plugin-storage-store.ts: 256 KiB per value, 5 MiB for the indented file, 1024 keys. `failing` refuses a write for another reason, like a crash just before it. */
export function limitedStore(data: Record<string, unknown> = {}): Store & { data: Record<string, unknown>; failing: (key: string) => boolean; size(): number } {
  const bytes = (text: string): number => new TextEncoder().encode(text).length
  // A key's share of the indented file, kept per value so a full store stays quick to write to.
  const shares = new WeakMap<object, number>()
  const share = (key: string, value: unknown): number => {
    const known = value instanceof Object ? shares.get(value) : undefined
    const size = known ?? bytes(JSON.stringify({ [key]: value }, null, 2)) - 2
    if (value instanceof Object) shares.set(value, size)
    return size
  }
  const sizeOf = (all: Record<string, unknown>): number => 2 + Object.entries(all).reduce((sum, [key, value]) => sum + share(key, value), 0)
  const store = {
    data: structuredClone(data),
    failing: (_key: string): boolean => false,
    size: (): number => sizeOf(store.data),
    get: async (key: string): Promise<unknown> => structuredClone(store.data[key] ?? null),
    set: async (key: string, value: JsonValue): Promise<void> => {
      if (store.failing(key)) throw new Error('Orca stopped')
      if (bytes(JSON.stringify(value)) > 262_144) throw new Error('value exceeds 262144 bytes')
      if (!(key in store.data) && Object.keys(store.data).length >= 1024) throw new Error('storage exceeds the 1024-key limit')
      const next = { ...store.data, [key]: structuredClone(value) }
      if (sizeOf(next) > 5_242_880) throw new Error('storage exceeds 5242880 bytes')
      store.data = next
    },
    delete: async (key: string): Promise<void> => {
      if (store.failing(key)) throw new Error('Orca stopped')
      delete store.data[key]
    },
    keys: async (): Promise<string[]> => Object.keys(store.data)
  }
  return store
}

let seed = 1
const random = (n: number): number => (seed = (seed * 48_271) % 2_147_483_647) % n
const SYLLABLES = 'ba ce di fo gu ha je ki lo mu na pe ri so tu va we xi yo za bran cles dorn frit'.split(' ')
const VOCABULARY = Array.from({ length: 3000 }, () => Array.from({ length: 2 + random(3) }, () => SYLLABLES[random(SYLLABLES.length)]).join(''))

/** Made-up prose of `length` characters that compresses about as well as real reports do. */
export function prose(length: number): string {
  let text = ''
  while (text.length < length) text += `${VOCABULARY[random(random(2) ? 3000 : 300)]}${random(12) ? ' ' : '. '}`
  return text.slice(0, length)
}

/** A day of reports over MCP, as a busy log has them: mostly text, no workspace, files or commits. */
export function reports(day: string, count: number, body = 1300): Entry[] {
  const start = new Date(`${day}T00:00:00`).getTime()
  return Array.from({ length: count }, (_, i) =>
    newEntry(`${day}-${i}`, start + i * 100, {
      endedAt: start + i * 100,
      source: 'agent',
      title: prose(83),
      body: prose(body),
      kind: 'fix',
      status: 'done',
      next: [prose(125)],
      links: [`https://example.com/acme/web/pull/${random(9000)}`],
      reportKey: Array.from({ length: 64 }, () => random(16).toString(16)).join(''),
      reportedAt: start + i * 100
    })
  )
}
