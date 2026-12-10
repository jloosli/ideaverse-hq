import { describe, expect, it } from 'vitest'
import { createApp } from './app'
import { sampleSource } from '../src/data/sample'

describe('server app', () => {
  const app = createApp(sampleSource)

  it('GET /api/today returns the sample today', async () => {
    const res = await app.request('/api/today')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.openCommitments).toBe(23)
    expect(body.bigThings).toHaveLength(4)
  })

  it('GET /api/skills, /api/runs and /api/efforts return the sample lists', async () => {
    const skills = await (await app.request('/api/skills')).json()
    expect(skills.map((s: { id: string }) => s.id)).toContain('daily-note-processor')
    const runs = await (await app.request('/api/runs')).json()
    expect(runs.map((r: { id: string }) => r.id)).toEqual(expect.arrayContaining(['r1', 'r2']))
    const efforts = await (await app.request('/api/efforts')).json()
    expect(efforts[0].name).toBe('Platform rebuild')
  })

  it('POST /api/skills/:id/run returns a running run for that skill', async () => {
    const res = await app.request('/api/skills/gmail-triage/run', { method: 'POST' })
    expect(res.status).toBe(200)
    const run = await res.json()
    expect(run).toMatchObject({ skillId: 'gmail-triage', status: 'running' })
    expect(typeof run.id).toBe('string')
  })
})
