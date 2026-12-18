import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { dayKey, DAYS_KEY, dayOf, newEntry, parseDays, type Entry } from './model'
import { parseRoom, ROOM_KEY } from './room'
import { bytesOf, pack, partKey, partOf, readDay } from './store'
import { addDays, summaryKey } from './summary'
import { limitedStore, prose, reports } from './testing'
import * as workerModule from './worker'

type Limited = ReturnType<typeof limitedStore>
const TODAY = dayOf(Date.now())
const ago = (n: number): string => addDays(TODAY, -n)

let worker: TestWorker | undefined
afterEach(() => worker?.deactivate())

/** The worker on storage with Orca's limits. */
async function mount(store: Limited): Promise<TestWorker> {
  workerModule.options.port = 0
  worker = await mountWorker(workerModule, {
    host: mockHost({
      results: {
        'storage.get': async (p: { key: string }) => ({ value: await store.get(p.key) }),
        'storage.set': async (p: { key: string; value: never }) => store.set(p.key, p.value).then(() => ({ ok: true })),
        'storage.delete': async (p: { key: string }) => store.delete(p.key).then(() => ({ ok: true })),
        'storage.keys': async () => ({ keys: await store.keys() }),
        'workspace.list': { workspaces: [], truncated: false },
        'workspace.readContext': null,
        'agents.list': { agents: [] },
        'agent.listSessions': { sessions: [], truncated: false },
        'statusBar.update': { ok: true }
      }
    })
  })
  return worker
}

async function report(w: TestWorker, args: Record<string, unknown>): Promise<string> {
  const { url } = (await w.request('server.info')) as { url: string }
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'report', arguments: args } })
  })
  const { result } = (await response.json()) as { result: { content: { text: string }[]; isError?: boolean } }
  assert.equal(result.isError, undefined, result.content[0]!.text)
  return result.content[0]!.text
}

const countOf = (store: Limited, day: string): number | undefined => parseDays(store.data[DAYS_KEY])[day]

/** A day as 0.2.1 wrote it, `left` bytes under the limit of one value. */
function oldDay(day: string, count: number, left: number): Entry[] {
  const entries = reports(day, count, 1200)
  entries[0]!.body += 'x'.repeat(262_144 - left - bytesOf(entries))
  return entries
}

/** Days as this version stores them, newest first from `from` days ago, until the storage cannot take another. */
async function fill(store: Limited, from: number, make: (day: string) => Entry[]): Promise<string[]> {
  const model = make(TODAY)
  const counts: Record<string, number> = {}
  const filled: string[] = []
  for (let n = from; ; n++) {
    const day = ago(n)
    counts[day] = model.length
    try {
      await store.set(DAYS_KEY, counts)
      await store.set(partKey(day, 1), await pack(model.map((e) => ({ ...e, id: e.id.replace(TODAY, day), day, startedAt: e.startedAt - n * 86_400_000 }))))
    } catch {
      break
    }
    filled.push(day)
  }
  await topUp(store, 9999)
  return filled.reverse()
}

/** Takes what is left, so the very next write is refused. */
async function topUp(store: Limited, year: number): Promise<void> {
  for (let size = 128_000, n = 0; size >= 10; n++) {
    await store.set(`summary:week:${year}-W${n}`, 'x'.repeat(size)).catch(() => (size = Math.floor(size / 2)))
  }
}

test('a day 121 bytes under 256 KiB, as 0.2.1 left it, takes reports and automatic entries for the rest of a day three times as busy', async () => {
  const sizes = [[11, 32, 39_909], [10, 75, 94_434], [9, 49, 60_895], [8, 21, 24_954], [7, 36, 46_530], [6, 5, 6079], [4, 48, 67_868], [3, 83, 142_201], [2, 75, 141_327], [1, 74, 116_704]] as const
  const days = new Map(sizes.map(([n, count, bytes]) => [ago(n), reports(ago(n), count, Math.round(bytes / count - 840))] as const))
  days.set(TODAY, oldDay(TODAY, 134, 121))
  const store = limitedStore({
    ...Object.fromEntries([...days].map(([day, entries]) => [dayKey(day), entries])),
    [DAYS_KEY]: Object.fromEntries([...days].map(([day, entries]) => [day, entries.length]))
  })
  const w = await mount(store)
  assert.match(await report(w, { title: 'First report over the limit', body: prose(1300) }), /^Logged "First report over the limit" on [\d-]+\.$/, 'nothing had to go')
  await w.emit('agent.status.changed', { workspaceId: null, paneKey: 'p1', terminalId: 't1', title: 'Automatic entry', state: 'working', receivedAt: Date.now() })
  // The text of 270 usual reports, in fewer calls.
  for (let i = 0; i < 55; i++) await report(w, { title: `Report ${i}`, body: prose(15_000), next: [prose(125)] })

  const entries = await readDay(store, TODAY)
  assert.equal(entries.length, 134 + 1 + 1 + 55)
  assert.ok(store.data[partKey(TODAY, 2)], 'spread over parts')
  const before = new Set(days.get(TODAY)!.map((e) => e.id))
  assert.deepEqual(entries.filter((e) => before.has(e.id)), days.get(TODAY), 'what was there is untouched')
  assert.ok(entries.some((e) => e.title === 'Automatic entry' && e.source === 'auto'))
  assert.equal(countOf(store, TODAY), entries.length)
  for (const [day, kept] of days) if (day !== TODAY) assert.deepEqual(await readDay(store, day), kept, day)
})

test('an entry of an old full day is edited, then removed; a crash before its old copy is gone shows it once, and never brings it back', async () => {
  const entries = oldDay(TODAY, 134, 121)
  const id = entries[5]!.id
  const store = limitedStore({ [dayKey(TODAY)]: entries, [DAYS_KEY]: { [TODAY]: 134 } })
  let w = await mount(store)
  await w.request('server.info')
  store.failing = (key) => key === dayKey(TODAY)
  await w.request('entries.update', { day: TODAY, id, title: 'Renamed', body: prose(9000) })
  assert.ok(store.data[partKey(TODAY, 1)], 'the new copy is stored')
  assert.ok((store.data[dayKey(TODAY)] as Entry[]).some((e) => e.id === id), 'the old one is still there')
  await w.deactivate()

  store.failing = () => false
  w = await mount(store)
  await w.request('server.info')
  let now = await readDay(store, TODAY)
  assert.equal(now.length, 134)
  assert.deepEqual([now[5]!.id, now[5]!.title, now[5]!.body.length], [id, 'Renamed', 9000], 'the later copy counts, in its old place')
  assert.equal(countOf(store, TODAY), 134)

  // The same crash while removing: the copy that counts goes last.
  store.failing = (key) => key === partKey(TODAY, 1)
  await assert.rejects(w.request('entries.remove', { day: TODAY, id }), /Orca stopped/)
  now = await readDay(store, TODAY)
  assert.equal(now.find((e) => e.id === id)?.title, 'Renamed')
  store.failing = () => false
  await w.request('entries.remove', { day: TODAY, id })
  assert.equal((await readDay(store, TODAY)).some((e) => e.id === id), false)
  assert.equal(countOf(store, TODAY), 133)
})

test('a crash between an entry and the calendar keeps the entry, and the next start counts it', async () => {
  const store = limitedStore()
  let w = await mount(store)
  await w.request('server.info')
  store.failing = (key) => key === DAYS_KEY
  assert.match(await report(w, { title: 'Stored before the crash' }), /^Logged/)
  assert.equal(countOf(store, TODAY), undefined)
  await w.deactivate()
  store.failing = () => false
  w = await mount(store)
  await w.request('server.info')
  for (let i = 0; i < 200 && !countOf(store, TODAY); i++) await new Promise((r) => setTimeout(r, 5))
  assert.equal(countOf(store, TODAY), 1)
  assert.match(await report(w, { title: 'Next' }), /^Logged/)
  assert.equal(countOf(store, TODAY), 2)
})

test('a full storage: the report is logged, the oldest text goes, the entries stay and everyone is told', async () => {
  const store = limitedStore()
  const w = await mount(store)
  await w.request('server.info')
  const days = await fill(store, 0, (day) => reports(day, 250, 1000).map(({ reportKey: _key, ...e }) => e))
  await assert.rejects(store.set('more', prose(60)), /storage exceeds 5242880 bytes/)
  assert.equal(store.size(), new TextEncoder().encode(JSON.stringify(store.data, null, 2)).length, 'measured as Orca does')
  const said = await report(w, { title: 'Report on a full log', body: prose(18_000) })
  assert.match(said, / The log is full \(Orca gives a plugin 5 MiB and 1024 keys\), so to make room, entries up to [\d-]+ gave up their text and file lists\.$/)
  const newest = await readDay(store, TODAY)
  assert.deepEqual([newest.length, newest.at(-1)!.title, newest.at(-1)!.body.length], [251, 'Report on a full log', 18_000])

  const oldest = await readDay(store, days[0]!)
  assert.equal(oldest.length, 250, 'no entry is lost')
  assert.ok(oldest.every((e) => !e.body && e.trimmed === 'text' && e.title && e.next.length && e.links.length), 'each says so and keeps the rest')
  for (const day of days.slice(-5)) assert.ok((await readDay(store, day)).every((e) => e.body && !e.trimmed), day)
  const room = parseRoom(store.data[ROOM_KEY])!
  assert.ok(room.text && room.text >= days[0]! && !room.days && room.used < 5_242_880)

  // A note a person adds to the oldest day, then the panel's own write on a storage that filled up again.
  const note = { day: days[0]!, id: oldest[7]!.id }
  await w.request('entries.update', { ...note, body: 'Typed by a person' })
  await topUp(store, 9998)
  await w.request('view.save', { key: 'grouping', value: { timeline: true, separate: Array.from({ length: 400 }, (_, i) => `entry-${i}`), proposals: [] } })
  assert.equal((store.data.grouping as { timeline: boolean }).timeline, true)
  assert.ok(parseRoom(store.data[ROOM_KEY])!.text! > room.text!, 'more text went')
  assert.equal((await readDay(store, note.day)).find((e) => e.id === note.id)!.body, 'Typed by a person')
  await assert.rejects(w.request('view.save', { key: dayKey(TODAY), value: {} }), /key must be/)
})

test('a start that counts days on a full storage keeps the record of what that took, and no removed day comes back', async () => {
  for (const [count, body, what] of [[250, 1000, 'text'], [700, 0, 'days']] as const) {
    const store = limitedStore()
    const days = await fill(store, 2, (day) => reports(day, count, body).map(({ reportKey: _key, ...e }) => e))
    await store.set(DAYS_KEY, {})
    await store.set(ROOM_KEY, { used: 0, text: '', days: '' })
    await topUp(store, 9998)
    const w = await mount(store)
    await w.request('guide.firstRun')
    const room = parseRoom(store.data[ROOM_KEY])!
    assert.ok(room[what]! >= days[0]!, `${what} went, up to ${room[what]}`)
    assert.ok(Math.abs(room.used - store.size()) < 10_000, `${room.used} in use, really ${store.size()}`)
    const left = days.filter((day) => store.data[partKey(day, 1)])
    assert.equal(left.length < days.length, what === 'days')
    assert.deepEqual(parseDays(store.data[DAYS_KEY]), Object.fromEntries(left.map((day) => [day, count])))
    await w.deactivate()
  }
})

test('1024 keys: the oldest day goes with its summaries, and a new day is logged', async () => {
  const store = limitedStore()
  const w = await mount(store)
  await w.request('server.info')
  const days = Array.from({ length: 1000 }, (_, i) => ago(1000 - i))
  const small = await Promise.all(days.map(async (day) => [partKey(day, 1), await pack([newEntry(day, new Date(`${day}T12:00:00`).getTime())])] as const))
  store.data = { [DAYS_KEY]: Object.fromEntries(days.map((day) => [day, 1])), ...Object.fromEntries(small), [summaryKey('day', days[0]!)]: 'old', [summaryKey('day', days[999]!)]: 'new' }
  for (let i = 0; Object.keys(store.data).length < 1024; i++) store.data[`other${i}`] = 1
  assert.match(await report(w, { title: 'A new day' }), new RegExp(`entries up to ${days[14]} were removed`))
  assert.equal((await readDay(store, TODAY)).length, 1)
  assert.equal(countOf(store, days[14]!), undefined)
  assert.equal(countOf(store, days[15]!), 1)
  assert.equal((await readDay(store, days[15]!)).length, 1)
  assert.deepEqual([store.data[summaryKey('day', days[0]!)], store.data[summaryKey('day', days[999]!)]], [undefined, 'new'])
})

test('years on a storage that stays full: every day is still logged, whole days go last', async () => {
  const store = limitedStore()
  const w = await mount(store)
  await w.request('server.info')
  const days = await fill(store, 1, (day) => reports(day, 700, 0).map(({ reportKey: _key, ...e }) => e))
  const said = await report(w, { title: 'Nothing but titles left', body: prose(2000) })
  assert.match(said, /The log is full \(Orca gives a plugin 5 MiB and 1024 keys\), so to make room, entries up to [\d-]+ were removed\.$/)
  assert.equal((await readDay(store, days[0]!)).length, 0)
  assert.equal(countOf(store, days[0]!), undefined)
  assert.equal((await readDay(store, days.at(-1)!)).length, 700)
  for (const key of Object.keys(store.data)) if (partOf(key)) assert.ok(bytesOf(store.data[key]) <= 262_144, key)
})

test('a packed old day stays packed after an edit', async () => {
  const day = ago(5)
  const entries = reports(day, 134)
  const store = limitedStore({ [dayKey(day)]: await pack(entries), [DAYS_KEY]: { [day]: 134 } })
  const w = await mount(store)
  await w.request('server.info')
  const before = store.size()
  await w.request('entries.update', { day, id: entries[3]!.id, title: 'Renamed' })
  assert.ok(store.size() < before + 2000, `${before} to ${store.size()}`)
  assert.equal((await readDay(store, day)).length, 134)
})

test('a part that cannot be read is named in the log once, keeps its count and is left as it is', async () => {
  const day = ago(5)
  const broken = { gz: 'cut off' }
  const store = limitedStore({ [partKey(day, 1)]: broken, [DAYS_KEY]: { [day]: 250 } })
  const w = await mount(store)
  await w.request('server.info')
  await assert.rejects(w.request('entries.remove', { day, id: 'x' }), /no entry x/)
  assert.equal(w.logs.filter((line) => JSON.stringify(line).includes(`Could not read the stored entries in ${partKey(day, 1)}`)).length, 1)
  assert.deepEqual([store.data[partKey(day, 1)], countOf(store, day)], [broken, 250])
})
