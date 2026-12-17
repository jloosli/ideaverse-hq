# Ideaverse HQ

A local dashboard for an Obsidian vault run by Claude Code skills. It shows what's on today, runs skills in the background with one click, and keeps a log of each run.

It runs on your own machine. A browser page can't read files or start processes, so a small local server in `server/` will read the vault and run `claude -p`. For now its endpoints return sample data. It listens on `127.0.0.1` only.

## Run it

```sh
npm install
npm run dev
```

`npm run dev` starts the server and Vite together. Open http://127.0.0.1:7410. Vite proxies `/api` to the server on port 7411. If the server stops on a config error, Vite keeps running.

To run the screens on made-up sample data, with no `.env` or `config.local.json`:

```sh
VITE_SAMPLE=1 npm run dev
```

The browser then reads the sample data directly. The server still starts, and stops with a config error if there is no config. That's harmless here.

Press ⌘K to search skills.

### While you work

Leave `npm run dev` running in its own terminal tab. It reloads itself as you edit: `tsx watch` restarts the server when a file under `server/` changes, and Vite hot-reloads the page.

- **Stop:** Ctrl-C.
- **Restart:** Ctrl-C, then `npm run dev` again. Saving any server file also restarts the server.

To keep it running without a tab open, run it in tmux:

```sh
tmux new -s hq 'npm run dev'   # start it; Ctrl-b then d to detach and leave it running
tmux attach -t hq              # come back to see its output
tmux kill-session -t hq        # stop it
```

The session exists only to run `npm run dev`, so it closes when that stops. To restart, attach and press Ctrl-C (or run `kill-session`), then start it again with the first command.

### Ports

HQ uses 7410 for the page and 7411 for the server, away from the ports other dev tools default to (Vite's 5173, wrangler's 8787, 3000, 8080), so it can stay running while you work on other projects. Set `WEB_PORT` and `API_PORT` in `.env` or the environment to change them. If a port is taken, the process that needs it stops with an error rather than moving to another port. The other one keeps running, so press Ctrl-C before starting again.

A second copy, for example in a git worktree, needs its own ports: `WEB_PORT=7420 API_PORT=7421 npm run dev`.

## Terminal tab

The Terminal tab runs sessions in the page: xterm.js in the browser, a pty on the server (node-pty), over a WebSocket at `/api/terminal`.

- **+ Shell** opens your login shell (`$SHELL -l`) in `VAULT_PATH`.
- Choosing a `terminal` skill, from its button or ⌘K, opens a new session running `claude "<prompt>"` in the vault. The prompt goes to claude as one argument; no shell reads it. When the run has an input, such as a task link from **Walk through**, the session's tab shows it beside the skill's name.
- Each session is a tab. Closing it sends SIGHUP to the session's process group, as closing a terminal window does, and SIGKILL 2 s later to whatever is still running. A shell passes SIGHUP on to its background jobs. Stopping the server ends every session. Sessions don't survive a page reload or a server restart.

Anyone who can open a session can run commands as you, so the server:

- listens on `127.0.0.1` only;
- refuses a WebSocket unless its `Origin` is the app's own: a loopback address with the same host and port the request was sent to. Otherwise any web page in your browser, or another local dev server's page, could connect;
- requires a token, made fresh at each start. The page fetches it from `GET /api/terminal/token`, which another site can't read, and which answers only requests addressed to a loopback host name, against DNS rebinding.

node-pty is a native module. Its macOS build ships without the execute bit on `spawn-helper`; the `postinstall` script sets it.

## Layout

- `src/data/types.ts` defines `DataSource`, the only thing the screens talk to. The web app gets data from the local server; an Obsidian plugin version would implement the same interface over the vault API.
- `src/data/server.ts` is the `DataSource` the app uses by default. It calls the local server.
- `src/data/sample.ts` is made-up data for building the screens. The app uses it when `VITE_SAMPLE=1`.
- `server/` is the local server (Hono). `server/app.ts` has one endpoint per `DataSource` method.
- `src/components/ui/` holds shadcn/ui components. They're copied into the repo on purpose so they can be restyled.

## Configuration

Nothing about a particular vault goes in this repo. Both config files are ignored by git:

- `.env` holds `VAULT_PATH`, the vault's absolute path. See `.env.example`.
- `config.local.json` describes the vault's layout and which skills are pinned. Copy `config.example.json` and fill it in.

The skills themselves are defined in the vault. See [Skills](#skills).

The server checks both at startup and exits with a message if one is wrong. It stops when:

- `VAULT_PATH` is not set.
- `config.local.json` is missing, can't be read, or isn't valid JSON.
- A key is missing or has the wrong type. The message names the key, e.g. `dailyNotes.folder`.
- It still has a `skills` list. Move each skill's settings into its `SKILL.md`.

| Key | What it is |
| --- | --- |
| `vaultName` | The vault's name in Obsidian, for `obsidian://` links |
| `dailyNotes.folder`, `dailyNotes.filename` | Where daily notes live, and their filename pattern or a list of patterns under that folder, e.g. `Calendar` and `["YYYY-MM-DD.md", "YYYY/MM/YYYY-MM-DD.md"]`. A note matching any pattern counts; the first pattern names today's note. |
| `effortFolders` | Folders that hold active efforts |
| `noteStatusFile` | Path in the vault to the daily-note skill's state file |
| `calendarFile` | Path in the vault to the `calendar.json` the `meeting-prep` skill writes. Optional; defaults to `AIOS/Skills/meeting-prep/calendar.json` |
| `skillsFolder` | The vault folder with one folder per skill, each holding a `SKILL.md` |
| `pinnedSkills` | Ids of the skills pinned to the Today screen. The Pin button on the Skills tab rewrites this list. Optional |

## Skills

A skill shows up in HQ when its `SKILL.md` frontmatter has a `metadata.hq` block. The skill's id is its folder name. HQ re-reads the skills on every request, so a new or changed skill appears without a restart.

```yaml
---
name: daily-note
description: Long trigger text for Claude
metadata:
  hq:
    label: Process daily note
    description: Fold today's meetings into the daily note
    mode: background
    allowedTools:
      - Read
      - Edit
---
```

| Key | What it is |
| --- | --- |
| `label` | The button text |
| `description` | One line for the Skills tab and ⌘K. The skill's own `description` is trigger text for Claude, too long to show |
| `mode` | `background` runs `claude -p` with no questions; `terminal` opens `claude` in the Terminal tab |
| `allowedTools` | The tools a `background` run may use, passed to `--allowedTools`. Required for `background` skills. A run that needs a tool not on the list fails and names it |
| `schedule` | Optional, `background` only. `time` (24-hour, in quotes, such as `"07:00"`, or a list such as `["07:00", "16:00"]` to run at each) and `days` (any of `mon` to `sun`). See below |
| `prompt` | Optional. Defaults to `Run the <id> skill: read <skillsFolder>/<id>/SKILL.md and follow it.` |

The block sits under `metadata` because skill tooling, such as skill-creator's validator, rejects unknown top-level keys. A skill with a bad block is left out, and the server logs a warning naming the file and key.

### Run input

A run can take one piece of free text saying what to work on, such as one meeting or one task. HQ adds it to the end of the prompt on its own line as `Work on this: <input>`, for both `background` and `terminal` skills. `POST /api/skills/<id>/run` takes it as `{"input": "<text>"}`; the body is optional. The run log keeps the input, and Recent runs and the skill's history show it beside the run. Blank input counts as none.

### Run a skill on a schedule

macOS runs scheduled skills through launchd, whether HQ is open or not. A scheduled run goes in the same run log as a click, so it shows in Recent runs, marked with an alarm clock. If a skill's latest scheduled run failed, Today shows it until a later run of that skill succeeds.

Every background run, clicked or scheduled, saves its full output to `~/.ideaverse-hq/run-output/<run id>.log`, beside the run log. HQ deletes these files after 30 days. A failed run shows its last lines in Recent runs and the skill history, with a link to the full log. A run that succeeded shows no log link. A terminal run has no file: its output is in the Terminal tab.

1. Add a schedule to the skill's `metadata.hq`:

   ```yaml
       schedule:
         time: "07:00"
         days: [mon, tue, wed, thu, fri]
   ```

   For more than one run a day, give a list: `time: ["07:00", "16:00"]`.

2. Run `npm run schedule:install` from this folder, on **one Mac only**. The vault syncs through git, so two Macs running the same skill would duplicate its work and cause merge conflicts.

The installer writes one job per scheduled skill to `~/Library/LaunchAgents/com.ideaverse-hq.skill.<id>.plist` and loads it. It updates changed jobs and removes jobs whose skill no longer has a schedule. Run it again after changing a schedule, moving this folder, or upgrading Node, since the job holds full paths to all three. `-- --dry-run` prints what it would change; `-- --uninstall` removes every job. [docs/launchd-example.plist](docs/launchd-example.plist) shows what a job looks like.

A job runs `server/runSkillCommand.ts`, the same command as `npm run skill -- <id>`, which you can also run by hand. It skips, and exits 0, if a run of that skill is already going. Its output goes to `~/.ideaverse-hq/logs/<id>.log`. A time missed while the Mac slept runs once when it wakes.

A skill has to work with no one at the keyboard before you schedule it:

- `allowedTools` covers every tool it calls.
- Each Bash call is one plain command that matches the allowlist, with no pipes or `&&` chains.
- Its scripts run on `/usr/bin/python3` (3.9), the only Python on launchd's PATH.
- It waits for any subagents it starts before it finishes.

Try it with `npm run skill -- <id>` under launchd's environment: `env -i HOME="$HOME" USER="$USER" PATH=/usr/bin:/bin:/usr/sbin:/sbin CLAUDE_COMMAND="$(command -v claude)" "$(node -p process.execPath)" --import tsx server/runSkillCommand.ts <id>`.

## What the server reads from the vault

The server re-reads the vault on every request. "Today" is the local date on the machine running the server.

- **Remaining today**: the events in `calendarFile` that haven't ended, with their time, subject and join link. A join link shows only when it is an `http` or `https` URL. An event in progress shows "now" and a tentative one says so. All-day events share one line at the top. The card shows when the calendar was read. A missing file, or one whose `date` isn't today, shows "no calendar read today". The file's format is in the vault's `AIOS/Maps/hq-contract.md`.
- **Prep**: each remaining event's **Prep** button opens the event's prep note: the note in the vault's `.meeting-prep` folder whose frontmatter `eventId` is the event's id, shown read-only. `GET /api/prep-note?eventId=<id>` serves it, or answers 404. Raw HTML in a note shows as text, and only `http`, `mailto` and `obsidian` links are kept. Obsidian can't open files in dot folders, so the dialog has no link to the note. With no note, **Prepare now** runs `meeting-prep` with the run input `event id <id>, subject: <subject>` and shows the note when the run ends, or the run's output when it fails.
- **Daily note**: `coveredThrough` and the number of `pendingTranscripts` from `noteStatusFile`. A missing file reads as not processed. The card shows how long ago `coveredThrough` was, in amber when that is over 4 hours on a weekday. Its **Process now** button runs `daily-note-processor`, and is off while a run of it is going.
- **Efforts**: every note directly inside `effortFolders`. `rank` comes from frontmatter. A daily note touches an effort when it has a `[[wikilink]]` to the effort's filename or one of its `aliases`; links in code don't count.

## Todoist

The Big Things Today card, the Open tasks card and the Stale agent tasks card read Todoist. HQ asks Todoist on every page load, with no cache. Tasks come from the vault's skills and from you; HQ doesn't read tasks in daily notes.

The server reads the API token from the macOS Keychain, not from `.env`. Copy the token from Todoist's Settings → Integrations → Developer, then add it:

```sh
security add-generic-password -s todoist-api-token -a "$USER" -w
```

`security` prompts for the token, so it stays out of your shell history. To replace it, add `-U`.

### Big Things Today

The card lists the Todoist tasks that are p1, due today or overdue. Each item shows the task (linked to Todoist), its project, when it's due ("overdue", "today" or the date) and its source: the first link in the task's description, labelled with its link text. Overdue tasks come first, oldest first, then today's, then p1 tasks with no due date, then p1 tasks due later. Each item's **Walk through** button runs `task-walkthrough` in the Terminal tab with the task's Todoist link as its run input.

### Open tasks and stale agent tasks

Two cards count Todoist tasks:

- **Open tasks**: every task that isn't completed, in any project, with "N from agent" underneath: the agent captures, tasks matching `#Inbox & @agent`. It turns amber at 30 or more, and links to Todoist's Today view.
- **Stale agent tasks**: tasks matching `#Inbox & @agent` added more than 72 hours ago. It turns red at 1 or more. Moving a task out of the Inbox triages it, so a task that keeps its `@agent` label after that doesn't count. Its **Triage** button runs `task-walkthrough` in the Terminal tab with the run input "only the @agent tasks in the Inbox older than 72 hours". The button is off when there are none.

### When a read fails

Big Things Today shows one message instead of the list. The Open tasks and Stale agent tasks cards show "—" and the same message:

- **No Todoist token on this Mac**: the Keychain item is missing.
- **Todoist rejected the token**: Todoist answered 401. Replace the token.
- **Todoist unreachable**: a network error, a 5-second timeout, or an error from Todoist.

## Stack

Vite, React, TypeScript, Tailwind, shadcn/ui, cmdk.
