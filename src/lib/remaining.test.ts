import { describe, expect, it } from 'vitest'
import type { CalendarEvent } from '@/data/types'
import { remainingToday } from './remaining'

const event = (id: string, start: string, end: string, more: Partial<CalendarEvent> = {}): CalendarEvent =>
  ({ id, subject: id, start, end, allDay: false, tentative: false, ...more })

const offsite = event('Offsite', '2026-03-15T06:00:00.000Z', '2026-03-16T06:00:00.000Z', { allDay: true })
const standup = event('Standup', '2026-03-15T15:00:00.000Z', '2026-03-15T15:30:00.000Z')
const review = event('Review', '2026-03-15T16:00:00.000Z', '2026-03-15T17:00:00.000Z')
const calendar = { readAt: '2026-03-15T13:30:00.000Z', events: [offsite, standup, review] }

describe('remainingToday', () => {
  it('leaves out events that have ended', () => {
    const { events } = remainingToday(calendar, new Date('2026-03-15T15:30:00.000Z'))
    expect(events.map((e) => e.id)).toEqual(['Review'])
  })

  it('marks an event in progress as now', () => {
    const { events } = remainingToday(calendar, new Date('2026-03-15T15:10:00.000Z'))
    expect(events.map((e) => [e.id, e.now])).toEqual([['Standup', true], ['Review', false]])
  })

  it('keeps all-day events apart from the timed ones', () => {
    const { allDay, events } = remainingToday(calendar, new Date('2026-03-15T14:00:00.000Z'))
    expect(allDay.map((e) => e.id)).toEqual(['Offsite'])
    expect(events.map((e) => e.id)).toEqual(['Standup', 'Review'])
  })

  it('has nothing when the calendar was not read today', () => {
    expect(remainingToday(null, new Date())).toEqual({ allDay: [], events: [] })
  })
})
