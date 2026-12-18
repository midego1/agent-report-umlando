import { assert, test } from 'orca/testing'
import { colorSlot, newEntry, NO_FILTER, type Entry } from '../model'
import { digest } from '../summary'
import { spanDays, spanTitle } from './calendar'
import {
  askHtml,
  askingHtml,
  AUTO_ICON,
  cardHtml,
  centerHeadHtml,
  chipsHtml,
  clockLayout,
  connectHtml,
  countsHtml,
  dayClockHtml,
  daysHtml,
  dayViewHtml,
  detailsBodyHtml,
  entryMenuItems,
  entryRowHtml,
  filterBarHtml,
  LIGHT_ICON,
  menuListHtml,
  MIN_BLOCK_MINUTES,
  moreItems,
  parseUi,
  presetRange,
  projectItems,
  spanHtml,
  summaryItems,
  themeButtonHtml,
  timeItems,
  timeLabel,
  liveHtml,
  metaParts,
  timelineHtml,
  viewsHtml,
  summaryHtml,
  whenText
} from './view'
import { renderMarkdown } from './markdown'

const at = (h: number, m = 0): number => new Date(2026, 11, 5, h, m).getTime()

function entry(id: string, start: number, fields: Partial<Entry> = {}): Entry {
  return newEntry(id, start, { endedAt: start + 30 * 60_000, title: `Entry ${id}`, ...fields })
}

const fix = entry('fix', at(16, 40), {
  endedAt: at(17, 25),
  title: 'Fix login <redirect> loop',
  kind: 'fix',
  status: 'done',
  project: 'acme/web',
  branch: 'fix/login',
  agent: 'claude',
  files: ['src/auth/session.ts', 'src/routes/login.ts', 'middleware.ts'],
  commits: [
    { sha: 'a1b2c3d4e5', subject: 'Guard expired cookies' },
    { sha: 'e4f5a6b7c8', subject: 'Move guard to middleware' }
  ],
  activeMs: 45 * 60_000
})

test('an entry row: time, a dot in its project colour, escaped title, chips and meta', () => {
  const html = entryRowHtml(fix, false)
  assert.match(html, /<time class="entry-time">16:40<\/time>/)
  assert.match(html, new RegExp(`<span class="entry-dot" data-slot="${colorSlot('acme/web')}"`))
  assert.match(html, /<span class="entry-title">Fix login &#60;redirect&#62; loop<\/span>/)
  assert.match(html, /data-action="open-entry" data-id="fix"/)
  assert.deepEqual(metaParts(fix), ['claude', 'fix', '3 files', '2 commits', 'done'])
  assert.match(html, /<span class="meta"><span class="meta-agent">claude<\/span><span class="meta-kind"><span class="sep"> · <\/span>fix<\/span><span class="meta-what"><span class="sep"> · <\/span>3 files/, 'each segment carries its separator, so a dropped kind takes its own')
  assert.ok(!html.includes('is-running'))
})

test('the meta line names the agent and its session first, so who did it shows without opening', () => {
  const omp = { ...fix, agent: 'omp', sessionTitle: 'Research the <API>' }
  assert.deepEqual(metaParts(omp).slice(0, 3), ['omp', 'Research the <API>', 'fix'])
  assert.match(entryRowHtml(omp, false), /<span class="meta-agent">omp<\/span><span class="meta-session" title="Research the &#60;API&#62;"><span class="sep"> · <\/span>Research the &#60;API&#62;<\/span><span class="meta-kind">/)
  assert.deepEqual(metaParts({ ...fix, agent: null }), ['fix', '3 files', '2 commits', 'done'], 'no agent, no lead')
})

test('running work shows "working…" in place of a status, and a selected row is marked', () => {
  const running = { ...fix, endedAt: null, status: null, next: ['Add an e2e test'] }
  assert.deepEqual(metaParts(running), ['claude', 'fix', '3 files', '2 commits', '1 next step', 'working…'])
  const html = entryRowHtml(running, true)
  assert.match(html, /class="entry is-running is-selected"/)
  assert.match(html, /<span class="working">working…<\/span>/)
  assert.equal(whenText(running), '16:40 – now · 45m active · working…')
  assert.equal(whenText(fix), '16:40 – 17:25 · 45m active · done')
  const paused = { ...running, paused: 'waiting' as const }
  assert.equal(clockLayout([paused], paused.day, at(18)).blocks[0]!.running, false)
  const column = daysHtml([{ day: paused.day, entries: [paused] }], paused.day, paused.day, null)
  assert.ok(column.includes('waiting') && !column.includes('is-running'))
})

test('chips: rows keep one truncating line of project and branch; details add kind and labels and wrap', () => {
  const row = chipsHtml(fix)
  assert.match(row, /^<span class="chips">/)
  assert.equal([...row.matchAll(/class="chip is-(\w+)"/g)].map((m) => m[1]).join(','), 'project,branch', 'the meta line names the agent')
  assert.match(row, /<span class="chip is-branch" title="Branch: fix\/login">fix\/login<\/span>/)
  const full = chipsHtml({ ...fix, labels: ['auth'] }, true)
  assert.match(full, /^<span class="chips is-wrap">/)
  assert.ok(!full.includes('claude'), 'the session already names the agent')
  assert.match(full, /class="chip is-kind"[^>]*>fix</)
  assert.match(full, /class="chip is-label"[^>]*>#auth</)
  assert.equal(chipsHtml(entry('bare', at(9))), '', 'no chips, no row')
  assert.equal([...chipsHtml({ ...fix, branch: 'main' }).matchAll(/class="chip /g)].length, 1, 'rows skip main')
})

test('the timeline lists newest first', () => {
  const html = timelineHtml([entry('a', at(9)), entry('c', at(14)), entry('b', at(11))], 'b')
  assert.deepEqual(
    [...html.matchAll(/<li class="entry[^"]*" data-id="(\w)"/g)].map((m) => m[1]),
    ['c', 'b', 'a']
  )
  assert.match(html, /class="entry is-selected" data-id="b"/)
  assert.ok(!html.includes('entry-preview'), 'the sidebar shows no preview')
})

test('the Day view: the same rundown, wide, with a plain-text preview of the body; the clock beside it', () => {
  const noted = { ...fix, body: '## Why\nThe **cached** redirect won over the [session](https://x.dev) <cookie>.' }
  const layout = clockLayout([noted], '2026-12-05', at(18))
  const html = dayViewHtml(layout, [noted], 'fix', 'Nothing logged this day.')
  assert.match(html, /^<div class="day"><div class="day-clock"><div class="clock"/)
  assert.match(html, /<div class="rundown"><ol class="timeline is-wide"><li class="entry is-selected" data-id="fix">/)
  assert.match(html, /<span class="entry-preview">Why The cached redirect won over the session &#60;cookie&#62;\.<\/span><\/button>/)
  assert.ok(!entryRowHtml(fix, false, true).includes('entry-preview'), 'no body, no preview')
  assert.equal(dayViewHtml(null, [], null, 'Nothing logged this day.'), '<div class="day is-bare"><div class="rundown"><p class="empty">Nothing logged this day.</p></div></div>')
})

const V = { editingTitle: false, allFiles: false, sessionOnly: false }

test('details show each section only when it has something', () => {
  const bare = detailsBodyHtml(entry('bare', at(9)), V)
  for (const sec of ['session', 'body', 'files', 'commits', 'next', 'links']) assert.ok(!bare.includes(`data-sec="${sec}"`), sec)
  assert.ok(!bare.includes('entry-resume'), 'no session, no Resume')
  assert.match(bare, /data-action="entry-open"/)

  const full = detailsBodyHtml(
    { ...fix, body: 'Expired cookie no longer loops', next: ['E2E test'], links: ['https://github.com/acme/web/pull/42'], sessionId: 's1', workspaceId: 'w1' },
    V
  )
  for (const sec of ['session', 'body', 'files', 'commits', 'next', 'links']) assert.ok(full.includes(`data-sec="${sec}"`), sec)
  assert.match(full, /<h3 class="d-label">What changed<\/h3><div class="md"><p>Expired cookie no longer loops<\/p><\/div>/)
  assert.match(full, /<span class="file-dir">src\/auth\/<\/span><span class="file-name">session.ts<\/span>/)
  assert.match(full, /<code>a1b2c3d<\/code><span>Guard expired cookies<\/span>/)
  assert.match(full, /data-action="link" data-href="https:\/\/github.com\/acme\/web\/pull\/42"[^>]*>github.com\/acme\/web\/pull\/42</)
  assert.match(full, /data-action="entry-resume"/)
  assert.ok(!detailsBodyHtml({ ...fix, sessionId: 's1' }, V).includes('entry-resume'), 'Resume needs a workspace too')
})

test('details: the session section says which agent and session, how it was recorded, and filters to it', () => {
  const html = detailsBodyHtml({ ...fix, agent: 'omp', sessionId: '0123456789abcdef', sessionTitle: 'Research Umlando', source: 'agent' }, V)
  assert.match(html, /<p class="session"><span class="session-agent">omp<\/span><span class="sep"> · <\/span><span class="session-title" title="Research Umlando">Research Umlando<\/span><\/p>/, 'the agent and the title never run together')
  assert.match(html, /<code class="session-id" title="0123456789abcdef">01234567<\/code><span class="sep"> · <\/span>Reported by the agent/)
  assert.match(html, /data-action="only-session" data-value="0123456789abcdef">Show only this session/)
  const auto = detailsBodyHtml({ ...fix, sessionId: 's1', sessionTitle: null }, { ...V, sessionOnly: true })
  assert.match(auto, /is-untitled">Untitled session/)
  assert.match(auto, /Captured automatically/)
  assert.match(auto, /data-action="clear-filter" data-key="session">Show all sessions/)
  assert.ok(!detailsBodyHtml({ ...fix, sessionId: null }, V).includes('only-session'), 'no session id, nothing to filter by')
})

test('details: the title edits in place; long file lists fold', () => {
  const editing = detailsBodyHtml(fix, { ...V, editingTitle: true })
  assert.match(editing, /<textarea id="d-title-input"[^>]*>Fix login &#60;redirect&#62; loop<\/textarea>/)
  assert.ok(!editing.includes('data-action="edit-title"'))
  const many = { ...fix, files: Array.from({ length: 20 }, (_, i) => `src/f${i}.ts`) }
  assert.equal([...detailsBodyHtml(many, V).matchAll(/class="file"/g)].length, 12)
  assert.match(detailsBodyHtml(many, V), /Show 8 more/)
  assert.equal([...detailsBodyHtml(many, { ...V, allFiles: true }).matchAll(/class="file"/g)].length, 20)
})

test('the ⋯ menu: Kind and Status lists tick the current value; Move to project lists known ones; Delete asks again', () => {
  assert.deepEqual(entryMenuItems(fix, 'root').items.map((i) => i.value), ['sub:kind', 'sub:status', 'sub:project', 'delete'])
  const move = entryMenuItems(fix, 'project', ['acme/api', 'acme/docs'])
  assert.deepEqual(move.items.map((i) => i.value), ['project:', 'project:acme/web', 'project:acme/api', 'project:acme/docs'], 'No project, the entry’s own, then the known ones')
  assert.deepEqual(move.current, ['project:acme/web'])
  assert.deepEqual(entryMenuItems(fix, 'kind').current, ['kind:fix'])
  assert.deepEqual(entryMenuItems({ ...fix, status: null }, 'status').current, ['status:'])
  assert.deepEqual(entryMenuItems(fix, 'confirm').items.map((i) => i.value), ['delete-confirm', 'delete-cancel'])
})

test('day clock: blocks from start to end (or now), side by side only where they overlap', () => {
  const web = entry('web', at(9, 30), { endedAt: at(11, 30), project: 'acme/web' })
  const api = entry('api', at(10), { endedAt: at(14), project: 'acme/api' })
  const web2 = entry('web2', at(14), { endedAt: at(16), project: 'acme/web' })
  const docs = entry('docs', at(15), { endedAt: null, project: 'acme/docs' })
  const layout = clockLayout([docs, web2, api, web], '2026-12-05', at(16, 40))
  assert.equal(layout.start, 8)
  assert.equal(layout.end, 18)
  const byId = Object.fromEntries(layout.blocks.map((b) => [b.id, b]))
  assert.deepEqual(layout.blocks.map((b) => b.id), ['web', 'api', 'web2', 'docs'], 'in order of start')
  assert.deepEqual(
    layout.blocks.map((b) => [b.lane, b.lanes]),
    [
      [0, 2],
      [1, 2],
      [0, 2],
      [1, 2]
    ],
    'api ends as web2 starts: touching is not overlapping'
  )
  assert.equal(byId.web.top, 15, '9:30 is 1.5 of 10 hours down')
  assert.equal(byId.web.height, 20)
  assert.equal(byId.api.top, 20)
  assert.equal(byId.api.height, 40)
  assert.equal(byId.docs.running, true)
  assert.equal(byId.docs.height, pct((100 / 600) * 100), 'running work reaches now')
  assert.equal(byId.docs.time, '15:00–now')
  assert.equal(byId.web.label, 'web')
  assert.equal(layout.now, pct((520 / 600) * 100))
  const html = dayClockHtml(layout, 'api')
  assert.match(html, /<div class="clock" data-hours="10">/)
  assert.match(html, /class="block is-selected" type="button" data-action="clock-entry" data-id="api"[^>]*data-top="20" data-height="40" data-lane="1" data-lanes="2"/)
  assert.match(html, /data-id="web"[^>]*title="Entry web\n09:30–11:30 · web"/, 'hovering shows the whole title')
  assert.match(html, /class="block is-running"[^>]*data-id="docs"/)
  assert.equal([...html.matchAll(/class="clock-hour"/g)].length, 11)
  assert.match(html, /class="clock-now" data-top="86.67"/)
  assert.equal(clockLayout([web], '2026-12-04', at(17)).now, null, 'no now line on another day')

  const filtered = clockLayout([docs, web2, api, web], '2026-12-05', at(16, 40), { ...NO_FILTER, project: 'acme/web', time: { from: 600, to: 720 } })
  assert.deepEqual(
    filtered.blocks.map((b) => [b.id, b.faded]),
    [
      ['web', false],
      ['api', true],
      ['web2', true],
      ['docs', true]
    ],
    'outside the project or the hours, a block fades; it never leaves'
  )
  assert.deepEqual(filtered.range, { top: 20, height: 20, from: 600, to: 720 })
  const shaded = dayClockHtml(filtered, null)
  assert.match(shaded, /<div class="clock-range" data-top="20" data-height="20"/)
  assert.match(shaded, /class="clock-h is-on" type="button" data-action="hour" data-hour="10"/)
  assert.match(shaded, /class="clock-h" type="button" data-action="hour" data-hour="12"/)
  assert.match(shaded, /class="block is-faded"[^>]*data-id="api"/)
})

test('day clock: short entries draw tall enough to click, and lanes follow what they then overlap, whatever the project', () => {
  const tomorrow = new Date(2026, 11, 6, 9).getTime()
  const long = entry('long', at(9), { endedAt: at(12), project: 'acme/web' })
  const quick = entry('quick', at(10), { endedAt: at(10, 5), project: 'acme/web' })
  const near = entry('near', at(10, 20), { endedAt: at(10, 25), project: 'acme/api' })
  const alone = entry('alone', at(13), { endedAt: at(13, 5), project: 'acme/web' })
  const layout = clockLayout([alone, near, quick, long], '2026-12-05', tomorrow)
  assert.deepEqual([layout.start, layout.end], [8, 15])
  const byId = Object.fromEntries(layout.blocks.map((b) => [b.id, b]))
  assert.equal(byId.quick.height, pct((MIN_BLOCK_MINUTES / 420) * 100), 'five minutes draw as the minimum')
  assert.equal(byId.alone.height, byId.quick.height)
  assert.deepEqual([byId.long.lane, byId.quick.lane, byId.near.lane], [0, 1, 2], 'one project, at once: side by side')
  assert.deepEqual([byId.long.lanes, byId.quick.lanes, byId.near.lanes], [3, 3, 3], 'near starts after quick ends, but quick has grown over it')
  assert.deepEqual([byId.alone.lane, byId.alone.lanes], [0, 1], 'a lone block takes the whole width')

  const late = clockLayout([entry('late', at(23, 50), { endedAt: at(23, 55) })], '2026-12-05', tomorrow)
  assert.deepEqual([late.start, late.end], [18, 24])
  const block = late.blocks[0]!
  assert.equal(pct(block.top + block.height), 100, 'a short block at the end of the day grows up, not out of the clock')
  assert.equal(block.time, '23:50–23:55')
})

const pct = (n: number): number => Math.round(n * 100) / 100

test('Days, a week: empty days fold to slim columns; today and the chosen day stay marked; each day oldest first', () => {
  const html = daysHtml(
    spanDays('2026-12-05', 7).map((day) => ({ day, entries: day === '2026-12-05' ? [entry('late', at(15)), entry('early', at(9))] : [] })),
    '2026-12-04',
    '2026-12-05',
    'late'
  )
  assert.match(html, /^<div class="days is-span-7">/)
  assert.deepEqual(
    [...html.matchAll(/<section class="([^"]+)"/g)].map((m) => m[1]),
    ['days-col is-slim', 'days-col is-slim', 'days-col is-slim', 'days-col is-slim', 'days-col is-slim is-today', 'days-col is-selected', 'days-col is-slim']
  )
  assert.equal([...html.matchAll(/<p class="days-empty">—<\/p>/g)].length, 6, 'a slim day says only —')
  assert.match(html, /data-action="show-day" data-day="2026-12-05" title="Open Sat 5 Dec"><span class="days-wd">Sat<\/span><span class="days-date">5<\/span><span class="n">2<\/span><\/button>/)
  assert.deepEqual([...html.matchAll(/data-action="open-entry" data-id="(\w+)"/g)].map((m) => m[1]), ['early', 'late'])
  assert.match(html, /class="mini is-selected"[^>]*data-id="late"/)
})

test('Days, 1 to 3: no column folds; a row is time, dot and title, then project · agent · status', () => {
  const running = entry('run', at(10), { endedAt: null, project: 'acme/api', agent: 'codex' })
  const html = daysHtml(
    spanDays('2026-12-05', 3).map((day) => ({ day, entries: day === '2026-12-05' ? [fix, running] : [] })),
    '2026-12-05',
    '2026-12-05',
    null
  )
  assert.match(html, /^<div class="days is-span-3">/)
  assert.ok(!html.includes('is-slim'))
  assert.equal([...html.matchAll(/<p class="days-empty">No entries<\/p>/g)].length, 2)
  assert.match(html, /<section class="days-col is-today is-selected">/)
  assert.match(
    html,
    new RegExp(
      `<span class="mini-head"><span class="mini-time">16:40</span><span class="mini-dot" data-slot="${colorSlot('acme/web')}" aria-hidden="true"></span></span><span class="mini-body"><span class="mini-title">Fix login &#60;redirect&#62; loop</span><span class="mini-meta">acme/web · claude · done</span></span>`
    )
  )
  assert.match(html, /class="mini is-running"[^]*<span class="mini-meta">acme\/api · codex · working…<\/span>/)
  assert.ok(!daysHtml([{ day: '2026-12-05', entries: [] }], '2026-12-05', '2026-12-05', null).includes('is-selected'), 'one day: nothing to mark')
})

test('Days header: the 1 · 2 · 3 · 7 control, arrows named by the span, and its title', () => {
  const week = spanHtml(7)
  assert.match(week, /^<div class="segmented is-4 is-quiet" role="radiogroup" aria-label="Days shown" data-index="3">/)
  assert.deepEqual([...week.matchAll(/data-action="span" data-value="(\d)"/g)].map((m) => m[1]), ['1', '2', '3', '7'])
  assert.match(week, /aria-checked="true" data-action="span" data-value="7" title="The week"/)
  assert.match(spanHtml(1), /data-index="0"[^]*aria-checked="true" data-action="span" data-value="1" title="1 day"/)
  assert.match(viewsHtml('days'), /^<div class="segmented is-3" role="radiogroup" aria-label="View" data-index="1">[^]*>Day<[^]*aria-checked="true" data-action="view" data-value="days">Days</)
  const head = centerHeadHtml('Sat 5 – Mon 7 Dec', '3 days', spanHtml(3))
  assert.match(head, /<span class="j-nav"><div class="segmented is-4 is-quiet"[^]*<\/div><button class="icon-btn" type="button" data-action="prev-day" aria-label="Previous 3 days" title="Previous 3 days \(←\)">/)

  const today = '2026-12-07'
  assert.equal(spanTitle(spanDays(today, 1), today), 'Mon 7 Dec')
  assert.equal(spanTitle(spanDays(today, 3), today), 'Sat 5 – Mon 7 Dec')
  assert.equal(spanTitle(spanDays('2026-12-01', 2), today), 'Mon 30 Nov – Tue 1 Dec')
  assert.equal(spanTitle(spanDays('2026-12-03', 7), today), '30 Nov – 6 Dec')
  assert.equal(spanTitle(spanDays('2026-12-09', 7), today), '7 – 13 Dec')
  assert.equal(spanTitle(spanDays('2027-01-01', 2), today), 'Thu 31 Dec – Fri 1 Jan 2027', 'the year shows where it is not this one')
  assert.equal(spanTitle(spanDays('2026-01-01', 7), today), '29 Dec 2025 – 4 Jan')
  assert.equal(spanTitle(spanDays('2025-12-03', 7), today), '1 – 7 Dec 2025')
})

test('stored view state: the former Week opens as Days; a missing or odd span shows 3 days; a missing appearance is light', () => {
  assert.deepEqual(parseUi(null), { filter: NO_FILTER, appearance: 'light', journal: { view: 'day', span: 3, filter: NO_FILTER } })
  const old = parseUi({ filter: NO_FILTER, journal: { view: 'week', filter: { ...NO_FILTER, project: 'acme/web' } } })
  assert.deepEqual(old.journal, { view: 'days', span: 3, filter: { ...NO_FILTER, project: 'acme/web' } })
  assert.equal(parseUi({ journal: { view: 'days', span: 7 } }).journal.span, 7)
  for (const span of [0, 4, '2', null, 2.5]) assert.equal(parseUi({ journal: { view: 'days', span } }).journal.span, 3, String(span))
  assert.equal(parseUi({ journal: { view: 'month' } }).journal.view, 'day')
  assert.equal(parseUi('broken').journal.view, 'day')
  assert.equal(parseUi({ filter: NO_FILTER, journal: { view: 'day' } }).appearance, 'light', 'stored before the toggle: light')
  assert.equal(parseUi({ appearance: 'auto' }).appearance, 'auto')
  assert.equal(parseUi({ appearance: 'dark' }).appearance, 'light')
})

test('theme toggle: one name, pressed while it matches Orca; the tooltip says what a click does', () => {
  const light = themeButtonHtml('light')
  assert.match(light, /^<button class="icon-btn theme-btn" type="button" data-action="theme" aria-label="Match Orca theme" aria-pressed="false" title="Match Orca theme">/)
  assert.ok(light.includes(LIGHT_ICON) && !light.includes(AUTO_ICON), 'the sun while light')
  const auto = themeButtonHtml('auto')
  assert.match(auto, /aria-label="Match Orca theme" aria-pressed="true" title="Always light">/)
  assert.ok(auto.includes(AUTO_ICON) && !auto.includes(LIGHT_ICON), 'the moon while matching')
})

test('summary shows counts until an agent writes one; asking replaces Summarize', () => {
  const d = digest([fix, entry('api', at(14), { project: 'acme/api', title: 'Rate limit' })])
  const quiet = cardHtml('Today', d, { summary: null, asking: null, expanded: false }, { scope: 'day' })
  assert.match(quiet, /<p class="card-line">2 entries · 2 projects/)
  assert.match(quiet, /data-action="summarize" data-scope="day"/)
  assert.ok(!quiet.includes('Rate limit'), 'the digest does not repeat the activities below')
  const asking = cardHtml('Today', d, { summary: null, asking: 'claude', expanded: false }, { scope: 'day' })
  assert.match(asking, /Asking claude…/)
  assert.ok(!asking.includes('data-action="summarize"'))
  const done = cardHtml('Today', d, { summary: { scope: 'day', name: '2026-12-05', text: '**Login** fixed', at: 1, agent: 'claude' }, asking: null, expanded: false }, { scope: 'day' })
  assert.match(done, /<div class="sum"><div class="md sum-text"><p><strong>Login<\/strong> fixed<\/p><\/div><\/div>/)
  assert.ok(!done.includes('sum-note'), 'unfiltered: no note')
  const narrowed = cardHtml('Today', digest([fix]), { summary: { scope: 'day', name: '2026-12-05', text: 'All of it', at: 1, agent: 'claude' }, asking: null, expanded: false }, { scope: 'day' }, 'Summary of the whole day')
  assert.match(narrowed, /<p class="card-line">1 entry · 1 project · 45m<\/p><p class="sum-note">Summary of the whole day<\/p><div class="sum">/, 'the digest follows the filters; the stored summary says it covers more')
  assert.ok(!cardHtml('Today', digest([]), { summary: null, asking: null, expanded: false }, { scope: 'day' }).includes('summarize'), 'nothing to summarize')
})

test('summary labels: the four `###` labels get their kind; other headings stay plain and text stays escaped', () => {
  const html = summaryHtml(['## acme/web', '### Achieved', '- Login works', '### In progress', '- Search', '### Done', '- [x] Fix it', '### To do', '- [ ] Ship it', '### Notes', '### Done later', '### <b>Done</b>', '- <img src=x onerror=alert(1)>'].join('\n'))
  assert.ok(html.startsWith('<p class="md-h md-h2">acme/web</p>'))
  const kinds = [['Achieved', 'achieved'], ['In progress', 'progress'], ['Done', 'done'], ['To do', 'todo']]
  for (const [label, kind] of kinds) assert.ok(html.includes(`<p class="md-h md-h3 md-kind kind-${kind}">${label}</p>`), label)
  assert.ok(html.includes('<p class="md-h md-h3">Notes</p>') && html.includes('<p class="md-h md-h3">Done later</p>'), 'other labels stay plain')
  assert.ok(html.includes('<p class="md-h md-h3">&#60;b&#62;Done&#60;/b&#62;</p>'), 'a label in markup is not a label')
  assert.ok(html.includes('<li class="d0">&#60;img src=x onerror=alert(1)&#62;</li>') && !html.includes('<img') && !html.includes('<b>'), 'markup stays escaped')
  const free = '# Notes\n\nSome **work**.\n\n- one\n- [x] two\n\n| a | b |\n| - | - |\n| 1 | 2 |'
  assert.equal(summaryHtml(free), renderMarkdown(free), 'other markdown renders as before')
})

test('summary card: a formatted summary leads with its Overview until More; a free-form one shows whole', () => {
  const d = digest([fix])
  const text = ['## Overview', '- Login is fixed', '', '## acme/web', '### Done', '- [x] Fix the login loop'].join('\n')
  const view = (t: string, expanded: boolean) => ({ summary: { scope: 'day' as const, name: '2026-12-05', text: t, at: 1, agent: 'claude' }, asking: null, expanded })
  const shut = cardHtml('Today', d, view(text, false), { scope: 'day' })
  assert.match(shut, /<div class="sum is-gist"><div class="md sum-text"><ul class="md-list"><li class="d0">Login is fixed<\/li><\/ul><\/div><\/div><div class="sum-foot"><button class="link sum-more" type="button" data-action="toggle-summary">More<\/button>/)
  assert.ok(!shut.includes('acme/web</p>') && !shut.includes('Overview'), 'only the gist while shut')
  const open = cardHtml('Today', d, view(text, true), { scope: 'day' })
  assert.match(open, /<div class="sum is-open"><div class="md sum-text"><p class="md-h md-h2">Overview<\/p><ul class="md-list"><li class="d0">Login is fixed<\/li><\/ul><p class="md-h md-h2">acme\/web<\/p><p class="md-h md-h3 md-kind kind-done">Done<\/p>/)
  assert.match(open, />Less<\/button>/)
  const free = '**Login** fixed\n\n- one\n- two'
  assert.ok(cardHtml('Today', d, view(free, false), { scope: 'day' }).includes(`<div class="sum"><div class="md sum-text">${renderMarkdown(free)}</div></div>`), 'free-form: whole, as before')
  const only = '## Overview\n- Just this'
  assert.ok(cardHtml('Today', d, view(only, false), { scope: 'day' }).includes(`<div class="sum"><div class="md sum-text">${summaryHtml(only)}</div></div>`), 'nothing past the Overview: whole')
})

test('summary card: Copy sits beside More for a written summary, names that summary rather than carrying its text, and shows its states', () => {
  const d = digest([fix])
  const view = (copied: 'ok' | 'failed' | null) => ({ summary: { scope: 'day' as const, name: '2026-12-05', text: '**Login** "fixed"', at: 1, agent: 'claude' }, asking: null, expanded: false, copied })
  const idle = cardHtml('Today', d, view(null), { scope: 'day' })
  assert.match(idle, /<div class="sum-foot"><button class="link sum-more" type="button" data-action="toggle-summary">More<\/button><button class="copy-btn" type="button" data-action="copy-summary" data-value="summary:day:2026-12-05" aria-label="Copy the summary as markdown">/)
  assert.ok(!/data-value="[^"]*Login/.test(idle), 'the action looks the summary up by its key')
  assert.match(cardHtml('Today', d, view('ok'), { scope: 'day' }), /<button class="copy-btn is-copied" type="button" data-action="copy-summary"[^>]*>.*Copied<\/span><\/button><\/div>/)
  const failed = cardHtml('Today', d, view('failed'), { scope: 'day' })
  assert.match(failed, /<button class="copy-btn is-failed" type="button" data-action="copy-summary"/)
  assert.ok(failed.includes('Copy failed'))
  const plain = cardHtml('Today', d, { summary: null, asking: null, expanded: false }, { scope: 'day' })
  assert.ok(!plain.includes('copy-summary') && !plain.includes('sum-foot'), 'the plain digest has nothing to copy')
})

test('filter pills: project and time menus, presets as minutes, and the quiet third pill', () => {
  assert.deepEqual(presetRange('morning', 0), { from: 360, to: 720 })
  assert.deepEqual(presetRange('night', 0), { from: 0, to: 360 })
  assert.deepEqual(presetRange('this-hour', 14 * 60 + 25), { from: 840, to: 900 })
  assert.deepEqual(presetRange('last-hour', 14 * 60 + 25), { from: 806, to: 866 }, 'the last hour includes the current minute')
  assert.equal(presetRange('any', 0), null)
  assert.equal(timeLabel({ from: 720, to: 1080 }), 'Afternoon')
  assert.equal(timeLabel({ from: 540, to: 660 }), '09:00–11:00')

  const projects = projectItems(['acme/web', 'acme/api'], { ...NO_FILTER, project: 'acme/docs' })
  assert.deepEqual(projects.items.map((i) => i.value), ['all', 'project:acme/docs', 'project:acme/web', 'project:acme/api'], 'a held project stays listed')
  assert.deepEqual(projects.current, ['project:acme/docs'])

  const otherDay = timeItems(NO_FILTER, false, 600)
  assert.deepEqual(otherDay.current, ['any'])
  assert.deepEqual(otherDay.items.filter((i) => i.disabled).map((i) => i.value), ['last-hour', 'this-hour'], 'relative hours are for today only')
  assert.deepEqual(timeItems({ ...NO_FILTER, time: { from: 360, to: 720 } }, true, 600).current, ['morning'])
  const custom = timeItems({ ...NO_FILTER, time: { from: 540, to: 660 } }, true, 600)
  assert.deepEqual(custom.current, ['custom'])
  assert.equal(custom.items[1].label, '09:00–11:00', 'a picked range shows right under Any time')

  const more = moreItems([fix], { ...NO_FILTER, agent: 'codex', session: 'abcdef123456' }, 'Research Umlando')
  assert.deepEqual(more.items.map((i) => i.value), ['agent:claude', 'agent:codex', 'kind:fix', 'session:abcdef123456'])
  assert.deepEqual(more.current, ['agent:codex', 'session:abcdef123456'])

  const quiet = filterBarHtml(NO_FILTER, {}, null)
  assert.match(quiet, /data-menu="f-project"[^]*All projects[^]*data-menu="f-time"[^]*Any time[^]*data-menu="f-more"/)
  assert.ok(!quiet.includes('pill-x') && !quiet.includes('filters-clear'))
  const set = filterBarHtml({ ...NO_FILTER, project: 'acme/web', time: { from: 360, to: 720 } }, {}, null)
  assert.match(set, /class="menu pill pill-project is-on"[^]*<span class="pill-text">acme\/web<\/span><span class="pill-x" role="button" data-action="clear-filter" data-key="project"/)
  assert.match(set, /<span class="pill-text">Morning<\/span><span class="pill-x"[^>]*data-key="time"/)
  assert.match(set, /data-action="clear-filter" data-key="all">Clear</, 'several on: one Clear')
  assert.match(filterBarHtml({ ...NO_FILTER, session: 'abcdef123456' }, {}, 'Research Umlando'), /pill-more is-on[^]*<span class="pill-text">Research Umlando<\/span>/)
})

test('live line and counts with All projects first; each group counts what the other filters keep', () => {
  assert.equal(liveHtml([]), '')
  assert.match(liveHtml([{ agent: 'claude', project: 'acme/api' }, { agent: 'codex', project: 'acme/docs' }]), /2 agents working<\/span><span class="sep"> · <\/span><span class="live-where">acme\/api, acme\/docs/)
  const api = entry('api', at(10), { project: 'acme/api', agent: 'codex', kind: 'feature' })
  const facets = { project: digest([fix, api]), agent: digest([fix]), kind: digest([fix]) }
  const counts = countsHtml(facets, { ...NO_FILTER, project: 'acme/web' })
  assert.match(counts, /class="count is-on" type="button" data-action="filter" data-key="project" data-value="acme\/web" aria-pressed="true"/)
  assert.match(counts, /data-value="acme\/api"[^]*?<span class="n">1</, 'other projects stay listed to switch to')
  assert.ok(!counts.includes('data-value="codex"'), 'agents count only what the project keeps')
  assert.match(countsHtml(facets, NO_FILTER), /<ul><li><button class="count is-all is-on"[^>]*data-value=""[^]*All projects<\/span><span class="n">2</)
})

test('first run: the MCP URL to copy, the server state and the way to the Guide', () => {
  assert.match(connectHtml(null, null), /http:\/\/127.0.0.1:41917\/mcp/)
  assert.match(connectHtml(null, null), /<button class="link" type="button" data-action="open-guide">Open the Guide<\/button>/)
  assert.match(connectHtml({ url: 'http://127.0.0.1:41917/mcp', listening: true, error: null }, null), /class="server is-ok"/)
  assert.match(connectHtml({ url: '', listening: false, error: 'Port 41917 is taken' }, 'ok'), /class="server is-error"[^]*Port 41917 is taken/)
  assert.match(connectHtml(null, 'ok'), /<button class="copy-btn is-copied" type="button" data-action="copy-url" data-value="http:\/\/127.0.0.1:41917\/mcp" aria-label="Copy the URL">/)
})

test('Summarize is a split button: the main click, and a ▾ listing this workspace’s sessions and agents to start', () => {
  const quiet = { summary: null, asking: null, expanded: false }
  const card = cardHtml('Today', digest([fix]), quiet, { scope: 'day', menu: null })
  assert.match(
    card,
    /<span class="split is-link"><button class="link" type="button" data-action="summarize" data-scope="day">Summarize<\/button><div class="menu split-menu" data-menu="summary"><button class="menu-button" type="button" data-action="menu" data-value="summary" aria-haspopup="listbox" aria-expanded="false" aria-label="Summarize in another session" title="Pick a session or start one">/
  )

  const targets = {
    sessions: [
      { terminalId: 't1', agent: 'claude', title: 'Fix <login>', busy: true },
      { terminalId: 't3', agent: 'omp', title: '', busy: false }
    ],
    auto: { kind: 'session', terminalId: 't3' } as const,
    agents: ['claude', 'codex']
  }
  const { items, current } = summaryItems(targets)
  assert.deepEqual(
    items.map((i) => [i.group, i.value, i.label, Boolean(i.disabled)]),
    [
      ['In this workspace', 'session:t1', 'claude · Fix <login>', false],
      ['In this workspace', 'session:t3', 'omp', false],
      ['New session', 'new:claude', 'claude', false],
      ['New session', 'new:codex', 'codex', false]
    ]
  )
  assert.deepEqual(current, ['session:t3'], 'where the main click runs is ticked')
  const list = menuListHtml('summary', items, current, 1)
  assert.match(
    list,
    /<div class="menu-group" role="presentation">In this workspace<\/div><button class="menu-item" type="button" role="option" tabindex="-1" aria-selected="false" data-action="menu-pick" data-menu="summary" data-value="session:t1"><span class="menu-tick"><\/span><span class="menu-label">claude · Fix &#60;login&#62;<\/span><span class="menu-hint">working<\/span><\/button>/,
    'a working session shows as working, and can still be picked'
  )
  assert.match(list, /class="menu-item is-active"[^>]*aria-selected="true"[^>]*data-value="session:t3">/)
  assert.match(list, /<div class="menu-group" role="presentation">New session<\/div><button[^>]*data-value="new:claude">/)
  assert.match(cardHtml('Today', digest([fix]), quiet, { scope: 'day', menu: list }), /aria-expanded="true"[^]*<div class="menu-list" role="listbox">/)
  assert.deepEqual(summaryItems({ ...targets, auto: null }).current, [], 'several sessions here: nothing is ticked, a person picks')

  const none = summaryItems({ sessions: [], auto: { kind: 'new', agent: 'codex' }, agents: ['claude', 'codex'] })
  assert.deepEqual(none.current, ['new:codex'])
  assert.match(
    menuListHtml('summary', none.items, none.current, 2),
    /In this workspace<\/div><div class="menu-empty" role="presentation">No agent here; pick one to start<\/div><div class="menu-group" role="presentation">New session<\/div>/
  )

  assert.match(askHtml('week', null, false), /^<span class="split is-btn"><button class="btn is-accent" type="button" data-action="summarize" data-scope="week">Summarize<\/button><div class="menu split-menu" data-menu="summary">/)
  const off = askHtml('project', null, true)
  assert.match(off, /data-scope="project" disabled>Summarize<\/button><div class="menu split-menu"><button class="menu-button" type="button" disabled/)
  assert.ok(!off.includes('data-menu="summary"'), 'nothing to summarize: the ▾ stays shut')
})

test('while asking, the agent shows, and hovering offers Cancel in the same spot', () => {
  assert.equal(
    askingHtml('claude'),
    '<button class="asking" type="button" data-action="cancel-summary" aria-label="Cancel: Asking claude…"><span class="asking-swap"><span class="asking-text">Asking claude…</span><span class="asking-cancel" aria-hidden="true">Cancel</span></span></button>'
  )
  assert.match(askingHtml(''), /<span class="asking-text">Asking…<\/span>/, 'before the worker names the agent')
  assert.equal(askHtml('day', 'omp', false), askingHtml('omp'))
  const card = cardHtml('Today', digest([fix]), { summary: null, asking: '', expanded: false }, { scope: 'day' })
  assert.ok(card.includes('data-action="cancel-summary"') && !card.includes('data-action="summarize"'))
})

test('details of an entry that made room say what was removed; text written since still shows', () => {
  const gone = detailsBodyHtml({ ...fix, files: [], commits: [], body: '', trimmed: 'text' }, V)
  assert.match(gone, /data-sec="trimmed"><h3 class="d-label">Removed<\/h3><p class="d-trimmed">This older entry’s text was removed, with any file and commit lists, to make room in the log: Orca gives a plugin 5 MiB\.<\/p>/)
  const lists = detailsBodyHtml({ ...fix, files: [], commits: [], body: 'Still here', trimmed: 'files' }, V)
  assert.match(lists, /Still here/)
  assert.match(lists, /This entry’s file and commit lists were removed/)
  assert.ok(!detailsBodyHtml(fix, V).includes('d-trimmed'))
})
