import type { Calendar, CalendarEvent } from '@/data/types'

export type RemainingEvent = CalendarEvent & { now: boolean } // now: it has started and not ended

/** Today's events that haven't ended, in start order, with all-day events kept apart. */
export function remainingToday(calendar: Calendar, now: Date): { allDay: CalendarEvent[]; events: RemainingEvent[] } {
  const events = calendar?.events ?? []
  const t = now.getTime()
  return {
    allDay: events.filter((e) => e.allDay),
    events: events
      .filter((e) => !e.allDay && new Date(e.end).getTime() > t)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((e) => ({ ...e, now: new Date(e.start).getTime() <= t })),
  }
}
