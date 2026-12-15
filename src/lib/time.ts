import { type Schedule, WEEKDAYS } from '@/data/types'

/** "Weekdays at 07:00", "Every day at 18:30" or "Mon, Thu at 07:00, 16:00". */
export const fmtSchedule = ({ times, days }: Schedule) => {
  const when =
    days.length === 7 ? 'Every day' : days.join() === WEEKDAYS.slice(0, 5).join() ? 'Weekdays' : days.map((d) => d[0].toUpperCase() + d.slice(1)).join(', ')
  return `${when} at ${times.join(', ')}`
}

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })

/** "today", "yesterday" or "5 days ago", counting calendar days in local time. */
export const fmtDaysAgo = (iso: string) => {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  const days = Math.round((day(new Date()) - day(new Date(iso))) / 86_400_000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

export const fmtWhen = (iso: string) => {
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return fmtTime(iso)
  const y = new Date(now)
  y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return 'yesterday'
  return fmtDay(iso)
}
