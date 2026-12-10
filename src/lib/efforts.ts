import type { Effort } from '@/data/types'

export type EffortGroup = { folder: string; efforts: Effort[] }

// Newest touched first, never-touched last; same day by rank, then name.
const byLastTouched = (a: Effort, b: Effort) =>
  (b.lastTouched ?? '').localeCompare(a.lastTouched ?? '') || b.rank - a.rank || a.name.localeCompare(b.name)

/** One group per effort folder, by folder name, each sorted by last touched. */
export function groupEfforts(efforts: Effort[]): EffortGroup[] {
  const groups = new Map<string, Effort[]>()
  for (const e of efforts) groups.set(e.folder, [...(groups.get(e.folder) ?? []), e])
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, list]) => ({ folder, efforts: list.sort(byLastTouched) }))
}
