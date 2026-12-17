import type { TaskCounts } from '@/data/types'

type OpenCard = { value: number | string; detail: string; caution: boolean }
type StaleCard = { value: number | string; detail: string; warn: boolean }

const OPEN_CAUTION = 30
const STALE_WARN = 1

/** What the Open tasks and Stale agent tasks cards show. Open tasks turns amber at 30; Stale agent tasks turns red at one. A failed read shows a dash and the message on both. */
export function taskCards(counts: TaskCounts): { open: OpenCard; stale: StaleCard } {
  if ('error' in counts) {
    return {
      open: { value: '—', detail: counts.error, caution: false },
      stale: { value: '—', detail: counts.error, warn: false },
    }
  }
  return {
    open: { value: counts.open, detail: `${counts.fromAgent} from agent`, caution: counts.open >= OPEN_CAUTION },
    stale: {
      value: counts.staleAgent,
      detail: counts.staleAgent === 0 ? 'none older than 72 hours' : 'older than 72 hours, still in the Inbox',
      warn: counts.staleAgent >= STALE_WARN,
    },
  }
}
