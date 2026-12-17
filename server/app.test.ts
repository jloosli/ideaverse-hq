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

  it('GET /api/runs/:id/log returns a run\'s full output as text', async () => {
    const failed = (await sampleSource.runs()).find((r) => r.logLink)!
    const res = await app.request(failed.logLink!)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toMatch(/^text\/plain/)
    expect(await res.text()).toBe(await sampleSource.runOutput(failed.id))
  })

  it('GET /api/runs/:id/log answers 404 for a run with no output file', async () => {
    expect((await app.request('/api/runs/no-such-run/log')).status).toBe(404)
  })

  it('GET /api/runs?skillId= lists only that skill\'s runs', async () => {
    const runs = (await get('/api/runs?skillId=gmail-triage')) as Run[]
    expect(runs.length).toBeGreaterThan(0)
    expect(runs.every((r) => r.skillId === 'gmail-triage')).toBe(true)
  })

  it('POST /api/skills/:id/run returns a running run for that skill', async () => {
    const skillId = (await sampleSource.skills())[0].id
    const res = await app.request(`/api/skills/${skillId}/run`, { method: 'POST' })
    expect(res.status).toBe(200)
    const run = (await res.json()) as Run
    expect(run).toMatchObject({ skillId, status: 'running' })
    expect(typeof run.id).toBe('string')
  })

  it('POST /api/skills/:id/run passes the run input from the body', async () => {
    const skillId = (await sampleSource.skills()).find((s) => s.mode === 'background')!.id
    const post = (body: string) => app.request(`/api/skills/${skillId}/run`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
    const res = await post(JSON.stringify({ input: 'Weekly standup' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ skillId, status: 'running', input: 'Weekly standup' })
    expect((await post(JSON.stringify({ input: 42 }))).status).toBe(400)
    expect((await post('not json')).status).toBe(400)
  })

  it('runs only background skills with POST /api/skills/:id/run', async () => {
    const terminal = (await sampleSource.skills()).find((s) => s.mode === 'terminal')!
    expect((await app.request(`/api/skills/${terminal.id}/run`, { method: 'POST' })).status).toBe(400)
    expect((await app.request('/api/skills/no-such-skill/run', { method: 'POST' })).status).toBe(404)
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

  describe('GET /api/terminal/token', () => {
    const withTerminal = createApp(sampleSource, { terminalToken: 'the-token' })
    const token = (host: string) => withTerminal.request('/api/terminal/token', { headers: { Host: host } })

    it('gives the page the token for opening a terminal', async () => {
      const res = await token('127.0.0.1:5173')
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ token: 'the-token' })
      expect((await token('localhost:8787')).status).toBe(200)
    })

    // A site that points its own name at 127.0.0.1 (DNS rebinding) is same-origin with the server, so it could read the token.
    it('refuses a request addressed to another host name', async () => {
      expect((await token('evil.example:8787')).status).toBe(403)
    })

    it('is not there when the server has no terminal', async () => {
      expect((await app.request('/api/terminal/token', { headers: { Host: '127.0.0.1:8787' } })).status).toBe(404)
    })
  })
})
