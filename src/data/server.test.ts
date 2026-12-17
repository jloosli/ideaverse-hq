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
    expect(await source.today()).toEqual(await sampleSource.today())
    expect(await source.skills()).toEqual(await sampleSource.skills())
    expect(await source.runs()).toEqual(await sampleSource.runs())
    expect(await source.efforts()).toEqual(await sampleSource.efforts())
    expect(calls).toEqual(['GET /api/today', 'GET /api/skills', 'GET /api/runs', 'GET /api/efforts'])
  })

  it('runs a skill with POST /api/skills/:id/run', async () => {
    const skillId = (await sampleSource.skills()).find((s) => s.mode === 'background')!.id
    const run = await source.runSkill(skillId)
    expect(run).toMatchObject({ skillId, status: 'running' })
    expect(calls.at(-1)).toBe(`POST /api/skills/${skillId}/run`)
  })

  it('sends the run input in the body', async () => {
    const skillId = (await sampleSource.skills()).find((s) => s.mode === 'background')!.id
    expect(await source.runSkill(skillId, 'Weekly standup')).toMatchObject({ skillId, input: 'Weekly standup' })
  })

  it('reads an event\'s prep note with GET /api/meeting-prep, and undefined when it has none', async () => {
    expect(await source.meetingPrep('c2')).toEqual(await sampleSource.meetingPrep('c2'))
    expect(calls.at(-1)).toBe('GET /api/meeting-prep?eventId=c2')
    expect(await sampleSource.meetingPrep('c2')).toMatchObject({ eventId: 'c2', subject: 'Planning sync' })
    expect(await source.meetingPrep('no-such-event')).toBeUndefined()
  })

  it('pins a skill with POST /api/skills/:id/pin', async () => {
    const skill = (await sampleSource.skills()).find((s) => !s.pinned)!
    expect(await source.pinSkill(skill.id, true)).toMatchObject({ id: skill.id, pinned: true })
    expect(calls.at(-1)).toBe(`POST /api/skills/${skill.id}/pin`)
    expect((await source.skills()).find((s) => s.id === skill.id)?.pinned).toBe(true)
    await source.pinSkill(skill.id, false)
  })

  it('rejects when the server answers with an error', async () => {
    const failing = createServerSource(() => Promise.resolve(new Response('nope', { status: 500 })))
    await expect(failing.today()).rejects.toThrow(/500/)
  })
})
