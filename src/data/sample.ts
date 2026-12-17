import type { DataSource, Effort, MeetingPrep, Run, Skill, Today } from './types'

// Made-up data for building the screens. Real data comes from the local server.

const iso = (h: number, m = 0) => {
  const d = new Date()
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

const today: Today = {
  date: new Date().toISOString(),
  noteExists: true,
  bigThings: {
    items: [
      { name: 'Review the vendor contract renewal', link: 'https://app.todoist.com/app/task/1', project: 'Work', due: 'overdue', source: { label: 'Email', url: 'https://example.com/email' } },
      { name: 'Send the Q1 plan draft to the team', link: 'https://app.todoist.com/app/task/2', project: 'Work', due: 'today', source: { label: 'Planning sync', url: 'https://example.com/planning' } },
      { name: 'Pick a date for the offsite', link: 'https://app.todoist.com/app/task/3', project: 'Inbox', due: 'today' },
      { name: 'Reply to the hiring panel feedback', link: 'https://app.todoist.com/app/task/4', project: 'Hiring' },
    ],
  },
  tasks: { open: 34, fromAgent: 6, staleAgent: 1 },
  meetings: [
    { title: 'Standup', start: iso(9) },
    { title: 'Planning sync', start: iso(10, 30) },
    { title: '1:1', start: iso(13) },
    { title: 'Architecture review', start: iso(15) },
  ],
  calendar: {
    readAt: iso(7, 30),
    events: [
      { id: 'c0', subject: 'Company holiday party', start: iso(0), end: iso(24), allDay: true, tentative: false },
      { id: 'c1', subject: 'Standup', start: iso(9), end: iso(9, 15), allDay: false, tentative: false, joinUrl: 'https://teams.microsoft.com/l/meetup-join/1' },
      { id: 'c2', subject: 'Planning sync', start: iso(10, 30), end: iso(11, 30), allDay: false, tentative: false, joinUrl: 'https://teams.microsoft.com/l/meetup-join/2' },
      { id: 'c3', subject: '1:1', start: iso(13), end: iso(13, 30), allDay: false, tentative: false },
      { id: 'c4', subject: 'Architecture review', start: iso(15), end: iso(16), allDay: false, tentative: true, joinUrl: 'https://teams.microsoft.com/l/meetup-join/4' },
    ],
  },
  note: { coveredThrough: iso(7, 2), pendingTranscripts: 0 },
  dailyNoteLink: 'obsidian://open',
}

let skills: Skill[] = [
  { id: 'daily-note-processor', label: 'Process daily note', description: 'Meetings, chat and Slack into today\'s note', mode: 'background', pinned: true, schedule: { times: ['07:00', '16:00'], days: ['mon', 'tue', 'wed', 'thu', 'fri'] } },
  { id: 'personal-day-capture', label: 'Capture personal day', description: 'Personal calendar and email into the note', mode: 'background', pinned: true },
  { id: 'gmail-triage', label: 'Triage Gmail', description: 'Sort the personal inbox', mode: 'background', pinned: true },
  { id: 'research-brief', label: 'Research brief', description: 'One-pager on a topic', mode: 'background', pinned: true },
  { id: 'meeting-prep', label: 'Meeting prep', description: 'Read today\'s calendar and write a prep note for each meeting', mode: 'background', pinned: false },
  { id: 'weekly-review', label: 'Weekly review', description: 'Sweep the week and update efforts', mode: 'terminal', pinned: false },
  { id: 'outlook-triage', label: 'Triage Outlook', description: 'Sort the work inbox', mode: 'terminal', pinned: false },
]

let runs: Run[] = [
  { id: 'r2', skillId: 'daily-note-processor', status: 'ok', trigger: 'schedule', startedAt: iso(7), endedAt: iso(7, 2), outputLink: 'obsidian://open' },
  { id: 'r1', skillId: 'gmail-triage', status: 'failed', trigger: 'click', startedAt: iso(-17), endedAt: iso(-17, 1), tail: 'gws: token expired. Run gws auth login.', logLink: '/api/runs/r1/log' },
]

const outputs: Record<string, string> = {
  r1: '→ Bash gws gmail list\n✗ gws: token expired. Run gws auth login.\nclaude exited with code 1\n',
}

// Prep notes by event id. The meeting-prep skill's run below writes one for the event its input names.
const preps: Record<string, MeetingPrep> = {
  c2: {
    eventId: 'c2',
    subject: 'Planning sync',
    preparedAt: iso(7, 31),
    markdown: '# Planning sync\n\n## Why it exists\n- Agree the Q1 plan before it goes to the team\n\n## Talking points\n- Which two goals do we drop?\n- Who owns the hiring plan?\n- Can the draft go out **Friday**?\n',
  },
}

const effort = (name: string, folder: string, rank: number, lastTouched: string | null, daysActive30: number): Effort =>
  ({ name, folder, link: `obsidian://open?file=${encodeURIComponent(`${folder}/${name}.md`)}`, rank, lastTouched, daysActive30 })

const efforts: Effort[] = [
  effort('Platform rebuild', 'Efforts/Active', 5, iso(-24), 14),
  effort('Code review improvements', 'Efforts/Active', 4, iso(-48), 6),
  effort('Ideaverse HQ', 'Efforts/Active', 3, iso(-1), 1),
  effort('Reporting cleanup', 'Efforts/Active', 2, null, 0),
  effort('Garden redesign', 'Efforts/Simmering', 2, iso(-24 * 40), 0),
  effort('Reading list', 'Efforts/Simmering', 1, iso(-24 * 5), 2),
]

const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 150))

export const sampleSource: DataSource = {
  today: () => wait(today),
  skills: () => wait(skills),
  runs: (skillId) => wait(runs.filter((r) => skillId === undefined || r.skillId === skillId)),
  runOutput: (runId) => wait(outputs[runId]),
  efforts: () => wait(efforts),
  meetingPrep: (eventId) => wait(preps[eventId]),
  async runSkill(skillId, input) {
    const run: Run = { id: crypto.randomUUID(), skillId, status: 'running', trigger: 'click', startedAt: new Date().toISOString() }
    if (input?.trim()) run.input = input.trim()
    runs = [run, ...runs]
    setTimeout(() => {
      // A Prep button run writes the note for the event it names.
      const prep = skillId === 'meeting-prep' ? /^event id (\S+), subject: (.*)$/.exec(run.input ?? '') : null
      if (prep) preps[prep[1]] = { eventId: prep[1], subject: prep[2], preparedAt: new Date().toISOString(), markdown: `# ${prep[2]}\n\n## Talking points\n- Made up by the sample data\n` }
      runs = runs.map((r) => (r.id === run.id ? { ...r, status: 'ok', endedAt: new Date().toISOString(), outputLink: 'obsidian://open' } : r))
    }, 4000)
    return run
  },
  async pinSkill(skillId, pinned) {
    skills = skills.map((s) => (s.id === skillId ? { ...s, pinned } : s))
    const skill = skills.find((s) => s.id === skillId)
    if (!skill) throw new Error(`No skill with id "${skillId}"`)
    return wait(skill)
  },
}
