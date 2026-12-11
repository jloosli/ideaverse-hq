import { describe, expect, it } from 'vitest'
import { inboxCards } from './inbox'

describe('the Inbox cards', () => {
  it('shows the Inbox count with the agent captures underneath, and the stale captures', () => {
    expect(inboxCards({ total: 12, fromAgent: 4, staleAgent: 0 })).toEqual({
      inbox: { value: 12, detail: '4 from agent', warn: false },
      stale: { value: 0, detail: 'none older than 72 hours', warn: false },
    })
  })

  it('warns at 30 tasks in the Inbox and at one stale capture', () => {
    expect(inboxCards({ total: 29, fromAgent: 0, staleAgent: 0 }).inbox.warn).toBe(false)
    const busy = inboxCards({ total: 30, fromAgent: 3, staleAgent: 1 })
    expect(busy.inbox.warn).toBe(true)
    expect(busy.stale).toEqual({ value: 1, detail: 'older than 72 hours, still in the Inbox', warn: true })
  })

  it('shows a dash and the message on both cards when Todoist can\'t be read', () => {
    const failed = { value: '—', detail: 'Todoist unreachable', warn: false }
    expect(inboxCards({ error: 'Todoist unreachable' })).toEqual({ inbox: failed, stale: failed })
  })
})
