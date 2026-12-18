// The Guide page: how Umlando works, in short sections, and instructions to hand an agent.
import { roomText, type Room } from '../room'
import { CATALOG_URL, releaseUrl, VERSION, type Check } from '../update'
import { timeOf } from './calendar'
import { esc } from './html'
import { inline } from './markdown'
import { AUTO_ICON, copyButtonHtml, DOTS_ICON, EXPAND_ICON, LIGHT_ICON, MCP_URL, PREV_ICON, serverHtml, urlRowHtml, type Copied, type Mode, type ServerInfo } from './view'

/** Ready to paste into AGENTS.md or CLAUDE.md; true for installed plugins (see mcp.ts TOOLS, model.ts KINDS and STATUSES). */
export const AGENT_BRIEF = `## Work log

The user keeps a work log of what agents do in Agent Report Umlando, a plugin for Orca. It records each stretch of agent work by itself; your report adds what changed, why, and what is left.

When you finish a task, or stop before it is done, call the \`report\` tool of the \`umlando\` MCP server once:

- \`title\`: one line that says the outcome, such as "Fix login redirect loop". Required.
- \`body\`: short markdown, what changed and why.
- \`kind\`: one of feature, fix, refactor, docs, test, chore, research, review.
- \`status\`: one of done, partial, blocked, failed.
- \`next\`: what is left to do, one item per string; give it with partial or blocked.
- \`labels\`: extra labels, such as an area or a ticket.
- \`links\`: URLs of issues, pull requests or docs.
- \`cwd\`: the absolute path of the directory you worked in; it picks the project.
- \`sessionId\`: agent session ID, only if known.
- \`paneKey\`: Orca pane key, only if known.
- \`runId\`: host run ID, only if known.
- \`reportId\`: unique report ID; reuse only for an identical retry.

Call \`summary\` only when a prompt asks you for a summary, with the scope and name it gives.

No \`umlando\` tools? Ask the user to connect the server at \`http://127.0.0.1:41917/mcp\`.
`

type Key = { keys: string[]; text: string }
/** `items`: inline markdown; `{expand}`, `{dots}`, `{light}` and `{auto}` stand for the UI's icons. */
type Section = { id: string; title: string; lead?: string; keys?: Key[]; items: string[]; after?: string }

export const GUIDE_SECTIONS: readonly Section[] = [
  {
    id: 'basics',
    title: 'Basics',
    lead: 'Entries arrive two ways:',
    items: [
      '**Captured**: when an agent works in Orca, each stretch of work becomes one entry, with its commits and changed files from git. The run’s outcome sets the status.',
      '**Reported**: agents write what they did, and what is left, through the `report` tool of the `umlando` MCP server.',
      'Waiting time does not count. A new run starts a new entry. Click one for details and the agent and session, when known.',
      'The **Today** card counts the day’s entries, projects and active time; **Summarize** asks the agent of the focused workspace to write it up (a working one takes it after what it is doing), lets you pick when there are several, or starts one when there is none. **▾** beside it picks another session or a new one; hover **Asking…** to cancel.',
      'A written summary is a résumé per project: **Achieved**, **In progress**, **Done** and **To do**.',
      'Umlando stays light; {light} in the header matches Orca’s theme instead, and {auto} makes it light again.'
    ]
  },
  {
    id: 'grouping',
    title: 'Activity grouping',
    items: [
      '**Grouped** finds related tasks locally after filters. Expand a group to see its original entries. **Timeline** shows them in time order.',
      'Use ↑/↓ between grouped rows and Enter to open. **Separate** in an expanded heading corrects a group. **Reset to local** clears all separations and AI groups. Counts and summaries use the original entries.',
      '**Organize with AI** previews up to 60 activities: temporary numbers, titles, branches and filenames. Choose an agent and **Send** to start a new session. Its provider may see this list and charge you.',
      'Review the groups, then **Apply groups** or **Cancel**. After five minutes, start again. Cancel stops waiting, not the agent.'
    ]
  },
  {
    id: 'finding',
    title: 'Finding work',
    items: [
      'Pick a day in the week strip, or click the date in the header for a calendar.',
      '**All projects** keeps one project. **Any time** keeps Last hour, This hour, or a part of the day: Morning, Afternoon, Evening or Night. {dots} keeps one agent, kind or session.',
      'In an entry’s details, **Show only this session** keeps that session’s work.',
      '{expand} opens the large view in a tab: **Day**, **Days** and **Project**. **Day** shows the day’s rundown beside a slim day clock; click a block to jump to its entry.',
      '**Days** shows days side by side: pick **1**, **2** or **3** to end on the chosen day, or **7** for its week, Monday to Sunday.',
      'On the day clock, click an hour to keep only that hour; Shift-click another to extend the range.'
    ]
  },
  {
    id: 'keys',
    title: 'Keys',
    keys: [
      { keys: ['←', '→'], text: 'Previous or next day; in Days, as many days as shown: 1, 2, 3 or a week.' },
      { keys: ['T'], text: 'Today.' },
      { keys: ['Esc'], text: 'Back: leaves an entry, the Guide or, in the large view, a project.' },
      { keys: ['⌘[', '⌘]'], text: 'Back and forward in the sidebar; Ctrl on Windows and Linux.' },
      { keys: ['↑', '↓'], text: 'Move in an open menu; Enter picks, Esc closes.' }
    ],
    items: [],
    after: 'The mouse’s back and forward buttons work in the sidebar too. Click an entry’s title to rename it: Enter saves, Esc keeps the old one.'
  },
  {
    id: 'connect',
    title: 'Connect agents',
    lead: 'Orca hands the `umlando` MCP server to the agents it launches: claude, codex, copilot, amp, opencode and pi in terminals, and chat sessions, omp among them.',
    items: ['Turn it on or off per agent or workspace in Orca’s **Settings → MCP servers**.'],
    after: 'Any other agent, such as omp in a plain terminal, adds this URL to its own MCP config once:'
  },
  {
    id: 'practice',
    title: 'Good practice',
    items: [
      'Ask agents to report once per task, with `cwd`. Ambiguous reports stay separate; a report never replaces another.',
      'Titles that say the outcome: “Fix login redirect loop”, not “Worked on auth”.',
      'Stopping early: `status` partial or blocked, with what is left in `next`.',
      'An entry under the wrong project: {dots} → **Move to project** in its details.',
      '**Summarize** at the end of the day or the week.'
    ]
  },
  {
    id: 'agent-brief',
    title: 'For your agent',
    lead: 'Paste this into AGENTS.md or CLAUDE.md, so agents report their work.',
    items: []
  }
]

const ICONS: Record<string, string> = { expand: EXPAND_ICON, dots: DOTS_ICON, light: LIGHT_ICON, auto: AUTO_ICON }
const text = (md: string): string => inline(md).replace(/\{(\w+)\}/g, (all, name: string) => (ICONS[name] ? `<span class="guide-icon">${ICONS[name]}</span>` : all))

/** One block per line, so a wrapped bullet hangs under its text. */
const codeHtml = (lines: readonly string[]): string =>
  `<pre class="guide-code"><code>${lines.map((l) => `<span class="gl${l.startsWith('- ') ? ' is-item' : ''}">${esc(l) || ' '}</span>`).join('')}</code></pre>`

/** The Copy feedback of the URL and of the instructions. */
export type GuideCopied = { url: Copied; brief: Copied }

function sectionHtml(s: Section, server: ServerInfo | null, copied: GuideCopied): string {
  const lead = s.lead ? `<p class="guide-lead">${text(s.lead)}</p>` : ''
  const keys = s.keys
    ? `<ul class="guide-keys">${s.keys.map((k) => `<li><span class="guide-kbd">${k.keys.map((key) => `<kbd>${esc(key)}</kbd>`).join('')}</span><span>${text(k.text)}</span></li>`).join('')}</ul>`
    : ''
  const items = s.items.length ? `<ul class="guide-list">${s.items.map((i) => `<li>${text(i)}</li>`).join('')}</ul>` : ''
  const after = s.after ? `<p class="guide-lead">${text(s.after)}</p>` : ''
  const extra =
    s.id === 'connect'
      ? `${urlRowHtml(server?.url || MCP_URL, copied.url)}${serverHtml(server)}`
      : s.id === 'agent-brief'
        ? `<div class="guide-brief"><div class="guide-brief-bar"><span class="guide-brief-name">AGENTS.md</span>${copyButtonHtml('copy-brief', null, 'Copy the instructions', copied.brief)}</div>${codeHtml(AGENT_BRIEF.trimEnd().split('\n'))}</div>`
        : ''
  return `<section class="guide-sec" id="g-${s.id}" aria-labelledby="g-${s.id}-h"><h2 class="guide-h" id="g-${s.id}-h">${s.title}</h2>${lead}${keys}${items}${after}${extra}</section>`
}

const CLOSE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7m0-7-7 7"/></svg>'

/** The way out: Back in the sidebar, where the Guide slides in like an entry; a close button in the tab's right column. */
export const guideNavHtml = (mode: Mode): string =>
  mode === 'panel'
    ? `<button class="back" type="button" data-action="back" title="Back (Esc)">${PREV_ICON}Back</button>`
    : `<button class="icon-btn guide-close" type="button" data-action="guide" aria-label="Close the Guide" title="Close (Esc)">${CLOSE_ICON}</button>`

/** The update check as the Guide shows it: the last answer, and whether one is under way. */
export type UpdateView = { check: Check | null; checking: boolean }
export const NO_CHECK: UpdateView = { check: null, checking: false }

/** Why a check failed, and when to try again. */
function failureText(check: Extract<Check, { state: 'failed' }>): string {
  switch (check.reason) {
    case 'offline':
      return 'Couldn’t reach GitHub. Check your connection, then try again.'
    case 'timeout':
      return 'GitHub didn’t answer in time. Try again.'
    case 'rate-limited':
      return `GitHub’s limit for checks from this network is reached. Try again ${check.retryAt ? `after ${timeOf(check.retryAt)}` : 'later'}.`
    case 'no-release':
      return 'GitHub lists no stable release of Umlando yet.'
    case 'unreadable':
      return 'GitHub’s answer couldn’t be read. Try again later.'
    case 'unavailable':
      return 'GitHub couldn’t be checked right now. Try again later.'
  }
}

const EXTERNAL_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 8 8M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3"/></svg>'
const urlButton = (label: string, url: string, accent: boolean, describedBy = ''): string =>
  `<button class="btn version-link${accent ? ' is-accent' : ''}" type="button" data-action="open-url" data-href="${esc(url)}" title="${esc(url)}"${describedBy ? ` aria-describedby="${describedBy}"` : ''}>${esc(label)}${EXTERNAL_ICON}</button>`

/** The Guide's last row: the shipped version, and Check for updates, which reads GitHub only when clicked. */
export function versionHtml({ check, checking }: UpdateView): string {
  const label = checking ? 'Checking…' : !check ? 'Check for updates' : check.state === 'failed' ? 'Try again' : 'Check again'
  const button = `<button class="version-check" type="button" data-action="check-update"${checking ? ' aria-disabled="true" aria-busy="true"' : ''}>${label}</button>`
  const row = `<div class="version-row"><span class="version-name">Umlando <code>v${esc(VERSION)}</code></span>${button}</div>`
  let state = ''
  let status = ''
  let more = ''
  if (checking) {
    state = 'checking'
    status = 'Checking GitHub for the latest release…'
  } else if (check?.state === 'failed') {
    state = 'failed'
    status = failureText(check)
  } else if (check?.state === 'current') {
    state = 'current'
    status = `Up to date: v${esc(check.latest)} is the latest release.`
  } else if (check?.state === 'ahead') {
    state = 'ahead'
    status = `This build is newer than the latest release, v${esc(check.latest)}.`
    more = '<p class="version-note">A development or unreleased build; nothing to update.</p>'
  } else if (check?.state === 'newer') {
    state = 'newer'
    status = `Update available: v${esc(check.latest)}.`
    more =
      `<div class="version-actions">${urlButton('Get update', CATALOG_URL, true, 'version-how')}${urlButton('Release notes', releaseUrl(check.latest), false)}</div>` +
      '<p class="version-note" id="version-how">Opens Orca’s plugin catalog; <strong>Open in Orca</strong> there leads to Settings → Plugins, where Orca updates Umlando. The catalog can list a release later than GitHub. A development load, folder install or pinned commit: update that copy yourself.</p>'
  }
  return `<section class="guide-version" aria-label="Version">${row}<p class="version-status${state ? ` is-${state}` : ''}" role="status">${status}</p>${more}</section>`
}

/** `server`: the MCP server's state from storage; `copied`: Copy feedback; `update`: the update check; `room`: how full the storage is. */
export const guideHtml = (server: ServerInfo | null, copied: GuideCopied, update: UpdateView, room: Room | null = null): string =>
  `<h1 class="guide-title">Guide</h1>\n<div class="guide">${GUIDE_SECTIONS.map((s) => sectionHtml(s, server, copied)).join('')}${room ? `<p class="guide-lead guide-room">${esc(roomText(room))}</p>` : ''}${versionHtml(update)}</div>`
