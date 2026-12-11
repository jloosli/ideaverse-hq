import { describe, expect, it } from 'vitest'
import { sampleSource } from '../src/data/sample'
import { createApp } from './app'
import { readFileSync } from 'node:fs'
import { loadConfig, type SkillConfig } from './config'
import { configuredSource } from './configuredSource'

const skills: SkillConfig[] = [
  { id: 'alpha', label: 'Alpha', description: 'First', mode: 'background', prompt: '/alpha', allowedTools: ['Read'] },
  { id: 'beta', label: 'Beta', description: 'Second', mode: 'terminal', prompt: "/beta what's new" },
]

const sampleBigThings = async () => (await sampleSource.today()).bigThings
const sampleInbox = async () => (await sampleSource.today()).inbox

describe('server with a config', () => {
  const app = createApp(configuredSource(sampleSource, { skills: async () => skills, pinned: ['alpha'], runner: sampleSource, bigThings: sampleBigThings, inbox: sampleInbox }))

  it('GET /api/skills returns the vault skills with their pins', async () => {
    const body = await (await app.request('/api/skills')).json()
    expect(body).toEqual([
      { id: 'alpha', label: 'Alpha', description: 'First', mode: 'background', pinned: true },
      { id: 'beta', label: 'Beta', description: 'Second', mode: 'terminal', pinned: false },
    ])
  })

  it('keeps sample values behind the other endpoints', async () => {
    const today = await (await app.request('/api/today')).json()
    expect(today).toEqual(await sampleSource.today())
  })

  it('puts the Todoist reads on today, failed ones included', async () => {
    const inbox = { total: 31, fromAgent: 5, staleAgent: 2 }
    const reading = createApp(configuredSource(sampleSource, { skills: async () => skills, pinned: [], runner: sampleSource, bigThings: sampleBigThings, inbox: async () => inbox }))
    expect(await (await reading.request('/api/today')).json()).toMatchObject({ inbox })
    const unreachable = { error: 'Todoist unreachable' }
    const failing = createApp(configuredSource(sampleSource, { skills: async () => skills, pinned: [], runner: sampleSource, bigThings: async () => unreachable, inbox: async () => unreachable }))
    const today = await (await failing.request('/api/today')).json()
    expect(today).toMatchObject({ meetings: (await sampleSource.today()).meetings, bigThings: unreachable, inbox: unreachable })
  })

  it('POST /api/skills/:id/run returns 404 for a sample skill that is not in config', async () => {
    const sampleId = (await sampleSource.skills())[0].id
    const res = await app.request(`/api/skills/${sampleId}/run`, { method: 'POST' })
    expect(res.status).toBe(404)
    const ok = await app.request('/api/skills/alpha/run', { method: 'POST' })
    expect(ok.status).toBe(200)
  })
})

describe('pinning a skill', () => {
  const example = readFileSync(new URL('../config.example.json', import.meta.url), 'utf8')
  // config.local.json, kept in memory.
  const fakeFile = (text: string) => ({ text, read: async function () { return this.text }, write: async function (t: string) { this.text = t } })
  const start = (file: ReturnType<typeof fakeFile>) => {
    const config = loadConfig({ env: { VAULT_PATH: '/vault' }, readFile: () => file.text })
    const vaultSkills = [{ ...skills[0], id: 'daily-note' }, { ...skills[1], id: 'weekly-review' }]
    return createApp(configuredSource(sampleSource, { skills: async () => vaultSkills, pinned: config.pinnedSkills, runner: sampleSource, bigThings: sampleBigThings, inbox: sampleInbox, configFile: file }))
  }
  const pin = (app: ReturnType<typeof createApp>, id: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(`/api/skills/${id}/pin`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const pinned = async (app: ReturnType<typeof createApp>) =>
    ((await (await app.request('/api/skills')).json()) as { id: string; pinned: boolean }[]).map((s) => [s.id, s.pinned])

  it('pins and unpins, and the change outlasts a restart', async () => {
    const file = fakeFile(example)
    const app = start(file)
    const res = await pin(app, 'weekly-review', { pinned: true })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: 'weekly-review', pinned: true })
    expect(await pinned(app)).toEqual([['daily-note', true], ['weekly-review', true]])
    expect(await pinned(start(file))).toEqual([['daily-note', true], ['weekly-review', true]])

    await pin(app, 'daily-note', { pinned: false })
    expect(await pinned(start(file))).toEqual([['daily-note', false], ['weekly-review', true]])
  })

  it('writes nothing for an unknown skill, a bad body or another site', async () => {
    const file = fakeFile(example)
    const app = start(file)
    expect((await pin(app, 'nope', { pinned: true })).status).toBe(404)
    expect((await pin(app, 'weekly-review', { pinned: 'yes' })).status).toBe(400)
    expect((await app.request('/api/skills/weekly-review/pin', { method: 'POST', body: '{ not json' })).status).toBe(400)
    expect((await pin(app, 'weekly-review', { pinned: true }, { Origin: 'https://example.com' })).status).toBe(403)
    expect(file.text).toBe(example)
  })
})
