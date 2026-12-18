import { assert, test } from 'orca/testing'
import { dayKey, newEntry, type Entry } from './model'
import { bytesOf, dropEntry, entriesIn, pack, partKey, partOf, readDay, readParts, storeEntry, trim, unpack, VALUE_MAX } from './store'
import { limitedStore, reports } from './testing'

const DAY = '2026-12-05'
const at = new Date(`${DAY}T09:00:00`).getTime()
const entry = (id: string, fields: Partial<Entry> = {}): Entry => newEntry(id, at, fields)
/** Text gzip cannot shrink, like the worst an agent could send. */
const noise = (length: number): string => Array.from({ length }, () => String.fromCharCode(0x4e00 + Math.floor(Math.random() * 20_000))).join('')

test('keys name a day and a part; others are no part', () => {
  assert.deepEqual([partOf('day:2026-12-05'), partOf('day:2026-12-05:12')], [{ day: DAY, n: 0 }, { day: DAY, n: 12 }])
  for (const key of ['days', 'day:', 'day:2026-13-45', 'day:2026-12-05:0', 'day:2026-12-05:x', 'summary:day:2026-12-05']) assert.equal(partOf(key), null, key)
  assert.deepEqual([partKey(DAY, 0), partKey(DAY, 2)], [dayKey(DAY), 'day:2026-12-05:2'])
})

test('packing keeps every field and any script, in well under half the room; what it cannot read is null, not empty', async () => {
  const full = entry('a', { body: 'Größe 大小 🚀\n"quoted"', files: ['src/a.ts'], commits: [{ sha: 'a1', subject: '' }], kind: 'fix', status: 'done', activeMs: 5, edited: true, endedAt: at + 1, trimmed: 'files' })
  assert.deepEqual(await unpack(await pack([full, entry('b')])), [full, entry('b')])
  const day = reports(DAY, 134)
  assert.ok(bytesOf(await pack(day)) * 2 < bytesOf(day))
  assert.deepEqual([await unpack(null), await unpack([full])], [[], [full]])
  for (const odd of ['text', {}, { gz: 'not gzip' }, { v9: [] }]) assert.equal(await unpack(odd), null)
})

test('an entry stays in its part, moves to the last one when it outgrows it, and a full day gets another part', async () => {
  const store = limitedStore()
  const put = async (e: Entry): Promise<void> => storeEntry(store, await readParts(store, DAY), e)
  for (let i = 0; i < 4; i++) await put(entry(`e${i}`, { body: noise(20_000) }))
  assert.deepEqual(Object.keys(store.data), [partKey(DAY, 1)])
  for (let i = 4; i < 8; i++) await put(entry(`e${i}`, { body: noise(20_000) }))
  assert.deepEqual(Object.keys(store.data), [partKey(DAY, 1), partKey(DAY, 2)])
  const grown = entry('e0', { title: 'Grown', body: noise(20_000), next: Array.from({ length: 20 }, () => noise(300)), links: Array.from({ length: 20 }, () => noise(300)) })
  await put(grown)
  for (const key of Object.keys(store.data)) assert.ok(bytesOf(store.data[key]) <= VALUE_MAX)
  const parts = await readParts(store, DAY)
  assert.equal(parts.filter((p) => p.entries!.some((e) => e.id === 'e0')).length, 1, 'one copy')
  const day = entriesIn(parts)
  assert.equal(day.length, 8)
  assert.deepEqual(day.find((e) => e.id === 'e0'), grown)
  await dropEntry(store, parts, 'e0')
  assert.equal((await readDay(store, DAY)).length, 7)
})

test('an entry too big for a value of its own gives up its lists, says so and keeps its text', async () => {
  const store = limitedStore()
  const big = entry('big', { body: noise(20_000), files: Array.from({ length: 200 }, () => noise(1000)) })
  await storeEntry(store, [], big)
  assert.deepEqual(await readDay(store, DAY), [{ ...big, files: [], trimmed: 'files' }])
})

test('a part this version cannot read is never written over', async () => {
  const later = { v9: 'from a later version' }
  const store = limitedStore({ [partKey(DAY, 1)]: later })
  await storeEntry(store, await readParts(store, DAY), entry('a'))
  assert.deepEqual(store.data[partKey(DAY, 1)], later)
  assert.deepEqual((await readDay(store, DAY)).map((e) => e.id), ['a'])
})

test('trimming gives up lists, then text, and changes nothing that has neither or that a person edited', () => {
  const bare = entry('a', { title: 'Kept', next: ['Kept'] })
  assert.equal(trim(bare, 'files'), bare)
  assert.equal(trim(bare, 'text'), bare)
  const full = { ...bare, body: 'Text', files: ['a.ts'] }
  assert.deepEqual([trim({ ...full, edited: true }, 'text'), trim({ ...full, edited: true }, 'files')], [{ ...full, edited: true }, { ...full, edited: true }])
  assert.deepEqual(trim(full, 'files'), { ...full, files: [], trimmed: 'files' })
  assert.deepEqual(trim(trim(full, 'files'), 'text'), { ...bare, trimmed: 'text' })
})
