import { assert, test } from 'orca/testing'
import { TOOLS } from '../mcp'
import { KINDS, STATUSES } from '../model'
import { CATALOG_URL, VERSION, type Check } from '../update'
import { AGENT_BRIEF, GUIDE_SECTIONS, guideHtml, guideNavHtml, NO_CHECK, versionHtml } from './guide'

const NONE = { url: null, brief: null } as const
const unesc = (html: string): string => html.replace(/&#(\d+);/g, (_all, code: string) => String.fromCharCode(Number(code)))

test('the Guide has its sections in order, with its title and every icon filled in', () => {
  const html = guideHtml(null, NONE, NO_CHECK)
  assert.ok(html.startsWith('<h1 class="guide-title">Guide</h1>'))
  const titles = [...html.matchAll(/<h2 class="guide-h"[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1])
  assert.deepEqual(titles, ['Basics', 'Activity grouping', 'Finding work', 'Keys', 'Connect agents', 'Good practice', 'For your agent'])
  assert.deepEqual(GUIDE_SECTIONS.map((s) => s.title), titles)
  assert.ok(GUIDE_SECTIONS.find((s) => s.id === 'practice')!.items.length <= 6, 'good practice stays short')
  assert.ok(!/\{\w+\}/.test(html), 'every icon placeholder is filled')
  assert.match(html, /<kbd>Esc<\/kbd>/)
})

test('the way out: Back in the sidebar, a close button in the tab', () => {
  assert.match(guideNavHtml('panel'), /<button class="back" type="button" data-action="back" title="Back \(Esc\)">/)
  assert.match(guideNavHtml('journal'), /data-action="guide" aria-label="Close the Guide"/)
})

test('the brief names every report field, kind and status, and keeps summary for when a prompt asks', () => {
  for (const field of Object.keys(TOOLS[0].inputSchema.properties)) assert.ok(AGENT_BRIEF.includes(`\`${field}\`:`), field)
  assert.ok(AGENT_BRIEF.includes(`one of ${KINDS.join(', ')}.`), 'every kind')
  assert.ok(AGENT_BRIEF.includes(`one of ${STATUSES.join(', ')}.`), 'every status')
  assert.match(AGENT_BRIEF, /call the `report` tool of the `umlando` MCP server once/)
  assert.match(AGENT_BRIEF, /Call `summary` only when a prompt asks/)
})

test('copy targets: the brief as written, and the URL the server reports', () => {
  const html = guideHtml(null, NONE, NO_CHECK)
  assert.match(html, /<button class="copy-btn" type="button" data-action="copy-brief" aria-label="Copy the instructions">/)
  const shown = [...html.matchAll(/<span class="gl(?: is-item)?">([^<]*)<\/span>/g)].map((m) => unesc(m[1]!))
  assert.equal(shown.join('\n'), AGENT_BRIEF.trimEnd().replace(/^$/gm, ' '), 'every line shows, as copied')
  assert.match(html, /data-action="copy-url" data-value="http:\/\/127\.0\.0\.1:41917\/mcp"/)
  assert.match(html, /class="server"[^]*Starting…/)

  const listening = guideHtml({ url: 'http://127.0.0.1:5000/mcp', listening: true, error: null }, { url: null, brief: 'ok' }, NO_CHECK)
  assert.match(listening, /data-action="copy-url" data-value="http:\/\/127\.0\.0\.1:5000\/mcp"/)
  assert.match(listening, /class="server is-ok"/)
  assert.match(listening, /class="copy-btn is-copied" type="button" data-action="copy-brief"/)
  assert.match(listening, /class="copy-btn" type="button" data-action="copy-url"/, 'only the brief shows Copied')
  assert.match(guideHtml({ url: '', listening: false, error: 'Port 41917 is taken' }, { url: 'failed', brief: null }, NO_CHECK), /class="server is-error"[^]*Port 41917 is taken/)
})

test('the version row: the shipped version and Check for updates, which keeps one button through every state', () => {
  const text = (html: string): string => unesc(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
  const view = (check: Check | null, checking = false): string => versionHtml({ check, checking })
  const failed = (reason: Extract<Check, { state: 'failed' }>['reason'], retryAt: number | null = null): Check => ({ state: 'failed', current: VERSION, reason, retryAt })

  const idle = view(null)
  assert.match(guideHtml(null, NONE, NO_CHECK), /<section class="guide-version" aria-label="Version">/)
  assert.equal(text(idle), `Umlando v${VERSION} Check for updates`)
  assert.match(idle, /<button class="version-check" type="button" data-action="check-update">Check for updates<\/button>/)
  assert.match(idle, /<p class="version-status" role="status"><\/p>/, 'the live region is there before anything is said')

  const checking = view(null, true)
  assert.match(checking, /data-action="check-update" aria-disabled="true" aria-busy="true">Checking…</)
  assert.match(checking, /class="version-status is-checking" role="status">Checking GitHub/)

  const current = view({ state: 'current', current: VERSION, latest: VERSION })
  assert.equal(text(current), `Umlando v${VERSION} Check again Up to date: v${VERSION} is the latest release.`)
  assert.ok(!current.includes('open-url'), 'nothing to get when current')
  const ahead = view({ state: 'ahead', current: VERSION, latest: '0.0.1' })
  assert.match(text(ahead), /newer than the latest release, v0\.0\.1\. A development or unreleased build; nothing to update\.$/)
  assert.ok(!ahead.includes('open-url'))

  const newer = view({ state: 'newer', current: VERSION, latest: '9.1.0' })
  assert.match(newer, /class="version-status is-newer" role="status">Update available: v9\.1\.0\.</)
  assert.ok(newer.includes(`data-action="open-url" data-href="${CATALOG_URL}" title="${CATALOG_URL}" aria-describedby="version-how">Get update`))
  assert.match(newer, /data-action="open-url" data-href="https:\/\/github\.com\/0xskars\/agent-report-umlando\/releases\/tag\/v9\.1\.0"[^>]*>Release notes/)
  assert.match(text(newer), /Opens Orca’s plugin catalog; Open in Orca there leads to Settings → Plugins, where Orca updates Umlando\. The catalog can list a release later than GitHub\. A development load, folder install or pinned commit: update that copy yourself\.$/)
  assert.ok(!/installed|upgraded|orca plugin/i.test(text(newer)), 'it claims nothing was installed and gives no command')

  for (const [reason, said] of [
    ['offline', 'Couldn’t reach GitHub'],
    ['timeout', 'didn’t answer in time'],
    ['rate-limited', 'Try again later.'],
    ['no-release', 'no stable release'],
    ['unreadable', 'couldn’t be read'],
    ['unavailable', 'couldn’t be checked']
  ] as const) {
    const html = view(failed(reason))
    assert.match(html, />Try again<\/button>/, reason)
    assert.match(html, /class="version-status is-failed" role="status">/, reason)
    assert.ok(text(html).includes(said), `${reason}: ${text(html)}`)
  }
  assert.match(text(view(failed('rate-limited', new Date(2026, 11, 16, 17, 45).getTime()))), /Try again after 17:45\.$/)
  // The button stays the row's last child in every state, so a repaint keeps its focus.
  for (const html of [idle, checking, newer, ahead, view(failed('offline'))]) assert.match(html, /^<section[^>]*><div class="version-row"><span class="version-name">[^]*?<\/span><button class="version-check"[^>]*>[^<]*<\/button><\/div><p class="version-status/)
})

test('no dev-only advice unless labelled, and no long words to push the narrow panel sideways', () => {
  const lines = [...AGENT_BRIEF.split('\n'), ...unesc(guideHtml(null, NONE, NO_CHECK)).split(/<[^>]+>/)]
  const dev = lines.filter((l) => /orca plugin|local\.umlando|dev load/.test(l))
  assert.ok(dev.every((l) => /development loads only/i.test(l)), dev.join('\n'))
  const words = [AGENT_BRIEF, ...GUIDE_SECTIONS.flatMap((s) => [s.lead ?? '', s.after ?? '', ...s.items, ...(s.keys ?? []).map((k) => k.text)])].join(' ').split(/\s+/)
  assert.deepEqual(words.filter((w) => w.length > 30), [])
})

test('the Guide says how full the storage is, and what old entries gave up for it', () => {
  assert.ok(!guideHtml(null, NONE, NO_CHECK).includes('guide-room'))
  assert.match(guideHtml(null, NONE, NO_CHECK, { used: 2_621_440 }), /<p class="guide-lead guide-room">Storage: 2\.5 of 5 MiB\. When it is full/)
  assert.match(guideHtml(null, NONE, NO_CHECK, { used: 5_000_000, text: '2026-10-03' }), /4\.8 of 5 MiB\. The log is full[^<]*entries up to 2026-10-03 gave up their text and file lists\./)
})
