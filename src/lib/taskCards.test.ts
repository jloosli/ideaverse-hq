import { describe, expect, it } from 'vitest'
import { taskCards } from './taskCards'

describe('the Open tasks and Stale agent tasks cards', () => {
  it('shows the open task count with the agent tasks underneath, and the stale captures', () => {
    expect(taskCards({ open: 12, fromAgent: 4, staleAgent: 0 })).toEqual({
      open: { value: 12, detail: '4 from agent', warn: false },
      stale: { value: 0, detail: 'none older than 72 hours', warn: false },
    })
  })

  it('warns at 30 open tasks and at one stale capture', () => {
    expect(taskCards({ open: 29, fromAgent: 0, staleAgent: 0 }).open.warn).toBe(false)
    const busy = taskCards({ open: 30, fromAgent: 3, staleAgent: 1 })
    expect(busy.open.warn).toBe(true)
    expect(busy.stale).toEqual({ value: 1, detail: 'older than 72 hours, still in the Inbox', warn: true })
  })

  it('shows a dash and the message on both cards when Todoist can\'t be read', () => {
    const failed = { value: '—', detail: 'Todoist unreachable', warn: false }
    expect(taskCards({ error: 'Todoist unreachable' })).toEqual({ open: failed, stale: failed })
  })
})
