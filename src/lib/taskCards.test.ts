import { describe, expect, it } from 'vitest'
import { taskCards } from './taskCards'

describe('the Open tasks and Stale agent tasks cards', () => {
  it('shows the open task count with the agent tasks underneath, and the stale captures', () => {
    expect(taskCards({ open: 12, fromAgent: 4, staleAgent: 0 })).toEqual({
      open: { value: 12, detail: '4 from agent' },
      stale: { value: 0, detail: 'none older than 72 hours' },
    })
  })

  it('turns Open tasks amber at 30 and Stale agent tasks red at one stale capture', () => {
    expect(taskCards({ open: 29, fromAgent: 0, staleAgent: 0 }).open.tone).toBeUndefined()
    const busy = taskCards({ open: 30, fromAgent: 3, staleAgent: 1 })
    expect(busy.open).toEqual({ value: 30, detail: '3 from agent', tone: 'caution' })
    expect(busy.stale).toEqual({ value: 1, detail: 'older than 72 hours, still in the Inbox', tone: 'warn' })
  })

  it('shows a dash and the message on both cards when Todoist can\'t be read', () => {
    expect(taskCards({ error: 'Todoist unreachable' })).toEqual({
      open: { value: '—', detail: 'Todoist unreachable' },
      stale: { value: '—', detail: 'Todoist unreachable' },
    })
  })
})
