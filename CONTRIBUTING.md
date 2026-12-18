# Contributing

Thanks for helping. The best way in is an [issue](https://github.com/0xskars/agent-report-umlando/issues/new/choose): a bug with steps to reproduce, or an idea with the problem it solves.

Everyone taking part, in issues, pull requests and discussions, follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Prerequisites

- [Orca](https://orca.dev) 1.4.276 or newer, with its `orca` CLI.
- Node.js, for `npx` (type checking only; the plugin itself has no build step and no dependencies).
- `git` on your `PATH`, for the commits and files of automatic entries.

## Setup

```sh
git clone https://github.com/0xskars/agent-report-umlando.git && cd agent-report-umlando
orca plugin types .      # writes the Orca typings into .orca/
orca plugin dev load .   # then re-run with the --approve <fingerprint> it prints
```

Orca reloads the plugin when files change. A dev-loaded Umlando answers `orca plugin dev request local.umlando <request>`.

## Checks

CI runs these on every push and pull request, against the Orca version pinned in `.github/orca.json`:

```sh
orca plugin types .
npx -y -p typescript@7.0.2 tsc -p . --noEmit   # types
orca plugin validate .                          # manifest and packaging
orca plugin test .                              # unit tests (*.test.ts)
orca plugin release-entry .                     # the catalog entry builds
```

`orca plugin check .` also renders the panel and the large view; it needs the Orca app, so run it locally.

## Code map

| File | What it does |
| --- | --- |
| `orca-plugin.json` | Manifest: panel, large view editor, commands, status bar, settings, hook, MCP server, capabilities. |
| `src/worker.ts` | The worker: every request, agent events, the hook, MCP tools, summaries, status bar. |
| `src/model.ts` | Pure entry rules: kinds, statuses, days, patches, filters, label colours. |
| `src/store.ts` | Where a day's entries live: compressed parts under Orca's limit for one value, and how an entry moves between them. |
| `src/room.ts` | What gives way, oldest first, when Orca's storage is full, and how the log says so. |
| `src/testing.ts` | For tests: Orca's storage with its real limits, and made-up reports. |
| `src/capture.ts` | Pure span rules: which pane is working, when an entry continues or closes. |
| `src/summary.ts` | Pure summaries: digests, durations, weeks, scopes and their storage keys. |
| `src/mcp.ts` | The MCP protocol: tools, JSON-RPC messages and replies. |
| `src/update.ts` | The shipped version (tested against `orca-plugin.json`), SemVer order and the click-only check of the latest GitHub release. |
| `src/server.ts` | The loopback HTTP server, with its Origin and Host checks. |
| `src/git.ts` | Read-only `git`: commits and changed files since a time, and which repository a path or span belongs to. |
| `src/node.d.ts` | Types for the few Node built-ins the worker uses. |
| `src/ui/panel.html`, `panel.ts` | The sidebar panel: week strip, day card, filters and the timeline. |
| `src/ui/journal.html`, `journal.ts` | The large view tab: Day clock, Week and Project, with the month calendar. |
| `src/ui/app.ts` | Controller for the panel and the large view: storage, events, menus, filters. |
| `src/ui/view.ts` | Pure HTML builders for entries, timelines and summaries. |
| `src/ui/save.ts` | Writes the UI's view state, through the worker when the storage is full. |
| `src/ui/guide.ts` | The Guide page's text, and the instructions for agents. |
| `src/ui/calendar.ts` | The calendar: months, days with work, selection. |
| `src/ui/markdown.ts` | A small, safe markdown renderer. |
| `src/ui/html.ts` | HTML escaping. |
| `src/ui/app.css` | All styles. |

## Conventions

- The worker is the only writer of storage, except the UI's own view state; the UI asks it through requests.
- Keep logic pure and in testable modules (`model`, `store`, `room`, `capture`, `summary`, `mcp`, `view`, `guide`, `calendar`), with a `*.test.ts` beside each.
- Keep only file paths from agents' tool calls, never contents or command text; `git` is read, never written.
- No native `<select>` or `<datalist>`; use the existing menus.
- Comments are one line.
- Keep the UI minimal: a new control has to earn its place.

## Pull requests

Pull requests are open to collaborators only. Anyone can read them and comment, and anyone can open an issue; a change that an issue agrees on can be invited as a pull request.

For collaborators:

1. Branch from `main` and keep the change to one topic.
2. Add or update tests for logic changes; CI has to pass.
3. Update `README.md`, `docs/guide.md` and `CHANGELOG.md` (under **Unreleased**) when behaviour changes.
4. Open the pull request and fill in the template. `@0xskars` reviews every change; it is squash-merged.

## Forks

Agent Report Umlando is MIT licensed: you may fork it, change it and publish your own version. A fork cannot change this repository. If you publish a fork as an Orca plugin, give it its own name and `id` so it is not mistaken for Agent Report Umlando.

## Releases

A release is a `vX.Y.Z` tag on `main` whose version matches `orca-plugin.json` and has a section in `CHANGELOG.md`. The Release workflow checks both, runs every check, and publishes the GitHub release with its notes and a provenance attestation; the Orca plugin directory picks up the tag within an hour. Only the maintainer can push release tags.

A weekly workflow checks the latest Orca release and opens a pull request that moves CI to it when every check passes, or an issue when one fails.
