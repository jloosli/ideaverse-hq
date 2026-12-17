import { describe, expect, it } from 'vitest'
import type { CalendarEvent, PrepNote, Run } from '@/data/types'
import { parsePrepInput, prepInput, prepRun, prepView } from './prep'

const event: CalendarEvent = { id: 'AAk/1=', subject: 'Weekly Standup', start: '2026-12-16T16:00:00.000Z', end: '2026-12-16T16:30:00.000Z', allDay: false, tentative: false }
const note: PrepNote = { eventId: 'AAk/1=', markdown: '# Weekly Standup\n' }
const run = (over: Partial<Run>): Run => ({ id: 'r', skillId: 'meeting-prep', status: 'running', startedAt: '2026-12-16T15:00:00.000Z', input: prepInput(event), ...over })

describe('prepInput', () => {
  it('names the event by id and subject on one line', () => {
    expect(prepInput(event)).toBe('event id AAk/1=, subject: Weekly Standup')
  })
})

describe('parsePrepInput', () => {
  it('reads back the event id and subject prepInput wrote', () => {
    expect(parsePrepInput('event id AAk/1=, subject: Weekly Standup')).toEqual({ eventId: 'AAk/1=', subject: 'Weekly Standup' })
    expect(parsePrepInput(prepInput({ ...event, subject: 'Q1:  plan,\nreview' }))).toEqual({ eventId: 'AAk/1=', subject: 'Q1: plan, review' })
  })

  it('is undefined for any other input', () => {
    expect(parsePrepInput(undefined)).toBeUndefined()
    expect(parsePrepInput('only the @agent tasks in the Inbox')).toBeUndefined()
  })
})

describe('prepRun', () => {
  it('follows the run the dialog started, even a whole run that was already going', () => {
    const whole = run({ id: 'whole', input: undefined })
    expect(prepRun([whole], event, 'whole')).toBe(whole)
  })

  it('otherwise finds the latest meeting-prep run for this event', () => {
    const older = run({ id: 'a', status: 'failed', startedAt: '2026-12-16T14:00:00.000Z' })
    const newer = run({ id: 'b' })
    const other = run({ id: 'c', input: 'event id other, subject: Other' })
    const notPrep = run({ id: 'd', skillId: 'gmail-triage' })
    expect(prepRun([other, notPrep, newer, older], event)).toBe(newer)
    expect(prepRun([other, notPrep], event)).toBeUndefined()
  })
})

describe('prepView', () => {
  it('shows a running run first', () => {
    expect(prepView(note, run({}))).toEqual({ kind: 'running' })
  })

  it('waits for the note to load', () => {
    expect(prepView(undefined)).toEqual({ kind: 'loading' })
  })

  it('shows the note when there is one, whatever an earlier run did', () => {
    expect(prepView(note, run({ status: 'failed' }))).toEqual({ kind: 'note', note })
  })

  it('shows a failed run when there is no note', () => {
    const failed = run({ status: 'failed', tail: 'boom' })
    expect(prepView(null, failed)).toEqual({ kind: 'failed', run: failed })
  })

  it('offers to prepare when there is no note, saying so when a run ended without one', () => {
    expect(prepView(null)).toEqual({ kind: 'none' })
    expect(prepView(null, run({ status: 'ok' }))).toEqual({ kind: 'none', ranWithoutNote: true })
  })

  it('shows why the note could not be read', () => {
    expect(prepView({ error: 'GET failed: 500' })).toEqual({ kind: 'error', message: 'GET failed: 500' })
  })
})
