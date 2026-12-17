import type { CalendarEvent, PrepNote, Run } from '../data/types'

export const MEETING_PREP_SKILL = 'meeting-prep'

/** The run input that asks meeting-prep for this one event. It stays on one line, since the skill reads the prompt's last line. */
export const prepInput = (event: CalendarEvent) => `event id ${event.id}, subject: ${event.subject.replace(/\s+/g, ' ').trim()}`

/** The event a prepInput names, or undefined when the input isn't one. */
export function parsePrepInput(input: string | undefined): { eventId: string; subject: string } | undefined {
  const m = /^event id (\S+), subject: (.*)$/.exec(input ?? '')
  return m ? { eventId: m[1], subject: m[2] } : undefined
}

/** The run the Prep dialog follows: the one it started, else the latest meeting-prep run for this event. */
export function prepRun(runs: Run[], event: CalendarEvent, runId?: string): Run | undefined {
  const started = runId === undefined ? undefined : runs.find((r) => r.id === runId)
  if (started) return started
  return runs
    .filter((r) => r.skillId === MEETING_PREP_SKILL && parsePrepInput(r.input)?.eventId === event.id)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
}

/** The note as the dialog has it: undefined while loading, null when there is none. */
export type PrepNoteState = PrepNote | null | undefined | { error: string }

export type PrepView =
  | { kind: 'running' }
  | { kind: 'loading' }
  | { kind: 'note'; note: PrepNote }
  | { kind: 'failed'; run: Run }
  | { kind: 'none'; ranWithoutNote?: true }
  | { kind: 'error'; message: string }

/** What the Prep dialog shows, from the event's note and the run it follows. */
export function prepView(note: PrepNoteState, run?: Run): PrepView {
  if (run?.status === 'running') return { kind: 'running' }
  if (note === undefined) return { kind: 'loading' }
  if (note !== null && 'error' in note) return { kind: 'error', message: note.error }
  if (note) return { kind: 'note', note }
  if (run?.status === 'failed') return { kind: 'failed', run }
  return run?.status === 'ok' ? { kind: 'none', ranWithoutNote: true } : { kind: 'none' }
}
