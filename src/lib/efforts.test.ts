import { describe, expect, it } from 'vitest'
import type { Effort } from '@/data/types'
import { groupEfforts } from './efforts'

const effort = (name: string, folder: string, lastTouched: string | null, rank = 3): Effort =>
  ({ name, folder, link: `obsidian://open?file=${name}`, rank, lastTouched, daysActive30: lastTouched ? 1 : 0 })

describe('groupEfforts', () => {
  it('makes one group per folder, newest touched first and never-touched last', () => {
    const groups = groupEfforts([
      effort('Old', 'Efforts/Active', '2026-03-01T07:00:00.000Z', 5),
      effort('Never', 'Efforts/Active', null, 5),
      effort('Simmering one', 'Efforts/Simmering', '2026-03-02T07:00:00.000Z'),
      effort('New', 'Efforts/Active', '2026-03-14T06:00:00.000Z', 1),
    ])
    expect(groups.map((g) => [g.folder, g.efforts.map((e) => e.name)])).toEqual([
      ['Efforts/Active', ['New', 'Old', 'Never']],
      ['Efforts/Simmering', ['Simmering one']],
    ])
  })

  it('breaks ties on the same day by rank, then name', () => {
    const day = '2026-03-14T06:00:00.000Z'
    const groups = groupEfforts([effort('B', 'E', day, 2), effort('C', 'E', day, 4), effort('A', 'E', day, 2), effort('Z', 'E', null, 1), effort('Y', 'E', null, 1)])
    expect(groups[0].efforts.map((e) => e.name)).toEqual(['C', 'A', 'B', 'Y', 'Z'])
  })
})
