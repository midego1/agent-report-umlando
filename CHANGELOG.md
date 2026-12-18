# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The Guide shows how much of Orca’s 5 MiB the log uses, and what old entries gave up once it was full.

### Changed

- Entries are stored compressed, in as many parts per day as it takes: about 800 bytes for a usual report instead of 2 KB. Days from older versions open as before and need no step.
- When Orca’s storage is full, the oldest entries give up their text and file lists; entries you edited keep them. Whole days, with their summaries and edited entries, go only when no older text is left, or when Orca’s 1024 keys run out, which takes years. Today and yesterday are never touched. The entry’s details, the Guide, the status bar’s tooltip and the reply to the report that made it happen say what went.
- Going back to 0.2.1 or older shows only what that version wrote itself; nothing is deleted, and updating again brings the rest back.

### Fixed

- A busy day no longer stops the log. From 256 KiB on, about 130 reports, every report of that day failed with “value exceeds 262144 bytes”, and automatic entries went missing until midnight.
- The log no longer stops when it reaches Orca’s limits for a plugin, 5 MiB and 1024 keys.
- The calendar counts an entry again when Orca stopped right after storing it.

## [0.2.1] - 2026-12-16

### Added

- The Guide now shows your installed version. Click **Check for updates** to compare it with the latest stable release and open the release notes or Orca’s plugin catalog if there’s an update.
- The check makes one anonymous request to GitHub only when you ask. No background checks, automatic installs or new permissions.

## [0.2.0] - 2026-12-16

### Added

- **Grouped** brings related activities together locally, with status counts, active time and expandable original entries. **Timeline** restores chronological order. Separate a mistaken group or reset to local grouping.
- **Organize with AI** previews the filtered metadata before you choose a new Orca agent session and send it. Review the proposed names and groups before applying them.

### Changed

- The sidebar and **Day**, **Days** and **Project** views show shared details once per group. Expand a task to inspect or edit each activity, or pick one on the day clock.
- Each completed run keeps its own entry. Older entries stay intact; previously combined work cannot be split retroactively.

### Fixed

- A new run no longer overwrites the last task in a pane. Reports do not overwrite other reports or manual edits. Ambiguous reports stay separate, and retries with an ID do not count twice.
- Pauses, late status events, reused panes and overlapping agents no longer silently add waiting time or assign shared workspace changes to every agent.

## [0.1.4] - 2026-12-08

### Added

- **▾** beside **Summarize**, on the panel's day card and in the large view's top bar: pick an agent session of the focused workspace, working ones too, or start a new one of claude, codex, omp, opencode, pi, gemini, copilot, amp, cursor or droid.
- Hover **Asking…** and click **Cancel** to stop waiting for a summary; the agent's terminal stays open.
- **Copy** beside **More** on a written summary, in the panel's day card and the large view: copies it as markdown, ready to paste into notes, a chat or a pull request.

### Changed

- **Summarize** runs in an agent session of the focused workspace, working or not: the request arrives as one line and the log as a file in `.umlando/summaries/`. With several sessions there, **▾** opens so you pick yours; with none, it starts a new session. **Asking…** names the agent that got it.
- **Summary agent** now picks only the agent a new session starts with. Its new default, **Auto**, takes the agent of your newest logged entry, else claude; gemini, cursor and droid join the list.
- `.umlando/.gitignore` now keeps everything in `.umlando/` out of git; one written by an older version is updated on its own.
- Written summaries are a résumé per project: **Achieved**, **In progress**, **Done** and **To do**, after a short **Overview**, instead of a list of changes.

### Fixed

- Summarize opened an agent you may not be signed in to, and only agents given the `umlando` MCP server could send a summary back. The agent now writes it to `.umlando/summaries/` in the workspace, and Umlando picks it up from there; the `summary` tool still works, and summaries asked for before a restart still arrive.
- **Asking…** no longer hangs after the agent's terminal closes, or after a session Umlando started finishes without writing a summary.
- Gemini sessions can be resumed from an entry, and a new agent in Orca no longer breaks the plugin's checks.

## [0.1.3] - 2026-12-07

### Added

- Appearance: Umlando stays light, even in Orca's dark theme; the sun beside **?** in the panel's header and the large view's top bar switches it to match Orca's theme, the moon back to light. Both views follow the choice.

### Fixed

- Titles that start with the agent's prefix and a `> TAG:` (such as `π - > SEED: …`) lose the tag too.

## [0.1.2] - 2026-12-07

### Changed

- Large view: **Day** reads as the panel's rundown, wider, with a line or two of each entry's notes, beside a slim day clock. The clock spans only the hours the day's work covers, puts overlapping entries side by side, keeps short ones easy to click and shows a block's whole title on hover; clicking a block scrolls the rundown to its entry.
- Large view: **Week** is now **Days**, with **1 · 2 · 3 · 7** to pick how many days show. 1, 2 or 3 days end on the chosen day in wide, readable columns, each row with its time, title and a line of project, agent and status; 7 is the week, Monday to Sunday, where days with nothing logged fold to a slim column so busy ones get the room. ← and → move by the days shown. **Summarize** writes up the day with 1 and the week with 7.

### Fixed

- Projects per repository: while several agents work in the same folder, an entry is no longer labelled with a repository another agent committed to; only the files the agent itself edited name the project, and no commits are attached.

## [0.1.1] - 2026-12-06

### Changed

- The cover, screenshots and README hero are WebP now: the plugin is a fifth of its former size.

## [0.1.0] - 2026-12-06

### Added

- Automatic entries for agent work in Orca: one per stretch of work in a pane, continued when work resumes within 30 minutes, with commits, changed files and the run's outcome.
- Agent reports through the `umlando` MCP server at `http://127.0.0.1:41917/mcp`: tool `report` with title, body, kind, status, next steps, labels and links.
- Sidebar with a week strip, a day card with its summary, the agents working now, and the day's timeline, newest first; labels for project, branch, agent and kind.
- Who did it: every entry names its agent and session (title and short id) and whether it was captured or reported; **Show only this session** filters to it.
- Filters: **All projects ▾**, **Any time ▾** (Last hour, Morning, Afternoon, Evening, Night) and more for agent, kind and session; they stay as you change days.
- Projects per repository: entries in a folder holding several repos are labelled with the repository they touched, from the report's `cwd` or the one repository with commits; move an entry to another project from its ⋯ menu.
- Large view in a tab: a day clock with lanes by project (click an hour to filter, shift-click to extend), Week and Project, with a month calendar and counts by project, agent and kind.
- Plain summaries for every day, week and project, and **Summarize**, which asks an agent for a written one through the `summary` tool.
- Edit or delete an entry; open its terminal or resume its agent session.
- Today's count in the status bar.
- Settings: **Record sessions automatically** and **Summary agent**.
- A **Guide** page behind the **?** in the sidebar's header and the large view's top bar: the basics, finding work, keys, connecting agents, good practice, and instructions to copy into AGENTS.md or CLAUDE.md. It opens once by itself on a fresh install.
- Requests for the panels: `entries.update` (also `project`), `entries.remove`, `entry.open`, `entry.resume`, `summary.ask`, `journal.open`, `server.info`, `guide.firstRun`.
