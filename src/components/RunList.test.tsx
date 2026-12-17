import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Run } from '@/data/types'
import { RunList } from './RunList'

const run = (over: Partial<Run>): Run => ({ id: 'r', skillId: 'gmail-triage', status: 'ok', startedAt: '2026-12-16T15:00:00.000Z', endedAt: '2026-12-16T15:01:00.000Z', logLink: '/api/runs/r/log', ...over })

describe('RunList', () => {
  it('links to the full log of a failed run only', () => {
    expect(renderToStaticMarkup(<RunList runs={[run({ status: 'failed', tail: 'boom' })]} />)).toContain('full log')
    expect(renderToStaticMarkup(<RunList runs={[run({ status: 'ok' })]} />)).not.toContain('full log')
    expect(renderToStaticMarkup(<RunList runs={[run({ status: 'running', endedAt: undefined })]} />)).not.toContain('full log')
  })
})
