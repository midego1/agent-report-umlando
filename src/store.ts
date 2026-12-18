// Where a day's entries live in Orca's storage: packed parts, each under Orca's limit for one value. Read by the worker and the UI alike.
import type { JsonValue } from 'orca/host'
import { dayKey, isDay, parseEntries, record, type Entry } from './model'

/** What Orca takes for one value, as compact JSON in UTF-8. */
export const VALUE_MAX = 256 * 1024

/** The part of `orca.storage` the log needs; the worker's makes room when Orca's is full. */
export type Store = {
  get(key: string): Promise<unknown>
  set(key: string, value: JsonValue): Promise<void>
  delete(key: string): Promise<void>
  keys(): Promise<string[]>
}

/** Part 0 is the bare `day:` key versions up to 0.2.1 used, read and shrunk but never added to; `raw` while it is still as they wrote it. `entries` is null when this version cannot read the part, which is then left alone. */
export type Part = { key: string; day: string; n: number; raw: boolean; entries: Entry[] | null }

export const partKey = (day: string, n: number): string => (n === 0 ? dayKey(day) : `${dayKey(day)}:${n}`)

/** The day and part a storage key holds; null for other keys. */
export function partOf(key: string): { day: string; n: number } | null {
  const match = /^day:(\d{4}-\d{2}-\d{2})(?::([1-9]\d*))?$/.exec(key)
  return match && isDay(match[1]) ? { day: match[1]!, n: Number(match[2] ?? 0) } : null
}

/** UTF-8 bytes of a value as compact JSON, as Orca measures it. */
export const bytesOf = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length

/** An entry without its empty fields, which `parseEntry` fills in again. */
const lean = (entry: Entry): JsonValue =>
  Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== null && v !== '' && v !== 0 && !(Array.isArray(v) && !v.length))) as JsonValue

async function through(bytes: BlobPart, stream: CompressionStream | DecompressionStream): Promise<ArrayBuffer> {
  return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()
}

/** Entries as `{ gz }`: gzipped JSON in base64, which Orca's indented file holds in well under half the bytes. */
export async function pack(entries: readonly Entry[]): Promise<{ gz: string }> {
  const zipped = new Uint8Array(await through(JSON.stringify(entries.map(lean)), new CompressionStream('gzip')))
  let binary = ''
  for (let i = 0; i < zipped.length; i += 0x8000) binary += String.fromCharCode(...zipped.subarray(i, i + 0x8000))
  return { gz: btoa(binary) }
}

/** A stored part's entries, packed or as older versions wrote them; null when neither. */
export async function unpack(value: unknown): Promise<Entry[] | null> {
  if (value === null || value === undefined) return []
  if (Array.isArray(value)) return parseEntries(value)
  const { gz } = record(value)
  if (typeof gz !== 'string') return null
  try {
    const list: unknown = JSON.parse(new TextDecoder().decode(await through(Uint8Array.from(atob(gz), (c) => c.charCodeAt(0)), new DecompressionStream('gzip'))))
    return Array.isArray(list) ? parseEntries(list) : null
  } catch {
    return null
  }
}

/** A day's parts, oldest first. */
export async function readParts(store: Pick<Store, 'get' | 'keys'>, day: string): Promise<Part[]> {
  const found = (await store.keys()).flatMap((key) => {
    const part = partOf(key)
    return part?.day === day ? [{ key, ...part }] : []
  })
  const parts = await Promise.all(
    found.map(async (part) => {
      const value = await store.get(part.key)
      return { ...part, raw: Array.isArray(value), entries: await unpack(value) }
    })
  )
  return parts.sort((a, b) => a.n - b.n)
}

/** The day's entries, earliest start first. An entry only ever moves to a later part, so after a crash between two writes the later copy counts. */
export function entriesIn(parts: readonly Pick<Part, 'entries'>[]): Entry[] {
  const byId = new Map<string, Entry>()
  for (const part of parts) for (const entry of part.entries ?? []) byId.set(entry.id, entry)
  return [...byId.values()].sort((a, b) => a.startedAt - b.startedAt)
}

export const readDay = async (store: Pick<Store, 'get' | 'keys'>, day: string): Promise<Entry[]> => entriesIn(await readParts(store, day))

/** An entry that gave up its file and commit lists, or those and its text, and says so; the same entry when it has none, or when a person edited it. */
export function trim(entry: Entry, what: 'files' | 'text'): Entry {
  if (entry.edited) return entry
  if (what === 'text' && entry.body) return { ...entry, body: '', files: [], commits: [], trimmed: 'text' }
  return entry.files.length || entry.commits.length ? { ...entry, files: [], commits: [], trimmed: entry.trimmed ?? 'files' } : entry
}

const without = async (store: Store, parts: readonly Part[], id: string): Promise<void> => {
  for (const { key, raw, entries } of parts) {
    const rest = entries?.filter((e) => e.id !== id)
    if (!rest || rest.length === entries?.length) continue
    if (rest.length) await store.set(key, raw ? rest.map(lean) : await pack(rest))
    else await store.delete(key)
  }
}

/** Stores an entry on its day: in its own part, else the day's last one, else a new one. Older copies go after it is safe. */
export async function storeEntry(store: Store, parts: readonly Part[], entry: Entry): Promise<void> {
  const holds = parts.filter((p) => p.entries?.some((e) => e.id === entry.id))
  const last = parts.at(-1)
  const n = (last?.n ?? 0) + 1
  const places = [...new Set([holds.at(-1), last])].filter((p): p is Part => Boolean(p?.n && p.entries))
  places.push({ key: partKey(entry.day, n), day: entry.day, n, raw: false, entries: [] })
  // Only an entry too big for a part of its own gives up lists, and then says so.
  for (const kept of new Set([entry, trim(entry, 'files')])) {
    for (const place of places) {
      const entries = place.entries!
      const value = await pack(entries.some((e) => e.id === kept.id) ? entries.map((e) => (e.id === kept.id ? kept : e)) : [...entries, kept])
      if (bytesOf(value) > VALUE_MAX) continue
      await store.set(place.key, value)
      // A copy that cannot be cleaned up now loses to the one just written.
      await without(store, holds.filter((p) => p.n < place.n), entry.id).catch(() => undefined)
      return
    }
  }
  throw new Error('This entry is too large to log')
}

/** Removes an entry from every part that holds it, the copy that counts last. */
export const dropEntry = without
