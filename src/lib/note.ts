import type { NoteStatus, Run } from '@/data/types'

export const DAILY_NOTE_SKILL = 'daily-note-processor'
const STALE_MS = 4 * 3_600_000

/** "just now", "25m ago", "3h ago" or "2d ago". */
export const fmtAgo = (iso: string, now: Date) => {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ago`
  return `${Math.floor(minutes / (24 * 60))}d ago`
}

/**
 * The Daily note card: how long since the note was processed, whether that is stale
 * (over 4 hours on a weekday, local time), and whether a run of the processor is going.
 */
export function dailyNoteCard(note: NoteStatus, runs: Run[], now: Date) {
  const processing = runs.some((r) => r.skillId === DAILY_NOTE_SKILL && r.status === 'running')
  if (!note.coveredThrough) return { value: '—', detail: 'not processed yet', stale: false, processing }
  const weekday = now.getDay() >= 1 && now.getDay() <= 5
  return {
    value: fmtAgo(note.coveredThrough, now),
    detail: `processed · ${note.pendingTranscripts} transcripts pending`,
    stale: weekday && now.getTime() - new Date(note.coveredThrough).getTime() > STALE_MS,
    processing,
  }
}
