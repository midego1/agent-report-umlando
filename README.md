<p align="center"><img src="images/icon.png" alt="" width="128" /></p>

<h1 align="center">Agent Report Umlando</h1>

<p align="center">Work log and daily changelog for your coding agents in <a href="https://orca.dev">Orca</a>: what changed, where and when, by project, branch and agent.</p>

<p align="center">
  <a href="https://github.com/0xskars/agent-report-umlando/actions/workflows/ci.yml"><img src="https://github.com/0xskars/agent-report-umlando/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/0xskars/agent-report-umlando/releases/latest"><img src="https://img.shields.io/github/v/release/0xskars/agent-report-umlando?label=release&color=5b8def" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/license-MIT-5b8def" alt="License: MIT" />
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/hero-dark.webp" />
    <img src="images/hero-light.webp" alt="See what your agents did: the Umlando sidebar in front, with callouts for filters by project and hour, live agents and who did each entry; an entry's details beside it and the worklog's Day view behind" width="960" />
  </picture>
</p>

## Features

- **Smart Activity Grouping**: see related work together, keep blockers visible or switch back to the original timeline. Runs locally without an agent. **Organize with AI** optionally asks an Orca agent you choose for groups to review. [Grouping and privacy →](docs/guide.md#smart-activity-grouping)
- **Automatic capture**: each run gets its own entry, with its outcome and the commits and changed files Umlando can attribute to it. [How entries arrive →](docs/guide.md#how-entries-arrive)
- **Agent reports**: agents write what they did, what is left and why, through the `umlando` MCP server. [Connect agents →](docs/guide.md#connect-agents)
- **Who did it**: see the agent and session when known, and whether work was captured or reported; show only one session in a click. [Who did it →](docs/guide.md#who-did-it)
- **Day timeline**: pick a day from the week strip and read it like a changelog, newest first. [Sidebar →](docs/guide.md#sidebar)
- **Filters**: one project or all, a time of day, an agent, a kind or a session; they stay as you change days. [Filters →](docs/guide.md#filters)
- **Projects per repository**: entries are labelled with the repository they touched, even in a folder holding many repos. [Projects →](docs/guide.md#projects)
- **Large view**: the day's rundown beside a slim day clock, Days (1, 2 or 3 days side by side, or the week) and Project, in a tab of their own. [Large view →](docs/guide.md#large-view)
- **Summaries**: plain counts and active time always; **Summarize** asks the agent session you are in for a written one, and **▾** picks another session or starts a new one. [Summaries →](docs/guide.md#summaries)
- **Keeps logging**: a busy day has no limit. The log stays within the 5 MiB Orca gives a plugin by letting the oldest entries give up their text, never ones you edited, and says so. [How much the log keeps →](docs/guide.md#how-much-the-log-keeps)
- **Open or resume**: jump to an entry's terminal, or resume its agent session. [Sidebar →](docs/guide.md#sidebar)
- **Guide**: the **?** in the header explains it in short, with instructions to paste into your agent's AGENTS.md, and ends with the version and **Check for updates**, which asks GitHub only when you click it. [Guide →](docs/guide.md) · [Updates →](docs/guide.md#version-and-updates)

## Install

Get Agent Report Umlando from [Orca plugins](https://orca.dev/plugins/0xskars/agent-report-umlando), or run:

```sh
orca plugin install 0xskars/agent-report-umlando
```

## License

[MIT](LICENSE)
