// Controller for the sidebar and the worklog tab: reads storage, paints view.ts and sends requests to the worker.
import { LIVE_KEY, parseLives, type Live } from '../capture'
import { GROUPING_KEY } from '../grouping'
import { Activities } from './activities'
import { dayKey, dayOf, DAYS_KEY, isKind, isStatus, matches, NO_FILTER, parseDays, parseProjects, PROJECTS_KEY, record, SERVER_KEY, UI_KEY, type Entry, type Filter, type Kind, type Status } from '../model'
import { parseRoom, ROOM_KEY, type Room } from '../room'
import { partOf, readDay } from '../store'
import {
  addDays,
  digest,
  NO_PROJECT,
  parsePending,
  parseSummary,
  parseTargets,
  PENDING_KEY,
  PENDING_MS,
  scopeDays,
  SUMMARY_AGENTS,
  summaryKey,
  summaryName,
  weekDays,
  weekKey,
  type Pending,
  type Scope,
  type Summary,
  type SummaryTarget,
  type SummaryTargets
} from '../summary'
import { parseCheck } from '../update'
import { addMonths, dayLabel, dayName, isSpan, minuteOfDay, monthOf, spanDays, spanTitle, stepSpan, weekStrip } from './calendar'
import { AGENT_BRIEF, guideHtml, guideNavHtml, NO_CHECK, type UpdateView } from './guide'
import { esc } from './html'
import { morphTo, repaint } from './paint'
import { saveView } from './save'
import {
  askHtml,
  calendarMenuHtml,
  cardHtml,
  centerHeadHtml,
  clockLayout,
  connectHtml,
  countsHtml,
  dayViewHtml,
  daysHtml,
  detailsBodyHtml,
  detailsNavHtml,
  emptyHtml,
  entryMenuItems,
  filterBarHtml,
  liveHtml,
  menuListHtml,
  monthHtml,
  moreItems,
  parseUi,
  presetRange,
  PREV_ICON,
  projectDaysHtml,
  projectItems,
  projectListHtml,
  spanHtml,
  summaryItems,
  themeButtonHtml,
  timeItems,
  timelineHtml,
  viewsHtml,
  weekStripHtml,
  type Copied,
  type EntryMenu,
  type Facets,
  type FilterKey,
  type MenuState,
  type Mode,
  type ServerInfo,
  type SummaryView,
  type Ui,
  type View
} from './view'

function parseServer(value: unknown): ServerInfo | null {
  const r = record(value)
  if (typeof r.listening !== 'boolean') return null
  return { url: typeof r.url === 'string' ? r.url : '', listening: r.listening, error: typeof r.error === 'string' ? r.error : null }
}

function element<T extends HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error(`page markup is missing ${selector}`)
  return found
}

/** Typing goes to inputs and textareas. */
const isTyping = (el: EventTarget | null): boolean => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement

const messageOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Something went wrong.')

/** Clipboard API first; the frame may refuse it, so fall back to a hidden field and execCommand. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.append(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  }
}

type EntryPatch = { title: string } | { kind: Kind | null } | { status: Status | null } | { project: string | null }
type Direction = -1 | 1

const STALE = Symbol('stale')
const MAX_CACHED_DAYS = 60
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent)
/** The sidebar's history item for the Guide; entry ids never start with `#`. */
const GUIDE_PAGE = '#guide'

/** Whether filters narrow what shows; `scoped`: the project is the view's own scope, not a narrowing. */
const narrowed = (f: Filter, scoped = false): boolean => Boolean((!scoped && f.project) || f.agent || f.kind || f.session || f.time)

export function startApp(mode: Mode): void {
  const errorBar = element('#error')
  const guideButton = element('#guide-btn')
  const themeHost = element('#theme-host')
  const detailsView = element('#details-view')
  const dNav = element('#d-nav')
  const dBody = element('#d-body')
  const activityTools = element('#activity-tools')
  const activities = new Activities(render, fail)
  const panel =
    mode === 'panel'
      ? {
          cal: element('#cal-host'),
          filters: element('#filters'),
          list: element('#list-view'),
          strip: element('#strip'),
          card: element('#card'),
          live: element('#live'),
          timeline: element('#timeline')
        }
      : null
  const journal =
    mode === 'journal'
      ? {
          views: element('#j-views'),
          filters: element('#j-filters'),
          live: element('#j-live'),
          ask: element('#j-ask'),
          month: element('#j-month'),
          counts: element('#j-counts'),
          main: element('#j-main'),
          head: element('#j-head'),
          card: element('#j-card'),
          center: element('#j-center')
        }
      : null

  let ui = parseUi(null)
  let days: Record<string, number> = {}
  /** Loaded days' entries, by day. */
  const entriesOf = new Map<string, Entry[]>()
  const summaries = new Map<string, Summary | null>()
  /** Keys being read; a read is dropped when a newer one of its key started. */
  const reads = new Map<string, number>()
  let lives: Live[] = []
  let pending: Pending[] = []
  let server: ServerInfo | null = null
  /** How full the storage is, and what old entries gave up for it. */
  let room: Room | null = null
  /** Where Summarize can run, as the worker last said. */
  let targets: SummaryTargets | null = null
  let targetsToken = 0
  /** The session last picked in the ▾ menu; the menu starts on it while it is still idle. */
  let lastSession: string | null = null
  /** Every project name the worker has seen, with when it was last seen. */
  let knownProjects: Record<string, number> = {}
  /** Summaries asked for whose `pending` item has not arrived yet, by storage key; `agent` is '' until the worker names it. */
  const asked = new Map<string, { agent: string; at: number }>()
  let loaded = false
  let now = Date.now()
  let today = dayOf(now)
  let day = today
  /** The month the calendar shows: the tab's left column, or the sidebar's popover (null until it first opens). */
  let month: string | null = mode === 'journal' ? monthOf(day) : null
  /** The open menu and its keyboard-highlighted item. */
  let menu: { name: string; active: number } | null = null
  let entryMenu: EntryMenu = 'root'
  /** Tab: the picked entry. Sidebar: `history[at]` is the open entry, null for the timeline. */
  let selectedId: string | null = null
  let detailId: string | null = null
  let history: (string | null)[] = [null]
  let at = 0
  let listScroll = 0
  let editingTitle = false
  let allFiles = false
  let expanded = false
  /** Copy feedback: the MCP URL (first run and the Guide), the Guide's instructions or the shown summary. */
  let copied: { what: 'url' | 'brief' | 'summary'; result: Copied } | null = null
  let copiedTimer: ReturnType<typeof setTimeout> | undefined
  /** Tab: the Guide shows in the right column instead of the picked entry. */
  let guideOpen = false
  /** The Guide's update check: asked only on a click, one at a time. */
  let updateCheck: UpdateView = NO_CHECK

  const view = (): View => (mode === 'panel' ? 'day' : ui.journal.view)
  const filterNow = (): Filter => (mode === 'panel' ? ui.filter : ui.journal.filter)
  const entriesFor = (d: string): Entry[] => entriesOf.get(d) ?? []
  const working = (): Live[] => lives.filter((l) => l.closedAt === null && l.workingSince !== null)
  const currentId = (): string | null => (mode === 'panel' ? (history[at] ?? null) : detailId)
  const copiedFor = (what: 'url' | 'brief' | 'summary'): Copied => (copied?.what === what ? copied.result : null)

  function flashCopied(what: 'url' | 'brief' | 'summary', ok: boolean): void {
    copied = { what, result: ok ? 'ok' : 'failed' }
    render()
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copied = null
      render()
    }, 1600)
  }

  function findEntry(id: string | null): Entry | undefined {
    if (!id) return undefined
    for (const list of entriesOf.values()) {
      const found = list.find((e) => e.id === id)
      if (found) return found
    }
    return undefined
  }

  /** The days the current view shows around `d`. */
  function rangeFor(d: string): string[] {
    const v = view()
    return v === 'day' ? [d] : v === 'days' ? spanDays(d, ui.journal.span) : scopeDays('project', d)
  }

  /** Project names for menus: those the worker keeps (ended work) and those of loaded entries (running ones too), latest first. */
  function projectNames(): string[] {
    const seen = new Map(Object.entries(knownProjects))
    for (const list of entriesOf.values()) for (const e of list) if (e.project) seen.set(e.project, Math.max(seen.get(e.project) ?? 0, e.endedAt ?? now))
    return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name)
  }

  /** What Summarize asks for here: in Days, the day for one, the week for seven, and nothing for 2 or 3; null in the project list too. */
  function scopeNow(): { scope: Scope; name: string; project: string | null } | null {
    const v = view()
    if (v === 'day') return { scope: 'day', name: summaryName('day', day), project: null }
    if (v === 'days') {
      const span = ui.journal.span
      if (span !== 1 && span !== 7) return null
      const scope: Scope = span === 1 ? 'day' : 'week'
      return { scope, name: summaryName(scope, day), project: null }
    }
    const project = ui.journal.filter.project
    return project === null ? null : { scope: 'project', name: summaryName('project', day, project), project }
  }

  function wantedDays(): Set<string> {
    const want = new Set(rangeFor(day))
    for (const l of working()) want.add(l.day)
    return want
  }

  function wantedSummaries(): Set<string> {
    const s = scopeNow()
    return new Set(s ? [summaryKey(s.scope, s.name)] : [])
  }

  /** The value of `key`, or STALE when a newer read of it started meanwhile. */
  async function latest<T>(key: string, read: () => Promise<T>): Promise<T | typeof STALE> {
    const n = (reads.get(key) ?? 0) + 1
    reads.set(key, n)
    try {
      const value = await read()
      return reads.get(key) === n ? value : STALE
    } finally {
      if (reads.get(key) === n) reads.delete(key)
    }
  }

  const stored = (key: string): Promise<unknown> => latest(key, () => orca.storage.get(key))

  async function loadDay(d: string): Promise<void> {
    // Days with nothing logged need no read.
    if (!days[d]) {
      entriesOf.set(d, [])
      return
    }
    const entries = await latest(dayKey(d), () => readDay(orca.storage, d))
    if (entries !== STALE) entriesOf.set(d, entries)
  }

  async function loadSummary(key: string): Promise<void> {
    const value = await stored(key)
    if (value === STALE) return
    const summary = parseSummary(value)
    summaries.set(key, summary)
    if (summary) asked.delete(key)
  }

  /** Reads what the view needs and is not loaded yet. */
  async function ensure(): Promise<void> {
    const want = wantedDays()
    const jobs: Promise<void>[] = []
    for (const d of want) if (!entriesOf.has(d) && !reads.has(dayKey(d))) jobs.push(loadDay(d))
    for (const key of wantedSummaries()) if (!summaries.has(key) && !reads.has(key)) jobs.push(loadSummary(key))
    if (entriesOf.size > MAX_CACHED_DAYS) for (const d of entriesOf.keys()) if (!want.has(d) && !findEntryIn(d)) entriesOf.delete(d)
    await Promise.all(jobs)
  }

  /** Whether `d` holds the open entry, which stays loaded. */
  const findEntryIn = (d: string): boolean => entriesFor(d).some((e) => e.id === currentId())

  const refresh = (): void => void ensure().then(render, fail)

  function fail(error: unknown): void {
    showError(messageOf(error))
  }

  function showError(message: string | null): void {
    errorBar.textContent = message ?? ''
    errorBar.hidden = message === null
  }

  /** Shows a refusal and reloads the day it was about. */
  function run(request: Promise<unknown>, about?: string): void {
    request.then(
      () => showError(null),
      (error: unknown) => {
        fail(error)
        if (about) void loadDay(about).then(render)
      }
    )
  }

  /** Last HTML per region, so unchanged regions are left alone. */
  const drawn = new WeakMap<HTMLElement, string>()
  /** `menus`: the region holds menus, whose lists ease in and out (paint.ts); others change in place. */
  function paint(el: HTMLElement, html: string, menus = false): void {
    if (drawn.get(el) === html) return
    if (menus) repaint(el, html)
    else morphTo(el, html)
    drawn.set(el, html)
  }

  /** Turns the clock's data attributes into position. */
  function place(root: HTMLElement): void {
    for (const el of root.querySelectorAll<HTMLElement>('[data-top]')) el.style.setProperty('--top', `${el.dataset.top}%`)
    for (const el of root.querySelectorAll<HTMLElement>('[data-height]')) el.style.setProperty('--height', `${el.dataset.height}%`)
    for (const el of root.querySelectorAll<HTMLElement>('[data-lane]')) el.style.setProperty('--lane', el.dataset.lane ?? '0')
    for (const el of root.querySelectorAll<HTMLElement>('[data-lanes]')) el.style.setProperty('--lanes', el.dataset.lanes ?? '1')
    const clock = root.querySelector<HTMLElement>('.clock')
    if (clock) clock.style.setProperty('--hours', clock.dataset.hours ?? '10')
  }

  /** "More" shows when the summary is cut or shows only its Overview; a cut one fades at its last line. */
  function fitSummary(root: HTMLElement): void {
    const text = root.querySelector<HTMLElement>('.sum-text')
    const more = root.querySelector<HTMLElement>('.sum-more')
    if (!text || !more) return
    const cut = !expanded && text.scrollHeight > text.clientHeight + 1
    text.classList.toggle('is-cut', cut)
    more.hidden = !expanded && !cut && !text.closest('.is-gist')
  }

  function summaryView(scope: Scope, name: string): SummaryView {
    const key = summaryKey(scope, name)
    const summary = summaries.get(key) ?? null
    const waiting = pending.find((p) => p.scope === scope && p.name === name && now - p.at < PENDING_MS && !(summary && summary.at >= p.at))
    const local = asked.get(key)
    const asking = waiting?.agent ?? (local && now - local.at < PENDING_MS ? local.agent : null)
    return { summary, asking, expanded, copied: copiedFor('summary') }
  }

  const workingView = (): { agent: string | null; project: string | null }[] =>
    working().map((l) => ({ agent: l.agent, project: findEntry(l.entryId)?.project ?? null }))

  /** How the held session reads: its title, else its agent and short id. */
  function sessionLabel(): string | null {
    const id = filterNow().session
    if (!id) return null
    for (const list of entriesOf.values()) {
      const e = list.find((x) => x.sessionId === id)
      if (e) return e.sessionTitle ?? `${e.agent ?? 'Session'} ${id.slice(0, 8)}`
    }
    return null
  }

  function menuOf(name: string): MenuState {
    const f = filterNow()
    if (name === 'f-project') return projectItems(projectNames(), f)
    if (name === 'f-time') return timeItems(f, day === today, minuteOfDay(now, today))
    if (name === 'f-more') return moreItems(rangeFor(day).flatMap(entriesFor), f, sessionLabel())
    if (name === 'summary') return targets ? summaryItems(targets) : { items: [], current: [] }
    if (name === 'organizer') return { items: SUMMARY_AGENTS.map((agent) => ({ value: agent, label: agent, group: 'New session' })), current: [] }
    const entry = findEntry(currentId())
    if (name === 'entry' && entry) return entryMenuItems(entry, entryMenu, projectNames())
    return { items: [], current: [] }
  }

  const listOf = (name: string): string | null => {
    if (menu?.name !== name) return null
    const { items, current } = menuOf(name)
    return menuListHtml(name, items, current, menu.active, 'Nothing to filter by yet')
  }

  function filtersHtml(): string {
    const lists: Partial<Record<FilterKey, string>> = {}
    for (const key of ['project', 'time', 'more'] as const) {
      const list = listOf(`f-${key}`)
      if (list) lists[key] = list
    }
    return filterBarHtml(filterNow(), lists, sessionLabel())
  }

  function render(): void {
    if (!loaded) return
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const action = focused?.dataset.action
    const wasOrganizing = focused && activityTools.contains(focused) && action?.startsWith('organize')
    const id = focused?.dataset.value ?? focused?.dataset.id
    if (panel) renderPanel(panel)
    if (journal) renderJournal(journal)
    if (wasOrganizing && !focused?.isConnected) {
      activityTools.querySelector<HTMLElement>('.organize .menu-button, .organize button:not(:disabled), [data-action="organize"]')?.focus({ preventScroll: true })
    }
    if (id && (action === 'group' || action === 'open-entry' || action === 'group-mode' || action === 'clock-entry' || action === 'separate')) {
      const attr = action === 'open-entry' || action === 'clock-entry' ? 'data-id' : 'data-value'
      document.querySelector<HTMLElement>(`[data-action=\"${action}\"][${attr}=\"${CSS.escape(id)}\"]`)?.focus({ preventScroll: true })
    }
  }

  /** `hint`: the tab's quiet line when entries are shown but none is picked. */
  function renderDetails(entry: Entry | undefined, hint = false): void {
    if (detailId !== entry?.id) detailsView.scrollTop = 0
    detailId = entry?.id ?? null
    if (!entry) {
      paint(dNav, '', true)
      paint(dBody, hint ? emptyHtml('Pick an entry to see what changed.') : '')
      return
    }
    paint(dNav, detailsNavHtml(entry, mode, today, listOf('entry')), true)
    const sessionOnly = entry.sessionId !== null && filterNow().session === entry.sessionId
    paint(dBody, detailsBodyHtml(entry, { editingTitle, allFiles, sessionOnly }))
    const area = dBody.querySelector<HTMLTextAreaElement>('#d-title-input')
    if (area) autosize(area)
  }

  function renderPanel(p: NonNullable<typeof panel>): void {
    const guide = currentId() === GUIDE_PAGE
    // An entry deleted meanwhile closes its details.
    if (!guide && currentId() && !findEntry(currentId())) {
      history = [null]
      at = 0
    }
    const entry = findEntry(currentId())
    paint(p.cal, calendarMenuHtml(day, today, menu?.name === 'calendar' ? month : null, days), true)
    guideButton.classList.toggle('is-on', guide)
    p.list.hidden = Boolean(entry) || guide
    detailsView.hidden = !entry && !guide
    if (guide) return renderGuide()
    if (entry) return renderDetails(entry)
    const all = entriesFor(day)
    const shown = all.filter((e) => matches(e, ui.filter, now))
    const ever = Object.keys(days).length > 0 || all.length > 0
    paint(p.strip, weekStripHtml(weekStrip(day, today, days), today))
    p.filters.hidden = !ever
    paint(p.filters, ever ? filtersHtml() : '', true)
    const whole = narrowed(ui.filter) ? 'Summary of the whole day' : null
    paint(p.card, ever ? cardHtml(dayName(day, today), digest(shown), summaryView('day', summaryName('day', day)), { scope: 'day', menu: listOf('summary') }, whole) : '', true)
    fitSummary(p.card)
    paint(p.live, liveHtml(workingView()))
    const tasks = activities.view(shown, ever ? JSON.stringify([day, ui.filter]) : '', null, false, false, listOf('organizer'), !!ui.filter.project)
    paint(activityTools, tasks.bar, true)
    const timeline = !ever
      ? connectHtml(server, copiedFor('url'))
      : shown.length
        ? tasks.list ?? timelineHtml(shown, null)
        : emptyHtml(all.length ? 'No entries match the filter.' : 'Nothing logged this day.')
    paint(p.timeline, timeline)
  }

  function renderJournal(j: NonNullable<typeof journal>): void {
    const v = ui.journal.view
    const f = ui.journal.filter
    const range = rangeFor(day)
    const all = range.flatMap(entriesFor)
    const shown = all.filter((e) => matches(e, f, now))
    const scope = scopeNow()
    const sv = scope ? summaryView(scope.scope, scope.name) : null
    const ever = Object.keys(days).length > 0 || all.length > 0
    paint(j.views, viewsHtml(v))
    paint(j.filters, ever ? filtersHtml() : '', true)
    // Days of 2 or 3 have no stored summary to ask for.
    paint(j.ask, v === 'days' && !scope ? '' : askHtml(scope?.scope ?? v, sv?.asking ?? null, !scope || (v === 'project' ? shown : all).length === 0, listOf('summary')), true)
    paint(j.live, liveHtml(workingView()))
    paint(j.month, monthHtml(month ?? monthOf(day), day, today, days))
    const facets: Facets = {
      project: digest(all.filter((e) => matches(e, { ...f, project: null }, now))),
      agent: digest(all.filter((e) => matches(e, { ...f, agent: null }, now))),
      kind: digest(all.filter((e) => matches(e, { ...f, kind: null }, now)))
    }
    paint(j.counts, countsHtml(facets, f))
    const showList = v === 'project' && f.project === null
    const activityScope = ever && !showList ? JSON.stringify([range, v, f]) : ''
    const picked = showList ? undefined : pick(shown)
    const tasks = activities.view(showList ? [] : shown, activityScope, picked?.id ?? null, v === 'day', v !== 'day', listOf('organizer'), !!f.project)
    paint(activityTools, tasks.bar, true)
    let head = ''
    let card = ''
    let center = ''
    if (!ever) {
      center = connectHtml(server, copiedFor('url'))
    } else if (v === 'day') {
      head = centerHeadHtml(esc(dayLabel(day, today)), 'day')
      card = cardHtml(dayName(day, today), digest(shown), summaryView('day', summaryName('day', day)), null, narrowed(f) ? 'Summary of the whole day' : null)
      const empty = all.length ? 'No entries match the filter.' : 'Nothing logged this day.'
      center = dayViewHtml(all.length ? clockLayout(all, day, now, f) : null, shown, picked?.id ?? null, empty, tasks.list)
    } else if (v === 'days') {
      const span = ui.journal.span
      head = centerHeadHtml(esc(spanTitle(range, today)), span === 1 ? 'day' : span === 7 ? 'week' : `${span} days`, spanHtml(span))
      const eyebrow = span === 7 ? `Week ${Number(weekKey(day).slice(-2))}` : span === 1 ? dayName(day, today) : `${span} days`
      const whole = narrowed(f) ? (span === 7 ? 'Summary of the whole week' : 'Summary of the whole day') : null
      card = cardHtml(eyebrow, digest(shown), sv ?? { summary: null, asking: null, expanded }, null, whole)
      center = tasks.list ?? daysHtml(
        range.map((d) => ({ day: d, entries: shown.filter((e) => e.day === d) })),
        today,
        day,
        picked?.id ?? null
      )
    } else if (f.project === null) {
      head = centerHeadHtml('Projects', 'day')
      center = projectListHtml(digest(shown).projects)
    } else {
      const back = `<button class="icon-btn" type="button" data-action="projects-back" aria-label="All projects" title="All projects (Esc)">${PREV_ICON}</button>`
      head = centerHeadHtml(`${back}<span class="j-project">${esc(f.project)}</span>`, 'day')
      if (sv) card = cardHtml(`Last ${range.length} days`, digest(shown), sv, null, narrowed(f, true) ? 'Summary of all its work in these days' : null)
      const groups = [...range].reverse().map((d) => ({ day: d, entries: shown.filter((e) => e.day === d) }))
      center = tasks.list ?? projectDaysHtml(
        groups.filter((g) => g.entries.length),
        today,
        picked?.id ?? null
      )
    }
    paint(j.head, head)
    paint(j.card, card)
    fitSummary(j.card)
    paint(j.center, center)
    place(j.center)
    guideButton.classList.toggle('is-on', guideOpen)
    if (guideOpen) return renderGuide()
    renderDetails(picked, showList && shown.length > 0)
  }

  function renderGuide(): void {
    paint(dNav, guideNavHtml(mode), true)
    paint(dBody, guideHtml(server, { url: copiedFor('url'), brief: copiedFor('brief') }, updateCheck, room))
  }

  /** Check for updates: the worker reads GitHub once; clicks while it does are ignored, and the button keeps focus. */
  function checkUpdate(): void {
    if (updateCheck.checking) return
    updateCheck = { check: null, checking: true }
    renderGuide()
    const row = dBody.querySelector('.guide-version')
    row?.scrollIntoView({ block: 'nearest' })
    void orca.plugin
      .request('version.check')
      .then(parseCheck, () => parseCheck(null))
      .then((check) => {
        updateCheck = { check, checking: false }
        if (mode === 'panel' ? currentId() !== GUIDE_PAGE : !guideOpen) return
        renderGuide()
        if (row?.contains(document.activeElement)) row.scrollIntoView({ block: 'nearest' })
      })
  }

  /** A fixed link of the Guide in the browser; where Orca cannot open one, the bar names it. */
  function openUrl(url: string): void {
    const shell = orca.shell
    if (!shell) return showError(`Open ${url} in your browser.`)
    shell.openExternal(url).then(
      () => showError(null),
      () => showError(`Couldn’t open ${url}. Open it in your browser.`)
    )
  }

  /** The tab's picked entry when it is shown, else the newest shown. */
  function pick(shown: readonly Entry[]): Entry | undefined {
    const chosen = shown.find((e) => e.id === selectedId)
    return chosen ?? shown.reduce<Entry | undefined>((latest, e) => !latest || e.startedAt > latest.startedAt ? e : latest, undefined)
  }

  function autosize(area: HTMLTextAreaElement): void {
    area.style.height = 'auto'
    area.style.height = `${area.scrollHeight}px`
  }

  function animate(el: Element | null, dx: number, duration = 180): void {
    if (!el) return
    const shift = reducedMotion.matches || dx === 0 ? 'none' : `translateX(${dx}px)`
    el.animate([{ opacity: 0, transform: shift }, { opacity: 1, transform: 'none' }], { duration: reducedMotion.matches ? 120 : duration, easing: EASE })
  }

  // Navigation

  let dayToken = 0
  /** Shows `next` once its entries are in, so nothing flashes empty; the sidebar leaves an open entry. */
  async function setDay(next: string): Promise<void> {
    const token = ++dayToken
    const from = day
    const fromWeek = weekDays(from)[0]
    const fromStart = rangeFor(from)[0]
    day = next
    // The calendar follows the day: the tab's column always, the sidebar's popover while open.
    if (month !== null) month = monthOf(next)
    selectedId = null
    expanded = false
    editingTitle = false
    allFiles = false
    const closing = mode === 'panel' && currentId() !== null
    await ensure().catch(fail)
    if (token !== dayToken) return
    if (closing) return navigate([null], 0, -1)
    render()
    if (next === from) return
    const dir: Direction = next > from ? 1 : -1
    if (panel) {
      if (weekDays(next)[0] !== fromWeek) animate(panel.strip, dir * 16)
      animate(panel.card, dir * 10)
      animate(panel.timeline, dir * 10)
    }
    if (journal && rangeFor(next)[0] !== fromStart) {
      journal.main.scrollTop = 0
      animate(journal.head, 0, 150)
      animate(journal.card, dir * 10)
      animate(journal.center, dir * 10)
    }
  }

  /** ←/→: a day, or in Days the span shown: 1, 2 or 3 days, or a week. */
  function step(dir: Direction): void {
    void setDay(view() === 'days' ? stepSpan(day, ui.journal.span, dir) : addDays(day, dir))
  }

  /** Sidebar: moves between the timeline, entries and the Guide like a browser; the new view comes in from its side. `still`: no slide, as on load. */
  function navigate(nextHistory: (string | null)[], nextAt: number, dir: Direction, still = false): void {
    const from = currentId()
    if (from === null) listScroll = scrollY
    history = nextHistory
    at = nextAt
    const to = currentId()
    if (from === to) return
    menu = null
    entryMenu = 'root'
    editingTitle = false
    allFiles = false
    render()
    scrollTo(0, to === null ? listScroll : 0)
    const focus = to === null && from ? panel?.timeline.querySelector<HTMLElement>(`[data-id="${CSS.escape(from)}"][data-action="open-entry"]`) : dNav.querySelector<HTMLElement>('button')
    focus?.focus({ preventScroll: true })
    if (!still) animate(to === null ? panel?.list ?? null : detailsView, dir * 24, 200)
  }

  function openEntry(id: string): void {
    if (mode === 'panel') return navigate([...history.slice(0, at + 1), id], at + 1, 1)
    if (selectedId === id && !guideOpen) return
    guideOpen = false
    selectedId = id
    menu = null
    entryMenu = 'root'
    editingTitle = false
    allFiles = false
    render()
    animate(dBody, 0, 150)
  }

  /** A block on the day clock: selects its entry and brings its row in the rundown into view. */
  function revealEntry(id: string): void {
    activities.reveal(id)
    if (selectedId === id && !guideOpen) render()
    else openEntry(id)
    const row = journal?.center.querySelector(`.rundown .entry[data-id="${CSS.escape(id)}"]`)
    row?.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' })
  }

  /** The Guide: the sidebar pushes it like an entry; the tab shows it in its right column. `still`: no slide, as on load. */
  function openGuide(still = false): void {
    if (mode === 'panel') {
      if (currentId() !== GUIDE_PAGE) navigate([...history.slice(0, at + 1), GUIDE_PAGE], at + 1, 1, still)
      return
    }
    if (guideOpen) return
    guideOpen = true
    menu = null
    entryMenu = 'root'
    editingTitle = false
    render()
    detailsView.scrollTop = 0
    if (!still) animate(detailsView, 0, 150)
  }

  function closeGuide(): void {
    if (mode === 'panel') return back()
    guideOpen = false
    render()
    animate(dBody, 0, 150)
  }

  /** The header's `?`: opens the Guide, or closes it when open. */
  function toggleGuide(): void {
    if (mode === 'panel' ? currentId() === GUIDE_PAGE : guideOpen) closeGuide()
    else openGuide()
  }

  function back(): void {
    if (at > 0) navigate(history, at - 1, -1)
  }

  function forward(): void {
    if (at < history.length - 1) navigate(history, at + 1, 1)
  }

  // Storage

  /** Light, or Orca's theme: the `dark` class on <html> counts only with `auto`. */
  function applyAppearance(): void {
    document.documentElement.dataset.appearance = ui.appearance
    paint(themeHost, themeButtonHtml(ui.appearance))
  }

  function saveUi(next: Ui): void {
    ui = next
    applyAppearance()
    render()
    void saveView(UI_KEY, ui).catch(fail)
  }

  function setFilter(next: Filter): void {
    saveUi(mode === 'panel' ? { ...ui, filter: next } : { ...ui, journal: { ...ui.journal, filter: next } })
    // A project view's summary follows the project.
    void ensure().then(render, fail)
  }

  /** A pill's pick: project and time replace; agent, kind and session toggle. */
  function pickFilter(name: string, value: string): void {
    const f = filterNow()
    if (name === 'f-project') return setFilter({ ...f, project: value.startsWith('project:') ? value.slice(8) : null })
    if (name === 'f-time') {
      if (value !== 'custom') setFilter({ ...f, time: value === 'any' ? null : presetRange(value, minuteOfDay(now, today)) })
      return
    }
    const split = value.indexOf(':')
    const key = value.slice(0, split)
    const picked = value.slice(split + 1)
    if (key === 'agent') setFilter({ ...f, agent: f.agent === picked ? null : picked })
    if (key === 'kind' && isKind(picked)) setFilter({ ...f, kind: f.kind === picked ? null : picked })
    if (key === 'session') setFilter({ ...f, session: f.session === picked ? null : picked })
  }

  /** `key`: a pill (`more` holds agent, kind and session), the session alone, or all. */
  function clearFilter(key: string | undefined): void {
    const f = filterNow()
    if (key === 'project') setFilter({ ...f, project: null })
    else if (key === 'time') setFilter({ ...f, time: null })
    else if (key === 'more') setFilter({ ...f, agent: null, kind: null, session: null })
    else if (key === 'session') setFilter({ ...f, session: null })
    else setFilter(NO_FILTER)
  }

  /** An hour on the clock: only that hour, again clears; Shift stretches the held range to take it in. */
  function pickHour(hour: number, extend: boolean): void {
    const f = filterNow()
    const from = hour * 60
    const to = Math.min(1440, from + 60)
    const held = f.time
    if (extend && held) setFilter({ ...f, time: { from: Math.min(held.from, from), to: Math.max(held.to, to) } })
    else if (held && held.from === from && held.to === to) setFilter({ ...f, time: null })
    else setFilter({ ...f, time: { from, to } })
  }

  /** `dx`: how the center comes in once its entries are read. */
  function setJournal(next: Partial<Ui['journal']>, dx: number): void {
    selectedId = null
    expanded = false
    ui = { ...ui, journal: { ...ui.journal, ...next } }
    void ensure().then(() => {
      saveUi(ui)
      if (!journal) return
      journal.main.scrollTop = 0
      animate(journal.main, dx, 170)
    }, fail)
  }

  /** Optimistic: shows the change, then sends it. */
  function update(entry: Entry, patch: EntryPatch): void {
    const list = entriesFor(entry.day)
    entriesOf.set(
      entry.day,
      list.map((e) => (e.id === entry.id ? { ...e, ...patch } : e))
    )
    render()
    run(orca.plugin.request('entries.update', { day: entry.day, id: entry.id, ...patch }), entry.day)
  }

  function remove(entry: Entry): void {
    entriesOf.set(
      entry.day,
      entriesFor(entry.day).filter((e) => e.id !== entry.id)
    )
    if (days[entry.day]) days = { ...days, [entry.day]: days[entry.day] - 1 }
    if (mode === 'panel') navigate([null], 0, -1)
    else selectedId = null
    render()
    run(orca.plugin.request('entries.remove', { day: entry.day, id: entry.id }), entry.day)
  }

  function saveTitle(area: HTMLTextAreaElement): void {
    const entry = findEntry(currentId())
    if (!editingTitle || !entry) return
    editingTitle = false
    const title = area.value.replace(/\s+/g, ' ').trim()
    if (title && title !== entry.title) update(entry, { title })
    else render()
  }

  /** Asks for the shown scope's summary: where the main click runs (no `target`), or where the ▾ menu picked. */
  function summarize(target: SummaryTarget | null = null): void {
    const s = scopeNow()
    if (!s) return
    const key = summaryKey(s.scope, s.name)
    // The worker names the agent of the main click; a pick names its own.
    const picked = target
    const agent = picked?.kind === 'new' ? picked.agent : picked ? (targets?.sessions.find((t) => t.terminalId === picked.terminalId)?.agent ?? '') : ''
    asked.set(key, { agent, at: Date.now() })
    render()
    orca.plugin.request('summary.ask', { scope: s.scope, day, project: s.project, ...(target ? { target } : {}) }).then(
      (result) => {
        const named = record(result).agent
        const local = asked.get(key)
        if (local && typeof named === 'string') asked.set(key, { ...local, agent: named })
        showError(null)
        render()
      },
      (error: unknown) => {
        asked.delete(key)
        fail(error)
        render()
      }
    )
  }

  /** Drops the shown scope's ask; whatever its agent still writes is not taken. */
  function cancelSummary(): void {
    const s = scopeNow()
    if (!s) return
    asked.delete(summaryKey(s.scope, s.name))
    pending = pending.filter((p) => !(p.scope === s.scope && p.name === s.name))
    render()
    orca.plugin.request('summary.cancel', { scope: s.scope, name: s.name }).then(
      () => showError(null),
      (error: unknown) => {
        fail(error)
        after(loadPending())
      }
    )
  }

  /** Asks the worker where Summarize can run, then calls `then` unless a newer ask or menu toggle came since. */
  function loadTargets(then: (t: SummaryTargets) => void): void {
    const token = ++targetsToken
    orca.plugin.request('summary.targets').then((value) => {
      if (token !== targetsToken) return
      targets = parseTargets(value)
      if (targets) then(targets)
    }, fail)
  }

  /** The main click: runs where the worker would; with several idle sessions here, opens the ▾ menu so a person picks theirs. */
  function startSummary(): void {
    loadTargets((t) => (t.auto ? summarize(t.auto) : openSummaryMenu(t)))
  }

  /** Opens the ▾ menu on the last picked session while it is still here, else on the main click's choice, else the first session. */
  function openSummaryMenu(t: SummaryTargets): void {
    const { items, current } = summaryItems(t)
    const at = (value: string): number => items.findIndex((i) => i.value === value && !i.disabled)
    const last = lastSession ? at(`session:${lastSession}`) : -1
    const first = items.findIndex((i) => i.value.startsWith('session:'))
    menu = { name: 'summary', active: last >= 0 ? last : current[0] ? at(current[0]) : first }
    render()
    focusTrigger('summary')
  }

  /** The ▾ beside Summarize: opens once the worker has said where it can run, so the list never jumps. */
  function toggleSummaryMenu(): void {
    if (menu?.name === 'summary') {
      ++targetsToken
      return toggleMenu('summary')
    }
    loadTargets(openSummaryMenu)
  }

  // Menus

  function focusTrigger(name: string): void {
    document.querySelector<HTMLElement>(`.menu[data-menu="${CSS.escape(name)}"] > .menu-button`)?.focus()
  }

  function toggleMenu(name: string): void {
    if (menu?.name === name) {
      menu = null
    } else {
      entryMenu = 'root'
      if (name === 'calendar') month = monthOf(day)
      const { items, current } = menuOf(name)
      menu = { name, active: name.startsWith('f-') ? Math.max(0, items.findIndex((i) => current.includes(i.value))) : -1 }
    }
    render()
    focusTrigger(name)
  }

  function closeMenu(): void {
    menu = null
    entryMenu = 'root'
    render()
  }

  function pickMenu(name: string, value: string): void {
    if (name === 'organizer') {
      menu = null
      activities.choose(value)
      focusTrigger(name)
      return
    }
    if (name.startsWith('f-')) {
      menu = null
      pickFilter(name, value)
      focusTrigger(name)
      return
    }
    if (name === 'summary') {
      menu = null
      const split = value.indexOf(':')
      const kind = value.slice(0, split)
      const id = value.slice(split + 1)
      if (kind === 'session') {
        lastSession = id
        summarize({ kind, terminalId: id })
      } else if (kind === 'new') summarize({ kind, agent: id })
      else render()
      return
    }
    const entry = findEntry(currentId())
    if (name !== 'entry' || !entry) return closeMenu()
    if (value.startsWith('sub:') || value === 'delete' || value === 'delete-cancel') {
      entryMenu = value === 'sub:kind' ? 'kind' : value === 'sub:status' ? 'status' : value === 'sub:project' ? 'project' : value === 'delete' ? 'confirm' : 'root'
      const { items, current } = menuOf(name)
      menu = { name, active: entryMenu === 'confirm' ? 1 : Math.max(0, items.findIndex((i) => current.includes(i.value))) }
      render()
      return
    }
    menu = null
    entryMenu = 'root'
    if (value === 'delete-confirm') return remove(entry)
    if (value.startsWith('kind:')) {
      const kind = value.slice(5)
      update(entry, { kind: isKind(kind) ? kind : null })
    } else if (value.startsWith('status:')) {
      const status = value.slice(7)
      update(entry, { status: isStatus(status) ? status : null })
    } else if (value.startsWith('project:')) {
      update(entry, { project: value.slice(8) || null })
    } else render()
    focusTrigger(name)
  }

  /** Arrows move the highlight, Enter picks, Escape closes (a submenu goes back first); true when the key was used. */
  function menuKey(event: KeyboardEvent): boolean {
    const m = menu
    if (!m || event.isComposing) return false
    if (event.key === 'Escape') {
      event.preventDefault()
      if (m.name === 'entry' && entryMenu !== 'root') {
        entryMenu = 'root'
        menu = { name: m.name, active: -1 }
        render()
      } else {
        closeMenu()
        focusTrigger(m.name)
      }
      return true
    }
    const { items } = menuOf(m.name)
    if (items.length === 0) return false
    const last = items.length - 1
    // Disabled items are passed over.
    const stepTo = (from: number, dir: 1 | -1): number => {
      let i = from
      for (let n = 0; n <= last; n++) {
        i = (i + dir + items.length) % items.length
        if (!items[i].disabled) return i
      }
      return from
    }
    let active = m.active
    if (event.key === 'ArrowDown') active = stepTo(active, 1)
    else if (event.key === 'ArrowUp') active = stepTo(active < 0 ? 0 : active, -1)
    else if (event.key === 'Home') active = stepTo(-1, 1)
    else if (event.key === 'End') active = stepTo(items.length, -1)
    else if (event.key === 'Enter' && items[active] && !items[active].disabled) {
      event.preventDefault()
      pickMenu(m.name, items[active].value)
      return true
    } else return false
    event.preventDefault()
    menu = { name: m.name, active }
    render()
    document.querySelector('.menu-list:not(.is-closing) .menu-item.is-active')?.scrollIntoView({ block: 'nearest' })
    return true
  }

  // Events

  // Pressing inside a list must not take focus from its trigger.
  document.addEventListener('mousedown', (event) => {
    if (event.target instanceof Element && event.target.closest('.menu-list')) event.preventDefault()
  })
  // Focus leaving a menu closes it.
  document.addEventListener('focusin', (event) => {
    if (menu && event.target instanceof Element && !event.target.closest('.menu')) closeMenu()
  })

  document.addEventListener('click', (event) => {
    const el = event.target instanceof Element ? event.target : null
    if (menu && !el?.closest('.menu, .menu-list')) closeMenu()
    const target = el?.closest<HTMLElement>('[data-action]')
    if (!target) return
    const value = target.dataset.value ?? ''
    const action = target.dataset.action
    if (activities.action(action ?? '', value)) {
      if (action === 'separate') activityTools.querySelector<HTMLElement>('[data-action="reset-groups"]')?.focus()
      if (action === 'reset-groups') activityTools.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
      if (target.dataset.action === 'organize-cancel') activityTools.querySelector<HTMLElement>('[data-action=\"organize\"]')?.focus()
      return
    }
    const entry = findEntry(currentId())
    switch (target.dataset.action) {
      case 'prev-day':
        step(-1)
        break
      case 'next-day':
        step(1)
        break
      case 'today':
        menu = null
        void setDay(today)
        break
      case 'pick-day':
        menu = null
        if (target.dataset.day) void setDay(target.dataset.day)
        break
      case 'show-day':
        if (target.dataset.day) {
          ui = { ...ui, journal: { ...ui.journal, view: 'day' } }
          void saveView(UI_KEY, ui).catch(fail)
          void setDay(target.dataset.day)
        }
        break
      case 'month':
        month = addMonths(month ?? monthOf(day), Number(value) || 0)
        render()
        break
      case 'menu':
        if (value === 'summary') toggleSummaryMenu()
        else toggleMenu(value)
        break
      case 'menu-pick':
        if (target.dataset.menu) pickMenu(target.dataset.menu, value)
        break
      case 'theme':
        saveUi({ ...ui, appearance: ui.appearance === 'light' ? 'auto' : 'light' })
        break
      case 'open-journal':
        run(orca.plugin.request('journal.open'))
        break
      case 'guide':
        toggleGuide()
        break
      case 'open-guide':
        openGuide()
        break
      case 'open-entry':
        if (target.dataset.id) openEntry(target.dataset.id)
        break
      case 'clock-entry':
        if (target.dataset.id) revealEntry(target.dataset.id)
        break
      case 'back':
        back()
        break
      case 'edit-title': {
        // Selecting text is not a click to edit.
        if (!entry || window.getSelection()?.toString()) break
        editingTitle = true
        render()
        const area = dBody.querySelector<HTMLTextAreaElement>('#d-title-input')
        area?.focus()
        area?.setSelectionRange(area.value.length, area.value.length)
        break
      }
      case 'cancel-summary':
        cancelSummary()
        break
      case 'summarize':
        startSummary()
        break
      case 'toggle-summary':
        expanded = !expanded
        render()
        break
      case 'link':
        event.preventDefault()
        if (target.dataset.href) void orca.shell?.openExternal(target.dataset.href)
        break
      case 'check-update':
        checkUpdate()
        break
      case 'open-url':
        if (target.dataset.href) openUrl(target.dataset.href)
        break
      case 'entry-open':
        if (entry) run(orca.plugin.request('entry.open', { day: entry.day, id: entry.id }))
        break
      case 'entry-resume':
        if (entry) run(orca.plugin.request('entry.resume', { day: entry.day, id: entry.id }))
        break
      case 'all-files':
        allFiles = true
        render()
        break
      case 'copy-url':
        void copyText(value).then((ok) => flashCopied('url', ok))
        break
      case 'copy-brief':
        void copyText(AGENT_BRIEF).then((ok) => flashCopied('brief', ok))
        break
      case 'copy-summary': {
        // The button names the summary its card shows; copy that one's markdown.
        const text = summaries.get(value)?.text
        if (text) void copyText(text).then((ok) => flashCopied('summary', ok))
        break
      }
      case 'clear-filter':
        clearFilter(target.dataset.key)
        break
      case 'only-session':
        if (value) setFilter({ ...filterNow(), session: value })
        break
      case 'hour':
        pickHour(Number(target.dataset.hour), event.shiftKey)
        break
      case 'filter': {
        const key = target.dataset.key
        const f = ui.journal.filter
        if (key === 'project') setFilter({ ...f, project: !value || f.project === value ? null : value })
        if (key === 'agent') setFilter({ ...f, agent: f.agent === value ? null : value })
        if (key === 'kind' && isKind(value)) setFilter({ ...f, kind: f.kind === value ? null : value })
        break
      }
      case 'view':
        if ((value === 'day' || value === 'days' || value === 'project') && value !== ui.journal.view) setJournal({ view: value }, 0)
        break
      case 'span': {
        const span = Number(value)
        if (isSpan(span) && span !== ui.journal.span) setJournal({ span }, 0)
        break
      }
      case 'pick-project':
        setJournal({ filter: { ...ui.journal.filter, project: value } }, 12)
        break
      case 'projects-back':
        setJournal({ filter: { ...ui.journal.filter, project: null } }, -12)
        break
    }
  })

  // The title editor: Enter saves, Escape restores, leaving saves.
  dBody.addEventListener('keydown', (event) => {
    const area = event.target
    if (!(area instanceof HTMLTextAreaElement) || area.id !== 'd-title-input' || event.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      saveTitle(area)
      dBody.querySelector<HTMLElement>('[data-action="edit-title"]')?.focus()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      editingTitle = false
      render()
      dBody.querySelector<HTMLElement>('[data-action="edit-title"]')?.focus()
    }
  })
  dBody.addEventListener('input', (event) => {
    if (event.target instanceof HTMLTextAreaElement) autosize(event.target)
  })
  dBody.addEventListener('focusout', (event) => {
    if (event.target instanceof HTMLTextAreaElement && event.target.id === 'd-title-input') saveTitle(event.target)
  })

  document.addEventListener('keydown', (event) => {
    if (menu && menuKey(event)) return
    if (isTyping(event.target) || event.isComposing) return
    // Cmd+[ and Cmd+] (Ctrl elsewhere): back and forward in the sidebar.
    const command = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
    if (command && !event.altKey && !event.shiftKey && mode === 'panel') {
      if (event.key === '[' || event.code === 'BracketLeft') back()
      else if (event.key === ']' || event.code === 'BracketRight') forward()
      else return
      event.preventDefault()
      return
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && event.target instanceof HTMLButtonElement) {
      const list = event.target.closest('.tasks')
      if (list) {
        event.preventDefault()
        const rows = [...list.querySelectorAll<HTMLButtonElement>('.task-head, .entry-main')]
        const index = rows.indexOf(event.target.closest('.task-heading')?.querySelector<HTMLButtonElement>('.task-head') ?? event.target)
        rows[index + (event.key === 'ArrowUp' ? -1 : 1)]?.focus()
        return
      }
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      // The view switch's own arrows stay with it.
      if (event.target instanceof HTMLElement && event.target.closest('.segmented')) {
        event.preventDefault()
        const next = event.key === 'ArrowLeft' ? event.target.previousElementSibling : event.target.nextElementSibling
        if (next instanceof HTMLButtonElement) {
          next.focus()
          next.click()
        }
        return
      }
      event.preventDefault()
      step(event.key === 'ArrowLeft' ? -1 : 1)
    } else if (event.key === 't' || event.key === 'T') {
      void setDay(today)
    } else if (event.key === 'Escape') {
      if (!activityTools.closest('[hidden]') && activities.cancel()) {
        render()
        activityTools.querySelector<HTMLElement>('[data-action=\"organize\"]')?.focus()
      } else if (mode === 'panel') back()
      else if (guideOpen) closeGuide()
      else if (ui.journal.view === 'project' && ui.journal.filter.project !== null) setJournal({ filter: { ...ui.journal.filter, project: null } }, -12)
    }
  })

  // Mouse back and forward buttons.
  document.addEventListener('mouseup', (event) => {
    if (mode !== 'panel' || (event.button !== 3 && event.button !== 4)) return
    event.preventDefault()
    if (event.button === 3) back()
    else forward()
  })

  // Loading

  async function loadDays(): Promise<void> {
    const value = await stored(DAYS_KEY)
    if (value === STALE) return
    days = parseDays(value)
    // A day whose count moved is read again.
    await Promise.all([...wantedDays()].filter((d) => (days[d] ?? 0) !== entriesFor(d).length).map(loadDay))
  }

  async function loadLives(): Promise<void> {
    const value = await stored(LIVE_KEY)
    if (value !== STALE) lives = parseLives(value)
  }

  async function loadPending(): Promise<void> {
    const value = await stored(PENDING_KEY)
    if (value === STALE) return
    pending = parsePending(value)
    for (const p of pending) asked.delete(summaryKey(p.scope, p.name))
  }

  async function loadServer(): Promise<void> {
    const value = await stored(SERVER_KEY)
    if (value !== STALE) server = parseServer(value)
  }

  async function loadRoom(): Promise<void> {
    const value = await stored(ROOM_KEY)
    if (value !== STALE) room = parseRoom(value)
  }

  async function loadUi(): Promise<void> {
    const value = await stored(UI_KEY)
    if (value === STALE) return
    ui = parseUi(value)
    applyAppearance()
  }

  async function loadGrouping(): Promise<void> {
    const value = await stored(GROUPING_KEY)
    if (value !== STALE) activities.load(value)
  }

  async function loadProjects(): Promise<void> {
    const value = await stored(PROJECTS_KEY)
    if (value !== STALE) knownProjects = parseProjects(value)
  }

  const after = (job: Promise<void>): void => void job.then(ensure).then(render, fail)

  orca.storage.onDidChange(({ key }) => {
    const part = partOf(key)
    if (key === DAYS_KEY) after(loadDays())
    else if (part) {
      const d = part.day
      if (wantedDays().has(d) || findEntryIn(d)) after(loadDay(d))
      else entriesOf.delete(d)
    } else if (key === LIVE_KEY) after(loadLives())
    else if (key === PENDING_KEY) after(loadPending())
    else if (key === SERVER_KEY) after(loadServer())
    else if (key === ROOM_KEY) after(loadRoom())
    else if (key === UI_KEY) after(loadUi())
    else if (key === GROUPING_KEY) after(loadGrouping())
    else if (key === PROJECTS_KEY) after(loadProjects())
    else if (key.startsWith('summary:')) {
      if (wantedSummaries().has(key)) after(loadSummary(key))
      else summaries.delete(key)
    }
  })

  // The clock's now, running work and the day rolling over.
  setInterval(() => {
    now = Date.now()
    const next = dayOf(now)
    if (next !== today) {
      if (day === today) day = next
      today = next
      refresh()
    } else render()
  }, 30_000)

  async function start(): Promise<void> {
    await Promise.all([loadUi(), loadDays(), loadLives(), loadPending(), loadServer(), loadRoom(), loadProjects(), loadGrouping()])
    server ??= parseServer(await orca.plugin.request('server.info').catch(() => null))
    await ensure()
    loaded = true
    render()
    // A fresh install opens the Guide once, before the panel shows; the worker decides and keeps the flag.
    if (mode === 'panel' && record(await orca.plugin.request('guide.firstRun').catch(() => null)).show === true) openGuide(true)
  }

  // The light default, as the page opened, until the stored choice is read.
  applyAppearance()
  start()
    .catch(fail)
    .finally(() => document.body.classList.add('is-ready'))
}
