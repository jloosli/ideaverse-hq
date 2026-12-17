import type { TaskCounts } from '@/data/types'

type CardValue = { value: number | string; detail: string; warn: boolean }

const OPEN_WARN = 30
const STALE_WARN = 1

/** What the Open tasks and Stale agent tasks cards show. A failed read shows a dash and the message on both. */
export function taskCards(counts: TaskCounts): { open: CardValue; stale: CardValue } {
  if ('error' in counts) {
    const failed = { value: '—', detail: counts.error, warn: false }
    return { open: failed, stale: failed }
  }
  return {
    open: { value: counts.open, detail: `${counts.fromAgent} from agent`, warn: counts.open >= OPEN_WARN },
    stale: {
      value: counts.staleAgent,
      detail: counts.staleAgent === 0 ? 'none older than 72 hours' : 'older than 72 hours, still in the Inbox',
      warn: counts.staleAgent >= STALE_WARN,
    },
  }
}
