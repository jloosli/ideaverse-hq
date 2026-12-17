import type { ReactNode } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Calendar, CalendarEvent } from '@/data/types'
import { linkProps } from '@/lib/links'
import { remainingToday } from '@/lib/remaining'
import { fmtTime } from '@/lib/time'

type Props = {
  calendar: Calendar
  now: Date
  /** What goes at the end of an event's row, such as its Prep button. */
  action?: (event: CalendarEvent) => ReactNode
}

export function RemainingToday({ calendar, now, action }: Props) {
  const { allDay, events } = remainingToday(calendar, now)
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Remaining today</CardTitle>
        <span className="text-sm text-muted-foreground">{calendar ? `as of ${fmtTime(calendar.readAt)}` : 'no calendar read today'}</span>
      </CardHeader>
      <CardContent className="space-y-3">
        {allDay.length > 0 && (
          <p className="text-sm text-muted-foreground">
            All day: {allDay.map((e) => (e.tentative ? `${e.subject} (tentative)` : e.subject)).join(' · ')}
          </p>
        )}
        {calendar && events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing left today.</p>
        ) : (
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id} className="flex min-h-8 items-center gap-3 text-sm">
                <span className={`w-16 shrink-0 tabular-nums ${e.now ? 'font-medium text-primary' : 'text-muted-foreground'}`}>{e.now ? 'now' : fmtTime(e.start)}</span>
                <span className="flex-1 truncate">
                  {e.subject}
                  {e.tentative && <span className="ml-2 text-xs text-muted-foreground">tentative</span>}
                </span>
                {e.joinUrl && (
                  <a {...linkProps(e.joinUrl)} className="shrink-0 text-muted-foreground hover:text-foreground hover:underline">
                    Join
                  </a>
                )}
                {action?.(e)}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
