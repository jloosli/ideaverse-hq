import { describe, expect, it } from 'vitest'
import type { Skill } from '@/data/types'
import { triageStale, walkThrough } from './nextSteps'

const walkthrough = { id: 'task-walkthrough', label: 'Walk my tasks', mode: 'terminal' } as Skill
const other = { id: 'daily-note-processor', label: 'Process notes', mode: 'background' } as Skill
const thing = { name: 'Send the Q1 plan', link: 'https://app.todoist.com/app/task/send-the-q1-plan-6X7rM8', project: 'Colibri' }

describe('next-step buttons on the Today screen', () => {
  it('walks through one Big Thing by running task-walkthrough on its Todoist link', () => {
    expect(walkThrough([other, walkthrough], thing)).toEqual({
      skill: walkthrough,
      input: 'https://app.todoist.com/app/task/send-the-q1-plan-6X7rM8',
    })
  })

  it('triages stale agent tasks by running task-walkthrough on only the old @agent Inbox tasks', () => {
    expect(triageStale([walkthrough])).toEqual({
      skill: walkthrough,
      input: 'only the @agent tasks in the Inbox older than 72 hours',
    })
  })

  it('offers neither button when the vault has no task-walkthrough skill', () => {
    expect(walkThrough([other], thing)).toBeUndefined()
    expect(triageStale([other])).toBeUndefined()
  })
})
