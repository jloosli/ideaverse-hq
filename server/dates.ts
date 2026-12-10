/** A calendar date as YYYY-MM-DD. Strings in this form sort in date order. */
export type Day = string

const pad = (n: number) => String(n).padStart(2, '0')

/** The date on the local clock, not in UTC. */
export const localDay = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function addDays(day: Day, n: number): Day {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Local midnight at the start of the day, as an ISO time. */
export function startOfDay(day: Day): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toISOString()
}

/** A local time of day on the date, as an ISO time. */
export function atTime(day: Day, hours: number, minutes: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, hours, minutes).toISOString()
}
