import { describe, expect, it } from 'vitest'
import type { Run } from '@/data/types'
import { dailyNoteCard } from './note'

// Wednesday 16 Dec 2026 and Saturday 19 Dec 2026, local time.
const wed = (h: number, m = 0) => new Date(2026, 11, 16, h, m)
const sat = (h: number) => new Date(2026, 11, 19, h)
const note = (coveredThrough: Date | null, pendingTranscripts = 0) => ({ coveredThrough: coveredThrough?.toISOString() ?? null, pendingTranscripts })
const run = (skillId: string, status: Run['status']): Run => ({ id: skillId + status, skillId, status, startedAt: wed(9).toISOString() })

describe('dailyNoteCard', () => {
  it('shows how long ago the note was processed, with the pending transcripts', () => {
    const card = dailyNoteCard(note(wed(7), 2), [], wed(10, 20))
    expect(card.value).toBe('3h ago')
    expect(card.detail).toBe('processed · 2 transcripts pending')
  })

  it('counts minutes under an hour and days past a day', () => {
    expect(dailyNoteCard(note(wed(10)), [], wed(10, 25)).value).toBe('25m ago')
    expect(dailyNoteCard(note(wed(10)), [], wed(10)).value).toBe('just now')
    expect(dailyNoteCard(note(wed(7)), [], sat(9)).value).toBe('3d ago')
  })

  it('says when the note has not been processed', () => {
    expect(dailyNoteCard(note(null), [], wed(10))).toMatchObject({ value: '—', detail: 'not processed yet', stale: false })
  })

  it('is stale when more than 4 hours old on a weekday', () => {
    expect(dailyNoteCard(note(wed(7)), [], wed(11)).stale).toBe(false)
    expect(dailyNoteCard(note(wed(7)), [], wed(11, 1)).stale).toBe(true)
  })

  it('is never stale at the weekend', () => {
    expect(dailyNoteCard(note(wed(7)), [], sat(12)).stale).toBe(false)
  })

  it('is processing while a run of daily-note-processor is going', () => {
    expect(dailyNoteCard(note(wed(7)), [run('daily-note-processor', 'running')], wed(9)).processing).toBe(true)
    expect(dailyNoteCard(note(wed(7)), [run('daily-note-processor', 'ok'), run('other', 'running')], wed(9)).processing).toBe(false)
  })
})
