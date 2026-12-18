import { assert, test } from 'orca/testing'
import { DAYS_KEY, dayKey, type Entry } from './model'
import { goneText, isFull, makeRoom, parseRoom, readAll, ROOM_KEY, roomText, usedBytes, worst } from './room'
import { pack, partKey, readDay } from './store'
import { limitedStore, reports } from './testing'

const FULL = new Error('storage exceeds 5242880 bytes')
const DAYS = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']
const withFiles = (day: string): Entry[] => reports(day, 20).map((e) => ({ ...e, files: ['src/a.ts'], commits: [{ sha: 'a1', subject: 'Fix' }] }))

test('room comes from the oldest days: repacking first, then text and lists, then whole days, never the latest ones', async () => {
  const store = limitedStore({ [dayKey(DAYS[0]!)]: withFiles(DAYS[0]!), [DAYS_KEY]: Object.fromEntries(DAYS.map((day) => [day, 20])) })
  for (const day of DAYS.slice(1)) store.data[partKey(day, 1)] = await pack(withFiles(day))
  const keep = DAYS[3]!
  const day = (n: number): Promise<Entry[]> => readDay(store, DAYS[n]!)
  const next = async (busy: string | null = null) => (await makeRoom(store, FULL, keep, busy, 1))?.gone

  for (let i = 0; i < 3; i++) assert.deepEqual(await next(), {}, 'repacking costs nothing anyone sees')
  assert.ok((await day(0)).every((e) => e.body && e.files.length && !e.reportKey))
  assert.deepEqual(await next(DAYS[0]), { text: DAYS[1] }, 'the day being written is left alone')
  const titles = (await day(0)).map((e) => [e.id, e.title, e.next])
  assert.deepEqual([await next(), await next()], [{ text: DAYS[0] }, { text: DAYS[2] }])
  assert.ok((await day(0)).every((e) => !e.body && !e.files.length && !e.commits.length && e.trimmed === 'text'))
  assert.deepEqual((await day(0)).map((e) => [e.id, e.title, e.next]), titles)
  assert.deepEqual([await next(), await next(), await next()], [{ days: DAYS[0] }, { days: DAYS[1] }, { days: DAYS[2] }])
  assert.deepEqual(store.data[DAYS_KEY], { [keep]: 20 })
  assert.deepEqual(parseRoom(store.data[ROOM_KEY]), { used: parseRoom(store.data[ROOM_KEY])!.used, text: DAYS[2], days: DAYS[2] })
  assert.ok(Math.abs(parseRoom(store.data[ROOM_KEY])!.used - store.size()) < 10, 'the record says what is in use now')
  assert.equal(await next(), undefined, 'nothing left to give up')
  assert.ok((await day(3)).every((e) => e.body && e.files.length && e.reportKey))
})

test('an entry a person edited keeps its text and lists, and goes only with its whole day', async () => {
  const day = DAYS[0]!
  const [mine, ...others] = withFiles(day).map(({ reportKey: _key, reportedAt: _at, ...e }) => e)
  const edited: Entry = { ...mine!, body: 'Typed by a person', edited: true }
  const store = limitedStore({ [partKey(day, 1)]: await pack([edited, ...others]), [DAYS_KEY]: { [day]: 20 } })
  assert.deepEqual((await makeRoom(store, FULL, DAYS[3]!, null, 1))?.gone, { text: day })
  const [kept, ...rest] = await readDay(store, day)
  assert.deepEqual(kept, edited)
  assert.ok(rest.every((e) => !e.body && !e.files.length && e.trimmed === 'text'))
  assert.deepEqual((await makeRoom(store, FULL, DAYS[3]!, null, 1))?.gone, { days: day })
  assert.deepEqual(await readDay(store, day), [])
})

test('every value is read once, and a crash at any write leaves no day gone without a record of it', async () => {
  const start = limitedStore({ [DAYS_KEY]: Object.fromEntries(DAYS.map((day) => [day, 20])), [ROOM_KEY]: { used: 1, text: '', days: '' } })
  for (const day of DAYS) start.data[partKey(day, 1)] = await pack(reports(day, 20, 0))
  for (let crash = 0; ; crash++) {
    const store = limitedStore(start.data)
    const reads: string[] = []
    const { get } = store
    store.get = (key) => (reads.push(key), get(key))
    let writes = 0
    store.failing = () => writes++ >= crash
    const done = await makeRoom(store, FULL, DAYS[3]!).then(() => true, () => false)
    assert.equal(new Set(reads).size, reads.length)
    const gone = DAYS.filter((day) => !store.data[partKey(day, 1)])
    if (gone.length) assert.ok(parseRoom(store.data[ROOM_KEY])!.days! >= gone.at(-1)!, `crash at write ${crash}`)
    if (done) {
      assert.deepEqual(gone, DAYS.slice(0, 3))
      break
    }
  }
})

test('only a full storage counts as full; a value that is too big or an unreadable file does not', () => {
  assert.ok(isFull(FULL) && isFull(new Error('storage exceeds the 1024-key limit')))
  assert.ok(!isFull(new Error('value exceeds 262144 bytes')) && !isFull(new Error('storage file exists but could not be read; refusing to overwrite it')))
})

test('what was given up is said once per kind, up to its latest day', async () => {
  assert.equal(goneText({}), '')
  assert.equal(goneText({ text: '2026-10-02', days: '' }), 'The log is full (Orca gives a plugin 5 MiB and 1024 keys), so to make room, entries up to 2026-10-02 gave up their text and file lists.')
  assert.match(goneText({ text: '2026-10-02', days: '2026-08-01' }), /gave up their text and file lists, and entries up to 2026-08-01 were removed\.$/)
  assert.deepEqual(worst({ text: '2026-10-02' }, { text: '2026-09-30', days: '2026-08-01' }), { text: '2026-10-02', days: '2026-08-01' })
  assert.deepEqual([parseRoom(null), parseRoom({ used: 5, text: 3 }), parseRoom({ used: 5, text: 'x' })], [null, { used: 5 }, { used: 5, text: 'x' }])
  assert.match(roomText({ used: 1_156_077 }), /^Storage: 1\.1 of 5 MiB\. When it is full, the oldest entries give up/)
  const store = limitedStore({ a: [1, { b: 'é' }], c: null })
  assert.equal(usedBytes(await readAll(store)), store.size())
})
