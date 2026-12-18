// A stand-in for Orca's frame API with a neutral demo day; the page's hash picks the theme and the stored view state.
import { LIVE_KEY, type Live } from '../../../src/capture'
import { dayKey, dayOf, DAYS_KEY, SERVER_KEY, type Entry } from '../../../src/model'
import { addDays, summaryKey, summaryName } from '../../../src/summary'

type Seed = { theme?: 'light' | 'dark'; ui?: Record<string, unknown> }
const seed: Seed = location.hash.length > 1 ? JSON.parse(decodeURIComponent(location.hash.slice(1))) : {}
document.documentElement.classList.add(seed.theme === 'dark' ? 'dark' : 'light')

// The clock stands at 17:20 on a fixed Thursday, so the images look the same whenever they are made and the week has busy days before it.
const RealDate = Date
const frozen = new RealDate(2026, 11, 10, 17, 20, 0, 0)
const now = frozen.getTime()
class DemoDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(now)
    else super(...(args as [number]))
  }
  static now = (): number => now
}
globalThis.Date = DemoDate as DateConstructor

const min = 60_000
const today = dayOf(now)
const at = (day: string, h: number, m: number): number => new RealDate(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime()

let n = 0
function entry(day: string, from: [number, number], to: [number, number] | null, fields: Partial<Entry>): Entry {
  const startedAt = at(day, ...from)
  const endedAt = to ? at(day, ...to) : null
  const repo = fields.project ?? null
  return {
    id: `e${++n}`,
    day,
    startedAt,
    endedAt,
    source: 'agent',
    title: 'Untitled',
    body: '',
    kind: null,
    status: endedAt ? 'done' : null,
    project: null,
    repo,
    workspaceId: `ws-${repo?.split('/')[1] ?? 'acme'}`,
    workspace: repo?.split('/')[1] ?? 'acme',
    branch: 'main',
    agent: 'claude',
    paneKey: `pane-${n}`,
    terminalId: `term-${n}`,
    sessionId: `0f${n}a9c2e-41d7-4b8e-9c1a-7e3d5b${String(n).padStart(6, '0')}`,
    sessionTitle: null,
    files: [],
    commits: [],
    links: [],
    labels: [],
    next: [],
    activeMs: (endedAt ?? now) - startedAt,
    ...fields
  }
}

const todays: Entry[] = [
  entry(today, [9, 5], [10, 20], {
    title: 'Fix the login redirect loop after sign-out',
    body: 'Sign-out cleared the session cookie but kept the cached redirect, so the next visit bounced between /login and /app. The redirect now reads the session first and the cache is dropped on sign-out.',
    kind: 'fix',
    project: 'acme/web',
    branch: 'fix/login',
    agent: 'claude',
    sessionTitle: 'Login loops after sign-out',
    files: ['app/(auth)/login/page.tsx', 'lib/session.ts', 'lib/session.test.ts'],
    commits: [
      { sha: '3f9c2a1', subject: 'Read the session before the cached redirect' },
      { sha: '8b14e07', subject: 'Drop the redirect cache on sign-out' }
    ]
  }),
  entry(today, [9, 40], [11, 15], {
    title: 'Rate-limit the public endpoints',
    body: 'Token bucket per API key, 120 requests a minute, with `Retry-After` on 429.',
    kind: 'feature',
    project: 'acme/api',
    branch: 'feat/rate-limit',
    agent: 'codex',
    sessionTitle: 'Rate limits for /v1',
    files: ['src/middleware/rate-limit.ts', 'src/middleware/rate-limit.test.ts', 'src/app.ts'],
    commits: [{ sha: 'c41d9e2', subject: 'Add a token-bucket rate limiter' }]
  }),
  entry(today, [11, 30], [12, 10], {
    title: 'Review the session refactor',
    body: 'Two comments on cookie lifetimes; otherwise ready to merge.',
    kind: 'review',
    project: 'acme/web',
    branch: 'refactor/session',
    agent: 'opencode',
    sessionTitle: 'Review PR 412',
    links: ['https://github.com/acme/web/pull/412']
  }),
  entry(today, [13, 0], [14, 25], {
    title: 'Write the v2 migration guide',
    body: 'Covers the renamed config keys and the new auth flow.',
    kind: 'docs',
    project: 'acme/docs',
    branch: 'docs/v2',
    agent: 'claude',
    sessionTitle: 'Docs for v2',
    files: ['guides/migrate-to-v2.mdx', 'guides/config.mdx'],
    commits: [{ sha: '5e0a7b3', subject: 'Add the v2 migration guide' }]
  }),
  entry(today, [13, 50], [15, 30], {
    title: 'Retry webhooks with backoff',
    body: 'Deliveries retry with exponential backoff up to an hour. The dead-letter queue is still missing.',
    kind: 'feature',
    status: 'partial',
    project: 'acme/api',
    branch: 'feat/webhook-retry',
    agent: 'omp',
    sessionTitle: 'Webhook retries',
    files: ['src/webhooks/deliver.ts', 'src/webhooks/backoff.ts', 'src/webhooks/deliver.test.ts'],
    commits: [{ sha: '9a2f6c8', subject: 'Retry failed deliveries with backoff' }],
    next: ['Add a dead-letter queue for deliveries that keep failing', 'Show retries in the webhook log']
  }),
  entry(today, [14, 40], [15, 5], {
    title: 'Fix flaky checkout tests',
    body: 'The tests raced the cart fetch; they now wait for it.',
    kind: 'test',
    project: 'acme/web',
    branch: 'fix/flaky-checkout',
    agent: 'codex',
    sessionTitle: 'Flaky checkout e2e',
    files: ['e2e/checkout.spec.ts'],
    commits: [{ sha: 'd7e3b10', subject: 'Wait for the cart before checkout' }]
  }),
  entry(today, [15, 45], null, {
    title: 'Add search to the docs',
    source: 'auto',
    kind: 'feature',
    project: 'acme/docs',
    branch: 'feat/search',
    agent: 'opencode',
    sessionTitle: 'Docs search',
    files: ['components/search.tsx', 'lib/search-index.ts']
  }),
  entry(today, [16, 30], null, {
    title: 'Ship dark mode for the dashboard',
    source: 'auto',
    kind: 'feature',
    project: 'acme/web',
    branch: 'feat/dark-mode',
    agent: 'claude',
    sessionTitle: 'Dark mode',
    files: ['app/globals.css', 'components/theme-toggle.tsx']
  }),
  // Last, so the ids above stay put: shoot.mjs points at e4, e5 and e7.
  entry(today, [15, 10], [15, 40], {
    title: 'Fix the avatar upload on Safari',
    body: 'Safari sent HEIC photos the resizer could not read; uploads now convert to JPEG first.',
    kind: 'fix',
    project: 'acme/web',
    branch: 'fix/avatar-safari',
    agent: 'omp',
    sessionTitle: 'Safari upload',
    files: ['lib/upload.ts', 'lib/upload.test.ts'],
    commits: [{ sha: '2c7d8e4', subject: 'Convert HEIC uploads to JPEG' }]
  }),
  entry(today, [15, 35], [16, 10], {
    title: 'Lazy-load the dashboard charts',
    body: 'The charts load as they scroll into view, so the dashboard paints first.',
    kind: 'feature',
    project: 'acme/web',
    branch: 'perf/charts',
    agent: 'codex',
    sessionTitle: 'Lazy charts',
    files: ['components/chart.tsx', 'app/dashboard/page.tsx'],
    commits: [{ sha: '6a1f3b9', subject: 'Load the charts on view' }]
  })
]

// Earlier days, lighter: Monday to Wednesday of this week fill the week strip and the Days view; a few days before them, the week before.
const earlier: [number, string, string, Entry['kind'], string, [number, number], [number, number]][] = [
  [-1, 'Set up preview deploys', 'acme/web', 'chore', 'claude', [10, 0], [11, 30]],
  [-1, 'Migrate to Postgres 17', 'acme/api', 'chore', 'codex', [13, 0], [15, 40]],
  [-1, 'Document the webhook events', 'acme/docs', 'docs', 'opencode', [16, 0], [17, 0]],
  [-2, 'Cursor pagination for list endpoints', 'acme/api', 'feature', 'omp', [9, 30], [12, 0]],
  [-2, 'Tidy the settings page', 'acme/web', 'refactor', 'claude', [14, 0], [15, 10]],
  [-2, 'Fix broken links in the guides', 'acme/docs', 'fix', 'codex', [15, 30], [16, 10]],
  [-3, 'Upgrade to Node 24', 'acme/web', 'chore', 'codex', [9, 15], [10, 30]],
  [-3, 'Add ETags to reads', 'acme/api', 'feature', 'omp', [11, 0], [13, 20]],
  [-3, 'Write the API changelog', 'acme/docs', 'docs', 'opencode', [15, 30], [16, 20]],
  [-6, 'Audit log for admin actions', 'acme/api', 'feature', 'claude', [10, 30], [12, 45]],
  [-6, 'Refresh the pricing page', 'acme/web', 'chore', 'opencode', [14, 0], [15, 0]],
  [-7, 'Investigate slow cold starts', 'acme/api', 'research', 'codex', [10, 15], [11, 45]]
]
const byDay = new Map<string, Entry[]>([[today, todays]])
for (const [offset, title, project, kind, agent, from, to] of earlier) {
  const day = addDays(today, offset)
  const list = byDay.get(day) ?? []
  list.push(entry(day, from, to, { title, project, kind, agent, sessionTitle: title, branch: 'main' }))
  byDay.set(day, list)
}

const lives: Live[] = todays
  .filter((e) => e.endedAt === null)
  .map((e) => ({ paneKey: e.paneKey!, entryId: e.id, day: e.day, workspaceId: e.workspaceId, terminalId: e.terminalId, agent: e.agent, workingSince: e.startedAt, lastAt: now - 2 * min, closedAt: null, head: null, path: null }))

const summary = [
  '## Overview',
  '- Sign-in and checkout are steadier; the public API is rate-limited',
  '- Webhook retries landed; the dead-letter queue is next',
  '',
  '## acme/web',
  '### Achieved',
  '- Sign-out no longer loops between login and the app',
  '- The dashboard paints first; charts load as they scroll in',
  '### In progress',
  '- Dark mode for the dashboard: theme toggle under way',
  '### Done',
  '- [x] Fix the login redirect loop',
  '- [x] Fix flaky checkout tests',
  '- [x] Fix the avatar upload on Safari',
  '- [x] Review the session refactor',
  '### To do',
  '- [ ] Merge the session refactor after the cookie lifetime notes',
  '',
  '## acme/api',
  '### Achieved',
  '- Public endpoints allow 120 requests a minute per key',
  '### In progress',
  '- Webhook retries back off up to an hour; no dead-letter queue yet',
  '### Done',
  '- [x] Rate-limit the public endpoints',
  '### To do',
  '- [ ] Add a dead-letter queue for deliveries that keep failing',
  '- [ ] Show retries in the webhook log',
  '',
  '## acme/docs',
  '### Achieved',
  '- The v2 migration guide covers renamed config keys and the new auth flow',
  '### In progress',
  '- Docs search: index and search box under way',
  '### Done',
  '- [x] Write the v2 migration guide'
].join('\n')

const storage: Record<string, unknown> = {
  [DAYS_KEY]: Object.fromEntries([...byDay].map(([day, list]) => [day, list.length])),
  [LIVE_KEY]: lives,
  [SERVER_KEY]: { url: 'http://127.0.0.1:41917/mcp', listening: true, error: null },
  projects: Object.fromEntries(['acme/web', 'acme/api', 'acme/docs'].map((p, i) => [p, now - i * 60 * min])),
  [summaryKey('day', summaryName('day', today))]: { scope: 'day', name: summaryName('day', today), text: summary, at: now - 20 * min, agent: 'claude' },
  // Dark shots match Orca's dark theme; light ones stay light.
  ui: { ...seed.ui, appearance: seed.theme === 'dark' ? 'auto' : 'light' }
}
for (const [day, list] of byDay) storage[dayKey(day)] = list
const settings: Record<string, unknown> = { 'capture.auto': true, 'summary.agent': 'claude' }

const requests: Record<string, unknown> = {
  'server.info': storage[SERVER_KEY],
  'entries.update': { ok: true },
  'entries.remove': { ok: true },
  'summary.ask': { agent: 'claude', name: summaryName('day', today) },
  'summary.targets': {
    sessions: [
      { terminalId: 't1', agent: 'claude', title: 'Rate limit the public API', busy: false },
      { terminalId: 't2', agent: 'codex', title: 'Fix the login redirect loop', busy: true }
    ],
    auto: { kind: 'session', terminalId: 't1' },
    agents: ['claude', 'codex', 'omp', 'opencode', 'pi', 'gemini', 'copilot', 'amp', 'cursor', 'droid']
  },
  'summary.cancel': { cancelled: true },
  'journal.open': null,
  'entry.open': null,
  'entry.resume': null
}

const quiet = { dispose: () => undefined }
Object.assign(globalThis, {
  orca: {
    storage: {
      get: async (key: string) => structuredClone(storage[key] ?? null),
      set: async (key: string, value: unknown) => void (storage[key] = value),
      keys: async () => Object.keys(storage),
      onDidChange: () => quiet
    },
    settings: {
      get: async (key: string) => settings[key],
      set: async (key: string, value: unknown) => void (settings[key] = value),
      onDidChange: () => quiet
    },
    plugin: { request: async (name: string) => structuredClone(requests[name] ?? null) },
    shell: { openExternal: async () => undefined },
    document: { get: async () => '' }
  }
})
