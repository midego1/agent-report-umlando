// Orca gives a plugin 5 MiB and 1024 keys. When a write is refused for that, the oldest days give way, text before titles, and the log says so.
import type { JsonValue } from 'orca/host'
import { DAYS_KEY, parseDays, record, type Entry } from './model'
import { bytesOf, pack, partOf, trim, unpack, type Store } from './store'
import { weekKey } from './summary'

/** What Orca keeps for one plugin, measured on its indented file. */
export const STORE_MAX = 5 * 1024 * 1024
/** Freed at once, so a full log makes room every few days instead of on every write. */
export const ROOM = 256 * 1024
/** The same for keys; a day takes one to three. */
const KEYS_ROOM = 16

/** How full the storage was when last measured, and the last day whose entries gave up their text, or were removed. */
export const ROOM_KEY = 'room'
export type Losses = { text?: string; days?: string }
export type Room = Losses & { used: number }

export function parseRoom(value: unknown): Room | null {
  const { used, text, days } = record(value)
  return typeof used === 'number' ? { used, ...(typeof text === 'string' && { text }), ...(typeof days === 'string' && { days }) } : null
}

/** Two records of losses as one, each up to its later day; '' where nothing went, so a stored record has room for the first day. */
export function worst(a: Losses, b: Losses): Required<Losses> {
  const later = (x = '', y = ''): string => (x > y ? x : y)
  return { text: later(a.text, b.text), days: later(a.days, b.days) }
}

/** What was given up; empty while nothing was. */
export function goneText({ text, days }: Losses): string {
  const parts = [text && `entries up to ${text} gave up their text and file lists`, days && `entries up to ${days} were removed`].filter(Boolean)
  return parts.length ? `The log is full (Orca gives a plugin 5 MiB and 1024 keys), so to make room, ${parts.join(', and ')}.` : ''
}

/** One line for the Guide. */
export const roomText = (room: Room): string =>
  `Storage: ${(room.used / 1024 / 1024).toFixed(1)} of 5 MiB. ${goneText(room) || 'When it is full, the oldest entries give up their text and file lists, so new work is always logged.'}`

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
export const isFull = (error: unknown): boolean => /storage exceeds/i.test(textOf(error))

/** Every stored value. Orca reads its whole file for each, so ask for this seldom. */
export async function readAll(store: Pick<Store, 'get' | 'keys'>): Promise<Record<string, unknown>> {
  const all: Record<string, unknown> = {}
  for (const key of await store.keys()) all[key] = await store.get(key)
  return all
}

/** Bytes of Orca's storage file, as Orca counts them. */
export const usedBytes = (all: Record<string, unknown>): number => new TextEncoder().encode(JSON.stringify(all, null, 2)).length

/** An old entry without the keys that only recognize a report sent twice. */
function settled(entry: Entry): Entry {
  if (!entry.reportKey) return entry
  const { reportKey: _key, reportedAt: _at, ...rest } = entry
  return rest
}

/** Whether a stored summary is about nothing later than `day`. */
function summaryUpTo(key: string, day: string): boolean {
  const match = /^summary:(day|week|project):(.*)$/.exec(key)
  if (!match) return false
  return match[1] === 'week' ? match[2]! < weekKey(day) : match[2]!.slice(-10) <= day
}

/**
 * Frees room on days before `keepFrom`, except `busy`, for a write Orca refused with `error`. Oldest
 * day first: pack what older versions wrote, then drop the text and lists nobody edited, and only then
 * remove whole days. A shortage of keys goes straight to whole days. Reads every value once, decides,
 * then writes. Null when nothing is left to give up, else what went and the new record.
 */
export async function makeRoom(store: Store, error: unknown, keepFrom: string, busy: string | null = null, need = ROOM): Promise<{ gone: Losses; room: Room } | null> {
  const all = await readAll(store)
  const parts = await Promise.all(
    Object.keys(all)
      .flatMap((key) => {
        const part = partOf(key)
        return part && part.day < keepFrom && part.day !== busy ? [{ key, ...part }] : []
      })
      .sort((a, b) => a.day.localeCompare(b.day) || a.n - b.n)
      .map(async (part) => ({ ...part, entries: await unpack(all[part.key]) }))
  )
  const gone: Losses = {}
  const changed = new Map<string, JsonValue>()
  const removed = new Set<string>()
  const short = /key limit/i.test(textOf(error))
  let freed = 0
  const enough = (): boolean => (short ? removed.size >= KEYS_ROOM : freed >= need)

  for (const step of short ? [] : (['pack', 'text'] as const)) {
    for (const part of parts) {
      if (enough()) break
      const next = part.entries?.map((e) => (step === 'pack' ? settled(e) : trim(e, 'text')))
      if (!next || (next.every((e, i) => e === part.entries![i]) && !(step === 'pack' && Array.isArray(all[part.key])))) continue
      const packed = await pack(next)
      const gain = bytesOf(all[part.key]) - bytesOf(packed)
      if (gain <= 0) continue
      freed += gain
      part.entries = next
      all[part.key] = packed
      changed.set(part.key, packed)
      if (step === 'text') gone.text = part.day
    }
  }
  const days = parseDays(all[DAYS_KEY])
  for (const day of new Set(parts.map((p) => p.day))) {
    if (enough()) break
    gone.days = day
    delete days[day]
    for (const key of Object.keys(all).filter((k) => parts.some((p) => p.key === k && p.day === day) || (summaryUpTo(k, day) && !(busy && k.endsWith(busy))))) {
      freed += bytesOf(all[key])
      removed.add(key)
      changed.delete(key)
      delete all[key]
    }
  }
  if (!changed.size && !removed.size) return null

  for (const [key, value] of changed) await store.set(key, value)
  const room: Room = { ...worst(parseRoom(all[ROOM_KEY]) ?? {}, gone), used: 0 }
  if (gone.days) all[DAYS_KEY] = days
  room.used = usedBytes({ ...all, [ROOM_KEY]: { ...room, used: STORE_MAX } })
  const note = (): Promise<void> => store.set(ROOM_KEY, room)
  // Days leave the calendar, which also makes room for the record, then the record says so, then they go: after a crash in between, the next start counts again what is still there.
  if (gone.days) await store.set(DAYS_KEY, days)
  const noted = await note().then(() => true, (e: unknown) => {
    if (!isFull(e)) throw e
    return false
  })
  for (const key of removed) await store.delete(key)
  // Only a storage that ran out before it ever held a record takes it afterwards.
  if (!noted) await note().catch(() => undefined)
  return { gone, room }
}
