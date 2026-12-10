import type { DataSource, Effort, Run, Skill, Today } from './types'

// Made-up data for building the screens. Real data comes from the local server.

const iso = (h: number, m = 0) => {
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

const today: Today = {
  date: new Date().toISOString(),
  noteExists: true,
  openCommitments: 23,
  addedToday: 4,
  bigThings: [
    { text: 'Send the Q1 plan draft to the team', source: 'Planning sync', due: '6/24' },
    { text: 'Review the vendor contract renewal', source: 'Email' },
    { text: 'Pick a date for the offsite', source: 'Team chat' },
    { text: 'Reply to the hiring panel feedback', source: '1:1' },
  ],
  meetings: [
    { title: 'Standup', start: iso(9) },
    { title: 'Planning sync', start: iso(10, 30) },
    { title: '1:1', start: iso(13) },
    { title: 'Architecture review', start: iso(15) },
  ],
  note: { coveredThrough: iso(7, 2), pendingTranscripts: 0 },
  dailyNoteLink: 'obsidian://open',
}

const skills: Skill[] = [
  { id: 'daily-note-processor', label: 'Process daily note', description: 'Meetings, chat and Slack into today\'s note', mode: 'background', pinned: true },
  { id: 'personal-day-capture', label: 'Capture personal day', description: 'Personal calendar and email into the note', mode: 'background', pinned: true },
  { id: 'gmail-triage', label: 'Triage Gmail', description: 'Sort the personal inbox', mode: 'background', pinned: true },
  { id: 'research-brief', label: 'Research brief', description: 'One-pager on a topic', mode: 'background', pinned: true },
  { id: 'weekly-review', label: 'Weekly review', description: 'Sweep the week and update efforts', mode: 'terminal', pinned: false },
  { id: 'outlook-triage', label: 'Triage Outlook', description: 'Sort the work inbox', mode: 'terminal', pinned: false },
]

let runs: Run[] = [
  { id: 'r2', skillId: 'daily-note-processor', status: 'ok', startedAt: iso(7), endedAt: iso(7, 2), outputLink: 'obsidian://open' },
  { id: 'r1', skillId: 'gmail-triage', status: 'failed', startedAt: iso(-17), endedAt: iso(-17, 1), tail: 'gws: token expired. Run gws auth login.' },
]

const efforts: Effort[] = [
  { name: 'Platform rebuild', rank: 5, lastTouched: iso(-24), daysActive30: 14 },
  { name: 'Code review improvements', rank: 4, lastTouched: iso(-48), daysActive30: 6 },
  { name: 'Ideaverse HQ', rank: 3, lastTouched: iso(-1), daysActive30: 1 },
  { name: 'Reporting cleanup', rank: 2, lastTouched: null, daysActive30: 0 },
]

const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 150))

export const sampleSource: DataSource = {
  today: () => wait(today),
  skills: () => wait(skills),
  runs: () => wait(runs),
  efforts: () => wait(efforts),
  async runSkill(skillId) {
    const run: Run = { id: crypto.randomUUID(), skillId, status: 'running', startedAt: new Date().toISOString() }
    runs = [run, ...runs]
    setTimeout(() => {
      runs = runs.map((r) => (r.id === run.id ? { ...r, status: 'ok', endedAt: new Date().toISOString(), outputLink: 'obsidian://open' } : r))
    }, 4000)
    return run
  },
  terminalCommand: async (skillId) => `cd ~/vault && claude '/${skillId}'`,
}
