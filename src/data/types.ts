export type Commitment = {
  text: string
  source: string
  due?: string // as written in the note, e.g. "6/24" or "this week"
}

export type Meeting = {
  title: string
  start?: string // ISO time, when the meeting entry gives one
}

export type NoteStatus = {
  coveredThrough: string | null // ISO time the daily-note run last covered
  pendingTranscripts: number
}

export type SkillMode = 'background' | 'terminal'

export type Skill = {
  id: string
  label: string
  description: string
  mode: SkillMode
  pinned: boolean
}

export type RunStatus = 'running' | 'ok' | 'failed'

export type Run = {
  id: string
  skillId: string
  status: RunStatus
  startedAt: string
  endedAt?: string
  outputLink?: string // obsidian:// link to the note the run wrote
  tail?: string // last lines of output, kept for failed runs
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
  openCommitments: number
  addedToday: number
  bigThings: Commitment[]
  meetings: Meeting[]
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
  efforts(): Promise<Effort[]>
  runSkill(skillId: string): Promise<Run>
  /** Pins a skill to the Today screen, or unpins it. Resolves the skill as it now is. */
  pinSkill(skillId: string, pinned: boolean): Promise<Skill>
}
