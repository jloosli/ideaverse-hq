/** A Todoist task that is p1, due today or overdue. */
export type BigThing = {
  name: string
  link: string // the task in Todoist's web app
  project: string
  due?: string // "overdue", "today" or a later date as YYYY-MM-DD; none when the task has no due date
  source?: { label: string; url: string } // the first link in the task's description
}

/** The Big Things Today card: the tasks, or the one message to show when Todoist can't be read. */
export type BigThings = { items: BigThing[] } | { error: string }

/** The Open tasks and Stale agent tasks cards: open tasks in any project, the @agent ones among them, and the agent captures older than 72 hours. */
export type TaskCounts = { open: number; fromAgent: number; staleAgent: number } | { error: string }

export type Meeting = {
  title: string
  start?: string // ISO time, when the meeting entry gives one
}

/** An entry on today's Outlook calendar. Times are ISO times in UTC. */
export type CalendarEvent = {
  id: string // the Outlook event id
  subject: string
  start: string
  end: string
  allDay: boolean
  tentative: boolean
  joinUrl?: string // the online meeting link, when it has one
}

/** Today's calendar as the meeting-prep skill last read it, or null when it wasn't read today. */
export type Calendar = { readAt: string; events: CalendarEvent[] } | null

/** The prep note the meeting-prep skill wrote for a calendar event. markdown is the note's body, without its frontmatter. */
export type MeetingPrep = {
  eventId: string
  subject?: string
  preparedAt?: string // ISO time in UTC
  markdown: string
}

export type NoteStatus = {
  coveredThrough: string | null // ISO time the daily-note run last covered
  pendingTranscripts: number
}

export type SkillMode = 'background' | 'terminal'

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Weekday = (typeof WEEKDAYS)[number]

/** When a skill runs by itself: at each local 24-hour "HH:MM" time in `times` (sorted), on each of these days. */
export type Schedule = { times: string[]; days: Weekday[] }

export type Skill = {
  id: string
  label: string
  description: string
  mode: SkillMode
  pinned: boolean
  schedule?: Schedule
}

export type RunStatus = 'running' | 'ok' | 'failed'

/** What started a run. Runs logged before this was recorded have none. */
export type RunTrigger = 'click' | 'schedule'

export type Run = {
  id: string
  skillId: string
  status: RunStatus
  trigger?: RunTrigger
  startedAt: string
  endedAt?: string
  input?: string // the text the run was told to work on
  outputLink?: string // obsidian:// link to the note the run wrote
  tail?: string // last lines of output, kept for failed runs
  logLink?: string // where HQ serves the run's full output, while its file is kept
}

export type Effort = {
  name: string
  folder: string // the effort folder, as written in config
  link: string // obsidian:// link to the note
  rank: number
  lastTouched: string | null
  daysActive30: number
}

export type Today = {
  date: string
  noteExists: boolean // false until today's daily note has been written
  bigThings: BigThings
  tasks: TaskCounts
  meetings: Meeting[]
  calendar: Calendar
  note: NoteStatus
  dailyNoteLink: string
}

/** What the terminal tab's WebSocket carries, as JSON text frames. */
export type TerminalClientMessage = { type: 'input'; data: string } | { type: 'resize'; cols: number; rows: number }
export type TerminalServerMessage = { type: 'output'; data: string } | { type: 'exit'; code: number } | { type: 'error'; message: string }

/**
 * Everything the screens need. The web app gets it from the local server;
 * an Obsidian plugin would implement the same interface over the vault API.
 */
export interface DataSource {
  today(): Promise<Today>
  skills(): Promise<Skill[]>
  /** The latest runs, newest first: of every skill, or of the one named. */
  runs(skillId?: string): Promise<Run[]>
  /** A background run's full output, or undefined when HQ has no file for it. */
  runOutput(runId: string): Promise<string | undefined>
  efforts(): Promise<Effort[]>
  /** The prep note for a calendar event, or undefined when there is none. */
  meetingPrep(eventId: string): Promise<MeetingPrep | undefined>
  /** Starts a background skill. input, when given, is added to its prompt as "Work on this: <input>". */
  runSkill(skillId: string, input?: string): Promise<Run>
  /** Pins a skill to the Today screen, or unpins it. Resolves the skill as it now is. */
  pinSkill(skillId: string, pinned: boolean): Promise<Skill>
}
