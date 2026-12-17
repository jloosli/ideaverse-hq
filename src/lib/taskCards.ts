import type { TaskCounts } from '@/data/types'
import type { Tone } from '@/components/StatCard'

/** What a count card shows. tone is left out when the value is fine. */
type CountCard = { value: number | string; detail: string; tone?: Tone }

const OPEN_CAUTION = 30
const STALE_WARN = 1

const toned = (card: CountCard, tone: Tone, on: boolean): CountCard => (on ? { ...card, tone } : card)

/** What the Open tasks and Stale agent tasks cards show. Open tasks turns amber at 30; Stale agent tasks turns red at one. A failed read shows a dash and the message on both. */
export function taskCards(counts: TaskCounts): { open: CountCard; stale: CountCard } {
  if ('error' in counts) {
    return {
      open: { value: '—', detail: counts.error },
      stale: { value: '—', detail: counts.error },
    }
  }
  return {
    open: toned({ value: counts.open, detail: `${counts.fromAgent} from agent` }, 'caution', counts.open >= OPEN_CAUTION),
    stale: toned(
      { value: counts.staleAgent, detail: counts.staleAgent === 0 ? 'none older than 72 hours' : 'older than 72 hours, still in the Inbox' },
      'warn',
      counts.staleAgent >= STALE_WARN,
    ),
  }
}
