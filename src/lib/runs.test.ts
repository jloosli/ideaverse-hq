import { describe, expect, it } from 'vitest'
import type { Run } from '@/data/types'
import { failedScheduledRuns } from './runs'

const run = (id: string, skillId: string, hour: number, status: Run['status'], trigger?: Run['trigger']): Run =>
  ({ id, skillId, status, trigger, startedAt: `2026-03-16T${String(hour).padStart(2, '0')}:00:00.000Z` })

describe('failedScheduledRuns', () => {
  it('names the skill whose latest scheduled run failed', () => {
    const runs = [run('b', 'daily', 7, 'failed', 'schedule'), run('a', 'daily', 6, 'ok', 'schedule'), run('c', 'other', 5, 'ok', 'schedule')]
    expect(failedScheduledRuns(runs).map((r) => r.id)).toEqual(['b'])
  })

  it('clears once a later run of that skill succeeds, a click included', () => {
    const runs = [run('fix', 'daily', 9, 'ok', 'click'), run('bad', 'daily', 7, 'failed', 'schedule')]
    expect(failedScheduledRuns(runs)).toEqual([])
  })

  it('stays while the later run is still going or failed too', () => {
    const runs = [run('retry', 'daily', 9, 'running', 'click'), run('again', 'daily', 8, 'failed', 'click'), run('bad', 'daily', 7, 'failed', 'schedule')]
    expect(failedScheduledRuns(runs).map((r) => r.id)).toEqual(['bad'])
  })

  it('ignores failed clicks and an older scheduled failure', () => {
    const runs = [run('click', 'daily', 9, 'failed', 'click'), run('new', 'daily', 8, 'ok', 'schedule'), run('old', 'daily', 7, 'failed', 'schedule'), run('legacy', 'x', 7, 'failed')]
    expect(failedScheduledRuns(runs)).toEqual([])
  })
})
