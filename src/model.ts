// Work log entries: their shape, days, reports agents write and filters.

export const KINDS = ['feature', 'fix', 'refactor', 'docs', 'test', 'chore', 'research', 'review'] as const
export type Kind = (typeof KINDS)[number]

/** Where the work stands; null while it runs or when nobody said. */
export const STATUSES = ['done', 'partial', 'blocked', 'failed'] as const
export type Status = (typeof STATUSES)[number]

export type Commit = { sha: string; subject: string }

export type Entry = {
  id: string
  /** Local YYYY-MM-DD of `startedAt`; the entry stays on that day. */
  day: string
  startedAt: number
  /** Null while the agent still works on it. */
  endedAt: number | null
  /** `agent` once an agent reported it; `auto` while only captured. */
  source: 'auto' | 'agent'
  title: string
  body: string
  kind: Kind | null
  status: Status | null
  project: string | null
  repo: string | null
  workspaceId: string | null
  workspace: string | null
  branch: string | null
  agent: string | null
  paneKey: string | null
  terminalId: string | null
  sessionId: string | null
  runId?: string
  capturedTitle?: string
  outcome?: string
  paused?: 'blocked' | 'waiting'
  edited?: boolean
  reportKey?: string
  reportedAt?: number
  /** The agent session's own title, from Orca's session history. */
  sessionTitle: string | null
  files: string[]
  commits: Commit[]
  links: string[]
  labels: string[]
  next: string[]
  activeMs: number
  /** What it gave up to make room: its text with any lists, or only its file and commit lists. */
  trimmed?: 'files' | 'text'
}

/** Entry count per day, for the calendar. */
export const DAYS_KEY = 'days'
/** A day's entries up to 0.2.1; newer ones are in numbered parts beside it, `day:2026-12-05:1` (store.ts). */
export const dayKey = (day: string): string => `day:${day}`
/** Where the MCP server listens, or why it does not. */
export const SERVER_KEY = 'server'
/** The panels' own view state. */
export const UI_KEY = 'ui'
export const AUTO_SETTING = 'capture.auto'
export const AGENT_SETTING = 'summary.agent'

export const TITLE_MAX = 200
export const BODY_MAX = 20_000
const ITEM_MAX = 300
const LIST_MAX = 20
export const FILES_MAX = 200
export const COMMITS_MAX = 50

export class InvalidInput extends Error {}

const pad = (n: number): string => String(n).padStart(2, '0')

/** The local calendar day of a time, as YYYY-MM-DD. */
export function dayOf(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00`))

export const isKind = (value: unknown): value is Kind => KINDS.includes(value as Kind)
export const isStatus = (value: unknown): value is Status => STATUSES.includes(value as Status)

/** A JSON object's fields; anything else reads as no fields. */
export const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
const str = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])
const num = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

/** One stored entry, or null when it is too broken to show. */
export function parseEntry(value: unknown): Entry | null {
  const v = record(value)
  const id = str(v.id)
  const startedAt = num(v.startedAt, NaN)
  if (!id || Number.isNaN(startedAt)) return null
  return {
    id,
    day: isDay(v.day) ? v.day : dayOf(startedAt),
    startedAt,
    endedAt: typeof v.endedAt === 'number' ? v.endedAt : null,
    source: v.source === 'agent' ? 'agent' : 'auto',
    title: str(v.title) ?? 'Untitled',
    body: typeof v.body === 'string' ? v.body : '',
    kind: isKind(v.kind) ? v.kind : null,
    status: isStatus(v.status) ? v.status : null,
    project: str(v.project),
    repo: str(v.repo),
    workspaceId: str(v.workspaceId),
    workspace: str(v.workspace),
    branch: str(v.branch),
    agent: str(v.agent),
    paneKey: str(v.paneKey),
    terminalId: str(v.terminalId),
    sessionId: str(v.sessionId),
    ...(str(v.runId) && { runId: String(v.runId) }),
    ...(str(v.capturedTitle) && { capturedTitle: String(v.capturedTitle) }),
    ...(str(v.outcome) && { outcome: String(v.outcome) }),
    ...(v.paused === 'blocked' || v.paused === 'waiting' ? { paused: v.paused } : {}),
    ...(v.edited === true && { edited: true }),
    ...(str(v.reportKey) && { reportKey: String(v.reportKey), reportedAt: num(v.reportedAt, 0) }),
    sessionTitle: str(v.sessionTitle),
    files: strings(v.files),
    commits: (Array.isArray(v.commits) ? v.commits : []).flatMap((c) => {
      const commit = record(c)
      const sha = str(commit.sha)
      return sha ? [{ sha, subject: typeof commit.subject === 'string' ? commit.subject : '' }] : []
    }),
    links: strings(v.links),
    labels: strings(v.labels),
    next: strings(v.next),
    activeMs: num(v.activeMs, 0),
    ...(v.trimmed === 'files' || v.trimmed === 'text' ? { trimmed: v.trimmed } : {})
  }
}

export const parseEntries = (value: unknown): Entry[] =>
  (Array.isArray(value) ? value : []).flatMap((v) => parseEntry(v) ?? [])

export function parseDays(value: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [day, count] of Object.entries(record(value))) if (isDay(day) && typeof count === 'number' && count > 0) out[day] = count
  return out
}

export function newEntry(id: string, startedAt: number, fields: Partial<Omit<Entry, 'id' | 'startedAt' | 'day'>> = {}): Entry {
  return {
    id,
    day: dayOf(startedAt),
    startedAt,
    endedAt: null,
    source: 'auto',
    title: 'Untitled',
    body: '',
    kind: null,
    status: null,
    project: null,
    repo: null,
    workspaceId: null,
    workspace: null,
    branch: null,
    agent: null,
    paneKey: null,
    terminalId: null,
    sessionId: null,
    sessionTitle: null,
    files: [],
    commits: [],
    links: [],
    labels: [],
    next: [],
    activeMs: 0,
    ...fields
  }
}

/** What an agent sends to record its work; `cwd` ties it to a workspace. */
export type Report = {
  title: string
  body?: string
  kind?: Kind
  status?: Status
  next?: string[]
  labels?: string[]
  links?: string[]
  cwd?: string
  sessionId?: string
  paneKey?: string
  runId?: string
  reportId?: string
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

function textList(value: unknown, name: string, clean: (item: string) => string): string[] | undefined {
  if (value === undefined || value === null) return undefined
  const items = typeof value === 'string' ? [value] : value
  if (!Array.isArray(items) || !items.every((item) => typeof item === 'string')) throw new InvalidInput(`${name} must be a list of strings`)
  const cleaned = [...new Set(items.map(clean).filter(Boolean))]
  if (cleaned.length > LIST_MAX) throw new InvalidInput(`${name} takes at most ${LIST_MAX} items`)
  if (cleaned.some((item) => item.length > ITEM_MAX)) throw new InvalidInput(`each of ${name} must be under ${ITEM_MAX} characters`)
  return cleaned
}

export const cleanLabel = (label: string): string =>
  label
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-')

function cleanLink(link: string): string {
  const url = link.trim()
  if (!/^https?:\/\/\S+$/i.test(url)) throw new InvalidInput(`links must be http(s) URLs, not "${url}"`)
  return url
}

/** Checks a report; throws InvalidInput saying what to fix. */
export function parseReport(input: unknown): Report {
  const v = record(input)
  if (typeof v.title !== 'string' || !oneLine(v.title)) throw new InvalidInput('title is required: one line saying what was done')
  const title = oneLine(v.title)
  if (title.length > TITLE_MAX) throw new InvalidInput(`title must be under ${TITLE_MAX} characters`)
  if (v.body !== undefined && v.body !== null && typeof v.body !== 'string') throw new InvalidInput('body must be markdown text')
  const body = typeof v.body === 'string' ? v.body.trim() : undefined
  if (body && body.length > BODY_MAX) throw new InvalidInput(`body must be under ${BODY_MAX} characters`)
  if (v.kind !== undefined && v.kind !== null && !isKind(v.kind)) throw new InvalidInput(`kind must be one of ${KINDS.join(', ')}`)
  if (v.status !== undefined && v.status !== null && !isStatus(v.status)) throw new InvalidInput(`status must be one of ${STATUSES.join(', ')}`)
  if (v.cwd !== undefined && v.cwd !== null && typeof v.cwd !== 'string') throw new InvalidInput('cwd must be the absolute path you work in')
  const report: Report = { title }
  if (body) report.body = body
  if (isKind(v.kind)) report.kind = v.kind
  if (isStatus(v.status)) report.status = v.status
  const next = textList(v.next, 'next', oneLine)
  const labels = textList(v.labels, 'labels', cleanLabel)
  const links = textList(v.links, 'links', cleanLink)
  if (next) report.next = next
  if (labels) report.labels = labels
  if (links) report.links = links
  if (typeof v.cwd === 'string' && v.cwd.trim()) {
    report.cwd = v.cwd.trim()
    if (!/^(?:\/|[a-z]:[\\/]|\\\\)/i.test(report.cwd)) throw new InvalidInput('cwd must be an absolute path')
  }
  for (const key of ['sessionId', 'paneKey', 'runId', 'reportId'] as const) {
    const id = v[key]
    if (id == null) continue
    if (typeof id !== 'string' || !id.trim() || id.length > ITEM_MAX) throw new InvalidInput(`${key} must be a short identifier`)
    report[key] = id.trim()
  }
  return report
}

const union = (a: readonly string[], b: readonly string[] | undefined): string[] => [...new Set([...a, ...(b ?? [])])]

/** A report can fill a capture once; another report needs its own entry. */
export function applyReport(entry: Entry, report: Report): Entry {
  if (entry.source === 'agent' || entry.edited) throw new InvalidInput('This activity already has a report or edits')
  return {
    ...entry,
    source: 'agent',
    ...(entry.paneKey && { capturedTitle: entry.capturedTitle ?? entry.title }),
    title: report.title,
    body: report.body ?? entry.body,
    kind: report.kind ?? entry.kind,
    status: report.status ?? entry.status,
    next: report.next ?? entry.next,
    labels: union(entry.labels, report.labels),
    links: union(entry.links, report.links)
  }
}

/** Edits a person makes in the panel. */
export type Patch = { title?: string; body?: string; kind?: Kind | null; status?: Status | null; labels?: string[]; next?: string[]; project?: string | null }

export function parsePatch(input: unknown): Patch {
  const v = record(input)
  const patch: Patch = {}
  if (v.title !== undefined) {
    if (typeof v.title !== 'string' || !oneLine(v.title)) throw new InvalidInput('title must be a line of text')
    if (oneLine(v.title).length > TITLE_MAX) throw new InvalidInput(`title must be under ${TITLE_MAX} characters`)
    patch.title = oneLine(v.title)
  }
  if (v.body !== undefined) {
    if (typeof v.body !== 'string') throw new InvalidInput('body must be markdown text')
    if (v.body.length > BODY_MAX) throw new InvalidInput(`body must be under ${BODY_MAX} characters`)
    patch.body = v.body
  }
  if (v.kind !== undefined) {
    if (v.kind !== null && !isKind(v.kind)) throw new InvalidInput(`kind must be one of ${KINDS.join(', ')} or null`)
    patch.kind = v.kind
  }
  if (v.status !== undefined) {
    if (v.status !== null && !isStatus(v.status)) throw new InvalidInput(`status must be one of ${STATUSES.join(', ')} or null`)
    patch.status = v.status
  }
  if (v.labels !== undefined) patch.labels = textList(v.labels, 'labels', cleanLabel) ?? []
  if (v.next !== undefined) patch.next = textList(v.next, 'next', oneLine) ?? []
  if (v.project !== undefined) {
    if (v.project !== null && (typeof v.project !== 'string' || !oneLine(v.project))) throw new InvalidInput('project must be a name or null')
    if (typeof v.project === 'string' && oneLine(v.project).length > ITEM_MAX) throw new InvalidInput(`project must be under ${ITEM_MAX} characters`)
    patch.project = typeof v.project === 'string' ? oneLine(v.project) : null
  }
  return patch
}

/** Minutes of the day, `from` included and `to` not: 0 to 1440. */
export type TimeRange = { from: number; to: number }

export type Filter = { project: string | null; agent: string | null; kind: Kind | null; session: string | null; time: TimeRange | null }
export const NO_FILTER: Filter = { project: null, agent: null, kind: null, session: null, time: null }

const minuteOf = (ms: number): number => {
  const d = new Date(ms)
  return d.getHours() * 60 + d.getMinutes()
}

/** The minutes of its own day an entry covers; a running one reaches `now`, one that ran past midnight reaches the day's end. */
export function spanOf(entry: Entry, now: number): TimeRange {
  const from = minuteOf(entry.startedAt)
  const end = entry.endedAt ?? now
  return { from, to: Math.max(from, dayOf(end) === entry.day ? minuteOf(end) : 1440) }
}

/** Whether an entry passes a filter; a time range keeps entries whose span touches it. */
export function matches(entry: Entry, filter: Filter, now = Date.now()): boolean {
  if (filter.project && entry.project !== filter.project) return false
  if (filter.agent && entry.agent !== filter.agent) return false
  if (filter.kind && entry.kind !== filter.kind) return false
  if (filter.session && entry.sessionId !== filter.session) return false
  if (!filter.time) return true
  const span = spanOf(entry, now)
  return span.from < filter.time.to && span.to >= filter.time.from
}

export function parseFilter(value: unknown): Filter {
  const v = record(value)
  const time = record(v.time)
  const range =
    typeof time.from === 'number' && typeof time.to === 'number' && time.from >= 0 && time.to <= 1440 && time.from < time.to
      ? { from: time.from, to: time.to }
      : null
  return { project: str(v.project), agent: str(v.agent), kind: isKind(v.kind) ? v.kind : null, session: str(v.session), time: range }
}

/** Every project name entries used, with when it was last seen, for the project menus. */
export const PROJECTS_KEY = 'projects'

export function parseProjects(value: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [name, at] of Object.entries(record(value))) if (name && typeof at === 'number') out[name] = at
  return out
}

/** Spinner frames, bullets and leading punctuation such as a prompt's `>` before a tag. */
const LEAD = /^[\s\u2800-\u28ff\u2580-\u259f\u25a0-\u25ff\u2700-\u27bf*·•.>»›|:~\-–—]+/u
const EMOJI = /[\p{Extended_Pictographic}\u{fe0f}\u{200d}]/gu

/**
 * A readable title from an agent's terminal or session title: no spinner, emoji, leading `>` or
 * punctuation, agent prefix, all-caps tag or trailing workspace name. Empty when nothing is left
 * that says more than the agent's name.
 */
export function cleanTitle(raw: string, agent: string | null, workspace: string | null): string {
  let title = raw.replace(EMOJI, '').replace(/[\u2800-\u28ff]/gu, '').replace(LEAD, '').trim()
  title = title.replace(/^(?:π\s*[-|:]?|(?:oc|pi|omp|claude|codex|opencode)\s*[-|:])\s*/i, '').replace(LEAD, '').trim()
  title = title.replace(/^[A-Z][A-Z0-9]{1,15}:\s+/, '').trim()
  if (workspace) {
    const tail = ` - ${workspace}`
    if (title.endsWith(tail)) title = title.slice(0, -tail.length).trim()
  }
  title = oneLine(title).slice(0, TITLE_MAX)
  const bare = title.toLowerCase()
  if (!title || bare === agent?.toLowerCase() || bare === workspace?.toLowerCase() || /^(claude( code)?|codex|opencode|omp|π|pi)$/i.test(title)) return ''
  return title
}

/** A stable colour slot (1 to 6) for a project name. */
export function colorSlot(name: string): number {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return (hash % 6) + 1
}
