import { describe, expect, it } from 'vitest'
import { sampleSource } from '../src/data/sample'
import { createApp } from './app'
import type { SkillConfig } from './config'
import { configuredSource } from './configuredSource'

const skills: SkillConfig[] = [
  { id: 'alpha', label: 'Alpha', description: 'First', mode: 'background', pinned: true, prompt: '/alpha', allowedTools: ['Read'] },
  { id: 'beta', label: 'Beta', description: 'Second', mode: 'terminal', pinned: false, prompt: "/beta what's new" },
]

describe('server with a config', () => {
  const app = createApp(configuredSource(sampleSource, { skills, vaultPath: '/Users/me/Mobile Documents/My Vault', runner: sampleSource }))

  it('GET /api/skills returns the configured skills', async () => {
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

  it('POST /api/skills/:id/run returns 404 for a sample skill that is not in config', async () => {
    const sampleId = (await sampleSource.skills())[0].id
    const res = await app.request(`/api/skills/${sampleId}/run`, { method: 'POST' })
    expect(res.status).toBe(404)
    const ok = await app.request('/api/skills/alpha/run', { method: 'POST' })
    expect(ok.status).toBe(200)
  })

  it('GET /api/skills/:id/command gives a command that opens the skill in the vault', async () => {
    const body = await (await app.request('/api/skills/beta/command')).json()
    expect(body).toEqual({ command: `cd '/Users/me/Mobile Documents/My Vault' && claude '/beta what'\\''s new'` })
  })
})
