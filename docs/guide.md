# Agent Report Umlando guide

The same in short, with instructions for your agent: the **?** in the panel's header or in the large view's top bar.

## How entries arrive

### Automatic

When an agent in Orca starts working, Umlando opens an entry for that run. Waiting and blocked time do not count as active work. A completed run never reopens, even if the next task starts immediately in the same pane. Entries stay on their local start day, including runs that cross midnight. A span that goes quiet for 12 hours closes at its last known event, without guessing an outcome. Older entries remain as recorded; previously combined tasks cannot be reconstructed.

When the run ends, Umlando reads `git` in the workspace: the commits made since the entry started and the files changed. The run's outcome sets the status: success → `done`, failure → `failed`, cancelled or interrupted → `partial`. The title comes from the agent's terminal title, or its session title when that says little. Claude Code also reports the files it edits as it goes.

Each entry carries its project (see [Projects](#projects)), repo and branch, the agent and the time it started and ended. Turn **Record sessions automatically** off to keep only what agents report.

### Agent reports

An agent connected to Umlando calls `report` when it finishes. A report can fill one unedited capture, keeping the captured title, timing, files, commits and run outcome. Umlando checks the working directory, repository, task title and available session, pane and run IDs. It considers recently closed captures for up to 30 minutes. An ambiguous match, a later distinct report or a report without a capture gets its own entry with no invented active time. A shared folder alone is not enough to pick an agent.

## Smart Activity Grouping

**Grouped** in the sidebar and worklog brings related activities together after filtering. It works offline without reports, AI, keys or tokens. A shared task reference, meaningful files or related titles, branches and report text can connect work even hours apart. A nearby time, generic branch or shared project alone cannot. Different projects or repositories stay separate. In **Days** or **Project**, a task can span several dates; **Timeline** restores the original columns or chronological lists.

Expand a group to inspect its activities. Shared project, branch and agent information appears once. If a title matches the group name, open the numbered or initial activity to see its original title. Use ↑/↓ to move between rows and Enter to expand or open. Each activity still has its own details, editing, Open and Resume actions.

A group shows status counts, including blockers, and adds the recorded active times once, not the wall-clock gap between activities. Parallel agents' time is agent time, not elapsed time. Calendar counts, filters and summaries use the original entries. **Separate** in the expanded heading excludes those entries from grouping. **Reset to local** beside Grouped clears all manual separations and applied AI groups, including on other dates. Both views share these choices.

### Organize with AI

1. Use the date and filters to choose the work. Click **Organize with AI** to preview the exact list. Only projects with at least two matching activities are eligible; filter down if more than 60 activities qualify. Nothing is sent yet.
2. Check the workspace, titles, branches and up to three filenames per activity. Project and entry numbers are temporary. Choose an agent and click **Send** to start a **new** Orca session in the focused local workspace. This is separate from **Summarize** and does not type into existing sessions. The agent can run commands, use its provider and incur costs under its own settings.
3. Review each proposed name and its members. **Apply groups** changes only the view. Unlisted activities keep their local or previous grouping. **Cancel**, changing scope or leaving the request unanswered for five minutes discards the request, not the activities. Cancellation does not stop a launched agent. Duplicate, unknown, cross-project or stale results are refused. On failure, preview again or keep using local grouping.

## Connect agents

Orca hands the `umlando` MCP server to the agents it launches: claude, codex, copilot, amp, opencode and pi in terminals, and chat sessions. Turn it on or off per agent or workspace in Orca's **Settings → MCP servers** (From plugins).

Any other agent adds the server to its own MCP config once:

```
http://127.0.0.1:41917/mcp
```

omp run in a plain terminal is one of these: add the URL to omp's own MCP config.

To ask agents to report, add this to a repo's `AGENTS.md` or `CLAUDE.md`:

```md
## Work log

When you finish a task, call the `report` tool of the `umlando` MCP server once: a short title, a markdown body with what changed and why, `kind`, `status`, anything left in `next`, and `cwd` set to the directory you worked in.
```

### The `report` tool

| Field | |
| --- | --- |
| `title` | One line: what was done. Required. |
| `body` | Markdown: what changed and why. |
| `kind` | One of the kinds below. |
| `status` | One of the statuses below. |
| `next` | What is left to do, one item per string. |
| `labels` | Extra labels, such as an area or a ticket. |
| `links` | URLs: issues, pull requests, docs. |
| `cwd` | Absolute directory the agent worked in; helps identify the workspace and repository. |
| `sessionId`, `paneKey`, `runId` | Optional agent session, Orca pane and host run IDs. Supply only actual IDs when known. |
| `reportId` | Optional unique ID. Reuse with the same payload only for retries. Retries are checked against today and yesterday; without an ID, only recent identifiable repeats can be recognized. |

Kinds are `feature`, `fix`, `refactor`, `docs`, `test`, `chore`, `research`, `review`.

Statuses are `done`, `partial`, `blocked`, `failed`; an entry without one is still running or unknown.

## Who did it

Where known, the **Session** section shows the agent, session title and short ID. It distinguishes work **captured** automatically from work **reported** by the agent. A reported capture keeps the original capture title and the run outcome alongside the report. **Show only this session** filters the log to that session.

## Sidebar

The **Umlando** panel has, from top to bottom:

- **Week strip**: the days of the week, with dots on days that have work; arrows move by week.
- **Day card**: the chosen day's plain summary, and **Summarize** with **▾** beside it (see [Summaries](#summaries)).
- **Live agents**: which agents are working right now.
- **Filters**: see [Filters](#filters).
- **Grouped** or **Timeline**: related work together or the day's original entries, newest first, with time, title, status and labels.

Click an entry for its details: the body, the **Session** section, files, commits and what is left (**Next**).

- **Edit**: from an entry's ⋯ menu, rename it, set its kind or status, move it to another project, or delete it.
- **Open**: focus the entry's terminal if it is still open, else show its workspace.
- **Resume**: start the entry's agent session again, when Orca knows it.

The status bar shows today's count; a click toggles the sidebar.

Umlando stays light, even in Orca's dark theme. The sun beside **?** in the header (or in the large view's top bar) switches it to match Orca's theme; the moon makes it light again. The panel and the large view share the choice.

## Filters

- **All projects ▾**: one project, or all of them.
- **Any time ▾**: Last hour, Morning (06–12), Afternoon (12–18), Evening (18–24) or Night (00–06). In the large view, click an hour on the day clock to show only that hour; shift-click another to extend the range.
- **More**: agent, kind and session.

Filters stay as you change days.

## Projects

An entry is labelled with the repository it touched, even when the agent works in a folder workspace that holds several repos:

1. From the report's `cwd`: the repository root containing it, named as Orca names that project, else by its folder name.
2. Else from the one repository in that folder that got commits during the entry's span. While another agent works in the same folder, commits could be either's, so only the files this agent edited count, and no commits are attached.
3. If several repositories got commits, or none, the workspace's name stays.

To fix a label, choose **Move to project** from the entry's ⋯ menu.

## Large view

The expand button in the panel's header (or **Umlando: Open the worklog**) opens Umlando in a tab of the focused workspace. A month calendar sits beside counts by project, agent and kind, and there are three views:

- **Day**: the day's rundown, as in the panel but wider, with a line or two of each entry's notes; click an entry for its details. Beside it, a slim day clock spans the hours the day's work covers: overlapping entries sit side by side, coloured by project, and short ones stay easy to click. Click a block to jump to its entry, or an hour to filter to it (Shift-click extends).
- **Days**: days side by side, each a column of its entries; click one for its details. **1 · 2 · 3 · 7** beside the arrows picks how many: 1, 2 or 3 days end on the chosen day, and 7 shows its week, Monday to Sunday, where days with nothing logged fold to a slim column. ← and → move by as many days, or a week. The counts and the card cover the days shown; **Summarize** writes up the day with 1, the week with 7.
- **Project**: one project's last 14 days.

Orca opens tabs only for files in a workspace, so the tab is an empty file, `.umlando/Worklog`, created there once and reused. A `.umlando/.gitignore` beside it keeps everything in `.umlando/` out of git; one written by an older version is updated, any other is left alone.

## Summaries

Every day, week and project has a plain summary: entries, projects, active time and open items, such as `7 entries · 3 projects · 4h 12m`.

**Summarize** asks for a written one, in an agent session of the focused workspace. When there is one agent there, it gets the request as one line, even while it works: it takes it after what it is doing. When there are several, Umlando cannot tell which one you are looking at, so it opens **▾** for you to pick, starting on the one you picked last. With no agent there, Umlando starts a new session of the **Summary agent** in the focused workspace: by default the agent of your newest logged entry, else claude.

**▾** beside **Summarize** (on the panel's day card and in the large view's top bar) lists where else it can run: each agent session of the focused workspace, newest first, working ones marked **working**, and **New session** with claude, codex, omp, opencode, pi, gemini, copilot, amp, cursor or droid. The one the main click would use is ticked.

Umlando writes the log to a file the agent reads, such as `.umlando/summaries/day-2026-12-07.log.md`, and the agent writes its summary beside it, `day-2026-12-07.md`. Umlando picks that up within a few seconds, shows it under the plain one and deletes both files. An agent with the `umlando` MCP server may send it through the `summary` tool instead; whichever comes first counts. **Copy**, beside **More**, copies a written summary as markdown, ready to paste into notes, a chat or a pull request.

A written summary is a résumé of the work, not a change list. It opens with an **Overview** of what the period was about, then has a section per project, busiest first, with up to four parts in this order:

- **Achieved**: outcomes, what now works, ships or was decided, and why it matters.
- **In progress**: work still running, or left partial, blocked or failed, with where it stands.
- **Done**: each finished task, ticked.
- **To do**: open items and next steps, from what agents named as `next` and from unfinished work.

Parts with nothing in them are left out. The log file tells the agent this format and how to sort each entry; the agent may look at the projects' git history to see what an entry achieved, but changes nothing except the summary file.

While it waits, the card says **Asking claude…** (or whichever agent got it); hover it and click **Cancel** to stop waiting. The agent's terminal stays open. Umlando also stops waiting when that terminal closes, when a session it started finishes without writing a summary, or after 15 minutes, even across a restart of Orca.

## Settings

| Setting | Default | |
| --- | --- | --- |
| **Record sessions automatically** (`capture.auto`) | on | Off keeps only what agents report. |
| **Summary agent** (`summary.agent`) | `auto` | The agent a new session starts with when Summarize finds no idle agent in the focused workspace. `auto` takes the agent of your newest logged entry, else `claude`; or pick one of `claude`, `codex`, `omp`, `opencode`, `pi`, `gemini`, `copilot`, `amp`, `cursor`, `droid`. |

## Version and updates

The Guide (**?**) ends with Umlando's version, the one its manifest ships. **Check for updates** asks GitHub for this repository's latest stable release, only when you click it; drafts and prereleases do not count. It says whether you are up to date, an update is available, or this build is newer than the latest release (a development or unreleased build). If GitHub cannot be reached, answers slowly (8 seconds), has reached its rate limit for your network or answers with something unreadable, it says so, with **Try again**.

When an update is available:

- **Get update** opens [Umlando in Orca's plugin catalog](https://orca.dev/plugins/0xskars/agent-report-umlando). Its **Open in Orca** button takes you to Umlando in Orca's **Settings → Plugins**, where Orca updates it and asks again only if the update wants new access. Umlando never installs or changes anything itself.
- **Release notes** opens the release on GitHub.

The catalog picks up a new release after GitHub, so for a while the check can name a version Orca does not offer yet. A development load, a folder install or a commit pin does not follow the catalog: update that copy yourself.

## Requests

Umlando's panels talk to its worker through these requests (`orca.plugin.request`). For a development load (key `local.umlando`), scripts can call them too:

```sh
K=local.umlando
orca plugin dev request $K server.info --json
orca plugin dev request $K entries.update --data '{"day":"2026-12-01","id":"<id>","status":"done"}' --json
orca plugin dev request $K summary.ask --data '{"scope":"week","day":"2026-12-01"}' --json
```

| Area | Requests |
| --- | --- |
| Entries | `entries.update` (`day`, `id` plus any of `title`, `body`, `kind`, `status`, `labels`, `next`, `project` (a name, or `null` for no project)), `entries.remove` (`day`, `id`) |
| Sessions | `entry.open` (`day`, `id`), `entry.resume` (`day`, `id`) |
| Summaries | `summary.targets` (where Summarize can run: the focused workspace's sessions, where the main click runs, agents to start), `summary.ask` (`scope`: `day`, `week` or `project`; `day`; `project?`; `target?`: `{"kind":"session","terminalId":"…"}` or `{"kind":"new","agent":"…"}`, else where the main click runs), `summary.cancel` (`scope`, `name`) |
| Organization | `organize.preview` (`entries`: `day` and `id` pairs), `organize.ask` (`token`, `agent`), `organize.result`, `organize.apply`, `organize.cancel` (each with the preview's `token`) |
| Views | `journal.open` (the large view, in the focused workspace), `view.save` (`key`: `ui` or `grouping`, `value`: the panel's own view state, written by the worker when the storage is full) |
| Server | `server.info` (port, URL, whether it listens) |
| Version | `version.check` (reads the latest stable GitHub release once; overlapping calls share it): `state` `current`, `newer` or `ahead` with `current` and `latest`, or `failed` with `reason` (`offline`, `timeout`, `rate-limited`, `no-release`, `unreadable`, `unavailable`) and `retryAt` |

Days are `YYYY-MM-DD`. Invalid input fails with `invalid_params` and says what to fix.

## How much the log keeps

Orca gives a plugin 5 MiB, 256 KiB per value and 1024 values. Umlando compresses entries and spreads a busy day over several values, so a day has no limit of its own. A usual report takes about 800 bytes, so the full text of some 6,000 reports fits: about seven weeks at 130 a day, three at 300.

When the storage is full, new work is still logged and older entries make room, always oldest day first:

1. Days written by older versions are compressed, and data that only recognizes repeated reports goes. You lose nothing.
2. Text goes, with the file and commit lists. The entry keeps its title, time, project, agent, session, status, labels, **Next** and links. An entry you edited yourself keeps everything.
3. Whole days go, with the summaries up to that day and entries you edited, but only when there is no older text left to give up: after about three months at 300 reports a day.

Today and yesterday are never touched. Each time, at least 256 KiB is freed. An entry that gave up its text has a **Removed** note in its details. The Guide (**?**) shows how much was in use at the last start or clean-up, and up to which day text or whole days went; the status bar's tooltip and the reply to the report that made it happen say so too. To keep the text of old work, **Summarize** the day or week before that and **Copy** the result.

The 1024 values are a limit of their own: every day takes one to three and every written summary one. Text takes no value of its own, so when they run out, after almost three years of daily use or sooner with many summaries, the oldest days go whole, with any text they still have, about 16 values at a time.

A single entry too large for one value gives up its file and commit lists and keeps its text.

## Privacy and data

- Entries and summaries live in Umlando's own storage in Orca, on your machine.
- The MCP server listens on `127.0.0.1:41917` only, and refuses requests from browsers (an `Origin` header) or with a non-loopback `Host`.
- Umlando makes one outbound network request, and only when you click **Check for updates** in the Guide: an anonymous HTTPS `GET` of `https://api.github.com/repos/0xskars/agent-report-umlando/releases/latest`, with no token, cookies or data about you or your work, cut off after 8 seconds. Nothing is checked in the background. It reads `git` in workspaces, nested repositories and a report's `cwd`. Grouping preferences live in the plugin's local view state.
- **Organize with AI** writes the previewed metadata and instructions to a unique `.umlando/summaries/organize-….json.log.md` only on Send. The agent writes its proposed `.json` beside it. Umlando removes both on receipt, cancellation, timeout or normal worker shutdown. Files written late or left by a crash may remain. No report bodies, directory paths, session IDs, commit messages, conversations, diffs or file contents are added to this list. Titles, branches and filenames can still be sensitive. The selected agent may share them with its model provider.
- From agents' tool calls it keeps file paths only, never file contents or command text.
