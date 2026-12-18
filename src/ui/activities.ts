// View preferences are shared by the two frames. Reviews and disclosures belong to one frame.
import { boundary, groupEntries, GROUPING_KEY, preferences, type Group, type Preferences, type Proposal } from '../grouping'
import { record, type Entry } from '../model'
import { MAX_SELECTION, type Preview } from '../organize'
import { groupingBar, groupsHtml, type Flow } from './groups'
import { saveView } from './save'

export class Activities {
  private prefs = preferences(null)
  private open = new Set<string>()
  private groups: Group[] = []
  private groupedWith?: Preferences
  private shown: readonly Entry[] = []
  private scope = ''
  private flow: Flow | null = null
  private poll?: ReturnType<typeof setTimeout>
  private render: () => void
  private fail: (error: unknown) => void

  constructor(render: () => void, fail: (error: unknown) => void) {
    this.render = render
    this.fail = fail
  }

  load(value: unknown): void {
    this.prefs = preferences(value)
  }

  private save(next: Preferences): void {
    this.prefs = next
    this.render()
    void saveView(GROUPING_KEY, next).catch(this.fail)
  }

  view(shown: readonly Entry[], scope: string, selected: string | null, wide: boolean, multi: boolean, menu: string | null, scoped: boolean) {
    if (scope !== this.scope) {
      this.cancel()
      this.scope = scope
    }
    if (this.groupedWith !== this.prefs || shown.length !== this.shown.length || shown.some((e, i) => this.shown[i] !== e)) {
      this.groups = this.prefs.timeline ? [] : groupEntries(shown, this.prefs)
      this.groupedWith = this.prefs
    }
    this.shown = shown
    const list = this.groups.length && (!multi || this.groups.some((g) => g.entries.length > 1)) ? groupsHtml(this.groups, this.open, selected, wide, multi, scoped) : null
    const bar = scope ? groupingBar(this.prefs, this.flow, menu, shown.length > 1) : ''
    return { bar, list }
  }

  reveal(id: string): void {
    const group = this.groups.find((g) => g.entries.some((e) => e.id === id))
    if (group) this.open.add(group.id)
  }

  choose(agent: string): void {
    if (this.flow?.stage !== 'preview') return
    this.flow.agent = agent
    this.render()
  }

  cancel(): boolean {
    if (!this.flow) return false
    clearTimeout(this.poll)
    const token = this.flow.preview?.token
    this.flow = null
    if (token) void orca.plugin.request('organize.cancel', { token }).catch(this.fail)
    return true
  }

  action(name: string, value: string): boolean {
    switch (name) {
      case 'group-mode':
        this.save({ ...this.prefs, timeline: value === 'timeline' })
        break
      case 'group':
        if (!this.open.delete(value)) this.open.add(value)
        this.render()
        break
      case 'separate': {
        const group = this.groups.find((g) => g.id === value)
        if (group) this.save({ ...this.prefs, separate: [...this.prefs.separate, ...group.entries.map((e) => e.id)] })
        break
      }
      case 'reset-groups':
        this.save(preferences(null))
        break
      case 'organize-cancel':
        this.cancel()
        this.render()
        break
      case 'organize': {
        const projects = new Map<string, number>()
        for (const e of this.shown) {
          const key = boundary(e)
          if (key) projects.set(key, (projects.get(key) ?? 0) + 1)
        }
        const entries = this.shown.filter((e) => (projects.get(boundary(e) ?? '') ?? 0) > 1)
        this.flow = { stage: 'loading', entries }
        if (!entries.length || entries.length > MAX_SELECTION) {
          this.flow.stage = 'error'
          this.flow.error = entries.length ? `Filter to ${MAX_SELECTION} activities or fewer.` : 'Choose at least two activities in the same project.'
        } else void this.request(this.flow, 'preview')
        this.render()
        break
      }
      case 'organize-send':
        if (this.flow?.stage === 'preview' && this.flow.agent) {
          this.flow.stage = 'waiting'
          void this.request(this.flow, 'ask')
          this.render()
        }
        break
      case 'organize-apply':
        if (this.flow?.stage === 'review') {
          this.flow.stage = 'applying'
          void this.request(this.flow, 'apply')
          this.render()
        }
        break
      default: return false
    }
    return true
  }

  private async request(flow: Flow, step: 'preview' | 'ask' | 'result' | 'apply'): Promise<void> {
    try {
      const input: { entries: { id: string; day: string }[] } | { token: string; agent: string } =
        step === 'preview' ? { entries: flow.entries.map(({ id, day }) => ({ id, day })) } : { token: flow.preview!.token, agent: flow.agent! }
      const result = record(await orca.plugin.request(`organize.${step}`, input))
      if (flow !== this.flow) {
        if (step === 'preview') await orca.plugin.request('organize.cancel', { token: String(result.token) })
        return
      }
      if (step === 'preview') {
        flow.preview = result as Preview
        flow.stage = 'preview'
      } else if (step === 'ask' || result.waiting) {
        this.poll = setTimeout(() => { void this.request(flow, 'result') }, 2000)
        return
      } else if (step === 'result') {
        flow.stage = 'review'
        flow.proposals = result.proposals as Proposal[]
      } else {
        const proposals = result.proposals as Proposal[]
        const assigned = new Set(proposals.flatMap((p) => p.ids))
        const kept = this.prefs.proposals.map((p) => ({ ...p, ids: p.ids.filter((id) => !assigned.has(id)) })).filter((p) => p.ids.length > 1)
        this.flow = null
        this.save({ timeline: false, proposals: [...kept, ...proposals], separate: this.prefs.separate.filter((id) => !assigned.has(id)) })
        return
      }
    } catch (error) {
      if (flow !== this.flow) return
      flow.stage = 'error'
      flow.error = error instanceof Error ? error.message : 'Organization failed. Local groups are unchanged.'
    }
    this.render()
  }
}
