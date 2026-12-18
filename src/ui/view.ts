// Pure HTML builders for the sidebar and the worklog tab; app.ts paints them and wires the events.
import { colorSlot, KINDS, matches, NO_FILTER, parseFilter, record, STATUSES, type Entry, type Filter, type TimeRange } from '../model'
import { digestLine, duration, NO_PROJECT, summaryKey, type Digest, type ProjectDigest, type Summary, type SummaryTargets } from '../summary'
import { clockTime, dayLabel, hourRange, isSpan, minuteOfDay, monthGrid, monthTitle, SPANS, timeOf, type Span, type StripDay } from './calendar'
import { esc } from './html'
import { plainText, renderMarkdown, shortUrl } from './markdown'

export type Mode = 'panel' | 'journal'

export const MCP_URL = 'http://127.0.0.1:41917/mcp'

const slotOf = (project: string | null): number => colorSlot(project ?? NO_PROJECT)
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1)

const icon = (paths: string): string => `<svg viewBox="0 0 16 16" aria-hidden="true">${paths}</svg>`
export const PREV_ICON = icon('<path d="M10 3.5 5.5 8l4.5 4.5"/>')
const NEXT_ICON = icon('<path d="m6 3.5 4.5 4.5L6 12.5"/>')
const CHEVRON_ICON = '<svg class="menu-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m5 6.5 3 3 3-3"/></svg>'
const TICK_ICON = icon('<path d="M3.5 8.5 6.5 11.5 12.5 5"/>')
export const DOTS_ICON = icon('<circle cx="3.5" cy="8" r="0.9"/><circle cx="8" cy="8" r="0.9"/><circle cx="12.5" cy="8" r="0.9"/>')
export const EXPAND_ICON = icon('<path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9"/>')
const X_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 3.5l5 5m0-5-5 5"/></svg>'
const COPY_ICON = icon('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1h.5"/>')
const COPIED_ICON = icon('<path d="M3.5 8.4 6.6 11.5 12.5 4.8"/>')

// Menus

/** `mark`: trusted HTML before the label; `divider`: a hairline above it; `danger`: a destructive action; `disabled`: shown, not pickable; `note`: a muted line in place of a row (give it `disabled` too). */
export type MenuItem = { value: string; label: string; group?: string; hint?: string; mark?: string; divider?: boolean; danger?: boolean; disabled?: boolean; note?: boolean }

/** A floating listbox; `current`: the ticked values; `active`: the keyboard-highlighted index, -1 for none. */
export function menuListHtml(name: string, items: readonly MenuItem[], current: readonly string[], active: number, empty = ''): string {
  let group: string | undefined
  const marked = items.some((i) => i.mark)
  const rows = items.map((item, i) => {
    const heading = item.group && item.group !== group ? `<div class="menu-group" role="presentation">${esc(item.group)}</div>` : ''
    group = item.group
    if (item.note) return `${heading}<div class="menu-empty" role="presentation">${esc(item.label)}</div>`
    const on = current.includes(item.value)
    const mark = marked ? `<span class="menu-mark" aria-hidden="true">${item.mark ?? ''}</span>` : ''
    const hint = item.hint ? `<span class="menu-hint">${esc(item.hint)}</span>` : ''
    const divider = item.divider && i > 0 ? '<div class="menu-sep" role="separator"></div>' : ''
    const state = `${i === active ? ' is-active' : ''}${item.danger ? ' is-danger' : ''}`
    const disabled = item.disabled ? ' disabled aria-disabled="true"' : ''
    return `${heading}${divider}<button class="menu-item${state}" type="button" role="option" tabindex="-1" aria-selected="${on}"${disabled} data-action="menu-pick" data-menu="${esc(name)}" data-value="${esc(item.value)}"><span class="menu-tick">${on ? TICK_ICON : ''}</span>${mark}<span class="menu-label">${esc(item.label)}</span>${hint}</button>`
  })
  if (rows.length === 0 && empty) return `<div class="menu-list" role="listbox"><div class="menu-empty">${esc(empty)}</div></div>`
  return `<div class="menu-list" role="listbox">${rows.join('')}</div>`
}

type MenuOptions = { className?: string; ariaLabel: string; title?: string; chevron?: boolean; popup?: 'listbox' | 'dialog' }

/** A trigger and, when open, its list (`listHtml`). Clicks: `menu` (toggle, value = name) and `menu-pick`. */
export function menuHtml(name: string, labelHtml: string, listHtml: string | null, options: MenuOptions): string {
  const n = esc(name)
  const title = options.title ? ` title="${esc(options.title)}"` : ''
  const chevron = options.chevron === false ? '' : CHEVRON_ICON
  return `<div class="menu${options.className ? ` ${options.className}` : ''}" data-menu="${n}"><button class="menu-button" type="button" data-action="menu" data-value="${n}" aria-haspopup="${options.popup ?? 'listbox'}" aria-expanded="${listHtml !== null}" aria-label="${esc(options.ariaLabel)}"${title}><span class="menu-button-label">${labelHtml}</span>${chevron}</button>${listHtml ?? ''}</div>`
}

// Entries

/** Who did it: the agent, and its session's title when known. */
const whoParts = (entry: Entry): string[] => [entry.agent, entry.sessionTitle].filter((p): p is string => Boolean(p))

/** What it was: "docs · 3 files · 2 commits · done"; running work ends in "working…" instead of a status. */
function whatParts(entry: Entry): string[] {
  const parts: string[] = []
  if (entry.kind) parts.push(entry.kind)
  if (entry.files.length) parts.push(plural(entry.files.length, 'file'))
  if (entry.commits.length) parts.push(plural(entry.commits.length, 'commit'))
  if (entry.next.length) parts.push(plural(entry.next.length, 'next step'))
  if (entry.paused) parts.push(entry.paused)
  else if (entry.endedAt === null && entry.status !== 'blocked' && entry.status !== 'failed') parts.push('working…')
  else if (entry.status) parts.push(entry.status)
  return parts
}

/** "omp · Research the API · docs · 1 file · done": who first, so it shows without opening. */
export const metaParts = (entry: Entry): string[] => [...whoParts(entry), ...whatParts(entry)]

const SEP = '<span class="sep"> · </span>'

/** Each segment carries its own separator, so a segment the row drops takes it along. When short of room the kind gives way first, then the session title, which may shrink away entirely; the agent, counts and status stay whole. */
function metaHtml(entry: Entry): string {
  const segments: { cls: string; html: string; title?: string }[] = []
  if (entry.agent) segments.push({ cls: 'meta-agent', html: esc(entry.agent) })
  const alert = entry.status === 'blocked' || entry.status === 'failed' ? entry.status : entry.paused ?? (entry.status === 'partial' ? entry.status : null)
  if (alert) segments.push({ cls: `task-${alert}`, html: alert })
  if (entry.sessionTitle) segments.push({ cls: 'meta-session', html: esc(entry.sessionTitle), title: entry.sessionTitle })
  if (entry.kind) segments.push({ cls: 'meta-kind', html: esc(entry.kind) })
  const rest = whatParts(entry)
    .slice(entry.kind ? 1 : 0)
    .filter((p) => p !== alert)
    .map((p) => (p === 'working…' ? '<span class="working">working…</span>' : esc(p)))
    .join(SEP)
  if (rest) segments.push({ cls: 'meta-what', html: rest })
  if (segments.length === 0) return ''
  const spans = segments.map((s, i) => `<span class="${s.cls}"${s.title ? ` title="${esc(s.title)}"` : ''}>${i ? SEP : ''}${s.html}</span>`)
  return `<span class="meta">${spans.join('')}</span>`
}

const chip = (text: string, kind: string, title: string): string =>
  `<span class="chip is-${kind}" title="${esc(title)}">${esc(text)}</span>`

/** The timeline skips main and master. Details show every branch, kind and label; Session names the agent. */
export function chipsHtml(entry: Entry, full = false): string {
  const branch = entry.branch && (full || !/^(main|master)$/.test(entry.branch)) ? entry.branch : null
  const chips = [
    entry.project ? chip(entry.project, 'project', `Project: ${entry.project}`) : '',
    branch ? chip(branch, 'branch', `Branch: ${branch}`) : ''
  ]
  if (full) {
    if (entry.kind) chips.push(chip(entry.kind, 'kind', `Kind: ${entry.kind}`))
    for (const label of entry.labels) chips.push(chip(`#${label}`, 'label', `Label: ${label}`))
  }
  const html = chips.join('')
  return html ? `<span class="chips${full ? ' is-wrap' : ''}">${html}</span>` : ''
}

const newestFirst = (entries: readonly Entry[]): Entry[] => [...entries].sort((a, b) => b.startedAt - a.startedAt)

const PREVIEW_MAX = 280

/** The body as plain text, cut short; the row clamps it to two lines. */
function previewHtml(body: string): string {
  const text = plainText(body.slice(0, PREVIEW_MAX * 2))
  return text ? `<span class="entry-preview">${esc(text.slice(0, PREVIEW_MAX))}</span>` : ''
}

export function entryTimeHtml(entry: Entry, multi: boolean): string {
  const date = multi ? `<span>${dayLabel(entry.day, entry.day).slice(4)}</span> ` : ''
  return `<time class="entry-time">${date}${timeOf(entry.startedAt)}</time>`
}

/** Grouped rows supply a compact title and metadata; the timeline retains the original chips and session. */
export function entryRowHtml(entry: Entry, selected: boolean, wide = false, multi = false, activity?: { title: string; meta: string }): string {
  const running = entry.endedAt === null && !entry.paused
  const name = activity?.title ?? entry.title
  const original = name === entry.title ? '' : `<span class="sr-only">: ${esc(entry.title)}</span>`
  const content = `<span class="entry-title">${esc(name)}${original}</span>${activity?.meta ?? chipsHtml(entry) + metaHtml(entry)}`
  return `<li class="entry${running ? ' is-running' : ''}${selected ? ' is-selected' : ''}" data-id="${esc(entry.id)}">${entryTimeHtml(entry, multi)}<span class="entry-dot" data-slot="${slotOf(entry.project)}" aria-hidden="true"></span><button class="entry-main" type="button" data-action="open-entry" data-id="${esc(entry.id)}" aria-current="${selected}" title="${esc(entry.title)}">${content}${wide ? previewHtml(entry.body) : ''}</button></li>`
}

/** Newest first; `wide`: the Day view's rundown. */
export const timelineHtml = (entries: readonly Entry[], selectedId: string | null, wide = false): string =>
  `<ol class="timeline${wide ? ' is-wide' : ''}">${newestFirst(entries)
    .map((e) => entryRowHtml(e, e.id === selectedId, wide))
    .join('')}</ol>`

/** A Days column's row: time, dot and title, then a quiet meta line (project · agent · status) once the column is wide enough; a narrow column stacks dot and time over the title. */
function miniHtml(entry: Entry, selected: boolean): string {
  const meta = [entry.project, entry.agent, entry.paused ?? (entry.endedAt === null ? 'working…' : entry.status)].filter(Boolean).join(' · ')
  const running = entry.endedAt === null && !entry.paused
  return `<li><button class="mini${running ? ' is-running' : ''}${selected ? ' is-selected' : ''}" type="button" data-action="open-entry" data-id="${esc(entry.id)}" title="${esc([entry.title, entry.project, ...whoParts(entry)].filter(Boolean).join(' · '))}"><span class="mini-head"><span class="mini-time">${timeOf(entry.startedAt)}</span><span class="mini-dot" data-slot="${slotOf(entry.project)}" aria-hidden="true"></span></span><span class="mini-body"><span class="mini-title">${esc(entry.title)}</span>${meta ? `<span class="mini-meta">${esc(meta)}</span>` : ''}</span></button></li>`
}

// Days

export function weekStripHtml(strip: readonly StripDay[], today: string): string {
  return strip
    .map((d) => {
      const cls = `strip-day${d.today ? ' is-today' : ''}${d.selected ? ' is-selected' : ''}`
      const dots = `<span class="strip-dots" aria-hidden="true">${'<i></i>'.repeat(d.dots)}</span>`
      return `<button class="${cls}" type="button" data-action="pick-day" data-day="${d.day}" aria-pressed="${d.selected}" aria-label="${esc(dayLabel(d.day, today))}${d.today ? ', today' : ''}"><span class="strip-letter">${d.letter}</span><span class="strip-date">${d.date}</span>${dots}</button>`
    })
    .join('')
}

/** A summary card's state: the stored summary, the agent asked for one ('' until the worker names it), whether long text shows whole, and its Copy feedback. */
export type SummaryView = { summary: Summary | null; asking: string | null; expanded: boolean; copied?: Copied }

/** Who is writing the summary; hovering turns it into Cancel in the same spot. */
export function askingHtml(agent: string): string {
  const text = agent ? `Asking ${esc(agent)}…` : 'Asking…'
  return `<button class="asking" type="button" data-action="cancel-summary" aria-label="Cancel: ${text}"><span class="asking-swap"><span class="asking-text">${text}</span><span class="asking-cancel" aria-hidden="true">Cancel</span></span></button>`
}

/** The ▾ menu beside Summarize: the focused workspace's sessions (a working one takes the request after what it is doing), then agents to start a new session with; the main click's choice is ticked, none while several sessions are here. */
export function summaryItems(t: SummaryTargets): MenuState {
  const group = 'In this workspace'
  const here: MenuItem[] = t.sessions.length
    ? t.sessions.map((s) => ({ value: `session:${s.terminalId}`, label: s.title ? `${s.agent} · ${s.title}` : s.agent, group, hint: s.busy ? 'working' : undefined }))
    : [{ value: '', label: 'No agent here; pick one to start', group, disabled: true, note: true }]
  const fresh = t.agents.map((a) => ({ value: `new:${a}`, label: a, group: 'New session' }))
  const auto = t.auto && (t.auto.kind === 'session' ? `session:${t.auto.terminalId}` : `new:${t.auto.agent}`)
  return { items: [...here, ...fresh], current: auto ? [auto] : [] }
}

/** Summarize and its ▾: `button` runs where the main click would; the menu (`list` while open) picks another session or a new one. */
function splitHtml(button: string, list: string | null, disabled: boolean, className: string): string {
  const more = disabled
    ? `<div class="menu split-menu"><button class="menu-button" type="button" disabled aria-label="Summarize in another session">${CHEVRON_ICON}</button></div>`
    : menuHtml('summary', '', list, { className: 'split-menu', ariaLabel: 'Summarize in another session', title: 'Pick a session or start one' })
  return `<span class="split ${className}">${button}${more}</span>`
}

/** The summary format's `###` labels and the kind each one's dot shows. */
const SUM_KINDS: Readonly<Record<string, string>> = { Achieved: 'achieved', 'In progress': 'progress', Done: 'done', 'To do': 'todo' }
const SUM_LABEL = /<p class="md-h md-h3">(Achieved|In progress|Done|To do)\s*<\/p>/g

/** A summary as markdown; a `###` reading exactly one of the format's four labels gets its kind class. */
export const summaryHtml = (text: string): string =>
  renderMarkdown(text).replace(SUM_LABEL, (_match, label: string) => `<p class="md-h md-h3 md-kind kind-${SUM_KINDS[label]}">${label}</p>`)

const HEADING = /^#{1,6}\s/

/** A formatted summary's `## Overview` body, its gist; null without one or when nothing else follows. */
function overviewOf(text: string): string | null {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => /^##\s+Overview\s*$/.test(l))
  if (start < 0) return null
  const next = lines.findIndex((l, i) => i > start && HEADING.test(l))
  const end = next < 0 ? lines.length : next
  const body = lines.slice(start + 1, end)
  const rest = [...lines.slice(0, start), ...lines.slice(end)]
  return body.some((l) => l.trim()) && rest.some((l) => l.trim()) ? body.join('\n') : null
}

/** The digest follows the filters. A stored summary can cover more; `whole` says when it does. */
export function cardHtml(eyebrow: string, digest: Digest, s: SummaryView, ask: { scope: string; menu?: string | null } | null, whole: string | null = null): string {
  const link =
    s.asking !== null
      ? askingHtml(s.asking)
      : ask && digest.entries
        ? splitHtml(`<button class="link" type="button" data-action="summarize" data-scope="${esc(ask.scope)}">Summarize</button>`, ask.menu ?? null, false, 'is-link')
        : ''
  const note = s.summary && whole ? `<p class="sum-note">${esc(whole)}</p>` : ''
  const overview = s.summary && !s.expanded ? overviewOf(s.summary.text) : null
  const body = s.summary
    ? `${note}<div class="sum${s.expanded ? ' is-open' : overview !== null ? ' is-gist' : ''}"><div class="md sum-text">${summaryHtml(overview ?? s.summary.text)}</div></div><div class="sum-foot"><button class="link sum-more" type="button" data-action="toggle-summary">${s.expanded ? 'Less' : 'More'}</button>${copyButtonHtml('copy-summary', summaryKey(s.summary.scope, s.summary.name), 'Copy the summary as markdown', s.copied ?? null)}</div>`
    : ''
  return `<section class="card"><div class="card-head"><span class="eyebrow">${esc(eyebrow)}</span>${link}</div><p class="card-line">${esc(digestLine(digest))}</p>${body}</section>`
}

/** Agents at work now and the projects they work in; empty when none. */
export function liveHtml(working: readonly { agent: string | null; project: string | null }[]): string {
  if (working.length === 0) return ''
  const projects = [...new Set(working.flatMap((w) => (w.project ? [w.project] : [])))]
  const where = projects.length ? `<span class="sep"> · </span><span class="live-where">${esc(projects.join(', '))}</span>` : ''
  return `<p class="live"><span class="live-dot" aria-hidden="true"></span><span class="live-count">${plural(working.length, 'agent')} working</span>${where}</p>`
}

export const emptyHtml = (text: string): string => `<p class="empty">${esc(text)}</p>`

export type ServerInfo = { url: string; listening: boolean; error: string | null }
export type Copied = 'ok' | 'failed' | null

/** A Copy button that turns into Copied (or Copy failed) for a moment; `value`: what `action` copies, when the button carries it. */
export function copyButtonHtml(action: string, value: string | null, label: string, copied: Copied): string {
  const state = copied === 'ok' ? ' is-copied' : copied === 'failed' ? ' is-failed' : ''
  const done = copied === 'failed' ? 'Copy failed' : `${COPIED_ICON}Copied`
  const data = value === null ? '' : ` data-value="${esc(value)}"`
  return `<button class="copy-btn${state}" type="button" data-action="${esc(action)}"${data} aria-label="${esc(label)}"><span class="copy-idle">${COPY_ICON}Copy</span><span class="copy-done" aria-hidden="true">${done}</span></button>`
}

/** The MCP URL, wrapping rather than hiding its end, with its Copy button. */
export const urlRowHtml = (url: string, copied: Copied): string =>
  `<div class="url-row"><code class="url" title="${esc(url)}">${esc(url)}</code>${copyButtonHtml('copy-url', url, 'Copy the URL', copied)}</div>`

/** Whether the MCP server listens, or why not. */
export function serverHtml(server: ServerInfo | null): string {
  if (server?.error) return `<p class="server is-error"><span class="server-dot" aria-hidden="true"></span><span>${esc(server.error)}</span></p>`
  if (server?.listening) return '<p class="server is-ok"><span class="server-dot" aria-hidden="true"></span><span>Listening for agents</span></p>'
  return '<p class="server"><span class="server-dot" aria-hidden="true"></span><span>Starting…</span></p>'
}

/** First run: how entries arrive, the URL for agents Orca does not launch, whether the server listens, and the way to the Guide. */
export function connectHtml(server: ServerInfo | null, copied: Copied): string {
  return `<section class="connect">
<h2 class="connect-title">Connect your agents</h2>
<p>Work shows up here as agents do it. Agents Orca launches get the <code>umlando</code> MCP server automatically; turn it on or off per agent in Settings → MCP servers.</p>
<p>Other agents: add this URL to their MCP config once.</p>
${urlRowHtml(server?.url || MCP_URL, copied)}
${serverHtml(server)}
<p class="connect-guide"><button class="link" type="button" data-action="open-guide">Open the Guide</button> for how it works and what to tell your agents.</p>
</section>`
}

// Details

export type EntryMenu = 'root' | 'kind' | 'status' | 'project' | 'confirm'

/** The details' ⋯ menu: Kind, Status and Move to project open their lists; Delete asks once more in place. `projects`: known names, latest first. */
export function entryMenuItems(entry: Entry, sub: EntryMenu, projects: readonly string[] = []): { items: MenuItem[]; current: string[] } {
  if (sub === 'kind') {
    const items = [{ value: 'kind:', label: 'None', group: 'Kind' }, ...KINDS.map((k) => ({ value: `kind:${k}`, label: cap(k), group: 'Kind' }))]
    return { items, current: [`kind:${entry.kind ?? ''}`] }
  }
  if (sub === 'status') {
    const items = [{ value: 'status:', label: 'None', group: 'Status' }, ...STATUSES.map((s) => ({ value: `status:${s}`, label: cap(s), group: 'Status' }))]
    return { items, current: [`status:${entry.status ?? ''}`] }
  }
  if (sub === 'project') {
    const names = entry.project && !projects.includes(entry.project) ? [entry.project, ...projects] : projects
    const items: MenuItem[] = [
      { value: 'project:', label: NO_PROJECT, group: 'Move to project' },
      ...names.map((p) => ({ value: `project:${p}`, label: p, group: 'Move to project', mark: `<span class="menu-dot" data-slot="${slotOf(p)}"></span>` }))
    ]
    return { items, current: [`project:${entry.project ?? ''}`] }
  }
  if (sub === 'confirm') {
    return {
      items: [
        { value: 'delete-confirm', label: 'Delete for good', group: 'Delete this entry?', danger: true },
        { value: 'delete-cancel', label: 'Keep it', group: 'Delete this entry?' }
      ],
      current: []
    }
  }
  return {
    items: [
      { value: 'sub:kind', label: 'Kind', hint: entry.kind ? cap(entry.kind) : 'None' },
      { value: 'sub:status', label: 'Status', hint: entry.status ? cap(entry.status) : 'None' },
      { value: 'sub:project', label: 'Move to project…' },
      { value: 'delete', label: 'Delete entry', divider: true, danger: true }
    ],
    current: []
  }
}

/** "16:40 – 17:25 · 45m active · done"; running work reads "16:40 – now · working…". */
export function whenText(entry: Entry): string {
  const parts = [`${timeOf(entry.startedAt)} – ${entry.endedAt === null ? 'now' : timeOf(entry.endedAt)}`]
  if (entry.activeMs >= 60_000) parts.push(`${duration(entry.activeMs)} active`)
  parts.push(entry.paused ?? (entry.endedAt === null ? 'working…' : (entry.status ?? '')))
  if (entry.endedAt === null && entry.status) parts.push(entry.status)
  return parts.filter(Boolean).join(' · ')
}

/** The sidebar: Back and the ⋯ menu (its header already names the day). The tab: the entry's day and the menu. `menuList`: its open list, if any. */
export function detailsNavHtml(entry: Entry, mode: Mode, today: string, menuList: string | null): string {
  const lead =
    mode === 'panel'
      ? `<button class="back" type="button" data-action="back" title="Back (Esc)">${PREV_ICON}Timeline</button>`
      : `<span class="d-day">${esc(dayLabel(entry.day, today))}</span>`
  return `${lead}${menuHtml('entry', DOTS_ICON, menuList, { className: 'entry-menu', ariaLabel: 'Entry actions', title: 'Kind, status, project, delete', chevron: false })}`
}

const FILES_SHOWN = 12

function fileHtml(path: string): string {
  const cut = path.lastIndexOf('/') + 1
  return `<li class="file" title="${esc(path)}"><span class="file-dir">${esc(path.slice(0, cut))}</span><span class="file-name">${esc(path.slice(cut))}</span></li>`
}

const section = (key: string, label: string, count: number | null, html: string): string =>
  `<section class="d-sec" data-sec="${key}"><h3 class="d-label">${label}${count === null ? '' : ` <span class="n">${count}</span>`}</h3>${html}</section>`

/** `sessionOnly`: the filter already keeps only this entry's session. */
export type DetailsBody = { editingTitle: boolean; allFiles: boolean; sessionOnly: boolean }

/** Which agent and session did the work, how it was recorded, and a way to see only that session. */
function sessionHtml(entry: Entry, only: boolean): string {
  if (!entry.agent && !entry.sessionId && !entry.sessionTitle && entry.source === 'auto' && !entry.paneKey) return ''
  const title = entry.sessionTitle
    ? `<span class="session-title" title="${esc(entry.sessionTitle)}">${esc(entry.sessionTitle)}</span>`
    : '<span class="session-title is-untitled">Untitled session</span>'
  const id = entry.sessionId ? `<code class="session-id" title="${esc(entry.sessionId)}">${esc(entry.sessionId.slice(0, 8))}</code>${SEP}` : ''
  const source = entry.source === 'agent' ? 'Reported by the agent' : 'Captured automatically'
  const action = !entry.sessionId
    ? ''
    : only
      ? '<button class="link session-only" type="button" data-action="clear-filter" data-key="session">Show all sessions</button>'
      : `<button class="link session-only" type="button" data-action="only-session" data-value="${esc(entry.sessionId)}">Show only this session</button>`
  const captured = entry.capturedTitle ? `<p class="session-meta">Captured automatically: ${esc(entry.capturedTitle)}</p>` : ''
  const outcome = entry.outcome ? `${SEP}Run: ${esc(entry.outcome)}` : ''
  const body = `<p class="session"><span class="session-agent">${esc(entry.agent ?? 'Agent')}</span>${SEP}${title}</p><p class="session-meta">${id}${source}${outcome}</p>${captured}${action}`
  return section('session', 'Session', null, body)
}

/** Time, title (click to rename), chips, then each section only when it has something. */
export function detailsBodyHtml(entry: Entry, v: DetailsBody): string {
  const title = v.editingTitle
    ? `<textarea id="d-title-input" class="d-title d-title-input" rows="1" maxlength="200" aria-label="Title" spellcheck="false">${esc(entry.title)}</textarea>`
    : `<h2 class="d-heading"><button type="button" class="d-title" data-action="edit-title" title="Rename activity">${esc(entry.title)}</button></h2>`
  const state = entry.status === 'blocked' || entry.status === 'failed' ? entry.status : entry.paused
  const tone = state ? ` task-${state}` : entry.endedAt === null ? ' is-running' : ''
  const parts = [`<p class="d-time${tone}">${esc(whenText(entry))}</p>`, title, chipsHtml(entry, true), sessionHtml(entry, v.sessionOnly)]
  if (entry.body.trim()) parts.push(section('body', 'What changed', null, `<div class="md">${renderMarkdown(entry.body)}</div>`))
  if (entry.trimmed) {
    const what = entry.trimmed === 'text' && !entry.body.trim() ? 'This older entry’s text was removed, with any file and commit lists,' : 'This entry’s file and commit lists were removed'
    parts.push(section('trimmed', 'Removed', null, `<p class="d-trimmed">${what} to make room in the log: Orca gives a plugin 5 MiB.</p>`))
  }
  if (entry.files.length) {
    const shown = v.allFiles ? entry.files : entry.files.slice(0, FILES_SHOWN)
    const more = entry.files.length - shown.length
    const tail = more > 0 ? `<li><button class="link" type="button" data-action="all-files">Show ${more} more</button></li>` : ''
    parts.push(section('files', 'Files', entry.files.length, `<ul class="d-list d-files">${shown.map(fileHtml).join('')}${tail}</ul>`))
  }
  if (entry.commits.length) {
    const rows = entry.commits.map((c) => `<li class="commit" title="${esc(c.subject || c.sha)}"><code>${esc(c.sha.slice(0, 7))}</code><span>${esc(c.subject)}</span></li>`)
    parts.push(section('commits', 'Commits', entry.commits.length, `<ul class="d-list">${rows.join('')}</ul>`))
  }
  if (entry.next.length) parts.push(section('next', 'Next', null, `<ul class="d-list d-next">${entry.next.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`))
  if (entry.links.length) {
    const rows = entry.links.map((href) => `<li><button class="d-link" type="button" data-action="link" data-href="${esc(href)}" title="${esc(href)}">${esc(shortUrl(href))}</button></li>`)
    parts.push(section('links', 'Links', null, `<ul class="d-list">${rows.join('')}</ul>`))
  }
  const resume =
    entry.sessionId && entry.workspaceId
      ? `<button class="btn" type="button" data-action="entry-resume" data-id="${esc(entry.id)}">Resume session</button>`
      : ''
  parts.push(`<div class="d-actions"><button class="btn" type="button" data-action="entry-open" data-id="${esc(entry.id)}" title="Its terminal if still open, else its workspace">Open</button>${resume}</div>`)
  return parts.join('')
}

// Filters: a pill each for the project and the time of day, and a quiet one for agent, kind and session.

export const TIME_PRESETS = [
  { value: 'morning', label: 'Morning', hint: '06–12', range: { from: 360, to: 720 } },
  { value: 'afternoon', label: 'Afternoon', hint: '12–18', range: { from: 720, to: 1080 } },
  { value: 'evening', label: 'Evening', hint: '18–24', range: { from: 1080, to: 1440 } },
  { value: 'night', label: 'Night', hint: '00–06', range: { from: 0, to: 360 } }
] as const

const sameRange = (a: TimeRange, b: TimeRange): boolean => a.from === b.from && a.to === b.to

/** A time menu value as minutes of the day; `nowMinute` places "Last hour" and "This hour". */
export function presetRange(value: string, nowMinute: number): TimeRange | null {
  if (value === 'last-hour') return { from: Math.max(0, nowMinute - 59), to: Math.min(1440, nowMinute + 1) }
  if (value === 'this-hour') {
    const from = Math.floor(nowMinute / 60) * 60
    return { from, to: from + 60 }
  }
  const preset = TIME_PRESETS.find((p) => p.value === value)
  return preset ? { ...preset.range } : null
}

/** "Morning", or "14:00–16:00". */
export function timeLabel(range: TimeRange): string {
  return TIME_PRESETS.find((p) => sameRange(p.range, range))?.label ?? `${clockTime(range.from)}–${clockTime(range.to)}`
}

export type MenuState = { items: MenuItem[]; current: string[] }

/** All projects, then each known one, latest first, with its colour. */
export function projectItems(projects: readonly string[], filter: Filter): MenuState {
  const names = filter.project && !projects.includes(filter.project) ? [filter.project, ...projects] : projects
  const items: MenuItem[] = [
    { value: 'all', label: 'All projects' },
    ...names.map((p, i) => ({ value: `project:${p}`, label: p, divider: i === 0, mark: `<span class="menu-dot" data-slot="${slotOf(p)}"></span>` }))
  ]
  return { items, current: [filter.project ? `project:${filter.project}` : 'all'] }
}

/** Any time, the last or current hour (today only), the four parts of the day, and a picked range of hours. */
export function timeItems(filter: Filter, today: boolean, nowMinute: number): MenuState {
  const range = filter.time
  const relative = (['last-hour', 'this-hour'] as const).map((value) => ({
    value,
    label: value === 'last-hour' ? 'Last hour' : 'This hour',
    hint: today ? undefined : 'today only',
    disabled: !today,
    divider: value === 'last-hour'
  }))
  const presets = TIME_PRESETS.map((p, i) => ({ value: p.value, label: p.label, hint: p.hint, divider: i === 0 }))
  const named = range ? [...(today ? relative.map((r) => r.value) : []), ...TIME_PRESETS.map((p) => p.value)].find((v) => sameRange(presetRange(v, nowMinute) ?? { from: -1, to: -1 }, range)) : undefined
  const custom: MenuItem[] = range && !named ? [{ value: 'custom', label: timeLabel(range) }] : []
  return { items: [{ value: 'any', label: 'Any time' }, ...custom, ...relative, ...presets], current: [!range ? 'any' : (named ?? 'custom')] }
}

/** Agents and kinds of the shown entries, and the session the filter keeps; held values stay listed so they can be cleared. */
export function moreItems(entries: readonly Entry[], filter: Filter, sessionLabel: string | null): MenuState {
  const pick = (values: (string | null)[], held: string | null): string[] =>
    [...new Set([...values, held].filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b))
  const items: MenuItem[] = [
    ...pick(entries.map((e) => e.agent), filter.agent).map((a) => ({ value: `agent:${a}`, label: a, group: 'Agent' })),
    ...pick(entries.map((e) => e.kind), filter.kind).map((k) => ({ value: `kind:${k}`, label: k, group: 'Kind' })),
    ...(filter.session ? [{ value: `session:${filter.session}`, label: sessionLabel ?? filter.session.slice(0, 8), group: 'Session' }] : [])
  ]
  const current = [filter.agent ? `agent:${filter.agent}` : '', filter.kind ? `kind:${filter.kind}` : '', filter.session ? `session:${filter.session}` : ''].filter(Boolean)
  return { items, current }
}

export type FilterKey = 'project' | 'time' | 'more'

/** One pill: its value (truncating) and an × once set, else its quiet name. */
function pillHtml(key: FilterKey, label: string, mark: string, on: boolean, list: string | null, ariaLabel: string): string {
  const clear = on ? `<span class="pill-x" role="button" data-action="clear-filter" data-key="${key}" aria-label="Clear" title="Clear">${X_ICON}</span>` : ''
  return menuHtml(`f-${key}`, `${mark}<span class="pill-text">${label}</span>${clear}`, list, {
    className: `pill pill-${key}${on ? ' is-on' : ''}`,
    ariaLabel,
    chevron: !on
  })
}

/** The filter pills on one line; `lists`: the open pill's list; `sessionLabel`: how the held session reads. */
export function filterBarHtml(filter: Filter, lists: Partial<Record<FilterKey, string>>, sessionLabel: string | null): string {
  const project = filter.project
    ? pillHtml('project', esc(filter.project), `<span class="dot" data-slot="${slotOf(filter.project)}" aria-hidden="true"></span>`, true, lists.project ?? null, `Project: ${filter.project}`)
    : pillHtml('project', 'All projects', '', false, lists.project ?? null, 'Project')
  const time = filter.time ? pillHtml('time', esc(timeLabel(filter.time)), '', true, lists.time ?? null, `Time: ${timeLabel(filter.time)}`) : pillHtml('time', 'Any time', '', false, lists.time ?? null, 'Time of day')
  const held = [filter.agent, filter.kind, filter.session ? (sessionLabel ?? filter.session.slice(0, 8)) : null].filter((v): v is string => Boolean(v))
  const more = held.length
    ? pillHtml('more', esc(held.join(' · ')), '', true, lists.more ?? null, `Also: ${held.join(', ')}`)
    : menuHtml('f-more', DOTS_ICON, lists.more ?? null, { className: 'pill pill-more is-quiet', ariaLabel: 'Agent, kind and session', title: 'Agent, kind and session', chevron: false })
  const several = [filter.project, filter.time, ...held].filter(Boolean).length > 1
  const clear = several ? '<button class="link filters-clear" type="button" data-action="clear-filter" data-key="all">Clear</button>' : ''
  return `${project}${time}${more}${clear}`
}

// Calendar

/** A month: title, arrows, weekday letters, and its days with a dot where work was logged. */
export function monthHtml(month: string, selected: string, today: string, counts: Readonly<Record<string, number>>): string {
  const cells = monthGrid(month)
    .flat()
    .map((day) => {
      if (!day) return '<span class="mday is-pad"></span>'
      const cls = `mday${day === today ? ' is-today' : ''}${day === selected ? ' is-selected' : ''}${counts[day] ? ' has-work' : ''}`
      return `<button class="${cls}" type="button" data-action="pick-day" data-day="${day}" aria-pressed="${day === selected}" aria-label="${esc(dayLabel(day, today))}${counts[day] ? `, ${plural(counts[day], 'entry', 'entries')}` : ''}"><span>${Number(day.slice(8))}</span></button>`
    })
    .join('')
  const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l) => `<span class="wd">${l}</span>`).join('')
  return `<div class="month"><div class="month-head"><span class="month-title">${monthTitle(month)}</span><span class="month-nav"><button class="icon-btn sm" type="button" data-action="month" data-value="-1" aria-label="Previous month">${PREV_ICON}</button><button class="icon-btn sm" type="button" data-action="month" data-value="1" aria-label="Next month">${NEXT_ICON}</button></span></div><div class="month-grid">${letters}${cells}</div></div>`
}

/** The sidebar's day button: its label, and when open a month to pick from. */
export function calendarMenuHtml(day: string, today: string, month: string | null, counts: Readonly<Record<string, number>>): string {
  const list =
    month === null
      ? null
      : `<div class="menu-list cal-pop" role="dialog" aria-label="Pick a day">${monthHtml(month, day, today, counts)}<div class="cal-foot"><button class="link" type="button" data-action="today">Today</button></div></div>`
  return menuHtml('calendar', esc(dayLabel(day, today)), list, { className: 'cal-menu', ariaLabel: `${dayLabel(day, today)}: pick a day`, title: 'Pick a day', chevron: false, popup: 'dialog' })
}

/** Each group counts what the other filters keep, so its own rows stay to switch between. */
export type Facets = { project: Digest; agent: Digest; kind: Digest }

/** Projects (with All projects first), agents and kinds of the shown range with counts; a click filters, again clears. */
export function countsHtml(facets: Facets, filter: Filter): string {
  type Row = { name: string; entries: number }
  const withHeld = (rows: readonly Row[], held: string | null): Row[] => (held && !rows.some((r) => r.name === held) ? [...rows, { name: held, entries: 0 }] : [...rows])
  const group = (key: 'project' | 'agent' | 'kind', label: string, rows: Row[]): string => {
    if (rows.length === 0) return ''
    const items = rows.map((r) => {
      const dot = key === 'project' ? `<span class="dot" data-slot="${slotOf(r.name === NO_PROJECT ? null : r.name)}" aria-hidden="true"></span>` : ''
      const inner = `${dot}<span class="count-name">${esc(r.name)}</span><span class="n">${r.entries}</span>`
      if (key === 'project' && r.name === NO_PROJECT) return `<li><span class="count is-static">${inner}</span></li>`
      const on = filter[key] === r.name
      return `<li><button class="count${on ? ' is-on' : ''}" type="button" data-action="filter" data-key="${key}" data-value="${esc(r.name)}" aria-pressed="${on}">${inner}</button></li>`
    })
    if (key === 'project') {
      const on = filter.project === null
      items.unshift(
        `<li><button class="count is-all${on ? ' is-on' : ''}" type="button" data-action="filter" data-key="project" data-value="" aria-pressed="${on}"><span class="dot is-all" aria-hidden="true"></span><span class="count-name">All projects</span><span class="n">${facets.project.entries}</span></button></li>`
      )
    }
    return `<section class="counts"><h3 class="d-label">${label}</h3><ul>${items.join('')}</ul></section>`
  }
  return [
    group('project', 'Projects', withHeld(facets.project.projects, filter.project)),
    group('agent', 'Agents', withHeld(facets.agent.agents, filter.agent)),
    group('kind', 'Kinds', withHeld(facets.kind.kinds, filter.kind))
  ].join('')
}

// Journal

export const VIEWS = ['day', 'days', 'project'] as const
export type View = (typeof VIEWS)[number]

export type Appearance = 'light' | 'auto'

/** View preferences; the tab keeps its own filter, view and span of days. Its project view shows the filter's project. `appearance`: light, or Orca's theme; shared by both. */
export type Ui = { filter: Filter; appearance: Appearance; journal: { view: View; span: Span; filter: Filter } }

/** Stored view state, read safely: the former Week view opens as Days, a missing span shows 3 days, and a missing appearance is light. */
export function parseUi(value: unknown): Ui {
  const r = record(value)
  const j = record(r.journal)
  const view: View = j.view === 'days' || j.view === 'week' ? 'days' : j.view === 'project' ? 'project' : 'day'
  return {
    filter: parseFilter(r.filter),
    appearance: r.appearance === 'auto' ? 'auto' : 'light',
    journal: { view, span: isSpan(j.span) ? j.span : 3, filter: parseFilter(j.filter) }
  }
}

export const LIGHT_ICON = icon('<circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/>')
export const AUTO_ICON = icon('<path d="M13.5 9.6A5.5 5.5 0 0 1 6.4 2.5a5.5 5.5 0 1 0 7.1 7.1z"/>')

/** The header's theme toggle: pressed while it matches Orca's theme; the tooltip names what a click does. */
export function themeButtonHtml(appearance: Appearance): string {
  const auto = appearance === 'auto'
  const hint = auto ? 'Always light' : 'Match Orca theme'
  return `<button class="icon-btn theme-btn" type="button" data-action="theme" aria-label="Match Orca theme" aria-pressed="${auto}" title="${hint}">${auto ? AUTO_ICON : LIGHT_ICON}</button>`
}

type Segment = { value: string; label: string; title?: string }

/** Options side by side; the raised thumb slides to the checked one (`data-index`). */
export function segmentedHtml(action: string, ariaLabel: string, segments: readonly Segment[], value: string, className = ''): string {
  const buttons = segments
    .map((s) => {
      const title = s.title ? ` title="${esc(s.title)}" aria-label="${esc(s.title)}"` : ''
      return `<button class="segment" type="button" role="radio" aria-checked="${s.value === value}" data-action="${action}" data-value="${esc(s.value)}"${title}>${esc(s.label)}</button>`
    })
    .join('')
  const index = Math.max(0, segments.findIndex((s) => s.value === value))
  return `<div class="segmented is-${segments.length}${className ? ` ${className}` : ''}" role="radiogroup" aria-label="${esc(ariaLabel)}" data-index="${index}">${buttons}</div>`
}

export const viewsHtml = (view: View): string => segmentedHtml('view', 'View', VIEWS.map((v) => ({ value: v, label: cap(v) })), view)

/** How many days Days shows: 1 · 2 · 3 · 7, small and quiet beside the arrows. */
export const spanHtml = (span: Span): string =>
  segmentedHtml(
    'span',
    'Days shown',
    SPANS.map((n) => ({ value: String(n), label: String(n), title: n === 7 ? 'The week' : plural(n, 'day') })),
    String(span),
    'is-quiet'
  )

/** The tab's Summarize button and its ▾ for the shown scope (`menu`: its open list), or who is writing it. */
export function askHtml(scope: string, asking: string | null, disabled: boolean, menu: string | null = null): string {
  if (asking !== null) return askingHtml(asking)
  return splitHtml(`<button class="btn is-accent" type="button" data-action="summarize" data-scope="${esc(scope)}"${disabled ? ' disabled' : ''}>Summarize</button>`, menu, disabled, 'is-btn')
}

/** The center's title with arrows; `title` and `controls` (before the arrows) are trusted HTML. */
export const centerHeadHtml = (title: string, step: string, controls = ''): string =>
  `<div class="j-title"><h2>${title}</h2><span class="j-nav">${controls}<button class="icon-btn" type="button" data-action="prev-day" aria-label="Previous ${step}" title="Previous ${step} (←)">${PREV_ICON}</button><button class="text-btn" type="button" data-action="today" title="Today (T)">Today</button><button class="icon-btn" type="button" data-action="next-day" aria-label="Next ${step}" title="Next ${step} (→)">${NEXT_ICON}</button></span></div>`

/** `faded`: outside the filter, shown but quiet; `lane` of `lanes`: its place among the blocks it overlaps; `time`: "09:30–11:00", or "15:00–now". */
export type ClockBlock = { id: string; label: string; title: string; time: string; slot: number; lane: number; lanes: number; top: number; height: number; running: boolean; faded: boolean }
/** `range`: the filtered hours shaded on the clock, in % like the blocks. */
export type ClockLayout = { start: number; end: number; blocks: ClockBlock[]; now: number | null; range: { top: number; height: number; from: number; to: number } | null }

const pct = (n: number): number => Math.round(n * 100) / 100

/** The shortest a block draws, in minutes: 22px at 44px an hour, so a 5-minute entry is still easy to click. */
export const MIN_BLOCK_MINUTES = 30

type Laned = { from: number; to: number; lane: number; lanes: number }

/** Interval partitioning, greedy by start: each span takes the first lane free by its start (spans that only touch share one); `lanes`: how many its cluster of overlapping spans uses, so a lone span takes the whole width. */
function assignLanes(spans: readonly Laned[]): void {
  const clusters: { ends: number[]; members: Laned[] }[] = []
  let clusterEnd = -Infinity
  for (const s of [...spans].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (s.from >= clusterEnd) clusters.push({ ends: [], members: [] })
    const cluster = clusters[clusters.length - 1]!
    const free = cluster.ends.findIndex((end) => end <= s.from)
    s.lane = free < 0 ? cluster.ends.length : free
    cluster.ends[s.lane] = s.to
    cluster.members.push(s)
    clusterEnd = Math.max(clusterEnd, s.to)
  }
  for (const { ends, members } of clusters) for (const s of members) s.lanes = ends.length
}

/** Where each block sits on the day's clock: top and height in % of its hours, at least MIN_BLOCK_MINUTES tall, side by side where blocks overlap. Every entry shows; those outside `filter` fade. */
export function clockLayout(entries: readonly Entry[], day: string, now: number, filter: Filter = NO_FILTER): ClockLayout {
  const { start, end } = hourRange(entries, day, now)
  const span = (end - start) * 60
  const at = (minute: number): number => pct(((minute - start * 60) / span) * 100)
  const spans = entries.map((e) => {
    const from = minuteOfDay(e.startedAt, day)
    const to = Math.max(from, minuteOfDay(e.endedAt ?? now, day))
    // A short block grows down, or up when the clock ends first.
    const top = to - from < MIN_BLOCK_MINUTES ? Math.min(from, end * 60 - MIN_BLOCK_MINUTES) : from
    return { e, time: `${clockTime(from)}–${e.endedAt === null ? 'now' : clockTime(to)}`, from: top, to: Math.max(to, top + MIN_BLOCK_MINUTES), lane: 0, lanes: 1 }
  })
  assignLanes(spans)
  const blocks = spans
    .sort((a, b) => a.e.startedAt - b.e.startedAt)
    .map(({ e, time, from, to, lane, lanes }) => ({
      id: e.id,
      label: [e.project ? (e.project.split('/').pop() ?? e.project) : null, e.agent].filter(Boolean).join(' · ') || 'work',
      title: e.title,
      time,
      slot: slotOf(e.project),
      lane,
      lanes,
      top: at(from),
      height: pct(at(to) - at(from)),
      running: e.endedAt === null && !e.paused,
      faded: !matches(e, filter, now)
    }))
  // Now shows on its own day, once the clock has begun.
  const minute = minuteOfDay(now, day)
  const shown = minute > 0 && minute < 1440 && minute >= start * 60
  const time = filter.time
  const from = time ? Math.max(time.from, start * 60) : 0
  const to = time ? Math.min(time.to, end * 60) : 0
  const range = time && to > from ? { top: at(from), height: pct(at(to) - at(from)), from: time.from, to: time.to } : null
  return { start, end, blocks, now: shown ? at(minute) : null, range }
}

/** The day clock; an hour's label filters to that hour (Shift extends the range), a block selects its entry. Hovering a block shows its whole title. app.ts turns each `data-top`, `data-height`, `data-lane` and `data-lanes` into position. */
export function dayClockHtml(layout: ClockLayout, selectedId: string | null): string {
  const hours: string[] = []
  for (let h = layout.start; h <= layout.end; h++) {
    const label = String(h % 24).padStart(2, '0')
    const on = layout.range !== null && h * 60 >= layout.range.from && h * 60 < layout.range.to
    const mark =
      h < 24
        ? `<button class="clock-h${on ? ' is-on' : ''}" type="button" data-action="hour" data-hour="${h}" title="Only ${label}:00–${String(h + 1).padStart(2, '0')}:00 (Shift-click to extend)">${label}</button>`
        : `<span class="clock-h">${label}</span>`
    hours.push(`<div class="clock-hour" data-top="${pct(((h - layout.start) / (layout.end - layout.start)) * 100)}">${mark}</div>`)
  }
  const range = layout.range ? `<div class="clock-range" data-top="${layout.range.top}" data-height="${layout.range.height}" aria-hidden="true"></div>` : ''
  const blocks = layout.blocks.map(
    (b) =>
      `<button class="block${b.running ? ' is-running' : ''}${b.id === selectedId ? ' is-selected' : ''}${b.faded ? ' is-faded' : ''}" type="button" data-action="clock-entry" data-id="${esc(b.id)}" data-slot="${b.slot}" data-top="${b.top}" data-height="${b.height}" data-lane="${b.lane}" data-lanes="${b.lanes}" aria-current="${b.id === selectedId}" aria-label="${esc(`${b.title}, ${b.time}`)}" title="${esc(`${b.title}\n${b.time} · ${b.label}`)}"><span class="block-title">${esc(b.title)}</span></button>`
  )
  const now = layout.now === null ? '' : `<div class="clock-now" data-top="${layout.now}" aria-hidden="true"></div>`
  return `<div class="clock" data-hours="${layout.end - layout.start}"><div class="clock-grid">${hours.join('')}</div><div class="clock-blocks">${range}${blocks.join('')}</div>${now}</div>`
}

/** The Day view: the day clock as a slim minimap beside the rundown, which is the sidebar's timeline with a preview of each body. `layout`: null on a day with nothing logged; `empty`: what the rundown says when nothing shows. */
export function dayViewHtml(layout: ClockLayout | null, shown: readonly Entry[], selectedId: string | null, empty: string, grouped: string | null = null): string {
  const clock = layout ? `<div class="day-clock">${dayClockHtml(layout, selectedId)}</div>` : ''
  const rundown = grouped ?? (shown.length ? timelineHtml(shown, selectedId, true) : emptyHtml(empty))
  return `<div class="day${layout ? '' : ' is-bare'}">${clock}<div class="rundown">${rundown}</div></div>`
}

/** The Days view: a column a day, oldest first, sharing the width; each day's rows oldest first. In a week, empty days fold to a slim column so busy ones get the room. `selected`: the day the span is built around, marked when several show. A column's head opens that day. */
export function daysHtml(columns: readonly { day: string; entries: readonly Entry[] }[], today: string, selected: string, selectedId: string | null): string {
  const week = columns.length === 7
  const cols = columns.map(({ day, entries }) => {
    const label = dayLabel(day, today).split(' ')
    const slim = week && entries.length === 0
    const rows = [...entries].sort((a, b) => a.startedAt - b.startedAt).map((e) => miniHtml(e, e.id === selectedId))
    const list = rows.length ? `<ol class="minis">${rows.join('')}</ol>` : `<p class="days-empty">${slim ? '—' : 'No entries'}</p>`
    const cls = `days-col${slim ? ' is-slim' : ''}${day === today ? ' is-today' : ''}${columns.length > 1 && day === selected ? ' is-selected' : ''}`
    return `<section class="${cls}"><button class="days-head" type="button" data-action="show-day" data-day="${day}" title="Open ${esc(dayLabel(day, today))}"><span class="days-wd">${label[0]}</span><span class="days-date">${label[1]}</span>${entries.length ? `<span class="n">${entries.length}</span>` : ''}</button>${list}</section>`
  })
  return `<div class="days is-span-${columns.length}">${cols.join('')}</div>`
}

export function projectListHtml(projects: readonly ProjectDigest[]): string {
  if (projects.length === 0) return emptyHtml('No work logged in these days.')
  const rows = projects.map((p) => {
    const meta = [plural(p.entries, 'entry', 'entries'), p.activeMs >= 60_000 ? duration(p.activeMs) : ''].filter(Boolean).join(' · ')
    const inner = `<span class="dot" data-slot="${slotOf(p.name === NO_PROJECT ? null : p.name)}" aria-hidden="true"></span><span class="prow-text"><span class="prow-name">${esc(p.name)}</span><span class="prow-latest">${esc(p.titles[0] ?? '')}</span></span><span class="prow-meta">${meta}</span>`
    // Work without a project cannot be filtered to; it shows, quiet.
    if (p.name === NO_PROJECT) return `<li><div class="prow is-static">${inner}</div></li>`
    return `<li><button class="prow" type="button" data-action="pick-project" data-value="${esc(p.name)}">${inner}${NEXT_ICON}</button></li>`
  })
  return `<ul class="plist">${rows.join('')}</ul>`
}

/** A project's entries by day, newest first. */
export function projectDaysHtml(groups: readonly { day: string; entries: readonly Entry[] }[], today: string, selectedId: string | null): string {
  if (groups.length === 0) return emptyHtml('Nothing logged for this project in these days.')
  return groups.map((g) => `<section class="pday"><h3 class="d-label">${esc(dayLabel(g.day, today))}</h3>${timelineHtml(g.entries, selectedId)}</section>`).join('')
}
