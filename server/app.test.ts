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

  it('GET /api/skills/:id/command returns the claude command for a terminal skill', async () => {
    const skill = (await sampleSource.skills()).find((s) => s.mode === 'terminal')!
    expect(await get(`/api/skills/${skill.id}/command`)).toEqual({ command: await sampleSource.terminalCommand(skill.id) })
  })

  it('keeps background and terminal skills on their own routes', async () => {
    const skills = await sampleSource.skills()
    const background = skills.find((s) => s.mode === 'background')!
    const terminal = skills.find((s) => s.mode === 'terminal')!
    expect((await app.request(`/api/skills/${terminal.id}/run`, { method: 'POST' })).status).toBe(400)
    expect((await app.request(`/api/skills/${background.id}/command`)).status).toBe(400)
    expect((await app.request('/api/skills/no-such-skill/command')).status).toBe(404)
  })

  it('refuses a POST from another site', async () => {
    const skillId = (await sampleSource.skills()).find((s) => s.mode === 'background')!.id
    const from = (origin: string) => app.request(`/api/skills/${skillId}/run`, { method: 'POST', headers: { Origin: origin } })
    expect((await from('https://example.com')).status).toBe(403)
    expect((await from('null')).status).toBe(403)
    expect((await from('http://127.0.0.1:5173')).status).toBe(200)
    expect((await from('http://localhost:5173')).status).toBe(200)
  })

  it('POST /api/skills/:id/run returns 404 for a skill not in the list', async () => {
    const res = await app.request('/api/skills/no-such-skill/run', { method: 'POST' })
    expect(res.status).toBe(404)
  })
})
