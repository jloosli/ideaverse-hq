# Ideaverse HQ

A local dashboard over the maintainer's Obsidian vault, read from the notes the vault's own skills write.

## Language

**Daily note**:
The note for one day, named for its date.

**Archived daily note**:
A daily note from an earlier month, filed under `YYYY/MM/` inside the daily-note folder.

**Big Things Today**:
The Todoist tasks that are p1, due today or overdue. Shown on the Today screen. Each one is a Big Thing.

**Agent capture**:
A task a skill added to the Todoist Inbox, labelled `@agent`. It stops being one when it moves out of the Inbox. One added more than 72 hours ago is stale, and counted in Stale agent tasks.

**Open task**:
A Todoist task that isn't completed, in any project. Counted on the Today screen.
_Avoid_: Inbox (that is one Todoist project, where agent captures land)

**Calendar event**:
An entry on today's Outlook calendar, as last read from Outlook. One that hasn't ended yet is a remaining event.

**Prep note**:
A note the `meeting-prep` skill writes for one calendar event, to read before it starts. Found by the event's id in its frontmatter.
_Avoid_: meeting prep (that is the skill's name, not the note)

**Meeting**:
An entry under the daily note's `## Log`: a calendar event that has happened and been written up.
_Avoid_: calling an upcoming calendar event a meeting

**Schedule**:
The days and times a skill runs by itself, written in the skill's own frontmatter.

**Scheduled run**:
A run started by the schedule on the one Mac set up to run it, not by a click.
_Avoid_: cron run, background job
