import { describe, expect, it } from 'vitest'
import { createApp } from '../../server/app'
import { sampleSource } from './sample'
import { createServerSource } from './server'

describe('server source', () => {
  const app = createApp(sampleSource)
  const calls: string[] = []
  const fetchViaApp: typeof fetch = (input, init) => {
    calls.push(`${init?.method ?? 'GET'} ${input}`)
    return Promise.resolve(app.request(String(input), init))
  }
  const source = createServerSource(fetchViaApp)

  it('reads each screen value from its /api endpoint', async () => {
    expect((await source.today()).openCommitments).toBe(23)
    expect((await source.skills()).length).toBe(6)
    expect((await source.runs()).length).toBeGreaterThanOrEqual(2)
    expect((await source.efforts())[0].name).toBe('Platform rebuild')
    expect(calls).toEqual(['GET /api/today', 'GET /api/skills', 'GET /api/runs', 'GET /api/efforts'])
  })

  it('runs a skill with POST /api/skills/:id/run', async () => {
    const run = await source.runSkill('research-brief')
    expect(run).toMatchObject({ skillId: 'research-brief', status: 'running' })
    expect(calls.at(-1)).toBe('POST /api/skills/research-brief/run')
  })

  it('rejects when the server answers with an error', async () => {
    const failing = createServerSource(() => Promise.resolve(new Response('nope', { status: 500 })))
    await expect(failing.today()).rejects.toThrow(/500/)
  })
})
