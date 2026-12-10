import { describe, expect, it } from 'vitest'
import { createApp } from './app'
import { sampleSource } from '../src/data/sample'
import type { Run } from '../src/data/types'

describe('server app', () => {
  const app = createApp(sampleSource)
  const get = async (path: string) => {
    const res = await app.request(path)
    expect(res.status).toBe(200)
    return res.json()
  }

  it('GET /api/today returns the sample today', async () => {
    expect(await get('/api/today')).toEqual(await sampleSource.today())
  })

  it('GET /api/skills, /api/runs and /api/efforts return the sample lists', async () => {
    expect(await get('/api/skills')).toEqual(await sampleSource.skills())
    expect(await get('/api/runs')).toEqual(await sampleSource.runs())
    expect(await get('/api/efforts')).toEqual(await sampleSource.efforts())
  })

  it('POST /api/skills/:id/run returns a running run for that skill', async () => {
    const skillId = (await sampleSource.skills())[0].id
    const res = await app.request(`/api/skills/${skillId}/run`, { method: 'POST' })
    expect(res.status).toBe(200)
    const run = (await res.json()) as Run
    expect(run).toMatchObject({ skillId, status: 'running' })
    expect(typeof run.id).toBe('string')
  })

  it('POST /api/skills/:id/run returns 404 for a skill not in the list', async () => {
    const res = await app.request('/api/skills/no-such-skill/run', { method: 'POST' })
    expect(res.status).toBe(404)
  })
})
