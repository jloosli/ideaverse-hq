import type { InboxCounts } from '@/data/types'

type CardValue = { value: number | string; detail: string; warn: boolean }

const INBOX_WARN = 30
const STALE_WARN = 1

/** What the Inbox and Stale agent tasks cards show. A failed read shows a dash and the message on both. */
export function inboxCards(counts: InboxCounts): { inbox: CardValue; stale: CardValue } {
  if ('error' in counts) {
    const failed = { value: '—', detail: counts.error, warn: false }
    return { inbox: failed, stale: failed }
  }
  return {
    inbox: { value: counts.total, detail: `${counts.fromAgent} from agent`, warn: counts.total >= INBOX_WARN },
    stale: {
      value: counts.staleAgent,
      detail: counts.staleAgent === 0 ? 'none older than 72 hours' : 'older than 72 hours, still in the Inbox',
      warn: counts.staleAgent >= STALE_WARN,
    },
  }
}
